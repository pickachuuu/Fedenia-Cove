import { Card } from '@heroui/react/card';
import { Pagination } from '@heroui/react/pagination';
import { Table } from '@heroui/react/table';
import { Tabs } from '@heroui/react/tabs';
import { useState, type ComponentProps } from 'react';
import { formatDate, formatMoney, includesNight, type StayAction } from '../../../features/reservations/preview-data';
import { inRegisterView, registerViews, type RegisterEntry, type RegisterView } from '../../../features/reservations/register-data';
import layout from '../staff-page.module.css';
import styles from './booking-register.module.css';
import { BookingStatusChip } from './booking-status-chip';
import { ReservationActionButton } from './reservation-action-button';
import type { ReservationFilterValues } from './reservation-filters';
import board from './reservations-layout.module.css';

const pageSize = 8;
type RegisterSort = NonNullable<ComponentProps<typeof Table.Content>['sortDescriptor']>;
export type QueueAction = StayAction | 'payment';

const emptyQueue = { arrivals: 'No arrivals due.', 'in-house': 'No guests are checked in.', departures: 'No departures due.' };
const viewIcons: Record<RegisterView, { outline: string; detail: string }> = {
  all: { outline: 'M8 4H5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3M9 3h6a1 1 0 0 1 1 1v2H8V4a1 1 0 0 1 1-1Z', detail: 'M8 11h8m-8 4h5' },
  arrivals: { outline: 'M3 20h18M6 20V9a6 6 0 0 1 12 0v11', detail: 'M2.5 14H14m-3-3 3 3-3 3' },
  'in-house': { outline: 'M3 17v3m18-3v3M3 6v12h18v-3a3 3 0 0 0-3-3H3', detail: 'M7 12V9h3a2 2 0 0 1 2 2v1' },
  departures: { outline: 'M3 4h9v16H3z', detail: 'M8 12h13m-4-4 4 4-4 4' },
};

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

function QueueButton({ entry, view, onAction }: { entry: RegisterEntry; view: RegisterView; onAction(action: QueueAction): void }) {
  const action = view === 'departures' ? 'check-out' : view === 'arrivals' && entry.status === 'confirmed' ? 'check-in'
    : entry.balance ? 'payment' : null;
  if (!action) return null;

  return (
    <ReservationActionButton action={action === 'payment' && entry.depositDue ? 'deposit' : action}
      guestName={entry.guestName} onPress={() => onAction(action)} />
  );
}

