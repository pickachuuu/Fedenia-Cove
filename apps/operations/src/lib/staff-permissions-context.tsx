'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { StaffPermission } from './staff-permissions';

const AdminContext = createContext(false);
export const useIsResortAdmin = () => useContext(AdminContext);

const StaffPermissionsContext = createContext<readonly StaffPermission[]>([]);

export function StaffPermissionsProvider({ permissions, children, isAdmin }: {
  isAdmin: boolean;
  permissions: readonly StaffPermission[];
  children: ReactNode;
}) {
  return <AdminContext.Provider value={isAdmin}><StaffPermissionsContext.Provider value={permissions}>{children}</StaffPermissionsContext.Provider></AdminContext.Provider>;
}

export function useStaffPermissions() {
  return useContext(StaffPermissionsContext);
}
