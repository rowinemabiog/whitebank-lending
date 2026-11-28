import { PageHeader } from '@/components/page-header';
import { requireRoute } from '@/lib/session';

// Every NAV route without its own screen yet; a static app/(shell)/<route>/page.tsx wins over this.
export default async function UnbuiltScreen({ params }: PageProps<'/[route]'>) {
  const { route } = await params;
  const item = await requireRoute(route);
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
