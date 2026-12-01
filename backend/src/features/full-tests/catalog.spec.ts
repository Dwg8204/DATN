import { ConfigService } from '@nestjs/config';
import { ExecutionContext } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RedisCacheService } from '../../common/cache/redis-cache.service';
import { FullTestCatalogService } from './services/full-test-catalog.service';
import { DEFAULT_ORDER } from './full-test.policy';
import { CatalogIdentityGuard } from './guards/catalog-identity.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ExamAssistanceGuard } from './guards/exam-assistance.guard';

describe('Full Test catalog and assistance', () => {
  const user = 'learner';
  const context = (headers: object = {}) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: user }, headers }),
      }),
    }) as ExecutionContext;
  it('allows anonymous catalog access and validates any supplied credentials', () => {
    const jwt = jest
      .spyOn(JwtAuthGuard.prototype, 'canActivate')
      .mockReturnValue(false);
    try {
      const guard = new CatalogIdentityGuard();
      expect(guard.canActivate(context())).toBe(true);
      expect(
        guard.canActivate(context({ authorization: 'Bearer invalid' })),
      ).toBe(false);
      expect(jwt).toHaveBeenCalledTimes(1);
    } finally {
      jwt.mockRestore();
    }
  });
  it.each([true, false])(
    'enforces the active exam lookup (%s)',
    async (active) => {
      const query = jest.fn().mockResolvedValue(active ? [{ id: 'exam' }] : []);
      const guard = new ExamAssistanceGuard({
        manager: { query },
      } as unknown as DataSource);
      if (active)
        await expect(guard.canActivate(context())).rejects.toMatchObject({
          statusCode: 403,
        });
      else await expect(guard.canActivate(context())).resolves.toBe(true);
      expect(query).toHaveBeenCalledWith(expect.any(String), [user, 'EXAM']);
    },
  );
  it('keeps selected tests, prefers unseen tests, and identifies a missing skill', async () => {
    const catalog = new FullTestCatalogService(
      {} as DataSource,
      new RedisCacheService(new ConfigService()),
    );
    const pool = DEFAULT_ORDER.flatMap((component) =>
      [0, 1].map((attempts) => ({
        component,
        testId: component + attempts,
        snapshotId: 'snapshot',
        version: 1,
        title: component,
        durationMinutes: 25,
        attempts,
        state: attempts ? 'done' : 'notDone',
      })),
    );
    const source = jest.spyOn(catalog, 'candidates').mockResolvedValue(pool);
    const preview = await catalog.randomPreview(
      { purpose: 'EXAM', keep: { READING: 'READING1' } },
      user,
    );
    expect(preview.items.map((i) => i.testId)).toEqual(
      DEFAULT_ORDER.map((skill) => skill + (skill === 'READING' ? 1 : 0)),
    );
    source.mockResolvedValue(pool.filter((i) => i.component !== 'SPEAKING'));
    await expect(
      catalog.randomPreview({ purpose: 'EXAM' }, user),
    ).rejects.toMatchObject({
      statusCode: 409,
      details: { components: ['SPEAKING'] },
    });
  });
});

it('returns latest result, CEFR and active state for the signed-in owner', async () => {
  const query = jest
    .fn()
    .mockResolvedValueOnce([
      {
        id: 'set',
        snapshot: { details: { title: 'Example' }, order: [], components: [] },
      },
    ])
    .mockResolvedValueOnce([
      {
        test_id: 'set',
        id: 'current',
        status: 'IN_PROGRESS',
        attempts: 1,
        latest_result: 'submitted',
        estimated_cefr: 'B2',
      },
    ]);
  const service = new FullTestCatalogService(
    { manager: { query } } as unknown as DataSource,
    new RedisCacheService(new ConfigService()),
  );
  expect(await service.sets('EXAM', 'owner')).toMatchObject([
    {
      sessionId: 'current',
      state: 'active',
      lastResult: 'submitted',
      cefr: 'B2',
    },
  ]);
  expect(query.mock.calls[1][1]).toEqual(['owner', 'EXAM']);
});
