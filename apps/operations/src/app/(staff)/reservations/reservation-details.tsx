import { RoomAssignments } from '../../../features/reservations/room-assignment';
import { Tabs } from '@heroui/react/tabs';
import { CommunicationHistory, useConfirmations } from '../../../features/guests/communication-history';
import { GuestNotes } from '../../../features/guests/guest-notes';
import tabs from '../staff-view-tabs.module.css';
import { PriceBreakdown } from '../../../features/reservations/price-breakdown';
import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { CloseButton } from '@heroui/react/close-button';
import { Dropdown } from '@heroui/react/dropdown';
import { Link } from '@heroui/react/link';
import { StaffRecordLink } from '../staff-route';
import type { Ref } from 'react';
import {
  termsText, needsCancellationReview, refundableAmount, amountReceived, depositSummary, exceptionLabels, formatArrivalTime, formatDate, formatMoney, formatStayEvent,
  nextStayAction, scheduleLabel, nights, remainingBalance, reservationExceptions, stayStatusLabel, type Reservation, type ReservationException, type StayAction,
} from '../../../features/reservations/preview-data';
import { canPerformReservationAction } from '../../../features/reservations/reservation-permissions';
import { useIsResortAdmin, useStaffPermissions } from '../../../lib/staff-permissions-context';
import layout from '../staff-page.module.css';
import { BookingStatusChip } from './booking-status-chip';
import { ReservationActionButton } from './reservation-action-button';
import styles from './reservations-layout.module.css';

type ReservationActions = {
  onEdit(): void;
  onStayAction(action: StayAction): void;
  onPayment(): void;
  onException(action: ReservationException): void;
};

const paymentStatusLabels = {
  'not-applicable': 'Not applicable',
  paid: 'Paid',
  partial: 'Partially paid',
  unpaid: 'Unpaid',
};

const exceptionIcons: Record<ReservationException, string> = {
  cancel: 'M8 3v4m8-4v4M4 10h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm5 8 4 4m0-4-4 4',
  'no-show': 'M3 3l18 18M10 4.5A4 4 0 0 1 16 8a4 4 0 0 1-.5 2M4 21v-2a4 4 0 0 1 4-4h7m5 4v-1',
  'undo-check-in': 'M4 5v6h6M4 11a8 8 0 1 1 2 7',
};

function ReservationActionBar({ reservation, propertyDate, onEdit, onStayAction, onPayment, onException }: {
  reservation: Reservation;
  propertyDate: string;
} & ReservationActions) {
  const permissions = useStaffPermissions();
  const profile = permissions.includes('guests.view') && reservation.guestId;
  return (
    <div className={styles.reservationActionBar}>
      <div className={styles.actionGuest}>
        <h2 className={styles.guestHeading}>{profile
          ? <StaffRecordLink href={'/guests?guest=' + encodeURIComponent(profile)} className="text-inherit font-[inherit]">{reservation.guest.name}</StaffRecordLink>
          : reservation.guest.name}</h2>
        <p className={styles.detailsMuted}><span className="sr-only">Booking reference </span>{reservation.reference}</p>
      </div>

      <ReservationActionButtons reservation={reservation} propertyDate={propertyDate} onEdit={onEdit}
        onStayAction={onStayAction} onPayment={onPayment} onException={onException} />
    </div>
  );
}

