import type { CoreCustomer } from '../core-banking/core-banking';
import type { IncomeSource } from '../income-verification/income-verification';

export interface BureauBehaviour {
  delayMs?: number;
  fail?: 'outage' | 'timeout' | 'malformed';
  report?: {
    score: number | null;
    activeLoans: { productType: string; outstandingBalance: string; monthlyInstallment: string }[];
    worstDelinquencyDays: number;
  };
}

export interface Behaviour<R> {
  delayMs?: number;
  fail?: 'outage' | 'timeout' | 'malformed';
  result?: R;
}

export interface Persona {
  label: string;
  core?: Omit<CoreCustomer, 'providerMode' | 'cif'>;
  bureau?: BureauBehaviour;
  kyc?: Behaviour<{ outcome: 'pass' | 'fail'; liveness: 'pass' | 'fail'; reasons: string[] }>;
  aml?: Behaviour<
    { outcome: 'clear' } | { outcome: 'match'; matches: { listName: string; summary: string }[] }
  >;
  fraud?: Behaviour<{
    riskLevel: 'low' | 'medium' | 'high';
    signals: { code: string; description: string }[];
  }>;
  income?: Behaviour<{
    ratioOfDeclared: string;
    source: IncomeSource;
    employer: string;
    monthsOfHistory: number;
  }>;
  esignature?: Behaviour<never>;
  statements?: Behaviour<{
    averageMonthlySalaryCredit: string;
    monthsCovered: number;
    monthsWithSalaryCredit: number;
    recurringObligations: { description: string; monthlyAmount: string }[];
    averageDailyBalance: string;
    returnedItems: number;
  }>;
}

export const PERSONAS: Record<string, Persona> = {
  'SYN-F1-PRIME': {
    label: 'Prime borrower: auto-approve',
    core: {
      fullName: 'Synthetic Prime Borrower',
      birthDate: '1988-04-12',
      kycStatus: 'verified',
      depositAccounts: [
        { accountRef: 'SYN-ACCT-F1-0001', type: 'savings' },
        { accountRef: 'SYN-ACCT-F1-0002', type: 'current' },
      ],
    },
    bureau: {
      delayMs: 150,
      report: {
        score: 780,
        activeLoans: [
          {
            productType: 'personal',
            outstandingBalance: '85000.00',
            monthlyInstallment: '4500.00',
          },
        ],
        worstDelinquencyDays: 0,
      },
    },
    kyc: { delayMs: 100, result: { outcome: 'pass', liveness: 'pass', reasons: [] } },
    aml: { delayMs: 50, result: { outcome: 'clear' } },
    fraud: { delayMs: 50, result: { riskLevel: 'low', signals: [] } },
    income: {
      delayMs: 120,
      result: {
        ratioOfDeclared: '1',
        source: 'payroll',
        employer: 'Lumen Health Systems',
        monthsOfHistory: 72,
      },
    },
    esignature: { delayMs: 100 },
  },
  'SYN-F6-SANCTIONS': {
    label: 'F6 sanctions hit (the hit is the AML adapter’s; the bureau file is ordinary)',
    bureau: {
      report: {
        score: 690,
        activeLoans: [
          {
            productType: 'credit-card',
            outstandingBalance: '32000.00',
            monthlyInstallment: '1600.00',
          },
        ],
        worstDelinquencyDays: 0,
      },
    },
    aml: {
      result: {
        outcome: 'match',
        matches: [{ listName: 'OFAC SDN (simulated)', summary: '94% name match (synthetic)' }],
      },
    },
  },
  'SYN-F2-THIN': {
    label: 'Thin file: referred',
    core: {
      fullName: 'Synthetic Thin-File Borrower',
      birthDate: '1999-03-08',
      kycStatus: 'verified',
      depositAccounts: [{ accountRef: 'SYN-ACCT-F2-0001', type: 'savings' }],
    },
    bureau: {
      report: {
        score: null,
        activeLoans: [
          {
            productType: 'credit-card',
            outstandingBalance: '42000.00',
            monthlyInstallment: '6000.00',
          },
        ],
        worstDelinquencyDays: 0,
      },
    },
    income: {
      result: {
        ratioOfDeclared: '1',
        source: 'payroll',
        employer: 'Brightline BPO Services',
        monthsOfHistory: 36,
      },
    },
    statements: {
      delayMs: 150,
      result: {
        averageMonthlySalaryCredit: '54800.00',
        monthsCovered: 3,
        monthsWithSalaryCredit: 3,
        recurringObligations: [
          { description: 'Credit card payment (synthetic)', monthlyAmount: '6000.00' },
        ],
        averageDailyBalance: '18450.00',
        returnedItems: 0,
      },
    },
  },
  'SYN-BUREAU-OUTAGE': {
    label: 'Bureau outage: manual review',
    core: {
      fullName: 'Synthetic Outage Borrower',
      birthDate: '1985-11-20',
      kycStatus: 'verified',
      depositAccounts: [{ accountRef: 'SYN-ACCT-BO-0001', type: 'savings' }],
    },
    bureau: { fail: 'outage' },
  },
  'SYN-THIN-FILE': {
    label: 'Thin bureau file, too little history to score',
    bureau: { report: { score: null, activeLoans: [], worstDelinquencyDays: 0 } },
  },
  'SYN-FRAUD-HIGH': {
    label: 'High fraud risk',
    fraud: {
      result: {
        riskLevel: 'high',
        signals: [
          {
            code: 'velocity',
            description: '4 applications with this mobile number in 24 hours (synthetic)',
          },
          {
            code: 'duplicate-identity',
            description: 'ID number already used by another applicant (synthetic)',
          },
        ],
      },
    },
  },
  'SYN-KYC-FAIL': {
    label: 'Fails eKYC: face does not match the ID and liveness fails',
    kyc: {
      result: { outcome: 'fail', liveness: 'fail', reasons: ['face-mismatch', 'liveness-failed'] },
    },
  },
  'SYN-INCOME-MISMATCH': {
    label: 'Verified income more than 15% below declared',
    income: {
      result: {
        ratioOfDeclared: '0.75',
        source: 'employer',
        employer: 'Meridian Logistics Inc.',
        monthsOfHistory: 18,
      },
    },
  },
  'SYN-NO-INCOME-RECORD': { label: 'No income or employment record' },
  'SYN-OUTAGE': {
    label: 'Provider outage',
    bureau: { fail: 'outage' },
    kyc: { fail: 'outage' },
    aml: { fail: 'outage' },
    fraud: { fail: 'outage' },
    income: { fail: 'outage' },
    esignature: { fail: 'outage' },
    statements: { fail: 'outage' },
  },
  'SYN-TIMEOUT': {
    label: 'Provider never answers',
    bureau: { fail: 'timeout' },
    kyc: { fail: 'timeout' },
    aml: { fail: 'timeout' },
    fraud: { fail: 'timeout' },
    income: { fail: 'timeout' },
    esignature: { fail: 'timeout' },
    statements: { fail: 'timeout' },
  },
  'SYN-MALFORMED': {
    label: 'Provider replies off-contract',
    bureau: { fail: 'malformed' },
    kyc: { fail: 'malformed' },
    aml: { fail: 'malformed' },
    fraud: { fail: 'malformed' },
    income: { fail: 'malformed' },
    esignature: { fail: 'malformed' },
    statements: { fail: 'malformed' },
  },
};
