import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Length, Matches, Min } from 'class-validator';
import { formatMoney, formatRateKeepingPrecision, IsMoney } from '../common/money';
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
import { CurrentStaff, Roles, simulatedIdentityEnabled, type StaffPrincipal } from '../platform';
import {
  APPROVAL_ACTIONS,
  CASE_STAGES,
  DOCUMENT_REQUEST_STATUSES,
  DOCUMENT_TYPES,
  REASON_CODE_KEYS,
  RECOMMENDATION_DECISIONS,
  type ApprovalAction,
  type CaseChannel,
  type CaseDocumentRequest,
  type CaseRecommendation,
  type CaseStage,
  type DocumentRequestStatus,
  type DocumentType,
  type ReasonCode,
  type RecommendationDecision,
} from './case.entity';
import {
  CASE_STATUSES,
  CasesService,
  SIMULATED_ACTIONS,
  simulatedActionFor,
  type CaseStatus,
  type CaseView,
  type SimulatedAction,
} from './cases.service';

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

  @ApiProperty({ type: 'integer', example: 24, description: 'Requested tenor' })
  tenorMonths!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '120000.00',
    description: 'Offered amount, a decimal string; null until an offer exists',
  })
  offeredAmount!: string | null;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    example: 36,
    description: 'Offered tenor; null until an offer exists',
  })
  offeredTenorMonths!: number | null;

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

  @ApiProperty({ type: String, nullable: true, example: 'Home renovation' })
  purpose!: string | null;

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

export class CaseBandsDto {
  @ApiProperty({ type: 'integer', example: 600, description: 'Scores below this decline' })
  declineBelow!: number;

  @ApiProperty({ type: 'integer', example: 700, description: 'Scores from this approve' })
  approveFrom!: number;
}

export class CaseCheckDto {
  @ApiProperty({ enum: CHECK_CATEGORIES })
  category!: CheckCategory;

  @ApiProperty({
    enum: PROVIDER_MODES,
    nullable: true,
    description:
      'The configured mode, also when the provider was unavailable; null for an unavailable check decided before modes were kept. Anything but live is not real data',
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

  @ApiProperty({
    type: CaseBandsDto,
    nullable: true,
    description: "The rule set version's score bands; null without a rule set",
  })
  bands!: CaseBandsDto | null;

  @ApiProperty({ type: [CaseRuleResultDto] })
  ruleResults!: CaseRuleResultDto[];

  @ApiProperty({ type: [CaseTriggerDto] })
  triggers!: CaseTriggerDto[];

  @ApiProperty({ type: [CaseScoreReasonDto] })
  scoreReasons!: CaseScoreReasonDto[];

  @ApiProperty({ type: [String], example: [] })
  borrowerReasonCodes!: string[];

  @ApiProperty({
    type: CaseTermsDto,
    nullable: true,
    description: 'The AI terms (an approval or a referral); null when declined or not priced',
  })
  recommendedTerms!: CaseTermsDto | null;

  @ApiProperty({ type: [CaseCheckDto], description: 'One per check category' })
  checks!: CaseCheckDto[];
}

export class RecommendCaseDto {
  @ApiProperty({ enum: RECOMMENDATION_DECISIONS, example: 'counter' })
  @IsIn(RECOMMENDATION_DECISIONS)
  decision!: RecommendationDecision;

  @ApiPropertyOptional({
    example: '120000.00',
    description: 'A decimal string; required for approve and counter, refused for decline',
  })
  @IsOptional()
  @IsMoney()
  amount?: string;

  @ApiPropertyOptional({
    type: 'integer',
    example: 36,
    minimum: 1,
    description: 'Required for approve and counter, refused for decline',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  tenorMonths?: number;

  @ApiPropertyOptional({
    enum: REASON_CODE_KEYS,
    description: 'Required when the recommendation differs from the AI terms',
  })
  @IsOptional()
  @IsIn(REASON_CODE_KEYS)
  reasonCode?: ReasonCode;

  @ApiProperty({
    example: 'Statements confirm salary of 54,800.00.',
    minLength: 1,
    maxLength: 2000,
  })
  @IsString()
  @Length(1, 2000)
  @Matches(/\S/, { message: 'rationale must not be blank' })
  rationale!: string;
}

export class CaseAiTermsDto {
  @ApiProperty({ example: '100000.00', description: 'A decimal string' })
  amount!: string;

  @ApiProperty({ type: 'integer', example: 36 })
  tenorMonths!: number;
}

export class CaseRecommendationDto {
  @ApiProperty({ enum: RECOMMENDATION_DECISIONS })
  decision!: RecommendationDecision;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '120000.00',
    description: 'Null for decline',
  })
  amount!: string | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 36, description: 'Null for decline' })
  tenorMonths!: number | null;

