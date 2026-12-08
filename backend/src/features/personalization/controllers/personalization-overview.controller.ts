import { loadCycleProgress } from '../repositories/cycle-progress';
import { dynamicEnabled } from '../../../config/personalization-dynamic';
import { RedisCacheService } from "../../../common/cache/redis-cache.service";
import { Controller, Get, Post, HttpCode, Logger, Query, UseGuards } from "@nestjs/common";
import { DataSource } from "typeorm";
import { CurrentUser } from "../../auth/decorators/current-user.decorator";
import { Roles } from "../../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../../auth/guards/roles.guard";
import { AuthUser } from "../../auth/types/auth-user.type";
import { readAbilityProfile } from "../../ai-shared/ability-profile.repository";
import {
  missingPlacement,
  placementTests,
  requiredPlacement,
  suggestedTarget,
} from "../../ai-shared/placement";
import { GoalsService } from "../services/goals.service";
import { SnapshotService } from "../services/snapshot.service";
import { PlanService } from "../services/plan.service";
import { CommentsService } from "../services/comments.service";
import { ReportsService } from "../services/reports.service";
import { PersonalizationClock } from "../services/personalization-clock";
@Controller("me/personalization")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("STUDENT")
export class PersonalizationOverviewController {
  constructor(
    private readonly db: DataSource,
    private readonly goals: GoalsService,
    private readonly snapshots: SnapshotService,
    private readonly plans: PlanService,
    private readonly comments: CommentsService,
    private readonly reports: ReportsService,
    private readonly clock: PersonalizationClock,
    private readonly cache: RedisCacheService,
  ) {}

  @Get("overview") async overview(@CurrentUser() actor: AuthUser, @Query("refresh") refresh?: string) {
    const abilityRequest = readAbilityProfile(
      this.db.manager,
      actor.id,
      this.clock.now(),
    );
    const [
      { current, schedule },
      comment,
      recentReports,
      ability,
      tests,
      commentNeedsSync,
    ] = await Promise.all([
      this.cache.getOrLoad(dynamicEnabled() ? "dashboard-plan-progress:dynamic" : "dashboard-plan-progress:v1", actor.id, 30, async () => {
        const profile = await abilityRequest;
        const [current, schedule] = await Promise.all([
          this.snapshots.current(actor, profile),
          this.plans.current(actor, profile),
        ]);
        return { current, schedule };
      }, refresh === "1"),
      this.comments.current(actor),
      this.reports.list(actor.id, undefined),
      abilityRequest,
      placementTests(this.db.manager),
      this.comments.needsSync(actor),
    ]);
    const missing = missingPlacement(ability);
    const cycle = dynamicEnabled() && current.goal ? await this.db.manager.query(
      'SELECT *,start_date::text start_date FROM learning_goals WHERE id=$1 AND user_id=$2',[current.goal.id,actor.id])
      .then(rows=>rows[0] ? loadCycleProgress(this.db.manager,rows[0],this.clock.now()) : null)
      .catch(error=>{ new Logger('PersonalizationOverview').warn(`Bỏ qua thẻ chu kỳ: ${(error as Error).message}`); return null; }) : null;
    return {
      ...(cycle && {cycle}),
      goal: current.goal,
      progress: current.snapshot
        ? {
            goal: current.snapshot.goal,
            band: current.snapshot.band,
            habit: current.snapshot.habit,
          }
        : null,
      profile: {
        ...ability,
        placement: {
          required: requiredPlacement(),
          missing,
          complete: missing.length === 0,
          tests,
        },
        suggestedTargetCefr: suggestedTarget(ability),
      },
      plan: schedule.plan,
      today: schedule.today,
      comment,
      recentReports: recentReports.items.slice(0, 3),
      needsSync:
        !!(
          current.goal &&
          (current.goal.effectiveStatus === "ENDING" || !schedule.plan)
        ) || schedule.needsPlacementReplan || commentNeedsSync,
    };
  }

  @Post("sync") @HttpCode(200) async sync(@CurrentUser() actor: AuthUser) {
    await this.db.transaction(async (manager) => {
      const timezone = await this.goals.lockUser(manager, actor.id);
      const active = await this.goals.reconcile(
        manager,
        actor.id,
        this.clock.now(),
      );
      if (active) await this.plans.ensureLocked(manager, actor, active.goal);
      await this.comments.syncLocked(actor, manager, timezone);
    });
    return { synced: true };
  }
}
