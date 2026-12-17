'use client';

import { LoadErrorState } from '../../components/load-error-state';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useReservationPreview } from '../../features/reservations/reservation-preview';
import StaffLoading from './staff-loading';

export function StaffContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { pending, retryLoad } = useReservationPreview();
  if (!pending || pathname === '/team' || pathname === '/activity') return children;
  if (!retryLoad) return <StaffLoading />;

  return <LoadErrorState title="Couldn’t load booking data" onRetry={retryLoad} />;
}
