import { IsIn, IsOptional } from 'class-validator';
import { ListTestsQueryDto } from '../../../common/tests/list-tests-query.dto';

export class ListReadingTestsQueryDto extends ListTestsQueryDto {
  @IsOptional() @IsIn(['part1', 'part2', 'part3', 'part4', 'full']) mode?: string;
}
