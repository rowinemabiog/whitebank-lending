import type { components } from './api-types';

export type Recommendation = components['schemas']['CaseRecommendationDto'];
export type ReasonCode = NonNullable<Recommendation['reasonCode']>;

export const REASONS: Record<ReasonCode, string> = {
  VERIFIED_INCOME: 'Verified income supports a higher amount',
  DEPOSIT_RELATIONSHIP: 'Strong deposit relationship with the bank',
  ADDITIONAL_DOCUMENTS: 'Additional documents reduce risk',
  COLLATERAL_OR_GUARANTOR: 'Collateral or guarantor offered',
  POLICY_EXCEPTION: 'Policy exception approved by credit policy',
  HIGHER_RISK: 'Risk higher than score suggests',
};

export const DECISIONS: Record<Recommendation['decision'], string> = {
  counter: 'Counter-offer',
  approve: 'Approve as requested',
  decline: 'Decline',
};

export interface RecommendValues {
  decision: string;
  amount: string;
  tenorMonths: string;
  reasonCode: string;
  rationale: string;
}

/** What the dialog shows after a refused recommendation: the reason and the values entered. */
export type RecommendState = { error: string; values: RecommendValues } | null;
