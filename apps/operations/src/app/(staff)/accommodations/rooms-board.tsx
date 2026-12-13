'use client';

import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Table } from '@heroui/react/table';
import { useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';
import {
  addDays, availableUnits, compactAccommodationName, formatDate, formatMoney,
  type AccommodationType, type Reservation,
} from '../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import page from '../staff-page.module.css';
import { StaffTableFilters, StaffTableFilterSelect } from '../staff-table-filters';
import { StaffTableFooter } from '../staff-table-footer';
import table from '../staff-table.module.css';
import { RoomDialog, type Editor } from './room-dialog';
import styles from './accommodations-layout.module.css';

const pageSize = 5;

const icons = {
  rooms: 'M2 19V6m20 13v-6a3 3 0 0 0-3-3h-8v6M2 16h20M8 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  service: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7.5 12l3 3 6-6',
  maintenance: 'M21 6a6 6 0 0 1-7.5 7.5L6 21a2.1 2.1 0 0 1-3-3l7.5-7.5A6 6 0 0 1 18 3l-4 4 3 3z',
  out: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M5 5l14 14',
  edit: 'M15 5l4 4M4 16 17 3a2.8 2.8 0 0 1 4 4L8 20l-5 1z',
  back: 'm15 6-6 6 6 6',
  next: 'm9 6 6 6-6 6',
};
function Icon({ name }: { name: keyof typeof icons }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]} /></svg>;
}

const shortDate = new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('en-PH', { weekday: 'short', timeZone: 'UTC' });

