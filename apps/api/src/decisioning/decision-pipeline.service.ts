import { BeforeApplicationShutdown, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ScoringService } from '../ai-scoring';
import { EventBus, type DomainEvent, type LoanTerms } from '../common/events';
import { Decimal, formatMoney } from '../common/money';
import {
  AmlClient,
  configuredMode,
  CreditBureauClient,
  FraudClient,
  IncomeVerificationClient,
  KycClient,
  ProviderUnavailable,
} from '../integration-hub';
import { ProductsService } from '../products';
import { DecisionRecord, RuleSet } from './decision.entity';
import {
  evaluate,
  isRuleSetParameters,
  type CheckCategory,
  type Checks,
  type Facts,
} from './evaluate';

const moneyStrings = (v: unknown): unknown =>
  Decimal.isDecimal(v)
    ? formatMoney(v)
    : Array.isArray(v)
      ? v.map(moneyStrings)
      : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, moneyStrings(x)]))
        : v;

const ageOn = (birthDate: string, asOf: string) =>
  Number(asOf.slice(0, 4)) -
  Number(birthDate.slice(0, 4)) -
  (asOf.slice(5) < birthDate.slice(5) ? 1 : 0);

@Injectable()
export class DecisionPipeline implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger('decisioning');
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly bus: EventBus,
    private readonly db: DataSource,
    private readonly products: ProductsService,
    private readonly scoring: ScoringService,
    private readonly bureau: CreditBureauClient,
    private readonly kyc: KycClient,
    private readonly aml: AmlClient,
    private readonly fraud: FraudClient,
    private readonly income: IncomeVerificationClient,
  ) {}

  onModuleInit(): void {
    this.bus.on('ApplicationSubmitted', 'decisioning.pipeline', (e) => {
      const run = this.decide(e);
      this.running.add(run);
      const done = () => this.running.delete(run);
      run.then(done, done);
      return run;
    });
  }

  // In-flight decisions finish before TypeORM closes the connection (onApplicationShutdown).
  beforeApplicationShutdown(): Promise<unknown> {
    return Promise.allSettled(this.running);
  }

  private async decide(e: DomainEvent<'ApplicationSubmitted'>): Promise<void> {
    const { tenantId, payload: p } = e;
    const { applicationId } = p;
    if (await this.db.getRepository(DecisionRecord).existsBy({ tenantId, applicationId })) return;
    const product = await this.products.getVersion(tenantId, p.productCode, p.productVersion);
    if (!product) {
      // Intake guarantees the version; only synthetic test events lack it. Never the payload (ADR-0005 R3).
      this.logger.log(`event ${e.id} skipped: product version not found`);
      return;
    }
    const ruleSet = await this.db.getRepository(RuleSet).findOne({
      where: { tenantId, productCode: p.productCode },
      order: { version: 'DESC' },
    });

    const subjectRef = p.applicantReference;
    const settled = await Promise.allSettled([
      this.bureau.pull({ subjectRef }),
      this.kyc.verify({ subjectRef }),
      this.aml.screen({ subjectRef }),
      this.fraud.assess({ subjectRef }),
      this.income.verify({
        applicantRef: subjectRef,
        declaredMonthlyIncome: p.declaredMonthlyIncome,
      }),
    ]);
    const unavailable: { category: CheckCategory; reason: string }[] = [];
    const checks = {} as Checks;
    const ok = <T extends { providerMode: string }>(
      s: PromiseSettledResult<T>,
      category: CheckCategory,
    ): T | null => {
      if (s.status === 'fulfilled') {
        checks[category] = {
          status: 'ok',
          providerMode: s.value.providerMode,
          result: moneyStrings(s.value) as object,
        };
        return s.value;
      }
      if (!(s.reason instanceof ProviderUnavailable)) throw s.reason;
      unavailable.push({ category, reason: s.reason.reason });
      checks[category] = {
        status: 'unavailable',
        reason: s.reason.reason,
        providerMode: configuredMode(category),
      };
      return null;
    };
    const report = ok(settled[0], 'credit-bureau');
    const kyc = ok(settled[1], 'kyc');
    const aml = ok(settled[2], 'aml');
    const fraud = ok(settled[3], 'fraud');
    const income = ok(settled[4], 'income-verification');

    const asOf = e.occurredAt.toISOString().slice(0, 10);
    const declared = p.declaredMonthlyIncome;
    const verified = income?.outcome === 'verified' ? income.verifiedMonthlyIncome : null;
    const installments =
      report &&
      (report.outcome === 'hit'
        ? report.activeLoans.reduce((sum, l) => sum.plus(l.monthlyInstallment), new Decimal(0))
        : new Decimal(0));
    const facts: Facts = {
      asOf,
      ageYears: ageOn(p.birthDate, asOf),
      amount: formatMoney(p.amount),
      tenorMonths: p.tenorMonths,
      declaredMonthlyIncome: formatMoney(declared),
      verifiedMonthlyIncome: verified && formatMoney(verified),
      employmentMonths: income && (income.outcome === 'verified' ? income.monthsOfHistory : 0),
      bureauFile:
        report && (report.outcome === 'no-hit' ? 'none' : report.score === null ? 'thin' : 'full'),
      bureauScore: report?.outcome === 'hit' ? report.score : null,
      monthlyInstallments: installments && formatMoney(installments),
      worstDelinquencyDays: report?.outcome === 'hit' ? report.worstDelinquencyDays : null,
      // The new loan's installment is left out: it needs a core quote (design decision 14).
      debtToIncome:
        installments && income ? installments.div(verified ?? declared).toFixed() : null,
      incomeMismatch: verified && declared.minus(verified).abs().div(declared).toFixed(),
      amlMatchLists: aml && (aml.outcome === 'match' ? aml.matches.map((m) => m.listName) : []),
      fraudRisk: fraud?.riskLevel ?? null,
      kycOutcome: kyc?.outcome ?? null,
    };

    const ev = evaluate({
      // An invalid tenant rule set refers like a missing one, never skips a rule.
      parameters: ruleSet && isRuleSetParameters(ruleSet.parameters) ? ruleSet.parameters : null,
      product: { automation: product.automation, autoApprovalLimit: product.autoApprovalLimit },
      facts,
      unavailable,
      score: (f) =>
        this.scoring.score({
          bureauScore: f.bureauScore,
          bureauFile: f.bureauFile!,
          debtToIncome: new Decimal(f.debtToIncome!),
          requestedAmount: new Decimal(f.amount),
          tenorMonths: f.tenorMonths,
          employmentMonths: f.employmentMonths!,
        }),
    });
    const score = ev.score;
    let recommendedTerms: LoanTerms | null = null;
    if (ev.outcome !== 'declined' && score?.recommended) {
      const rate = product.rates.find((r) => r.grade === score.grade);
      if (rate) recommendedTerms = { ...score.recommended, annualRate: rate.annualRate };
      else if (ev.outcome === 'approved')
        throw new Error(`product version has no rate for grade ${score.grade}`);
    }

    const { raw } = await this.db
      .createQueryBuilder()
      .insert()
      .into(DecisionRecord)
      .values({
        tenantId,
        applicationId,
        productCode: p.productCode,
        productVersion: p.productVersion,
        ruleSetVersion: ruleSet?.version ?? null,
        modelVersion: score?.modelVersion ?? null,
        outcome: ev.outcome,
        rulesOutcome: ev.rulesOutcome,
        score: score?.score ?? null,
        grade: score?.grade ?? null,
        probabilityOfDefault: score?.probabilityOfDefault ?? null,
        facts,
        checks,
        ruleResults: ev.ruleResults,
        triggers: ev.triggers,
        scoreReasons: score?.reasons ?? [],
        borrowerReasonCodes: ev.borrowerReasonCodes,
        recommendedAmount: recommendedTerms?.amount ?? null,
        recommendedTenorMonths: recommendedTerms?.tenorMonths ?? null,
        recommendedAnnualRate: recommendedTerms?.annualRate ?? null,
      })
      .orIgnore()
      .returning('id')
      .execute();
    const id = (raw as { id: string }[])[0]?.id;
    if (!id) return;

    if (aml?.outcome === 'match')
      this.bus.publish('ScreeningMatchFound', tenantId, {
        applicationId,
        displayName: p.displayName,
        screeningResultId: id,
        listType: 'sanctions', // the AML contract has no list type yet
        matches: aml.matches.map(({ listName, summary }) => ({ listName, summary })),
      });
    this.bus.publish('DecisionMade', tenantId, {
      applicationId,
      decisionRecordId: id,
      outcome: ev.outcome,
      grade: score?.grade ?? null,
      recommendedTerms: ev.outcome === 'approved' ? recommendedTerms : null,
      reasonCodes: ev.borrowerReasonCodes,
    });
  }
}
