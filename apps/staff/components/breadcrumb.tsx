'use client';

import { usePathname } from 'next/navigation';
import { findRoute } from '@/lib/nav';

export function Breadcrumb() {
  const item = findRoute(usePathname().slice(1));
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-2 text-sm whitespace-nowrap text-muted"
    >
      {item && (
        <>
          <span>{item.group}</span>
          <span className="text-slate-300">/</span>
          <b className="font-bold text-text-strong">{item.label}</b>
        </>
      )}
    </nav>
  );
}
