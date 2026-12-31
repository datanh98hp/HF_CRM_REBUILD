import {
  IsDateString,
  IsEnum,
  IsIn,
  IsArray,
  IsBoolean,
  IsObject,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  Length,
  Matches,
  Max,
  Min,
  IsUrl,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  CustomerVerificationStatus,
  DuplicateReviewStatus,
  LoanContractStatus,
  LoanProductStatus,
  LoanRequestSource,
  LoanRequestStatus,
} from '../generated/prisma/client.js';
import { CUSTOMER_SEX_VALUES } from './customer-fields.js';

export const CUSTOMER_STATUS_COLORS = ['blue', 'cyan', 'green', 'amber', 'violet', 'gray'] as const;
const CUSTOMER_STATUS_COLOR_PATTERN = new RegExp(`^(?:${CUSTOMER_STATUS_COLORS.join('|')}|#[\\da-f]{6})$`, 'i');

export class ContractCustomFieldDto {
  @IsString()
  @Length(1, 100)
  name!: string;

  @IsString()
  @Length(0, 2000)
  value!: string;
}

export enum LoanProductType {
  SHORT_TERM_SUPPORT = 'Gói hỗ trợ ngắn hạn',
  MEDIUM_LONG_TERM_PRODUCT = 'Gói sản phẩm trung, dài hạn',
  CONSUMER_PURCHASE_SUPPORT = 'Gói hỗ trợ mua sắm tiêu dùng',
  REAL_ESTATE_MORTGAGE_SUPPORT = 'Gói hỗ trợ thế chấp bất động sản',
  CAR_PURCHASE_MORTGAGE = 'Vay thế chấp mua xe ô tô',
}

export class CreateCustomerDto {
  @IsString() @Length(2, 160)
  fullName!: string;

  @IsString() @Length(8, 32) @Matches(/^[0-9+().\s-]+$/)
  phone!: string;

  @IsOptional() @IsString() @Length(3, 254)
  email?: string;

  @IsOptional() @IsDateString()
  dateOfBirth?: string;

  @IsOptional() @IsString() @Length(1, 32)
  cccd?: string;

  @IsOptional() @IsString() @Length(1, 500)
  address?: string;

  @IsOptional() @IsString() @Length(1, 160)
  placeOfOrigin?: string;

  @IsOptional() @IsIn(CUSTOMER_SEX_VALUES)
  sex?: typeof CUSTOMER_SEX_VALUES[number];

  @IsOptional() @IsString() @Length(1, 160)
  placeOfIssue?: string;

  @IsString() @Length(2, 120)
  provenance!: string;

  @IsUUID()
  branchId!: string;
}

export class UpdateCustomerDto {
  @IsOptional() @IsUUID()
  branchId?: string;

  @IsOptional() @IsString() @Length(2, 160)
  fullName?: string;

  @IsOptional() @IsString() @Length(8, 32) @Matches(/^[0-9+().\s-]+$/)
  phone?: string;

  @IsOptional() @IsString() @Length(3, 254)
  email?: string | null;

  @IsOptional() @IsDateString()
  dateOfBirth?: string | null;

  @IsOptional() @IsString() @Length(1, 32)
  cccd?: string | null;

  @IsOptional() @IsString() @Length(1, 500)
  address?: string | null;

  @IsOptional() @IsString() @Length(1, 160)
  placeOfOrigin?: string | null;

  @IsOptional() @IsIn(CUSTOMER_SEX_VALUES)
  sex?: typeof CUSTOMER_SEX_VALUES[number] | null;

  @IsOptional() @IsString() @Length(1, 160)
  placeOfIssue?: string | null;

  @IsOptional() @IsString() @Length(2, 120)
  provenance?: string;

  @IsOptional() @IsEnum(CustomerVerificationStatus)
  verificationStatus?: CustomerVerificationStatus;
}

export class ChangeCustomerStatusDto {
  @IsString() @Length(2, 64) @Matches(/^[A-Z0-9_]+$/)
  status!: string;

