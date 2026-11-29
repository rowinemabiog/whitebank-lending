import type { components } from './api-types';

export type ConsentType = components['schemas']['ConsentDto']['type'];

export const CONSENTS: { type: ConsentType; label: string; termsVersion: string }[] = [
  { type: 'credit_check', label: 'Credit bureau check', termsVersion: 'CC-2026.1' },
  {
    type: 'data_processing',
    label: 'Data processing (Data Privacy Act)',
    termsVersion: 'DP-2026.1',
  },
  { type: 'terms', label: 'Terms and conditions', termsVersion: 'TC-2026.1' },
];
