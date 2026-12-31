'use client';

import { Payments } from './payments';
import { RequestQueue } from './request-queue';
import { useMobile } from '../use-mobile';
import { useRecordNavigation, RecordView } from '../mobile-records';
import { buttonVariants } from '@heroui/react/button';
import { Tabs } from '@heroui/react/tabs';
import { useStaffRoute } from '../staff-route';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { addDays, isClosedBooking, type Reservation, type ReservationException } from '../../../features/reservations/preview-data';
import { toRegisterEntry, type RegisterView } from '../../../features/reservations/register-data';
import { ReservationOperation } from '../../../features/reservations/reservation-operation';
import { canPerformReservationAction } from '../../../features/reservations/reservation-permissions';
import { NewReservationButton, useReservationPreview } from '../../../features/reservations/reservation-preview';
import { useStaffPermissions } from '../../../lib/staff-permissions-context';
import { allAccommodations, categoryFilters, daysInWeek, matchesCalendarBooking, weekBeginning, type CalendarBookingFilter } from '../calendar/availability-data';
import { WeeklyAvailability } from '../calendar/weekly-availability';
import { useStaffPanelMotion } from '../use-staff-panel-motion';
import { BookingRegister, type QueueAction } from './booking-register';
import { ReservationActivity } from './reservation-activity';
import { ReservationDetails } from './reservation-details';
import { emptyFilters, hasReservationFilters, type ReservationFilterValues } from './reservation-filters';
import styles from './reservations-layout.module.css';

type Operation = { action: QueueAction | ReservationException; reference: string; fromQueue: boolean };

