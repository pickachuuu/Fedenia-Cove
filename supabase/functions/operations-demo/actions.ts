import { activeUnits, activeBooking, blockStart, blockEnd, commitments, freeUnits, inventoryNames, localMinute, moveBooking, suggestMove, begins, ends } from '../_shared/demo/preview-data.ts';
import { bookingCancellation, bookingUpdate, makeConfirmation, confirmationError } from '../_shared/demo/communications.ts';
import { sameContact } from '../_shared/demo/preview-data.ts';
import type { DemoChange } from '../_shared/demo/commands.ts';
import { categoriesFor, changeCategory, applyPolicy } from '../_shared/demo/preview-data.ts';
import { validateRoom } from '../_shared/demo/room-inventory.ts';
import { canPerformReservationAction } from '../_shared/demo/reservation-permissions.ts';
import type { createWorkspace } from '../_shared/demo/workspace.ts';
import type { StaffPermission } from '../_shared/staff-permissions.ts';

type RoomChange = Extract<DemoChange, { kind: 'room' | 'block' | 'release' }>;
type Workspace = ReturnType<typeof createWorkspace>;

export function allowed(change: DemoChange, role: string, permissions: readonly StaffPermission[]) {
  const has = (key: StaffPermission) => permissions.includes(key);
  switch (change.kind) {
    case 'guest-edit': return has('guests.view') && has('guests.edit');
    case 'note': return 'guestId' in change.target
      ? has('guests.view') && has('guests.notes.view') && has('guests.notes.manage')
      : has('reservations.view') && has('reservations.notes.view') && has('reservations.notes.manage');
    case 'confirmation': return has('reservations.view') && has('communications.view') && has('communications.send');
    case 'category':
    case 'policy':
    case 'room':
    case 'block':
    case 'release':
      return role === 'resort_admin' && permissions.includes('accommodations.view');
    case 'read-notifications':
      return permissions.includes('reservations.view');
    case 'assign': return canPerformReservationAction(permissions, 'edit');
    case 'create':
      if (change.draft.move && !has('reservations.edit')) return false;
      return has('reservations.view') && has('reservations.create') && (!change.draft.guestId || has('guests.view'))
        && (!change.draft.note || (has('reservations.notes.view') && has('reservations.notes.manage')));
    default:
      if ('payment' in change && change.payment && !canPerformReservationAction(permissions, 'payment')) return false;
      return canPerformReservationAction(permissions, change.kind);
  }
}

