import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { addDays, localToUtc, todayLocal, weekdayOf } from '../src/common/time.util.js';
import { PrismaService } from '../src/prisma/prisma.module.js';

/**
 * Pruebas de integración sobre PostgreSQL real (base `barberia_test`).
 * Requisitos: docker compose up -d, migraciones aplicadas en barberia_test y seed (admin + servicios).
 */
const PASSWORD = 'Barbero-Prueba-123';
const RUN = Date.now().toString(36);

let app: INestApplication;
let http: ReturnType<typeof request>;
let prisma: PrismaService;
let adminToken: string;
let serviceId: string; // Corte de cabello (60 min)
let longServiceId: string; // Corte + barba + cejas (90 min)

const api = (path: string) => `/api/v1${path}`;
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

/** Fecha local futura que no sea domingo (los barberos nuevos descansan el domingo). */
function futureDate(daysAhead: number): string {
  let d = addDays(todayLocal(), daysAhead);
  while (weekdayOf(d) === 0) d = addDays(d, 1);
  return d;
}
const slotIso = (date: string, hhmm: string) =>
  localToUtc(date, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))).toISOString();

let phoneSeq = Math.floor(Math.random() * 1_000_000) + 100_000_000;
const newPhone = () => `3${String(phoneSeq++).padStart(9, '0')}`;

const clientData = (over: Record<string, unknown> = {}) => ({
  firstName: 'Carlos',
  lastName: 'Pérez',
  phone: newPhone(),
  email: 'carlos@example.com',
  ...over,
});

const bookingBody = (barberId: string, startsAt: string, over: Record<string, unknown> = {}) => ({
  client: clientData(),
  acceptDataPolicy: true,
  serviceId,
  barberId,
  startsAt,
  ...over,
});

async function login(email: string, password: string) {
  return http.post(api('/auth/login')).send({ email, password });
}

async function createBarber(label: string) {
  const email = `${label}-${RUN}@barberia.test`;
  const res = await http
    .post(api('/barbers'))
    .set(bearer(adminToken))
    .send({ email, password: PASSWORD, displayName: `Barbero ${label}` });
  expect(res.status).toBe(201);
  const token = (await login(email, PASSWORD)).body.accessToken as string;
  return { id: res.body.id as string, email, token };
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  http = request(app.getHttpServer());
  prisma = app.get(PrismaService);

  const res = await login(process.env.SEED_ADMIN_EMAIL!, process.env.SEED_ADMIN_PASSWORD!);
  expect(res.status).toBe(200);
  adminToken = res.body.accessToken;

  const services = (await http.get(api('/services')).set(bearer(adminToken))).body as {
    id: string;
    durationMinutes: number;
  }[];
  serviceId = services.find((s) => s.durationMinutes === 60)!.id;
  longServiceId = services.find((s) => s.durationMinutes === 90)!.id;
});

afterAll(async () => {
  await app.close();
});

describe('Seguridad básica y autenticación', () => {
  it('health es público', async () => {
    await http.get(api('/health')).expect(200, { status: 'ok' });
  });

  it('rechaza rutas protegidas sin token o con token falso', async () => {
    await http.get(api('/appointments')).expect(401);
    await http.get(api('/barbers')).set(bearer('token.falso.x')).expect(401);
  });

  it('el login falla con mensaje genérico (no revela si el correo existe)', async () => {
    const a = await login('noexiste@barberia.test', 'cualquier-clave-123');
    const b = await login(process.env.SEED_ADMIN_EMAIL!, 'clave-incorrecta-123');
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.message).toBe(b.body.message);
  });

  it('rota el refresh token y detecta su reutilización (cierra todas las sesiones)', async () => {
    const first = await login(process.env.SEED_ADMIN_EMAIL!, process.env.SEED_ADMIN_PASSWORD!);
    const cookie1 = (first.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('refresh_token='))!;
    expect(cookie1).toContain('HttpOnly');
    expect(first.body.refreshToken).toBeUndefined();
    const c1 = cookie1.split(';')[0];

    const second = await http.post(api('/auth/refresh')).set('Cookie', c1);
    expect(second.status).toBe(200);
    const c2 = (second.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    expect(c2).not.toBe(c1);

    // Reusar el token viejo = posible robo: se rechaza y se invalida también el nuevo.
    await http.post(api('/auth/refresh')).set('Cookie', c1).expect(401);
    await http.post(api('/auth/refresh')).set('Cookie', c2).expect(401);
  });

  it('un barbero no accede a rutas de administrador ni a auditoría', async () => {
    const b = await createBarber('perm');
    await http.get(api('/barbers')).set(bearer(b.token)).expect(403);
    await http.get(api('/audit')).set(bearer(b.token)).expect(403);
    await http.get(api('/clients')).set(bearer(b.token)).expect(403);
    await http.patch(api('/settings')).set(bearer(b.token)).send({ reason: 'x y z' }).expect(403);
  });

  it('un barbero desactivado pierde el acceso de inmediato', async () => {
    const b = await createBarber('baja');
    await http.get(api('/auth/me')).set(bearer(b.token)).expect(200);
    await http
      .patch(api(`/barbers/${b.id}`))
      .set(bearer(adminToken))
      .send({ isActive: false })
      .expect(400); // falta el motivo
    await http
      .patch(api(`/barbers/${b.id}`))
      .set(bearer(adminToken))
      .send({ isActive: false, reason: 'Ya no trabaja aquí' })
      .expect(200);
    await http.get(api('/auth/me')).set(bearer(b.token)).expect(401);
    expect((await login(b.email, PASSWORD)).status).toBe(401);
  });
});

