import { EntityManager } from 'typeorm';
import { FullTestSessionsRepository } from './full-test-sessions.repository';
export async function hasRunningExam(
  manager: EntityManager,
  studentId: string,
) {
  return Boolean(
    await FullTestSessionsRepository.activeId(manager, studentId, 'EXAM', true),
  );
}