function editRoom(store: Workspace, change: RoomChange) {
  const { rooms, reservations, startDate } = store.getState();
  const room = rooms.find((item) => item.id === change.id);
  if (change.id && !room) return 'Room type no longer exists.';
  if (change.kind === 'room') {
    const { name, capacity, occupancy, nightlyPrice } = change;
    const { policy } = store.getState();
    const categories = change.newCategory ? changeCategory(policy, rooms, change.newCategory) : categoriesFor(policy);
    if (typeof categories === 'string') return categories;
    const selected = change.newCategory ? categories.at(-1) : categories.find(item => item.id === change.category);
    if (!selected || selected.archived) return 'Choose an active category.';
    if (selected.facility && (!change.rates || change.rates.some(rate => rate.kind === 'overnight'))) {
      return 'Use day, fixed duration or hourly rates for a facility.';
    }
    if (room?.rates && !change.rates) return 'Refresh the app before editing this accommodation.';
    const rates = change.rates;
    const updated = applyPolicy({ ...room, ...(change.photoIds ? { photoIds: change.photoIds } : {}), customHours: change.customHours, customCleaning: change.customCleaning,
      minimumNights: change.minimumNights ?? 1, category: selected.id, facility: selected.facility, id: room?.id ?? crypto.randomUUID(), name, capacity, occupancy,
      rates, cleaning: change.cleaning ?? 0, nightlyPrice: rates ? rates.find(rate => rate.kind === 'overnight')?.price ?? 0 : nightlyPrice }, store.getState().policy);
    if (capacity > 999) return 'Use up to 999 units.';
    const previous = room?.physical ?? [];
    if (previous.length && !change.physical && capacity < room!.capacity) return 'Manage individual units to change capacity.';
    const extra = capacity - (room?.physical ? room.capacity : 0);
    const generated = inventoryNames(name, previous.length + extra).slice(previous.length);
    const input = change.physical ?? [...previous, ...generated.map(name => ({ name, id: undefined, archived: false }))];
    const ids = new Set(input.map(u => u.id).filter(Boolean));
    if (previous.some(u => !ids.has(u.id)) || input.some(u => u.id && !previous.some(old => old.id === u.id)) ||
        ids.size !== input.filter(u => u.id).length) return 'Refresh the list of rooms before saving.';
    const names = new Set(rooms.filter(r => r !== room).flatMap(r => r.physical?.map(u => u.name.toLowerCase()) ?? []));
    updated.physical = input.map(u => ({ ...u, name: u.name.trim().replace(/\s+/g, ' '), id: u.id ?? crypto.randomUUID() }));
    updated.capacity = activeUnits(updated).length;
    if (updated.capacity !== capacity) return 'Check the number of active units.';
    for (const u of updated.physical) {
      if (!u.name || names.has(u.name.toLowerCase())) return 'Give every unit a unique name.';
      names.add(u.name.toLowerCase());
      if (u.archived && room && !previous.find(p => p.id === u.id)?.archived &&
          (commitments(room, u.id, reservations).some(c => c.end > localMinute()) ||
          reservations.some(r => activeBooking(r) && r.checkedInAt && !r.checkedOutAt && r.units.some(l => l.assignment?.unitId === u.id))))
        return u.name + ' has an active or upcoming commitment.';
    }
    const error = validateRoom(updated, rooms, reservations, startDate);
    if (error) return error;
    store.setState({ policy: change.newCategory ? { ...policy, categories } : policy, rooms: room ? rooms.map((item) => item === room ? updated : item) : [updated, ...rooms] });
    return;
  }
  if (!room) return 'Select a room type.';
  let blocks = room.blocks ?? [];
  if (change.kind === 'block') {
    const block = change.block;
    const start = blockStart(block), end = blockEnd(block);
    if (block.arrival < startDate || end <= localMinute() || start >= end || !block.reason.trim()) return 'Choose a valid closure period and reason.';
    const available = freeUnits(room, start, end, reservations);
    const ids = block.unitIds ?? available.slice(0, block.units).map(u => u.id);
    if (ids.length !== block.units || new Set(ids).size !== ids.length || ids.some(id => !available.some(u => u.id === id)))
      return 'There are too few free units for this block.';
    if (start <= localMinute() && reservations.some(r => r.checkedInAt && !r.checkedOutAt && r.units.some(u => u.assignment && ids.includes(u.assignment.unitId))))
      return 'Check out the guest before closing the room.';
    const { unitIds: _, ...details } = block;
    blocks = [...blocks, ...ids.map(unitId => ({ ...details, unitId, units: 1, id: crypto.randomUUID() }))];
  } else {
    const existing = blocks.find(b => b.id === change.blockId);
    if (!existing || existing.releasedAt || blockEnd(existing) <= localMinute()) return 'Block no longer active.';
    blocks = blocks.map(b => b !== existing ? b : { ...b, releasedAt: new Date().toISOString(), releasedBy: store.getState().actor });
  }
  store.setState({ rooms: rooms.map((item) => item === room ? { ...room, blocks } : item) });
}

