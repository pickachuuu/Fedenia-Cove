import type { AccommodationType, Assignment, PhysicalUnit, Reservation, RoomBlock, Stay, Unit } from './preview-data.ts';
import { begins, dayMinute, ends } from './rates.ts';

// Same civil-minute scale as the Manila-local booking schedules in rates.ts.
export const localMinute = (at = Date.now()) => Math.floor(at / 60000) + 480;
export const blockStart = (b: Omit<RoomBlock, 'id'>) => dayMinute(b.arrival) + (b.startMinute ?? 0);
export const blockEnd = (b: Omit<RoomBlock, 'id'>) => Math.min(dayMinute(b.departure) + (b.endMinute ?? 0),
  b.releasedAt ? Math.max(blockStart(b), localMinute(Date.parse(b.releasedAt))) : Infinity);
export const activeUnits = (room: AccommodationType) => room.physical?.filter(u => !u.archived) ?? [];
export const activeBooking = (r: Reservation) => r.status === 'confirmed' || r.status === 'pending';
export const unitName = (room: AccommodationType, id?: string) => room.physical?.find(u => u.id === id)?.name;
export function assignmentLabel(line: Unit, rooms: AccommodationType[]) {
  const a = line.assignment;
  const room = rooms.find(r => r.id === line.type);
  return a && ((room && unitName(room, a.unitId)) || a.name);
}

type Span = { start: number; end: number; label: string; reference?: string };
// A modification owns the union of both stays until payment. Keep the
// proposal inside its parent so it never counts as a second sale or guest.
export function modificationHold(r: Reservation, now = Date.now()) {
  if (r.status !== 'confirmed') return;
  if (r.inventoryHold && Date.parse(r.inventoryHold.until) > now) return r.inventoryHold;
  return r.requests?.find(q => q.status === 'paying' && q.payment && Date.parse(q.payment.until) > now)?.payment;
}

function occupancy(r: Reservation) {
  const inHouse = r.checkedInAt && !r.checkedOutAt;
  const start = r.checkedInAt ? Math.min(begins(r), localMinute(Date.parse(r.checkedInAt))) : begins(r);
  const end = Math.max(ends(r), r.checkedOutAt ? localMinute(Date.parse(r.checkedOutAt)) : inHouse ? localMinute() + 1 : 0);
  return { start, end, inHouse };
}

export function commitments(room: AccommodationType, id: string, reservations: Reservation[], skip?: string): Span[] {
  const spans: Span[] = [];
  for (const b of room.blocks ?? []) {
    if (b.unitId && b.unitId !== id) continue;
    if (blockEnd(b) > blockStart(b)) spans.push({ start: blockStart(b), end: blockEnd(b), label: b.kind === 'out' ? 'Out of service' : 'Maintenance' });
  }
  for (const r of reservations) {
    if (!activeBooking(r) || r.reference === skip) continue;
    const held = modificationHold(r)?.held;
    const heldLine = held?.units.find(u => u.type === room.id && u.assignment?.unitId === id);
    if (held && heldLine) spans.push({ start: begins(held), end: ends(held) + (heldLine.cleaning ?? 0),
      reference: r.reference, label: 'Change payment hold' });
    const line = r.units.find(u => u.type === room.id && (!u.assignment || u.assignment.unitId === id));
    if (!line && !r.wholeResort) continue;
    const { start, end: checkout, inHouse } = occupancy(r);
    const buffer = line?.cleaning ?? (r.wholeResort ? room.cleaning ?? 0 : 0);
    spans.push({ start, end: checkout, reference: r.reference, label: inHouse ? 'Occupied' : 'Reserved' });
    if (buffer) spans.push({ start: checkout, end: checkout + buffer, label: 'Cleaning', reference: r.reference });
  }
  return spans.sort((a, b) => a.start - b.start);
}

// Prefer adjoining stays, then a single open-ended gap, then the tightest bounded gap.
export function freeUnits(room: AccommodationType, start: number, end: number, reservations: Reservation[], skip?: string) {
  if (!(start < end)) return [];
  return activeUnits(room).flatMap(unit => {
    let left = -Infinity, right = Infinity;
    for (const span of commitments(room, unit.id, reservations, skip)) {
      if (span.end <= start) left = Math.max(left, span.end);
      else if (span.start >= end) right = Math.min(right, span.start);
      else return [];
    }
    const gaps = Number(left !== start && isFinite(left)) + Number(right !== end && isFinite(right));
    const adjacent = Number(left === start) + Number(right === end);
    return [{ unit, gaps, adjacent, space: right - left }];
  }).sort((a,b) => b.adjacent - a.adjacent || a.gaps - b.gaps || a.space - b.space).map(x => x.unit);
}

