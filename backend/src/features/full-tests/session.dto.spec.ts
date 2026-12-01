import { ValidationPipe } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DEFAULT_ORDER } from './full-test.policy';
import { CreateSessionDto } from './dto/session.dto';

describe('Full Test selection payload', () => {
  const validate = (body: object) =>
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }).transform(
      { sessionId: randomUUID(), purpose: 'EXAM', ...body },
      { type: 'body', metatype: CreateSessionDto },
    );
  const testIds = Object.fromEntries(
    DEFAULT_ORDER.map((skill) => [skill, randomUUID()]),
  );
  it('accepts a preset ID or five skill IDs', async () => {
    await validate({ source: 'PRESET', setTestId: randomUUID() });
    await validate({ source: 'RANDOM', testIds });
  });
  it.each([
    { source: 'PRESET' },
    { source: 'MANUAL', testIds: {} },
    { source: 'PRESET', setTestId: randomUUID(), testIds },
    { source: 'RANDOM', testIds: { ...testIds, READING: 'wrong' } },
  ])('rejects invalid selection at the HTTP boundary', async (body) => {
    await expect(validate(body)).rejects.toMatchObject({ status: 400 });
  });
});
