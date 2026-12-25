import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });

  // Behind Vercel's proxy the client address is in X-Forwarded-For; without this all users share one rate limit.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req: any, res: any, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  app.setGlobalPrefix('api');

  const normalizeOrigin = (value?: string) =>
    value?.trim().replace(/\/+$/, '');

  const allowedOrigins = new Set<string>(
    [
      'http://localhost:3000',
      'https://localhost',
      'capacitor://localhost',
      'https://nexora-8wo.pages.dev',
      normalizeOrigin(process.env.WEB_ORIGIN)
    ].filter((value): value is string => Boolean(value))
  );

  app.enableCors({
    origin: (origin, callback) => {
      const normalized = normalizeOrigin(origin);

      if (!normalized || allowedOrigins.has(normalized)) {
        return callback(null, true);
      }

      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
    optionsSuccessStatus: 204
  });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true })
  );

  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads/'
  });

  const port = Number(process.env.PORT || process.env.API_PORT || 4000);

  await app.listen(port);

  console.log(`NEXORA API running at http://localhost:${port}/api`);
}

bootstrap();
