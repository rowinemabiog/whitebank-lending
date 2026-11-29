import { Decimal } from '../../common/money';
import { PERSONAS } from '../simulated/personas';
import { simulate } from '../simulated/simulate';
import { StatementAnalysis, StatementAnalysisClient, StatementInquiry } from './statement-analysis';

const MALFORMED = {
  outcome: 'analysed',
  providerMode: 'simulated',
  averageMonthlySalaryCredit: 54800,
  monthsCovered: 3,
  monthsWithSalaryCredit: 4,
};

export class SimulatedStatementAnalysis extends StatementAnalysisClient {
  async analyse({ applicantRef }: StatementInquiry): Promise<StatementAnalysis> {
    const r = await simulate(PERSONAS[applicantRef]?.statements, 'statement-analysis', MALFORMED);
    if (!r) return { outcome: 'no-analysis', providerMode: 'simulated' };
    if ((r as unknown) === MALFORMED) return r as unknown as StatementAnalysis;
    return {
      ...r,
      outcome: 'analysed',
      providerMode: 'simulated',
      averageMonthlySalaryCredit: new Decimal(r.averageMonthlySalaryCredit),
      recurringObligations: r.recurringObligations.map((o) => ({
        description: o.description,
        monthlyAmount: new Decimal(o.monthlyAmount),
      })),
      averageDailyBalance: new Decimal(r.averageDailyBalance),
    };
  }
}
