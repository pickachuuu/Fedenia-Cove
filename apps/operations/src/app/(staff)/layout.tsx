import { today } from '@internationalized/date';
import Image from 'next/image';
import type { ReactNode } from 'react';
import emblem from '../../../../website/public/brand/working-logo/emblem.svg';
import { ReservationPreview } from '../../features/reservations/reservation-preview';
import { requireStaffSession } from '../../lib/require-staff-session';
import { StaffPermissionsProvider } from '../../lib/staff-permissions-context';
import { previewId } from '../../lib/temporary-workspace';
import { DevTools } from './dev-tools';
import { StaffRouteProvider } from './staff-route';
import { StaffContent } from './staff-content';
import { StaffHeader } from './staff-header';
import { StaffNavigation } from './staff-navigation';
import { StaffToasts } from './staff-toasts';
import styles from './staff-layout.module.css';

export const viewport = { viewportFit: 'cover' };

// Runtime-only Supabase settings must never leave a prerendered sign-in redirect.
export const dynamic = 'force-dynamic';

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const session = await requireStaffSession();
  const previewEnabled = process.env.NODE_ENV === 'development' || process.env.OPERATIONS_PREVIEW_RESERVATIONS === 'true';
  const preview = await previewId();
  const propertyDate = today('Asia/Manila').toString();

  return (
    <StaffPermissionsProvider isAdmin={session.role === 'resort_admin'} permissions={session.permissions}>
      <StaffToasts />
      <StaffRouteProvider>
        <div className={styles.layout}>
          <aside className={styles.sidebar}>
            <div className={styles.brand}>
              <Image src={emblem} alt="Fedenia Cove" width={36} height={36} className={styles.emblem} loading="eager" />
            </div>
            <StaffNavigation empty={!!preview} isAdmin={session.role === 'resort_admin'} />
          </aside>
          <div className={styles.workspace}>
            <ReservationPreview key={JSON.stringify([session.actor, session.role, session.permissions, preview])} previewId={preview} enabled={previewEnabled} propertyDate={propertyDate}>
              <StaffHeader firstName={session.firstName} />
              <main className={styles.content}><StaffContent previewEnabled={previewEnabled} isAdmin={session.role === 'resort_admin'}>{children}</StaffContent></main>
            </ReservationPreview>
          </div>
          {process.env.NODE_ENV === 'development' && <DevTools empty={!!preview} />}
        </div>
      </StaffRouteProvider>
    </StaffPermissionsProvider>
  );
}