export function ReservationsBoard({ propertyDate, initialReference }: { propertyDate: string; initialReference?: string }) {
  const mobile = useMobile();
  const { params: searchParams, update } = useStaffRoute();
  const { openRecord, closeRecord } = useRecordNavigation('reference');
  const permissions = useStaffPermissions();
  const canViewRegister = permissions.includes('reservations.view');
  const canViewCalendar = permissions.includes('calendar.view');
  const showCalendar = canViewCalendar && (!canViewRegister || searchParams.get('view') === 'calendar');
  const activeTab = canViewRegister && searchParams.get('view')==='payments' ? 'payments' : canViewRegister && searchParams.get('view')==='requests' ? 'requests' : showCalendar ? 'calendar' : 'register';
  const { enabled, canCreate, workspace, dismissSaveNotice, showSaveNotice } = useReservationPreview();
  const reservations = useStore(workspace, (state) => state.reservations);
  const policy = useStore(workspace, state => state.policy);
  const rooms = useStore(workspace, (state) => state.rooms);
  const hasRooms = rooms.length > 0;
  const entries = useMemo(() => reservations.map(r => toRegisterEntry(r, rooms)), [reservations, rooms]);
  const [filters, setFilters] = useState<ReservationFilterValues>(() => {
    const filter = searchParams.get('filter');
    if (filter === 'deposits') return { ...emptyFilters, depositStatus: 'due' };
    if (filter === 'arrival' || filter === 'departure' || filter === 'overdue') return { ...emptyFilters, period: filter };
    return emptyFilters;
  });
  const [view, setView] = useState<RegisterView>('all');
  const [currentPage, setCurrentPage] = useState<number>();
  const [day, setDay] = useState<string>();
  const [requestedWeek, setWeekStart] = useState<string>();
  const [openingReference, setOpeningReference] = useState(initialReference);
  const initialBooking = !requestedWeek && openingReference ? reservations.find(({ reference }) => reference === openingReference) : undefined;
  const weekStart = requestedWeek ?? weekBeginning(initialBooking && !isClosedBooking(initialBooking.status) ? initialBooking.arrival : propertyDate);
  const [accommodation, setAccommodation] = useState(allAccommodations.id);
  const [desktopReference, setSelectedReference] = useState<string | null>(initialReference ?? null);
  const selectedReference = mobile ? searchParams.get('reference') : desktopReference;
  const [calendarFilter, setCalendarFilter] = useState<{ kind: CalendarBookingFilter['kind']; reference: string }>();
  const filterBooking = canViewRegister && calendarFilter ? reservations.find(({ reference }) => reference === calendarFilter.reference) : undefined;
  const bookingFilter = calendarFilter && filterBooking ? { kind: calendarFilter.kind, booking: filterBooking } : undefined;
  const [calendarTarget, setCalendarTarget] = useState<{ reference: string }>();
  const [editingReservation, setEditingReservation] = useState<Reservation>();
  const [operation, setOperation] = useState<Operation>();
  const detailsPanel = useRef<HTMLDivElement>(null);
  const { containerRef: boardRef, capturePanels } = useStaffPanelMotion();
  const selectedReservation = canViewRegister ? reservations.find(({ reference }) => reference === selectedReference) : undefined;
  const operationReservation = reservations.find(({ reference }) => reference === operation?.reference);
  // A tab switch clears the URL reference. Keep the calendar target and week
  // mounted, but still handle a new deep link while the board is open.
  if (openingReference !== initialReference) {
    setOpeningReference(initialReference);
    if (!mobile && initialReference) {
      setSelectedReference(initialReference);
      setWeekStart(undefined);
      setDay(undefined);
      setCalendarFilter(undefined);
      setAccommodation(allAccommodations.id);
    }
  }

  const browsingHeading = showCalendar ? 'weekly-availability-heading' : 'booking-register-heading';

  useEffect(() => {
    if (!showCalendar || !calendarTarget) return;

    const frame = requestAnimationFrame(() => {
      const bar = boardRef.current?.querySelector<HTMLButtonElement>(`[data-booking-reference="${CSS.escape(calendarTarget.reference)}"]`);
      bar?.focus({ preventScroll: true });
      bar?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      setCalendarTarget(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [boardRef, calendarTarget, showCalendar]);

  function revealCalendarBooking({ arrival, departure, units, wholeResort, reference }: Reservation, focus: boolean) {
    if (day) setDay(arrival);
    if (focus || openingReference || departure <= weekStart || arrival >= addDays(weekStart, daysInWeek)) setWeekStart(weekBeginning(arrival));

    const category = categoryFilters(policy, rooms).find(({ id }) => id === accommodation);
    if (!wholeResort && accommodation !== allAccommodations.id &&
      !units.every(({ type }) => category ? category.matches(type) : type === accommodation)) {
      setAccommodation(allAccommodations.id);
    }
    if (focus) setCalendarTarget({ reference });
  }

  function changeTab(tab: 'register' | 'calendar' | 'requests' | 'payments', showStayOnly = false) {
    if (tab === activeTab) return;

    if (tab === 'calendar' && selectedReservation && !isClosedBooking(selectedReservation.status)) {
      if (showStayOnly) {
        setCalendarFilter({ kind: 'stay', reference: selectedReservation.reference });
        setAccommodation(allAccommodations.id);
      } else if (bookingFilter && !matchesCalendarBooking(bookingFilter, selectedReservation)) {
        setCalendarFilter(undefined);
      }
      revealCalendarBooking(selectedReservation, showStayOnly);
    }
    if (tab === 'register' && selectedReservation) setCurrentPage(undefined);

    const next = new URLSearchParams(searchParams);
    if (tab !== 'register') next.set('view', tab);
    else next.delete('view');
    next.delete('reference');
    update(next, 'push');
  }

  function changeCalendarDate(date: string, daily: boolean) {
    const week = weekBeginning(date);
    const nextDay = daily ? date : undefined;
    if (week === weekStart && day === nextDay) return;
    setDay(nextDay);
    setSelectedReference(null);
    setWeekStart(week);
  }

  function changeAccommodation(next: string) {
    if (next === accommodation) return;
    capturePanels();
    setSelectedReference(null);
    setAccommodation(next);
  }

  function changePage(page: number) {
    setCurrentPage(page);
    setSelectedReference(null);
  }

  function changeFilters(nextFilters: ReservationFilterValues) {
    setFilters(nextFilters);
    changePage(1);
  }

  function changeView(next: RegisterView) {
    setView(next);
    changeFilters({ ...emptyFilters, search: filters.search });
  }

  function selectReservation(reference: string | null, moveFocus = false) {
    if (mobile) {
      if (reference) openRecord(reference);
      return;
    }
    if (reference && reference !== selectedReference) capturePanels();
    setSelectedReference(reference);
    if (!reference) return;

    requestAnimationFrame(() => {
      const panel = detailsPanel.current;
      if (!panel) return;
      const stacked = getComputedStyle(panel).getPropertyValue('--reservations-stacked').trim() === '1';
      if (!stacked && !moveFocus) return;
      panel.focus({ preventScroll: true });
      if (stacked) panel.scrollIntoView({ block: 'start' });
    });
  }

  function prepareRegisterForCalendarSelection(reference: string) {
    if (reference !== selectedReference) {
      setFilters(emptyFilters);
      setView('all');
      setCurrentPage(undefined);
    }
  }

  function selectCalendarReservation(reference: string, moveFocus: boolean) {
    prepareRegisterForCalendarSelection(reference);
    selectReservation(reference, moveFocus);
  }

  function findCalendarBooking(reference: string) {
    const booking = reservations.find((item) => item.reference === reference);
    if (!booking || isClosedBooking(booking.status)) return;

    prepareRegisterForCalendarSelection(reference);
    capturePanels();
    setSelectedReference(reference);
    setCalendarFilter({ kind: 'guest', reference });
    setAccommodation(allAccommodations.id);
    revealCalendarBooking(booking, true);
  }

  function clearCalendarBookingFilter() {
    capturePanels();
    setCalendarFilter(undefined);
  }

  function closeDetails() {
    if (mobile) return closeRecord();
    setSelectedReference(null);
    requestAnimationFrame(() => {
      const heading = document.getElementById(browsingHeading);
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'nearest' });
    });
  }

  function editSelectedReservation() {
    if (!canPerformReservationAction(permissions, 'edit')) return;
    dismissSaveNotice();
    setEditingReservation(selectedReservation);
  }

  function openOperation(action: Operation['action']) {
    if (!selectedReservation || !canPerformReservationAction(permissions, action)) return;
    dismissSaveNotice();
    setOperation({ action, reference: selectedReservation.reference, fromQueue: false });
  }

  function openQueueOperation(reference: string, action: QueueAction) {
    if (!canPerformReservationAction(permissions, action)) return;
    if (reference !== selectedReference) capturePanels();
    setSelectedReference(reference);
    dismissSaveNotice();
    setOperation({ action, reference, fromQueue: true });
  }

  async function saveOperation(change: () => Promise<string | undefined>, notice: string, onSuccess: () => void) {
    const discardMotion = capturePanels();
    const problem = await change();
    if (problem) {
      discardMotion();
      return problem;
    }

    onSuccess();
    showSaveNotice(notice);
  }

  function finishOperation() {
    setOperation(undefined);
    requestAnimationFrame(() => {
      const target = operation?.fromQueue ? document.getElementById('booking-register-heading') : detailsPanel.current;
      target?.focus({ preventScroll: true });
    });
  }

  const emptyRegister = enabled && !entries.length && !hasReservationFilters(filters);
  const board = (
    <div ref={boardRef} className={styles.board} data-has-selection={Boolean(selectedReservation) || undefined}>
      {showCalendar ? (
        <WeeklyAvailability propertyDate={propertyDate} weekStart={weekStart} accommodation={accommodation}
          day={day} onDateChange={changeCalendarDate} onAccommodationChange={changeAccommodation}
          selectedReference={selectedReservation?.reference ?? null} onSelect={canViewRegister ? selectCalendarReservation : undefined}
          onFindBooking={canViewRegister ? findCalendarBooking : undefined}
          bookingFilter={bookingFilter} onClearBookingFilter={clearCalendarBookingFilter} />
      ) : (
        <BookingRegister entries={entries} showSamples={enabled} showEmptyState={emptyRegister} filters={filters} propertyDate={propertyDate}
          view={view} onViewChange={changeView} onFiltersChange={changeFilters} onQueueAction={openQueueOperation}
          currentPage={currentPage} onPageChange={changePage}
          selectedReference={selectedReservation?.reference ?? null} onSelectionChange={selectReservation} />
      )}
      {mobile && searchParams.has('reference') && !selectedReservation && <p role="status">Reservation unavailable.</p>}
      {selectedReservation ? (
        <RecordView label="Reservation details" close={closeDetails}>
          <div className={styles.related}>
            <ReservationDetails reservation={selectedReservation} propertyDate={propertyDate} panelRef={detailsPanel}
              onClose={closeDetails} onEdit={editSelectedReservation} onStayAction={openOperation}
              onPayment={() => openOperation('payment')} onException={openOperation}
              onViewCalendar={!showCalendar && canViewCalendar && !isClosedBooking(selectedReservation.status) ? () => changeTab('calendar', true) : undefined}
              backHref={`#${browsingHeading}`} backLabel={showCalendar ? 'Back to calendar' : 'Back to booking register'} />
            <ReservationActivity reservation={selectedReservation} />
          </div>
        </RecordView>
      ) : null}
      {editingReservation ? (
        <ReservationOperation action="edit" reservation={editingReservation} propertyDate={propertyDate} reservations={reservations}
          onClose={() => setEditingReservation(undefined)}
          commit={(change, notice) => saveOperation(change, notice, () => setEditingReservation(undefined))} />
      ) : null}
      {operation && operationReservation ? (
        <ReservationOperation action={operation.action} reservation={operationReservation} propertyDate={propertyDate}
          reservations={reservations} onClose={() => setOperation(undefined)}
          commit={(change, notice) => saveOperation(change, notice, finishOperation)} />
      ) : null}
    </div>
  );

  const calendarCreate = canViewCalendar && (!enabled || hasRooms);
  const reserveAction = canCreate && (calendarCreate || !emptyRegister);
  const showCreate = canCreate && activeTab !== 'requests' && activeTab !== 'payments' && (showCalendar ? calendarCreate : !emptyRegister);
  const createAction = showCreate ? <NewReservationButton className={styles.moduleAction} /> : null;

  if (!canViewRegister) {
    if (!createAction) return board;
    return (
      <div>
        <div className={styles.moduleToolbar}>{createAction}</div>
        {board}
      </div>
    );
  }

  return (
    <Tabs className={styles.moduleTabs} variant="secondary" selectedKey={activeTab} onSelectionChange={(key) => {
      if (key === 'register' || key === 'calendar' || key === 'requests' || key === 'payments') changeTab(key);
    }}>
      <div className={styles.moduleToolbar}>
        <Tabs.List aria-label="Reservations views" className={styles.moduleTabList}>
          <Tabs.Tab id="register" className={styles.moduleTab}>Register</Tabs.Tab>
          {canViewCalendar && <Tabs.Tab id="calendar" className={styles.moduleTab}>Calendar</Tabs.Tab>}
          <Tabs.Tab id="requests" className={styles.moduleTab}>Requests ({reservations.reduce((n,r)=>n+(r.requests?.filter(q=>q.status==='pending'||q.status==='payment_review'||(q.desk && q.status==='paying')).length ?? 0),0)})</Tabs.Tab>
          <Tabs.Tab id="payments" className={styles.moduleTab}>Payments</Tabs.Tab>
        </Tabs.List>
        {createAction ?? (reserveAction && activeTab!=='payments' && (
          <div className={styles.moduleAction} aria-hidden="true">
            <span className={buttonVariants({ className: styles.actionSpace })} />
          </div>
        ))}
      </div>
      <Tabs.Panel id={activeTab} className={styles.moduleTabPanel}>{activeTab==='payments'?<Payments today={propertyDate}/>:activeTab==='requests'?<RequestQueue/>:board}</Tabs.Panel>
    </Tabs>
  );
}
