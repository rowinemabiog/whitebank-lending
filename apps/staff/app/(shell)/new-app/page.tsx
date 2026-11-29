import Link from 'next/link';
import { AssistedApplicationForm } from '@/components/assisted-application-form';
import { Card } from '@/components/card';
import { PageHeader } from '@/components/page-header';
import { authed } from '@/lib/api';
import { requireRoute } from '@/lib/session';

export default async function NewAssistedApplication() {
  const item = await requireRoute('new-app');
  const api = await authed();
  const [customers, products] = await Promise.all([
    api.GET('/v1/synthetic-customers'),
    api.GET('/v1/products'),
  ]);
  if (!customers.data && customers.response.status !== 404)
    throw new Error(`GET /v1/synthetic-customers failed with ${customers.response.status}`);
  if (!products.data) throw new Error(`GET /v1/products failed with ${products.response.status}`);
  const prefills = await Promise.all(
    (customers.data ?? []).map(async (c) => {
      const { data, response } = await api.GET('/v1/customers/{cif}/prefill', {
        params: { path: { cif: c.cif } },
      });
      if (!data) throw new Error(`GET /v1/customers/{cif}/prefill failed with ${response.status}`);
      return { ...c, prefill: data };
    }),
  );

  return (
    <>
      <PageHeader
        icon="new-app"
        group={
          <span className="font-semibold tracking-normal text-muted normal-case">
            <Link href="/apps" className="hover:text-gold-700">
              Applications
            </Link>{' '}
            / {item.label}
          </span>
        }
        title={item.label}
        description="For existing customers served at a branch. Uses the same configured form, rules and decision pipeline as the WhiteBank apps."
      />
      {prefills.length ? (
        <AssistedApplicationForm customers={prefills} products={products.data} />
      ) : (
        <Card title="1 · Customer">
          <p className="text-muted">No synthetic customers in this environment.</p>
        </Card>
      )}
    </>
  );
}
