import type { StaffPermission } from './staff-permissions.ts';

export const activityModules = {
  reservations: 'Reservations', payments: 'Payments', spaces: 'Spaces', settings: 'Resort settings',
  team: 'Team', security: 'Sign-ins',
};

export type ActivityModule = keyof typeof activityModules;
export type ActivityEvent = { module: ActivityModule; action: string; target: string; details: string[] };
export type ActivityRow = ActivityEvent & { id: string; actor: string; at: string };
export type ActivityPage = { rows: ActivityRow[]; total: number };
export const activityPageSize = 10;

export function activityAccess(permissions: readonly StaffPermission[]) {
  const modules: ActivityModule[] = [];
  if (permissions.includes('activity.view_operations')) modules.push('reservations', 'spaces', 'settings');
  if (permissions.includes('activity.view_financial')) modules.push('payments');
  if (permissions.includes('activity.view_security')) modules.push('team', 'security');
  return modules;
}

export function activityQuery(input: unknown) {
  const { mine, page, search, module, days } = (input ?? {}) as Record<string, unknown>;
  return {
    mine: mine === true,
    page: typeof page === 'number' && Number.isSafeInteger(page) && page > 0 && page <= 1000000 ? page : 1,
    search: typeof search === 'string' ? search.trim().slice(0, 128) : '',
    module: typeof module === 'string' && Object.hasOwn(activityModules, module) ? module as ActivityModule : null,
    days: days === 1 || days === 7 || days === 30 ? days : null,
  };
}
