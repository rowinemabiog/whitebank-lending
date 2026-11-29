import type { components } from '@/lib/api-types';

type Stage = components['schemas']['CaseDto']['stage'];

const INFO = 'bg-blue-050 text-blue-700';
const WARN = 'bg-gold-050 text-gold-700 shadow-[inset_0_0_0_1px_var(--color-gold-200)]';

const STAGES: Record<Stage, [label: string, tone: string]> = {
  submitted: ['Submitted', INFO],
  review: ['Review', WARN],
  approval: ['Approval', WARN],
  offer: ['Offer', INFO],
  declined: ['Declined', 'bg-red-050 text-red-700'],
  documentation: ['Documentation', INFO],
  booking: ['Booking', INFO],
  pending_checker: ['Pending checker', WARN],
  disbursed: [
    'Disbursed',
    'bg-green-050 text-green-700 shadow-[inset_0_0_0_1px_var(--color-green-100)]',
  ],
};

export function StagePill({ stage }: { stage: Stage }) {
  const [label, tone] = STAGES[stage];
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ${tone}`}
    >
      {label}
    </span>
  );
}
