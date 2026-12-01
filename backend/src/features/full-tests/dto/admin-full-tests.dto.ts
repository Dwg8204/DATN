import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsUrl,
  ValidateIf,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TestPurpose } from '../../../common/tests/test-purpose';
import { SkillComponent } from '../../test-attempts/types/attempt.type';
import { DEFAULT_ORDER } from '../full-test.policy';

export class SetVersionDto {
  @IsInt() @Min(1) version!: number;
}

class SelectedSnapshot {
  @IsIn([...DEFAULT_ORDER]) component!: SkillComponent;
  @IsUUID() snapshotId!: string;
}

export class SaveFullTestDto {
  @IsIn(['EXAM', 'PRACTICE']) purpose!: TestPurpose;
  @IsString() @MaxLength(255) title!: string;
  @IsString() @MaxLength(4000) description!: string;
  @ValidateIf((_, value) => value !== '')
  @IsUrl({ require_tld: false })
  @MaxLength(2048)
  pictureUrl!: string;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(5)
  @IsIn([...DEFAULT_ORDER], { each: true })
  order!: SkillComponent[];
  @IsArray()
  @ArrayMaxSize(5)
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SelectedSnapshot)
  components!: SelectedSnapshot[];
  @IsOptional() @IsInt() @Min(1) version?: number;
}