  @IsOptional() @IsString() @Length(2, 1000)
  reason?: string;
}

export class AssignCustomerDto {
  @IsUUID()
  adviserId!: string;

  @IsOptional() @IsString() @Length(2, 1000)
  reason?: string;
}

export class BulkAssignCustomersDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ArrayUnique() @IsUUID(undefined, { each: true })
  customerIds!: string[];

  @IsUUID()
  adviserId!: string;

  @IsOptional() @IsString() @Length(2, 1000)
  reason?: string;
}

export class ResolveDuplicateDto {
  @IsEnum(DuplicateReviewStatus)
  status!: DuplicateReviewStatus;

  @IsString() @Length(2, 1000)
  reason!: string;
}

export class CreateLoanRequestDto {
  @IsOptional() @IsUUID()
  customerId?: string;

  @IsOptional() @IsUUID()
  branchId?: string;

  @IsOptional() @IsUUID()
  productId?: string;

  @IsOptional() @IsString() @Matches(/^\d+(?:\.\d{1,2})?$/)
  requestedAmount?: string;

  @IsOptional() @IsInt() @Min(1) @Max(1200)
  requestedTermMonths?: number;

  @IsOptional() @IsString() @Length(2, 200)
  topic?: string;

  @IsOptional() @IsString() @Length(1, 4000)
  notes?: string;
}

export class UpdateLoanRequestStatusDto {
  @IsEnum(LoanRequestStatus)
  status!: LoanRequestStatus;
}

export class CreateLoanContractDto {
  @IsUUID()
  customerId!: string;

  @IsOptional() @IsUUID()
  productId?: string;

  @IsOptional() @IsUUID()
  loanRequestId?: string;

  @IsOptional() @IsString() @Length(2, 120)
  contractNumber?: string;

  @IsOptional() @IsString() @Length(2, 200)
  packageName?: string;

  @IsOptional() @IsString() @Length(2, 120)
  loanType?: string;

  @IsOptional() @IsInt() @Min(1) @Max(1200)
  termMonths?: number;

  @IsOptional() @IsIn(['MONTHLY_INTEREST_PRINCIPAL_END', 'PRINCIPAL_AND_INTEREST', 'PRINCIPAL_GRACE'])
  paymentMethod?: string;

  @IsOptional() @IsIn([12, 24])
  principalGraceMonths?: number;

  @IsOptional() @IsString() @Matches(/^\d+(?:\.\d{1,2})?$/)
  loanAmount?: string;

  @IsOptional() @IsObject()
  formulaInputs?: Record<string, unknown>;

  @IsOptional() @IsString() @Length(1, 2000)
  notes?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ContractCustomFieldDto)
  customFields?: ContractCustomFieldDto[];

  @IsOptional() @IsString() @Length(1, 100)
  contractType?: string;
}

export class UpdateLoanContractDto {
  @IsInt() @Min(1)
  version!: number;

  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ContractCustomFieldDto)
  customFields?: ContractCustomFieldDto[];

  @IsOptional() @IsString() @Length(0, 2000)
  notes?: string;

  @IsOptional() @IsString() @Length(1, 100)
  contractType?: string;

  @IsOptional() @IsString() @Length(2, 120)
  contractNumber?: string;

  @IsOptional() @IsString() @Length(2, 200)
  packageName?: string;

  @IsOptional() @IsString() @Length(2, 120)
  loanType?: string;

  @IsOptional() @IsInt() @Min(1) @Max(1200)
  termMonths?: number | null;

  @IsOptional() @IsIn(['MONTHLY_INTEREST_PRINCIPAL_END', 'PRINCIPAL_AND_INTEREST', 'PRINCIPAL_GRACE'])
  paymentMethod?: string | null;

  @IsOptional() @IsIn([12, 24])
  principalGraceMonths?: number | null;

  @IsOptional() @IsString() @Matches(/^\d+(?:\.\d{1,2})?$/)
  loanAmount?: string | null;
}

export class CreateLoanProductDto {
  @IsOptional() @IsUUID()
  branchId?: string;

