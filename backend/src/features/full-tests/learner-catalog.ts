import { ExecutionContext } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  Body,
  Controller,
  Get,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { IsIn, IsObject, IsOptional } from "class-validator";
import { randomInt } from "node:crypto";
import { DataSource } from "typeorm";
import { RedisCacheService } from "../../common/cache/redis-cache.service";
import { ApplicationError } from "../../common/errors/application.error";
import { ListTestsQueryDto } from "../../common/tests/list-tests-query.dto";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { AuthUser } from "../auth/types/auth-user.type";
import {
  AttemptPurpose,
  SkillComponent,
} from "../test-attempts/types/attempt.type";
import { Child, childQuery, selection } from "./session-selection";
import { DEFAULT_ORDER, DURATION_MINUTES, eligible, FullTestSnapshot } from "./full-test.policy";
import { SessionPurposeDto } from "./session.dto";

class CatalogQuery extends ListTestsQueryDto {
  @IsOptional() @IsIn([...DEFAULT_ORDER]) component?: SkillComponent;
  @IsOptional() @IsIn(["done", "notDone", "active"]) state?: string;
}
class RandomDto extends SessionPurposeDto {
  @IsOptional() @IsObject() keep?: Partial<Record<SkillComponent, string>>;
}
function page<T extends { title: string; state: string }>(
  rows: T[],
  q: CatalogQuery,
) {
  const search = q.search?.trim().toLowerCase() ?? "";
  const filtered = rows.filter(
    (row) =>
      (!q.state || q.state === row.state) &&
      row.title.toLowerCase().includes(search),
  );
  return {
    items: filtered.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
    total: filtered.length,
  };
}
@Injectable()
export class LearnerCatalog {
  constructor(
    private readonly db: DataSource,
    private readonly cache: RedisCacheService,
  ) {}
  async sets(purpose: AttemptPurpose, user?: string) {
    const sets = await this.cache.catalog("full-test-sets", { purpose }, () =>
      this.db.query<Array<{ id: string; snapshot: FullTestSnapshot }>>(
        `SELECT t.id,s.snapshot FROM tests t JOIN test_snapshots s ON s.id=t.published_snapshot_id
       WHERE t.component='FULL_TEST' AND t.status='PUBLISHED' AND t.purpose=$1 ORDER BY t.updated_at DESC,t.id`,
        [purpose],
      ),
    );
    const history = user
      ? await this.db.query(
          `SELECT DISTINCT ON(s.test_id) s.test_id,a.id,a.status,
      ARRAY(SELECT c.component::text FROM test_attempts c WHERE c.full_test_attempt_id=a.id AND c.status='SUBMITTED') AS completed,
      first_value(a.id) OVER w AS latest_result,first_value(a.estimated_cefr) OVER w AS estimated_cefr,
      count(*) FILTER(WHERE a.status='SUBMITTED') OVER(PARTITION BY s.test_id)::int AS attempts FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id
      WHERE a.student_id=$1 AND a.component='FULL_TEST' AND a.purpose=$2 WINDOW w AS (PARTITION BY s.test_id ORDER BY (a.status='SUBMITTED') DESC,a.started_at DESC) ORDER BY s.test_id,a.started_at DESC`,
          [user, purpose],
        )
      : [];
    return sets.map(({ id, snapshot }) => {
      const last = history.find((h: { test_id: string }) => h.test_id === id);
      return {
        id,
        ...snapshot.details,
        order: snapshot.order,
        components: snapshot.components,
        completed: last?.completed ?? [],
        attempts: last?.attempts ?? 0,
        sessionId: last?.id,
        lastResult: last?.attempts ? last.latest_result : null,
        cefr: last?.estimated_cefr,
        state:
          last?.status === "IN_PROGRESS"
            ? "active"
            : last?.attempts
              ? "done"
              : "notDone",
      };
    });
  }
  async candidates(purpose: AttemptPurpose, user: string) {
    const pins = await this.cache.catalog(
      "full-test-candidates",
      { purpose },
      async () => {
        const rows: Child[] = await this.db.query(
          childQuery +
            ` WHERE t.purpose=$1 AND t.scope='FULL_SKILL' AND t.component<>'FULL_TEST' AND t.status='PUBLISHED'
        AND t.published_snapshot_id=s.id AND NOT t.is_placement ORDER BY t.title,t.id`,
          [purpose],
        );
        return rows.flatMap((r) =>
          r.component !== "FULL_TEST" &&
          eligible(r, r.component, purpose, r.snapshot)
            ? [selection(r, r.component)]
            : [],
        );
      },
    );
    const rows = await this.db.query(
      `SELECT s.test_id,count(*)::int AS n FROM test_attempts a JOIN test_snapshots s ON s.id=a.snapshot_id
      WHERE a.student_id=$1 AND a.purpose=$2 AND a.status='SUBMITTED' AND a.component<>'FULL_TEST' GROUP BY s.test_id`,
      [user, purpose],
    );
    const counts = new Map<string, number>(
      rows.map((r: { test_id: string; n: number }) => [r.test_id, r.n]),
    );
    return pins.map((p) => ({
      ...p,
      attempts: counts.get(p.testId) ?? 0,
      state: counts.has(p.testId) ? "done" : "notDone",
    }));
  }
}
@Injectable()
class CatalogIdentityGuard extends JwtAuthGuard {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    if (!req.cookies?.aptimate_access_token && !req.headers.authorization)
      return true;
    return super.canActivate(context);
  }
}
@Controller("full-tests")
export class LearnerCatalogController {
  constructor(
    private readonly catalog: LearnerCatalog,
    private readonly config: ConfigService,
  ) {}
  @Get("settings") settings() {
    return {
      durationMinutes: DURATION_MINUTES,
      speaking: String(this.config.get("SPEAKING_AI_ENABLED")) === "true",
      writing: String(this.config.get("WRITING_AI_ENABLED")) === "true",
    };
  }
  @UseGuards(CatalogIdentityGuard)
  @Get("sets")
  async sets(@Query() q: CatalogQuery, @CurrentUser() u: AuthUser) {
    return page(await this.catalog.sets(q.purpose ?? "EXAM", u?.id), q);
  }
  @UseGuards(CatalogIdentityGuard)
  @Get("sets/:id")
  async set(
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: CatalogQuery,
    @CurrentUser() u: AuthUser,
  ) {
    const found = (await this.catalog.sets(q.purpose ?? "EXAM", u?.id)).find(
      (row) => row.id === id,
    );
    if (!found)
      throw new ApplicationError(
        "FULL_TEST_NOT_FOUND",
        "Full Test unavailable.",
        404,
      );
    return found;
  }
  @UseGuards(JwtAuthGuard)
  @Get("candidates")
  async candidates(@Query() q: CatalogQuery, @CurrentUser() u: AuthUser) {
    return page(
      (await this.catalog.candidates(q.purpose ?? "EXAM", u.id)).filter(
        (row) => !q.component || row.component === q.component,
      ),
      q,
    );
  }
  @UseGuards(JwtAuthGuard)
  @Post("random-preview")
  async random(@Body() dto: RandomDto, @CurrentUser() u: AuthUser) {
    const pool = await this.catalog.candidates(dto.purpose, u.id);
    const missing = DEFAULT_ORDER.filter(skill => !pool.some(row => row.component === skill));
    if (missing.length) throw new ApplicationError('FULL_TEST_COMPONENT_UNAVAILABLE', 'Missing eligible tests.', 409, { components: missing });
    return {
      items: DEFAULT_ORDER.flatMap((skill) => {
        const options = pool.filter((row) => row.component === skill);
        const kept = options.find((row) => row.testId === dto.keep?.[skill]);
        const fresh = options.filter((row) => !row.attempts);
        const choices = fresh.length ? fresh : options;
        return kept
          ? [kept]
          : choices.length
            ? [choices[randomInt(choices.length)]]
            : [];
      }),
    };
  }
}