describe('Reserva pública y validaciones', () => {
  it('valida datos de entrada', async () => {
    const b = await createBarber('valid');
    const date = futureDate(12);
    const start = slotIso(date, '09:00');
    await http.post(api('/public/appointments')).send(bookingBody(b.id, start, { acceptDataPolicy: false })).expect(400);
    await http
      .post(api('/public/appointments'))
      .send(bookingBody(b.id, start, { client: clientData({ phone: '12345' }) }))
      .expect(400);
    await http
      .post(api('/public/appointments'))
      .send({ ...bookingBody(b.id, start), role: 'ADMIN' }) // campo desconocido
      .expect(400);
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:10'))).expect(400); // fuera de rejilla
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '07:00'))).expect(400);
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '18:30'))).expect(409); // terminaría 19:30
  });

  it('flujo completo: disponibilidad, reserva, bloqueo del intervalo, cancelación por token', async () => {
    const b = await createBarber('flujo');
    const date = futureDate(13);

    const av = await http.get(api(`/public/availability?serviceId=${serviceId}&date=${date}`));
    expect(av.status).toBe(200);
    const mine = av.body.barbers.find((x: { barberId: string }) => x.barberId === b.id);
    const labels = mine.slots.map((s: { label: string }) => s.label);
    expect(labels).toContain('09:00');

    const created = await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:00')));
    expect(created.status).toBe(201);
    const token = created.body.token as string;
    expect(token).toHaveLength(43);

    // El intervalo completo (09:00-10:00) queda bloqueado: 08:30 y 09:30 ya no sirven.
    const av2 = await http.get(api(`/public/availability?serviceId=${serviceId}&date=${date}`));
    const mine2 = av2.body.barbers.find((x: { barberId: string }) => x.barberId === b.id);
    const labels2 = mine2.slots.map((s: { label: string }) => s.label);
    expect(labels2).not.toContain('08:30');
    expect(labels2).not.toContain('09:00');
    expect(labels2).not.toContain('09:30');
    expect(labels2).toContain('10:00');

    // Doble reserva y solapamiento parcial -> 409
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:00'))).expect(409);
    const overlap = await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:30')));
    expect(overlap.status).toBe(409);
    expect(overlap.body.code).toBe('SLOT_TAKEN');

    // Consulta pública: no expone datos personales más allá del nombre de pila
    const pub = await http.get(api(`/public/appointments/${token}`)).expect(200);
    expect(pub.body.clientFirstName).toBe('Carlos');
    expect(JSON.stringify(pub.body)).not.toContain('@example.com');
    await http.get(api('/public/appointments/token-invalido')).expect(404);

    // Cancelación por el cliente (a 13 días, dentro de la ventana permitida)
    const cancelled = await http.post(api(`/public/appointments/${token}/cancel`)).expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    await http.post(api(`/public/appointments/${token}/cancel`)).expect(409);
    // El horario vuelve a estar libre
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:00'))).expect(201);
  });

  it('un servicio de 90 minutos bloquea 3 espacios de 30 minutos', async () => {
    const b = await createBarber('largo');
    const date = futureDate(14);
    await http
      .post(api('/public/appointments'))
      .send(bookingBody(b.id, slotIso(date, '10:00'), { serviceId: longServiceId }))
      .expect(201);
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '11:00'))).expect(409);
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '11:30'))).expect(201);
  });

  it('un cliente existente no puede ser sobrescrito desde la página pública', async () => {
    const b = await createBarber('dup');
    const date = futureDate(15);
    const phone = newPhone();
    await http
      .post(api('/public/appointments'))
      .send(bookingBody(b.id, slotIso(date, '09:00'), { client: clientData({ phone, firstName: 'Original' }) }))
      .expect(201);
    await http
      .post(api('/public/appointments'))
      .send(bookingBody(b.id, slotIso(date, '11:00'), { client: clientData({ phone, firstName: 'Suplantador' }) }))
      .expect(201);
    const stored = await prisma.client.findUnique({ where: { phone: `57${phone}` } });
    expect(stored?.firstName).toBe('Original');
  });
});

