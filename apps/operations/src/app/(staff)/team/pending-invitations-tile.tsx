'use client';

import { Card } from '@heroui/react/card';
import { Chip } from '@heroui/react/chip';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { TeamRoleOption } from '../../../features/team/team-role-select';
import type { TeamInvitation } from '../../../features/team/types';
import page from '../staff-page.module.css';
import table from '../staff-table.module.css';
import styles from './team-layout.module.css';

const statusLabels = {
  not_sent: { label: 'Not sent', color: 'warning' },
  email_sent: { label: 'Email sent', color: 'accent' },
  setup_started: { label: 'Setup started', color: 'default' },
} as const satisfies Record<TeamInvitation['status'], { label: string; color: string }>;

const invitationDate = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'Asia/Manila',
});

export function PendingInvitationsTile({ invitations, roles, unavailable }: {
  invitations: TeamInvitation[];
  roles: TeamRoleOption[];
  unavailable: boolean;
}) {
  const router = useRouter();
  const roleLabels = new Map(roles.map(({ role, label }) => [role, label]));
  const hasInvitations = invitations.length > 0;

  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') router.refresh();
    }

    document.addEventListener('visibilitychange', refreshWhenVisible);
    const timer = hasInvitations ? window.setInterval(refreshWhenVisible, 30_000) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.clearInterval(timer);
    };
  }, [hasInvitations, router]);

  return (
    <Card className={`${page.tile} ${styles.invitations}`}>
      <h2 id="pending-invitations-heading">Pending invitations</h2>
      {unavailable ? <p className={table.empty}>Couldn’t load invitations.</p> : hasInvitations ? (
        <ul aria-labelledby="pending-invitations-heading" className={styles.invitationList}>
          {invitations.map(({ id, email, role, status, createdAt, sentAt }) => {
            const { label, color } = statusLabels[status] ?? { label: 'Status unavailable', color: 'default' };
            const date = sentAt ?? createdAt;

            return (
              <li key={id} className={styles.invitationRow}>
                <div className={styles.invitationDetails}>
                  <span className={table.primary}>{email}</span>
                  <span className={table.secondary}>{roleLabels.get(role) ?? role}</span>
                  <span className={table.secondary}>
                    {sentAt ? 'Sent ' : 'Added '}<time dateTime={date}>{invitationDate.format(new Date(date))}</time>
                  </span>
                </div>
                <Chip size="sm" variant="soft" color={color}><Chip.Label>{label}</Chip.Label></Chip>
              </li>
            );
          })}
        </ul>
      ) : <p className={table.empty}>No pending invitations.</p>}
    </Card>
  );
}
