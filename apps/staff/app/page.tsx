import { Suspense } from 'react';
import type { components } from '@/lib/api-types';

type Health = components['schemas']['HealthDto'];

async function ApiStatus() {
  let status = 'unreachable';
  try {
    const res = await fetch(`${process.env.API_URL}/v1/health`, { cache: 'no-store' });
    if (res.ok) status = ((await res.json()) as Health).status;
  } catch {
    // unreachable is the answer
  }
  return <p>API: {status}</p>;
}

export default function Home() {
  return (
    <main className="p-8">
      <h1 className="text-2xl font-semibold">WhiteBank Lending</h1>
      <Suspense fallback={<p>API: checking…</p>}>
        <ApiStatus />
      </Suspense>
    </main>
  );
}
