import { IsUUID } from 'class-validator';
import { IsOptional } from 'class-validator';

export class CreateCustomerImportBatchDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;
}
