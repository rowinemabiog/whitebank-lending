import type { components } from '@/lib/api-types';
import { amount, day } from '@/lib/format';

type Line = components['schemas']['ScheduleLineDto'];
type Column = 'principal' | 'interest' | 'total';

const centavos = (value: string) => BigInt(value.replace('.', ''));
const decimal = (c: bigint) => {
  const s = c.toString().padStart(3, '0');
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
};
const sum = (lines: Line[], column: Column) =>
  decimal(lines.reduce((acc, l) => acc + centavos(l[column]), BigInt(0)));

const num = 'px-3 py-1.5 text-right tabular-nums';

export function RepaymentSchedule({ lines }: { lines: Line[] }) {
  if (!lines.length) return null;
  return (
    <div className="mt-3 max-h-[420px] overflow-auto rounded-md border border-border-s">
      <table aria-label="Repayment schedule" className="w-full text-left text-[12.5px]">
        <thead className="sticky top-0 border-b border-border bg-card text-[11px] font-bold tracking-[.06em] text-muted uppercase">
          <tr>
            <th className="px-3 py-2">#</th>
            <th className="px-3 py-2">Due date</th>
            <th className={num}>Principal</th>
            <th className={num}>Interest</th>
            <th className={num}>Total</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.number} className="border-b border-border-s last:border-0">
              <td className="px-3 py-1.5 text-muted">{l.number}</td>
              <td className="px-3 py-1.5">{day(l.dueDate)}</td>
              <td className={num}>{amount(l.principal)}</td>
              <td className={num}>{amount(l.interest)}</td>
              <td className={num}>{amount(l.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 border-t border-border bg-card font-bold text-text-strong">
          <tr aria-label="Totals">
            <td className="px-3 py-2" colSpan={2}>
              Total
            </td>
            <td className={num}>{amount(sum(lines, 'principal'))}</td>
            <td className={num}>{amount(sum(lines, 'interest'))}</td>
            <td className={num}>{amount(sum(lines, 'total'))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
