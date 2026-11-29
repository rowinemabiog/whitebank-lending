'use client';

import { useActionState, useState } from 'react';
import { submitAssisted } from '@/app/(shell)/new-app/actions';
import type { components } from '@/lib/api-types';
import { peso } from '@/lib/format';
import { Card } from './card';

type Schemas = components['schemas'];
type Customer = Schemas['SyntheticCustomerDto'] & { prefill: Schemas['CustomerPrefillDto'] };
type Product = Schemas['ProductDto'];

const FIELD =
  'w-full rounded-[12px] border border-border-x bg-paper px-3 py-[9px] text-[13px] text-text-strong';
const LABEL = 'text-[10.5px] font-bold tracking-[.08em] text-muted uppercase';
const HINT = 'text-[11.5px] text-muted';

const MODES: Record<Schemas['CustomerPrefillDto']['providerMode'], string> = {
  simulated: 'Simulated',
  sandbox: 'Sandbox',
  live: 'Live',
};
const KYC: Record<Schemas['CustomerPrefillDto']['kycStatus'], string> = {
  verified: 'Verified',
  expired: 'Expired',
  none: 'None',
};
const CONSENTS: [name: Schemas['ConsentDto']['type'], label: string][] = [
  ['credit_check', 'Credit bureau check'],
  ['data_processing', 'Data processing (Data Privacy Act)'],
  ['terms', 'Terms and conditions'],
];

export function AssistedApplicationForm({
  customers,
  products,
}: {
  customers: Customer[];
  products: Product[];
}) {
  const [state, action, pending] = useActionState(submitAssisted, null);
  // React resets a form after its action, so a refusal remounts it with the submitted values.
  return (
    <Fields
      key={state ? JSON.stringify(state) : 'new'}
      customers={customers}
      products={products}
      values={state?.values ?? {}}
      error={state?.error}
      action={action}
      pending={pending}
    />
  );
}

function Fields({
  customers,
  products,
  values: v,
  error,
  action,
  pending,
}: {
  customers: Customer[];
  products: Product[];
  values: Record<string, string>;
  error?: string;
  action: (formData: FormData) => void;
  pending: boolean;
}) {
  const [cif, setCif] = useState(v.cif ?? customers[0].cif);
  const [code, setCode] = useState(v.productCode ?? products[0]?.code);
  const { prefill } = customers.find((c) => c.cif === cif) ?? customers[0];
  const product = products.find((p) => p.code === code);

  return (
    <form
      action={action}
      className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]"
    >
      <input type="hidden" name="fullName" value={prefill.fullName} />
      <input type="hidden" name="birthDate" value={prefill.birthDate} />
      <div className="grid min-w-0 gap-3.5">
        <Card title="1 · Customer">
          <div className="grid gap-3">
            <div className="grid gap-[5px]">
              <label htmlFor="na-cif" className={LABEL}>
                Existing customer (from core)
              </label>
              <select
                id="na-cif"
                name="cif"
                value={cif}
                onChange={(e) => setCif(e.target.value)}
                className={FIELD}
              >
                {customers.map((c) => (
                  <option key={c.cif} value={c.cif}>
                    {c.label} · {c.fullName} · {c.cif}
                  </option>
                ))}
              </select>
              <span className={HINT}>Selecting a customer pre-fills their details from core.</span>
            </div>
            <div className="flex items-center gap-2">
              <span className={LABEL}>From core banking</span>
              <span className="inline-flex rounded-full bg-gold-050 px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap text-gold-700 shadow-[inset_0_0_0_1px_var(--color-gold-200)]">
                {MODES[prefill.providerMode]}
              </span>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
              <dt className="text-muted">Full name</dt>
              <dd className="font-semibold text-text-strong">{prefill.fullName}</dd>
              <dt className="text-muted">Birth date</dt>
              <dd className="text-text-strong">{prefill.birthDate}</dd>
              <dt className="text-muted">KYC status</dt>
              <dd className="text-text-strong">{KYC[prefill.kycStatus]}</dd>
            </dl>
            <div className="grid gap-[5px]">
              <label htmlFor="na-account" className={LABEL}>
                Disbursement account
              </label>
              <select
                key={cif}
                id="na-account"
                name="disbursementAccountRef"
                defaultValue={v.cif === cif ? v.disbursementAccountRef : undefined}
                className={FIELD}
              >
                {prefill.depositAccounts.map((a) => (
                  <option key={a.accountRef} value={a.accountRef}>
                    {a.accountRef} · {a.type}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Card>
        <Card title="2 · Loan request">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-[5px]">
              <label htmlFor="na-product" className={LABEL}>
                Product
              </label>
              <select
                id="na-product"
                name="productCode"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={FIELD}
              >
                {products.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <Field label="Purpose" name="purpose" value={v.purpose ?? 'Personal'} maxLength={200} />
            <Field
              label="Amount (₱)"
              name="amount"
              step={0.01}
              value={v.amount}
              hint={product && `${peso(product.minAmount)} to ${peso(product.maxAmount)}`}
            />
            <Field
              label="Tenor (months)"
              name="tenorMonths"
              step={1}
              value={v.tenorMonths}
              hint={product && `${product.minTenorMonths} to ${product.maxTenorMonths} months`}
            />
            <Field
              label="Declared monthly income (₱)"
              name="declaredMonthlyIncome"
              step={0.01}
              value={v.declaredMonthlyIncome}
            />
          </div>
        </Card>
      </div>
      <div className="grid min-w-0 gap-3.5">
        <Card title="Consent">
          <p className="mb-1.5 text-[13px] text-muted">Captured on the customer’s behalf.</p>
          {CONSENTS.map(([name, label]) => (
            <div key={name} className="flex items-center gap-2 py-1 text-[13px]">
              <input
                type="checkbox"
                id={`na-${name}`}
                name={name}
                defaultChecked={name in v}
                className="size-4"
              />
              <label htmlFor={`na-${name}`}>{label}</label>
            </div>
          ))}
        </Card>
        <Card title="Submit">
          <p className="mb-2.5 text-[13px] text-muted">
            Submitting runs checks and the decision pipeline. Most cases decide in under a minute.
          </p>
          {error && (
            <p role="alert" className="mb-2.5 text-[12.5px] font-semibold text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className="cursor-pointer rounded-sm border border-ink-800 bg-ink-800 px-3 py-1.5 text-[13px] font-bold text-white hover:bg-ink-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Submit application
          </button>
        </Card>
      </div>
    </form>
  );
}

function Field({
  label,
  name,
  value,
  hint,
  step,
  maxLength,
}: {
  label: string;
  name: string;
  value?: string;
  hint?: string;
  step?: number;
  maxLength?: number;
}) {
  return (
    <div className="grid content-start gap-[5px]">
      <label htmlFor={`na-${name}`} className={LABEL}>
        {label}
      </label>
      <input
        id={`na-${name}`}
        name={name}
        type={step ? 'number' : 'text'}
        required
        min={step && 0}
        step={step}
        maxLength={maxLength}
        defaultValue={value}
        className={FIELD}
      />
      {hint && <span className={HINT}>{hint}</span>}
    </div>
  );
}
