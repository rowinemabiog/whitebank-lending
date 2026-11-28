'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { NavGroup } from '@/lib/nav';
import { Icon } from './icon';

export function NavLinks({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  return groups.map(({ group, items }) => (
    <div key={group} className="mt-4">
      <h2 className="mx-2 mb-1.5 text-[11px] font-bold tracking-[.1em] text-white/50 uppercase">
        {group}
      </h2>
      {items.map(([route, label]) => {
        const active = pathname === `/${route}`;
        return (
          <Link
            key={route}
            href={`/${route}`}
            aria-current={active ? 'page' : undefined}
            className={`flex items-center gap-[11px] rounded-[10px] px-2.5 py-2 text-[13.5px] ${
              active
                ? 'bg-white/12 font-semibold text-white'
                : 'font-medium text-white/88 hover:bg-white/6'
            }`}
          >
            <Icon
              name={route}
              className={`size-[17px] ${active ? 'text-white' : 'text-white/75'}`}
            />
            {label}
          </Link>
        );
      })}
    </div>
  ));
}
