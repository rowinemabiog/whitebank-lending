// Public surface of ai-scoring. Other modules import only from here (ADR-0001 R2).
export { AiScoringModule } from './ai-scoring.module';
export { ScoringInputInvalid, ScoringService } from './scoring.service';
export { REASONS } from './cold-start-scorecard';
export type { Grade, Reason, ReasonCode, ScoreResult, ScoringInput } from './cold-start-scorecard';
