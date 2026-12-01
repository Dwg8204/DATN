import { FullTestResultsService } from '../services/full-test-results.service';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { Roles } from '../../auth/decorators/roles.decorator';
import { AuthUser } from '../../auth/types/auth-user.type';
import { SkillComponent } from '../../test-attempts/types/attempt.type';
import { DEFAULT_ORDER } from '../full-test.policy';
import { FullTestSessionsService } from '../services/full-test-sessions.service';
import {
  CreateSessionDto,
  RevisionDto,
  SessionPurposeDto,
} from '../dto/session.dto';

@Controller('full-tests/sessions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('STUDENT', 'ADMIN')
export class SessionsController {
  constructor(
    private readonly sessions: FullTestSessionsService,
    private readonly results: FullTestResultsService,
  ) {}
  @Post() create(@Body() dto: CreateSessionDto, @CurrentUser() user: AuthUser) {
    return this.sessions.create(dto, user);
  }
  @Get('active') active(
    @Query() query: SessionPurposeDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.sessions.active(user.id, query.purpose);
  }
  @Get(':id/result') result(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.results.read(id, user.id);
  }
  @Get(':id') read(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.sessions.read(user.id, id);
  }
  @Post(':id/components/:skill/start') start(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Param(
      'skill',
      new ParseEnumPipe(Object.fromEntries(DEFAULT_ORDER.map((s) => [s, s]))),
    )
    skill: SkillComponent,
    @Body() dto: RevisionDto,
  ) {
    return this.sessions.start(user.id, id, skill, dto.expectedRevision);
  }
  @Post(':id/finish-early') finish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: RevisionDto,
  ) {
    return this.sessions.finish(user.id, id, dto.expectedRevision);
  }
}
