import { OmitType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { SelectionIds } from './session.dto';

import { IsIn, IsObject, IsOptional } from 'class-validator';

import { ListTestsQueryDto } from '../../../common/tests/list-tests-query.dto';

import { SkillComponent } from '../../test-attempts/types/attempt.type';

import { DEFAULT_ORDER } from '../full-test.policy';
import { SessionPurposeDto } from './session.dto';

export class CatalogQuery extends OmitType(ListTestsQueryDto, [
  'status',
] as const) {
  @IsOptional() @IsIn([...DEFAULT_ORDER]) component?: SkillComponent;
  @IsOptional() @IsIn(['done', 'notDone', 'active']) state?: string;
}
class KeptIds extends PartialType(SelectionIds) {}
export class RandomDto extends SessionPurposeDto {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => KeptIds)
  keep?: Partial<Record<SkillComponent, string>>;
}
