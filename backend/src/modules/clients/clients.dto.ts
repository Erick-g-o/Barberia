import { Transform, Type } from 'class-transformer';
import { IsEmail, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
export const NAME_REGEX = /^[\p{L}][\p{L}\p{M}' .-]*$/u;

export class ClientListQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class UpdateClientDto {
  @IsOptional() @Transform(trim) @Matches(NAME_REGEX) @Length(2, 60) firstName?: string;
  @IsOptional() @Transform(trim) @Matches(NAME_REGEX) @Length(2, 60) lastName?: string;
  @IsOptional() @IsEmail() @MaxLength(120) email?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(7, 20) phone?: string;
  @IsString() @Length(3, 300) reason!: string;
}

export class AnonymizeClientDto {
  @IsString() @Length(3, 300) reason!: string;
}
