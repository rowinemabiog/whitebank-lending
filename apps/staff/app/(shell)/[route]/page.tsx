import { notFound, redirect } from 'next/navigation';
import { PageHeader } from '@/components/page-header';
import { findRoute, landingFor } from '@/lib/nav';
import { getMe } from '@/lib/session';

// Every NAV route without its own screen yet; a static app/(shell)/<route>/page.tsx wins over this.
export default async function UnbuiltScreen({ params }: PageProps<'/[route]'>) {
  const { route } = await params;
  const item = findRoute(route);
  if (!item) notFound();
  const { roles } = await getMe();
  if (!item.roles.some((r) => roles.includes(r))) redirect(`/${landingFor(roles)}`);
  return (
    <>
      <PageHeader icon={route} group={item.group} title={item.label} />
      <div className="rounded-md border border-border bg-card p-6 shadow-card">
        <b className="block text-text-strong">Not in this release</b>
        <p className="mt-1">This screen arrives in a later release.</p>
      </div>
    </>
  );
}
