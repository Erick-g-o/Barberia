import { Transform, Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const NAME_REGEX = /^[\p{L}][\p{L}\p{M}' .-]*$/u;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ClientDataDto {
  @Transform(trim) @IsString() @Length(2, 60) @Matches(NAME_REGEX, { message: 'El nombre contiene caracteres no válidos' })
  firstName!: string;
  @Transform(trim) @IsString() @Length(2, 60) @Matches(NAME_REGEX, { message: 'El apellido contiene caracteres no válidos' })
  lastName!: string;
  @Transform(trim) @IsString() @Length(7, 20) phone!: string;
  @Transform(trim) @IsEmail() @MaxLength(120) email!: string;
}

/** Reserva hecha por el propio cliente desde la página pública. */
export class CreatePublicAppointmentDto {
  @ValidateNested() @Type(() => ClientDataDto) client!: ClientDataDto;
  /** Autorización de tratamiento de datos personales (Ley 1581 de 2012). Obligatoria. */
  @IsBoolean() @Equals(true, { message: 'Debe aceptar la política de tratamiento de datos personales' })
  acceptDataPolicy!: boolean;
  @IsUUID() serviceId!: string;
  @IsUUID() barberId!: string;
  @IsISO8601() startsAt!: string;
}

/** Cita creada manualmente por personal (admin o barbero). */
export class CreateStaffAppointmentDto {
  @ValidateNested() @Type(() => ClientDataDto) client!: ClientDataDto;
  @IsBoolean() @Equals(true, { message: 'Debe confirmar que el cliente autorizó el tratamiento de sus datos' })
  acceptDataPolicy!: boolean;
  @IsUUID() serviceId!: string;
  /** Obligatorio para el administrador; el barbero solo puede agendar en su propia agenda. */
  @IsOptional() @IsUUID() barberId?: string;
  @IsISO8601() startsAt!: string;
}

export class RescheduleDto {
  @IsISO8601() startsAt!: string;
  /** Solo el administrador puede pasar la cita a otro barbero. */
  @IsOptional() @IsUUID() barberId?: string;
  @Transform(trim) @IsString() @Length(3, 300) reason!: string;
}

export class CancelDto {
  @Transform(trim) @IsString() @Length(3, 300) reason!: string;
}

export class ChangeStatusDto {
  @IsIn(['COMPLETED', 'NO_SHOW']) status!: 'COMPLETED' | 'NO_SHOW';
  @IsOptional() @Transform(trim) @IsString() @Length(3, 300) reason?: string;
}

export class ListAppointmentsQueryDto {
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @IsUUID() barberId?: string;
  @IsOptional() @IsUUID() clientId?: string;
  @IsOptional() @IsIn(['CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']) status?: 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