describe('Concurrencia', () => {
  it('15 reservas simultáneas sobre el mismo horario: exactamente una gana', async () => {
    const b = await createBarber('carrera');
    const date = futureDate(16);
    const start = slotIso(date, '10:00');
    const results = await Promise.all(
      Array.from({ length: 15 }, () => http.post(api('/public/appointments')).send(bookingBody(b.id, start))),
    );
    const ok = results.filter((r) => r.status === 201);
    const conflict = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(1);
    expect(conflict).toHaveLength(14);
    expect(await prisma.appointment.count({ where: { barberId: b.id, status: 'CONFIRMED' } })).toBe(1);
  });

  it('reservas simultáneas con horarios solapados (10:00 y 10:30 de 60 min): solo una', async () => {
    const b = await createBarber('solap');
    const date = futureDate(17);
    const starts = ['10:00', '10:30', '10:00', '10:30', '10:00', '10:30'].map((h) => slotIso(date, h));
    const results = await Promise.all(
      starts.map((s) => http.post(api('/public/appointments')).send(bookingBody(b.id, s))),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
  });

  it('reservas simultáneas en barberos distintos no se bloquean entre sí', async () => {
    const [b1, b2] = [await createBarber('par1'), await createBarber('par2')];
    const date = futureDate(18);
    const start = slotIso(date, '10:00');
    const results = await Promise.all(
      [b1, b2].map((b) => http.post(api('/public/appointments')).send(bookingBody(b.id, start))),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201]);
  });

  it('carrera reserva vs. bloqueo: nunca coexisten una cita y un bloqueo solapados', async () => {
    const b = await createBarber('bloq');
    const date = futureDate(19);
    const [booking, block] = await Promise.all([
      http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '15:00'))),
      http
        .post(api('/me/time-blocks'))
        .set(bearer(b.token))
        .send({
          type: 'PERSONAL',
          startsAt: slotIso(date, '14:30'),
          endsAt: slotIso(date, '15:30'),
          reason: 'Trámite personal',
        }),
    ]);
    const successes = [booking.status === 201, block.status === 201].filter(Boolean).length;
    expect(successes).toBe(1);
  });
});

