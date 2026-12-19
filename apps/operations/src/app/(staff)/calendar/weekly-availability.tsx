'use client';

import { StaffLink as Link } from '../staff-route';
import { EmptyState } from '../../../components/empty-state';
import { useStaffPermissions } from '../../../lib/staff-permissions-context';
import { StaffIcon } from '../staff-icon';
import { Button, buttonVariants } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { useState, useLayoutEffect, useMemo, useRef } from 'react';
import { useStore } from 'zustand';
import { activeUnits, type AccommodationType, bookingLabels, compactAccommodationName, scheduleLabel, formatDate } from '../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import layout from '../staff-page.module.css';
import { availableStaffPanelHeight } from '../staff-viewport';
import { calendarInventory, allAccommodations, categoryFilters, daysInWeek, weeklyAvailability, type BookingBar, type CalendarBookingFilter } from './availability-data';
import { DailyAvailability } from './daily-availability';
import { CalendarControls } from './calendar-controls';
import styles from './calendar-layout.module.css';

const weekdayFormat = new Intl.DateTimeFormat('en-PH', { weekday: 'short', timeZone: 'UTC' });
function ReservationBar({ booking, accommodation, selected, onSelect }: {
  booking: BookingBar;
  accommodation: string;
  selected: boolean;
  onSelect?(reference: string, moveFocus: boolean): void;
}) {
  const { reservation, units, firstNight, checkout, continuesBefore, continuesAfter, lane } = booking;
  const { guest, reference, status, arrival, departure } = reservation;
  const statusLabel = bookingLabels[status];
  const unitLabel = `${units} ${units === 1 ? 'unit' : 'units'}`;
  const arrivalLabel = formatDate(arrival);
  const departureLabel = formatDate(departure);
  const stayLabel = `${statusLabel}, ${accommodation}, ${unitLabel}, ${arrivalLabel} to ${departureLabel}, ${scheduleLabel(reservation)}`;
  const position = { gridColumn: `${firstNight + 1} / ${checkout + 1}`, gridRow: lane + 1 };

  if (!onSelect) {
    return (
      <span className={`${styles.booking} ${styles.bookingStatic}`} style={position} data-status={status}
        data-before={continuesBefore || undefined} data-after={continuesAfter || undefined}>
        <span aria-hidden="true" className={styles.guest}>Reserved</span>
        <span className="sr-only">{stayLabel}</span>
      </span>
    );
  }

  return (
    <Button variant="ghost" size="sm" className={styles.booking} data-status={status}
      data-before={continuesBefore || undefined} data-after={continuesAfter || undefined}
      data-booking-reference={reference}
      style={position}
      aria-expanded={selected}
      aria-controls={selected ? 'reservation-details' : undefined}
      aria-label={`${guest.name}, ${stayLabel}`}
      onPress={({ pointerType }) => onSelect(reference, pointerType === 'keyboard' || pointerType === 'virtual')}>
      {continuesBefore ? <span aria-hidden="true">‹</span> : null}
      <span className={styles.guest} title={stayLabel}>{guest.name}</span>
      {units > 1 ? <span className={styles.quantity} aria-hidden="true">×{units}</span> : null}
      {continuesAfter ? <span aria-hidden="true">›</span> : null}
    </Button>
  );
}

