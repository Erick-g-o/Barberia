// Seed de producción en ESM puro (no requiere tsx ni TypeScript en el contenedor runtime).
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

const INITIAL_BARBERS = [
  { displayName: 'Mateo Ríos', email: 'mateo@barberia.local' },
  { displayName: 'Santiago Morales', email: 'santiago@barberia.local' },
  { displayName: 'Andrés Castaño', email: 'andres@barberia.local' },
  { displayName: 'Sebastián Vargas', email: 'sebastian@barberia.local' },
  { displayName: 'Nicolás Herrera', email: 'nicolas@barberia.local' },
];

async function main() {
  const shop = await prisma.shopSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });

  const initialServices = [
    { name: 'Corte de cabello', durationMinutes: 60, price: 35000, category: 'CORTE' },
    { name: 'Corte + barba + cejas', durationMinutes: 90, price: 50000, category: 'CORTE' },
  ];
  for (const s of initialServices) {
    if (!(await prisma.service.findFirst({ where: { name: s.name } }))) {
      await prisma.service.create({ data: s });
      console.log(`Servicio creado: ${s.name}`);
    }
  }

  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) return;

  if (!(await prisma.user.findUnique({ where: { email } }))) {
    await prisma.user.create({
      data: { email, passwordHash: await argon2.hash(password), role: 'ADMIN' },
    });
    console.log(`Administrador creado: ${email}`);
  }

  if (process.env.SEED_BARBERS !== 'false' && (await prisma.barber.count()) === 0) {
    const barberHash = await argon2.hash(process.env.SEED_BARBER_PASSWORD || password);
    for (const b of INITIAL_BARBERS) {
      await prisma.barber.create({
        data: {
          displayName: b.displayName,
          user: { create: { email: b.email, passwordHash: barberHash, role: 'BARBER' } },
          workingSchedules: {
            create: Array.from({ length: 7 }, (_, weekday) => ({
              weekday,
              startTime: shop.openTime,
              endTime: shop.closeTime,
              breakStart: weekday !== 0 ? '12:30' : null,
              breakEnd: weekday !== 0 ? '13:30' : null,
              isWorking: weekday !== 0,
            })),
          },
        },
      });
      console.log(`Barbero inicial creado: ${b.displayName}`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