  @ApiProperty({ enum: REASON_CODE_KEYS, nullable: true })
  reasonCode!: ReasonCode | null;

  @ApiProperty({ description: 'True when it differs from the AI terms (LND-AIS-011)' })
  override!: boolean;

  @ApiProperty({
    type: CaseAiTermsDto,
    nullable: true,
    description: 'The AI terms it was compared against; null when there were none',
  })
  aiTerms!: CaseAiTermsDto | null;

  @ApiProperty()
  rationale!: string;

  @ApiProperty({ example: 'Paolo Tan', description: "The recommending officer's display name" })
  recommendedBy!: string;

  @ApiProperty({ format: 'date-time' })
  recommendedAt!: Date;
}

export class ApproveCaseDto {
  @ApiProperty({
    enum: APPROVAL_ACTIONS,
    example: 'approve',
    description:
      'approve: send the recommended terms as the offer; return: send back to the officer; decline: confirm a decline recommendation',
  })
  @IsIn(APPROVAL_ACTIONS)
  action!: ApprovalAction;
}

export class CaseApprovalDto {
  @ApiProperty({ enum: APPROVAL_ACTIONS })
  action!: ApprovalAction;

  @ApiProperty({ enum: CASE_STAGES, example: 'offer', description: 'The case stage after it' })
  stage!: CaseStage;

  @ApiProperty({ example: 'Rina Aquino', description: "The approver's display name" })
  decidedBy!: string;

  @ApiProperty({ format: 'date-time' })
  decidedAt!: Date;
}

export class RequestDocumentsDto {
  @ApiProperty({ enum: DOCUMENT_TYPES, example: 'bank_statements' })
  @IsIn(DOCUMENT_TYPES)
  documentType!: DocumentType;
}

export class CaseDocumentRequestDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: DOCUMENT_TYPES, description: 'bank_statements: the last 3 months' })
  documentType!: DocumentType;

  @ApiProperty({ enum: DOCUMENT_REQUEST_STATUSES })
  status!: DocumentRequestStatus;

  @ApiProperty({ example: 'Paolo Tan', description: "The requesting officer's display name" })
  requestedBy!: string;

  @ApiProperty({ format: 'date-time' })
  requestedAt!: Date;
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

  @ApiProperty({
    type: CaseRecommendationDto,
    nullable: true,
    description: 'The latest recommendation; null when none',
  })
  recommendation!: CaseRecommendationDto | null;

  @ApiProperty({
    type: CaseDocumentRequestDto,
    nullable: true,
    description: 'The open document request; null when none is open',
  })
  documentRequest!: CaseDocumentRequestDto | null;

  @ApiProperty({
    enum: SIMULATED_ACTIONS,
    nullable: true,
    description:
      'The borrower step staff may simulate now; null when none applies or simulation is off (outside simulated identity, or in production)',
  })
  simulatedBorrowerAction!: SimulatedAction | null;
}

export const toDto = (c: CaseView): CaseDto => ({
  id: c.id,
  applicationId: c.applicationId,
  displayName: c.displayName,
  productCode: c.productCode,
  productVersion: c.productVersion,
  productName: c.productName,
  amount: formatMoney(c.amount),
  tenorMonths: c.tenorMonths,
  offeredAmount: c.offeredAmount && formatMoney(c.offeredAmount),
  offeredTenorMonths: c.offeredTenorMonths,
  channel: c.channel,
  stage: c.stage,
  submittedAt: c.submittedAt,
  updatedAt: c.updatedAt,
});

export const toRecommendation = (r: CaseRecommendation): CaseRecommendationDto => ({
  decision: r.decision,
  amount: r.amount && formatMoney(r.amount),
  tenorMonths: r.tenorMonths,
  reasonCode: r.reasonCode,
  override: r.override,
  aiTerms: r.aiAmount && { amount: formatMoney(r.aiAmount), tenorMonths: r.aiTenorMonths! },
  rationale: r.rationale,
  recommendedBy: r.recommendedByName,
  recommendedAt: r.createdAt,
});

