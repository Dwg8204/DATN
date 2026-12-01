import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { CatalogInvalidationInterceptor } from '../../../common/cache/catalog-invalidation.interceptor';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuthUser } from '../../auth/types/auth-user.type';
import { ListTestsQueryDto } from '../../../common/tests/list-tests-query.dto';
import { SaveFullTestDto, SetVersionDto } from '../dto/admin-full-tests.dto';
import { AdminFullTestsService } from '../services/admin-full-tests.service';

@Controller('admin')
@Roles('ADMIN')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(CatalogInvalidationInterceptor)
export class AdminFullTestsController {
  constructor(private readonly sets: AdminFullTestsService) {}

  @Get('full-tests')
  list(@Query() query: ListTestsQueryDto) {
    return this.sets.list(query);
  }

  @Get('full-tests/candidates')
  candidates(@Query() query: ListTestsQueryDto) {
    return this.sets.candidates(query.purpose ?? 'EXAM');
  }

  @Get('tests/:id/snapshots/:snapshotId/preview')
  snapshot(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('snapshotId', ParseUUIDPipe) snapshotId: string,
  ) {
    return this.sets.previewChild(id, snapshotId);
  }

  @Get('tests/:id/used-by-full-tests')
  usedBy(@Param('id', ParseUUIDPipe) id: string) {
    return this.sets.usedBy(id);
  }

  @Get('full-tests/:id/preview')
  preview(@Param('id', ParseUUIDPipe) id: string) {
    return this.sets.get(id);
  }

  @Post('full-tests')
  create(@CurrentUser() user: AuthUser, @Body() dto: SaveFullTestDto) {
    return this.sets.save(user.id, dto);
  }

  @Patch('full-tests/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveFullTestDto,
  ) {
    return this.sets.save(user.id, dto, id);
  }

  @Post('full-tests/:id/publish')
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SetVersionDto,
  ) {
    return this.sets.changeStatus(id, user.id, dto.version, 'publish');
  }

  @Post('full-tests/:id/archive')
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SetVersionDto,
  ) {
    return this.sets.changeStatus(id, user.id, dto.version, 'archive');
  }
}
