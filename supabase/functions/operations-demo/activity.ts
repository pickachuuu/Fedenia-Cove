import type { ActivityEvent } from '../_shared/activity.ts';
import type { DemoChange } from '../_shared/demo/commands.ts';
import type { WorkspaceState } from '../_shared/demo/workspace.ts';
import { assignmentLabel, blockStart, blockEnd, unitName, accommodationSummary, categoriesFor, categoryId, formatArrivalTime, formatMoney, ratesFor, rateLabels, scheduleLabel, type AccommodationType } from '../_shared/demo/preview-data.ts';

const actions = {
  create: 'Created reservation', edit: 'Updated reservation', 'check-in': 'Checked guest in',
  'check-out': 'Checked guest out', 'undo-check-in': 'Undid check-in', cancel: 'Cancelled reservation',
  'no-show': 'Marked no-show', payment: 'Recorded payment',
};
function difference(label: string, before: unknown, after: unknown) {
  if (before === after) return [];
  return [label + ' · ' + (before == null ? '' : before + ' → ') + (after ?? 'Removed')];
}
function rates(space?: AccommodationType) {
  return space && ratesFor(space).map(rate => {
    const period = 'hours' in rate ? rate.hours + 'h' : formatArrivalTime(rate.start) + ' – ' + formatArrivalTime(rate.end);
    return [rateLabels[rate.kind], period, formatMoney(rate.price)].join(' ');
  }).join(', ');
}

