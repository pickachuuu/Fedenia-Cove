import type { ActivityRow } from '../../../../../../supabase/functions/_shared/activity';
import type { Reservation } from '../../../features/reservations/preview-data';

const milestones = new Set([
  'Reservation created', 'Stay details updated', 'Expected arrival time updated',
  'Expected arrival time cleared', 'Guest checked in', 'Guest checked out', 'Check-in undone',
  'Reservation cancelled', 'Guest marked as no-show', 'Entire resort hold expired', 'Website hold expired',
]);

export type BookingEvent = ActivityRow & { source: Reservation['source'] };

export function bookingEvents(reservations: Reservation[]): BookingEvent[] {
  const events: BookingEvent[] = [];
  for (const { reference, source, activity } of reservations) {
    // History is newest first. Index from the oldest end so IDs survive new entries.
    activity.forEach(({ message, at }, index) => {
      if (!milestones.has(message)) return;
      // Older staff-side expiry runs used the resort label for both sources.
      const action = message === 'Entire resort hold expired' && source === 'website'
        ? 'Website hold expired'
        : message === 'Reservation created'
        ? source === 'website' ? 'New website booking' : 'New staff booking'
        : message;
      events.push({
        id: reference + '-' + (activity.length - index), at, source, module: 'reservations',
        action, target: reference, actor: '', details: [],
      });
    });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
