import { Logger } from '@nestjs/common';
import { FullTestSessionsRepository } from '../repositories/full-test-sessions.repository';
import { FullTestSessionsService } from '../services/full-test-sessions.service';
import { TestAttemptsRepository } from '../../test-attempts/repositories/test-attempts.repository';
import { TestAttemptsService } from '../../test-attempts/services/test-attempts.service';

it('continues a batch after one failure and excludes that parent until retry time', async () => {
  jest.useFakeTimers();
  try {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const due = jest
      .spyOn(FullTestSessionsRepository, 'dueSessions')
      .mockResolvedValueOnce([
        { id: 'bad', student_id: 'one' },
        { id: 'good', student_id: 'two' },
      ])
      .mockResolvedValue([]);
    const service = new FullTestSessionsService(
      { dataSource: { manager: {} } } as TestAttemptsRepository,
      {} as TestAttemptsService,
    );
    const read = jest
      .spyOn(service, 'read')
      .mockRejectedValueOnce(new Error('bad row'))
      .mockResolvedValueOnce({} as Awaited<ReturnType<typeof service.read>>);
    await service.expireDue();
    expect(read).toHaveBeenCalledWith('two', 'good');
    await service.expireDue();
    expect(due.mock.calls[1][1]).toEqual(['bad']);
    jest.advanceTimersByTime(60001);
    await service.expireDue();
    expect(due.mock.calls[2][1]).toEqual([]);
  } finally {
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
});
