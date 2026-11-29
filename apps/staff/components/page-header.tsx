import type { ReactNode } from 'react';
import { Icon } from './icon';

export function PageHeader({
  icon,
  group,
  title,
  description,
  action,
}: {
  icon: string;
  group?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-[22px] flex items-start gap-4">
      <span className="mt-1 grid size-[42px] flex-none place-items-center rounded-[12px] border border-border bg-slate-100 text-ink-700">
        <Icon name={icon} className="size-5" />
      </span>
      <div>
        {group && (
          <p className="mb-0.5 text-[11px] font-bold tracking-[.14em] text-gold-700 uppercase">
            {group}
          </p>
        )}
        <h1 className="text-[32px] leading-[1.15] font-extrabold tracking-[-.02em]">{title}</h1>
        {description && <p className="mt-1.5 text-[14.5px]">{description}</p>}
      </div>
      {action && <div className="ml-auto flex-none self-center">{action}</div>}
    </div>
  );
}
