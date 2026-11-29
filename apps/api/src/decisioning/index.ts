// Public surface of decisioning. Other modules import only from here (ADR-0001 R2).
export { DecisioningModule } from './decisioning.module';
export { DecisionsService } from './decisions.service';
export { OUTCOMES, type DecisionRecord, type Outcome } from './decision.entity';
export {
  borrowerReasons,
  CHECK_CATEGORIES,
  POLICY_REQUIREMENTS_NOT_MET,
  RULE_IDS,
  TRIGGER_CODES,
} from './evaluate';
export type {
  CheckCategory,
  Checks,
  EvaluateInput,
  Evaluation,
  Facts,
  RuleResult,
  RuleSetParameters,
  Trigger,
} from './evaluate';
