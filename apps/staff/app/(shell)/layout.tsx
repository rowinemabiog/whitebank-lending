import { Suspense } from 'react';
import { Breadcrumb } from '@/components/breadcrumb';
import { Icon, Mark } from '@/components/icon';
import { NavLinks } from '@/components/nav-links';
import { navFor } from '@/lib/nav';
import { getMe, signOut } from '@/lib/session';

const initials = (name: string) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('');

export default function ShellLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="grid min-h-screen grid-cols-[252px_minmax(0,1fr)]">
      <aside className="sticky top-0 flex h-screen flex-col overflow-hidden bg-ink-800 text-white">
        <div className="flex items-center gap-[11px] px-[18px] pt-5 pb-3">
          <Mark className="h-4 w-7 flex-none fill-white" />
          <div>
            <b className="block text-base font-extrabold tracking-[-.01em]">Lending Ops</b>
            <small className="block text-xs font-medium text-white/60">Whitebank Lending</small>
          </div>
        </div>
        <Suspense fallback={null}>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-50 flex items-center gap-3 border-b border-border bg-paper px-6 py-3">
          <Suspense fallback={null}>
            <Breadcrumb />
          </Suspense>
          <Suspense fallback={null}>
            <TopBarUser />
          </Suspense>
        </header>
        <main className="px-8 pt-7 pb-16">
          <Suspense fallback={null}>
            <ReadOnlyNotice />
          </Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}

async function Sidebar() {
  const me = await getMe();
  return (
    <>
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 pb-3">
        <NavLinks groups={navFor(me.roles)} />
      </nav>
      <div className="mx-3 flex items-center gap-2.5 border-t border-white/10 px-1.5 py-3">
        <span
          aria-hidden="true"
          className="grid size-[30px] flex-none place-items-center rounded-full border border-white/15 bg-ink-700 text-[11px] font-bold"
        >
          {initials(me.displayName)}
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-[13px]">{me.displayName}</b>
          <small className="block text-[11.5px] text-white/55">{me.title}</small>
        </div>
        <form action={signOut}>
          <button
            type="submit"
            aria-label="Sign out"
            title="Sign out"
            className="cursor-pointer rounded-lg p-1.5 text-white/60 hover:bg-white/8 hover:text-white"
          >
            <Icon name="out" />
          </button>
        </form>
      </div>
    </>
  );
}

async function TopBarUser() {
  const me = await getMe();
  return (
    <div className="ml-auto flex items-center gap-2.5">
      <span className="flex items-center gap-2 text-[13px] font-bold whitespace-nowrap text-text-strong">
        <span
          aria-hidden="true"
          className="grid size-[26px] place-items-center rounded-lg bg-gold-500 text-[11px] font-extrabold text-ink-900"
        >
          {initials(me.tenantName)}
        </span>
        <span>{me.tenantName}</span>
      </span>
      <span className="flex items-center gap-2 rounded-full border border-border bg-paper py-1 pr-2.5 pl-1">
        <span
          aria-hidden="true"
          className="grid size-7 place-items-center rounded-full bg-ink-800 text-[10.5px] font-bold text-white"
        >
          {initials(me.displayName)}
        </span>
        <span className="text-[13.5px] font-semibold text-text-strong">{me.title}</span>
      </span>
    </div>
  );
}

async function ReadOnlyNotice() {
  const me = await getMe();
  if (!me.roles.includes('compliance')) return null;
  return (
    <div
      role="note"
      className="mb-[18px] flex items-start gap-3 rounded-md border border-border bg-paper px-4 py-3.5 text-[13.5px]"
    >
      <Icon name="info" className="mt-px size-[18px] text-ink-700" />
      <div>
        <b className="block text-text-strong">Read-only access</b>
        <span>Compliance can open every screen but cannot change anything.</span>
      </div>
    </div>
  );
}