export type Choices = Record<string, string[]>;
export type Move = { reference: string; lineId: string; target: string; reason: string };
export function assignLines(lines: Unit[], stay: Stay, rooms: AccommodationType[], reservations: Reservation[],
  previous?: Reservation, choices: Choices = {}, persist = false): Unit[] | string {
  const assigned: Unit[] = [];
  for (const room of rooms) {
    const group = lines.filter(line => line.type === room.id);
    if (!group.length) continue;
    if (!room.physical) { assigned.push(...group); continue; }
    const old = previous?.units.filter(line => line.type === room.id) ?? [];
    const picks = Object.hasOwn(choices, room.id) ? choices[room.id] : [];
    const reserved = new Set(picks.filter(Boolean));
    if (picks.length > group.length || reserved.size !== picks.filter(Boolean).length) return 'Choose a different room for each guest unit.';
    const taken = new Set<string>();
    const preferred = old.map((line,i) => picks[i] === undefined ? line.assignment?.unitId : undefined);
    for (const [i, line] of group.entries()) {
      const prior = old[i];
      const from = begins(stay), until = ends(stay);
      const available = freeUnits(room, from, until + (line.cleaning ?? 0), reservations, previous?.reference)
        .filter(u => !taken.has(u.id) && (!reserved.has(u.id) || u.id === picks[i]));
      const required = picks[i] || (picks[i] === undefined && prior?.assignment?.locked ? preferred[i] : undefined);
      const unit = required ? available.find(u => u.id === required) :
        available.find(u => u.id === preferred[i]) ?? available.find(u => !preferred.includes(u.id)) ?? available[0];
      if (!unit) return 'No continuous assignment for ' + room.name + '. Review the dates and room choices.';
      if (previous?.checkedInAt && unit.id !== prior?.assignment?.unitId) return 'Occupied rooms cannot be reassigned.';
      taken.add(unit.id);
      const original = prior?.assignment;
      const same = picks[i] === undefined && original?.unitId === unit.id;
      const assignment: Assignment = { unitId: unit.id, name: same ? original.name : unit.name, from, until,
        source: same ? original.source : picks[i] ? 'manual' : 'auto', locked: same ? original.locked : !!picks[i] };
      assigned.push({ ...line, lineId: prior?.lineId ?? (persist ? crypto.randomUUID() : undefined), assignment });
    }
  }
  if (assigned.length !== lines.length || Object.keys(choices).some(id => !lines.some(l => l.type === id))) return 'Refresh the available inventory.';
  return assigned;
}

export function moveBooking(r: Reservation, move: Move, rooms: AccommodationType[], reservations: Reservation[], actor: string, automatic = false) {
  const line = r.units.find(u => u.lineId === move.lineId);
  const room = rooms.find(room => room.id === line?.type);
  const before = line?.assignment;
  if (!room || !line || !before || r.wholeResort || !activeBooking(r) || r.checkedInAt || r.checkedOutAt ||
      (automatic && (before.locked || begins(r) <= localMinute()))) return 'This assignment cannot be moved.';
  const next = freeUnits(room, begins(r), ends(r) + (line.cleaning ?? 0), reservations, r.reference)
    .find(u => u.id === move.target && !r.units.some(l => l !== line && l.assignment?.unitId === u.id));
  if (!next || next.id === before.unitId || !move.reason.trim()) return 'Choose an available room and provide a reason.';
  const assignment: Assignment = { ...before, unitId: next.id, name: next.name, locked: !automatic, source: automatic ? 'auto' : 'manual' };
  const change = { label: 'Room assignment', previous: unitName(room, before.unitId) ?? before.name, value: next.name };
  return { ...r, units: r.units.map(l => l === line ? { ...l, assignment } : l),
    activity: [{ message: 'Room reassigned · ' + move.reason.trim(), actor, at: new Date().toISOString(), changes: [change] }, ...r.activity] };
}

export function suggestMove(room: AccommodationType, start: number, end: number, reservations: Reservation[], skip?: string): Move | undefined {
  for (const unit of activeUnits(room)) {
    const conflicts = commitments(room, unit.id, reservations, skip).filter(s => s.start < end && s.end > start);
    const ref = conflicts[0]?.reference;
    if (!ref || conflicts.some(s => s.reference !== ref)) continue;
    const booking = reservations.find(r => r.reference === ref)!;
    if (modificationHold(booking)) continue;
    const lines = booking.units.filter(l => l.type === room.id);
    const line = lines.find(l => l.assignment?.unitId === unit.id);
    if (!line?.lineId || line.assignment?.locked || booking.wholeResort || booking.checkedInAt || begins(booking) <= localMinute()) continue;
    const target = freeUnits(room, begins(booking), ends(booking) + (line.cleaning ?? 0), reservations)
      .find(u => !freeUnits(room, start, end, reservations, skip).some(f => f.id === u.id));
    if (target) return { reference: ref, lineId: line.lineId, target: target.id, reason: 'Make room for a continuous stay' };
  }
}

