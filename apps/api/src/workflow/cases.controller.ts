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
import { formatMoney, formatRateKeepingPrecision } from '../common/money';
import {
  CHECK_CATEGORIES,
  DecisionsService,
  OUTCOMES,
  RULE_IDS,
  TRIGGER_CODES,
  type CheckCategory,
  type Checks,
  type DecisionRecord,
  type Facts,
  type Outcome,
  type RuleResult,
  type Trigger,
} from '../decisioning';
import { CONSENT_TYPES, IntakeService, type ApplicationRecord, type ConsentType } from '../intake';
import type { ProviderMode } from '../integration-hub';
import { CurrentStaff, Roles, type StaffPrincipal } from '../platform';
import { CASE_STAGES, type CaseChannel, type CaseStage } from './case.entity';
import { CASE_STATUSES, CasesService, type CaseStatus, type CaseView } from './cases.service';

const CHANNELS = [
  'mobile',
  'web',
  'branch',
  'email_file',
] as const satisfies readonly CaseChannel[];

const PROVIDER_MODES = ['simulated', 'sandbox', 'live'] as const satisfies readonly ProviderMode[];
const RULE_KINDS = ['knockout', 'referral'] as const satisfies readonly RuleResult['kind'][];
const RULE_RESULTS = [
  'pass',
  'fail',
  'not_evaluated',
] as const satisfies readonly RuleResult['result'][];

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

export class CaseConsentDto {
  @ApiProperty({ enum: CONSENT_TYPES, example: 'credit_check' })
  type!: ConsentType;

  @ApiProperty({ example: 'v1' })
  termsVersion!: string;

  @ApiProperty({ format: 'date-time' })
  recordedAt!: Date;
}

export class CaseApplicationDto {
  @ApiProperty({ example: 'SYN-F1-PRIME' })
  customerRef!: string;

  @ApiProperty({ example: '78000.00', description: 'A decimal string' })
  declaredMonthlyIncome!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'SYN-F1-PRIME',
    description: 'Core CIF; null for new to bank',
  })
  coreCustomerId!: string | null;

  @ApiProperty({ type: [CaseConsentDto] })
  consents!: CaseConsentDto[];
}

export class CaseRuleResultDto {
  @ApiProperty({ enum: RULE_IDS, example: 'sanctions' })
  id!: RuleResult['id'];

  @ApiProperty({ enum: RULE_KINDS })
  kind!: RuleResult['kind'];

  @ApiProperty({ enum: RULE_RESULTS })
  result!: RuleResult['result'];

  @ApiProperty({ example: 'No match', description: 'The actual value the rule saw' })
  value!: string;
}

export class CaseTriggerDto {
  @ApiProperty({ enum: TRIGGER_CODES })
  code!: Trigger['code'];

  @ApiProperty({ example: 'Debt-to-income 45.0% is above 40.0%' })
  detail!: string;
}

export class CaseScoreReasonDto {
  @ApiProperty({ example: 'BUREAU_SCORE_HIGH' })
  code!: string;

  @ApiProperty({ enum: ['positive', 'negative'] })
  direction!: 'positive' | 'negative';

  @ApiProperty({ description: 'Staff-facing explanation' })
  staffText!: string;
}

export class CaseTermsDto {
  @ApiProperty({ example: '150000.00', description: 'A decimal string' })
  amount!: string;

  @ApiProperty({ type: 'integer', example: 24 })
  tenorMonths!: number;

  @ApiProperty({ example: '14.40', description: 'Nominal percent a year, a decimal string' })
  annualRate!: string;
}

export class CaseCheckDto {
  @ApiProperty({ enum: CHECK_CATEGORIES })
  category!: CheckCategory;

  @ApiProperty({
    enum: PROVIDER_MODES,
    nullable: true,
    description: 'Null when the provider was unavailable; anything but live is not real data',
  })
  providerMode!: ProviderMode | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Full file · score 780',
    description: 'Null when the provider was unavailable',
  })
  result!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'outage' })
  unavailableReason!: string | null;
}

export class CaseDecisionDto {
  @ApiProperty({ enum: OUTCOMES })
  outcome!: Outcome;

  @ApiProperty({
    enum: OUTCOMES,
    nullable: true,
    description: 'What the rules and bands gave; null without a rule set',
  })
  rulesOutcome!: Outcome | null;

  @ApiProperty({ format: 'date-time' })
  decidedAt!: Date;

