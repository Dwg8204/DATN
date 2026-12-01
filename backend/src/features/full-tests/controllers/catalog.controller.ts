import { ConfigService } from '@nestjs/config';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { ApplicationError } from '../../../common/errors/application.error';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { AuthUser } from '../../auth/types/auth-user.type';

import { DURATION_MINUTES } from '../full-test.policy';

import { CatalogQuery, RandomDto } from '../dto/catalog.dto';
import { CatalogIdentityGuard } from '../guards/catalog-identity.guard';
import { FullTestCatalogService } from '../services/full-test-catalog.service';
function page<T extends { title: string; state: string }>(
  rows: T[],
  query: CatalogQuery,
) {
  const search = query.search?.trim().toLowerCase() ?? '';
  const filtered = rows.filter(
    (row) =>
      (!query.state || query.state === row.state) &&
      row.title.toLowerCase().includes(search),
  );
  return {
    items: filtered.slice(
      (query.page - 1) * query.pageSize,
      query.page * query.pageSize,
    ),
    total: filtered.length,
  };
}
@Controller('full-tests')
export class LearnerCatalogController {
  constructor(
    private readonly catalog: FullTestCatalogService,
    private readonly config: ConfigService,
  ) {}
  @Get('settings') settings() {
    return {
      durationMinutes: DURATION_MINUTES,
      speaking: String(this.config.get('SPEAKING_AI_ENABLED')) === 'true',
      writing: String(this.config.get('WRITING_AI_ENABLED')) === 'true',
    };
  }
  @UseGuards(CatalogIdentityGuard)
  @Get('sets')
  async sets(@Query() query: CatalogQuery, @CurrentUser() user: AuthUser) {
    return page(
      await this.catalog.sets(query.purpose ?? 'EXAM', user?.id),
      query,
    );
  }
  @UseGuards(CatalogIdentityGuard)
  @Get('sets/:id')
  async set(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CatalogQuery,
    @CurrentUser() user: AuthUser,
  ) {
    const found = (
      await this.catalog.sets(query.purpose ?? 'EXAM', user?.id)
    ).find((row) => row.id === id);
    if (!found)
      throw new ApplicationError(
        'FULL_TEST_NOT_FOUND',
        'Full Test unavailable.',
        404,
      );
    return found;
  }
  @UseGuards(JwtAuthGuard)
  @Get('candidates')
  async candidates(
    @Query() query: CatalogQuery,
    @CurrentUser() user: AuthUser,
  ) {
    return page(
      (await this.catalog.candidates(query.purpose ?? 'EXAM', user.id)).filter(
        (row) => !query.component || row.component === query.component,
      ),
      query,
    );
  }
  @UseGuards(JwtAuthGuard)
  @Post('random-preview')
  async random(@Body() dto: RandomDto, @CurrentUser() user: AuthUser) {
    return this.catalog.randomPreview(dto, user.id);
  }
}
