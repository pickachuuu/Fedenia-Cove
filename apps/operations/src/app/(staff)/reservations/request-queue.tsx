import { Button } from '@heroui/react/button';
import { TextArea } from '@heroui/react/textarea';
import { TextField } from '@heroui/react/textfield';
import { Label } from '@heroui/react/label';
import { useState } from 'react';
import { useStore } from 'zustand';
import { Card } from '@heroui/react/card';
import { Tabs } from '@heroui/react/tabs';
import tabs from '../staff-view-tabs.module.css';
import register from './booking-register.module.css';
import board from './reservations-layout.module.css';
import { useRegisterHeight } from './use-register-height';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import {
  formatMoney,
  formatStayEvent,
  lateCancellation,
  amountReceived,
  refundableAmount,
  type Reservation,
} from '../../../features/reservations/preview-data';
import { useStaffPermissions, useIsResortAdmin } from '../../../lib/staff-permissions-context';
import { EmptyState } from '../../../components/empty-state';
import queue from './request-queue.module.css';
import { Choice } from '../../../features/reservations/choice';
import { BookingDatePicker } from '../../../features/reservations/booking-date-picker';
import {
  activeRequest,
  eligible,
  type Summary,
  type GuestRequest,
} from '../../../../../../supabase/functions/_shared/demo/requests';
import page from '../staff-page.module.css';
import styles from '../settings/settings.module.css';

