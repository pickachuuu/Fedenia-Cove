'use client';

import { Card } from '@heroui/react/card';
import { Table } from '@heroui/react/table';
import { useStaffRoute } from '../staff-route';
import { useEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties } from 'react';
import { useStore } from 'zustand';
import { EmptyState } from '../../../components/empty-state';
import { formatDate, isClosedBooking, matchesGuest, type GuestProfile, type Reservation } from '../../../features/reservations/preview-data';
import { NewReservationButton, useReservationPreview } from '../../../features/reservations/reservation-preview';
import { useStaffPermissions } from '../../../lib/staff-permissions-context';
import register from '../reservations/booking-register.module.css';
import board from '../reservations/reservations-layout.module.css';
import { useRegisterHeight } from '../reservations/use-register-height';
import page from '../staff-page.module.css';
import { useMobile } from '../use-mobile';
import { useRecordNavigation, RecordView } from '../mobile-records';
import list from '../mobile-records.module.css';
import { MobileSort, StaffTableFilters, StaffTableFilterSelect } from '../staff-table-filters';
import { StaffTableFooter } from '../staff-table-footer';
import { GuestDetails } from './guest-details';
import styles from './guests.module.css';

const filters = {
  returning: 'Returning', first: 'First-time', current: 'Currently staying', upcoming: 'Upcoming', previous: 'Previous guests',
};
const pageSize = 8;
type Sort = NonNullable<ComponentProps<typeof Table.Content>['sortDescriptor']>;

function directoryEntries(guests: GuestProfile[], reservations: Reservation[], today: string) {
  const histories = new Map<string, Reservation[]>();
  for (const booking of reservations) {
    if (!booking.guestId) continue;
    const history = histories.get(booking.guestId) ?? [];
    history.push(booking);
    histories.set(booking.guestId, history);
  }
  return guests.map(guest => {
    const history = (histories.get(guest.id) ?? []).sort((a, b) => b.arrival.localeCompare(a.arrival));
    const active = history.filter(item => !isClosedBooking(item.status));
    const completed = active.filter(item => item.checkedOutAt);
    const current = active.some(item => item.checkedInAt && !item.checkedOutAt);
    const upcoming = active.filter(item => !item.checkedInAt && !item.checkedOutAt && item.arrival >= today).reverse();
    const returning = completed.length > 1 || (completed.length === 1 && (current || upcoming.length > 0));
    return {
      id: guest.id, guest, history, completed, upcoming,
      last: completed[0]?.arrival, next: upcoming[0]?.arrival,
      matches: { returning, first: !returning && Boolean(current || completed.length || upcoming.length),
        current, upcoming: upcoming.length > 0, previous: completed.length > 0 },
    };
  });
}

export type GuestEntry = ReturnType<typeof directoryEntries>[number];

