'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { StaffPermission } from './staff-permissions';

const StaffPermissionsContext = createContext<readonly StaffPermission[]>([]);

export function StaffPermissionsProvider({ permissions, children }: {
  permissions: readonly StaffPermission[];
  children: ReactNode;
}) {
  return <StaffPermissionsContext.Provider value={permissions}>{children}</StaffPermissionsContext.Provider>;
}

export function useStaffPermissions() {
  return useContext(StaffPermissionsContext);
}