describe('Disponibilidad individual y permisos entre barberos', () => {
  it('no se puede bloquear sobre una cita sin resolver el conflicto; luego el horario bloqueado no se reserva', async () => {
    const b = await createBarber('conf');
    const date = futureDate(20);
    const booked = await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:00')));
    expect(booked.status).toBe(201);
    const apptId = (await prisma.appointment.findFirstOrThrow({ where: { barberId: b.id } })).id;

    const block = {
      type: 'PERSONAL',
      startsAt: slotIso(date, '08:30'),
      endsAt: slotIso(date, '10:30'),
      reason: 'Diligencia personal',
    };
    const conflict = await http.post(api('/me/time-blocks')).set(bearer(b.token)).send(block);
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe('BLOCK_CONFLICT');
    expect(conflict.body.details).toHaveLength(1);

    // Cancelar exige motivo
    await http.post(api(`/appointments/${apptId}/cancel`)).set(bearer(b.token)).send({}).expect(400);
    await http
      .post(api(`/appointments/${apptId}/cancel`))
      .set(bearer(b.token))
      .send({ reason: 'Emergencia del barbero' })
      .expect(201);
    await http.post(api('/me/time-blocks')).set(bearer(b.token)).send(block).expect(201);

    const blocked = await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:30')));
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('BLOCKED');
  });

  it('descansos recurrentes: no se reserva durante el almuerzo y no se puede ampliar el horario general', async () => {
    const b = await createBarber('desc');
    const date = futureDate(21);
    const wd = weekdayOf(date);
    await http
      .put(api('/me/schedule'))
      .set(bearer(b.token))
      .send({ days: [{ weekday: wd, isWorking: true, startTime: '08:00', endTime: '19:00', breakStart: '12:00', breakEnd: '13:00' }] })
      .expect(200);
    const res = await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '12:00')));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('BREAK');
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '13:00'))).expect(201);

    await http
      .put(api('/me/schedule'))
      .set(bearer(b.token))
      .send({ days: [{ weekday: wd, isWorking: true, startTime: '06:00', endTime: '19:00' }] })
      .expect(400);
    // Reducir la jornada dejando fuera una cita ya reservada (13:00) se rechaza
    const shrink = await http
      .put(api('/me/schedule'))
      .set(bearer(b.token))
      .send({ days: [{ weekday: wd, isWorking: true, startTime: '08:00', endTime: '12:00' }] });
    expect(shrink.status).toBe(409);
    expect(shrink.body.code).toBe('SCHEDULE_CONFLICT');
  });

  it('un barbero no puede ver, modificar ni cancelar citas de otro, ni borrar sus bloqueos', async () => {
    const [a, b] = [await createBarber('ownA'), await createBarber('ownB')];
    const date = futureDate(22);
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:00'))).expect(201);
    const apptB = await prisma.appointment.findFirstOrThrow({ where: { barberId: b.id } });
    const blockB = await http
      .post(api('/me/time-blocks'))
      .set(bearer(b.token))
      .send({ type: 'BREAK', startsAt: slotIso(date, '14:00'), endsAt: slotIso(date, '15:00'), reason: 'Descanso largo' })
      .expect(201);

    await http.get(api(`/appointments/${apptB.id}`)).set(bearer(a.token)).expect(404);
    await http
      .post(api(`/appointments/${apptB.id}/cancel`))
      .set(bearer(a.token))
      .send({ reason: 'Intento indebido' })
      .expect(404);
    await http
      .patch(api(`/appointments/${apptB.id}`))
      .set(bearer(a.token))
      .send({ startsAt: slotIso(date, '11:00'), reason: 'Intento indebido' })
      .expect(404);
    await http.delete(api(`/me/time-blocks/${blockB.body.id}`)).set(bearer(a.token)).expect(404);
    await http
      .post(api('/appointments'))
      .set(bearer(a.token))
      .send({ ...bookingBody(b.id, slotIso(date, '12:00')), serviceId })
      .expect(403);

    const list = await http.get(api(`/appointments?from=${date}&to=${date}`)).set(bearer(a.token)).expect(200);
    expect(list.body.items).toHaveLength(0);
    const adminList = await http
      .get(api(`/appointments?from=${date}&to=${date}&barberId=${b.id}`))
      .set(bearer(adminToken))
      .expect(200);
    expect(adminList.body.items).toHaveLength(1);

    // El barbero solo ve datos mínimos de clientes propios
    const cli = await http.get(api(`/me/clients/${apptB.clientId}`)).set(bearer(a.token));
    expect(cli.status).toBe(404);
    const own = await http.get(api(`/me/clients/${apptB.clientId}`)).set(bearer(b.token)).expect(200);
    expect(Object.keys(own.body).sort()).toEqual(['firstName', 'id', 'lastName', 'phone']);
  });
});

