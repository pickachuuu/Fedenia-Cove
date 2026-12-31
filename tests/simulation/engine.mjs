import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { createWorkspace } from '../../supabase/functions/_shared/demo/workspace.ts';
import { demoRequest } from '../../supabase/functions/_shared/demo/commands.ts';
import { applyChange } from '../../supabase/functions/operations-demo/actions.ts';
import { checkout, command } from '../../supabase/functions/guest-checkout/checkout.ts';
import { publicId } from '../../supabase/functions/_shared/demo/guest-catalog.ts';
import { freeCount, price } from './audit.mjs';
import { breakfast, fixtureId, generator, guest, nextDate, peak, resort, weekend } from './resort.mjs';

function desk(store, change, allowError = false) {
  const parsed = demoRequest.parse({ version: 1, change }).change;
  const admin = ['block', 'cancel', 'refund'].includes(change.kind);
  const result = applyChange(store, parsed, true, admin);
  if (!allowError) assert.ifError(result.error);
  return result;
}

async function online(store, request, day) {
  const current = store.getState();
  const result = await checkout(command.parse(request), current, day);
  if (result.changes) {
    const patch = {};
    for (const [key, items] of Object.entries(result.changes)) {
      if (key === 'events') continue;
      const id = key === 'reservations' ? 'reference' : 'id';
      const changed = new Set(items.map((item) => item[id]));
      patch[key] = [...items, ...current[key].filter((item) => !changed.has(item[id]))];
    }
    store.setState(patch);
  }
  return result;
}

const clock = (date, hour) => Date.parse(date + 'T00:00:00+08:00') + hour * 3600000;
const draftFor = (c, person) => ({
  arrival: c.arrival,
  departure: c.departure,
  partySize: c.party,
  schedule: c.schedule,
  quantities: { [c.roomId]: c.quantity },
  guest: person,
  separateGuest: true,
  selection: { code: c.promo ? 'COVE10' : undefined, extras: c.breakfast ? { [breakfast]: 1 } : {} },
});