  @IsOptional() @IsString() @Length(0, 80) @Matches(/^[A-Za-z0-9._-]*$/)
  code?: string;

  @IsString() @Length(2, 200)
  name!: string;

  @IsEnum(LoanProductType)
  loanType!: LoanProductType;

  @IsString() @Length(2, 200)
  source!: string;

  @IsOptional() @IsString() @Length(1, 4000)
  description?: string;

  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true })
  sourceUrl?: string;

  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true })
  thumbnailUrl?: string;

  @IsInt() @Min(1) @Max(1200)
  minTermMonths!: number;

  @IsInt() @Min(1) @Max(1200)
  maxTermMonths!: number;

  @IsOptional() @IsString() @Matches(/^\d+(?:\.\d{1,2})?$/)
  minAmount?: string | null;

  @IsOptional() @IsString() @Matches(/^\d+(?:\.\d{1,2})?$/)
  maxAmount?: string | null;

  @IsString() @Matches(/^\d+(?:\.\d{1,4})?$/)
  annualInterestRate!: string;
}

export class UpdateLoanProductDto {
  @IsOptional() @IsUUID()
  branchId?: string | null;

  @IsOptional() @IsString() @Length(2, 200)
  name?: string;

  @IsOptional() @IsEnum(LoanProductType)
  loanType?: LoanProductType;

  @IsOptional() @IsString() @Length(2, 200)
  source?: string;

  @IsOptional() @IsString() @Length(1, 4000)
  description?: string | null;

  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true })
  sourceUrl?: string | null;

  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true })
  thumbnailUrl?: string | null;

  @IsOptional() @IsInt() @Min(1) @Max(1200)
  minTermMonths?: number;

  @IsOptional() @IsInt() @Min(1) @Max(1200)
  maxTermMonths?: number;

  @IsOptional() @IsString() @Matches(/^\d+(?:\.\d{1,2})?$/)
  minAmount?: string | null;

  @IsOptional() @IsString() @Matches(/^\d+(?:\.\d{1,2})?$/)
  maxAmount?: string | null;

  @IsOptional() @IsString() @Matches(/^\d+(?:\.\d{1,4})?$/)
  annualInterestRate?: string;
}

export class SetLoanProductStatusDto {
  @IsEnum(LoanProductStatus)
  status!: LoanProductStatus;
}

export class LoanProductFormulaVariableDto {
  @IsString() @Length(1, 40) @Matches(/^[A-Za-z][A-Za-z0-9_]*$/)
  key!: string;

  @IsString() @Length(1, 80)
  label!: string;

  @IsString() @Matches(/^-?\d+(?:\.\d{1,6})?$/)
  min!: string;

  @IsString() @Matches(/^-?\d+(?:\.\d{1,6})?$/)
  max!: string;

  @IsString() @Matches(/^-?\d+(?:\.\d{1,6})?$/)
  defaultValue!: string;
}

export class SetLoanProductFormulaDto {
  @IsString() @Length(1, 512)
  interestFormula!: string;

  @IsString() @Length(1, 512)
  monthlyPaymentFormula!: string;

  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => LoanProductFormulaVariableDto)
  variables!: LoanProductFormulaVariableDto[];
}

export class LoanProductFormulaHistoryQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  beforeVersion?: number;
}

export class CalculateLoanProductDto {
  @IsString() @Matches(/^\d+(?:\.\d{1,2})?$/)
  principal!: string;

  @IsInt() @Min(1) @Max(1200)
  termMonths!: number;

  @IsOptional() @IsObject()
  formulaInputs?: Record<string, unknown>;
}

