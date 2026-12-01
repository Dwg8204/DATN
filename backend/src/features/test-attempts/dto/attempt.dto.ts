import { IsIn, IsObject, IsOptional, IsUUID, IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { PaginationQueryDto } from '../../../common/pagination/pagination.dto';
import { Answer } from '../types/attempt.type';

export class StartAttemptDto {
  @IsOptional()
  @IsIn(['vi', 'en'])
  feedbackLocale?: 'vi' | 'en';
  @IsUUID()
  testId!: string;

  @IsUUID()
  attemptId!: string;

  @IsOptional()
  @IsIn(['part1', 'part2', 'part3', 'part4', 'full'])
  mode?: string;
}

export class SaveProgressDto {
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  expectedRevision!: number;

  @IsObject()
  changes!: Record<string, Answer | null>;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  currentQuestionKey?: string;
}

export class SubmitAttemptDto {
  @IsOptional()
  @IsIn(['vi', 'en'])
  feedbackLocale?: 'vi' | 'en';
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  expectedRevision!: number;

  @IsOptional()
  @IsObject()
  finalChanges?: Record<string, Answer | null>;
}

export class AttemptHistoryQueryDto extends PaginationQueryDto {
  @IsOptional() @Transform(({value})=>value==='true'?true:value==='false'?false:value) @IsIn([true,false]) includeChildren?: boolean;
  @IsOptional() @IsIn(['PRESET','RANDOM','MANUAL']) source?: string;
  @IsOptional() @IsIn(['SUBMITTED','IN_PROGRESS','ABANDONED','WAITING_AI']) state?: string;
  @IsOptional()
  @Type(() => String)
  @IsIn(['GRAMMAR_VOCAB', 'READING', 'LISTENING', 'WRITING', 'SPEAKING', 'FULL_TEST'])
  component?: string;

  @IsOptional()
  @IsIn(['part1', 'part2', 'part3', 'part4', 'full'])
  mode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sort = 'desc';
}

export class AttemptStatesQueryDto {
  @IsString()
  @MaxLength(3_700)
  testIds!: string;
}
