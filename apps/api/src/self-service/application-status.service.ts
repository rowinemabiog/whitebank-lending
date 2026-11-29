import { Injectable } from '@nestjs/common';
import { borrowerReasons, DecisionsService, POLICY_REQUIREMENTS_NOT_MET } from '../decisioning';
import { IntakeService } from '../intake';
import { CasesService, type CaseStage } from '../workflow';

export const BORROWER_STAGES = [
  'in_review',
  'offer_ready',
  'signing',
  'preparing_loan',
  'disbursed',
  'declined',
] as const;
export type BorrowerStage = (typeof BORROWER_STAGES)[number];

export const NEXT_ACTIONS = ['review_offer', 'sign_agreement', 'upload_bank_statements'] as const;
export type NextActionCode = (typeof NEXT_ACTIONS)[number];

export interface ApplicationStatus {
  applicationId: string;
  stage: BorrowerStage;
  message: string;
  nextAction: { code: NextActionCode; label: string } | null;
  reasons: { code: string; text: string }[];
}

type StageView = Pick<ApplicationStatus, 'stage' | 'message' | 'nextAction'>;

const IN_REVIEW: StageView = {
  stage: 'in_review',
  message: 'Your application is being reviewed.',
  nextAction: null,
};
const DOCUMENTS_REQUESTED: StageView = {
  stage: 'in_review',
  message: 'We need a few more documents to review your application.',
  nextAction: {
    code: 'upload_bank_statements',
    label: 'Upload your last 3 months of bank statements',
  },
};
const PREPARING: StageView = {
  stage: 'preparing_loan',
  message: "We're setting up your loan.",
  nextAction: null,
};

const STAGE_UNTIL_CASE_CREATED: CaseStage = 'submitted';

const STAGES: Record<CaseStage, StageView> = {
  submitted: IN_REVIEW,
  review: IN_REVIEW,
  approval: IN_REVIEW,
  offer: {
    stage: 'offer_ready',
    message: 'Your loan offer is ready.',
    nextAction: { code: 'review_offer', label: 'Review your offer' },
  },
  documentation: {
    stage: 'signing',
    message: 'You accepted your offer.',
    nextAction: { code: 'sign_agreement', label: 'Sign your loan agreement' },
  },
  booking: PREPARING,
  pending_checker: PREPARING,
  disbursed: {
    stage: 'disbursed',
    message: 'Your loan has been released to your account.',
    nextAction: null,
  },
  declined: {
    stage: 'declined',
    message: "We're sorry, we can't approve your application at this time.",
    nextAction: null,
  },
};

@Injectable()
export class ApplicationStatusService {
  constructor(
    private readonly intake: IntakeService,
    private readonly cases: CasesService,
    private readonly decisions: DecisionsService,
  ) {}

  async get(
    tenantId: string,
    customerRef: string,
    applicationId: string,
  ): Promise<ApplicationStatus | null> {
    const application = await this.intake.get(tenantId, applicationId);
    if (!application || application.customerRef !== customerRef) return null;
    const caseStage =
      (await this.cases.stageOf(tenantId, applicationId)) ?? STAGE_UNTIL_CASE_CREATED;
    const codes =
      caseStage === 'declined'
        ? ((await this.decisions.findByApplication(tenantId, applicationId))?.borrowerReasonCodes ??
          [])
        : null;
    // A referred decision has no borrower codes; an approver's decline shows the generic one.
    const reasons = codes
      ? borrowerReasons(codes.length ? codes : [POLICY_REQUIREMENTS_NOT_MET])
      : [];
    const view =
      caseStage === 'review' && (await this.cases.openRequest(tenantId, applicationId))
        ? DOCUMENTS_REQUESTED
        : STAGES[caseStage];
    return { applicationId, ...view, reasons };
  }
}
