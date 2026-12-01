import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  ValidateNested,
  ValidateIf,
  IsDefined,
  ValidateBy,
  IsOptional,
  IsUUID,
  Min,
} from 'class-validator';
import {
  AttemptPurpose,
  SkillComponent,
} from '../../test-attempts/types/attempt.type';
export class SessionPurposeDto {
  @IsIn(['EXAM', 'PRACTICE']) purpose!: AttemptPurpose;
}
export class SelectionIds {
  @IsUUID() READING!: string;
  @IsUUID() LISTENING!: string;
  @IsUUID() SPEAKING!: string;
  @IsUUID() WRITING!: string;
  @IsUUID() GRAMMAR_VOCAB!: string;
}
export class CreateSessionDto extends SessionPurposeDto {
  @IsUUID() sessionId!: string;
  @ValidateBy({
    name: 'selectionMatchesSource',
    validator: {
      validate(value, args) {
        const dto = args!.object as CreateSessionDto;
        return value === 'PRESET'
          ? dto.testIds === undefined
          : dto.setTestId === undefined;
      },
    },
  })
  @IsIn(['PRESET', 'MANUAL', 'RANDOM'])
  source!: 'PRESET' | 'MANUAL' | 'RANDOM';
  @ValidateIf((o) => o.source === 'PRESET' || o.setTestId !== undefined)
  @IsUUID()
  setTestId?: string;
  @ValidateIf((o) => o.source !== 'PRESET' || o.testIds !== undefined)
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => SelectionIds)
  testIds?: Partial<Record<SkillComponent, string>>;
  @IsOptional() @IsIn(['vi', 'en']) feedbackLocale?: 'vi' | 'en';
}
export class RevisionDto {
  @IsInt() @Min(0) expectedRevision!: number;
}
