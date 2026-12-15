import type { DemoChange } from '../_shared/demo/commands.ts';
import { applyPolicy, availableUnits } from '../_shared/demo/preview-data.ts';
import { validateRoom } from '../_shared/demo/room-inventory.ts';
import { canPerformReservationAction } from '../_shared/demo/reservation-permissions.ts';
import type { createWorkspace } from '../_shared/demo/workspace.ts';
import type { StaffPermission } from '../_shared/staff-permissions.ts';

type RoomChange = Extract<DemoChange, { kind: 'room' | 'block' | 'release' }>;
type Workspace = ReturnType<typeof createWorkspace>;

export function allowed(change: DemoChange, role: string, permissions: readonly StaffPermission[]) {
  switch (change.kind) {
    case 'policy':
    case 'room':
    case 'block':
    case 'release':
      return role === 'resort_admin' && permissions.includes('accommodations.view');
    case 'read-notifications':
      return permissions.includes('reservations.view');
    case 'create':
      return permissions.includes('reservations.view') && permissions.includes('reservations.create');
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
    const { category, name, capacity, occupancy, nightlyPrice } = change;
    if (room?.rates && !change.rates) return 'Refresh the app before editing this accommodation.';
    const rates = change.rates;
    const updated = applyPolicy({ ...room, customHours: change.customHours, customCleaning: change.customCleaning,
      minimumNights: change.minimumNights ?? 1, id: room?.id ?? category + '-' + crypto.randomUUID(), name, capacity, occupancy,
      rates, cleaning: change.cleaning ?? 0, nightlyPrice: rates ? rates.find(rate => rate.kind === 'overnight')?.price ?? 0 : nightlyPrice }, store.getState().policy);
    const error = validateRoom(updated, rooms, reservations, startDate);
    if (error) return error;
    store.setState({ rooms: room ? rooms.map((item) => item === room ? updated : item) : [updated, ...rooms] });
    return;
  }
  if (!room) return 'Select a room type.';
  let blocks = room.blocks ?? [];
  if (change.kind === 'block') {
    const block = change.block;
    if (block.arrival < startDate || block.departure <= block.arrival) return 'Choose valid closure dates.';
    if (block.units > availableUnits(room, block, reservations, undefined, true)) return 'There are too few free units for this block.';
    blocks = [...blocks, { ...block, id: crypto.randomUUID() }];
  } else {
    if (!blocks.some((block) => block.id === change.blockId && block.departure > startDate)) return 'Block no longer active.';
    blocks = blocks.filter((block) => block.id !== change.blockId);
  }
  store.setState({ rooms: rooms.map((item) => item === room ? { ...room, blocks } : item) });
}

export function applyChange(store: Workspace, change: DemoChange): { error?: string; reference?: string } {
  const state = store.getState();
  switch (change.kind) {
    case 'room':
    case 'block':
    case 'release':
      return { error: editRoom(store, change) };
    case 'policy':
      store.setState({ policy: change.policy, rooms: state.rooms.map(room => applyPolicy(room, change.policy)) });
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
