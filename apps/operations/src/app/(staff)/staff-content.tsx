'use client';

import type { ReactNode } from 'react';
import { useStore } from 'zustand';
import { LoadErrorState } from '../../components/load-error-state';
import { useReservationPreview } from '../../features/reservations/reservation-preview';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { ActivityScreen } from './activity/activity-log';
import { RoomsBoard } from './accommodations/rooms-board';
import HealthLoading from './continuity/loading';
import { DashboardLayout } from './dashboard-layout';
import { GuestDirectory } from './guests/guest-directory';
import { ReservationsBoard } from './reservations/reservations-board';
import { CatalogSettings } from './settings/catalog-settings';
import { Reports } from './reports/reports';
import { ResortSettings } from './settings/resort-settings';
import StaffLoading from './staff-loading';
import { useMobile } from './use-mobile';
import { useStaffRoute } from './staff-route';
import page from './staff-page.module.css';

// These screens read the same authorized snapshot. Keep them in the layout so a
// server navigation completing cannot remount the screen and wipe new input.
type ScreenProps = { isAdmin: boolean; previewEnabled: boolean };

function WorkspaceScreen({ isAdmin, previewEnabled }: ScreenProps) {
  const mobile = useMobile();
  const { path, params } = useStaffRoute();
  const { workspace, pending, retryLoad } = useReservationPreview();
  const propertyDate = useStore(workspace, state => state.startDate);
  const permissions = useStaffPermissions();

  if (path === '/activity') {
    return permissions.includes('activity.view_own') && <ActivityScreen previewEnabled={previewEnabled} />;
  }
  if (pending) return retryLoad
    ? <LoadErrorState title="Couldn’t load booking data" onRetry={retryLoad} />
    : <StaffLoading />;

  switch (path) {
    case '/':
      return permissions.includes('dashboard.view') && <DashboardLayout />;
    case '/guests':
      return permissions.includes('guests.view') && (
        <section className={page.page} aria-labelledby="guests-heading">
          <h1 id="guests-heading" className={page.title}>Guests</h1>
          <GuestDirectory propertyDate={propertyDate} />
        </section>
      );
    case '/reservations': {
      const register = permissions.includes('reservations.view');
      if (!register && !permissions.includes('calendar.view')) return null;
      return (
        <section className={page.page} aria-labelledby="reservations-heading">
          <h1 id="reservations-heading" className={page.title}>Reservations</h1>
          <ReservationsBoard key={JSON.stringify([params.get('filter'), mobile ? null : params.get('reference')])}
            propertyDate={propertyDate}
            initialReference={register ? params.get('reference') ?? undefined : undefined} />
        </section>
      );
    }
    case '/accommodations': {
      const available = params.get('available') === 'today';
      return permissions.includes('accommodations.view') && (
        <section className={page.page} aria-labelledby="rooms-heading">
          <RoomsBoard key={String(available)} availableToday={available} canManage={isAdmin} />
        </section>
      );
    }
    case '/activities':
      return isAdmin && permissions.includes('accommodations.view') && (
        <section className={page.page} aria-labelledby="activities-heading">
          <CatalogSettings activities />
        </section>
      );
    case '/reports':
      return isAdmin && permissions.includes('reservations.view') && <Reports/>;
    case '/settings':
      return isAdmin && permissions.includes('accommodations.view') && (
        <section className={page.page} aria-labelledby="settings-heading">
          <h1 className={page.title} id="settings-heading">Resort settings</h1>
          <ResortSettings />
        </section>
      );
    default:
      return null;
  }
}

export function StaffContent({ children, ...props }: ScreenProps & { children: ReactNode }) {
  const { path, changing } = useStaffRoute();
  if (path === '/continuity') return changing ? <HealthLoading /> : children;
  if (path === '/team') return changing ? <StaffLoading /> : children;
  return (
    <>
      <WorkspaceScreen {...props} />
      {!changing && children}
    </>
  );
}
