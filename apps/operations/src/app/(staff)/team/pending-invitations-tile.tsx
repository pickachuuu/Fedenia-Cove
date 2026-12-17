'use client';

import { LoadErrorState } from '../../../components/load-error-state';
import { AlertDialog } from '@heroui/react/alert-dialog';
import { Button } from '@heroui/react/button';
import { Dropdown } from '@heroui/react/dropdown';
import { toast } from '@heroui/react/toast';
import { Card } from '@heroui/react/card';
import { Chip } from '@heroui/react/chip';
import { useRouter } from 'next/navigation';
import { updateTeam } from '../../../features/team/team-actions';
import { useEffect, useState, useTransition } from 'react';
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

export function PendingInvitationsTile({ preview, invitations, roles, unavailable, canRevoke, canResend }: {
  preview: string | null;
  canRevoke: boolean;
  canResend: boolean;
  invitations: TeamInvitation[];
  roles: TeamRoleOption[];
  unavailable: boolean;
}) {
  const router = useRouter();
  const roleLabels = new Map(roles.map(({ role, label }) => [role, label]));
  const hasInvitations = invitations.length > 0;

  const [selection, setSelection] = useState<{ id: string; action: 'cancel_invitation' | 'resend_invitation' } | null>(null);
  const [busy, startTransition] = useTransition();
  const selected = invitations.find((invite) => invite.id === selection?.id);
  const revoking = selection?.action === 'cancel_invitation';

  function confirm() {
    if (!selection || !selected || busy) return;
    startTransition(async () => {
      try {
        const error = await updateTeam(selection, preview);
        if (error) toast.danger(error);
        else toast.success(`Invitation ${revoking ? 'revoked for' : 'sent to'} ${selected.email}.`);
      } catch {
        toast.danger('Couldn’t confirm the result. Refresh Team before trying again.');
      }
      setSelection(null);
    });
  }

  useEffect(() => {
    if (preview) return;
    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') router.refresh();
    }

    document.addEventListener('visibilitychange', refreshWhenVisible);
    const timer = hasInvitations ? window.setInterval(refreshWhenVisible, 30_000) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.clearInterval(timer);
    };
  }, [hasInvitations, preview, router]);

  return (
    <Card className={`${page.tile} ${styles.invitations}`}>
      <h2 id="pending-invitations-heading">Pending invitations</h2>
      {unavailable ? <LoadErrorState title="Couldn’t load invitations" /> : hasInvitations ? (
        <ul aria-labelledby="pending-invitations-heading" className={styles.invitationList}>
          {invitations.map(({ id, email, role, status, createdAt, sentAt }) => {
            const { label, color } = statusLabels[status] ?? { label: 'Status unavailable', color: 'default' };
            const allowSend = canResend && status !== 'setup_started';
            const date = sentAt ?? createdAt;

            return (
              <li key={id} className={styles.invitationRow}>
                <div className={styles.invitationDetails}>
                  <span className={table.primary}>{email}</span>
                  <div className={styles.invitationMeta}>
                    <span className={table.secondary}>{roleLabels.get(role) ?? role}</span>
                    <Chip size="sm" variant="soft" color={color}><Chip.Label>{preview ? 'Temporary' : label}</Chip.Label></Chip>
                  </div>
                  <span className={table.secondary}>
                    {sentAt ? 'Sent ' : 'Added '}<time dateTime={date}>{invitationDate.format(new Date(date))}</time>
                  </span>
                </div>
                {canRevoke || allowSend ? (
                  <Dropdown>
                    <Button isIconOnly size="sm" variant="outline" aria-label={`Invitation actions for ${email}`} isDisabled={busy}>
                      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
                        <circle cx="3" cy="9" r="1.5" /><circle cx="9" cy="9" r="1.5" /><circle cx="15" cy="9" r="1.5" />
                      </svg>
                    </Button>
                    <Dropdown.Popover placement="bottom end">
                      <Dropdown.Menu aria-label="Invitation actions">
                        {allowSend ? (
                          <Dropdown.Item id="send" onAction={() => setSelection({ id, action: 'resend_invitation' })}>
                            {status === 'not_sent' ? 'Send invitation' : 'Resend invitation'}
                          </Dropdown.Item>
                        ) : null}
                        {canRevoke ? (
                          <Dropdown.Item id="revoke" variant="danger" onAction={() => setSelection({ id, action: 'cancel_invitation' })}>
                            Revoke invitation
                          </Dropdown.Item>
                        ) : null}
                      </Dropdown.Menu>
                    </Dropdown.Popover>
                  </Dropdown>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : <p className={table.empty}>No pending invitations.</p>}
      {selected && (revoking || selected.status !== 'setup_started') ? (
        <AlertDialog.Backdrop isOpen onOpenChange={(open) => { if (!open && !busy) setSelection(null); }}>
          <AlertDialog.Container placement="center" size="sm">
            <AlertDialog.Dialog>
              <AlertDialog.Header>
                <AlertDialog.Heading>
                  {revoking ? 'Revoke invitation?' : selected.status === 'not_sent' ? 'Send invitation?' : 'Resend invitation?'}
                </AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <p className={styles.invitationMessage}>
                  {revoking ? (
                    <>This invitation will no longer give <strong>{selected.email}</strong> access to the resort.</>
                  ) : (
                    <>Send a new setup link to <strong>{selected.email}</strong> for the {roleLabels.get(selected.role) ?? selected.role} role?</>
                  )}
                </p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button autoFocus variant="outline" isDisabled={busy} onPress={() => setSelection(null)}>Cancel</Button>
                <Button variant={revoking ? 'danger' : 'primary'} isPending={busy} onPress={confirm}>
                  {revoking ? 'Revoke invitation' : 'Send invitation'}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      ) : null}
    </Card>
  );
}