export function applyChange(store: Workspace, change: DemoChange, canSearch = true) {
  const before = store.getState();
  if (canSearch && change.kind === 'create' && !change.draft.guestId && !change.draft.separateGuest
    && before.guests.some(item => sameContact(item, change.draft.guest))) {
    return { error: 'Select the matching guest or create a separate profile.' };
  }
  if (change.kind === 'edit' && (change.draft.move || Object.keys(change.draft.choices ?? {}).length))
    return { error: 'Use Change room to reassign an existing stay.' };
  if (change.kind === 'assign' || change.kind === 'create' && change.draft.move) {
    const move = change.kind === 'assign' ? change.move : change.draft.move!;
    const original = before.reservations.find(r => r.reference === move.reference);
    if (!original) return { error: 'Reservation unavailable.' };
    if (change.kind === 'create') {
      const line = original.units.find(l => l.lineId === move.lineId);
      const room = before.rooms.find(r => r.id === line?.type);
      const stay = change.draft;
      if (!room || stay.wholeResort) return { error: 'Review the proposed move.' };
      const start = begins(stay), end = ends(stay) + (room.cleaning ?? 0);
      const proposal = suggestMove(room, start, end, before.reservations);
      if (!proposal || proposal.reference !== move.reference || proposal.lineId !== move.lineId || proposal.target !== move.target ||
          stay.quantities[room.id] !== freeUnits(room, start, end, before.reservations).length + 1)
        return { error: 'Availability changed. Review the proposed move.' };
    }
    const moved = moveBooking(original, move, before.rooms, before.reservations, before.actor, change.kind === 'create');
    if (typeof moved === 'string') return { error: moved };
    store.setState({ reservations: before.reservations.map(r => r === original ? moved : r) });
    if (change.kind === 'assign') return {};
  }
  const result = applyCommand(store, change);
  if (result.error && change.kind === 'create' && change.draft.move) store.setState(before);
  if (result.error || !['create', 'edit', 'payment', 'cancel'].includes(change.kind)) return result;
  const reference = result.reference ?? ('reference' in change ? change.reference : undefined);
  const booking = store.getState().reservations.find(item => item.reference === reference);
  if (!booking?.guestId) return result;
  const previous = before.reservations.find(item => item.reference === reference);
  let record;
  if (change.kind === 'cancel' && booking.status === 'cancelled') {
    record = bookingCancellation(booking, before.actor);
  } else if (booking.status !== 'confirmed') {
    return result;
  } else if (previous?.status === 'confirmed') {
    if (change.kind === 'edit') record = bookingUpdate(previous, booking, before.actor);
  } else if (!before.communications.some(item => item.reference === reference &&
    item.origin === 'automatic' && (item.kind ?? 'confirmation') === 'confirmation')) {
    record = makeConfirmation(booking, before.actor, 'automatic', crypto.randomUUID());
  }
  if (record) {
    store.setState({ communications: [record, ...before.communications] });
  }
  return result;
}

function applyCommand(store: Workspace, change: DemoChange): { error?: string; reference?: string } {
  const state = store.getState();
  switch (change.kind) {
    case 'assign': return { error: 'Review this assignment.' };
    case 'guest-edit': {
      const profile = state.guests.find(item => item.id === change.id);
      if (!profile) return { error: 'Guest profile unavailable.' };
      store.setState({ guests: state.guests.map(item => item === profile
        ? { ...profile, ...change.guest, updatedAt: new Date().toISOString() } : item) });
      return {};
    }
    case 'note': {
      const target = change.target;
      const exists = 'guestId' in target ? state.guests.some(item => item.id === target.guestId)
        : state.reservations.some(item => item.reference === target.reference);
      if (!exists) return { error: 'This record is no longer available.' };
      store.setState({ notes: [{ ...target, id: crypto.randomUUID(), actor: state.actor,
        at: new Date().toISOString(), body: change.body }, ...state.notes] });
      return {};
    }
    case 'confirmation': {
      const booking = state.reservations.find(item => item.reference === change.reference);
      if (!booking?.guestId) return { error: 'Reservation unavailable.' };
      const error = confirmationError(booking);
      if (error) return { error };
      if (state.communications.some(item => item.id === change.id)) return { error: 'Already simulated.' };
      store.setState({ communications: [makeConfirmation(booking, state.actor, 'manual', change.id), ...state.communications] });
      return {};
    }
    case 'room':
    case 'block':
    case 'release':
      return { error: editRoom(store, change) };
    case 'category': {
      const categories = changeCategory(state.policy, state.rooms, change);
      if (typeof categories === 'string') return { error: categories };
      store.setState({ policy: { ...state.policy, categories } });
      return {};
    }
    case 'policy':
      if (change.policy.exclusive?.day && change.policy.exclusive.day.end <= change.policy.exclusive.day.start) {
        return { error: 'Day use must end later on the same day.' };
      }
      store.setState({ policy: { ...state.policy, ...change.policy }, rooms: state.rooms.map(room => applyPolicy(room, change.policy)) });
      return {};
    case 'create':
      if (change.draft.arrival < state.startDate) return { error: 'Choose an arrival today or later.' };
      return state.createReservation(change.draft);
    case 'edit':
      return { error: state.updateReservation(change.reference, change.draft) };
    case 'payment':
      return { error: state.recordPayment(change.reference, change.payment.amount, change.payment.reference) };
    case 'check-in':
    case 'check-out':
      return { error: state.recordStayAction(change.reference, change.kind, change.payment) };
    case 'cancel':
    case 'no-show':
    case 'undo-check-in':
      return { error: state.recordException(change.reference, change.kind) };
    case 'read-notifications':
      state.markNotificationsRead(change.id);
      return {};
  }
}
