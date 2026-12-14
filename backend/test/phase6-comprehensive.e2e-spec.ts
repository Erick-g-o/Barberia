import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { addDays, localToUtc, todayLocal, weekdayOf } from '../src/common/time.util.js';
import {
  MAX_NOTIFICATION_ATTEMPTS,
  NotificationsService,
} from '../src/modules/notifications/notifications.service.js';
import { WhatsAppProvider } from '../src/modules/notifications/whatsapp.provider.js';
import { PrismaService } from '../src/prisma/prisma.module.js';

/**
 * Fase 6 — Suite integral complementaria sobre PostgreSQL real (`barberia_test`).
 * Cubre casos límite de los 10 ejes: límite anti-acaparamiento de clientes, cambio de contraseña,
 * auto-desactivación bloqueada, snapshot de duración, sugerencia `nextAvailableDate`,
 * carrera reprogramación vs. reserva pública, ventana cerrada de cancelación del cliente,
 * traspaso de barbero (Admin vs Barbero), estados COMPLETED/NO_SHOW y ciclo completo del worker
 * de WhatsApp (`FOR UPDATE SKIP LOCKED`, envío exitoso y 5 reintentos fallidos -> FAILED).
 */
const PASSWORD = 'Clave-Segura-Fase6-2026';
const RUN = `f6${Date.now().toString(36)}`;

let app: INestApplication;
let http: ReturnType<typeof request>;
let prisma: PrismaService;
let notifications: NotificationsService;
let whatsapp: WhatsAppProvider;
let adminToken: string;
let adminUserId: string;
let service60Id: string;

const api = (path: string) => `/api/v1${path}`;
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

function futureWorkDate(daysAhead: number): string {
  let d = addDays(todayLocal(), daysAhead);
  while (weekdayOf(d) === 0) d = addDays(d, 1);
  return d;
}

const slotIso = (date: string, hhmm: string) =>
  localToUtc(date, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))).toISOString();

let phoneCounter = Math.floor(Math.random() * 1_000_000) + 500_000_000;
const nextPhone = () => `3${String(phoneCounter++).padStart(9, '0')}`;

async function createBarber(tag: string) {
  const email = `${tag}-${RUN}@barberia.test`;
  const created = await http
    .post(api('/barbers'))
    .set(bearer(adminToken))
    .send({ email, password: PASSWORD, displayName: `Barbero ${tag}` });
  expect(created.status).toBe(201);
  const loginRes = await http.post(api('/auth/login')).send({ email, password: PASSWORD });
  expect(loginRes.status).toBe(200);
  return { id: created.body.id as string, email, token: loginRes.body.accessToken as string };
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  http = request(app.getHttpServer());
  prisma = app.get(PrismaService);
  notifications = app.get(NotificationsService);
  whatsapp = app.get(WhatsAppProvider);

  const loginRes = await http.post(api('/auth/login')).send({
    email: process.env.SEED_ADMIN_EMAIL!,
    password: process.env.SEED_ADMIN_PASSWORD!,
  });
  expect(loginRes.status).toBe(200);
  adminToken = loginRes.body.accessToken;
  adminUserId = loginRes.body.user.id;

  const services = (await http.get(api('/public/services'))).body as {
    id: string;
    durationMinutes: number;
  }[];
  service60Id = services.find((s) => s.durationMinutes === 60)!.id;
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await app.close();
});

