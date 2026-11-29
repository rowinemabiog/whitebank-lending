import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Min,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import type { Response } from 'express';
import { IsMoney, formatMoney, money } from '../common/money';
import { Channel, CurrentChannel, type ChannelPrincipal } from '../platform';
import { CORE_FIELDS, type CoreField } from './application.entity';
import { CIF, KYC_STATUSES, PROVIDER_MODES } from './customers.controller';
import {
  CONSENT_TYPES,
  IntakeService,
  type ApplicationRecord,
  type ConsentType,
} from './intake.service';

const CHANNELS = ['mobile', 'web', 'branch', 'email_file'] as const;

const IsPastDate = () =>
  ValidateBy({
    name: 'isPastDate',
    validator: {
      validate: (v: unknown) => {
        if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
        const d = new Date(`${v}T00:00:00Z`);
        return (
          !isNaN(d.getTime()) &&
          d.toISOString().startsWith(v) &&
          v >= '0001-01-01' &&
          v < new Date().toISOString().slice(0, 10)
        );
      },
      defaultMessage: () => '$property must be a past date in YYYY-MM-DD format',
    },
  });

export class ApplicantDto {
  @ApiProperty({ example: 'Synthetic Applicant One', minLength: 1, maxLength: 200 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 200)
  fullName!: string;

  @ApiProperty({ example: '1990-01-01', format: 'date', description: 'A past date' })
  @IsPastDate()
  birthDate!: string;
}

export class ConsentDto {
  @ApiProperty({ enum: CONSENT_TYPES, example: 'credit_check' })
  @IsIn(CONSENT_TYPES)
  type!: ConsentType;

  @ApiProperty({
    example: 'CC-2026.1',
    description: 'Version of the terms the borrower accepted: 1-32 letters, digits, . _ or -',
  })
  @Matches(/^[A-Za-z0-9._-]{1,32}$/)
  termsVersion!: string;
}

export class SubmitApplicationDto {
  @ApiProperty({ example: 'PL', description: 'Product code: 1-32 capital letters, digits, _ or -' })
  @Matches(/^[A-Z0-9_-]{1,32}$/)
  productCode!: string;

  @ApiProperty({ example: '150000.00', description: 'Requested amount, a decimal string' })
  @IsMoney()
  amount!: string;

  @ApiProperty({ type: 'integer', example: 24, minimum: 1 })
  @IsInt()
  @Min(1)
  tenorMonths!: number;

  @ApiProperty({ example: '85000.00', description: 'Declared monthly income, a decimal string' })
  @IsMoney()
  declaredMonthlyIncome!: string;

  @ApiProperty({ type: ApplicantDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ApplicantDto)
  applicant!: ApplicantDto;

  @ApiProperty({
    example: 'SYN-ACCT-0001',
    description: 'Account to disburse to: 1-34 letters, digits or -',
  })
  @Matches(/^[A-Za-z0-9-]{1,34}$/)
  disbursementAccountRef!: string;

  @ApiProperty({ enum: ['mobile', 'web'], example: 'mobile' })
  @IsIn(['mobile', 'web'])
  channel!: 'mobile' | 'web';

  @ApiProperty({
    type: [ConsentDto],
    description: 'One each for credit_check, data_processing and terms',
  })
  @IsArray()
  @ArrayUnique((c: ConsentDto) => c?.type, { message: 'consents must not repeat a type' })
  @ValidateNested({ each: true })
  @Type(() => ConsentDto)
  consents!: ConsentDto[];

  @ApiPropertyOptional({
    example: 'SYN-F1-PRIME',
    description:
      "The borrower's core CIF, for an existing customer: 1-64 letters, digits, - or _. Omit for new to bank",
  })
  @IsOptional()
  @Matches(CIF)
  cif?: string;

  @ApiPropertyOptional({
    example: 'Home renovation',
    minLength: 1,
    maxLength: 200,
    description: 'Free-text loan purpose, trimmed',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 200)
  purpose?: string;
}

export class ApplicantViewDto {
  @ApiProperty({ example: 'SYN-CUST-001', description: "The borrower's customer reference" })
  reference!: string;

  @ApiProperty({ example: 'Synthetic Applicant One' })
  fullName!: string;

  @ApiProperty({ example: '1990-01-01', format: 'date' })
  birthDate!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'SYN-F1-PRIME',
    description: 'Core customer the application is linked to; null for new to bank',
  })
  coreCustomerId!: string | null;

  @ApiProperty({
    enum: KYC_STATUSES,
    nullable: true,
    example: 'verified',
    description: 'KYC status core reported at submission',
  })
  coreKycStatus!: (typeof KYC_STATUSES)[number] | null;