export function WeeklyAvailability({ propertyDate, weekStart, day, accommodation, onDateChange, onAccommodationChange, selectedReference, onSelect, onFindBooking, bookingFilter, onClearBookingFilter }: {
  propertyDate: string;
  weekStart: string;
  accommodation: string;
  day?: string;
  onDateChange(date: string, daily: boolean): void;
  onAccommodationChange(value: string): void;
  selectedReference: string | null;
  onSelect?(reference: string, moveFocus: boolean): void;
  onFindBooking?(reference: string): void;
  bookingFilter?: CalendarBookingFilter;
  onClearBookingFilter(): void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const canViewRooms = useStaffPermissions().includes('accommodations.view');
  const { enabled, workspace } = useReservationPreview();
  const original = useStore(workspace, (state) => state.reservations);
  const policy = useStore(workspace, state => state.policy);
  const rooms = useStore(workspace, (state) => state.rooms);
  const [expanded, expand] = useState<string[]>([]);
  const inventory = useMemo(() => {
    const category = categoryFilters(policy, rooms).find(({ id }) => id === accommodation);
    return calendarInventory(rooms.filter(type => accommodation === allAccommodations.id ||
      activeUnits(type).some(u => accommodation === "unit:" + u.id) ||
      (category ? category.matches(type.id) : type.id === accommodation)), original, expanded, accommodation);
  }, [accommodation, policy, rooms, original, expanded]);
  const { rooms: matchingRooms, reservations, parents } = inventory;
  function heading(type: AccommodationType, timedOnly = false) {
    const parent = parents.get(type.id);
    const room = parent ?? type;
    const name = compactAccommodationName(type.name);
    const typeName = compactAccommodationName(room.name);
    const filtered = accommodation.startsWith('unit:');
    const caption = parent ? typeName : type.capacity === 1 ? '1 unit' : type.capacity + ' units';
    return <span className={styles.unitHeading}>
      <span className={styles.unitLabel}>{name}</span>
      <small>{caption}{timedOnly && ' · Timed visits only'}</small>
      {room.physical && !filtered && (
        <Button isIconOnly size="sm" variant="secondary" className={styles.unitToggle}
          aria-label={parent ? 'Collapse ' + typeName + ' · ' + name : 'Expand ' + typeName}
          aria-expanded={!!parent}
          onPress={() => expand(ids => parent ? ids.filter(id => id !== room.id) : [...ids, room.id])}>
          <StaffIcon name="next" />
        </Button>
      )}
    </span>;
  }
  const { dates, rows } = useMemo(() => day ? { dates: [], rows: [] }
    : weeklyAvailability(weekStart, reservations, bookingFilter, matchingRooms),
    [day, weekStart, reservations, bookingFilter, matchingRooms]);
  const visibleRows = rows.filter(({ bookings }) => !bookingFilter || bookings.length);
  const showingStay = bookingFilter?.kind === 'stay';

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const fitCard = () => card.style.setProperty('--calendar-min-height', `${availableStaffPanelHeight(card)}px`);
    const observer = new ResizeObserver(fitCard);
    observer.observe(card);
    window.addEventListener('resize', fitCard);
    fitCard();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fitCard);
    };
  }, []);

  function highlight(target?: EventTarget | null) {
    const reference = target instanceof Element ? target.closest<HTMLElement>('[data-booking-reference]')?.dataset.bookingReference : null;
    cardRef.current?.querySelectorAll<HTMLElement>('[data-booking-reference]').forEach(el => {
      el.toggleAttribute('data-related', el.dataset.bookingReference === reference);
    });
  }

  return (
    <Card ref={cardRef} className={styles.availability} onMouseOver={e => highlight(e.target)} onMouseLeave={() => highlight()}
      onFocus={e => highlight(e.target)} onBlur={() => highlight()}>
      <span className={layout.panelSurface} aria-hidden="true" />
      <div className={styles.toolbar}>
        <h2 id="weekly-availability-heading" tabIndex={-1}>{day ? 'Daily availability' : 'Weekly availability'}</h2>
        {bookingFilter ? (
          <div className={styles.bookingFilter}>
            <span role="status">{showingStay
              ? `${bookingFilter.booking.guest.name} · ${bookingFilter.booking.reference}`
              : `Bookings for ${bookingFilter.booking.guest.name}`}</span>
            <Button size="sm" variant="ghost" aria-label={showingStay ? 'Clear stay filter' : 'Clear guest filter'} onPress={onClearBookingFilter}>Clear</Button>
          </div>
        ) : null}
      </div>

      {enabled && !rooms.length ? (
        <EmptyState scene="rooms" title="No spaces yet"
          description="Weekly availability will appear here once a room or facility is added.">
          {canViewRooms && (
            <Link className={buttonVariants({ variant: 'primary' })} href="/accommodations">
              <StaffIcon name="rooms" />View spaces
            </Link>
          )}
        </EmptyState>
      ) : enabled ? (
        <>
          <CalendarControls weekStart={weekStart} propertyDate={propertyDate} accommodation={accommodation}
            day={day} onDateChange={onDateChange} onAccommodationChange={onAccommodationChange}
            bookingLookup={onFindBooking ? { reservations: original, onSelect: onFindBooking } : undefined} />
          {day ? <DailyAvailability heading={heading} date={day} today={day === propertyDate} rooms={matchingRooms}
            reservations={reservations} filter={bookingFilter} selectedReference={selectedReference} onSelect={onSelect} /> :
          <div className={styles.scroll} data-panel-reveal role="region" aria-labelledby="weekly-availability-heading" tabIndex={0}>
            <table className={styles.timeline} aria-label="Nightly availability by accommodation">
              <colgroup><col className={styles.accommodationColumn} /><col span={daysInWeek} /></colgroup>
              <thead>
                <tr>
                  <th scope="col" className={styles.accommodationHeading}>Accommodation</th>
                  {dates.map((date) => (
                    <th scope="col" key={date} className={styles.dateHeading}>
                      <Button variant="ghost" className={styles.dateButton} aria-label={'View day ' + formatDate(date)}
                        onPress={() => onDateChange(date, true)}>
                        <time dateTime={date} aria-current={date === propertyDate ? 'date' : undefined}>
                          <span>{weekdayFormat.format(new Date(date))}</span>
                          <strong>{Number(date.slice(-2))}</strong>
                        </time>
                      </Button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.length === 0 ? (
                  <tr><td colSpan={daysInWeek + 1}><p className={styles.emptyWeek} role="status">No matching bookings this week.</p></td></tr>
                ) : null}
                {visibleRows.map(({ type, bookings, availability, timedOnly, soldOut, closures }) => {
                  const accommodation = compactAccommodationName(type.name);
                  return (
                    <tr key={type.id}>
                      <th className={styles.accommodation} scope="row">
                        {heading(type, timedOnly)}
                      </th>
                      <td className={styles.track} colSpan={daysInWeek}>
                        <ul className={styles.nightGuides} role="list" aria-label={`${accommodation} nightly availability`}>
                          {dates.map((date, index) => {
                            const units = availability[index];
                            const closure = closures.find(({ start, end }) => start <= index && index < end);
                            const label = closure?.blocked === type.capacity ? formatDate(date) + ' - Closed' : timedOnly ? 'Timed visits only' : `${formatDate(date)} · ${units === 0 ? 'No overnight availability' : `${units} available`}`;
                            return (
                              <li key={date} title={label}>
                                <span className={styles.visuallyHidden}>{label}</span>
                              </li>
                            );
                          })}
                        </ul>
                        <div className={styles.bars}>
                          {bookings.map((booking) => (
                            <ReservationBar key={booking.reservation.reference} booking={booking} accommodation={accommodation}
                              selected={booking.reservation.reference === selectedReference} onSelect={onSelect} />
                          ))}
                        </div>
                        {!bookingFilter && closures.length > 0 ? (
                          <div className={styles.soldOutBands}>
                            {closures.map(({ start, end, blocked, partial, label }) => (
                              <span key={start} title={label} aria-label={label} className={styles.closureBand}
                                style={{ gridColumn: `${start + 1} / ${end + 1}` }}>
                                {blocked === type.capacity ? 'Closed' : partial ? 'Timed block' : blocked + ' blocked'}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {!showingStay && soldOut.length > 0 ? (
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
          </div>}
          <footer className={styles.footer} data-panel-reveal>
            <ul className={styles.legend} aria-label="Calendar legend">
              <li><span className={styles.legendBooking} data-status="confirmed" aria-hidden="true" />Confirmed</li>
              <li><span className={styles.legendBooking} data-status="pending" aria-hidden="true" />Pending</li>
              {day && <>
                <li><span className={styles.cleaningKey} aria-hidden="true" />Cleaning</li>
                <li><span className={styles.blockKey} aria-hidden="true" />Blocked</li>
                {day === propertyDate && <li><span className={styles.nowKey} aria-hidden="true" />Now</li>}
              </>}
            </ul>
            <p>Preview data</p>
          </footer>
        </>
      ) : <p className={styles.empty}>Live availability isn’t connected yet.</p>}
    </Card>
  );
}
