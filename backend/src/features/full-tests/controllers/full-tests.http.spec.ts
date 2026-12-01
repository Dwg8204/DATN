import { randomUUID } from 'node:crypto';
import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { createValidationPipe } from '../../../common/validation/create-validation.pipe';
import { HttpExceptionFilter } from '../../../common/filters/http-exception.filter';
import { ApplicationError } from '../../../common/errors/application.error';
import { CatalogInvalidationInterceptor } from '../../../common/cache/catalog-invalidation.interceptor';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AdminFullTestsService } from '../services/admin-full-tests.service';
import { FullTestSessionsService } from '../services/full-test-sessions.service';
import { FullTestResultsService } from '../services/full-test-results.service';
import { SessionsController } from './sessions.controller';
import { AdminFullTestsController } from './admin-full-tests.controller';

describe('Full Test HTTP contract', () => {
  let app: INestApplication;
  const owner = randomUUID(),
    id = randomUUID();
  const sessions = { read: jest.fn(), create: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SessionsController, AdminFullTestsController],
      providers: [
        { provide: FullTestSessionsService, useValue: sessions },
        { provide: FullTestResultsService, useValue: {} },
        { provide: AdminFullTestsService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { id: owner, role: 'ADMIN' };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .overrideInterceptor(CatalogInvalidationInterceptor)
      .useValue({
        intercept: (_ctx: unknown, next: { handle(): unknown }) =>
          next.handle(),
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });
  afterAll(() => app.close());
  it('rejects incomplete selections and invalid admin payloads at the boundary', async () => {
    await request(app.getHttpServer())
      .post('/full-tests/sessions')
      .send({ sessionId: id, purpose: 'EXAM', source: 'MANUAL', testIds: {} })
      .expect(400);
    await request(app.getHttpServer())
      .post('/admin/full-tests')
      .send({
        title: 'Test',
        purpose: 'EXAM',
        description: '',
        order: [],
        components: [],
        pictureUrl: 'invalid url',
      })
      .expect(400);
    expect(sessions.create).not.toHaveBeenCalled();
  });
  it('passes ownership to session reads and preserves component details', async () => {
    sessions.read.mockRejectedValueOnce(
      ApplicationError.withDetails(
        'FULL_TEST_SELECTION_STALE',
        'Unavailable',
        409,
        {
          components: ['READING'],
        },
      ),
    );
    const { body } = await request(app.getHttpServer())
      .get('/full-tests/sessions/' + id)
      .expect(409);
    expect(sessions.read).toHaveBeenCalledWith(owner, id);
    expect(body.error.details).toEqual({ components: ['READING'] });
  });
});
