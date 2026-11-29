import { money } from '../../src/common/money';
import { StatementAnalysis, StatementAnalysisClient } from '../../src/integration-hub';

export class BrokenStatementAnalysis extends StatementAnalysisClient {
  async analyse(): Promise<StatementAnalysis> {
    return {
      outcome: 'analysed',
      averageMonthlySalaryCredit: 54800,
      monthsCovered: 3,
      monthsWithSalaryCredit: 4,
      recurringObligations: [],
      averageDailyBalance: money('18450.00'),
      returnedItems: 0,
    } as unknown as StatementAnalysis;
  }
}
