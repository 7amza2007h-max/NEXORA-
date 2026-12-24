import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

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
