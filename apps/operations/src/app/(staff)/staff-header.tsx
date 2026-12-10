'use client';

import { Button } from '@heroui/react/button';
import { Description } from '@heroui/react/description';
import { Dropdown } from '@heroui/react/dropdown';
import { Label } from '@heroui/react/label';
import { Popover } from '@heroui/react/popover';
import { Tooltip } from '@heroui/react/tooltip';
import { Typography } from '@heroui/react/typography';
import Image from 'next/image';
import resortImage from '../../../../website/src/assets/hero-resort-render.webp';
import { NewReservationIcon, useReservationPreview } from '../../features/reservations/reservation-preview';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { signOut } from '../auth-actions';
import wordmark from './fedenia-cove-wordmark.svg';
import styles from './staff-layout.module.css';

export function StaffHeader({ roleLabel }: { roleLabel: string }) {
  const { enabled, canCreate, openCreation } = useReservationPreview();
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
                      {!enabled ? <Description>Available in preview mode</Description> : null}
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

        <Popover>
          <Button isIconOnly variant="ghost" className={styles.headerButton} aria-label="Notifications">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 12a2 2 0 0 0 4 0" />
            </svg>
          </Button>
          <Popover.Content placement="bottom end">
            <Popover.Dialog aria-label="Notifications" className={styles.headerPopover}>
              <p className={styles.notificationEmpty}>No notifications</p>
            </Popover.Dialog>
          </Popover.Content>
        </Popover>

        <Popover>
          <Button isIconOnly variant="ghost" className={styles.headerButton} aria-label="Profile">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="10" r="2.75" />
              <path d="M6.7 19a5.7 5.7 0 0 1 10.6 0" />
            </svg>
          </Button>
          <Popover.Content placement="bottom end">
            <Popover.Dialog aria-label="Profile" className={styles.headerPopover}>
              <p className={styles.profileRole}>{roleLabel}</p>
              <form action={signOut}>
                <Button type="submit" size="sm" variant="outline" fullWidth>Sign out</Button>
              </form>
            </Popover.Dialog>
          </Popover.Content>
        </Popover>
      </div>
    </header>
  );
}
