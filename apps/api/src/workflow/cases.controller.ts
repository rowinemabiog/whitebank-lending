import { Controller, Get, NotFoundException, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { formatMoney } from '../common/money';
import { CurrentStaff, Roles, type StaffPrincipal } from '../platform';
import { CASE_STAGES, type CaseChannel, type CaseStage } from './case.entity';
import { CASE_STATUSES, CasesService, type CaseStatus, type CaseView } from './cases.service';

const CHANNELS = [
  'mobile',
  'web',
  'branch',
  'email_file',
] as const satisfies readonly CaseChannel[];

export class ListCasesQuery {
  @ApiPropertyOptional({
    enum: CASE_STATUSES,
    default: 'open',
    description: 'open: every stage but declined and disbursed; closed: declined or disbursed',
  })
  @IsOptional()
  @IsIn(CASE_STATUSES)
  status?: CaseStatus;
}

export class CaseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  applicationId!: string;

  @ApiProperty({ example: 'Synthetic Applicant One' })
  displayName!: string;

  @ApiProperty({ example: 'PL' })
  productCode!: string;

  @ApiProperty({
    type: 'integer',
    example: 1,
    description: 'Product version the application is pinned to',
  })
  productVersion!: number;

  @ApiProperty({
    example: 'Personal loan',
    description: "The product's name, or its code if unknown",
  })
  productName!: string;

  @ApiProperty({ example: '150000.00', description: 'Requested amount, a decimal string' })
  amount!: string;

  @ApiProperty({ type: 'integer', example: 24 })
  tenorMonths!: number;

  @ApiProperty({ enum: CHANNELS, example: 'mobile' })
  channel!: CaseChannel;

  @ApiProperty({ enum: CASE_STAGES, example: 'submitted' })
  stage!: CaseStage;

  @ApiProperty({ format: 'date-time' })
  submittedAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

export class CaseActivityDto {
  @ApiProperty({ example: 'System' })
  actor!: string;

  @ApiProperty({ example: 'Approved; offer ready' })
  action!: string;

  @ApiProperty({ format: 'date-time' })
  occurredAt!: Date;

  @ApiProperty({ enum: CASE_STAGES, nullable: true, description: 'Null when the case was created' })
  stageBefore!: CaseStage | null;

  @ApiProperty({ enum: CASE_STAGES })
  stageAfter!: CaseStage;
}

export class CaseDetailDto extends CaseDto {
  @ApiProperty({ type: [CaseActivityDto], description: 'Oldest first' })
  activity!: CaseActivityDto[];
}

const toDto = (c: CaseView): CaseDto => ({
  id: c.id,
  applicationId: c.applicationId,
  displayName: c.displayName,
  productCode: c.productCode,
  productVersion: c.productVersion,
  productName: c.productName,
  amount: formatMoney(c.amount),
  tenorMonths: c.tenorMonths,
  channel: c.channel,
  stage: c.stage,
  submittedAt: c.submittedAt,
  updatedAt: c.updatedAt,
});

@ApiTags('cases')
@Roles('branch', 'officer', 'approver')
@Controller('cases')
export class CasesController {
  constructor(private readonly cases: CasesService) {}

  @Get()
  @ApiOkResponse({ type: [CaseDto], description: "The tenant's cases, newest submission first" })
  @ApiBadRequestResponse({ description: 'status is not open, closed or all' })
  async list(
    @Query() { status = 'open' }: ListCasesQuery,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<CaseDto[]> {
    return (await this.cases.list(staff.tenantId, status)).map(toDto);
  }

  @Get(':id')
  @ApiOkResponse({ type: CaseDetailDto })
  @ApiBadRequestResponse({ description: 'id is not a UUID' })
  @ApiNotFoundResponse({ description: 'The tenant has no case with this id' })
  async get(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<CaseDetailDto> {
    const c = await this.cases.get(staff.tenantId, id);
    if (!c) throw new NotFoundException('Case not found');
    return {
      ...toDto(c),
      activity: c.activity.map(({ actor, action, occurredAt, stageBefore, stageAfter }) => ({
        actor,
        action,
        occurredAt,
        stageBefore,
        stageAfter,
      })),
    };
  }
}