const states = {
  pending: 'Pending',
  reconfirm: 'Awaiting guest confirmation',
  approved: 'Approved',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  closed: 'Closed',
};
function Stay({ data: r }: { data: Summary }) {
  return (
    <div>
      <p>
        {r.arrival} – {r.departure} · {r.partySize} guests
      </p>
      <p>{r.rooms.map((x) => x.quantity + ' × ' + x.name).join(', ')}</p>
      {r.adjustments?.map((a, i) => (
        <p key={i}>
          {a.label} · {formatMoney(a.total)}
        </p>
      ))}
      <strong>
        {formatMoney(r.total)} · Deposit {formatMoney(r.deposit)}
      </strong>
      <p className={styles.hint}>{r.terms ?? 'No historical policy'}</p>
    </div>
  );
}
function Decision({ booking: r, item: q }: { booking: Reservation; item: GuestRequest }) {
  const { save, showSaveNotice } = useReservationPreview();
  const permissions = useStaffPermissions();
  const admin = useIsResortAdmin();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const restricted = q.type === 'cancel' && (!r.terms || lateCancellation(r));
  const canReview =
    permissions.includes(q.type === 'cancel' ? 'reservations.cancel' : 'reservations.edit') && (!restricted || admin);
  async function decide(decision: 'approve' | 'decline') {
    setBusy(true);
    const issue = await save({
      kind: 'review',
      reference: r.reference,
      id: q.id,
      decision,
      reason,
      requestType: q.type,
    });
    setBusy(false);
    setError(issue ?? '');
    if (!issue) showSaveNotice('Request updated');
  }
  const paid = amountReceived(r);
  const reviewing = activeRequest(q) && eligible(r);
  const refund =
    q.status === 'approved' &&
    ((q.type === 'cancel' && r.status === 'cancelled') ||
      (q.type === 'modify' && r.status === 'confirmed' && q.proposed?.total === r.total))
      ? refundableAmount(r)
      : 0;
  return (
    <article className={page.tile + ' ' + styles.policy}>
      <div>
        <h3>
          {q.type === 'modify' ? 'Modification' : 'Cancellation'} · {r.reference}
        </h3>
        <p>
          {r.guest.name} · {states[q.status]} · {formatStayEvent(q.at)}
        </p>
      </div>
      <p>{q.reason || 'No message provided'}</p>
      <div className={styles.pair}>
        <div>
          <h4>Original booking</h4>
          <Stay data={q.original} />
        </div>
        {q.proposed && (
          <div>
            <h4>Requested stay</h4>
            <Stay data={q.proposed} />
          </div>
        )}
      </div>
      {reviewing && q.proposed && (
        <p>
          Change {formatMoney(q.proposed.total - q.original.total)} · Paid {formatMoney(paid)} · Additional deposit{' '}
          {formatMoney(Math.max(0, q.proposed.deposit - paid))} · Balance{' '}
          {formatMoney(Math.max(0, q.proposed.total - paid))}
        </p>
      )}
      {reviewing && paid > (q.proposed?.total ?? 0) && (
        <p>If approved, review a possible refund of {formatMoney(paid - (q.proposed?.total ?? 0))}.</p>
      )}
      {refund > 0 && <p>Manual refund review · {formatMoney(refund)}</p>}
      {reviewing && restricted && <p>Resort Admin review required</p>}
      {q.reviewedBy && (
        <p>
          {q.reviewedBy} · {q.response} {q.updatedAt && formatStayEvent(q.updatedAt)}
        </p>
      )}
      {!!q.history?.length && (
        <details>
          <summary className="cursor-pointer">Request history</summary>
          {q.history.map((event, i) => (
            <p key={i}>
              {formatStayEvent(event.at)} · {event.actor} · {states[event.status]}{' '}
              {event.quote && formatMoney(event.quote.total)} {event.message}
            </p>
          ))}
        </details>
      )}
      {activeRequest(q) && canReview && (
        <>
          <TextField value={reason} onChange={setReason}>
            <Label>Guest reply · required to decline</Label>
            <TextArea maxLength={500} />
          </TextField>
          <div className={styles.checks}>
            <Button isDisabled={busy || q.status === 'reconfirm'} onPress={() => decide('approve')}>
              {eligible(r) ? (q.type === 'cancel' ? 'Approve cancellation' : 'Approve changes') : 'Close request'}
            </Button>
            <Button variant="outline" isDisabled={busy || !reason.trim()} onPress={() => decide('decline')}>
              Decline
            </Button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
export function RequestQueue() {
  const { workspace, enabled } = useReservationPreview();
  const cardRef = useRegisterHeight();
  const reservations = useStore(workspace, (s) => s.reservations);
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const [day, setDay] = useState('');
  const [arrival, setArrival] = useState('');
  const requests = reservations.flatMap((r) => (r.requests ?? []).map((q) => ({ r, q })));
  const views = [
    { id: 'all', label: 'All requests', count: requests.length },
    { id: 'modify', label: 'Changes', count: requests.filter(({ q }) => q.type === 'modify').length },
    { id: 'cancel', label: 'Cancellations', count: requests.filter(({ q }) => q.type === 'cancel').length },
  ];
  const filtered = type !== 'all' || status !== 'all' || !!day || !!arrival;
  function clearFilters() {
    setArrival('');
    setDay('');
    setStatus('all');
    setType('all');
  }
  const items = requests
    .filter(
      ({ q }) =>
        (type === 'all' || q.type === type) &&
        (status === 'all' || q.status === status) &&
        (!arrival || q.original.arrival === arrival) &&
        (!day || new Date(Date.parse(q.at) + 28800000).toISOString().slice(0, 10) === day)
    )
    .sort((a, b) => Number(activeRequest(b.q)) - Number(activeRequest(a.q)) || b.q.at.localeCompare(a.q.at));
  return (
    <div className={board.board}>
      <Card
        ref={cardRef}
        className={[page.tile, board.raisedCard, register.card, queue.card].join(' ')}
        role="region"
        aria-labelledby="request-heading"
      >
        <Tabs
          selectedKey={type}
          onSelectionChange={(key) => setType(String(key))}
          variant="secondary"
          className={queue.views}
        >
          <Card.Header className={register.header}>
            <h2 id="request-heading">Guest requests</h2>
            {enabled && <span className={register.sampleLabel}>Sample reservations</span>}
          </Card.Header>
          <Tabs.ListContainer className={register.viewNavigation}>
            <Tabs.List aria-label="Request type" className={tabs.list + ' ' + queue.types}>
              {views.map((view) => (
                <Tabs.Tab aria-label={view.label + ' ' + view.count} key={view.id} id={view.id} className={tabs.tab}>
                  <span className={view.id === 'all' ? queue.all : undefined}>{view.label}</span>
                  {view.id === 'all' && <span className={queue.short}>All</span>}
                  <span className={tabs.count}>{view.count}</span>
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
          <Tabs.Panel id={type} className={register.viewPanel}>
            {!requests.length ? (
              <EmptyState
                scene="requests"
                title="No guest requests yet"
                description="Requests to change or cancel website bookings will appear here for review."
              />
            ) : (
              <>
                <div className={queue.filters}>
                  <Choice label="Status" options={{ all: 'All statuses', ...states }} value={status} set={setStatus} />
                  <BookingDatePicker label="Submitted" value={day} onChange={setDay} />
                  <BookingDatePicker label="Original arrival" value={arrival} onChange={setArrival} />
                  {filtered && items.length > 0 && (
                    <Button variant="outline" onPress={clearFilters}>
                      Clear filters
                    </Button>
                  )}
                </div>
                {!items.length ? (
                  <EmptyState
                    scene="requests"
                    title="No matching requests"
                    description="Try a different date, request type or status."
                  >
                    <Button variant="outline" onPress={clearFilters}>
                      Clear filters
                    </Button>
                  </EmptyState>
                ) : (
                  <div className={queue.list}>
                    {items.map(({ r, q }) => (
                      <Decision key={r.reference + q.id} booking={r} item={q} />
                    ))}
                  </div>
                )}
              </>
            )}
          </Tabs.Panel>
        </Tabs>
      </Card>
    </div>
  );
}
