import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export class NotificationListQueryDto {
  @IsOptional()
  @IsIn(['PENDING', 'SENT', 'FAILED', 'CANCELLED'])
  status?: 'PENDING' | 'SENT' | 'FAILED' | 'CANCELLED';

  @IsOptional()
  @IsIn(['CONFIRMATION', 'REMINDER_24H', 'REMINDER_1H', 'MODIFICATION', 'CANCELLATION'])
  type?: 'CONFIRMATION' | 'REMINDER_24H' | 'REMINDER_1H' | 'MODIFICATION' | 'CANCELLATION';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