describe('Modificaciones y auditoría', () => {
  it('reprogramar exige motivo, respeta disponibilidad y queda auditado con antes/después', async () => {
    const b = await createBarber('repro');
    const date = futureDate(23);
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:00'))).expect(201);
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '11:00'))).expect(201);
    const appt = await prisma.appointment.findFirstOrThrow({ where: { barberId: b.id, startsAt: new Date(slotIso(date, '09:00')) } });

    await http.patch(api(`/appointments/${appt.id}`)).set(bearer(b.token)).send({ startsAt: slotIso(date, '15:00') }).expect(400);
    await http
      .patch(api(`/appointments/${appt.id}`))
      .set(bearer(b.token))
      .send({ startsAt: slotIso(date, '10:30'), reason: 'Cliente pidió cambio' })
      .expect(409); // choca con la cita de las 11:00
    // Mover dentro de su propio rango (se solapa solo consigo misma) sí es válido
    await http
      .patch(api(`/appointments/${appt.id}`))
      .set(bearer(b.token))
      .send({ startsAt: slotIso(date, '09:30'), reason: 'Cliente pidió cambio' })
      .expect(200);

    const audit = await http
      .get(api(`/audit?barberId=${b.id}&action=APPOINTMENT_RESCHEDULE`))
      .set(bearer(adminToken))
      .expect(200);
    expect(audit.body.items).toHaveLength(1);
    const entry = audit.body.items[0];
    expect(entry.reason).toBe('Cliente pidió cambio');
    expect(entry.before.startsAt).toBe(slotIso(date, '09:00'));
    expect(entry.after.startsAt).toBe(slotIso(date, '09:30'));
    expect(entry.actor.email).toBe(b.email);
  });

  it('las citas generan notificaciones; al cancelar se anulan los recordatorios pendientes', async () => {
    const b = await createBarber('notif');
    const date = futureDate(24);
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:00'))).expect(201);
    const appt = await prisma.appointment.findFirstOrThrow({ where: { barberId: b.id } });
    const types = (await prisma.notification.findMany({ where: { appointmentId: appt.id } })).map((n) => n.type).sort();
    expect(types).toEqual(['CONFIRMATION', 'REMINDER_1H', 'REMINDER_24H']);

    await http.post(api(`/appointments/${appt.id}/cancel`)).set(bearer(adminToken)).send({ reason: 'Prueba de cancelación' }).expect(201);
    const after = await prisma.notification.findMany({ where: { appointmentId: appt.id } });
    expect(after.filter((n) => n.status === 'PENDING').map((n) => n.type)).toEqual(['CANCELLATION']);
    expect(after.filter((n) => n.type.startsWith('REMINDER')).every((n) => n.status === 'CANCELLED')).toBe(true);
  });

  it('la auditoría es inmutable incluso con acceso directo a la base de datos', async () => {
    await expect(prisma.$executeRawUnsafe(`DELETE FROM "AuditLog"`)).rejects.toThrow(/solo inserción/);
    await expect(prisma.$executeRawUnsafe(`UPDATE "AuditLog" SET reason = 'x'`)).rejects.toThrow(/solo inserción/);
    await expect(prisma.$executeRawUnsafe(`TRUNCATE "AuditLog"`)).rejects.toThrow(/solo inserción/);
  });

  it('anonimizar a un cliente borra sus datos personales y conserva el historial', async () => {
    const b = await createBarber('anon');
    const date = futureDate(25);
    await http.post(api('/public/appointments')).send(bookingBody(b.id, slotIso(date, '09:00'))).expect(201);
    const appt = await prisma.appointment.findFirstOrThrow({ where: { barberId: b.id } });
    await http
      .post(api(`/clients/${appt.clientId}/anonymize`))
      .set(bearer(adminToken))
      .send({ reason: 'Solicitud del titular' })
      .expect(409); // tiene cita pendiente
    await http.post(api(`/appointments/${appt.id}/cancel`)).set(bearer(adminToken)).send({ reason: 'Solicitud del titular' }).expect(201);
    await http.post(api(`/clients/${appt.clientId}/anonymize`)).set(bearer(adminToken)).send({ reason: 'Solicitud del titular' }).expect(201);
    const c = await prisma.client.findUniqueOrThrow({ where: { id: appt.clientId } });
    expect(c.firstName).toBe('Anónimo');
    expect(c.email).toContain('anonimo.invalid');
    expect(await prisma.appointment.count({ where: { clientId: c.id } })).toBe(1);
  });

  it('expone estado/cola de notificaciones WhatsApp y estadísticas solo al administrador', async () => {
    const b = await createBarber('stats');
    await http.get(api('/notifications/status')).set(bearer(b.token)).expect(403);
    await http.get(api('/stats')).set(bearer(b.token)).expect(403);

    const st = await http.get(api('/notifications/status')).set(bearer(adminToken)).expect(200);
    expect(st.body.channel.enabled).toBe(false);
    expect(typeof st.body.counts.PENDING).toBe('number');

    const list = await http.get(api('/notifications?status=PENDING')).set(bearer(adminToken)).expect(200);
    expect(Array.isArray(list.body.items)).toBe(true);
    if (list.body.items.length > 0) {
      const retry = await http
        .post(api(`/notifications/${list.body.items[0].id}/retry`))
        .set(bearer(adminToken));
      expect(retry.status).toBe(409);
      expect(retry.body.code).toBe('WHATSAPP_NOT_CONFIGURED');
    }

    const stats = await http.get(api('/stats')).set(bearer(adminToken)).expect(200);
    expect(typeof stats.body.totals.total).toBe('number');
    expect(Array.isArray(stats.body.byBarber)).toBe(true);
  });
});