export function checkInProblem(r: Reservation, rooms: AccommodationType[], reservations: Reservation[]) {
  const now = localMinute();
  const seen = new Set<string>();
  for (const line of r.units) {
    const room = rooms.find(t => t.id === line.type);
    if (!room) return 'Unknown space.';
    if (!room.physical) continue;
    const id = line.assignment?.unitId;
    if (!id || seen.has(id) || !activeUnits(room).some(u => u.id === id)) return 'Assign each room before check-in.';
    seen.add(id);
    if (reservations.some(other => other.reference !== r.reference && other.checkedInAt && !other.checkedOutAt &&
        activeBooking(other) && (other.wholeResort || other.units.some(u => u.assignment?.unitId === id)))) {
      return unitName(room, id) + ' still has an in-house guest.';
    }
    if (!freeUnits(room, Math.min(now, begins(r)), ends(r) + (line.cleaning ?? 0), reservations, r.reference).some(u => u.id === id))
      return unitName(room, id) + ' is blocked, occupied or still being cleaned.';
  }
}

export function inventoryNames(name: string, capacity: number) {
  const examples: Record<string, [string, number]> = {
    'Amihan Beach Cottage': ['Cottage',101], 'Habagat Pool Villa': ['Villa',101], 'Coral Family Loft': ['Loft',101],
    'Pearl Garden Room': ['Room',201], 'Sunset Cove Villa': ['Villa',201], 'Bougainvillea Suite': ['Suite',301],
  };
  const [prefix, first] = Object.hasOwn(examples, name) ? examples[name] : [name.replace(/^Sample /,''), 1] as const;
  return Array.from({ length: capacity }, (_, i) => prefix + ' ' + (first + i));
}

// Interval partitioning for the first conversion. Do not reassign existing inventory on subsequent runs.
export function migrateInventory(rooms: AccommodationType[], reservations: Reservation[]) {
  if (rooms.every(r => r.physical)) return { rooms, reservations };
  if (rooms.some(r => r.physical) || reservations.some(r => r.units.some(l => l.assignment))) throw Error('Incomplete unit migration');
  const migrated = structuredClone({ rooms, reservations });
  const names = new Set<string>();
  for (const room of migrated.rooms) {
    const units: PhysicalUnit[] = inventoryNames(room.name, room.capacity).map(name => ({ id: crypto.randomUUID(), name }));
    for (const u of units) {
      const key = u.name.trim().toLowerCase();
      if (names.has(key)) throw Error('Duplicate physical unit name');
      names.add(key);
    }
    room.physical = units;
    const tasks: { start: number; end: number; set(u: PhysicalUnit): void }[] = [];
    room.blocks = (room.blocks ?? []).flatMap(b => Array.from({length:b.units}, (_,i) => {
      const block: RoomBlock = { ...b, units: 1, id: i ? crypto.randomUUID() : b.id };
      tasks.push({ start:blockStart(b), end:blockEnd(b), set: u => { block.unitId = u.id; } });
      return block;
    }));
    for (const r of migrated.reservations) for (const line of r.units.filter(l => l.type === room.id)) {
      line.lineId = crypto.randomUUID();
      if (!activeBooking(r)) continue;
      const { start, end } = occupancy(r);
      tasks.push({ start, end: end + (line.cleaning ?? 0), set: u => {
        line.assignment = { unitId: u.id, name: u.name, from: begins(r), until: ends(r), source:'migration', locked:!!r.checkedInAt };
      } });
    }
    const available = units.map(() => -Infinity);
    for (const task of tasks.sort((a,b) => a.start - b.start || b.end - a.end)) {
      if (!(task.start < task.end)) throw Error('Invalid commitment in ' + room.name);
      const index = available.findIndex(t => t <= task.start);
      if (index < 0) throw Error('Conflicting commitments in ' + room.name);
      task.set(units[index]);
      available[index] = task.end;
    }
  }
  if (migrated.reservations.some(r => activeBooking(r) && r.units.some(u => !u.assignment))) throw Error('Missing accommodation type');
  return migrated;
}
