'use client';

import { SpaceName } from '../../../features/space-photos/space-photos';
import { useMobile } from '../use-mobile';
import list from '../mobile-records.module.css';
import { EmptyState } from '../../../components/empty-state';
import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Table } from '@heroui/react/table';
import { useEffect, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';
import {
  activeUnits, commitments, localMinute, unitName, blockStart, blockEnd, formatArrivalTime, categoriesFor, categoryId, ratesFor, rateSuffix, addDays, overnightUnits, compactAccommodationName, formatDate, formatMoney,
  type AccommodationType, type Reservation,
} from '../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import { StaffIcon } from '../staff-icon';
import { Metric, StaffMetrics } from '../staff-metrics';
import page from '../staff-page.module.css';
import { StaffTableFilters, StaffTableFilterSelect } from '../staff-table-filters';
import { StaffTableFooter } from '../staff-table-footer';
import table from '../staff-table.module.css';
import { AvailabilityWeek, shortDate, weekAvailability } from './availability-week';
import { RoomDialog, type Editor } from './room-dialog';
import styles from './accommodations-layout.module.css';

const pageSize = 5;

function Availability({ rooms, reservations, today }: {
  rooms: AccommodationType[]; reservations: Reservation[]; today: string;
}) {
  const [start, setStart] = useState(today);
  const week = weekAvailability(start, rooms, reservations);
  const end = week.days[6].arrival;
  if (!week.total) return (
    <Card className={`${page.tile} ${styles.panel} ${styles.availability}`}>
      <h2>Overnight availability</h2>
      <EmptyState scene="calendar" title="No overnight spaces yet"
        description={rooms.length ? 'These spaces offer timed visits only. Check visit times in Reservations.'
          : 'Once a space has an overnight rate, its availability will appear here.'} />
    </Card>
  );
  return (
    <Card className={`${page.tile} ${styles.panel} ${styles.availability}`}>
      <div className={styles.weekHeading}>
        <h2>Overnight availability</h2>
        <Button size="sm" variant="outline" onPress={() => setStart(today)} isDisabled={start === today}>Today</Button>
      </div>
      <div className={styles.weekNav}>
        <Button size="sm" variant="outline" isIconOnly aria-label="Previous week" isDisabled={start === today}
          onPress={() => setStart(addDays(start, -7))}><StaffIcon name="back" /></Button>
        <strong aria-live="polite">{shortDate.format(new Date(start))} – {formatDate(end)}</strong>
        <Button size="sm" variant="outline" isIconOnly aria-label="Next week" onPress={() => setStart(addDays(start, 7))}><StaffIcon name="next" /></Button>
      </div>
      <AvailabilityWeek key={start} week={week} today={today} />
    </Card>
  );
}

export function RoomsBoard({ canManage, availableToday }: { canManage: boolean; availableToday: boolean }) {
  const mobile = useMobile();
  const { enabled, previewId, workspace } = useReservationPreview();
  const rooms = useStore(workspace, (state) => state.rooms);
  const reservations = useStore(workspace, (state) => state.reservations);
  const today = useStore(workspace, (state) => state.startDate);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState(availableToday ? 'open' : 'all');
  const [blockPage, setBlockPage] = useState(1);
  const [offset, setOffset] = useState(0);
  const [editor, setEditor] = useState<Editor>();
  const policy = useStore(workspace, state => state.policy);
  const labels = new Map(categoriesFor(policy).map(item => [item.id, item.name]));
  const total = rooms.reduce((sum, room) => sum + room.capacity, 0);
  const [now, setNow] = useState(() => localMinute());
  useEffect(() => {
    const timer = setInterval(() => setNow(localMinute()), 30000);
    return () => clearInterval(timer);
  }, []);
  function unitDetails(room: AccommodationType) {
    if (!room.physical) return room.capacity;
    return <details className={styles.unitDetails}>
      <summary>{room.capacity} {room.capacity === 1 ? 'unit' : 'units'}</summary>
      {activeUnits(room).map(unit => {
        const spans = commitments(room, unit.id, reservations);
        const current = spans.find(span => span.start <= now && now < span.end);
        const occupied = reservations.some(r => r.checkedInAt && !r.checkedOutAt &&
          r.units.some(l => l.assignment?.unitId === unit.id));
        const tonight = overnightUnits({ ...room, physical: [unit], capacity: 1 }, today, reservations);
        const next = spans.find(span => span.start > now);
        return <p key={unit.id}><strong>{unit.name}</strong> · {occupied ? 'Occupied' : current?.label ?? 'Free now'}
          {tonight !== null && (tonight ? ' · Free tonight' : ' · Unavailable tonight')}
          {next && <small>{next.label} from {formatDate(new Date(next.start * 60000).toISOString().slice(0,10))} {formatArrivalTime(next.start % 1440)}</small>}
        </p>;
      })}
    </details>;
  }
  const blocks = rooms.flatMap((room) => (room.blocks ?? []).map((block) => ({ room, block })))
    .filter(({ block }) => !block.releasedAt && blockEnd(block) > now)
    .sort((a, b) => blockStart(a.block) - blockStart(b.block));
  const currentBlockPage = Math.min(blockPage, Math.max(1, Math.ceil(blocks.length / pageSize)));
  const active = blocks.filter(({ block }) => blockStart(block) <= now);
  const count = (kind: string) => active.reduce((sum, { block }) => sum + (block.kind === kind ? block.units : 0), 0);
  const maintenance = count('maintenance');
  const out = count('out');
  const inService = total - maintenance - out;
  const roomShare = (units: number) => total ? `${Math.round(100 * units / total)}% of units` : undefined;
  const query = search.trim().toLowerCase();
  const matches = rooms.map((room) => ({
    room, available: overnightUnits(room, today, reservations),
  })).filter(({ room, available }) => [room.name, ...activeUnits(room).map(u => u.name), compactAccommodationName(room.name), labels.get(categoryId(room)) ?? ''].some((name) => name.toLowerCase().includes(query))
    && (filter === 'all' || (filter === 'open' ? (available ?? 0) > 0 : available === 0)));
  const first = Math.min(offset, Math.max(0, Math.floor((matches.length - 1) / pageSize) * pageSize));
  const visibleRooms = matches.slice(first, first + pageSize);
  function clear() { setSearch(''); setFilter('all'); setOffset(0); }

  const addRoom = canManage && (
    <Button aria-haspopup="dialog" onPress={() => setEditor({ kind: 'room' })}><StaffIcon name="rooms" />Add space</Button>
  );
  if (!enabled) return <><h1 className={page.title} id="rooms-heading">Spaces</h1><p>Live spaces are not configured yet.</p></>;

  return <>
    <div className={styles.line}>
      <h1 id="rooms-heading" className={page.title}>Spaces</h1>
      <span className={styles.preview}>{previewId ? 'Temporary spaces · Discarded when you switch back' : 'Demo spaces · Shared with staff'}</span>
    </div>
    <div className={`${page.grid} ${styles.board}`}>
      <StaffMetrics className={styles.metrics} label="Space stats today">
        <Metric label="Total units" icon="rooms" value={total}
          detail={`${rooms.length} space ${rooms.length === 1 ? 'type' : 'types'}`} />
        <Metric label="In service" icon="service" value={inService} detail={roomShare(inService)} />
        <Metric label="Under maintenance" icon="maintenance" value={maintenance} detail={roomShare(maintenance)} />
        <Metric label="Out of service" icon="out" value={out} detail={roomShare(out)} />
      </StaffMetrics>
      <div className={styles.lists}>
        <Card className={`${page.tile} ${styles.panel} ${styles.roomTypes}`}>
          <div className={styles.line}>
            <h2>Rooms & facilities <span className={styles.count}>{rooms.length}</span></h2>
            {rooms.length > 0 && addRoom}
          </div>
          {!rooms.length ? (
            <EmptyState scene="rooms" title="No items yet"
              description="Add a room or facility to set rates, guest limits and the number of units available.">
              {addRoom}
            </EmptyState>
          ) : (
            <>
              <StaffTableFilters searchLabel="Search spaces" placeholder="Search spaces" search={search}
                onSearchChange={(value) => { setSearch(value); setOffset(0); }} onClear={search || filter !== 'all' ? clear : undefined}>
                <StaffTableFilterSelect label="Availability tonight" options={{ open: 'Available', full: 'Unavailable' }} value={filter}
                  onChange={(value) => { setFilter(value); setOffset(0); }} />
              </StaffTableFilters>
              <Table variant="secondary" className={table.table} style={{ '--room-page-size': pageSize } as CSSProperties}>
                {mobile ? (
                  <ul className={list.rows} aria-label="Rooms and facilities">
                    {!visibleRooms.length && <li role="status" className={table.empty}>No items match your filters.</li>}
                    {visibleRooms.map(({ room, available }) => (
                      <li key={room.id} className={list.row}>
                        <div className={list.line}>
                          <SpaceName name={compactAccommodationName(room.name)} photoIds={room.photoIds} />
                          {canManage && (
                            <Button variant="outline" aria-haspopup="dialog" aria-label={`Edit ${compactAccommodationName(room.name)}`}
                              onPress={() => setEditor({ kind: 'room', room })}><StaffIcon name="edit" />Edit</Button>
                          )}
                        </div>
                        {unitDetails(room)}
                        <span className={list.meta}>{labels.get(categoryId(room))} · {room.occupancy} guests each</span>
                        <div className={list.line}>
                          <div>{!ratesFor(room).length && 'Rate needed'}{ratesFor(room).map(rate => (
                            <div key={rate.kind} className={styles.price}>{formatMoney(rate.price)} / {rateSuffix(rate)}</div>
                          ))}</div>
                          <span className={available ? styles.free : list.meta}>
                            {available === null ? 'Timed only' : `${available} available tonight`}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Table.ScrollContainer className={table.scroll}>
                    <Table.Content aria-label="Rooms & facilities" className={table.content}>
                      <Table.Header>
                        <Table.Column isRowHeader className={`${table.column} ${styles.name}`}>Item</Table.Column>
                        <Table.Column className={table.column}>Units</Table.Column>
                        <Table.Column className={table.column}>Guests</Table.Column>
                        <Table.Column className={`${table.column} ${styles.rate}`}>Rates</Table.Column>
                        <Table.Column className={table.column}>Tonight</Table.Column>
                        {canManage ? <Table.Column className={`${table.column} ${styles.action}`}>Action</Table.Column> : null}
                      </Table.Header>
                      <Table.Body renderEmptyState={() => <p className={table.empty}>No items match your filters.</p>}>
                        {visibleRooms.map(({ room, available }) => (
                          <Table.Row key={room.id} id={room.id} className={table.row}>
                            <Table.Cell className={table.cell}>
                              <SpaceName name={compactAccommodationName(room.name)} photoIds={room.photoIds}>
                                <small>{labels.get(categoryId(room))}</small>
                                <small className={styles.mobileDetails}>{room.capacity} {room.capacity === 1 ? 'unit' : 'units'} &middot; {room.occupancy} guests each</small>
                              </SpaceName>
                              <div className={styles.mobileDetails}>{unitDetails(room)}</div>
                            </Table.Cell>
                            <Table.Cell className={table.cell}>{unitDetails(room)}</Table.Cell>
                            <Table.Cell className={table.cell}>{room.occupancy}</Table.Cell>
                            <Table.Cell className={table.cell}>{!ratesFor(room).length && 'Rate needed'}{ratesFor(room).map(rate =>
                              <div key={rate.kind} className={styles.price}>{formatMoney(rate.price)} / {rateSuffix(rate)}</div>)}</Table.Cell>
                            <Table.Cell className={table.cell}><span className={available ? styles.free : table.secondary}>{available === null ? 'Timed only' : available + ' / ' + room.capacity}</span></Table.Cell>
                            {canManage ? <Table.Cell className={table.cell}><Button className={styles.edit} aria-haspopup="dialog" size="sm" variant="outline"
                              aria-label={`Edit ${compactAccommodationName(room.name)}`} onPress={() => setEditor({ kind: 'room', room })}><StaffIcon name="edit" /><span>Edit</span></Button></Table.Cell> : null}
                          </Table.Row>
                        ))}
                      </Table.Body>
                    </Table.Content>
                  </Table.ScrollContainer>
                )}
                <StaffTableFooter pageSize={pageSize} ariaLabel="Item pages" label="item" total={matches.length}
                  page={first / pageSize + 1} onPageChange={(value) => setOffset((value - 1) * pageSize)} />
              </Table>
            </>
          )}
        </Card>
        <Card className={`${page.tile} ${styles.panel} ${styles.maintenance}`}>
          <div className={styles.line}>
            <h2 id="maintenance" className="scroll-mt-20">Maintenance</h2>
            {canManage && <Button isDisabled={!rooms.length} aria-haspopup="dialog" onPress={() => setEditor({ kind: 'block' })}><StaffIcon name="maintenance" />Block units</Button>}
          </div>
          {!blocks.length && <p className={table.secondary}>No active or upcoming blocks.</p>}
          <ul>{blocks.slice((currentBlockPage - 1) * pageSize, currentBlockPage * pageSize).map(({ room, block }) => (
            <li key={block.id} className={styles.block}>
              <div><strong>{compactAccommodationName(room.name)} · {unitName(room, block.unitId)}</strong><small>{block.reason}</small></div>
              <div><span data-kind={block.kind}>{blockStart(block) > now ? 'Scheduled' : block.kind === 'out' ? 'Out of service' : 'Under maintenance'}</span>
                <small>{shortDate.format(new Date(block.arrival))} {formatArrivalTime(block.startMinute ?? 0)} · Reopens {formatDate(block.departure)} {formatArrivalTime(block.endMinute ?? 0)}</small></div>
              {canManage && <Button aria-haspopup="dialog" size="sm" variant="outline" onPress={() => setEditor({ kind: 'release', room, block })}>
                {blockStart(block) > now ? 'Cancel block' : 'Reopen'}</Button>}
            </li>
          ))}</ul>
          {blocks.length > pageSize && <StaffTableFooter pageSize={pageSize} ariaLabel="Maintenance pages" label="block" total={blocks.length}
            page={currentBlockPage} onPageChange={setBlockPage} />}
        </Card>
      </div>
      <Availability rooms={rooms} reservations={reservations} today={today} />
    </div>
    {editor && canManage && <RoomDialog editor={editor} close={() => setEditor(undefined)} onAdded={clear} />}
  </>;
}
