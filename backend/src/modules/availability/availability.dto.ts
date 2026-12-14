import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ScheduleDayDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(6) weekday!: number;
  @IsBoolean() isWorking!: boolean;
  @Matches(HM, { message: 'startTime debe tener formato HH:mm' }) startTime!: string;
  @Matches(HM, { message: 'endTime debe tener formato HH:mm' }) endTime!: string;
  @IsOptional() @Matches(HM, { message: 'breakStart debe tener formato HH:mm' }) breakStart?: string | null;
  @IsOptional() @Matches(HM, { message: 'breakEnd debe tener formato HH:mm' }) breakEnd?: string | null;
}

export class UpdateScheduleDto {
  @IsArray() @ArrayMaxSize(7) @ValidateNested({ each: true }) @Type(() => ScheduleDayDto)
  days!: ScheduleDayDto[];
  @IsOptional() @IsString() @Length(3, 300) reason?: string;
}

export class CreateTimeBlockDto {
  @IsIn(['BREAK', 'PERSONAL', 'DAY_OFF', 'VACATION', 'ABSENCE']) type!: 'BREAK' | 'PERSONAL' | 'DAY_OFF' | 'VACATION' | 'ABSENCE';
  @IsISO8601() startsAt!: string;
  @IsISO8601() endsAt!: string;
  @Transform(trim) @IsString() @Length(3, 300) reason!: string;
}

export class AgendaQueryDto {
  @Matches(DATE, { message: 'from debe tener formato YYYY-MM-DD' }) from!: string;
  @Matches(DATE, { message: 'to debe tener formato YYYY-MM-DD' }) to!: string;
}
