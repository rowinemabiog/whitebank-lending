import { formatRateKeepingPrecision, type Decimal } from '../common/money';
import type { ProviderMode, Quote } from '../integration-hub';
import type { DocumentKind } from './agreement.entity';

export const SIMULATED_BANNER = 'SIMULATED: not a legal document';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]);

export function render(template: string, fields: Record<string, string>): string {
  return template.replace(
    /\{\{\{(\w+)\}\}\}|\{\{(\w+)\}\}/g,
    (_, raw?: string, escaped?: string) => {
      const name = (raw ?? escaped)!;
      const value = fields[name];
      if (value === undefined) throw new Error(`Template field ${name} has no value`);
      return raw ? value : escapeHtml(value);
    },
  );
}

export const formatAmount = (d: Decimal): string => {
  const [whole, cents] = d.toFixed(2).split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
};

export const formatPercent = (d: Decimal): string => `${formatRateKeepingPrecision(d)}%`;

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

const TERMS = `<table>
<tr><th>Borrower</th><td>{{borrowerName}} ({{customerRef}})</td></tr>
<tr><th>Application</th><td>{{applicationId}}</td></tr>
<tr><th>Product</th><td>{{productName}}</td></tr>
<tr><th>Principal</th><td>PHP {{amount}}</td></tr>
<tr><th>Term</th><td>{{tenor}}</td></tr>
<tr><th>Nominal interest rate</th><td>{{annualRate}} a year</td></tr>
</table>`;

const SCHEDULE_ROW = `<tr><td>{{period}}</td><td>{{installment}}</td><td>{{principal}}</td><td>{{interest}}</td><td>{{balance}}</td></tr>`;

// Lender-neutral wording only: no bank-specific text (ADR-0002 R2).
export const TEMPLATES: readonly {
  kind: DocumentKind;
  name: string;
  version: string;
  title: string;
  body: string;
}[] = [
  {
    kind: 'loan_agreement',
    name: 'loan-agreement.html',
    version: 'loan-agreement@1',
    title: 'Loan agreement',
    body: `<p>Date: {{generatedOn}}</p>
<p>This agreement is made between the Lender and {{borrowerName}}, the Borrower. The Lender lends the Borrower the principal below on these terms.</p>
${TERMS}
<p>The Borrower repays the loan in {{tenor}} of PHP {{installment}} each, as set out in the disclosure statement. A one-time fee of PHP {{fee}} applies.</p>
<p>The Borrower accepted the offer on {{acceptedOn}} after acknowledging disclosure statement {{disclosureVersion}}.</p>`,
  },
  {
    kind: 'disclosure_statement',
    name: 'disclosure-statement.html',
    version: 'disclosure-statement@1',
    title: 'Disclosure statement',
    body: `<p>Date: {{generatedOn}}. Disclosure version {{disclosureVersion}}.</p>
${TERMS}
<table>
<tr><th>Monthly installment</th><td>PHP {{installment}}</td></tr>
<tr><th>Total interest</th><td>PHP {{totalInterest}}</td></tr>
<tr><th>Fee</th><td>PHP {{fee}}</td></tr>
<tr><th>Total cost of credit</th><td>PHP {{totalCostOfCredit}}</td></tr>
<tr><th>Total repayable</th><td>PHP {{totalRepayable}}</td></tr>
<tr><th>Effective interest rate</th><td>{{eir}} a year</td></tr>
</table>
<h2>Repayment schedule</h2>
<table>
<thead><tr><th>No.</th><th>Installment</th><th>Principal</th><th>Interest</th><th>Balance</th></tr></thead>
<tbody>
{{{scheduleRows}}}
</tbody>
</table>
<p>The Borrower acknowledged this disclosure statement on {{acceptedOn}}.</p>`,
  },
  {
    kind: 'promissory_note',
    name: 'promissory-note.html',
    version: 'promissory-note@1',
    title: 'Promissory note',
    body: `<p>Date: {{generatedOn}}</p>
<p>For value received, {{borrowerName}} promises to pay the Lender the principal of PHP {{amount}} with interest at {{annualRate}} a year, PHP {{totalRepayable}} in all, in {{tenor}} of PHP {{installment}} each.</p>
${TERMS}`,
  },
];

export interface LoanDocumentInput {
  borrowerName: string;
  customerRef: string;
  applicationId: string;
  productName: string;
  amount: Decimal;
  tenorMonths: number;
  annualRate: Decimal;
  fee: Decimal;
  disclosureVersion: string;
  acceptedAt: Date;
  generatedAt: Date;
  quote: Quote;
}

export interface RenderedDocument {
  kind: DocumentKind;
  name: string;
  templateVersion: string;
  content: string;
  providerMode: ProviderMode;
}

export function renderLoanDocuments(input: LoanDocumentInput): RenderedDocument[] {
  const { quote } = input;
  const fields: Record<string, string> = {
    borrowerName: input.borrowerName,
    customerRef: input.customerRef,
    applicationId: input.applicationId,
    productName: input.productName,
    amount: formatAmount(input.amount),
    tenor: `${input.tenorMonths} ${input.tenorMonths === 1 ? 'month' : 'months'}`,
    annualRate: formatPercent(input.annualRate),
    fee: formatAmount(input.fee),
    installment: formatAmount(quote.installment),
    totalInterest: formatAmount(quote.totalInterest),
    totalCostOfCredit: formatAmount(quote.totalInterest.plus(input.fee)),
    totalRepayable: formatAmount(quote.totalRepayable),
    eir: formatPercent(quote.eir),
    disclosureVersion: input.disclosureVersion,
    acceptedOn: isoDate(input.acceptedAt),
    generatedOn: isoDate(input.generatedAt),
    scheduleRows: quote.schedule
      .map((line) =>
        render(SCHEDULE_ROW, {
          period: String(line.period),
          installment: formatAmount(line.installment),
          principal: formatAmount(line.principal),
          interest: formatAmount(line.interest),
          balance: formatAmount(line.balance),
        }),
      )
      .join('\n'),
  };
  // A saved copy can never pass as real (LND-IH-008): the banner is the first text of the body.
  const banner =
    quote.providerMode === 'live' ? '' : `<p><strong>${SIMULATED_BANNER}</strong></p>\n`;
  return TEMPLATES.map((t) => ({
    kind: t.kind,
    name: t.name,
    templateVersion: t.version,
    providerMode: quote.providerMode,
    content: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"></head>
<body>
${banner}<h1>${t.title}</h1>
${render(t.body, fields)}
</body>
</html>
`,
  }));
}
