import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, IsUrl, Length, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateBarberDto {
  @IsEmail() @MaxLength(120) email!: string;
  @IsString() @MinLength(10, { message: 'La contraseña debe tener al menos 10 caracteres' }) @MaxLength(128)
  password!: string;
  @Transform(trim) @IsString() @Length(2, 60) displayName!: string;
  @IsOptional() @Transform(trim) @IsString() @Length(7, 20) phone?: string;
  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(300) photoUrl?: string;
}

export class UpdateBarberDto {
  @IsOptional() @Transform(trim) @IsString() @Length(2, 60) displayName?: string;
  @IsOptional() @Transform(trim) @IsString() @Length(7, 20) phone?: string;
  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(300) photoUrl?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  /** Obligatorio al desactivar a un barbero. */
  @IsOptional() @IsString() @Length(3, 300) reason?: string;
}
