import { validExpectedArrival } from './rates.ts';
import { demoCatalog, retainRedemption, sameSelection, type Selection } from './commerce.ts';
import { assignLines, checkInProblem, migrateInventory, type Choices, type Move } from './physical.ts';
import { makeConfirmation, type Communication } from './communications.ts';
import type { GuestNote, GuestProfile } from './preview-data.ts';
import { sampleRooms } from './room-inventory.ts';
import { createStore } from 'zustand/vanilla';
import {
  reservationNotification, sampleReservationNotifications, type ReservationNotification, type ReservationNotificationEvent,
} from './reservation-notifications.ts';
import {
  addDays, defaultPolicy, type ResortPolicy, type AccommodationType, amountReceived, hasPaymentReference, bookingStatusChange, depositSummary, formatArrivalTime, formatMoney, isStayLocked, nextStayAction,
  offlineDepositMessage, offlinePaymentMessage, quoteStay, remainingBalance, reservationStayChanged,
  reservationExceptions, samplePastStays, sampleReservations, stayActivityChanges, stayStatusLabel,
  type Activity, type ActivityChange, type Guest, type Quantities, type Reservation, type ReservationException, type Stay, type StayAction, type WholeResortTerms,
} from './preview-data.ts';

export type ReservationDraft = Stay & { selection?:Selection; choices?: Choices; move?: Move; guest: Guest; guestId?: string; separateGuest?: boolean; note?: string; partySize: number; quantities: Quantities; expectedArrivalMinutes?: number; wholeResort?: WholeResortTerms };
export type CheckoutPayment = { amount: number; reference: string };
export type WorkspaceState = {
  actor: string;
  guests: GuestProfile[];
  notes: GuestNote[];
  communications: Communication[];
  startDate: string;
  policy: ResortPolicy;
  rooms: AccommodationType[];
  reservations: Reservation[];
  notifications: ReservationNotification[];
  markNotificationsRead(id?: string): void;
  expireHolds(): void;
  createReservation(draft: ReservationDraft): { reference: string } | { error: string };
  updateReservation(reference: string, draft: ReservationDraft): string | undefined;
  updateGuest(reference: string, guest: Guest): void;
  updateExpectedArrival(reference: string, minutes?: number): string | undefined;
  recordDeposit(reference: string, amount: number, paymentReference: string): string | undefined;
  recordPayment(reference: string, amount: number, paymentReference: string): string | undefined;
  recordStayAction(reference: string, action: StayAction, payment?: CheckoutPayment): string | undefined;
  recordException(reference: string, action: ReservationException, reason?: Reservation['cancellationReason']): string | undefined;
  cancelReservation(reference: string): string | undefined;
};



