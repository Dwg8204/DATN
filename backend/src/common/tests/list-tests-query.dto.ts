import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { TestPurpose } from './test-purpose';

export class ListTestsQueryDto {
  @IsOptional() @IsIn(['EXAM', 'PRACTICE']) purpose?: TestPurpose;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsIn(['DRAFT', 'PUBLISHED', 'ARCHIVED']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize = 10;
}
