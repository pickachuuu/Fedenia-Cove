import { useMobile } from '../use-mobile';
import { MobileSort } from '../staff-table-filters';
import list from '../mobile-records.module.css';
import { EmptyState } from '../../../components/empty-state';
import { NewReservationButton } from '../../../features/reservations/reservation-preview';
import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Chip } from '@heroui/react/chip';
import { StaffTableFooter } from '../staff-table-footer';
import { Table } from '@heroui/react/table';
import { Tabs } from '@heroui/react/tabs';
import tabs from '../staff-view-tabs.module.css';
import { useState, type ComponentProps, type CSSProperties } from 'react';
import { formatArrivalTime, scheduleLabel, isClosedBooking, bookingSourceLabels, formatDate, formatMoney, includesNight, type StayAction } from '../../../features/reservations/preview-data';
import { matchesBooking, inRegisterView, isOverdue, registerViews, type RegisterEntry, type RegisterView } from '../../../features/reservations/register-data';
import { canPerformReservationAction } from '../../../features/reservations/reservation-permissions';
import type { StaffPermission } from '../../../lib/staff-permissions';
import { useStaffPermissions } from '../../../lib/staff-permissions-context';
import layout from '../staff-page.module.css';
import styles from './booking-register.module.css';
import { BookingStatusChip } from './booking-status-chip';
import { ReservationActionButton } from './reservation-action-button';
import { ReservationFilters, type ReservationFilterValues } from './reservation-filters';
import board from './reservations-layout.module.css';
import { useRegisterHeight } from './use-register-height';

type RegisterSort = NonNullable<ComponentProps<typeof Table.Content>['sortDescriptor']>;
export type QueueAction = StayAction | 'payment';

const pageSize = 8;

const emptyQueue = { relocation: 'No stays need relocation.', arrivals: 'No arrivals due.', 'in-house': 'No guests are checked in.', departures: 'No departures due.' };

const firstVisit = {
  relocation: { scene: 'rooms', title: 'No stays need relocation', description: 'Overnight bookings in day-use spaces appear here.' },
  all: { scene: 'calendar', title: 'No reservations yet', description: 'Guest details, stay dates and deposit status will appear here.' },
  arrivals: { scene: 'arrivals', title: 'No arrivals yet', description: 'Guests will appear here when they’re due to check in.' },
  'in-house': { scene: 'rooms', title: 'No guests in-house', description: 'Guests will appear here after check-in and stay until checkout.' },
  departures: { scene: 'departures', title: 'No departures yet', description: 'Checked-in guests will appear here when they’re due to check out.' },
} as const;

function RoomLabel({ entry, query }: { entry: RegisterEntry; query: string }) {
  const { roomNames, accommodation } = entry;
  if (!roomNames.length) return accommodation;
  const name = roomNames.find(room => room.toLocaleLowerCase('en-PH').includes(query)) ?? roomNames[0];
  return <span className={styles.roomName} title={roomNames.join(', ') + ' · ' + accommodation}>
    {name}{roomNames.length > 1 && ` +${roomNames.length - 1}`}
  </span>;
}

function Deposit({ due }: { due: number | null }) {
  if (due === null) return <><span aria-hidden="true">—</span><span className="sr-only">Not applicable</span></>;
  if (due === 0) return <span className={styles.secondary}>Received</span>;
  return <><span className={styles.amount}>{formatMoney(due)}</span> <span className={styles.secondary}>due</span></>;
}

function Balance({ amount }: { amount: number | null }) {
  if (amount === null) return <span className={styles.secondary}>Not applicable</span>;
  if (amount === 0) return <span className={styles.secondary}>Paid</span>;
  return <span className={styles.amount}>{formatMoney(amount)}</span>;
}

function actionForQueue(entry: RegisterEntry, view: RegisterView, permissions: readonly StaffPermission[]): QueueAction | null {
  const stayAction = view === 'departures' ? 'check-out' : view === 'arrivals' && entry.status === 'confirmed' ? 'check-in' : null;
  return stayAction && canPerformReservationAction(permissions, stayAction) ? stayAction
    : entry.balance && canPerformReservationAction(permissions, 'payment') ? 'payment' : null;
}

