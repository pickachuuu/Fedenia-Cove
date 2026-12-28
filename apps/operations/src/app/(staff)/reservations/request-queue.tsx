import { Table } from '@heroui/react/table';
import { Modal } from '@heroui/react/modal';
import { Confirmation, DialogHeading, useDraft } from '../../../components/dialogs/dialog';
import dialog from '../../../components/dialogs/dialog.module.css';
import table from '../staff-table.module.css';
import { SpaceName } from '../../../features/space-photos/space-photos';
import { publicId } from '../../../../../../supabase/functions/_shared/demo/guest-catalog';
import { Chip } from '@heroui/react/chip';
import { Button } from '@heroui/react/button';
import { TextArea } from '@heroui/react/textarea';
import { TextField } from '@heroui/react/textfield';
import { Label } from '@heroui/react/label';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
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
  nights,
  formatDate,
  formatArrivalTime,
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
  activeRequest, effectiveRequest,
  proposedStay,
  sameQuote,
  eligible,
  type Summary,
  type GuestRequest,
} from '../../../../../../supabase/functions/_shared/demo/requests';
import page from '../staff-page.module.css';

const states = {
  awaiting_payment: 'Awaiting payment',
  paying: 'Payment in progress',
  payment_review: 'Payment review',
  expired: 'Hold expired',
  pending: 'Pending',
  reconfirm: 'Awaiting guest confirmation',
  approved: 'Approved',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  closed: 'Closed',
};

function stayLines(stay: Summary) {
  const date = (day: string, minutes?: number) =>
    formatDate(day) + (minutes == null ? '' : ' · ' + formatArrivalTime(minutes));
  const lines = new Map<string, { label: string; value: string }>();
  lines.set('arrival', {
    label: 'Check-in',
    value: date(stay.arrival, stay.start),
  });
  lines.set('departure', {
    label: 'Check-out',
    value: date(stay.departure, stay.end),
  });
  lines.set('guests', { label: 'Guests', value: String(stay.partySize) });
  for (const room of stay.rooms) {
    lines.set('room-' + room.id, {
      label: room.name,
      value: String(room.quantity),
    });
  }
  for (const line of stay.adjustments ?? []) {
    lines.set('extra-' + (line.addonId ?? line.kind + '-' + line.label), {
      label: line.label,
      value:
        line.quantity === 1
          ? formatMoney(line.total)
          : line.quantity + ' × ' + formatMoney(line.amount) + ' · ' + formatMoney(line.total),
    });
  }
  return lines;
}

