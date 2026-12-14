import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import { json, urlencoded, type Request } from 'express';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/http-exception.filter.js';

/** Configuración común de la app (la usan main.ts y las pruebas e2e para ser idénticas). */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);

  // Detrás de Nginx/Cloudflare en producción, confía en el primer salto para leer la IP real en rate-limit y auditoría.
  if (config.get('NODE_ENV') === 'production' || config.get('TRUST_PROXY') === 'true') {
    const httpAdapter = app.getHttpAdapter().getInstance() as { set?: (k: string, v: unknown) => void };
    httpAdapter.set?.('trust proxy', 1);
  }

  app.use(helmet());
  app.use(json({ limit: '64kb' }));
  app.use(urlencoded({ extended: true, limit: '64kb' }));
  app.use(cookieParser());
  app.setGlobalPrefix('api/v1');

  const allowedList = String(config.get('CORS_ORIGIN'))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.enableCors({
    credentials: true,
    origin: (
      reqOrigin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!reqOrigin || allowedList.includes(reqOrigin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
  });

  // Middleware previo para permitir peticiones same-origin servidas por el propio proxy inverso Nginx
  app.use((req: Request, _res: unknown, next: () => void) => {
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] ?? req.headers.host;
    if (origin && host) {
      try {
        if (new URL(origin).host === String(host).split(',')[0].trim() && !allowedList.includes(origin)) {
          allowedList.push(origin);
        }
      } catch {
        // Origen malformado: será rechazado por CORS.
      }
    }
    next();
  });

  // Los DTO rechazan campos desconocidos y convierten tipos de forma segura.
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
}
