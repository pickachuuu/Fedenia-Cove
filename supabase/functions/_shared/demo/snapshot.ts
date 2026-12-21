import type { DemoSnapshot } from './commands.ts';
import type { WorkspaceState } from './workspace.ts';
import type { StaffPermission } from '../staff-permissions.ts';

// Never serialize the workspace wholesale. Preview sessions use the same projection as the Edge Function.
export function staffSnapshot(state: WorkspaceState, version: number, permissions: readonly StaffPermission[]): DemoSnapshot {
  const { startDate, policy, rooms, reservations, notifications, guests, notes, communications } = state;
  const profiles = permissions.includes('guests.view');
  const bookings = permissions.includes('reservations.view');
  const inventory = bookings || permissions.includes('calendar.view') || permissions.includes('accommodations.view');
  return {
    startDate, version, policy: inventory ? (bookings || permissions.includes('accommodations.view') ? policy : {...policy,catalog:undefined}) : undefined, rooms: inventory ? rooms : [],
    guests: profiles ? guests : [],
    notes: notes.filter(note => note.guestId
      ? profiles && permissions.includes('guests.notes.view')
      : bookings && permissions.includes('reservations.notes.view')),
    communications: bookings && permissions.includes('communications.view') ? communications : [],
    notifications: bookings ? notifications : [],
    reservations: bookings ? reservations : !inventory ? [] : reservations.map(({ reference, status, arrival, departure, schedule, units, checkedInAt, checkedOutAt, wholeResort }) => ({
      reference, status, arrival, departure, schedule, checkedInAt, checkedOutAt, wholeResort,
      units: units.map(unit => ({ ...unit, nightlyPrice: 0, ratePrice: 0 })),
      guest: { name: 'Reserved', email: '', phone: '' },
      partySize: 0, total: 0, deposit: 0, deposits: [], activity: [], source: 'staff',
    })),
  };
}