export class ExternalLoanContractDto {
  @IsString() @Length(2, 80) @Matches(/^[A-Za-z0-9._-]+$/)
  sourceSystem!: string;
  @IsString() @Length(1, 160)
  externalContractId!: string;
  @IsString() @Length(2, 120)
  contractNumber!: string;
  @IsString() @Length(2, 200)
  packageName!: string;
  @IsOptional() @IsString() @Length(1, 80)
  packageCode?: string;
  @IsOptional() @IsString() @Length(1, 40)
  packageVersion?: string;
  @IsOptional() @IsString() @Length(2, 120)
  loanType?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1200)
  termMonths?: number;
  @IsOptional() @IsDateString()
  sourceUpdatedAt?: string;
  @IsString() @Length(2, 160)
  customerFullName!: string;
  @IsString() @Length(8, 32) @Matches(/^[0-9+().\s-]+$/)
  customerPhone!: string;
  @IsOptional() @IsDateString()
  customerDateOfBirth?: string;
  @IsOptional() @IsString() @Length(3, 254)
  customerEmail?: string;
  @IsUUID()
  branchId!: string;
}

export class ContractStatusReasonDto {
  @IsString() @Length(2, 1000) @Matches(/\S/)
  reason!: string;
}

export class CreateLoanContractDisbursementDto {
  @IsString() @Matches(/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/)
  amount!: string;

  @IsDateString()
  disbursedAt!: string;
}

export class ContractListQueryDto {
  @IsOptional() @IsUUID()
  contractId?: string;
  @IsOptional() @IsUUID()
  customerId?: string;
  @IsOptional() @IsUUID()
  cursor?: string;
  @IsOptional() @IsUUID()
  branchId?: string;
  @IsOptional() @IsEnum(LoanContractStatus)
  status?: LoanContractStatus;
  @IsOptional() @IsString() @Length(1, 120)
  search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(100)
  pageSize?: number;
}

export class LoanRequestListQueryDto {
  @IsOptional() @IsUUID()
  customerId?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(100)
  pageSize?: number;

  @IsOptional() @IsEnum(LoanRequestStatus)
  status?: LoanRequestStatus;

  @IsOptional() @IsEnum(LoanRequestSource)
  source?: LoanRequestSource;

  @IsOptional() @IsString() @Length(1, 120)
  search?: string;
}

export class LoanProductListQueryDto {
  @IsOptional() @IsUUID()
  branchId?: string;

  @IsOptional() @IsEnum(LoanProductStatus)
  status?: LoanProductStatus;
}

export class CustomerListQueryDto {
  @IsOptional() @IsString() @Length(1, 160)
  search?: string;

  @IsOptional() @IsUUID()
  cursor?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(100)
  pageSize?: number;

  @IsOptional() @IsUUID()
  branchId?: string;

  @IsOptional() @IsString() @Length(2, 64) @Matches(/^[A-Z0-9_]+$/)
  status?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(101)
  take?: number = 50;
}

export class CreateCustomerStatusDto {
  @IsString() @Length(2, 120)
  name!: string;

  @IsOptional() @IsString() @Length(2, 16) @Matches(CUSTOMER_STATUS_COLOR_PATTERN)
  color?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

export class UpdateCustomerStatusDto {
  @IsOptional() @IsString() @Length(2, 120)
  name?: string;

  @IsOptional() @IsString() @Length(2, 16) @Matches(CUSTOMER_STATUS_COLOR_PATTERN)
  color?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

export class ReorderCustomerStatusesDto {
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsString({ each: true }) @Matches(/^[A-Z0-9_]{2,64}$/, { each: true })
  codes!: string[];
}

export class CustomerStatusTransitionDto {
  @IsString() @Length(2, 64) @Matches(/^[A-Z0-9_]+$/)
  fromCode!: string;

  @IsString() @Length(2, 64) @Matches(/^[A-Z0-9_]+$/)
  toCode!: string;

  @IsBoolean()
  requiresReason!: boolean;
}

export class UpdateCustomerStatusWorkflowDto {
  @IsBoolean()
  isEnforced!: boolean;

  @IsArray() @ArrayMaxSize(500) @ArrayUnique((transition: CustomerStatusTransitionDto) => `${transition.fromCode}:${transition.toCode}`)
  @ValidateNested({ each: true }) @Type(() => CustomerStatusTransitionDto)
  transitions!: CustomerStatusTransitionDto[];
}

export { LoanRequestSource };
