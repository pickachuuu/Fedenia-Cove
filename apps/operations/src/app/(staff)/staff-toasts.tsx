'use client';

import { useMobile } from './use-mobile';
import { Toast } from '@heroui/react/toast';

export function StaffToasts() {
  const mobile = useMobile();
  return <Toast.Provider style={mobile ? { bottom: 'calc(5rem + env(safe-area-inset-bottom))' } : undefined} />;
}