function StayChanges({ original, proposed }: GuestRequest) {
  const { workspace } = useReservationPreview();
  const rooms = useStore(workspace, (state) => state.rooms);
  const canViewPhotos = useStaffPermissions().includes('accommodations.view');
  const albums = useMemo(
    () => new Map(rooms.map((room) => ['room-' + publicId(room.id), room.photoIds])),
    [rooms],
  );
  const before = stayLines(original);
  const after = proposed && stayLines(proposed);
  const rows = Array.from(new Set([...before.keys(), ...(after?.keys() ?? [])]), (key) => {
    const from = before.get(key);
    const to = after?.get(key);
    if (after && ['arrival', 'departure', 'guests'].includes(key) && from?.value === to?.value) return null;
    const absent = key.startsWith('room-') ? '0' : 'None';
    return {
      key,
      label: from && to && from.label !== to.label ? from.label + ' → ' + to.label : (from ?? to)!.label,
      before: from?.value ?? absent,
      after: to?.value ?? absent,
      changed: from?.value !== to?.value || from?.label !== to?.label,
    };
  }).filter((row) => row !== null);
  const count = (stay: Summary) => stay.rooms.reduce((total, room) => total + room.quantity, 0);
  if (proposed)
    rows.push({
      key: 'total',
      label: 'Total rooms',
      before: String(count(original)),
      after: String(count(proposed)),
      changed: count(original) !== count(proposed),
    });
  return (
    <Table variant="secondary" className={queue.comparison}>
      <Table.Content aria-label="Stay comparison">
        <Table.Header>
          <Table.Column isRowHeader>
            {rows.some(
              (row) => ['arrival', 'departure', 'guests'].includes(row.key) || row.key.startsWith('extra-'),
            )
              ? 'Stay details'
              : 'Accommodation'}
          </Table.Column>
          <Table.Column>{proposed ? 'Before' : 'Booked'}</Table.Column>
          {proposed && <Table.Column>After</Table.Column>}
        </Table.Header>
        <Table.Body>
          {rows.map((row) => (
            <Table.Row key={row.key} id={row.key} data-total={row.key === 'total' || undefined}>
              <Table.Cell>
                {canViewPhotos && albums.get(row.key)?.length ? (
                  <SpaceName name={row.label} photoIds={albums.get(row.key)} />
                ) : (
                  row.label
                )}
              </Table.Cell>
              <Table.Cell>{row.before}</Table.Cell>
              {proposed && <Table.Cell data-changed={row.changed || undefined}>{row.after}</Table.Cell>}
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Content>
    </Table>
  );
}

function useRequestCheck(booking: Reservation, request: GuestRequest, enabled: boolean) {
  const { workspace, refreshBookings } = useReservationPreview();
  const snapshot = useStore(workspace);
  const [status, setStatus] = useState<'checking' | 'ready' | 'failed'>('checking');
  const [attempt, setAttempt] = useState(0);
  const refresh = useEffectEvent(refreshBookings);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    refresh().then((ok) => {
      if (active) setStatus(ok ? 'ready' : 'failed');
    });
    return () => {
      active = false;
    };
  }, [enabled, attempt]);
  const result = useMemo(() => {
    if (!enabled || status !== 'ready' || !request.input) return;
    return proposedStay(snapshot, request.input, snapshot.startDate, booking);
  }, [enabled, status, snapshot, request, booking]);

  if (!enabled) return;
  if (status === 'checking') return { blocked: true, message: 'Checking availability…' };
  if (status === 'failed')
    return {
      blocked: true,
      message: 'Couldn’t refresh availability.',
      retry: () => {
        setStatus('checking');
        setAttempt((value) => value + 1);
      },
    };
  if (!result)
    return { blocked: true, message: 'Missing request details. Availability could not be verified.' };
  if ('error' in result) return { blocked: true, message: result.error };
  if (!sameQuote(result.proposed, request.proposed))
    return {
      blocked: false,
      revised: result.proposed,
      message:
        'The quote changed' +
        (request.proposed ? ' since the guest reviewed ' + formatMoney(request.proposed.total) : '') +
        '. The guest must confirm the new quote before approval.',
    };
  return { blocked: false, message: 'Rooms available' };
}

function Status({ item: q }: { item: GuestRequest }) {
  const statusColor =
    q.status === 'pending' || q.status === 'payment_review'
      ? 'warning'
      : q.status === 'approved'
        ? 'success'
        : q.status === 'reconfirm'
          ? 'accent'
          : 'default';
  return (
    <Chip size="sm" color={statusColor} variant="soft">
      <Chip.Label>{states[q.status]}</Chip.Label>
    </Chip>
  );
}

function Decision({
  booking: r,
  item: q,
  close,
}: {
  booking: Reservation;
  item: GuestRequest;
  close(): void;
}) {
  const { save, showSaveNotice } = useReservationPreview();
  const permissions = useStaffPermissions();
  const admin = useIsResortAdmin();
  const { draft, update, form } = useDraft({ reason: '' });
  const { reason } = draft;
  const [replyMode, setReplyMode] = useState<'message' | 'decline'>();
  const declining = replyMode === 'decline';
  const restricted = q.type === 'cancel' && (!r.terms || lateCancellation(r));
  const canReview =
    permissions.includes(q.type === 'cancel' ? 'reservations.cancel' : 'reservations.edit') &&
    (!restricted || admin);
  const resolving = q.status === 'payment_review' && admin && permissions.includes('reservations.record_payment');
  const desk = q.desk && q.status === 'paying' && canReview;
  const canCollect = permissions.includes('reservations.record_payment');
  function decide(decision: 'approve' | 'decline' | 'resolve' | 'collect' | 'release') {
    return form.submit(async () => {
      const issue = await save({
        kind: 'review',
        reference: r.reference,
        id: q.id,
        decision,
        receipt: decision === 'collect' ? reason : undefined,
        reason: desk ? '' : reason,
        requestType: q.type,
      });
      if (!issue) {
        close();
        showSaveNotice('Request updated');
      }
      return issue;
    });
  }
  const paid = amountReceived(r);
  const reviewing = activeRequest(q) && eligible(r);
  const refund =
    q.status === 'approved' &&
    ((q.type === 'cancel' && r.status === 'cancelled') ||
      (q.type === 'modify' && r.status === 'confirmed' && q.proposed?.total === r.total))
      ? refundableAmount(r)
      : 0;
  const { original } = q;
  const check = useRequestCheck(r, q, reviewing && q.type === 'modify' && q.status === 'pending');
  const proposed = check?.revised ?? q.proposed;
  const duration = nights(original);
  const difference = proposed ? proposed.total - original.total : 0;
  const balance = proposed ? Math.max(0, proposed.total - paid) : 0;
  const extraDeposit = proposed ? Math.max(0, proposed.deposit - paid) : 0;
  const history = q.history ?? [];
  const showHistory = history.length > 1 || !!history[0]?.message;
  const termsChanged = proposed && proposed.terms !== original.terms;
  const title = q.type === 'checkout' ? 'Checkout payment review' : q.type === 'modify' ? 'Change request' : 'Cancellation request';
  function dismiss() {
    if (form.pending || form.discard) return;
    if (form.dirty) form.setDiscard(true);
    else close();
  }
  return (
    <>
      <Modal.Backdrop
        isOpen
        className={dialog.backdrop}
        isDismissable={!form.pending}
        isKeyboardDismissDisabled={form.pending}
        onOpenChange={(open) => {
          if (!open) dismiss();
        }}
      >
        <Modal.Container placement="center" scroll="inside" className={dialog.wide}>
          <Modal.Dialog className={dialog.dialog + ' ' + queue.request}>
            <Modal.Header className={dialog.header}>
              <DialogHeading
                icon="reservations"
                title={title}
                pending={form.pending}
                dismiss={dismiss}
                subtitle={
                  <>
                    {r.guest.name} ·{' '}
                    <a
                      className={queue.reference}
                      href={'/reservations?reference=' + encodeURIComponent(r.reference)}
                      target="_blank"
                      rel="noreferrer"
                      title="Open reservation in a new tab"
                    >
                      {r.reference} ↗
                    </a>
                    {q.status !== 'pending' && <> · <span>{states[q.status]}</span></>}
                    {proposed && (
                      <span className={queue.dates}>
                        {formatDate(original.arrival)} – {formatDate(original.departure)} ·{' '}
                        <span>{duration} {duration === 1 ? 'night' : 'nights'}</span> ·{' '}
                        <span>
                          {original.partySize} {original.partySize === 1 ? 'guest' : 'guests'}
                        </span>
                      </span>
                    )}
                  </>
                }
              />
            </Modal.Header>
            <Modal.Body className={dialog.body + ' ' + queue.body}>
              {q.desk && <p>Front desk extension · {q.status === 'paying' ? 'Verify payment before the hold ends.' : states[q.status]}</p>}
              {q.status === 'awaiting_payment' && <p>Approved for payment. The original booking remains confirmed. No rooms are held yet.</p>}
              {q.payment && <p className={queue.message}>
                {states[q.status]} · {formatMoney(q.payment.amount)}
                {q.status === 'paying' && ' · Held until ' + formatStayEvent(q.payment.until)}
                {q.type === 'checkout' && <> · {q.payment.id}. No booking was confirmed or credited.
                  {r.companionReference && <> This single payment also covers {r.companionReference}.</>}
                  {q.status === 'payment_review' && ' Verify the receipt and reconcile any refund separately before closing.'}</>}
                {q.type !== 'checkout' && q.status === 'payment_review' && <> · SIM-CHANGE-{q.payment.id}. Verify the receipt and reconcile separately before closing. No credit was applied.</>}
              </p>}
              {q.reason && (
                <p className={queue.message}>
                  <b>Guest message</b> {q.reason}
                </p>
              )}
              <StayChanges {...q} proposed={proposed} />
              {check && (
                <div
                  role="status"
                  className={check.blocked || check.revised ? queue.warning : queue.available}
                >
                  {check.message}
                  {check.retry && (
                    <Button size="sm" variant="outline" onPress={check.retry}>
                      Retry
                    </Button>
                  )}
                </div>
              )}
              <section className={queue.payment}>
                <h3>Payment summary</h3>
                <dl className={queue.summary}>
                  <div>
                    <dt>{q.type === 'checkout' && r.companionReference ? 'Overnight portion' : proposed ? 'Original booking' : 'Booking total'}</dt>
                    <dd>{formatMoney(original.total)}</dd>
                  </div>
                  {proposed && (
                    <>
                      <div>
                        <dt>
                          {difference > 0
                            ? 'Additional charges'
                            : difference < 0
                              ? 'Price reduction'
                              : 'Price change'}
                        </dt>
                        <dd>
                          {difference > 0 ? '+' : ''}
                          {formatMoney(difference)}
                        </dd>
                      </div>
                      <div>
                        <dt>Revised booking</dt>
                        <dd>{formatMoney(proposed.total)}</dd>
                      </div>
                    </>
                  )}
                  {reviewing && (
                    <div>
                      <dt>Already paid</dt>
                      <dd>
                        {proposed && paid > 0 ? '−' : ''}
                        {formatMoney(paid)}
                      </dd>
                    </div>
                  )}
                </dl>
                {reviewing && extraDeposit > 0 && (
                  <p className={queue.deposit}>Additional deposit due · {formatMoney(extraDeposit)}</p>
                )}
              </section>
              {reviewing && paid > (proposed?.total ?? 0) && (
                <p className={queue.warning}>
                  If approved, review a possible refund of {formatMoney(paid - (proposed?.total ?? 0))}.
                </p>
              )}
              {refund > 0 && <p className={queue.warning}>Manual refund review · {formatMoney(refund)}</p>}
              {reviewing && restricted && <p className={queue.warning}>Resort Admin review required</p>}
              {q.reviewedBy && !showHistory && (
                <p className={queue.message}>
                  <b>
                    {q.reviewedBy} {q.updatedAt && '· ' + formatStayEvent(q.updatedAt)}
                  </b>{' '}
                  {q.response}
                </p>
              )}
              {termsChanged && (
                <div className={queue.warning}>
                  <b>Booking terms changed</b>
                  <p>Before · {original.terms ?? 'No historical policy'}</p>
                  <p>After · {proposed.terms ?? 'No policy provided'}</p>
                </div>
              )}
              {(!proposed || showHistory) && (
                <div className={queue.notes}>
                  {!proposed && (
                    <p>
                      <b>Booking terms</b> {original.terms ?? 'No historical policy'}
                    </p>
                  )}
                  {showHistory && (
                    <div>
                      <b>Request history</b>
                      {history.map((event, i) => (
                        <p key={i}>
                          {formatStayEvent(event.at)} · {event.actor} · {states[event.status]}
                          {event.quote && ' · ' + formatMoney(event.quote.total)}
                          {event.message && ' · ' + event.message}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {desk && canCollect && <TextField value={reason} onChange={reason => update({ reason })} isRequired className={queue.reply}>
                <Label>Verified payment reference</Label><TextArea rows={1} maxLength={128} />
              </TextField>}
              {resolving && <TextField value={reason} onChange={reason => update({ reason })} isRequired className={queue.reply}>
                <Label>Resolution sent to guest</Label><TextArea rows={2} maxLength={500} />
              </TextField>}
              {activeRequest(q) && canReview && replyMode && (
                <TextField
                  key={replyMode}
                  value={reason}
                  isDisabled={form.pending}
                  isRequired={declining}
                  onChange={(reason) => update({ reason })}
                  className={queue.reply}
                >
                  <Label>Guest reply{declining && ' (required to decline)'}</Label>
                  <TextArea autoFocus rows={2} maxLength={500} />
                </TextField>
              )}
            </Modal.Body>
            {form.error && (
              <p role="alert" className={dialog.error}>
                {form.error}
              </p>
            )}
            {reviewing && proposed && paid <= proposed.total && (
              <div className={dialog.summary}>
                <span>Balance if approved</span>
                <strong>{formatMoney(balance)}</strong>
              </div>
            )}
            {desk && <Modal.Footer className={dialog.footer}>
              <Button variant="outline" isDisabled={form.pending} onPress={() => decide('release')}>Release hold</Button>
              {canCollect && <Button isDisabled={form.pending || !reason.trim()} onPress={() => decide('collect')}>Record payment and extend</Button>}
            </Modal.Footer>}
            {resolving && <Modal.Footer className={dialog.footer}>
              <Button isDisabled={form.pending || !reason.trim()} onPress={() => decide('resolve')}>Close payment review</Button>
            </Modal.Footer>}
            {activeRequest(q) && canReview && (
              <Modal.Footer className={dialog.footer + ' ' + queue.actions}>
                {declining ? (
                  <>
                    <Button
                      variant="outline"
                      isDisabled={form.pending}
                      onPress={() => setReplyMode(reason ? 'message' : undefined)}
                    >
                      Back
                    </Button>
                    <Button
                      variant="danger"
                      isDisabled={form.pending || !reason.trim()}
                      onPress={() => decide('decline')}
                    >
                      Confirm decline
                    </Button>
                  </>
                ) : (
                  <>
                    {!replyMode && (
                      <Button
                        variant="outline"
                        isDisabled={form.pending}
                        onPress={() => setReplyMode('message')}
                      >
                        Add reply
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      isDisabled={form.pending}
                      onPress={() => setReplyMode('decline')}
                    >
                      Decline
                    </Button>
                    <Button
                      isDisabled={form.pending || q.status === 'reconfirm' || check?.blocked}
                      onPress={() => decide('approve')}
                    >
                      {check?.revised
                        ? 'Send revised quote'
                        : eligible(r)
                          ? q.type === 'cancel'
                            ? 'Approve cancellation'
                            : extraDeposit > 0 ? 'Approve for payment' : 'Approve changes'
                          : 'Close request'}
                    </Button>
                  </>
                )}
              </Modal.Footer>
            )}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
      {form.discard && (
        <Confirmation
          icon="edit"
          title="Discard reply?"
          danger
          action="Discard reply"
          cancel="Keep editing"
          close={() => form.setDiscard(false)}
          save={async () => {
            close();
            return undefined;
          }}
        >
          Your unsent reply will be lost.
        </Confirmation>
      )}
    </>
  );
}

function requestKey(r: Reservation, q: GuestRequest) {
  return r.reference + ':' + q.id;
}

export function RequestQueue() {
  const { workspace, enabled } = useReservationPreview();
  const cardRef = useRegisterHeight();
  const reservations = useStore(workspace, (s) => s.reservations);
  const [selected, setSelected] = useState<string>();
  const [type, setType] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [status, setStatus] = useState('all');
  const [day, setDay] = useState('');
  const [arrival, setArrival] = useState('');
  const requests = reservations.flatMap((r) => (r.requests ?? []).map((q) => ({ r, q: effectiveRequest(q) })));
  const current = requests.find(({ r, q }) => requestKey(r, q) === selected);
  const views = [
    { id: 'all', label: 'All requests', count: requests.length },
    ...(requests.some(({ q }) => q.type === 'checkout') ? [{
      id: 'checkout', label: 'Checkout payments', count: requests.filter(({ q }) => q.type === 'checkout').length,
    }] : []),
    {
      id: 'modify',
      label: 'Changes',
      count: requests.filter(({ q }) => q.type === 'modify').length,
    },
    {
      id: 'cancel',
      label: 'Cancellations',
      count: requests.filter(({ q }) => q.type === 'cancel').length,
    },
  ];
  const filterCount = [status !== 'all', day, arrival].filter(Boolean).length;
  const filtered = type !== 'all' || filterCount > 0;
  function clearFilters() {
    setShowFilters(false);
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
        (!day || new Date(Date.parse(q.at) + 28800000).toISOString().slice(0, 10) === day),
    )
    .sort((a, b) => Number(activeRequest(b.q)) - Number(activeRequest(a.q)) || b.q.at.localeCompare(a.q.at));
  return (
    <div className={board.board}>
      <Card
        ref={cardRef}
        data-empty={!items.length || undefined}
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
          <Card.Header className={register.header + ' ' + queue.toolbar}>
            <h2 id="request-heading" className={board.panelTitle}>
              Guest requests
            </h2>
            {enabled && <span className={register.sampleLabel}>Sample reservations</span>}
            {!!requests.length && (
              <Button
                size="sm"
                variant="outline"
                aria-expanded={showFilters}
                onPress={() => setShowFilters(!showFilters)}
              >
                {showFilters ? 'Hide filters' : 'Filters'}
                {filterCount > 0 && ' (' + filterCount + ')'}
              </Button>
            )}
          </Card.Header>
          <Tabs.ListContainer className={register.viewNavigation}>
            <Tabs.List aria-label="Request type" className={tabs.list + ' ' + queue.types}>
              {views.map((view) => (
                <Tabs.Tab
                  aria-label={view.label + ' ' + view.count}
                  key={view.id}
                  id={view.id}
                  className={tabs.tab}
                >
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
                {showFilters && (
                  <div className={queue.filters}>
                    <Choice
                      label="Status"
                      options={{ all: 'All statuses', ...states }}
                      value={status}
                      set={setStatus}
                    />
                    <BookingDatePicker label="Submitted" value={day} onChange={setDay} />
                    <BookingDatePicker label="Original arrival" value={arrival} onChange={setArrival} />
                    {filtered && items.length > 0 && (
                      <Button variant="outline" onPress={clearFilters}>
                        Clear filters
                      </Button>
                    )}
                  </div>
                )}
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
                  <Table variant="secondary" className={table.table + ' ' + queue.list}>
                    <Table.ScrollContainer className={table.scroll}>
                      <Table.Content className={table.content} aria-labelledby="request-heading">
                        <Table.Header>
                          <Table.Column isRowHeader className={table.column}>
                            Guest
                          </Table.Column>
                          <Table.Column className={table.column + ' ' + queue.kind}>Request</Table.Column>
                          <Table.Column className={table.column + ' ' + queue.submitted}>
                            Submitted
                          </Table.Column>
                          <Table.Column className={table.column + ' ' + queue.amount}>
                            Price change
                          </Table.Column>
                          <Table.Column className={table.column + ' ' + queue.status}>Status</Table.Column>
                          <Table.Column className={table.column + ' ' + queue.action}>Action</Table.Column>
                        </Table.Header>
                        <Table.Body>
                          {items.map(({ r, q }) => {
                            const key = requestKey(r, q);
                            const kind = q.type === 'checkout' ? 'Checkout' : q.type === 'modify' ? 'Change' : 'Cancellation';
                            const difference = q.proposed ? q.proposed.total - q.original.total : 0;
                            const open = () => setSelected(key);
                            return (
                              <Table.Row
                                key={key}
                                id={key}
                                className={table.row}
                                onAction={open}
                                textValue={r.guest.name}
                              >
                                <Table.Cell className={table.cell}>
                                  <span className={table.primary + ' ' + board.guestLabel}>
                                    {r.guest.name}
                                  </span>
                                  <span className={table.secondary}>{r.reference}</span>
                                  <span className={queue.mobile}>{kind}</span>
                                </Table.Cell>
                                <Table.Cell className={table.cell + ' ' + queue.kind}>{kind}</Table.Cell>
                                <Table.Cell className={table.cell + ' ' + queue.submitted}>
                                  <time dateTime={q.at}>{formatStayEvent(q.at)}</time>
                                </Table.Cell>
                                <Table.Cell className={table.cell + ' ' + queue.amount}>
                                  {q.proposed ? (difference > 0 ? '+' : '') + formatMoney(difference) : '—'}
                                </Table.Cell>
                                <Table.Cell className={table.cell + ' ' + queue.status}>
                                  <Status item={q} />
                                </Table.Cell>
                                <Table.Cell className={table.cell + ' ' + queue.action}>
                                  <span className={queue.mobile}>
                                    <Status item={q} />
                                  </span>
                                  <Button size="sm" variant="outline" aria-haspopup="dialog" onPress={open}>
                                    {q.status === 'pending' || q.status === 'payment_review' || (q.desk && q.status === 'paying') ? 'Review' : 'View'}
                                  </Button>
                                </Table.Cell>
                              </Table.Row>
                            );
                          })}
                        </Table.Body>
                      </Table.Content>
                    </Table.ScrollContainer>
                  </Table>
                )}
              </>
            )}
          </Tabs.Panel>
        </Tabs>
      </Card>
      {current && (
        <Decision key={selected} booking={current.r} item={current.q} close={() => setSelected(undefined)} />
      )}
    </div>
  );
}
