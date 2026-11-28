import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DecisionRecord } from './decision.entity';
import { evaluate, type EvaluateInput, type Evaluation } from './evaluate';

@Injectable()
export class DecisionsService {
  constructor(private readonly db: DataSource) {}

  /** The application's decision record, for its own tenant only (LND-NFR-011). */
  findByApplication(tenantId: string, applicationId: string): Promise<DecisionRecord | null> {
    return this.db.getRepository(DecisionRecord).findOneBy({ tenantId, applicationId });
  }

  /** The pure rule set evaluation, exported so Scenarios without a persona test it in-process. */
  evaluate(input: EvaluateInput): Evaluation {
    return evaluate(input);
  }
}