  @ApiProperty({ type: 'integer', nullable: true, example: 1 })
  ruleSetVersion!: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'cold-start-v1' })
  modelVersion!: string | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 742 })
  score!: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'A' })
  grade!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '0.018',
    description: 'A ratio, a decimal string',
  })
  probabilityOfDefault!: string | null;

  @ApiProperty({ type: [CaseRuleResultDto] })
  ruleResults!: CaseRuleResultDto[];

  @ApiProperty({ type: [CaseTriggerDto] })
  triggers!: CaseTriggerDto[];

  @ApiProperty({ type: [CaseScoreReasonDto] })
  scoreReasons!: CaseScoreReasonDto[];

  @ApiProperty({ type: [String], example: [] })
  borrowerReasonCodes!: string[];

  @ApiProperty({ type: CaseTermsDto, nullable: true, description: 'Null unless approved' })
  recommendedTerms!: CaseTermsDto | null;

  @ApiProperty({ type: [CaseCheckDto], description: 'One per check category' })
  checks!: CaseCheckDto[];
}

export class CaseDetailDto extends CaseDto {
  @ApiProperty({ type: [CaseActivityDto], description: 'Oldest first' })
  activity!: CaseActivityDto[];

  @ApiProperty({
    type: CaseApplicationDto,
    nullable: true,
    description: 'Null when the tenant holds no application for the case',
  })
  application!: CaseApplicationDto | null;

  @ApiProperty({ type: CaseDecisionDto, nullable: true, description: 'Null until decided' })
  decision!: CaseDecisionDto | null;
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

const CHECK_RESULT: Record<CheckCategory, (f: Facts) => string> = {
  'credit-bureau': (f) =>
    f.bureauFile === 'full'
      ? `Full file · score ${f.bureauScore}`
      : f.bureauFile === 'thin'
        ? 'Thin file'
        : 'No hit',
  kyc: (f) => (f.kycOutcome === 'pass' ? 'Pass' : 'Fail'),
  aml: (f) => (f.amlMatchLists?.length ? `Match: ${f.amlMatchLists.join(', ')}` : 'Clear'),
  fraud: (f) => ({ low: 'Low risk', medium: 'Medium risk', high: 'High risk' })[f.fraudRisk!],
  'income-verification': (f) => (f.verifiedMonthlyIncome === null ? 'Not verified' : 'Verified'),
};

const checkRows = (checks: Checks, facts: Facts): CaseCheckDto[] =>
  CHECK_CATEGORIES.map((category) => {
    const c = checks[category];
    return c.status === 'ok'
      ? {
          category,
          providerMode: c.providerMode as ProviderMode,
          result: CHECK_RESULT[category](facts),
          unavailableReason: null,
        }
      : { category, providerMode: null, result: null, unavailableReason: c.reason };
  });

const toApplication = (a: ApplicationRecord): CaseApplicationDto => ({
  customerRef: a.customerRef,
  declaredMonthlyIncome: formatMoney(a.declaredMonthlyIncome),
  coreCustomerId: a.coreCustomerId,
  consents: a.consents.map(({ type, termsVersion, recordedAt }) => ({
    type,
    termsVersion,
    recordedAt,
  })),
});

const toDecision = (d: DecisionRecord): CaseDecisionDto => ({
  outcome: d.outcome,
  rulesOutcome: d.rulesOutcome,
  decidedAt: d.decidedAt,
  ruleSetVersion: d.ruleSetVersion,
  modelVersion: d.modelVersion,
  score: d.score,
  grade: d.grade,
  probabilityOfDefault: d.probabilityOfDefault?.toFixed(3) ?? null,
  ruleResults: d.ruleResults.map(({ id, kind, result, value }) => ({ id, kind, result, value })),
  triggers: d.triggers.map(({ code, detail }) => ({ code, detail })),
  scoreReasons: d.scoreReasons.map(({ code, direction, staffText }) => ({
    code,
    direction,
    staffText,
  })),
  borrowerReasonCodes: d.borrowerReasonCodes,
  recommendedTerms: d.recommendedAmount && {
    amount: formatMoney(d.recommendedAmount),
    tenorMonths: d.recommendedTenorMonths!,
    annualRate: formatRateKeepingPrecision(d.recommendedAnnualRate!),
  },
  checks: checkRows(d.checks, d.facts),
});

@ApiTags('cases')
@Roles('branch', 'officer', 'approver')
@Controller('cases')
export class CasesController {
  constructor(
    private readonly cases: CasesService,
    private readonly intake: IntakeService,
    private readonly decisions: DecisionsService,
  ) {}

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
    const [application, decision] = await Promise.all([
      this.intake.get(staff.tenantId, c.applicationId),
      this.decisions.findByApplication(staff.tenantId, c.applicationId),
    ]);
    return {
      ...toDto(c),
      activity: c.activity.map(({ actor, action, occurredAt, stageBefore, stageAfter }) => ({
        actor,
        action,
        occurredAt,
        stageBefore,
        stageAfter,
      })),
      application: application && toApplication(application),
      decision: decision && toDecision(decision),
    };
  }
}
