import { IsIn, IsInt, IsObject, IsOptional, IsUUID, Min } from 'class-validator';
import { AttemptPurpose, SkillComponent } from '../test-attempts/types/attempt.type';
export class SessionPurposeDto {
  @IsIn(['EXAM', 'PRACTICE']) purpose!: AttemptPurpose;
}
export class CreateSessionDto extends SessionPurposeDto {
  @IsUUID() sessionId!: string;
  @IsIn(['PRESET', 'MANUAL', 'RANDOM']) source!: 'PRESET' | 'MANUAL' | 'RANDOM';
  @IsOptional() @IsUUID() setTestId?: string;
  @IsOptional() @IsObject() testIds?: Partial<Record<SkillComponent, string>>;
  @IsOptional() @IsIn(['vi', 'en']) feedbackLocale?: 'vi' | 'en';
}
export class RevisionDto {
  @IsInt() @Min(0) expectedRevision!: number;
}
