'use client';

import { AlertDialog } from '@heroui/react/alert-dialog';
import { Button, buttonVariants } from '@heroui/react/button';
import { Description } from '@heroui/react/description';
import { Dropdown } from '@heroui/react/dropdown';
import { Label } from '@heroui/react/label';
import { Popover } from '@heroui/react/popover';
import { Tooltip } from '@heroui/react/tooltip';
import { Typography } from '@heroui/react/typography';
import { SearchField } from '@heroui/react/search-field';
import Image from 'next/image';
import Link from 'next/link';
import { useStore } from 'zustand';
import { formatDate } from '../../features/reservations/preview-data';
import { useId, useState } from 'react';
import { useFormStatus } from 'react-dom';
import resortImage from '../../../../website/src/assets/hero-resort-render.webp';
import { NotificationInbox } from '../../features/notifications/notification-inbox';
import { NewReservationIcon, useReservationPreview } from '../../features/reservations/reservation-preview';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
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
              <Button isIconOnly variant="ghost" className={styles.headerButton} aria-label="Create">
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
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const results = query ? reservations.filter(({ guest, reference }) =>
    guest.name.toLowerCase().includes(query) || reference.toLowerCase().includes(query)) : [];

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
          <SearchField fullWidth value={search} onChange={setSearch} aria-label="Guest name or reference">
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input autoFocus placeholder="Guest name or reference" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <div role="status">{query && (results.length ? `${results.length} matching` : 'No bookings found.')}</div>
          <ul>
            {results.map(({ reference, guest, arrival, departure }) => (
              <li key={reference}>
                <Link href={`/reservations?reference=${encodeURIComponent(reference)}`} onClick={() => setOpen(false)}>
                  <strong>{guest.name} · {reference}</strong>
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
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const descriptionId = useId();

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
            {permissions.includes('activity.view_own') && (
              <Link href="/activity?scope=mine" onClick={() => setProfileOpen(false)}
                className={buttonVariants({ size: 'sm', variant: 'outline', fullWidth: true, className: 'mb-2' })}>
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
        <AlertDialog.Backdrop isOpen onOpenChange={setConfirmationOpen}>
          <AlertDialog.Container size="sm" placement="center">
            <AlertDialog.Dialog aria-describedby={descriptionId}>
              <AlertDialog.Header><AlertDialog.Heading>Sign out of Operations?</AlertDialog.Heading></AlertDialog.Header>
              <AlertDialog.Body className="mt-1">
                <p id={descriptionId}>You’ll need to sign in again to access Operations.</p>
              </AlertDialog.Body>
              <form action={signOut} className="mt-5">
                <SignOutActions onCancel={() => setConfirmationOpen(false)} />
              </form>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      ) : null}
    </>
  );
}

function SignOutActions({ onCancel }: { onCancel: () => void }) {
  const { pending } = useFormStatus();

  return (
    <AlertDialog.Footer>
      <Button type="button" variant="outline" onPress={onCancel} isDisabled={pending} autoFocus>Cancel</Button>
      <Button type="submit" variant="primary" isPending={pending}>Sign out</Button>
    </AlertDialog.Footer>
  );
}