// Only keep operational fields. Guest contacts and receipt references stay on the reservation.
export function describeChange(change: DemoChange, before: WorkspaceState, after: WorkspaceState): ActivityEvent[] {
  switch (change.kind) {
    case 'review': {
      const item = after.reservations.find(r => r.reference === change.reference)?.requests?.find(q => q.id === change.id);
      if (item?.desk) return [{ module: change.decision === 'collect' ? 'payments' : 'reservations',
        action: change.decision === 'collect' ? 'Payment recorded and stay extended' : 'Extension hold released',
        target: change.reference, details: [formatMoney(item.payment!.amount)] }];
      return [{module:'reservations', action:'Guest request · ' + item?.status, target:change.reference, details:[change.requestType, change.reason].filter(Boolean)}];
    }
    case 'guest-edit': return [{ module: 'reservations', action: 'Updated guest profile', target: change.id, details: [] }];
    case 'note': return [{ module: 'reservations', action: 'Added internal note',
      target: 'guestId' in change.target ? change.target.guestId : change.target.reference, details: [] }];
    case 'confirmation': return [{ module: 'reservations', action: after.communications[0]?.testRecipient ? 'Requested test confirmation' : 'Simulated confirmation', target: change.reference, details: [] }];
    case 'read-notifications': return [];
    case 'category': {
      const old = categoriesFor(before.policy).find(item => item.id === change.id);
      const action = !old ? 'Created category' : change.archived ? 'Archived category'
        : old.archived ? 'Restored category' : 'Updated category';
      return [{ module: 'settings', action, target: change.name, details: difference('Name', old?.name, change.name) }];
    }
    case 'policy': {
      const a = before.policy, b = after.policy;
      const time = formatArrivalTime;
      const price = (amount?: number) => amount ? formatMoney(amount) : undefined;
      return [{ module: 'settings', target: 'Resort settings', action: 'Updated booking defaults', details: [
        ...difference('Check-in', time(a.start), time(b.start)), ...difference('Checkout', time(a.end), time(b.end)),
        ...difference('Policy version', a.terms?.version ?? 1, b.terms?.version),
        ...difference('Deposit %', a.terms?.depositPercent ?? 50, b.terms?.depositPercent),
        ...difference('Cancellation hours', a.terms?.cutoffHours ?? 48, b.terms?.cutoffHours),
        ...difference('Active pricing rules', a.rules?.filter(r => r.enabled).length ?? 0, b.rules?.filter(r => r.enabled).length ?? 0),
        ...difference('Cleaning minutes', a.cleaning, b.cleaning),
        ...difference('Exclusive overnight', price(a.exclusive?.nightly), price(b.exclusive?.nightly)),
        ...difference('Exclusive day use', price(a.exclusive?.day?.price), price(b.exclusive?.day?.price)),
        ...difference('Day hours', a.exclusive?.day && time(a.exclusive.day.start) + ' – ' + time(a.exclusive.day.end),
          b.exclusive?.day && time(b.exclusive.day.start) + ' – ' + time(b.exclusive.day.end)),
        ...difference('Day guests', a.exclusive?.day?.guests, b.exclusive?.day?.guests),
      ] }];
    }
    case 'room': {
      const old = before.rooms.find(item => item.id === change.id);
      const space = change.id ? after.rooms.find(item => item.id === change.id)! : after.rooms[0];
      const category = (state: WorkspaceState, room: AccommodationType) =>
        categoriesFor(state.policy).find(item => item.id === categoryId(room))?.name;
      return [{ module: 'spaces', action: old ? 'Updated space' : 'Created space', target: space.name, details: [
        ...difference('Name', old?.name, space.name), ...difference('Units', old?.capacity, space.capacity),
        ...difference('Unit names', old?.physical?.map(u => u.name + (u.archived ? ' (archived)' : '')).join(', '),
          space.physical?.map(u => u.name + (u.archived ? ' (archived)' : '')).join(', ')),
        ...difference('Guests', old?.occupancy, space.occupancy), ...difference('Rates', rates(old), rates(space)),
        ...difference('Category', old && category(before, old), category(after, space)),
        ...(space.website && JSON.stringify(old?.website) !== JSON.stringify(space.website)
          ? [space.website.published ? 'Website listing · Published' : 'Website listing · Private'] : []),
        ...difference('Cleaning minutes', old?.cleaning, space.cleaning),
        ...((old?.photoIds ?? []).join() !== (space.photoIds ?? []).join() ? [
          'Photos · ' + (old?.photoIds?.length ?? 0) + ' → ' + (space.photoIds?.length ?? 0) +
          (old?.photoIds?.[0] !== space.photoIds?.[0] ? ' · Cover changed' : ' · Gallery updated'),
        ] : []),
        ...difference('Minimum nights', old?.minimumNights, space.minimumNights),
        ...(change.newCategory ? ['Created category · ' + change.newCategory.name] : []),
      ] }];
    }
    case 'assign': {
      const r = after.reservations.find(r => r.reference === change.move.reference)!;
      const moved = r.activity[0].changes![0];
      return [{ module: 'reservations', action: 'Reassigned room', target: r.reference,
        details: [moved.previous + ' → ' + moved.value, change.move.reason] }];
    }
    case 'block':
    case 'release': {
      const space = before.rooms.find(item => item.id === change.id)!;
      const block = change.kind === 'block' ? change.block : space.blocks?.find(item => item.id === change.blockId);
      const affected = change.kind === 'block' ? after.rooms.find(r => r.id === space.id)!.blocks!.slice(-change.block.units) :
        space.blocks!.filter(b => b.id === change.blockId);
      return [{ module: 'spaces', action: change.kind === 'block' ? 'Closed units' : 'Reopened units', target: space.name,
        details: block ? [block.arrival + ' to ' + block.departure, 'Units · ' + block.units, block.reason,
          ...affected.map(b => (unitName(space,b.unitId) ?? space.name) + ' · ' +
            [blockStart(b), blockEnd(b)].map(m => new Date(m*60000).toISOString().slice(0,16).replace('T',' ')).join(' – '))] : [] }];
    }
    default: {
      const booking = change.kind === 'create' ? after.reservations[0] : after.reservations.find(item => item.reference === change.reference);
      if (!booking) return [];
      const target = booking.reference;
      const old = before.reservations.find(item => item.reference === target);
      if (old === booking) return [];
      if (change.kind === 'edit' && booking.requests?.[0]?.desk && booking.requests[0].status === 'paying')
        return [{ module:'reservations', action:'Extension held for payment', target, details:[formatMoney(booking.requests[0].payment!.amount)] }];
      const events: ActivityEvent[] = change.kind === 'create' && change.draft.move ?
        describeChange({ kind:'assign', move:change.draft.move }, before, after) : [];
      if (change.kind !== 'payment' && change.kind !== 'refund') {
        const details = [
          ...difference('Arrival', old?.arrival, booking.arrival), ...difference('Departure', old?.departure, booking.departure),
          ...difference('Spaces', old && accommodationSummary(old), accommodationSummary(booking)),
          ...difference('Assigned rooms', old?.units.map(l => assignmentLabel(l,before.rooms)).join(', '),
            booking.units.map(l => assignmentLabel(l,after.rooms)).join(', ')),
          ...difference('Schedule', old && scheduleLabel(old), scheduleLabel(booking)),
          ...difference('Expected arrival', old?.expectedArrivalMinutes == null ? undefined : formatArrivalTime(old.expectedArrivalMinutes),
            booking.expectedArrivalMinutes == null ? undefined : formatArrivalTime(booking.expectedArrivalMinutes)),
          ...difference('Guests', old?.partySize, booking.partySize), ...difference('Status', old?.status, booking.status),
        ];
        if (old && old.guest !== booking.guest) details.push('Guest details changed');
        events.push({ module: 'reservations', action: actions[change.kind], target, details });
      }
      if ('payment' in change && change.payment) {
        events.push({ module: 'payments', action: change.kind === 'refund' ? 'Recorded manual refund' : 'Recorded payment', target, details: [formatMoney(change.payment.amount)] });
      }
      if (old && (old.total !== booking.total || old.deposit !== booking.deposit)) {
        events.push({ module: 'payments', action: 'Updated booking charges', target,
          details: [...difference('Total', formatMoney(old.total), formatMoney(booking.total)),
            ...difference('Required deposit', formatMoney(old.deposit), formatMoney(booking.deposit))] });
      }
      if (change.kind === 'create' && change.draft.note) {
        events.push({ module: 'reservations', action: 'Added internal note', target, details: [] });
      }
      return events;
    }
  }
}