  @ApiProperty({
    enum: PROVIDER_MODES,
    nullable: true,
    example: 'simulated',
    description: 'Core provider mode that answered the lookup; anything but live is not real data',
  })
  coreProviderMode!: (typeof PROVIDER_MODES)[number] | null;

  @ApiProperty({
    enum: CORE_FIELDS,
    isArray: true,
    example: ['fullName', 'birthDate'],
    description: 'Submitted fields whose value matched core',
  })
  fieldsFromCore!: CoreField[];
}

export class ConsentRecordDto {
  @ApiProperty({ enum: CONSENT_TYPES, example: 'credit_check' })
  type!: ConsentType;

  @ApiProperty({ example: 'CC-2026.1' })
  termsVersion!: string;

  @ApiProperty({ enum: CHANNELS, example: 'mobile' })
  channel!: (typeof CHANNELS)[number];

  @ApiProperty({ format: 'date-time', description: 'When the system recorded the consent' })
  recordedAt!: string;
}

export class ApplicationDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'PL' })
  productCode!: string;

  @ApiProperty({
    type: 'integer',
    example: 1,
    description: 'Product version the application is pinned to',
  })
  productVersion!: number;

  @ApiProperty({ example: '150000.00', description: 'A decimal string' })
  amount!: string;

  @ApiProperty({ type: 'integer', example: 24 })
  tenorMonths!: number;

  @ApiProperty({ example: '85000.00', description: 'A decimal string' })
  declaredMonthlyIncome!: string;

  @ApiProperty({ type: ApplicantViewDto })
  applicant!: ApplicantViewDto;

  @ApiProperty({ example: 'SYN-ACCT-0001' })
  disbursementAccountRef!: string;

  @ApiProperty({ enum: CHANNELS, example: 'mobile' })
  channel!: (typeof CHANNELS)[number];

  @ApiProperty({ type: String, nullable: true, example: 'Home renovation' })
  purpose!: string | null;

  @ApiProperty({ format: 'date-time' })
  submittedAt!: string;

  @ApiProperty({ type: [ConsentRecordDto] })
  consents!: ConsentRecordDto[];
}

export const toDto = (a: ApplicationRecord): ApplicationDto => ({
  id: a.id,
  productCode: a.productCode,
  productVersion: a.productVersion,
  amount: formatMoney(a.amount),
  tenorMonths: a.tenorMonths,
  declaredMonthlyIncome: formatMoney(a.declaredMonthlyIncome),
  applicant: {
    reference: a.customerRef,
    fullName: a.fullName,
    birthDate: a.birthDate,
    coreCustomerId: a.coreCustomerId,
    coreKycStatus: a.coreKycStatus,
    coreProviderMode: a.coreProviderMode,
    fieldsFromCore: a.fieldsFromCore,
  },
  disbursementAccountRef: a.disbursementAccountRef,
  channel: a.channel,
  purpose: a.purpose,
  submittedAt: a.submittedAt.toISOString(),
  consents: a.consents.map((c) => ({ ...c, recordedAt: c.recordedAt.toISOString() })),
});

@ApiTags('applications')
@Channel()
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly intake: IntakeService) {}

  @Post()
  @ApiCreatedResponse({ type: ApplicationDto, description: 'The submitted application' })
  @ApiBadRequestResponse({
    description:
      'Invalid body (each field listed in errors), or X-Customer-Ref missing or malformed',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'Missing consents, unknown product, unknown CIF, or amount, tenor or income outside the rules',
  })
  @ApiServiceUnavailableResponse({ description: 'Core banking is unavailable (only with a CIF)' })
  async submit(
    @Body() body: SubmitApplicationDto,
    @CurrentChannel() channel: ChannelPrincipal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ApplicationDto> {
    const application = await this.intake.submit(channel.tenantId, channel.customerRef, {
      productCode: body.productCode,
      amount: money(body.amount),
      tenorMonths: body.tenorMonths,
      declaredMonthlyIncome: money(body.declaredMonthlyIncome),
      fullName: body.applicant.fullName,
      birthDate: body.applicant.birthDate,
      disbursementAccountRef: body.disbursementAccountRef,
      channel: body.channel,
      consents: body.consents.map(({ type, termsVersion }) => ({ type, termsVersion })),
      cif: body.cif,
      purpose: body.purpose,
    });
    res.location(`/v1/applications/${application.id}`);
    return toDto(application);
  }

  @Get(':id')
  @ApiOkResponse({ type: ApplicationDto })
  @ApiNotFoundResponse({ description: "Not this tenant's and this borrower's application" })
  async get(
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: 404 })) id: string,
    @CurrentChannel() channel: ChannelPrincipal,
  ): Promise<ApplicationDto> {
    const application = await this.intake.get(channel.tenantId, id);
    if (!application || application.customerRef !== channel.customerRef)
      throw new NotFoundException('Application not found');
    return toDto(application);
  }
}
