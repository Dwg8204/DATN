import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApplicationError } from '../../common/errors/application.error';

@Injectable()
export class ExamAssistanceGuard implements CanActivate {
  constructor(private readonly db: DataSource) {}
  async canActivate(context: ExecutionContext) {
    const { user } = context.switchToHttp().getRequest();
    const [active] = await this.db.query(
      `SELECT id FROM test_attempts WHERE student_id=$1 AND component='FULL_TEST'
      AND purpose='EXAM' AND status='IN_PROGRESS' LIMIT 1`,
      [user.id],
    );
    if (active)
      throw new ApplicationError(
        'FULL_TEST_ASSISTANCE_LOCKED',
        'Assistance is unavailable during a Full Test exam.',
        403,
      );
    return true;
  }
}
