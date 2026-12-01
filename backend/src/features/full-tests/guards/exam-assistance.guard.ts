import { hasRunningExam } from '../repositories/running-exam';
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApplicationError } from '../../../common/errors/application.error';

@Injectable()
export class ExamAssistanceGuard implements CanActivate {
  constructor(private readonly db: DataSource) {}
  async canActivate(context: ExecutionContext) {
    const { user } = context.switchToHttp().getRequest();
    if (await hasRunningExam(this.db.manager, user.id))
      throw new ApplicationError(
        'FULL_TEST_ASSISTANCE_LOCKED',
        'Assistance is unavailable during a Full Test exam.',
        403,
      );
    return true;
  }
}
