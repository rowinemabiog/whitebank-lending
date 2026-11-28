import { money } from '../common/money';
import {
  formatAmount,
  formatPercent,
  render,
  renderLoanDocuments,
  SIMULATED_BANNER,
} from './templates';

const line = (period: number, balance: string) => ({
  period,
  installment: money('8050.00'),
  principal: money('6250.00'),
  interest: money('1800.00'),
  balance: money(balance),
});

const input = (providerMode: 'simulated' | 'live') => ({
  borrowerName: 'Synthetic <Applicant> & "Co"',
  customerRef: 'SYN-F1-PRIME',
  applicationId: '00000000-0000-4000-8000-000000000099',
  productName: 'Personal loan',
  amount: money('150000.00'),
  tenorMonths: 2,
  annualRate: money('14.400000'),
  fee: money('1500.00'),
  disclosureVersion: 'TIL-PH-2026.1',
  acceptedAt: new Date('2026-11-28T23:30:00Z'),
  generatedAt: new Date('2026-11-29T00:10:00Z'),
  quote: {
    providerMode,
    installment: money('8050.00'),
    totalInterest: money('43200.00'),
    totalRepayable: money('193200.00'),
    eir: money('28.81'),
    schedule: [line(1, '143750.00'), line(2, '0.00')],
  },
});

describe('templates', () => {
  it('render escapes every {{field}} and merges {{{field}}} raw', () => {
    expect(render('<p>{{a}}</p>{{{b}}}', { a: `<b>&"'`, b: '<tr><td>1</td></tr>' })).toBe(
      '<p>&lt;b&gt;&amp;&quot;&#39;</p><tr><td>1</td></tr>',
    );
  });

  it('render throws on a placeholder with no field', () => {
    expect(() => render('{{known}} {{typo}}', { known: 'x' })).toThrow('typo');
    expect(() => render('{{{rows}}}', {})).toThrow('rows');
  });

  it('formats money with comma thousands and rates with at least 2 decimals', () => {
    expect(formatAmount(money('150000'))).toBe('150,000.00');
    expect(formatAmount(money('1234567.5'))).toBe('1,234,567.50');
    expect(formatAmount(money('0'))).toBe('0.00');
    expect(formatPercent(money('14.400000'))).toBe('14.40%');
    expect(formatPercent(money('14.125'))).toBe('14.125%');
  });

  it('renders the three documents with escaped fields, the schedule rows and the banner', () => {
    const docs = renderLoanDocuments(input('simulated'));

    expect(docs.map((d) => d.name)).toEqual([
      'loan-agreement.html',
      'disclosure-statement.html',
      'promissory-note.html',
    ]);
    for (const d of docs) {
      expect(d.content).toContain('Synthetic &lt;Applicant&gt; &amp; &quot;Co&quot;');
      expect(d.content).not.toContain('<Applicant>');
      expect(d.content).toContain('150,000.00');
      expect(d.content).toContain('14.40%');
      expect(d.content).toContain('2 months');
      expect(d.content).toContain(SIMULATED_BANNER);
    }
    const disclosure = docs[1].content;
    expect(disclosure).toContain('44,700.00');
    expect(disclosure).toContain('28.81%');
    expect(disclosure.match(/<tr><td>\d+<\/td>/g)).toHaveLength(2);
    expect(disclosure).toContain(
      '<tr><td>2</td><td>8,050.00</td><td>6,250.00</td><td>1,800.00</td><td>0.00</td></tr>',
    );
  });

  it('live documents carry no simulated banner', () => {
    for (const d of renderLoanDocuments(input('live')))
      expect(d.content).not.toContain(SIMULATED_BANNER);
  });
});
