import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/page-header';
import { findRoute, landingFor } from '@/lib/nav';
import { getMe } from '@/lib/session';

export default function NotFound() {
  return (
    <>
      <PageHeader icon="file" title="Not found" description="That page or record does not exist." />
      <Suspense fallback={null}>
        <LandingLink />
      </Suspense>
    </>
  );
}

async function LandingLink() {
  const landing = landingFor((await getMe()).roles);
  return (
    <Link
      href={`/${landing}`}
      className="inline-flex rounded-[12px] border border-border-x bg-paper px-[15px] py-2 text-[13px] font-semibold text-text-strong"
    >
      Go to {findRoute(landing)?.label}
    </Link>
  );
}
