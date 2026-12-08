'use client';

import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Popover } from '@heroui/react/popover';
import { useMemo, useState } from 'react';
import { useStore } from 'zustand';
import { bookingLabels, compactAccommodationName, formatDate, wholeResortLabel } from '../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import layout from '../staff-page.module.css';
import { useStaffPanelMotion } from '../use-staff-panel-motion';
import { allAccommodations, categoryFilters, daysInWeek, weekBeginning, weeklyAvailability, type BookingBar } from './availability-data';
import { CalendarControls } from './calendar-controls';
import styles from './calendar-layout.module.css';

const weekdayFormat = new Intl.DateTimeFormat('en-PH', { weekday: 'short', timeZone: 'UTC' });

function ReservationBar({ booking, accommodation }: { booking: BookingBar; accommodation: string }) {
  const { reservation, units, firstNight, checkout, continuesBefore, continuesAfter, lane } = booking;
  const { guest, reference, status, arrival, departure } = reservation;
  const statusLabel = bookingLabels[status];
  const unitLabel = `${units} ${units === 1 ? 'unit' : 'units'}`;
  const arrivalLabel = formatDate(arrival);
  const departureLabel = formatDate(departure);

  return (
    <Popover>
      <Button variant="ghost" size="sm" className={styles.booking} data-status={status}
        data-before={continuesBefore || undefined} data-after={continuesAfter || undefined}
        style={{ gridColumn: `${firstNight + 1} / ${checkout + 1}`, gridRow: lane + 1 }}
        aria-label={`${guest.name}, ${statusLabel}, ${accommodation}, ${unitLabel}, ${arrivalLabel} to ${departureLabel}`}>
        {continuesBefore ? <span aria-hidden="true">‹</span> : null}
        <span className={styles.guest}>{guest.name}</span>
        {units > 1 ? <span className={styles.quantity} aria-hidden="true">×{units}</span> : null}
        {continuesAfter ? <span aria-hidden="true">›</span> : null}
      </Button>
      <Popover.Content placement="bottom start">
        <Popover.Dialog aria-label={`${guest.name} reservation`} className={styles.bookingDetails}>
          <p className={styles.reference}>{reference} · {statusLabel}</p>
          <h3>{guest.name}</h3>
          <p>{reservation.wholeResort ? wholeResortLabel : `${accommodation} · ${unitLabel}`}</p>
          <dl>
            <div><dt>Check-in</dt><dd>{arrivalLabel}</dd></div>
            <div><dt>Check-out</dt><dd>{departureLabel}</dd></div>
          </dl>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

export function WeeklyAvailability({ propertyDate }: { propertyDate: string }) {
  const { enabled, workspace } = useReservationPreview();
  const reservations = useStore(workspace, (state) => state.reservations);
  const [weekStart, setWeekStart] = useState(() => weekBeginning(propertyDate));
  const [selectedAccommodation, setSelectedAccommodation] = useState(allAccommodations.id);
  const { containerRef, capturePanels } = useStaffPanelMotion();
  const { dates, rows } = useMemo(() => weeklyAvailability(weekStart, reservations), [weekStart, reservations]);
  const category = categoryFilters.find(({ id }) => id === selectedAccommodation);
  const visibleRows = selectedAccommodation === allAccommodations.id ? rows : rows.filter(({ type }) =>
    category ? category.typeIds.has(type.id) : type.id === selectedAccommodation);
  function changeAccommodation(accommodation: string) {
    if (accommodation === selectedAccommodation) return;
    capturePanels();
    setSelectedAccommodation(accommodation);
  }

  return (
    <>
      {enabled ? (
        <CalendarControls weekStart={weekStart} propertyDate={propertyDate} accommodation={selectedAccommodation}
          onWeekChange={setWeekStart} onAccommodationChange={changeAccommodation} />
      ) : null}
      <Card ref={containerRef} className={styles.availability}>
        <span className={layout.panelSurface} aria-hidden="true" />
        <div className={styles.toolbar}>
          <h2 id="weekly-availability-heading">Weekly availability</h2>
        </div>

        {enabled ? (
          <>
            <div className={styles.scroll} data-panel-reveal role="region" aria-labelledby="weekly-availability-heading" tabIndex={0}>
              <table className={styles.timeline} aria-label="Nightly availability by accommodation">
                <colgroup><col className={styles.accommodationColumn} /><col span={daysInWeek} /></colgroup>
                <thead>
                  <tr>
                    <th scope="col" className={styles.accommodationHeading}>Accommodation</th>
                    {dates.map((date) => (
                      <th scope="col" key={date}>
                        <time dateTime={date} aria-current={date === propertyDate ? 'date' : undefined}>
                          <span>{weekdayFormat.format(new Date(date))}</span>
                          <strong>{Number(date.slice(-2))}</strong>
                        </time>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map(({ type, bookings, availability, soldOut }) => {
                    const accommodation = compactAccommodationName(type.name);
                    return (
                      <tr key={type.id}>
                        <th className={styles.accommodation} scope="row">
                          {accommodation}
                          {type.capacity > 1 ? <span>{type.capacity} units</span> : null}
                        </th>
                        <td className={styles.track} colSpan={daysInWeek}>
                          <ul className={styles.nightGuides} role="list" aria-label={`${accommodation} nightly availability`}>
                            {dates.map((date, index) => {
                              const units = availability[index];
                              const label = `${formatDate(date)} · ${units === 0 ? 'Sold out' : `${units} available`}`;
                              return (
                                <li key={date} title={label}>
                                  <span className={styles.visuallyHidden}>{label}</span>
                                </li>
                              );
                            })}
                          </ul>
                          <div className={styles.bars}>
                            {bookings.map((booking) => (
                              <ReservationBar key={booking.reservation.reference} booking={booking} accommodation={accommodation} />
                            ))}
                          </div>
                          {soldOut.length > 0 ? (
                            <div className={styles.soldOutBands} aria-hidden="true">
                              {soldOut.map(({ start, end }) => (
                                <span key={start} className={styles.soldOutBand}
                                  style={{ gridColumn: `${start + 1} / ${end + 1}` }}>Sold out</span>
                              ))}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <footer className={styles.footer} data-panel-reveal>
              <ul className={styles.legend} aria-label="Calendar legend">
                <li><span className={styles.legendBooking} data-status="confirmed" aria-hidden="true" />Confirmed</li>
                <li><span className={styles.legendBooking} data-status="pending" aria-hidden="true" />Pending</li>
              </ul>
              <p>Preview data</p>
            </footer>
          </>
        ) : <p className={styles.empty}>Live availability isn’t connected yet.</p>}
      </Card>
    </>
  );
}
