'use client';

import { Confirmation } from '../../components/dialogs/dialog';
import { Button, buttonVariants } from '@heroui/react/button';
import { Description } from '@heroui/react/description';
import { Dropdown } from '@heroui/react/dropdown';
import { Label } from '@heroui/react/label';
import { Popover } from '@heroui/react/popover';
import { Tooltip } from '@heroui/react/tooltip';
import { Typography } from '@heroui/react/typography';
import { SearchField } from '@heroui/react/search-field';
import Image from 'next/image';
import { StaffLink as Link } from './staff-route';
import { useStore } from 'zustand';
import { assignedRoomNames, matchesBooking } from '../../features/reservations/register-data';
import { formatDate } from '../../features/reservations/preview-data';
import { useTransition, useState } from 'react';

import resortImage from '../../../../website/src/assets/hero-resort-render.webp';
import { NotificationInbox } from '../../features/notifications/notification-inbox';
import { NewReservationIcon, useReservationPreview } from '../../features/reservations/reservation-preview';
import { useIsResortAdmin, useStaffPermissions } from '../../lib/staff-permissions-context';
import { signOut } from '../auth-actions';
import wordmark from './fedenia-cove-wordmark.svg';
import styles from './staff-layout.module.css';

export function StaffHeader({ firstName }: { firstName: string | null }) {
  const { enabled, pending, canCreate, openCreation } = useReservationPreview();
  const permissions = useStaffPermissions();
  const canCreateStaff = permissions.includes('team.view') && permissions.includes('team.create_staff');

  return (
    <header className={styles.header}>
      <div className={styles.wordmark}>
        <Image src={wordmark} alt="Fedenia Cove" className={styles.wordmarkName} loading="eager" />
        <Typography type="body-xs" align="center" color="muted" weight="bold" className={styles.wordmarkSubtitle}>
          Booking system
        </Typography>
      </div>

      <div className={styles.headerArt}>
        <div className={styles.headerCrop}>
          <Image
            src={resortImage}
            alt=""
            fill
            sizes="(max-width: 36rem) 48vw, 14rem"
            className={styles.headerImage}
          />
        </div>
      </div>

      <div className={styles.headerActions}>
        {(enabled || pending) && permissions.includes('reservations.view') && <BookingSearch />}
        {canCreate || canCreateStaff ? (
          <Dropdown>
            <Tooltip delay={500}>
              <Button isIconOnly variant="ghost" className={`${styles.headerButton} ${styles.createButton}`} aria-label="Create">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M21.5 6.5 12 16l-4 1 1-4 9.5-9.5a2.12 2.12 0 0 1 3 3Z" />
                  <path d="m16.5 5.5 3 3" />
                </svg>
              </Button>
              <Tooltip.Content placement="bottom">Create</Tooltip.Content>
            </Tooltip>
            <Dropdown.Popover placement="bottom end" className={styles.createPopover}>
              <Dropdown.Menu aria-label="Create">
                {canCreate ? (
                  <Dropdown.Item id="new-reservation" textValue="New reservation" isDisabled={!enabled} onAction={openCreation}>
                    <NewReservationIcon />
                    <div className={styles.createItemText}>
                      <Label>New reservation</Label>
                      {!enabled && !pending ? <Description>Available in preview mode</Description> : null}
                    </div>
                  </Dropdown.Item>
                ) : null}
                {canCreateStaff ? (
                  <Dropdown.Item id="invite-staff" textValue="Invite staff member" isDisabled>
                    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="9" cy="8" r="3.25" />
                      <path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m4-13v6m-3-3h6" />
                    </svg>
                    <div className={styles.createItemText}>
                      <Label>Invite staff member</Label>
                      <Description>Invitation flow in development</Description>
                    </div>
                  </Dropdown.Item>
                ) : null}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        ) : null}

        {permissions.includes('reservations.view') ? <NotificationInbox triggerClassName={styles.headerButton} /> : null}

        <StaffProfile firstName={firstName} />
      </div>
    </header>
  );
}