function ReservationActionButtons({ reservation, propertyDate, onEdit, onStayAction, onPayment, onException }: {
  reservation: Reservation;
  propertyDate: string;
} & ReservationActions) {
  const permissions = useStaffPermissions();
  const next = nextStayAction(reservation, propertyDate);
  const action = next && canPerformReservationAction(permissions, next) ? next : undefined;
  const canEdit = canPerformReservationAction(permissions, 'edit');
  const balance = remainingBalance(reservation);
  const canRecordPayment = balance !== null && balance > 0 && canPerformReservationAction(permissions, 'payment');
  const { due } = depositSummary(reservation);
  const admin = useIsResortAdmin();
  const canRefund = admin && refundableAmount(reservation) > 0 && canPerformReservationAction(permissions, 'payment');
  const exceptions = reservationExceptions(reservation, propertyDate).filter(exception =>
    canPerformReservationAction(permissions, exception) && (exception !== 'cancel' || admin || !needsCancellationReview(reservation)));
  const { canSend, reason, resend, prepare, dialog } = useConfirmations({ reference: reservation.reference });
  const canPreview = canSend && !reason;
  if (!canEdit && !canRecordPayment && !canRefund && !action && !exceptions.length && !canPreview) return null;

  return (
    <div className={styles.reservationActions} role="group" aria-label="Reservation actions">
      {canEdit ? (
        <Button size="sm" variant="outline" className={styles.reservationActionButton}
          aria-label="Edit reservation" aria-haspopup="dialog" onPress={onEdit}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="m16 4 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20Z" />
          </svg>
          Edit
        </Button>
      ) : null}
      {canRefund && <Button size="sm" variant="outline" onPress={onPayment}>Record refund</Button>}
      {canRecordPayment ? (
        <ReservationActionButton action={due ? 'deposit' : 'payment'} primary={!action} compact onPress={onPayment} />
      ) : null}
      {dialog}
      {exceptions.length > 0 || canPreview ? (
        <Dropdown>
          <Button size="sm" variant="outline" className={styles.reservationActionButton}>
            More actions
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </Button>
          <Dropdown.Popover placement="bottom end">
            <Dropdown.Menu aria-label="More reservation actions">
              {canPreview ? (
                <Dropdown.Item id="confirmation" onAction={prepare} textValue={resend ? 'Preview resend' : 'Preview confirmation'}>
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" />
                  </svg>
                  {resend ? 'Preview resend' : 'Preview confirmation'}
                </Dropdown.Item>
              ) : null}
              {exceptions.map((exception) => (
                <Dropdown.Item key={exception} id={exception} textValue={exceptionLabels[exception]}
                  variant={exception === 'cancel' ? 'danger' : 'default'} onAction={() => onException(exception)}>
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d={exceptionIcons[exception]} />
                  </svg>
                  {exceptionLabels[exception]}
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      ) : null}
      {action ? (
        <ReservationActionButton action={action} onPress={() => onStayAction(action)} />
      ) : null}
    </div>
  );
}

function ReservationSummary({ reservation }: { reservation: Reservation }) {
  const { guest, status, arrival, departure, expectedArrivalMinutes, partySize } = reservation;
  const { received, due } = depositSummary(reservation);
  const balance = remainingBalance(reservation);
  const paid = amountReceived(reservation);
  const stayNights = nights(reservation);
  const stayLength = reservation.schedule && reservation.schedule.kind !== 'overnight'
    ? scheduleLabel(reservation) + ' · ' + partySize + (partySize === 1 ? ' guest' : ' guests')
    : `${stayNights} ${stayNights === 1 ? 'night' : 'nights'} · ${partySize} ${partySize === 1 ? 'guest' : 'guests'}`;
  const stayEvent = reservation.checkedOutAt ?? reservation.checkedInAt;
  const paymentStatus = balance === null ? 'not-applicable' : balance === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

  return (
    <Card.Content className={styles.detailsContent}>
      {status !== 'cancelled' && (status === 'pending' || status === 'confirmed') && !reservation.checkedInAt && needsCancellationReview(reservation) &&
        <p className={styles.detailsMuted}>{reservation.terms ? "Late cancellation" : "Cancellation without saved terms"} requires a Resort Admin. Refunds are handled manually.</p>}
      <RoomAssignments key={reservation.reference} reservation={reservation} />
      <div className={`${styles.detailsGroup} ${styles.stayOverview}`}>
        <div className={styles.detailsGroupHeader}>
          <h3>Stay</h3>
          <p className={styles.detailsMuted}>{stayLength}</p>
          {reservation.schedule?.kind === 'overnight' && <p className={styles.detailsMuted}>{scheduleLabel(reservation)}</p>}
        </div>
        <dl className={styles.detailFields}>
          <div><dt>{arrival === departure ? 'Visit date' : 'Check-in'}</dt><dd className={styles.stayDate}><time dateTime={arrival}>{formatDate(arrival)}</time></dd></div>
          {arrival !== departure && <div><dt>Check-out</dt><dd className={styles.stayDate}><time dateTime={departure}>{formatDate(departure)}</time></dd></div>}
          {expectedArrivalMinutes !== undefined ? (
            <div className={styles.expectedArrival}><dt>Expected arrival</dt><dd>{formatArrivalTime(expectedArrivalMinutes)}</dd></div>
          ) : null}
          {status === 'pending' && reservation.holdUntil ? (
            <div className={styles.expectedArrival}>
              <dt>Hold expires</dt><dd><time dateTime={reservation.holdUntil}>{formatStayEvent(reservation.holdUntil)}</time></dd>
            </div>
          ) : null}
        </dl>
        <dl className={styles.detailFields}>
          <div><dt>Booking status</dt><dd><BookingStatusChip status={status} /></dd></div>
          <div>
            <dt>Stay status</dt>
            <dd className={styles.detailsActionStatus}>
              <span>{stayStatusLabel(reservation)}</span>
              {stayEvent ? <time dateTime={stayEvent} className={styles.stayActionTime}>{formatStayEvent(stayEvent)}</time> : null}
            </dd>
          </div>
        </dl>
      </div>

      <dl className={styles.detailFields}>
        <div><dt>Email</dt><dd>{guest.email || 'Not provided'}</dd></div>
        <div><dt>Contact number</dt><dd>{guest.phone || 'Not provided'}</dd></div>
      </dl>

      <div className={`${styles.detailsGroup} ${styles.paymentSummary}`}>
        <div className={styles.detailsGroupHeader}>
          <h3>Payments</h3>
          <p className={`${styles.detailsMuted} ${styles.paymentStatus}`} data-payment-status={paymentStatus}>
            {paymentStatusLabels[paymentStatus]}
          </p>
        </div>
        <PriceBreakdown quote={reservation} collapsed />
        <dl className={styles.detailsTotals}>
          <div><dt>Stay total</dt><dd>{formatMoney(reservation.total)}</dd></div>
          <div><dt>Required deposit</dt><dd>{formatMoney(reservation.deposit)}</dd></div>
          <div><dt>Deposit received</dt><dd>{formatMoney(received)}</dd></div>
          <div>
            <dt>Deposit due</dt>
            <dd className={due ? styles.dueAmount : undefined}>{due === null ? 'Not applicable' : formatMoney(due)}</dd>
          </div>
          {reservation.deposits.some(p=>p.provider==='paymongo') && <>
            <div><dt>Verified payments</dt><dd>{formatMoney(reservation.deposits.reduce((sum,p)=>sum+Math.max(p.amount,0),0))}</dd></div>
            <div><dt>Refunded</dt><dd>{formatMoney(reservation.deposits.reduce((sum,p)=>sum-Math.min(p.amount,0),0))}</dd></div>
            {paid>reservation.total&&<div><dt>Overpayment</dt><dd>{formatMoney(paid-reservation.total)}</dd></div>}
          </>}
          <div className={styles.balanceTotal}>
            <dt>Balance due</dt>
            <dd className={balance ? styles.dueAmount : undefined}>{balance === null ? 'Not applicable' : formatMoney(balance)}</dd>
          </div>
        </dl>
      </div>
      {reservation.deposits.filter(p=>p.provider==='paymongo').map(p=>
        <p key={p.paymentReference} className={styles.detailsMuted} style={{overflowWrap:'anywhere'}}>
          PayMongo · {p.method} · {formatStayEvent(p.at)} · {formatMoney(p.amount)} · {p.paymentReference.split(':')[1]}
        </p>)}
      {reservation.terms && reservation.requests?.length ? (
        <div className={styles.detailsGroup}>
          <div className={styles.detailsGroupHeader}><h3>Booking terms</h3></div>
          <p className={styles.detailsMuted}>{termsText(reservation.terms)}</p>
        </div>
      ) : null}
    </Card.Content>
  );
}

export function ReservationDetails({ reservation, propertyDate, panelRef, backHref, backLabel, onClose, onEdit, onStayAction, onPayment, onException, onViewCalendar }: {
  reservation: Reservation;
  propertyDate: string;
  panelRef: Ref<HTMLDivElement>;
  backHref: string;
  backLabel: string;
  onClose(): void;
  onViewCalendar?(): void;
} & ReservationActions) {
  const permissions = useStaffPermissions();
  const notes = permissions.includes('reservations.notes.view');
  const messages = permissions.includes('communications.view');
  return (
    <div id="reservation-details" className={`${styles.reservationPanel} ${styles.scrollTarget}`} ref={panelRef} tabIndex={-1}
      role="region" aria-labelledby="reservation-details-heading">
      <ReservationActionBar key={reservation.reference} reservation={reservation} propertyDate={propertyDate} onEdit={onEdit}
        onStayAction={onStayAction} onPayment={onPayment} onException={onException} />
      <Card className={`${layout.tile} ${styles.raisedCard} ${styles.detailsCard}`}>
        <span className={layout.panelSurface} aria-hidden="true" />
        <Card.Header className={styles.detailsHeader}>
          <h2 id="reservation-details-heading">Reservation details</h2>
          {onViewCalendar ? (
            <Button size="sm" variant="outline" className={styles.calendarShortcut} onPress={onViewCalendar}>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="5" width="16" height="15" rx="2" />
                <path d="M8 3v4m8-4v4M4 10h16m-12 4h8" />
              </svg>
              Show stay on calendar
            </Button>
          ) : null}
          <CloseButton className={styles.detailsClose} aria-label="Close reservation details" onPress={onClose} />
        </Card.Header>
        {notes || messages ? (
          <Tabs variant="secondary">
            <Tabs.ListContainer>
              <Tabs.List aria-label="Booking information" className={`${tabs.list} ${tabs.details}`}>
                <Tabs.Tab id="summary" className={tabs.tab}>Summary</Tabs.Tab>
                {notes && <Tabs.Tab id="notes" className={tabs.tab}>Notes</Tabs.Tab>}
                {messages && <Tabs.Tab id="messages" className={tabs.tab}>Messages</Tabs.Tab>}
              </Tabs.List>
            </Tabs.ListContainer>
            <Tabs.Panel id="summary"><ReservationSummary reservation={reservation} /></Tabs.Panel>
            {notes && <Tabs.Panel id="notes"><GuestNotes key={reservation.reference} reference={reservation.reference} /></Tabs.Panel>}
            {messages && <Tabs.Panel id="messages"><CommunicationHistory key={reservation.reference} reference={reservation.reference} /></Tabs.Panel>}
          </Tabs>
        ) : <ReservationSummary reservation={reservation} />}
        <Card.Footer className={styles.detailsBack}>
          <Link href={backHref}>{backLabel}</Link>
        </Card.Footer>
      </Card>
    </div>
  );
}
