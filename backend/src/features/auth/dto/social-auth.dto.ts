import { IsOptional, IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class EnrollmentDetailsDto {
  @IsOptional() @IsString() @MaxLength(128) password?: string;
  @IsEmail() @MaxLength(320) email!: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(100) firstName!: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(100) lastName!: string;
}
export class VerifyEnrollmentDto {
  @IsOptional() @IsString() @MaxLength(128) password?: string;
  @IsString() @Matches(/^(?:[0-9]{6}|[A-Za-z0-9_-]{43})$/) otp!: string;
}
export class IdentityPasswordDto {
  @IsString() @MinLength(1) @MaxLength(128) currentPassword!: string;
}