function Availability({ rooms, reservations, today }: {
  rooms: AccommodationType[]; reservations: Reservation[]; today: string;
}) {
  const [start, setStart] = useState(today);
  const end = addDays(start, 6);
  const total = rooms.reduce((sum, room) => sum + room.capacity, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const arrival = addDays(start, i);
    const stay = { arrival, departure: addDays(arrival, 1) };
    const available = rooms.reduce((sum, room) => sum + availableUnits(room, stay, reservations), 0);
    const blocked = rooms.reduce((sum, room) => sum + room.capacity - availableUnits(room, stay, []), 0);
    return { arrival, available, blocked, booked: total - available - blocked };
  });
  return (
    <Card className={`${page.tile} ${styles.panel} ${styles.availability}`}>
      <div className={styles.line}>
        <h2>Booking availability</h2>
        <Button size="sm" variant="outline" onPress={() => setStart(today)} isDisabled={start === today}>Today</Button>
      </div>
      <div className={styles.line}>
        <Button size="sm" variant="outline" isIconOnly aria-label="Previous week" isDisabled={start === today}
          onPress={() => setStart(addDays(start, -7))}><Icon name="back" /></Button>
        <strong aria-live="polite">{shortDate.format(new Date(start))} – {formatDate(end)}</strong>
        <Button size="sm" variant="outline" isIconOnly aria-label="Next week" onPress={() => setStart(addDays(start, 7))}><Icon name="next" /></Button>
      </div>
      <div className={styles.legend}><span>Available</span><span>Booked or held</span><span>Blocked</span></div>
      <ul className={styles.days}>
        {days.map(({ arrival, available, booked, blocked }) => (
          <li key={arrival} data-today={arrival === today || undefined}>
            <div className={styles.line}>
              <span>{arrival === today ? 'Today' : weekday.format(new Date(arrival))}, {shortDate.format(new Date(arrival))}</span>
              <strong>{available} of {total} available</strong>
            </div>
            <div aria-hidden="true" className={styles.bar}>
              <span style={{ flex: available }} /><span style={{ flex: booked }} /><span style={{ flex: blocked }} />
            </div>
            <small>{booked} booked or held · {blocked} blocked</small>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function RoomsBoard({ canManage }: { canManage: boolean }) {
  const { enabled, workspace } = useReservationPreview();
  const rooms = useStore(workspace, (state) => state.rooms);
  const reservations = useStore(workspace, (state) => state.reservations);
  const today = useStore(workspace, (state) => state.startDate);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [blockPage, setBlockPage] = useState(1);
  const [offset, setOffset] = useState(0);
  const [editor, setEditor] = useState<Editor>();
  const total = rooms.reduce((sum, room) => sum + room.capacity, 0);
  const blocks = rooms.flatMap((room) => (room.blocks ?? []).map((block) => ({ room, block })))
    .filter(({ block }) => block.departure > today)
    .sort((a, b) => a.block.arrival.localeCompare(b.block.arrival));
  const currentBlockPage = Math.min(blockPage, Math.max(1, Math.ceil(blocks.length / pageSize)));
  const active = blocks.filter(({ block }) => block.arrival <= today);
  const count = (kind: string) => active.reduce((sum, { block }) => sum + (block.kind === kind ? block.units : 0), 0);
  const maintenance = count('maintenance');
  const out = count('out');
  const stats = [
    ['Total rooms', total, 'rooms'], ['In service', total - maintenance - out, 'service'],
    ['Under maintenance', maintenance, 'maintenance'], ['Out of service', out, 'out'],
  ] as const;
  const query = search.trim().toLowerCase();
  const matches = rooms.map((room) => ({
    room, available: availableUnits(room, { arrival: today, departure: addDays(today, 1) }, reservations),
  })).filter(({ room, available }) => [room.name, compactAccommodationName(room.name)].some((name) => name.toLowerCase().includes(query))
    && (filter === 'all' || (filter === 'open' ? available > 0 : available === 0)));
  const first = Math.min(offset, Math.max(0, Math.floor((matches.length - 1) / pageSize) * pageSize));
  const visibleRooms = matches.slice(first, first + pageSize);
  function clear() { setSearch(''); setFilter('all'); setOffset(0); }

  if (!enabled) return <><h1 className={page.title} id="rooms-heading">Rooms</h1><p>Live room inventory is not configured yet.</p></>;

  return <>
    <div className={styles.line}>
      <h1 id="rooms-heading" className={page.title}>Rooms</h1>
      <span className={styles.preview}>Sample inventory · Changes reset on reload</span>
    </div>
    <div className={`${page.grid} ${styles.board}`}>
      <section className={`${page.grid} ${styles.metrics}`} aria-label="Room stats today">
        {stats.map(([label, value, icon]) => (
          <Card key={label} className={`${page.tile} ${styles.metric}`} data-compact data-kind={icon}>
            <h2><Icon name={icon} />{label}</h2><strong>{value}</strong>
          </Card>
        ))}
      </section>
      <div className={styles.lists}>
        <Card className={`${page.tile} ${styles.panel} ${styles.roomTypes}`}>
          <div className={styles.line}>
            <h2>Room types <span className={styles.count}>{rooms.length}</span></h2>
            {canManage && <Button aria-haspopup="dialog" onPress={() => setEditor({ kind: 'room' })}><Icon name="rooms" />Add room type</Button>}
          </div>
          <StaffTableFilters searchLabel="Search room types" placeholder="Search room types" search={search}
            onSearchChange={(value) => { setSearch(value); setOffset(0); }} onClear={search || filter !== 'all' ? clear : undefined}>
            <StaffTableFilterSelect label="Availability today" options={{ open: 'Available', full: 'Unavailable' }} value={filter}
              onChange={(value) => { setFilter(value); setOffset(0); }} />
          </StaffTableFilters>
          <Table variant="secondary" className={table.table} style={{
            '--room-page-size': pageSize, '--visible-rooms': Math.max(1, visibleRooms.length),
          } as CSSProperties}>
            <Table.ScrollContainer className={table.scroll}>
              <Table.Content aria-label="Room types" className={table.content}>
                <Table.Header>
                  <Table.Column isRowHeader className={`${table.column} ${styles.name}`}>Room type</Table.Column>
                  <Table.Column className={table.column}>Units</Table.Column>
                  <Table.Column className={table.column}>Sleeps</Table.Column>
                  <Table.Column className={`${table.column} ${styles.rate}`}>Nightly rate</Table.Column>
                  <Table.Column className={table.column}>Available</Table.Column>
                  {canManage ? <Table.Column className={`${table.column} ${styles.action}`}>Action</Table.Column> : null}
                </Table.Header>
                <Table.Body renderEmptyState={() => <p className={table.empty}>No room types match your filters.</p>}>
                  {visibleRooms.map(({ room, available }) => (
                    <Table.Row key={room.id} id={room.id} className={table.row}>
                      <Table.Cell className={table.cell}><strong>{compactAccommodationName(room.name)}</strong>
                        <small className={styles.mobileDetails}>{room.capacity} {room.capacity === 1 ? 'unit' : 'units'} &middot; Sleeps {room.occupancy} each</small>
                      </Table.Cell>
                      <Table.Cell className={table.cell}>{room.capacity}</Table.Cell>
                      <Table.Cell className={table.cell}>{room.occupancy}</Table.Cell>
                      <Table.Cell className={table.cell}>{formatMoney(room.nightlyPrice)}</Table.Cell>
                      <Table.Cell className={table.cell}><span className={available ? styles.free : table.secondary}>{available} / {room.capacity}</span></Table.Cell>
                      {canManage ? <Table.Cell className={table.cell}><Button className={styles.edit} aria-haspopup="dialog" size="sm" variant="outline"
                        aria-label={`Edit ${compactAccommodationName(room.name)}`} onPress={() => setEditor({ kind: 'room', room })}><Icon name="edit" /><span>Edit</span></Button></Table.Cell> : null}
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
            <StaffTableFooter pageSize={pageSize} ariaLabel="Room type pages" label="room type" total={matches.length}
              page={first / pageSize + 1} onPageChange={(value) => setOffset((value - 1) * pageSize)} />
          </Table>
        </Card>
        <Card className={`${page.tile} ${styles.panel} ${styles.maintenance}`}>
          <div className={styles.line}>
            <h2>Maintenance</h2>
            {canManage && <Button aria-haspopup="dialog" size="sm" variant="outline" onPress={() => setEditor({ kind: 'block' })}><Icon name="maintenance" />Block rooms</Button>}
          </div>
          {!blocks.length && <p className={table.secondary}>No active or upcoming room blocks.</p>}
          <ul>{blocks.slice((currentBlockPage - 1) * pageSize, currentBlockPage * pageSize).map(({ room, block }) => (
            <li key={block.id} className={styles.block}>
              <div><strong>{compactAccommodationName(room.name)} · {block.units} {block.units === 1 ? 'unit' : 'units'}</strong><small>{block.reason}</small></div>
              <div><span data-kind={block.kind}>{block.arrival > today ? 'Scheduled' : block.kind === 'out' ? 'Out of service' : 'Under maintenance'}</span>
                <small>{shortDate.format(new Date(block.arrival))} · Reopens {formatDate(block.departure)}</small></div>
              {canManage && <Button aria-haspopup="dialog" size="sm" variant="outline" onPress={() => setEditor({ kind: 'release', room, block })}>
                {block.arrival > today ? 'Cancel block' : 'Reopen'}</Button>}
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