export function createWorkspace(startDate: string, actor: string, preview: boolean) {
  return createStore<WorkspaceState>()((set, get) => {
    const entry = (message: string, changes?: ActivityChange[]): Activity => ({ message, actor, at: new Date().toISOString(), changes });

    function withGuest(reservation: Reservation, guest: Guest): Reservation {
      const changes = [
        { label: 'Lead guest', previous: reservation.guest.name, value: guest.name },
        { label: 'Email', previous: reservation.guest.email, value: guest.email },
        { label: 'Contact number', previous: reservation.guest.phone, value: guest.phone },
      ].filter(({ previous, value }) => previous !== value).map(({ label, previous, value }) => ({
        label,
        value: value ? (previous ? 'Updated' : 'Added') : 'Removed',
      }));
      return { ...reservation, guest, activity: [entry('Guest details updated', changes), ...reservation.activity] };
    }

    function withExpectedArrival(reservation: Reservation, minutes?: number): Reservation {
      const previous = reservation.expectedArrivalMinutes;
      const activity = entry(minutes === undefined ? 'Expected arrival time cleared' : 'Expected arrival time updated', [{
        label: 'Expected arrival',
        previous: previous === undefined ? 'Not set' : formatArrivalTime(previous),
        value: minutes === undefined ? 'Not set' : formatArrivalTime(minutes),
      }]);
      return { ...reservation, expectedArrivalMinutes: minutes, activity: [activity, ...reservation.activity] };
    }

    function update(reference: string, change: (reservation: Reservation) => Reservation, event?: ReservationNotificationEvent) {
      set((state) => {
        const existing = state.reservations.find((item) => item.reference === reference);
        if (!existing) return state;
        const reservation = change(existing);
        if (existing.source === 'website' && existing.status === 'pending' && reservation.status === 'confirmed') {
          reservation.emailScheduleStartedAt = reservation.activity[0].at;
        }
        return {
          reservations: state.reservations.map((item) => item === existing ? retainRedemption(reservation) : item),
          notifications: event ? [reservationNotification(reservation, event), ...state.notifications] : state.notifications,
        };
      });
    }

    function expireHolds() {
      const now = Date.now();
      const source = get().reservations;
      // Availability checks also evaluate deadlines on read. Persist the
      // transition on staff refresh so no scheduler is required to free rooms.
      if (source.some(r => r.requests?.some(q => q.status === 'paying' && q.payment && Date.parse(q.payment.until) <= now))) {
        const at = new Date(now).toISOString();
        set({ reservations: source.map(r => {
          const expired = r.requests?.filter(q => q.status === 'paying' && q.payment && Date.parse(q.payment.until) <= now);
          if (!expired?.length) return r;
          return { ...r, requests: r.requests?.map(q => {
            if (!expired.includes(q) || !q.payment) return q;
            const { id, until, amount } = q.payment;
            return { ...q, status: 'expired' as const, updatedAt: at, payment: { id, until, amount },
              response: 'The payment hold expired. Your original booking is unchanged.',
              history: [...(q.history ?? []), { at, actor: 'System', status: 'expired' as const }] };
          }), activity: [{ at, actor: 'System', message: 'Change payment hold expired' }, ...r.activity] };
        }) });
      }
      const { reservations } = get();
      const expired = reservations.filter(({ status, holdUntil }) => status === 'pending' && holdUntil && Date.parse(holdUntil) <= now);
      if (!expired.length) return;

      const references = new Set(expired.map(({ reference }) => reference));
      const activity = { ...entry('Entire resort hold expired', [bookingStatusChange('pending', 'expired')]), actor: 'System' };
      set((state) => ({
        reservations: reservations.map((item) => references.has(item.reference) ? {
          ...item, status: 'expired', activity: [
            item.source === 'website' ? { ...activity, message: 'Website hold expired' } : activity,
            ...item.activity,
          ],
        } : item),
        notifications: [
          ...expired.map((item) => reservationNotification(item, { kind: 'hold_expired', at: activity.at })),
          ...state.notifications,
        ],
      }));
    }

    function withPayment(reservation: Reservation, amount: number, paymentReference: string): Reservation | string {
      const balance = remainingBalance(reservation);
      if (balance === null) return 'This reservation cannot receive payments.';
      if (balance === 0) return 'This reservation is already paid in full.';
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > balance) {
        return `Enter an amount from ${formatMoney(1)} to ${formatMoney(balance)}.`;
      }

      const receipt = paymentReference.trim();
      if (!receipt) return 'Enter the offline payment reference.';
      if (hasPaymentReference(get().reservations, receipt)) {
        return 'This payment reference has already been recorded at this property.';
      }

      const status = reservation.status === 'confirmed' || amountReceived(reservation) + amount >= reservation.deposit
        ? 'confirmed' : 'pending';
      const changes: ActivityChange[] = [{ label: 'Balance due', previous: formatMoney(balance), value: formatMoney(balance - amount) }];
      if (status !== reservation.status) changes.push(bookingStatusChange(reservation.status, status));
      const message = amount <= (depositSummary(reservation).due ?? 0) ? offlineDepositMessage : offlinePaymentMessage;
      const activity = entry(message, changes);
      return {
        ...reservation,
        status,
        holdUntil: status === 'confirmed' ? undefined : reservation.holdUntil,
        deposits: [{ amount, paymentReference: receipt, at: activity.at }, ...reservation.deposits],
        activity: [activity, ...reservation.activity],
      };
    }

    function recordPayment(reference: string, amount: number, paymentReference: string) {
      expireHolds();
      const reservation = get().reservations.find((item) => item.reference === reference);
      if (!reservation) return 'This reservation is no longer available.';
      const updated = withPayment(reservation, amount, paymentReference);
      if (typeof updated === 'string') return updated;
      update(reference, () => updated, paymentNotification(reservation, updated));
    }

    function paymentNotification(previous: Reservation, updated: Reservation): ReservationNotificationEvent | undefined {
      const at = updated.deposits[0].at;
      if ((depositSummary(previous).due ?? 0) > 0 && depositSummary(updated).due === 0) {
        return { kind: 'deposit_received', at };
      }
      if (remainingBalance(updated) === 0) return { kind: 'balance_paid', at };
    }

    function recordException(reference: string, action: ReservationException, reason?: Reservation['cancellationReason']) {
      expireHolds();
      const reservation = get().reservations.find((item) => item.reference === reference);
      if (!reservation || !reservationExceptions(reservation, startDate).includes(action)) {
        return 'This reservation is no longer eligible for that action.';
      }
      if (action === 'undo-check-in') {
        update(reference, (item) => ({
          ...item, checkedInAt: undefined,
          activity: [entry('Check-in undone', [{ label: 'Stay status', previous: 'Checked in', value: 'Expected' }]), ...item.activity],
        }));
        return;
      }

      const status = action === 'cancel' ? 'cancelled' : 'no_show';
      const message = action === 'cancel' ? 'Reservation cancelled' : 'Guest marked as no-show';
      const activity = entry(message, [bookingStatusChange(reservation.status, status)]);
      update(reference, (item) => ({
        ...item, status, cancellationReason: action === 'cancel' ? reason : undefined, activity: [activity, ...item.activity],
      }), { kind: status, at: activity.at });
    }

    const examples = preview ? sampleReservations(startDate) : [];
    const guests: GuestProfile[] = [];
    const now = new Date().toISOString();
    for (const booking of examples) {
      const id = crypto.randomUUID();
      booking.guestId = id;
      guests.push({ ...booking.guest, id, actor: 'Preview', createdAt: now, updatedAt: now });
    }
    if (preview) {
      for (const stay of samplePastStays(startDate, examples)) {
        const profile = guests.find(guest => guest.id === stay.guestId)!;
        const booked = stay.deposits[0].at;
        if (booked < profile.createdAt) profile.createdAt = booked;
        examples.push(stay);
      }
    }
    const notes: GuestNote[] = [];
    const communications: Communication[] = [];
    for (const booking of examples) {
      if (!booking.guestId) continue;
      if (booking.reference === 'SAMPLE-001') {
        notes.push({ id: crypto.randomUUID(), guestId: booking.guestId, actor: 'Preview', at: now,
          body: 'Prefers a quiet villa away from the pool. Please arrange an extra pillow.' });
      }
      if (booking.reference === 'SAMPLE-025') {
        notes.push({ id: crypto.randomUUID(), guestId: booking.guestId, actor: 'Preview', at: now,
          body: 'Prefers email for booking updates. Asked about an airport pickup.' });
        communications.push(makeConfirmation(booking, 'Preview', 'manual', crypto.randomUUID()));
      }
    }
    const inventory = migrateInventory(preview ? sampleRooms(startDate) : [], examples);
    return {
      actor, guests, notes, communications,
      startDate,
      policy: preview ? { ...defaultPolicy, catalog: demoCatalog() } : defaultPolicy,
      ...inventory,
      notifications: preview ? sampleReservationNotifications(examples) : [],
      markNotificationsRead(id) {
        set(({ notifications }) => ({
          notifications: notifications.map((item) => !item.read && (id === undefined || item.id === id) ? { ...item, read: true } : item),
        }));
      },
      expireHolds,
      createReservation({ selection, choices, guest, guestId, note, arrival, departure, schedule, partySize, quantities, expectedArrivalMinutes, wholeResort }) {
        expireHolds();
        const { reservations } = get();
        if (!guest.name) return { error: 'Enter the lead guest’s name.' };
        if (!validExpectedArrival(schedule, expectedArrivalMinutes)) return { error: 'Enter a valid expected arrival time.' };
        const quote = quoteStay({ arrival, departure, schedule }, partySize, quantities, reservations, undefined, wholeResort, get().rooms, get().policy, startDate, selection);
        if ('error' in quote) return { error: quote.error };

        if (guestId && !get().guests.some(item => item.id === guestId)) return { error: 'Guest profile unavailable.' };
        const units = assignLines(quote.units, { arrival, departure, schedule }, get().rooms, reservations, undefined, choices, true);
        if (typeof units === 'string') return { error: units };
        const id = guestId ?? crypto.randomUUID();
        const reference = `SAMPLE-${String(reservations.length + 1).padStart(3, '0')}`;
        const status = quote.deposit === 0 ? 'confirmed' : 'pending';
        const activity = entry('Reservation created');
        const reservation: Reservation = {
          ...quote, createdAt:activity.at, units, reference, guest, guestId: id, emailScheduleStartedAt: activity.at, source: 'staff', arrival, departure, schedule, expectedArrivalMinutes, partySize, status,
          holdUntil: status === 'pending' ? quote.holdUntil : undefined,
          deposits: [], activity: [activity],
        };
        set((state) => ({
          guests: guestId ? state.guests : [{ ...guest, id, actor, createdAt: activity.at, updatedAt: activity.at }, ...state.guests],
          notes: note ? [{ id: crypto.randomUUID(), reference, body: note, actor, at: activity.at }, ...state.notes] : state.notes,
          reservations: [retainRedemption(reservation), ...reservations],
          notifications: [reservationNotification(reservation, { kind: 'created', at: activity.at }), ...state.notifications],
        }));
        return { reference };
      },
      updateReservation(reference, draft) {
        expireHolds();
        const { reservations } = get();
        const { guest, arrival, departure, schedule, partySize, quantities, expectedArrivalMinutes, wholeResort } = draft;
        const reservation = reservations.find((item) => item.reference === reference);
        if (!reservation) return 'This reservation is no longer available.';
        if (!guest.name) return 'Enter the lead guest’s name.';
        if (!validExpectedArrival(schedule, expectedArrivalMinutes)) return 'Enter a valid expected arrival time.';

        const stayChanged = (draft.selection !== undefined && !sameSelection(draft.selection, reservation.selection)) || partySize !== reservation.partySize || reservationStayChanged(reservation, draft, quantities, wholeResort);
        const arrivalChanged = reservation.expectedArrivalMinutes !== expectedArrivalMinutes;
        if (isStayLocked(reservation) && (stayChanged || arrivalChanged)) {
          return 'This reservation’s stay cannot be edited.';
        }

        if (reservation.checkedInAt && stayChanged && (arrival !== reservation.arrival || !!reservation.wholeResort !== !!wholeResort ||
            !wholeResort && (Object.keys(quantities).some(id => (quantities[id] ?? 0) !== reservation.units.filter(u => u.type === id).length) ||
              reservation.units.some(u => !quantities[u.type])))) {
          return 'Occupied rooms cannot be reassigned.';
        }

        let updated = reservation;
        let notification: ReservationNotificationEvent | undefined;
        if (stayChanged) {
          const quote = quoteStay(draft, partySize, quantities, reservations, reservation, wholeResort, get().rooms, get().policy, startDate, draft.selection);
          if ('error' in quote) return quote.error;
          const status = reservation.status === 'pending' && amountReceived(reservation) >= quote.deposit ? 'confirmed' : reservation.status;
          const units = assignLines(quote.units, draft, get().rooms, reservations, reservation, draft.choices, true);
          if (typeof units === 'string') return units;
          // Website deadlines belong to the checkout session, not the revised quote.
          const deadline = reservation.source === 'website' ? reservation.holdUntil : quote.holdUntil;
          updated = { ...reservation, ...quote, units, arrival, departure, schedule, partySize, status,
            wholeResort: quote.wholeResort, holdUntil: status === 'pending' ? deadline : undefined };
          const changes = stayActivityChanges(reservation, updated);
          if (status !== reservation.status) changes.push(bookingStatusChange(reservation.status, status));
          const activity = entry('Stay details updated', changes);
          updated.activity = [activity, ...reservation.activity];
          notification = { kind: 'changed', at: activity.at };
        }
        const previousGuest = reservation.guest;
        const guestChanged = previousGuest.name !== guest.name || previousGuest.email !== guest.email || previousGuest.phone !== guest.phone;
        if (guestChanged) updated = withGuest(updated, guest);
        if (arrivalChanged) updated = withExpectedArrival(updated, expectedArrivalMinutes);
        if (updated !== reservation) update(reference, () => updated, notification);
      },
      updateGuest(reference, guest) {
        if (!guest.name) return;
        update(reference, (item) => withGuest(item, guest));
      },
      updateExpectedArrival(reference, minutes) {
        const reservation = get().reservations.find((item) => item.reference === reference);
        if (!reservation || isStayLocked(reservation)) return 'This reservation’s arrival time cannot be edited.';
        if (!validExpectedArrival(reservation.schedule, minutes)) return 'Enter a valid expected arrival time.';
        if (reservation.expectedArrivalMinutes === minutes) return;

        update(reference, (item) => withExpectedArrival(item, minutes));
      },
      recordDeposit: recordPayment,
      recordPayment,
      recordStayAction(reference, action, payment) {
        expireHolds();
        const reservation = get().reservations.find((item) => item.reference === reference);
        if (!reservation || nextStayAction(reservation, startDate) !== action) {
          return 'This reservation is no longer eligible for that stay action.';
        }

        let updated = reservation;
        if (payment) {
          if (action !== 'check-out' || payment.amount !== remainingBalance(reservation)) {
            return 'The balance changed. Review the amount before checking out.';
          }
          const paid = withPayment(reservation, payment.amount, payment.reference);
          if (typeof paid === 'string') return paid;
          updated = paid;
        }

        const checkingIn = action === 'check-in';
        if (checkingIn) {
          const problem = checkInProblem(reservation, get().rooms, get().reservations);
          if (problem) return problem;
        }
        const activity = entry(checkingIn ? 'Guest checked in' : 'Guest checked out', [{
          label: 'Stay status', previous: stayStatusLabel(reservation), value: checkingIn ? 'Checked in' : 'Checked out',
        }]);
        update(reference, () => ({
          ...updated,
          ...(checkingIn ? { checkedInAt: activity.at } : { checkedOutAt: activity.at }),
          activity: [activity, ...updated.activity],
        }), payment ? paymentNotification(reservation, updated) : undefined);
      },
      recordException,
      cancelReservation: (reference) => recordException(reference, 'cancel'),
    };
  });
}
