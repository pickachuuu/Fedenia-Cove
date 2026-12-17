'use client';

import { EmptyState } from '../../components/empty-state';
import { Button } from '@heroui/react/button';
import { Popover } from '@heroui/react/popover';
import { toast } from '@heroui/react/toast';
import { Tabs } from '@heroui/react/tabs';
import { StaffLink as Link } from '../../app/(staff)/staff-route';
import { useState } from 'react';
import { useStore } from 'zustand';
import { formatStayEvent } from '../reservations/preview-data';
import { useReservationPreview } from '../reservations/reservation-preview';
import type { ReservationNotification } from './reservation-notifications';
import styles from './notification-inbox.module.css';

export function NotificationInbox({ triggerClassName }: { triggerClassName: string }) {
  const { enabled, workspace, save } = useReservationPreview();
  const notifications = useStore(workspace, (state) => state.notifications);
  async function markRead(id?: string) {
    const error = await save({ kind: 'read-notifications', id });
    if (error) toast.danger(error);
  }
  const [open, setOpen] = useState(false);
  const unread = notifications.filter(({ read }) => !read);

  return (
    <Popover isOpen={open} onOpenChange={setOpen}>
      <Button isIconOnly variant="ghost" className={`${triggerClassName} ${styles.trigger}`}
        aria-label={unread.length ? `Notifications, ${unread.length} unread` : 'Notifications'}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 12a2 2 0 0 0 4 0" />
        </svg>
        {unread.length ? <span aria-hidden="true" className={styles.count}>{unread.length > 99 ? '99+' : unread.length}</span> : null}
      </Button>
      <Popover.Content placement="bottom end" className={styles.popover}>
        <Popover.Dialog className={styles.dialog}>
          <div className={styles.heading}>
            <div>
              <Popover.Heading className={styles.title}>Notifications</Popover.Heading>
              {enabled ? <p className={styles.preview}>Reservation preview</p> : null}
            </div>
            <Button size="sm" variant="outline" isDisabled={!unread.length} onPress={() => markRead()}>Mark all as read</Button>
          </div>
          <Tabs defaultSelectedKey="all" variant="secondary" className={styles.tabs}>
            <Tabs.ListContainer className={styles.navigation}>
              <Tabs.List aria-label="Notification filters" className={styles.tabList}>
                <Tabs.Tab id="all">All<Tabs.Indicator /></Tabs.Tab>
                <Tabs.Tab id="unread">Unread<Tabs.Indicator /></Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>
            <Tabs.Panel id="all" className={styles.panel}>
              {enabled && !notifications.length ? (
                <EmptyState scene="bell" title="No notifications yet" description="Reservation updates will appear here." />
              ) : (
                <NotificationsList notifications={notifications} empty="No notifications yet." onMarkRead={markRead} onOpen={() => setOpen(false)} />
              )}
            </Tabs.Panel>
            <Tabs.Panel id="unread" className={styles.panel}>
              <NotificationsList notifications={unread} empty="No unread notifications." onMarkRead={markRead} onOpen={() => setOpen(false)} />
            </Tabs.Panel>
          </Tabs>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

function NotificationsList({ notifications, empty, onMarkRead, onOpen }: {
  notifications: ReservationNotification[];
  empty: string;
  onMarkRead(id: string): void;
  onOpen(): void;
}) {
  if (!notifications.length) return <p role="status" className={styles.empty}>{empty}</p>;

  return (
    <ul className={styles.list}>
      {notifications.map(({ id, reference, title, guestName, at, read }) => (
        <li key={id} className={styles.row} data-unread={!read || undefined}>
          <Link href={'/reservations?reference=' + encodeURIComponent(reference)} className={styles.link}
            onClick={() => { onMarkRead(id); onOpen(); }}>
            <span className={styles.dot} aria-hidden="true" />
            <span className={styles.details}>
              <span className={styles.eventTitle}>{title}</span>
              <span className={styles.reference}>{guestName} · {reference}</span>
              <time dateTime={at} className={styles.time}>{formatStayEvent(at)}</time>
              {!read ? <span className="sr-only">Unread</span> : null}
            </span>
          </Link>
          {!read ? (
            <Button isIconOnly size="sm" variant="outline" className={styles.markRead}
              aria-label={`Mark ${title.toLowerCase()} for ${guestName} as read`} onPress={() => onMarkRead(id)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m5 12 4 4L19 6" />
              </svg>
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
