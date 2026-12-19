import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { CloseButton } from '@heroui/react/close-button';
import { Link } from '@heroui/react/link';
import { StaffRecordLink } from '../staff-route';
import { Tabs } from '@heroui/react/tabs';
import { useState, type Ref } from 'react';
import { CommunicationHistory } from '../../../features/guests/communication-history';
import { GuestNotes } from '../../../features/guests/guest-notes';
import { accommodationSummary, formatDate, formatMoney, formatStayEvent, scheduleLabel, stayStatusLabel, type GuestProfile, type Reservation } from '../../../features/reservations/preview-data';
import { ReservationGuestFields } from '../../../features/reservations/reservation-guest-fields';
import { NewReservationIcon, useReservationPreview } from '../../../features/reservations/reservation-preview';
import { StaffDialog, useDraft } from '../../../components/dialogs/dialog';
import { useStaffPermissions } from '../../../lib/staff-permissions-context';
import { BookingStatusChip } from '../reservations/booking-status-chip';
import board from '../reservations/reservations-layout.module.css';
import { StaffIcon } from '../staff-icon';
import page from '../staff-page.module.css';
import type { GuestEntry } from './guest-directory';
import tabs from '../staff-view-tabs.module.css';
import styles from './guests.module.css';

export function EditGuest({ guest, close }: { guest: Pick<GuestProfile, 'id' | 'name' | 'email' | 'phone'>; close(): void }) {
  const { save, showSaveNotice } = useReservationPreview();
  const [commit] = useState(() => save);
  const { draft, update, form } = useDraft({ name: guest.name, email: guest.email, phone: guest.phone });
  async function submit() {
    const contact = { name: draft.name.trim(), email: draft.email.trim(), phone: draft.phone.trim() };
    if (!contact.name) return 'Enter a guest name.';
    const issue = await commit({ kind: 'guest-edit', id: guest.id, guest: contact });
    if (issue) return issue;
    close();
    showSaveNotice('Guest profile updated');
    return undefined;
  }
  return <StaffDialog icon="edit" title="Edit guest" action="Save changes" close={close} save={submit} form={form}
    subtitle="Existing reservations keep their original contact details.">
    <ReservationGuestFields guest={draft} onChange={update} />
  </StaffDialog>;
}

function History({ items }: { items: Reservation[] }) {
  return (
    <ul className={styles.history}>
      {items.map(item => (
        <li key={item.reference}>
          <div className={styles.bar}>
            <StaffRecordLink href={`/reservations?reference=${encodeURIComponent(item.reference)}`}>{item.reference}</StaffRecordLink>
            <BookingStatusChip status={item.status} />
          </div>
          <span>{accommodationSummary(item)} · {formatMoney(item.total)}</span>
          <p>{formatDate(item.arrival)}{item.departure !== item.arrival && ` – ${formatDate(item.departure)}`}</p>
          {item.schedule && item.schedule.kind !== 'overnight' && <p>{scheduleLabel(item)}</p>}
          {(item.checkedInAt || item.checkedOutAt) && <p>{stayStatusLabel(item)}</p>}
        </li>
      ))}
    </ul>
  );
}

export function GuestDetails({ entry, panel, onClose }: {
  entry: GuestEntry;
  panel: Ref<HTMLDivElement>;
  onClose(): void;
}) {
  const { guest, history, upcoming, completed } = entry;
  const { canCreate, enabled, openCreation, dismissSaveNotice } = useReservationPreview();
  const permissions = useStaffPermissions();
  const canViewHistory = permissions.includes('reservations.view');
  const notes = permissions.includes('guests.notes.view');
  const communication = canViewHistory && permissions.includes('communications.view');
  const [editing, setEditing] = useState(false);
  const sections = ['Overview', ...(canViewHistory ? ['Stays'] : []), ...(notes ? ['Notes'] : []),
    ...(communication ? ['Messages'] : [])];

  const overview = (
    <div className={styles.overview}>
      <p className="text-xs text-muted">Profile created {formatStayEvent(guest.createdAt)}</p>
      {canViewHistory && (
        <>
          <dl className={styles.summary}>
            <div><dt>Completed</dt><dd>{completed.length}</dd></div>
            <div><dt>Upcoming</dt><dd>{upcoming.length}</dd></div>
            <div><dt>Cancelled</dt><dd>{history.filter(item => item.status === 'cancelled').length}</dd></div>
          </dl>
          {upcoming.length > 0 && <div><h3>Next reservation</h3><History items={upcoming.slice(0, 1)} /></div>}
          {completed.length > 0 && <div><h3>Recent stays</h3><History items={completed.slice(0, 2)} /></div>}
        </>
      )}
      {notes && <GuestNotes guestId={guest.id} compact />}
    </div>
  );

  return (
    <div className={`${board.related} ${styles.profile}`} ref={panel} tabIndex={-1} role="region" aria-label="Guest profile">
      <Card className={`${page.tile} ${board.raisedCard} ${styles.card}`}>
        <span className={page.panelSurface} aria-hidden="true" />
        <Card.Header className={styles.bar}>
          <h2>{guest.name}</h2>
          <CloseButton className={board.detailsClose} aria-label="Close guest profile" onPress={onClose} />
        </Card.Header>
        <Card.Content className={styles.content}>
          <div>
            <p>{guest.email || 'No email'}</p>
            <p>{guest.phone || 'No contact number'}</p>
          </div>
          <div className={styles.actions}>
            {canCreate && <Button size="sm" isDisabled={!enabled} aria-haspopup="dialog" onPress={() => openCreation(guest.id)}>
              <NewReservationIcon /> New reservation
            </Button>}
            {permissions.includes('guests.edit') && <Button size="sm" variant="outline" aria-haspopup="dialog" onPress={() => {
              dismissSaveNotice();
              setEditing(true);
            }}><StaffIcon name="edit" /> Edit guest</Button>}
          </div>
          {sections.length === 1 ? overview : (
            <Tabs variant="secondary">
              <Tabs.ListContainer>
                <Tabs.List aria-label="Guest information" className={`${tabs.list} ${tabs.details}`}>
                  {sections.map(tab => <Tabs.Tab key={tab} id={tab} className={tabs.tab}>{tab}</Tabs.Tab>)}
                </Tabs.List>
              </Tabs.ListContainer>
              <Tabs.Panel id="Overview">{overview}</Tabs.Panel>
              {canViewHistory && <Tabs.Panel id="Stays">
                {history.length ? <History items={history} /> : <p>No reservations yet.</p>}
              </Tabs.Panel>}
              {notes && <Tabs.Panel id="Notes"><GuestNotes key={guest.id} guestId={guest.id} /></Tabs.Panel>}
              {communication && <Tabs.Panel id="Messages"><CommunicationHistory key={guest.id} guestId={guest.id} /></Tabs.Panel>}
            </Tabs>
          )}
        </Card.Content>
        <Card.Footer className={board.detailsBack}>
          <Link href="#guest-directory">Back to guest directory</Link>
        </Card.Footer>
      </Card>
      {editing && <EditGuest guest={guest} close={() => setEditing(false)} />}
    </div>
  );
}
