import { Card } from '@heroui/react/card';
import { Chip } from '@heroui/react/chip';
import { Pagination } from '@heroui/react/pagination';
import { Table } from '@heroui/react/table';
import { Tabs } from '@heroui/react/tabs';
import { useState, type ComponentProps, type CSSProperties } from 'react';
import { bookingSourceLabels, formatDate, formatMoney, includesNight, type StayAction } from '../../../features/reservations/preview-data';
import { inRegisterView, registerViews, type RegisterEntry, type RegisterView } from '../../../features/reservations/register-data';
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

const emptyQueue = { arrivals: 'No arrivals due.', 'in-house': 'No guests are checked in.', departures: 'No departures due.' };
const pageSize = 8;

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

export function BookingRegister({ entries, showSamples, filters, propertyDate, view, onViewChange, onFiltersChange, onQueueAction,
  currentPage, onPageChange, selectedReference, onSelectionChange }: {
  entries: RegisterEntry[];
  showSamples: boolean;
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
  const permissions = useStaffPermissions();
  const cardRef = useRegisterHeight();
  const [sort, setSort] = useState<RegisterSort>({ column: 'arrival', direction: 'ascending' });
  const query = filters.search.trim().toLocaleLowerCase('en-PH');
  const stayDate = filters.stayDate?.toString();
  const queue = view !== 'all';
  const departureQueue = view === 'departures';
  const dateHeading = view === 'arrivals' ? 'Check-in' : departureQueue ? 'Check-out' : 'Stay dates';
  const visibleEntries = entries.filter((entry) => inRegisterView(entry, view, propertyDate));

  const results = visibleEntries.filter((entry) => {
    const depositStatus = entry.depositDue === null ? null : entry.depositDue > 0 ? 'due' : 'received';
    return (!query || entry.guestName.toLocaleLowerCase('en-PH').includes(query) || entry.reference.toLowerCase().includes(query)) &&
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
      style={{ '--register-page-size': pageSize } as CSSProperties}
      role="region" aria-labelledby="booking-register-heading">
      <Tabs selectedKey={view} onSelectionChange={(key) => {
        const next = registerViews.find(({ id }) => id === key);
        if (next) onViewChange(next.id);
      }} variant="secondary" className={styles.views}>
        <Card.Header className={styles.header}>
          <h2 id="booking-register-heading" className={board.scrollTarget} tabIndex={-1}>Booking register</h2>
          {showSamples ? <span className={styles.sampleLabel}>Sample reservations</span> : null}
        </Card.Header>
        <Tabs.ListContainer className={styles.viewNavigation}>
          <Tabs.List aria-label="Reservation views" className={styles.viewList}>
            {registerViews.map(({ id, label }) => (
              <Tabs.Tab key={id} id={id} className={styles.viewTab}>
                <span>{label}</span>
                <span className={styles.queueCount}>{entries.filter((entry) => inRegisterView(entry, id, propertyDate)).length}</span>
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id={view} className={styles.viewPanel}>
          <div className={styles.registerControls}>
            <ReservationFilters propertyDate={propertyDate} filters={filters} onChange={onFiltersChange} queue={queue} />
          </div>
          <Table variant="secondary" className={styles.table}>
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
                  <Table.Column className={`${styles.column} ${styles.accommodationColumn} ${styles.wideColumn}`}>Accommodation</Table.Column>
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
                            <span className={styles.guestName}>{entry.guestName}</span>
                            {entry.source === 'website' ? (
                              <Chip size="sm" variant="soft" color="accent" className={styles.websiteSource}>
                                <Chip.Label>{bookingSourceLabels.website}</Chip.Label>
                              </Chip>
                            ) : null}
                          </div>
                          <span className={queue ? styles.queueAccommodation : styles.compactAccommodation}>{entry.accommodation}</span>
                          <span className={styles.denseStatus}>
                            {queue ? <span className={queueStatus}>{overdue ?? entry.stayStatus}</span> : <BookingStatusChip status={entry.status} />}
                          </span>
                        </Table.Cell>
                        <Table.Cell className={styles.cell}>
                          <time className={styles.date} dateTime={firstDate}>{formatDate(firstDate)}</time>
                          <time className={`${styles.date} ${styles.secondary}`} dateTime={secondDate}>
                            {departureQueue ? 'from' : 'to'} {formatDate(secondDate)}
                          </time>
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
                        <Table.Cell className={`${styles.cell} ${styles.accommodationColumn} ${styles.wideColumn}`}>{entry.accommodation}</Table.Cell>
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
            <Table.Footer className={styles.footer}>
              <p className={styles.secondary} role="status">
                {results.length ? `${start + 1}–${end} of ${results.length}` : '0'} {results.length === 1 ? 'reservation' : 'reservations'}
              </p>
              <Pagination size="sm" className={styles.pagination} aria-label="Booking register pages">
                <Pagination.Content>
                  <Pagination.Item>
                    <Pagination.Previous aria-label="Previous page" isDisabled={visiblePage === 1} onPress={() => onPageChange(visiblePage - 1)}>
                      <Pagination.PreviousIcon />
                    </Pagination.Previous>
                  </Pagination.Item>
                  <Pagination.Item>
                    <Pagination.Next aria-label="Next page" isDisabled={visiblePage === lastPage} onPress={() => onPageChange(visiblePage + 1)}>
                      <Pagination.NextIcon />
                    </Pagination.Next>
                  </Pagination.Item>
                </Pagination.Content>
              </Pagination>
            </Table.Footer>
          </Table>
        </Tabs.Panel>
      </Tabs>
    </Card>
  );
}