const toDocumentRequest = (r: CaseDocumentRequest): CaseDocumentRequestDto => ({
  id: r.id,
  documentType: r.documentType,
  status: r.status,
  requestedBy: r.requestedByName,
  requestedAt: r.createdAt,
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
      : {
          category,
          providerMode: (c.providerMode as ProviderMode | undefined) ?? null,
          result: null,
          unavailableReason: c.reason,
        };
  });

const toApplication = (a: ApplicationRecord): CaseApplicationDto => ({
  customerRef: a.customerRef,
  declaredMonthlyIncome: formatMoney(a.declaredMonthlyIncome),
  coreCustomerId: a.coreCustomerId,
  purpose: a.purpose,
  consents: a.consents.map(({ type, termsVersion, recordedAt }) => ({
    type,
    termsVersion,
    recordedAt,
  })),
});

const toDecision = (d: DecisionRecord, bands: CaseBandsDto | null): CaseDecisionDto => ({
  outcome: d.outcome,
  rulesOutcome: d.rulesOutcome,
  decidedAt: d.decidedAt,
  ruleSetVersion: d.ruleSetVersion,
  modelVersion: d.modelVersion,
  score: d.score,
  grade: d.grade,
  probabilityOfDefault: d.probabilityOfDefault?.toFixed(3) ?? null,
  bands,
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
    const bands =
      decision &&
      (await this.decisions.bands(staff.tenantId, decision.productCode, decision.ruleSetVersion));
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
      decision: decision && toDecision(decision, bands),
      recommendation: c.recommendation && toRecommendation(c.recommendation),
      documentRequest: c.documentRequest && toDocumentRequest(c.documentRequest),
      simulatedBorrowerAction: simulatedIdentityEnabled() ? simulatedActionFor(c) : null,
    };
  }

  @Post(':id/recommendation')
  @Roles('officer')
  @ApiCreatedResponse({ type: CaseRecommendationDto })
  @ApiBadRequestResponse({ description: 'id is not a UUID, or the body is malformed' })
  @ApiForbiddenResponse({ description: 'Only officers recommend' })
  @ApiNotFoundResponse({ description: 'The tenant has no case with this id' })
  @ApiConflictResponse({
    description: "The case is not in review, or is waiting for the borrower's documents",
  })
  @ApiUnprocessableEntityResponse({
    description:
      "Terms missing or not allowed for the decision, an approval that is not the requested terms, terms outside the product's limits, or an override without a reason code",
  })
  async recommend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RecommendCaseDto,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<CaseRecommendationDto> {
    const r = await this.cases.recommend(staff, id, body);
    if (!r) throw new NotFoundException('Case not found');
    return toRecommendation(r);
  }

  @Post(':id/approval')
  @Roles('approver')
  @ApiCreatedResponse({ type: CaseApprovalDto })
  @ApiBadRequestResponse({ description: 'id is not a UUID, or the action is unknown' })
  @ApiForbiddenResponse({
    description:
      'Only approvers decide; the recommending user cannot decide; an approval above the user\'s authority (detail starts "Above your authority")',
  })
  @ApiNotFoundResponse({ description: 'The tenant has no case with this id' })
  @ApiConflictResponse({ description: 'The case is not in approval' })
  @ApiUnprocessableEntityResponse({
    description:
      'The action does not match the recommendation: approve on a decline, or decline on an approve or counter',
  })
  async decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { action }: ApproveCaseDto,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<CaseApprovalDto> {
    const d = await this.cases.decide(staff, id, action);
    if (!d) throw new NotFoundException('Case not found');
    return d;
  }

  @Post(':id/document-requests')
  @Roles('officer')
  @ApiCreatedResponse({ type: CaseDocumentRequestDto })
  @ApiBadRequestResponse({ description: 'id is not a UUID, or the document type is unknown' })
  @ApiForbiddenResponse({ description: 'Only officers request documents' })
  @ApiNotFoundResponse({ description: 'The tenant has no case with this id' })
  @ApiConflictResponse({ description: 'The case is not in review, or a request is already open' })
  async requestDocuments(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { documentType }: RequestDocumentsDto,
    @CurrentStaff() staff: StaffPrincipal,
  ): Promise<CaseDocumentRequestDto> {
    const r = await this.cases.requestDocuments(staff, id, documentType);
    if (!r) throw new NotFoundException('Case not found');
    return toDocumentRequest(r);
  }
}
