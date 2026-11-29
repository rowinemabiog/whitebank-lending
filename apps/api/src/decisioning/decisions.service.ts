import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DecisionRecord, RuleSet } from './decision.entity';
import { evaluate, isRuleSetParameters, type EvaluateInput, type Evaluation } from './evaluate';

@Injectable()
export class DecisionsService {
  constructor(private readonly db: DataSource) {}

  /** The application's decision record, for its own tenant only (LND-NFR-011). */
  findByApplication(tenantId: string, applicationId: string): Promise<DecisionRecord | null> {
    return this.db.getRepository(DecisionRecord).findOneBy({ tenantId, applicationId });
  }

  /** The score bands of the rule set version a decision used; null without one. */
  async bands(
    tenantId: string,
    productCode: string,
    version: number | null,
  ): Promise<{ declineBelow: number; approveFrom: number } | null> {
    if (version === null) return null;
    const ruleSet = await this.db
      .getRepository(RuleSet)
      .findOneBy({ tenantId, productCode, version });
    if (!ruleSet || !isRuleSetParameters(ruleSet.parameters)) return null;
    const { declineBelow, approveFrom } = ruleSet.parameters;
    return { declineBelow, approveFrom };
  }

  /** The pure rule set evaluation, exported so Scenarios without a persona test it in-process. */
  evaluate(input: EvaluateInput): Evaluation {
    return evaluate(input);
  }
}