export function BookingRegister({ entries, showSamples, showEmptyState, filters, propertyDate, view, onViewChange, onFiltersChange, onQueueAction,
  currentPage, onPageChange, selectedReference, onSelectionChange }: {
  entries: RegisterEntry[];
  showSamples: boolean;
  showEmptyState: boolean;
  filters: ReservationFilterValues;
  propertyDate: string;
  view: RegisterView;
  onViewChange(view: RegisterView): void;
  onFiltersChange(filters: ReservationFilterValues): void;
  onQueueAction(reference: string, action: QueueAction): void;
  currentPage?: number;
  onPageChange: (page: number) => void;
  selectedReference: string | null;
  onSelectionChange: (reference: string | null) => void;
}) {
  const mobile = useMobile();
  const permissions = useStaffPermissions();
  const cardRef = useRegisterHeight();
  const [sort, setSort] = useState<RegisterSort>({ column: 'arrival', direction: 'ascending' });
  const query = filters.search.trim().toLocaleLowerCase('en-PH');
  const stayDate = filters.stayDate?.toString();
  const queue = view !== 'all' && view !== 'relocation';
  const departureQueue = view === 'departures';
  const dateHeading = view === 'arrivals' ? 'Check-in' : departureQueue ? 'Check-out' : 'Stay dates';
  const visibleEntries = entries.filter((entry) => inRegisterView(entry, view, propertyDate));

  const results = visibleEntries.filter((entry) => {
    const depositStatus = entry.depositDue === null ? null : entry.depositDue > 0 ? 'due' : 'received';
    if (filters.period === 'overdue' && !isOverdue(entry, propertyDate)) return false;
    if (filters.period && filters.period !== 'overdue' &&
      (isClosedBooking(entry.status) || entry[filters.period] !== propertyDate)) return false;
    return matchesBooking(entry.guestName, entry.reference, entry.roomNames, query) &&
      (filters.bookingStatus === 'all' || entry.status === filters.bookingStatus) &&
      (filters.depositStatus === 'all' || depositStatus === filters.depositStatus) &&
      (filters.bookingSource === 'all' || entry.source === filters.bookingSource) &&
      (!stayDate || includesNight(entry, stayDate));
  }).sort((first, second) => {
    const order = sort.column === 'guest'
      ? first.guestName.localeCompare(second.guestName, 'en-PH')
      : departureQueue ? first.departure.localeCompare(second.departure) : first.arrival.localeCompare(second.arrival);
    return (sort.direction === 'ascending' ? order : -order) || first.reference.localeCompare(second.reference);
  });

  const lastPage = Math.max(1, Math.ceil(results.length / pageSize));
  const selectedIndex = currentPage === undefined && selectedReference ? results.findIndex(({ reference }) => reference === selectedReference) : -1;
  const selectedPage = Math.max(1, Math.floor(selectedIndex / pageSize) + 1);
  const visiblePage = Math.min(currentPage ?? selectedPage, lastPage);
  const start = (visiblePage - 1) * pageSize;
  const end = Math.min(start + pageSize, results.length);
  const rows = results.slice(start, end);
  const showLastColumn = !queue || results.some((entry) => actionForQueue(entry, view, permissions));

  return (
    <Card ref={cardRef} className={`${layout.tile} ${board.raisedCard} ${styles.card}`}
      data-empty={!results.length || undefined}
      style={{ '--register-page-size': pageSize } as CSSProperties}
      role="region" aria-labelledby="booking-register-heading">
      <Tabs selectedKey={view} onSelectionChange={(key) => {
        const next = registerViews.find(({ id }) => id === key);
        if (next) onViewChange(next.id);
      }} variant="secondary" className={styles.views}>
        <Card.Header className={styles.header}>
          <h2 id="booking-register-heading" className={board.panelTitle + ' ' + board.scrollTarget} tabIndex={-1}>Booking register</h2>
          {filters.period ? (
            <Button size="sm" variant="outline" onPress={() => onFiltersChange({ ...filters, period: undefined })}>
              {filters.period === 'overdue' ? 'Overdue stays' : filters.period === 'arrival' ? 'Arrivals today' : 'Departures today'} ×
            </Button>
          ) : showSamples ? <span className={styles.sampleLabel}>Sample reservations</span> : null}
        </Card.Header>
        <Tabs.ListContainer className={styles.viewNavigation}>
          <Tabs.List aria-label="Reservation views" className={`${tabs.list} ${styles.viewList}`}>
            {registerViews.filter(({ id }) => id !== 'relocation' || view === id || entries.some(entry => inRegisterView(entry, id, propertyDate))).map(({ id, label }) => (
              <Tabs.Tab key={id} id={id} className={tabs.tab}>
                <span>{label}</span>
                <span className={tabs.count}>{entries.filter((entry) => inRegisterView(entry, id, propertyDate)).length}</span>
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id={view} className={styles.viewPanel}>
          {view === 'relocation' && <p>These overnight bookings include day-use spaces. Arrange a sleeping space with each guest before editing their reservation. Existing assignments and payments remain in place.</p>}
          {showEmptyState ? (
            <EmptyState {...firstVisit[view]}>
              <NewReservationButton />
            </EmptyState>
          ) : (
            <>
              <div className={styles.registerControls}>
                <ReservationFilters propertyDate={propertyDate} filters={filters} onChange={onFiltersChange} queue={queue}>
                  <MobileSort options={{ guest: 'Lead guest', arrival: departureQueue ? 'Departure' : 'Arrival' }}
                    sort={sort} onChange={next => { setSort(next); onPageChange(1); }} />
                </ReservationFilters>
              </div>
              <Table variant="secondary" className={styles.table}>
                {mobile ? (
                  <ul className={list.rows} aria-label="Bookings">
                    {!rows.length && <li role="status" className={styles.empty}>
                      {visibleEntries.length ? 'No matching reservations.' : queue ? emptyQueue[view] : 'No reservations yet.'}
                    </li>}
                    {rows.map(entry => {
                      const action = queue ? actionForQueue(entry, view, permissions) : null;
                      return (
                        <li key={entry.reference} className={list.row}>
                          <button type="button" className={list.open} aria-haspopup="dialog" onClick={() => onSelectionChange(entry.reference)}>
                            <span className={list.line}>
                              <strong className={board.guestLabel}>{entry.guestName}</strong>
                              <BookingStatusChip status={entry.status} />
                            </span>
                            {view !== 'relocation' && inRegisterView(entry, 'relocation', propertyDate) && <small>Needs relocation</small>}
                            <span>{formatDate(entry.arrival)}{entry.arrival === entry.departure
                              ? ' · ' + scheduleLabel(entry) : ' – ' + formatDate(entry.departure)}</span>
                            {entry.schedule?.kind === 'day' && <small>Expected arrival · {entry.expectedArrivalMinutes == null ? 'Unspecified' : formatArrivalTime(entry.expectedArrivalMinutes)}</small>}
                            <span className={list.meta}>
                              <RoomLabel entry={entry} query={query} /> · {entry.partySize} {entry.partySize === 1 ? 'guest' : 'guests'}
                            </span>
                            <span className={`${list.line} ${list.meta}`}>
                              <span>{entry.reference} · {bookingSourceLabels[entry.source]}</span>
                              {isOverdue(entry, propertyDate) ? (
                                <span className={styles.overdue}>{entry.checkedInAt ? 'Overdue departure' : 'Overdue arrival'}</span>
                              ) : entry.checkedInAt && <span>{entry.stayStatus}</span>}
                            </span>
                            <span className={list.line}>
                              <span className={list.total}>{formatMoney(entry.total)}</span>
                              {entry.balance !== null && <span>{entry.depositDue
                                ? <>Deposit <Deposit due={entry.depositDue} /></>
                                : <>{entry.balance > 0 && 'Balance '}<Balance amount={entry.balance} /></>}</span>}
                              <span className={list.chevron} aria-hidden="true">›</span>
                            </span>
                          </button>
                          {action && <ReservationActionButton action={action === 'payment' && entry.depositDue ? 'deposit' : action}
                            guestName={entry.guestName} onPress={() => onQueueAction(entry.reference, action)} />}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <Table.ScrollContainer className={styles.scroll}>
                    <Table.Content className={styles.tableContent} data-queue={queue || undefined} aria-labelledby="booking-register-heading" sortDescriptor={sort}
                      selectionMode="single" selectionBehavior="toggle" disallowEmptySelection selectedKeys={selectedReference ? [selectedReference] : []}
                      onSelectionChange={(keys) => {
                        const reference = keys === 'all' ? null : keys.values().next().value;
                        onSelectionChange(typeof reference === 'string' ? reference : null);
                      }}
                      onSortChange={(descriptor) => { setSort(descriptor); onPageChange(1); }}>
                      <Table.Header>
                        <Table.Column id="guest" className={`${styles.column} ${styles.guestColumn}`} isRowHeader allowsSorting>
                          {({ sortDirection }) => (
                            <Table.SortableColumnHeader className={queue ? styles.queueSortLabel : undefined} sortDirection={sortDirection}>
                              Lead guest
                            </Table.SortableColumnHeader>
                          )}
                        </Table.Column>
                        <Table.Column id="arrival" className={`${styles.column} ${styles.stayColumn}`} allowsSorting>
                          {({ sortDirection }) => (
                            <Table.SortableColumnHeader className={queue ? styles.queueSortLabel : undefined} sortDirection={sortDirection}>
                              {dateHeading}
                            </Table.SortableColumnHeader>
                          )}
                        </Table.Column>
                        <Table.Column className={`${styles.column} ${styles.accommodationColumn} ${styles.wideColumn}`}>Assigned room</Table.Column>
                        <Table.Column className={`${styles.column} ${queue ? styles.queueBalanceColumn : styles.statusColumn} ${styles.wideColumn}`}>
                          {queue ? 'Balance due' : 'Booking status'}
                        </Table.Column>
                        {showLastColumn ? (
                          <Table.Column className={`${styles.column} ${styles.wideColumn}${queue ? ` ${styles.queueActionColumn}` : ''}`}>
                            {queue ? 'Action' : 'Deposit'}
                          </Table.Column>
                        ) : null}
                      </Table.Header>
                      <Table.Body items={rows} dependencies={[view, propertyDate, onQueueAction, permissions, showLastColumn]} renderEmptyState={() => (
                        <p className={styles.empty}>{visibleEntries.length ? 'No matching reservations.' : queue ? emptyQueue[view] : 'No reservations yet.'}</p>
                      )}>
                        {(entry) => {
                          const action = queue ? actionForQueue(entry, view, permissions) : null;
                          const firstDate = departureQueue ? entry.departure : entry.arrival;
                          const secondDate = departureQueue ? entry.arrival : entry.departure;
                          const overdue = view === 'arrivals' && entry.arrival < propertyDate ? 'Overdue arrival'
                            : departureQueue && entry.departure < propertyDate ? 'Overdue departure' : null;
                          const queueStatus = `${styles.queueStatus}${overdue ? ` ${styles.overdue}` : ''}`;
                          const queueButton = action ? (
                            <ReservationActionButton action={action === 'payment' && entry.depositDue ? 'deposit' : action}
                              guestName={entry.guestName} onPress={() => onQueueAction(entry.reference, action)} />
                          ) : null;

                          return (
                            <Table.Row id={entry.reference} className={styles.row}>
                              <Table.Cell className={styles.cell}>
                                <div className={styles.guestIdentity}>
                                  <span className={styles.guestName + ' ' + board.guestLabel}>{entry.guestName}</span>
                                  {entry.source === 'website' ? (
                                    <Chip size="sm" variant="soft" color="accent" className={styles.websiteSource}>
                                      <Chip.Label>{bookingSourceLabels.website}</Chip.Label>
                                    </Chip>
                                  ) : null}
                                </div>
                                {view !== 'relocation' && inRegisterView(entry, 'relocation', propertyDate) && <small>Needs relocation</small>}
                                <span className={queue ? styles.queueAccommodation : styles.compactAccommodation}><RoomLabel entry={entry} query={query} /></span>
                                <span className={styles.denseStatus}>
                                  {queue ? <span className={queueStatus}>{overdue ?? entry.stayStatus}</span> : <BookingStatusChip status={entry.status} />}
                                </span>
                              </Table.Cell>
                              <Table.Cell className={styles.cell}>
                                <time className={styles.date} dateTime={firstDate}>{formatDate(firstDate)}</time>
                                <time className={`${styles.date} ${styles.secondary}`} dateTime={secondDate}>
                                  {firstDate === secondDate ? scheduleLabel(entry) : (departureQueue ? 'from ' : 'to ') + formatDate(secondDate)}
                                </time>
                                {entry.schedule?.kind === 'day' && <small className={styles.date}>Expected · {entry.expectedArrivalMinutes == null ? 'Unspecified' : formatArrivalTime(entry.expectedArrivalMinutes)}</small>}
                                {queue ? (
                                  <span className={`${styles.date} ${queueStatus}`}>
                                    {overdue ?? entry.stayStatus}
                                  </span>
                                ) : null}
                                <div className={styles.compactDetails}>
                                  {queue ? (
                                    <>
                                      <span>Balance <Balance amount={entry.balance} /></span>
                                      {queueButton}
                                    </>
                                  ) : (
                                    <><BookingStatusChip status={entry.status} /><span><Deposit due={entry.depositDue} /></span></>
                                  )}
                                </div>
                              </Table.Cell>
                              <Table.Cell className={`${styles.cell} ${styles.accommodationColumn} ${styles.wideColumn}`}><RoomLabel entry={entry} query={query} /></Table.Cell>
                              <Table.Cell className={`${styles.cell} ${styles.wideColumn}${queue ? ` ${styles.queueBalanceColumn}` : ''}`}>
                                {queue ? <Balance amount={entry.balance} /> : <BookingStatusChip status={entry.status} />}
                              </Table.Cell>
                              {showLastColumn ? (
                                <Table.Cell className={`${styles.cell} ${styles.wideColumn}${queue ? ` ${styles.queueActionColumn}` : ''}`}>
                                  {queue ? queueButton : <Deposit due={entry.depositDue} />}
                                </Table.Cell>
                              ) : null}
                            </Table.Row>
                          );
                        }}
                      </Table.Body>
                    </Table.Content>
                  </Table.ScrollContainer>
                )}
                <StaffTableFooter pageSize={pageSize} ariaLabel="Booking register pages" label="reservation" total={results.length}
                  page={visiblePage} onPageChange={onPageChange} />
              </Table>
            </>
          )}
        </Tabs.Panel>
      </Tabs>
    </Card>
  );
}
