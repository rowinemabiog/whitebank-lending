import type { ReactNode } from 'react';

export function Card({
  title,
  tag,
  flush,
  children,
}: {
  title: string;
  tag?: string;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="min-w-0 rounded-md border border-border bg-card shadow-card"
    >
      <div className="flex items-center justify-between gap-2.5 border-b border-border-s px-[18px] py-3.5">
        <h2 className="text-[15px] font-bold">{title}</h2>
        {tag && <span className="text-[11.5px] text-muted">{tag}</span>}
      </div>
      <div className={flush ? undefined : 'px-[18px] py-4'}>{children}</div>
    </section>
  );
}