export async function simulate({ start, days, seed, demand }, checkpoint = async () => {}) {
  const catalog = resort(start);
  const random = generator(seed);
  const previousCustomers = new Set();
  const expected = [],
    journal = [],
    activity = [];
  let previous,
    sequence = 0,
    guestCount = 0,
    day = start;
  mock.timers.enable({ apis: ['Date'], now: clock(start, 0) });
  try {
    for (let index = 0; index < days; index++) {
      day = nextDate(start, index);
      const at = (hour) => mock.timers.setTime(clock(day, hour));
      at(6);
      // Recreate the workspace for the new operating date. Its actions close over that date.
      const store = createWorkspace(day, 'Simulation desk', false);
      store.setState(previous ?? { rooms: catalog.rooms, policy: catalog.policy });
      const state = store.getState;
      const count = {
        date: day,
        attempts: 0,
        unavailable: 0,
        confirmed: 0,
        declines: 0,
        retries: 0,
        expired: 0,
        cancelled: 0,
        noShows: 0,
        checkIns: 0,
        checkOuts: 0,
        closures: 0,
        extensions: 0,
        returning: 0,
      };
      activity.push(count);
      const record = (kind, reference, details = {}) =>
        journal.push({ day: index + 1, at: new Date().toISOString(), kind, reference, ...details });
      const money = (c, amount, kind) => {
        const reference = 'DESK-' + c.reference + '-' + c.entries.length;
        desk(store, { kind, reference: c.reference, payment: { reference, amount } });
        c.entries.push({ reference, amount: kind === 'refund' ? -amount : amount, date: day });
        record(kind, c.reference, { amount, receipt: reference });
      };
      if (index % 4 === 0) {
        const room = state().rooms[(index / 4 + 2) % 20];
        const block = {
          arrival: nextDate(day, 1),
          departure: nextDate(day, 2),
          units: 1,
          kind: index % 8 ? 'out' : 'maintenance',
          reason: index % 8 ? 'Plumbing repair' : 'Air conditioner service',
        };
        const result = desk(store, { kind: 'block', id: room.id, block }, true);
        if (!result.error) {
          count.closures++;
          record('closure', room.id, { block });
        } else assert.match(result.error, /too few free units/);
      }
      const busy = peak(day) || weekend.includes(new Date(day).getUTCDay());
      const abandoned = [];
      const attempts = Math.round(demand * (peak(day) ? 2 : busy ? 1.5 : 1));
      for (let i = 0; i < attempts; i++) {
        sequence++;
        count.attempts++;
        // The first two guests compete for the same one-unit room each morning.
        const room = state().rooms[i < 2 ? 0 : random(20)];
        const rate = room.rates[i < 2 ? 0 : random(room.rates.length)];
        const visit = rate.kind === 'day';
        const quantity = room.capacity > 1 && random(6) === 0 ? 2 : 1;
        const arrival = nextDate(day, i < 2 ? 0 : random(4));
        const length = visit ? 0 : i < 2 ? 1 : Math.max(room.minimumNights, 1 + random(3));
        const source = i === 0 ? 'website' : i === 1 ? 'staff' : random(100) < 60 ? 'website' : 'staff';
        const party = 1 + random(room.occupancy * quantity);
        const c = {
          roomId: room.id,
          arrival,
          departure: nextDate(arrival, length),
          party,
          quantity,
          source,
          nightly: rate.price,
          schedule: { kind: rate.kind, start: rate.start, end: rate.end },
          breakfast: !visit && random(4) === 0,
          promo: !visit && random(8) === 0,
          entries: [],
        };
        const { total, deposit } = price(c);
        const available = freeCount(room, c, state().reservations) >= quantity;
        const returning = guestCount > 0 && random(8) === 0;
        const person = guest(returning ? 1 + random(guestCount) : ++guestCount);
        const draft = draftFor(c, person);
        const token = fixtureId(10000 + sequence);
        const hold = {
          action: 'hold',
          token,
          accepted: true,
          arrival,
          departure: c.departure,
          partySize: party,
          guest: person,
          selection: draft.selection,
          visit: visit ? c.schedule : undefined,
          total,
          deposit,
          lines: [{ id: publicId(room.id), quantity, nightly: rate.price, start: rate.start, end: rate.end }],
        };
        const web = source === 'website';
        const existing = returning && state().guests.find((g) => g.email === person.email);
        const before = state().reservations;
        const result = web
          ? await online(store, hold, day)
          : desk(store, { kind: 'create', draft: { ...draft, guestId: existing?.id } }, true);
        const reference = web ? result.result?.reference : result.reference;
        assert.equal(
          !!reference,
          available,
          'Attempt ' + sequence + ' ' + room.name + ' · ' + (result.error ?? 'unexpected acceptance'),
        );
        if (!available) {
          assert.match(result.error, web ? /current price and availability/ : /units are available/);
          assert.equal(state().reservations, before);
          count.unavailable++;
          record('unavailable', room.id, { sequence, arrival, quantity, source });
          continue;
        }
        Object.assign(c, { reference, status: 'confirmed', guest: person });
        expected.push(c);
        record('created', reference, { sequence, source, total, arrival, quantity, party });
        const plan = random(3) === 0 ? 'full' : 'deposit';
        const amount = plan === 'full' ? total : deposit;
        if (web) {
          const request = { action: 'pay', token, amount, plan, currency: 'PHP', outcome: 'success' };
          const outcome = i === 0 ? 99 : random(100);
          if (outcome < 15) {
            assert.ok((await online(store, { ...request, outcome: 'declined' }, day)).error);
            count.declines++;
            record('declined', reference);
          }
          if (outcome < 7) {
            c.status = 'expired';
            abandoned.push(reference);
            count.expired++;
            continue;
          }
          const paid = await online(store, request, day);
          assert.equal(paid.result?.paid, amount, paid.error);
          c.entries.push({ reference: 'SIM-' + reference, amount, date: day });
          record('online payment', reference, { amount });
          if (random(6) === 0) {
            const retry = await online(store, request, day);
            assert.deepEqual(retry, { result: paid.result });
            count.retries++;
            record('retry', reference);
          }
        } else money(c, amount, 'payment');
        if (previousCustomers.has(person.email)) count.returning++;
        previousCustomers.add(person.email);
        count.confirmed++;
        if (i >= 2 && random(100) < 11) {
          desk(store, { kind: 'cancel', reference });
          c.status = 'cancelled';
          count.cancelled++;
          record('cancel', reference);
          money(c, amount, 'refund');
        } else if (!visit && !web && i >= 2 && random(8) === 0) {
          const extended = { ...c, departure: nextDate(c.departure, 1) };
          const others = state().reservations.filter((r) => r.reference !== reference);
          if (freeCount(room, extended, others) >= quantity) {
            desk(store, { kind: 'edit', reference, draft: draftFor(extended, person) });
            c.departure = extended.departure;
            count.extensions++;
            record('extend', reference, { departure: c.departure });
          }
        }
      }
      at(6.25);
      state().expireHolds();
      for (const ref of abandoned) record('expired', ref);
      const active = expected.filter((c) => c.status === 'confirmed' && !c.departed);
      function checkIn(c) {
        const noShow = random(100) < 4;
        const kind = noShow ? 'no-show' : 'check-in';
        desk(store, { kind, reference: c.reference });
        if (noShow) {
          c.status = 'no_show';
          count.noShows++;
        } else {
          c.arrived = true;
          count.checkIns++;
        }
        record(kind, c.reference);
      }
      function checkOut(c) {
        const balance = price(c).total - c.entries.reduce((sum, p) => sum + p.amount, 0);
        if (balance) money(c, balance, 'check-out');
        else desk(store, { kind: 'check-out', reference: c.reference });
        c.departed = true;
        count.checkOuts++;
        record('departed', c.reference);
      }
      for (const [hour, kind, arrival] of [
        [8, 'day', true],
        [12, 'overnight', false],
        [14, 'overnight', true],
        [17, 'day', false],
      ]) {
        at(hour);
        for (const c of active)
          if (
            c.status === 'confirmed' &&
            c.schedule.kind === kind &&
            (arrival ? c.arrival : c.departure) === day
          ) {
            if (arrival) checkIn(c);
            else checkOut(c);
          }
      }
      const { rooms, policy, reservations, guests, communications, notifications } = state();
      previous = { rooms, policy, reservations, guests, communications, notifications };
      await checkpoint(previous, index + 1);
    }
    return {
      start,
      days,
      seed,
      demand,
      expected,
      journal,
      activity,
      rooms: previous.rooms,
      reservations: previous.reservations,
      messages: previous.communications.map(({ reference, kind, origin, status }) => ({
        reference,
        kind,
        origin,
        status,
      })),
    };
  } catch (error) {
    throw Error('Seed ' + seed + ', ' + day + ', attempt ' + sequence + ': ' + error.message, { cause: error });
  } finally {
    mock.timers.reset();
  }
}