function BookingSearch() {
  const { workspace, pending } = useReservationPreview();
  const reservations = useStore(workspace, (state) => state.reservations);
  const rooms = useStore(workspace, state => state.rooms);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const results = query ? reservations.flatMap(booking => {
    const roomNames = assignedRoomNames(booking, rooms);
    return matchesBooking(booking.guest.name, booking.reference, roomNames, query) ? [{ booking, roomNames }] : [];
  }) : [];

  return (
    <Popover isOpen={open} onOpenChange={(next) => { setOpen(next); setSearch(''); }}>
      <Button variant="outline" isDisabled={pending} className={styles.searchButton} aria-label="Find a reservation">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
        </svg>
        <span>Find reservation</span>
      </Button>
      <Popover.Content placement="bottom end">
        <Popover.Dialog aria-label="Find a reservation" className={styles.searchDialog}>
          <SearchField fullWidth value={search} onChange={setSearch} aria-label="Guest, room or reference">
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input autoFocus placeholder="Guest, room or reference" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <div role="status">{query && (results.length ? `${results.length} matching` : 'No bookings found.')}</div>
          <ul>
            {results.map(({ booking: { reference, guest, arrival, departure }, roomNames }) => (
              <li key={reference}>
                <Link href={`/reservations?reference=${encodeURIComponent(reference)}`} onClick={() => setOpen(false)}>
                  <strong>{guest.name} · {reference}</strong>
                  {roomNames.length > 0 && <strong className="text-accent">{roomNames.join(', ')}</strong>}
                  <span>{formatDate(arrival)} – {formatDate(departure)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

function StaffProfile({ firstName }: { firstName: string | null }) {
  const permissions = useStaffPermissions();
  const admin = useIsResortAdmin();
  const { syncStatus } = useReservationPreview();
  const profileAction = buttonVariants({ size: 'sm', variant: 'outline', fullWidth: true, className: 'mb-2' });
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);

  return (
    <>
      <Popover isOpen={profileOpen} onOpenChange={setProfileOpen}>
        <Button isIconOnly variant="ghost" className={styles.headerButton} aria-label="Profile">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="10" r="2.75" />
            <path d="M6.7 19a5.7 5.7 0 0 1 10.6 0" />
          </svg>
        </Button>
        <Popover.Content placement="bottom end">
          <Popover.Dialog aria-label="Profile" className={styles.headerPopover}>
            <p className={styles.profileName}>{firstName ?? 'Profile'}</p>
            {syncStatus && <p className="mb-3 text-xs text-muted">{syncStatus}</p>}
            {syncStatus && permissions.includes('reservations.view') && permissions.includes('guests.view') && (
              <a href="/daily-list" target="_blank" rel="noopener" className={profileAction}>Daily list</a>
            )}
            {syncStatus && admin && (
              <Link href="/continuity" prefetch={false} onClick={() => setProfileOpen(false)} className={profileAction}>System health</Link>
            )}
            {permissions.includes('activity.view_own') && (
              <Link href="/activity?scope=mine" onClick={() => setProfileOpen(false)}
                className={profileAction}>
                My activity
              </Link>
            )}
            <Button size="sm" variant="outline" fullWidth aria-haspopup="dialog" onPress={() => {
              setProfileOpen(false);
              setConfirmationOpen(true);
            }}>
              Sign out
            </Button>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
      {confirmationOpen ? (
        <SignOutDialog action={signOut} onClose={() => setConfirmationOpen(false)} />
      ) : null}
    </>
  );
}

export function SignOutDialog({ action, onClose }: { action(): void | Promise<void>; onClose(): void }) {
  const [busy, startTransition] = useTransition();
  return <Confirmation icon="security" title="Sign out of Operations?" action="Sign out" close={onClose}
    busy={busy} save={async () => { startTransition(action); return undefined; }}>
    <p>You’ll need to sign in again to access Operations.</p>
  </Confirmation>;
}
