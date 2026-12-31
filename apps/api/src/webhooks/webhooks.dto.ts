import { IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export const WEBHOOK_EVENT_TYPES = ['CREATE_CUSTOMER', 'CREATE_LOAN_REQUEST'] as const;

export class CreateWebhookConfigDto {
  @IsString() @Length(2, 120) name!: string;
  @IsIn(WEBHOOK_EVENT_TYPES) eventType!: typeof WEBHOOK_EVENT_TYPES[number];
}

export class UpdateWebhookConfigDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class WebhookCallsQueryDto {
  @IsOptional() @IsString() configId?: string;
  @IsOptional() @IsIn(['CREATE_CUSTOMER', 'CREATE_LOAN_REQUEST']) eventType?: string;
  @IsOptional() @IsIn(['success', 'failed']) result?: string;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}
