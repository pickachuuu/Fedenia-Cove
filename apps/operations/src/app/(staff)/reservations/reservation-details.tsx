import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Dropdown } from '@heroui/react/dropdown';
import { Link } from '@heroui/react/link';
import Image from 'next/image';
import type { Ref } from 'react';
import {
  accommodationGroups, amountReceived, depositSummary, exceptionLabels, formatArrivalTime, formatDate, formatMoney, formatStayEvent,
  nextStayAction, nights, remainingBalance, reservationExceptions, stayStatusLabel, wholeResortLabel, type Reservation, type ReservationException, type StayAction,
} from '../../../features/reservations/preview-data';
import layout from '../staff-page.module.css';
import { BookingStatusChip } from './booking-status-chip';
import { ReservationActionButton } from './reservation-action-button';
import doorway from './reservation-details-empty.webp';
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
  const action = nextStayAction(reservation);
  const balance = remainingBalance(reservation);
  const canRecordPayment = balance !== null && balance > 0;
  const { due } = depositSummary(reservation);
  const exceptions = reservationExceptions(reservation, propertyDate);

  return (
    <div className={styles.reservationActionBar} role="group" aria-label="Reservation actions">
      <div className={styles.actionGuest}>
        <h2 className={styles.guestHeading}>{reservation.guest.name}</h2>
        <p className={styles.detailsMuted}><span className="sr-only">Booking reference </span>{reservation.reference}</p>
      </div>

      <div className={styles.reservationActions}>
        <Button size="sm" variant="outline" className={styles.reservationActionButton}
          aria-label="Edit reservation" aria-haspopup="dialog" onPress={onEdit}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="m16 4 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20Z" />
          </svg>
          Edit
        </Button>
        {canRecordPayment ? (
          <ReservationActionButton action={due ? 'deposit' : 'payment'} primary={!action} compact onPress={onPayment} />
        ) : null}
        {exceptions.length > 0 ? (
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
    </div>
  );
}

function ReservationSummary({ reservation }: { reservation: Reservation }) {
  const { guest, status, arrival, departure, expectedArrivalMinutes, partySize } = reservation;
  const { received, due } = depositSummary(reservation);
  const balance = remainingBalance(reservation);
  const paid = amountReceived(reservation);
  const stayNights = nights(reservation);
  const stayLength = `${stayNights} ${stayNights === 1 ? 'night' : 'nights'} · ${partySize} ${partySize === 1 ? 'guest' : 'guests'}`;
  const stayEvent = reservation.checkedOutAt ?? reservation.checkedInAt;
  const paymentStatus = balance === null ? 'not-applicable' : balance === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

  return (
    <Card.Content className={styles.detailsContent}>
      <div className={`${styles.detailsGroup} ${styles.stayOverview}`}>
        <div className={styles.detailsGroupHeader}>
          <h3>Stay</h3>
          <p className={styles.detailsMuted}>{stayLength}</p>
        </div>
        <dl className={styles.detailFields}>
          <div><dt>Check-in</dt><dd className={styles.stayDate}><time dateTime={arrival}>{formatDate(arrival)}</time></dd></div>
          <div><dt>Check-out</dt><dd className={styles.stayDate}><time dateTime={departure}>{formatDate(departure)}</time></dd></div>
          {expectedArrivalMinutes !== undefined ? (
            <div className={styles.expectedArrival}><dt>Expected arrival</dt><dd>{formatArrivalTime(expectedArrivalMinutes)}</dd></div>
          ) : null}
          {status === 'pending' && reservation.holdUntil ? (
            <div className={styles.expectedArrival}>
              <dt>Hold expires</dt><dd><time dateTime={reservation.holdUntil}>{formatStayEvent(reservation.holdUntil)}</time></dd>
            </div>
          ) : null}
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

      <div className={styles.detailsGroup}>
        <h3>Rooms</h3>
        {reservation.wholeResort ? (
          <p>{wholeResortLabel} · {reservation.units.length} {reservation.units.length === 1 ? 'unit' : 'units'} reserved</p>
        ) : (
          <ul>
            {accommodationGroups(reservation.units).map(({ id, name, count }) => (
              <li key={id}>{count} × {name}</li>
            ))}
          </ul>
        )}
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
        <dl className={styles.detailsTotals}>
          <div><dt>Stay total</dt><dd>{formatMoney(reservation.total)}</dd></div>
          <div><dt>Deposit received</dt><dd>{formatMoney(received)}</dd></div>
          <div>
            <dt>Deposit due</dt>
            <dd className={due ? styles.dueAmount : undefined}>{due === null ? 'Not applicable' : formatMoney(due)}</dd>
          </div>
          <div className={styles.balanceTotal}>
            <dt>Balance due</dt>
            <dd className={balance ? styles.dueAmount : undefined}>{balance === null ? 'Not applicable' : formatMoney(balance)}</dd>
          </div>
        </dl>
      </div>
    </Card.Content>
  );
}

export function ReservationDetails({ reservation, propertyDate, panelRef, onEdit, onStayAction, onPayment, onException }: {
  reservation?: Reservation;
  propertyDate: string;
  panelRef: Ref<HTMLDivElement>;
} & ReservationActions) {
  return (
    <div className={`${styles.reservationPanel} ${styles.scrollTarget}`} ref={panelRef} tabIndex={-1}
      role="region" aria-labelledby="reservation-details-heading">
      {reservation ? (
        <ReservationActionBar reservation={reservation} propertyDate={propertyDate} onEdit={onEdit}
          onStayAction={onStayAction} onPayment={onPayment} onException={onException} />
      ) : null}
      <Card className={`${layout.tile} ${styles.raisedCard} ${styles.detailsCard}`}>
        <span className={layout.panelSurface} aria-hidden="true" />
        <Card.Header className={styles.detailsHeader}>
          <h2 id="reservation-details-heading">Reservation details</h2>
        </Card.Header>
        {reservation ? (
          <>
            <ReservationSummary reservation={reservation} />
            <Card.Footer className={styles.detailsBack}>
              <Link href="#booking-register-heading">Back to booking register</Link>
            </Card.Footer>
          </>
        ) : (
          <Card.Content className={styles.cardEmpty}>
            <Image src={doorway} alt="" className={styles.detailsArt} unoptimized />
            <p className={styles.detailsEmptyTitle}>No reservation selected</p>
            <Card.Description>Select a reservation to view its details.</Card.Description>
          </Card.Content>
        )}
      </Card>
    </div>
  );
}
