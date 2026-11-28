// Public surface of decisioning. Other modules import only from here (ADR-0001 R2).
export { DecisioningModule } from './decisioning.module';
export { DecisionsService } from './decisions.service';
export type { DecisionRecord, Outcome } from './decision.entity';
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
