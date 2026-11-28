import type { components } from './api-types';

export type Role = components['schemas']['StaffProfileDto']['roles'][number];
type NavItem = [route: string, label: string, roles: Role[]];
export type NavGroup = { group: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    group: 'My work',
    items: [
      ['queues', 'Work queues', ['branch', 'officer', 'approver', 'ops', 'compliance']],
      ['sla', 'SLA watch', ['branch', 'officer', 'approver', 'ops', 'compliance']],
      ['approvals', 'Approvals', ['approver', 'compliance']],
      ['committee', 'Credit committee', ['approver', 'officer', 'compliance']],
    ],
  },
  {
    group: 'Applications',
    items: [
      ['apps', 'All applications', ['branch', 'officer', 'approver', 'compliance']],
      ['new-app', 'New assisted application', ['branch', 'officer']],
      ['intake', 'Email and file intake', ['branch', 'officer', 'compliance']],
    ],
  },
  {
    group: 'Closing and booking',
    items: [
      ['signing', 'Documents and signing', ['ops', 'compliance']],
      ['booking', 'Booking', ['ops', 'compliance']],
      ['disbursements', 'Disbursements', ['ops', 'compliance']],
      ['exceptions', 'Booking exceptions', ['ops', 'compliance']],
    ],
  },
  {
    group: 'Collateral',
    items: [
      ['collateral', 'Collateral register', ['officer', 'ops', 'risk', 'compliance']],
      ['holds', 'Deposit holds', ['officer', 'ops', 'risk', 'compliance']],
    ],
  },
  {
    group: 'Collections',
    items: [
      ['delinquency', 'Delinquency overview', ['collections', 'compliance']],
      ['collector', 'Collector queue', ['collections', 'compliance']],
      ['restructuring', 'Restructuring', ['collections', 'approver', 'compliance']],
      ['writeoff', 'Write-off and recovery', ['collections', 'approver', 'compliance']],
    ],
  },
  {
    group: 'Reports',
    items: [
      [
        'dash-funnel',
        'Origination funnel',
        ['officer', 'approver', 'collections', 'risk', 'compliance', 'admin'],
      ],
      ['dash-sla', 'Turnaround and SLA', ['officer', 'approver', 'risk', 'compliance', 'admin']],
      [
        'dash-decision',
        'Decisioning dashboard',
        ['officer', 'approver', 'risk', 'compliance', 'admin'],
      ],
      [
        'dash-portfolio',
        'Portfolio quality',
        ['approver', 'collections', 'risk', 'compliance', 'admin'],
      ],
      [
        'dash-collections',
        'Collections performance',
        ['collections', 'risk', 'compliance', 'admin'],
      ],
      ['dash-scheduled', 'Scheduled reports and data feed', ['risk', 'compliance', 'admin']],
      ['dash-reg', 'Regulatory extracts', ['risk', 'compliance', 'admin']],
    ],
  },
  {
    group: 'Compliance',
    items: [
      ['audit', 'Audit log', ['compliance', 'admin']],
      ['consent', 'Consent records', ['compliance']],
      ['aml', 'AML escalations', ['compliance']],
      ['related', 'Related-party lending', ['compliance']],
      ['sod', 'Segregation of duties', ['compliance']],
      ['dsr', 'Data subject requests', ['compliance']],
      ['governance', 'Model governance', ['compliance']],
      ['faircoll', 'Fair collection oversight', ['compliance']],
    ],
  },
  {
    group: 'Configuration',
    items: [
      ['products', 'Products', ['risk', 'admin', 'compliance']],
      ['workflows', 'Workflows', ['admin', 'compliance']],
      ['matrix', 'Approval matrix', ['risk', 'admin', 'compliance']],
      ['templates', 'Documents and templates', ['admin', 'compliance']],
      ['notifications', 'Notifications', ['admin', 'compliance']],
      ['strategies', 'Collection strategies', ['admin', 'compliance']],
      ['decisioning', 'Decisioning', ['risk', 'admin', 'compliance']],
      ['models', 'AI models', ['risk', 'admin', 'compliance']],
      ['integrations', 'Integrations', ['admin', 'compliance']],
      ['api', 'API access', ['admin', 'compliance']],
      ['users', 'Users and roles', ['admin', 'compliance']],
      ['tenant', 'Tenant settings and modules', ['admin', 'compliance']],
    ],
  },
];

const LANDING: Record<Role, string> = {
  branch: 'queues',
  officer: 'queues',
  approver: 'approvals',
  ops: 'booking',
  opssup: 'booking',
  collections: 'collector',
  risk: 'dash-decision',
  compliance: 'audit',
  admin: 'products',
};

export const landingFor = (roles: Role[]) => LANDING[roles[0]];

export const navFor = (roles: Role[]) =>
  NAV.map(({ group, items }) => ({
    group,
    items: items.filter(([, , itemRoles]) => itemRoles.some((r) => roles.includes(r))),
  })).filter((g) => g.items.length > 0);

export function findRoute(route: string) {
  for (const { group, items } of NAV)
    for (const [r, label, roles] of items) if (r === route) return { group, label, roles };
}