export function GuestDirectory({ propertyDate }: { propertyDate: string }) {
  const mobile = useMobile();
  const { params: searchParams, update } = useStaffRoute();
  const { openRecord, closeRecord } = useRecordNavigation('guest');
  const { workspace, enabled } = useReservationPreview();
  const guests = useStore(workspace, state => state.guests);
  const reservations = useStore(workspace, state => state.reservations);
  const canViewHistory = useStaffPermissions().includes('reservations.view');
  const selectedId = searchParams.get('guest');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState<number>();
  const [sort, setSort] = useState<Sort>({ column: 'name', direction: 'ascending' });
  const cardRef = useRegisterHeight();
  const panel = useRef<HTMLDivElement>(null);
  const entries = useMemo(() => directoryEntries(guests, canViewHistory ? reservations : [], propertyDate),
    [guests, reservations, propertyDate, canViewHistory]);

  const results = entries.filter(row => matchesGuest(row.guest, search) &&
    (filter === 'all' || row.matches[filter as keyof typeof filters])).sort((a, b) => {
    const field = sort.column;
    const order = field === 'count' ? a.history.length - b.history.length :
      field === 'last' || field === 'next' ? (a[field] ?? '').localeCompare(b[field] ?? '') :
      a.guest.name.localeCompare(b.guest.name, 'en-PH');
    return (sort.direction === 'ascending' ? order : -order) || a.id.localeCompare(b.id);
  });
  const index = results.findIndex(row => row.id === selectedId);
  const selected = entries.find(row => row.id === selectedId);
  // Anchor the final page to the last result so it still has eight rows.
  const lastPage = Math.max(1, Math.ceil(results.length / pageSize));
  const requestedPage = Math.min(currentPage ?? 1, lastPage);
  const offset = (n: number) => Math.max(0, Math.min((n - 1) * pageSize, results.length - pageSize));
  const start = offset(requestedPage);
  // A guest in the overlap belongs to both pages. Keep the one they were selected on.
  const visiblePage = index < 0 || (index >= start && index < start + pageSize)
    ? requestedPage : Math.floor(index / pageSize) + 1;
  const first = offset(visiblePage);
  const rows = results.slice(first, first + pageSize);

  function select(id?: string) {
    if (mobile && id) {
      setCurrentPage(visiblePage);
      openRecord(id);
      return;
    }
    const next = new URLSearchParams(searchParams);
    if (id) next.set('guest', id);
    else next.delete('guest');
    update(next, 'replace');
    setCurrentPage(visiblePage);
  }

  function reset(next = 1) {
    if (selectedId) select();
    setCurrentPage(next);
  }

  useEffect(() => {
    const target = panel.current;
    if (!mobile && target && getComputedStyle(target).getPropertyValue('--reservations-stacked').trim() === '1') {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    }
  }, [mobile, selected?.id]);

  function close() {
    if (mobile) return closeRecord();
    select();
    requestAnimationFrame(() => {
      const heading = document.getElementById('guest-directory');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'nearest' });
    });
  }

  return (
    <div className={board.board} data-has-selection={Boolean(selected) || undefined}>
      <Card ref={cardRef} className={`${page.tile} ${board.raisedCard} ${register.card} ${register.fullHeight}`}
        style={{ '--register-page-size': pageSize } as CSSProperties} role="region" aria-labelledby="guest-directory">
        <div className={register.views}>
          <Card.Header className={register.header}>
            <h2 id="guest-directory" className={board.scrollTarget} tabIndex={-1}>Guest directory</h2>
            {enabled && <span className={register.sampleLabel}>Sample guests</span>}
          </Card.Header>
          <div className={register.viewPanel}>
            {selectedId && !selected && <p role="status">Guest profile unavailable.</p>}
            {!guests.length ? (
              <EmptyState scene="team" title="No guests yet" description="Guest profiles appear here when reservations are created.">
                <NewReservationButton />
              </EmptyState>
            ) : (
              <>
                <div className={register.registerControls}>
                  <StaffTableFilters searchLabel="Search guests" placeholder="Name, email or phone" search={search}
                    onSearchChange={value => { setSearch(value); reset(); }}
                    onClear={search || filter !== 'all' ? () => { setSearch(''); setFilter('all'); reset(); } : undefined}>
                    {canViewHistory && <StaffTableFilterSelect label="Stay history" options={filters} value={filter}
                      onChange={value => { setFilter(value); reset(); }} />}
                    <MobileSort options={canViewHistory
                      ? { name: 'Guest', count: 'Reservations', last: 'Last stay', next: 'Next stay' }
                      : { name: 'Guest' }} sort={sort} onChange={next => { setSort(next); reset(); }} />
                  </StaffTableFilters>
                </div>
                <Table variant="secondary" className={register.table}>
                  {mobile ? (
                    <ul className={list.rows} aria-label="Guests">
                      {!rows.length && <li className={register.empty} role="status">No matching guests.</li>}
                      {rows.map(({ id, guest, history, last, next, matches }) => (
                        <li key={id} className={list.row}>
                          <button type="button" className={list.open} aria-haspopup="dialog" onClick={() => select(id)}>
                            <span className={list.line}>
                              <strong>{guest.name}</strong><span className={list.chevron} aria-hidden="true">›</span>
                            </span>
                            <span>{guest.phone || guest.email || 'No contact details'}</span>
                            {canViewHistory && <span className={`${list.line} ${list.meta}`}>
                              <span>{history.length} reservation{history.length === 1 ? '' : 's'}</span>
                              {matches.current ? <span>Checked in</span> : matches.returning && <span>Returning guest</span>}
                            </span>}
                            {canViewHistory && (last || next) && <span className={`${list.line} ${list.meta}`}>
                              {last && <span>Last stay {formatDate(last)}</span>}
                              {next && <span>Next stay {formatDate(next)}</span>}
                            </span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Table.ScrollContainer className={register.scroll}>
                      <Table.Content aria-labelledby="guest-directory" className={register.tableContent} sortDescriptor={sort}
                        onSortChange={next => { setSort(next); reset(); }} selectionMode="single" selectionBehavior="toggle"
                        disallowEmptySelection selectedKeys={selected ? [selected.id] : []}
                        onSelectionChange={keys => { if (keys !== 'all') select(keys.values().next().value?.toString()); }}>
                        <Table.Header>
                          <Table.Column id="name" isRowHeader className={register.column} allowsSorting>
                            {({ sortDirection }) => <Table.SortableColumnHeader sortDirection={sortDirection}>Guest</Table.SortableColumnHeader>}
                          </Table.Column>
                          <Table.Column id="contact" className={`${register.column} ${styles.contact}`}>Contact</Table.Column>
                          {canViewHistory ? ['Reservations', 'Last stay', 'Next stay'].map((name, i) => (
                            <Table.Column key={name} id={['count', 'last', 'next'][i]} className={`${register.column} ${i === 0 ? styles.count : styles.stay}`} allowsSorting>
                              {({ sortDirection }) => <Table.SortableColumnHeader sortDirection={sortDirection}>{name}</Table.SortableColumnHeader>}
                            </Table.Column>
                          )) : null}
                        </Table.Header>
                        <Table.Body items={rows} dependencies={[canViewHistory]} renderEmptyState={() => <p className={register.empty}>No matching guests.</p>}>
                          {row => (
                            <Table.Row id={row.id} className={register.row}>
                              <Table.Cell className={register.cell}>
                                <span className={`${register.guestName} ${styles.line}`}>{row.guest.name}</span>
                                {row.last && <span className={styles.compactLast}>Last stay {formatDate(row.last)}</span>}
                                {canViewHistory && <span className={styles.compactCount}>{row.history.length} reservation{row.history.length === 1 ? '' : 's'}</span>}
                              </Table.Cell>
                              <Table.Cell className={register.cell}>
                                <span className={styles.line}>{row.guest.phone || (row.guest.email ? '' : '—')}</span>
                                <span className={`${styles.line} ${register.secondary}`}>{row.guest.email}</span>
                              </Table.Cell>
                              {canViewHistory ? [row.history.length, row.last && formatDate(row.last), row.next && formatDate(row.next)].map((value, i) => (
                                <Table.Cell key={i} className={`${register.cell} ${i === 0 ? styles.count : styles.stay}`}>{value ?? '—'}</Table.Cell>
                              )) : null}
                            </Table.Row>
                          )}
                        </Table.Body>
                      </Table.Content>
                    </Table.ScrollContainer>
                  )}
                  <StaffTableFooter label="guest" ariaLabel="Guest pages" total={results.length} page={visiblePage} start={first} pageSize={pageSize} onPageChange={reset} />
                </Table>
              </>
            )}
          </div>
        </div>
      </Card>
      {selected && (
        <RecordView label="Guest profile" close={close}>
          <GuestDetails entry={selected} panel={panel} onClose={close} />
        </RecordView>
      )}
    </div>
  );
}
