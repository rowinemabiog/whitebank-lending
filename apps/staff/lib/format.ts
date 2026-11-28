import type { components } from './api-types';

type Channel = components['schemas']['CaseDto']['channel'];

export const CHANNELS: Record<Channel, string> = {
  mobile: 'Mobile app',
  web: 'Web app',
  branch: 'Branch',
  email_file: 'Email or file',
};

// Formats the decimal string itself, so money never becomes a JS number (ADR-0003 R2).
const pesoFormat = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  maximumFractionDigits: 0,
});
export const peso = (amount: string) => pesoFormat.format(amount as `${number}`);

const whenFormat = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
export const when = (iso: string) => whenFormat.format(new Date(iso));
