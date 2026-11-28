export interface BureauBehaviour {
  delayMs?: number;
  fail?: 'outage' | 'timeout' | 'malformed';
  report?: {
    score: number | null;
    activeLoans: { productType: string; outstandingBalance: string; monthlyInstallment: string }[];
    worstDelinquencyDays: number;
  };
}

export interface Persona {
  label: string;
  bureau?: BureauBehaviour;
}

export const PERSONAS: Record<string, Persona> = {
  'SYN-F1-PRIME': {
    label: 'F1 prime borrower, auto-approved personal loan',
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
  },
  'SYN-THIN-FILE': {
    label: 'Thin bureau file, too little history to score',
    bureau: { report: { score: null, activeLoans: [], worstDelinquencyDays: 0 } },
  },
  'SYN-OUTAGE': { label: 'Provider outage', bureau: { fail: 'outage' } },
  'SYN-TIMEOUT': { label: 'Provider never answers', bureau: { fail: 'timeout' } },
  'SYN-MALFORMED': { label: 'Provider replies off-contract', bureau: { fail: 'malformed' } },
};
