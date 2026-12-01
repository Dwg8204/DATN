import { FullTestEligibilityModule } from './policies/full-test-eligibility.module';
import { FullTestResultsService } from './services/full-test-results.service';
import { LearnerCatalogController } from './controllers/catalog.controller';
import { FullTestCatalogService } from './services/full-test-catalog.service';
import { SessionsController } from './controllers/sessions.controller';
import { FullTestSessionsService } from './services/full-test-sessions.service';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TestAttemptsModule } from '../test-attempts/test-attempts.module';
import { PersonalizationProgressModule } from '../personalization/personalization-progress.module';
import { AttemptExpiryWorker } from '../test-attempts/workers/attempt-expiry.worker';
import { AdminFullTestsController } from './controllers/admin-full-tests.controller';
import { AdminFullTestsService } from './services/admin-full-tests.service';

@Module({
  imports: [
    FullTestEligibilityModule,
    AuthModule,
    TestAttemptsModule,
    PersonalizationProgressModule,
  ],
  controllers: [
    LearnerCatalogController,
    SessionsController,
    AdminFullTestsController,
  ],
  providers: [
    FullTestResultsService,
    FullTestCatalogService,
    FullTestSessionsService,
    AdminFullTestsService,
    AttemptExpiryWorker,
  ],
})
export class FullTestsModule {}
