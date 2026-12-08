import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { localVocabulary } from './features/productive-evidence/productive-evidence';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import * as cookieParser from 'cookie-parser';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { RequestContextMiddleware } from './common/middleware/request-context.middleware';
import { createValidationPipe } from './common/validation/create-validation.pipe';

async function bootstrap() {
  try {
    localVocabulary();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    Logger.warn('BNC-20 resource missing; vocabulary profiling is disabled.', 'ProductiveEvidence');
  }
  const app = await NestFactory.create(AppModule, { bufferLogs: true, bodyParser: false });
  const config = app.get(ConfigService);
  app.getHttpAdapter().getInstance().set('trust proxy', config.get<number>('TRUST_PROXY_HOPS', 0));
  app.enableShutdownHooks();
  const requestContext = new RequestContextMiddleware();
  app.use(requestContext.use.bind(requestContext));
  // Vocabulary CSV/XLSX imports are parsed in the browser and sent as JSON (up to 5 MB).
  app.use(json({ limit: '6mb' }));
  app.use(urlencoded({ extended: true, limit: '2mb' }));
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin: config.getOrThrow<string>('FRONTEND_ORIGIN'), credentials: true });
  app.setGlobalPrefix(config.get<string>('API_PREFIX', 'api/v1'));
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new RequestLoggingInterceptor());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('AptiMate API')
    .setVersion('1.0')
    .addCookieAuth('aptimate_access_token')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, swaggerConfig));

  await app.listen(config.get<number>('PORT', 3000));
}

void bootstrap();
