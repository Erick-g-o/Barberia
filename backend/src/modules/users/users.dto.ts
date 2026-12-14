import { IsBoolean, IsEmail, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';

export class CreateAdminDto {
  @IsEmail() @MaxLength(120) email!: string;
  @IsString() @MinLength(10, { message: 'La contraseña debe tener al menos 10 caracteres' }) @MaxLength(128)
  password!: string;
}

export class SetUserActiveDto {
  @IsBoolean() isActive!: boolean;
  @IsString() @Length(3, 300) reason!: string;
}

export class ResetPasswordDto {
  @IsString() @MinLength(10, { message: 'La contraseña debe tener al menos 10 caracteres' }) @MaxLength(128)
  newPassword!: string;
  @IsString() @Length(3, 300) reason!: string;
}

export class UserListQueryDto {
  @IsOptional() @IsString() @MaxLength(60) search?: string;
}