describe('Fase 6 — Casos límite de clientes, sesiones y permisos', () => {
  it('limita a 3 las citas futuras activas por un mismo cliente (anti-acaparamiento)', async () => {
    const b = await createBarber('max3');
    const date = futureWorkDate(28);
    const sameClient = {
      firstName: 'Laura',
      lastName: 'Gómez',
      phone: nextPhone(),
      email: 'laura@example.com',
    };

    for (const hm of ['08:00', '10:00', '14:00']) {
      await http
        .post(api('/public/appointments'))
        .send({
          client: sameClient,
          acceptDataPolicy: true,
          serviceId: service60Id,
          barberId: b.id,
          startsAt: slotIso(date, hm),
        })
        .expect(201);
    }

    const fourth = await http.post(api('/public/appointments')).send({
      client: sameClient,
      acceptDataPolicy: true,
      serviceId: service60Id,
      barberId: b.id,
      startsAt: slotIso(date, '16:00'),
    });
    expect(fourth.status).toBe(409);
    expect(fourth.body.code).toBe('TOO_MANY_ACTIVE');
  });

  it('cambio de contraseña propia revoca el refresh token anterior y exige la clave nueva', async () => {
    const b = await createBarber('chpwd');
    const login1 = await http.post(api('/auth/login')).send({ email: b.email, password: PASSWORD });
    const cookie1 = (login1.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const newPwd = 'Nueva-Clave-Barbero-987';
    await http
      .patch(api('/auth/password'))
      .set(bearer(login1.body.accessToken))
      .send({ currentPassword: 'incorrecta', newPassword: newPwd })
      .expect(401);

    await http
      .patch(api('/auth/password'))
      .set(bearer(login1.body.accessToken))
      .send({ currentPassword: PASSWORD, newPassword: newPwd })
      .expect(204);

    // El refresh token antiguo quedó revocado y la clave vieja ya no entra
    await http.post(api('/auth/refresh')).set('Cookie', cookie1).expect(401);
    await http.post(api('/auth/login')).send({ email: b.email, password: PASSWORD }).expect(401);
    await http.post(api('/auth/login')).send({ email: b.email, password: newPwd }).expect(200);
  });

  it('impide que un administrador desactive su propia cuenta', async () => {
    const res = await http
      .patch(api(`/users/${adminUserId}/active`))
      .set(bearer(adminToken))
      .send({ isActive: false, reason: 'Intento accidental de auto-bloqueo' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SELF_DEACTIVATION');
  });
});

describe('Fase 6 — Alternativas de disponibilidad, snapshot de servicio y concurrencia cruzada', () => {
  it('ofrece nextAvailableDate cuando un barbero tiene todo el día bloqueado (sin asignar otro automáticamente)', async () => {
    const b = await createBarber('altdate');
    const fullDay = futureWorkDate(30);
    const expectedNext = futureWorkDate(31);

    await http
      .post(api('/me/time-blocks'))
      .set(bearer(b.token))
      .send({
        type: 'DAY_OFF',
        startsAt: slotIso(fullDay, '08:00'),
        endsAt: slotIso(fullDay, '19:00'),
        reason: 'Día libre completo',
      })
      .expect(201);

    const av = await http
      .get(api(`/public/availability?serviceId=${service60Id}&date=${fullDay}`))
      .expect(200);
    const entry = av.body.barbers.find((x: { barberId: string }) => x.barberId === b.id);
    expect(entry.slots).toEqual([]);
    expect(entry.nextAvailableDate).toBe(expectedNext);
  });

  it('cambiar la duración de un servicio no altera el durationSnapshot de citas ya confirmadas', async () => {
    const b = await createBarber('snap');
    const date = futureWorkDate(32);

    const srv = await http
      .post(api('/services'))
      .set(bearer(adminToken))
      .send({ name: `Ritual Barba ${RUN}`, durationMinutes: 60, price: 40000 })
      .expect(201);

    await http
      .post(api('/public/appointments'))
      .send({
        client: { firstName: 'Pedro', lastName: 'Soto', phone: nextPhone(), email: 'p@s.com' },
        acceptDataPolicy: true,
        serviceId: srv.body.id,
        barberId: b.id,
        startsAt: slotIso(date, '09:00'),
      })
      .expect(201);

    await http
      .patch(api(`/services/${srv.body.id}`))
      .set(bearer(adminToken))
      .send({ durationMinutes: 90, reason: 'Ampliación del ritual' })
      .expect(200);

    const existing = await prisma.appointment.findFirstOrThrow({
      where: { barberId: b.id, serviceId: srv.body.id },
    });
    expect(existing.durationSnapshot).toBe(60);
  });

  it('carrera simultánea reprogramación vs. nueva reserva pública al mismo horario: exactamente una gana', async () => {
    const b = await createBarber('raceres');
    const date = futureWorkDate(33);

    await http
      .post(api('/public/appointments'))
      .send({
        client: { firstName: 'Mario', lastName: 'Díaz', phone: nextPhone(), email: 'm@d.com' },
        acceptDataPolicy: true,
        serviceId: service60Id,
        barberId: b.id,
        startsAt: slotIso(date, '08:00'),
      })
      .expect(201);

    const existing = await prisma.appointment.findFirstOrThrow({ where: { barberId: b.id } });
    const targetStart = slotIso(date, '15:00');

    const [resched, publicBook] = await Promise.all([
      http
        .patch(api(`/appointments/${existing.id}`))
        .set(bearer(b.token))
        .send({ startsAt: targetStart, reason: 'Mover a las 3 p. m.' }),
      http.post(api('/public/appointments')).send({
        client: { firstName: 'Luis', lastName: 'Rojas', phone: nextPhone(), email: 'l@r.com' },
        acceptDataPolicy: true,
        serviceId: service60Id,
        barberId: b.id,
        startsAt: targetStart,
      }),
    ]);

    const winners = [resched.status === 200, publicBook.status === 201].filter(Boolean).length;
    expect(winners).toBe(1);

    const atTarget = await prisma.appointment.count({
      where: { barberId: b.id, status: 'CONFIRMED', startsAt: new Date(targetStart) },
    });
    expect(atTarget).toBe(1);
  });
});

describe('Fase 6 — Traspaso entre barberos, ventana de cancelación, estados y worker WhatsApp', () => {
  it('solo el ADMIN puede reasignar una cita a otro barbero; el BARBER recibe 403', async () => {
    const [b1, b2] = [await createBarber('mv1'), await createBarber('mv2')];
    const date = futureWorkDate(34);
    const start = slotIso(date, '10:00');

    const created = await http
      .post(api('/appointments'))
      .set(bearer(b1.token))
      .send({
        client: { firstName: 'Jorge', lastName: 'Paz', phone: nextPhone(), email: 'j@p.com' },
        acceptDataPolicy: true,
        serviceId: service60Id,
        startsAt: start,
      })
      .expect(201);

    await http
      .patch(api(`/appointments/${created.body.id}`))
      .set(bearer(b1.token))
      .send({ startsAt: start, barberId: b2.id, reason: 'Intento de pasar a colega' })
      .expect(403);

    const moved = await http
      .patch(api(`/appointments/${created.body.id}`))
      .set(bearer(adminToken))
      .send({ startsAt: start, barberId: b2.id, reason: 'Reasignación por administración' })
      .expect(200);
    expect(moved.body.barber.id).toBe(b2.id);
  });

  it('impide cancelar al cliente cuando la ventana clientCancelHours ya cerró y prohíbe marcar COMPLETED una cita futura', async () => {
    const b = await createBarber('win');
    const date = futureWorkDate(35);
    const pub = await http
      .post(api('/public/appointments'))
      .send({
        client: { firstName: 'Sofía', lastName: 'Vera', phone: nextPhone(), email: 's@v.com' },
        acceptDataPolicy: true,
        serviceId: service60Id,
        barberId: b.id,
        startsAt: slotIso(date, '11:00'),
      })
      .expect(201);

    const appt = await prisma.appointment.findFirstOrThrow({ where: { barberId: b.id } });

    // No se puede marcar COMPLETED antes de que comience
    const earlyComplete = await http
      .post(api(`/appointments/${appt.id}/status`))
      .set(bearer(b.token))
      .send({ status: 'COMPLETED' });
    expect(earlyComplete.status).toBe(409);
    expect(earlyComplete.body.code).toBe('INVALID_STATE');

    // Movemos startsAt en BD a dentro de 30 minutos (menor que clientCancelHours = 2 h) para probar cierre de ventana
    const in30Min = new Date(Date.now() + 30 * 60_000);
    const in90Min = new Date(Date.now() + 90 * 60_000);
    await prisma.appointment.update({
      where: { id: appt.id },
      data: { startsAt: in30Min, endsAt: in90Min },
    });

    const detail = await http.get(api(`/public/appointments/${pub.body.token}`)).expect(200);
    expect(detail.body.canCancel).toBe(false);

    const closedCancel = await http.post(api(`/public/appointments/${pub.body.token}/cancel`));
    expect(closedCancel.status).toBe(409);
    expect(closedCancel.body.code).toBe('CANCEL_WINDOW_CLOSED');

    // Cuando la cita ya inició (startsAt <= now), sí permite marcar COMPLETED
    const started5MinAgo = new Date(Date.now() - 5 * 60_000);
    await prisma.appointment.update({
      where: { id: appt.id },
      data: { startsAt: started5MinAgo, endsAt: new Date(Date.now() + 55 * 60_000) },
    });
    const completed = await http
      .post(api(`/appointments/${appt.id}/status`))
      .set(bearer(b.token))
      .send({ status: 'COMPLETED' })
      .expect(201);
    expect(completed.body.status).toBe('COMPLETED');
  });

  it('ciclo completo de cola WhatsApp: reclamo SKIP LOCKED, envío exitoso SENT y agotamiento de 5 reintentos -> FAILED', async () => {
    const b = await createBarber('wq');
    const date = futureWorkDate(36);

    await http
      .post(api('/public/appointments'))
      .send({
        client: { firstName: 'Camilo', lastName: 'Mora', phone: nextPhone(), email: 'c@m.com' },
        acceptDataPolicy: true,
        serviceId: service60Id,
        barberId: b.id,
        startsAt: slotIso(date, '09:00'),
      })
      .expect(201);

    const appt = await prisma.appointment.findFirstOrThrow({ where: { barberId: b.id } });
    const confirmation = await prisma.notification.findFirstOrThrow({
      where: { appointmentId: appt.id, type: 'CONFIRMATION' },
    });
    const reminder = await prisma.notification.findFirstOrThrow({
      where: { appointmentId: appt.id, type: 'REMINDER_24H' },
    });

    // 1) Despacho exitoso -> SENT con providerMessageId
    vi.spyOn(whatsapp, 'send').mockResolvedValueOnce({ providerMessageId: 'wamid.OK_001' });
    await notifications.dispatchOne(confirmation.id);
    const sentRow = await prisma.notification.findUniqueOrThrow({ where: { id: confirmation.id } });
    expect(sentRow.status).toBe('SENT');
    expect(sentRow.attempts).toBe(1);
    expect(sentRow.providerMessageId).toBe('wamid.OK_001');
    expect(sentRow.sentAt).not.toBeNull();

    // 2) Fallos consecutivos con backoff hasta MAX_NOTIFICATION_ATTEMPTS (5) -> FAILED
    vi.spyOn(whatsapp, 'send').mockRejectedValue(new Error('Meta timeout temporal'));
    for (let attempt = 1; attempt <= MAX_NOTIFICATION_ATTEMPTS; attempt++) {
      await notifications.dispatchOne(reminder.id);
      const current = await prisma.notification.findUniqueOrThrow({ where: { id: reminder.id } });
      expect(current.attempts).toBe(attempt);
      if (attempt < MAX_NOTIFICATION_ATTEMPTS) {
        expect(current.status).toBe('PENDING');
        expect(current.nextRetryAt).not.toBeNull();
      } else {
        expect(current.status).toBe('FAILED');
        expect(current.nextRetryAt).toBeNull();
        expect(current.lastError).toContain('Meta timeout temporal');
      }
    }
  });
});
