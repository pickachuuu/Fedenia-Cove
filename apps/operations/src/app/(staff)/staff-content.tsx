'use client';

import { Button } from '@heroui/react/button';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useReservationPreview } from '../../features/reservations/reservation-preview';
import StaffLoading from './loading';

export function StaffContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { pending, retryLoad } = useReservationPreview();
  if (!pending || pathname === '/team' || pathname === '/activity') return children;
  if (!retryLoad) return <StaffLoading />;

  return (
    <div className="p-6" role="alert">
      <p>Couldn’t load booking data.</p>
      <Button className="mt-3" variant="outline" onPress={retryLoad}>Retry</Button>
    </div>
  );
}
