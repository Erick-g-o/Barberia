import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpdateSettingsDto {
  @IsOptional() @Matches(HM, { message: 'openTime debe tener formato HH:mm' }) openTime?: string;
  @IsOptional() @Matches(HM, { message: 'closeTime debe tener formato HH:mm' }) closeTime?: string;
  @IsOptional() @Type(() => Number) @IsInt() @IsIn([15, 20, 30, 60]) slotStepMinutes?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1440) minAdvanceMinutes?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) maxAdvanceDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(168) clientCancelHours?: number;
  @IsString() @Length(3, 300) reason!: string;
}
