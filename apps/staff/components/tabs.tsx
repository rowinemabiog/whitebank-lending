import Link from 'next/link';

export function Tabs({
  tabs,
  current,
}: {
  tabs: [href: string, label: string][];
  current: string;
}) {
  return (
    <nav className="mb-4 inline-flex max-w-full gap-0.5 overflow-x-auto rounded-[12px] border border-border bg-slate-100 p-1">
      {tabs.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? 'page' : undefined}
          className={`rounded-[9px] px-3 py-1.5 text-[13.5px] font-bold whitespace-nowrap ${
            href === current
              ? 'bg-card text-text-strong shadow-card'
              : 'text-muted hover:text-text-strong'
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