export function BookingRegister({ entries, showSamples, filters, propertyDate, view, onViewChange, onQueueAction,
  currentPage, onPageChange, selectedReference, onSelectionChange }: {
  entries: RegisterEntry[];
  showSamples: boolean;
  filters: ReservationFilterValues;
  propertyDate: string;
  view: RegisterView;
  onViewChange(view: RegisterView): void;
  onQueueAction(reference: string, action: QueueAction): void;
  currentPage: number;
  onPageChange: (page: number) => void;
  selectedReference: string | null;
  onSelectionChange: (reference: string | null) => void;
}) {
  const [sort, setSort] = useState<RegisterSort>({ column: 'arrival', direction: 'ascending' });
  const query = filters.search.trim().toLocaleLowerCase('en-PH');
  const stayDate = filters.stayDate?.toString();
  const queue = view !== 'all';
  const visibleEntries = entries.filter((entry) => inRegisterView(entry, view, propertyDate));

  const results = visibleEntries.filter((entry) => {
    const depositStatus = entry.depositDue === null ? null : entry.depositDue > 0 ? 'due' : 'received';
    return (!query || entry.guestName.toLocaleLowerCase('en-PH').includes(query) || entry.reference.toLowerCase().includes(query)) &&
      (filters.bookingStatus === 'all' || entry.status === filters.bookingStatus) &&
      (filters.depositStatus === 'all' || depositStatus === filters.depositStatus) &&
      (!stayDate || includesNight(entry, stayDate));
  }).sort((first, second) => {
    const order = sort.column === 'guest'
      ? first.guestName.localeCompare(second.guestName, 'en-PH')
      : view === 'departures' ? first.departure.localeCompare(second.departure) : first.arrival.localeCompare(second.arrival);
    return (sort.direction === 'ascending' ? order : -order) || first.reference.localeCompare(second.reference);
  });

  const lastPage = Math.max(1, Math.ceil(results.length / pageSize));
  const visiblePage = Math.min(currentPage, lastPage);
  const start = (visiblePage - 1) * pageSize;
  const end = Math.min(start + pageSize, results.length);
  const rows = results.slice(start, end);

  return (
    <Card className={`${layout.tile} ${board.raisedCard} ${styles.card}`}
      data-full-page={rows.length === pageSize || undefined} role="region" aria-labelledby="booking-register-heading">
      <Tabs selectedKey={view} onSelectionChange={(key) => {
        const next = registerViews.find(({ id }) => id === key);
        if (next) onViewChange(next.id);
      }} variant="secondary" className={styles.views}>
        <Card.Header className={styles.header}>
          <h2 id="booking-register-heading" className={board.scrollTarget} tabIndex={-1}>Booking register</h2>
          {showSamples ? <span className={styles.sampleLabel}>Sample reservations</span> : null}
        </Card.Header>
        <Tabs.List aria-label="Reservation views" className={styles.viewList}>
          {registerViews.map(({ id, label }) => (
            <Tabs.Tab key={id} id={id} className={styles.viewTab}>
              <svg className={styles.viewIcon} aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                <path d={viewIcons[id].outline} />
                <path className={styles.viewIconDetail} d={viewIcons[id].detail} />
              </svg>
              <span>{label}</span>
              <span className={styles.queueCount}>{entries.filter((entry) => inRegisterView(entry, id, propertyDate)).length}</span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel id={view} className={styles.viewPanel}>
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
                    {({ sortDirection }) => <Table.SortableColumnHeader sortDirection={sortDirection}>Lead guest</Table.SortableColumnHeader>}
                  </Table.Column>
                  <Table.Column id="arrival" className={`${styles.column} ${styles.stayColumn}`} allowsSorting>
                    {({ sortDirection }) => <Table.SortableColumnHeader sortDirection={sortDirection}>Stay dates</Table.SortableColumnHeader>}
                  </Table.Column>
                  <Table.Column className={`${styles.column} ${styles.accommodationColumn} ${styles.wideColumn}`}>{queue ? 'Stay status' : 'Accommodation'}</Table.Column>
                  <Table.Column className={`${styles.column} ${styles.statusColumn} ${styles.wideColumn}`}>{queue ? 'Balance due' : 'Booking status'}</Table.Column>
                  <Table.Column className={`${styles.column} ${styles.wideColumn}`}>{queue ? 'Action' : 'Deposit'}</Table.Column>
                </Table.Header>
                <Table.Body items={rows} dependencies={[view, propertyDate, onQueueAction]} renderEmptyState={() => (
                  <p className={styles.empty}>{visibleEntries.length ? 'No matching reservations.' : queue ? emptyQueue[view] : 'No reservations yet.'}</p>
                )}>
                  {(entry) => (
                    <Table.Row id={entry.reference} className={styles.row}>
                      <Table.Cell className={styles.cell}>
                        <span className={styles.guestName}>{entry.guestName}</span>
                        <span className={queue ? styles.queueAccommodation : styles.compactAccommodation}>{entry.accommodation}</span>
                      </Table.Cell>
                      <Table.Cell className={styles.cell}>
                        <time className={styles.date} dateTime={entry.arrival}>{formatDate(entry.arrival)}</time>
                        <time className={`${styles.date} ${styles.secondary}`} dateTime={entry.departure}>to {formatDate(entry.departure)}</time>
                        {view === 'arrivals' && entry.arrival < propertyDate ? <span className={styles.overdue}>Overdue arrival</span> : null}
                        {view === 'departures' && entry.departure < propertyDate ? <span className={styles.overdue}>Overdue departure</span> : null}
                        <div className={styles.compactDetails}>
                          {queue ? (
                            <>
                              <span>{entry.stayStatus}</span>
                              <span>Balance <Balance amount={entry.balance} /></span>
                              <QueueButton entry={entry} view={view} onAction={(action) => onQueueAction(entry.reference, action)} />
                            </>
                          ) : (
                            <><BookingStatusChip status={entry.status} /><span><Deposit due={entry.depositDue} /></span></>
                          )}
                        </div>
                      </Table.Cell>
                      <Table.Cell className={`${styles.cell} ${styles.wideColumn}`}>{queue ? entry.stayStatus : entry.accommodation}</Table.Cell>
                      <Table.Cell className={`${styles.cell} ${styles.wideColumn}`}>{queue ? <Balance amount={entry.balance} /> : <BookingStatusChip status={entry.status} />}</Table.Cell>
                      <Table.Cell className={`${styles.cell} ${styles.wideColumn}`}>
                        {queue ? <QueueButton entry={entry} view={view} onAction={(action) => onQueueAction(entry.reference, action)} /> : <Deposit due={entry.depositDue} />}
                      </Table.Cell>
                    </Table.Row>
                  )}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
            <Table.Footer className={styles.footer}>
              <p className={styles.secondary} role="status">
                {results.length ? `${start + 1}–${end} of ${results.length}` : '0'} {results.length === 1 ? 'reservation' : 'reservations'}
              </p>
              {lastPage > 1 ? (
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
              ) : null}
            </Table.Footer>
          </Table>
        </Tabs.Panel>
      </Tabs>
    </Card>
  );
}
