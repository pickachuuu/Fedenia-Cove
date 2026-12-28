import { maxPhotos } from './photos.ts';
import { z } from 'zod';
import { cancellationReasons, readDate } from './preview-data.ts';
import type { WorkspaceState } from './workspace.ts';

const identifier = z.string().min(1).max(128);
const text = z.string().trim().min(1).max(256);
const amount = z.int().positive();
const date = z.string().refine((value) => !!readDate(value));
const stay = { arrival: date, departure: date };
const minute = z.int().min(0).max(1439);
export const visitSchema = z.strictObject({ kind: z.enum(['day', 'fixed', 'hourly']), start: minute, end: minute })
  .refine(({ start, end }) => start < end);
const hours = z.int().min(1).max(24);
const rate = z.union([
  z.object({ kind: z.enum(['overnight', 'day']), start: minute, end: minute, price: amount }),
  z.object({ kind: z.enum(['fixed', 'hourly']), hours, price: amount }),
]);
const targets = {
  name: text, enabled: z.boolean(), percent: z.int().min(-99).max(1000).refine(n => n !== 0),
  rooms: z.array(identifier).max(999), kinds: z.array(z.enum(['overnight','day','fixed','hourly'])).max(4),
};
const rules = z.array(z.discriminatedUnion('scope', [
  z.object({ ...targets, scope: z.literal('date'), date }),
  z.object({ ...targets, scope: z.literal('season'), from: date, to: date }),
  z.object({ ...targets, scope: z.literal('weekday'), days: z.array(z.int().min(0).max(6)).min(1).max(7) }),
])).max(250);
const terms = z.object({
  version: amount, depositPercent: amount.max(100), cutoffHours: z.int().min(0).max(8760),
  minAdvance: z.int().min(0).max(3650), maxAdvance: z.int().min(0).max(3650), maxNights: amount.max(365),
});
const noteBody = z.string().trim().min(1).max(2000);
const move = z.object({ reference: identifier, lineId: identifier, target: identifier, reason: text });
const targetsList = z.array(identifier).max(999);
const money = z.int().nonnegative().max(10000000000);
const catalog = z.object({
  included:z.record(identifier,z.int().nonnegative()), fee:money,
  addons:z.array(z.object({id:z.uuid(), photoId:z.uuid().optional(), category:z.enum(['activity','addon']).optional(), name:text, description:z.string().max(500), enabled:z.boolean(),
    amount:money,limit:amount.max(999),basis:z.enum(['booking','ride','night','person','person-night']),rooms:targetsList})).max(100),
  promotions:z.array(z.object({code:z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,32}$/),enabled:z.boolean(),
    amount:amount.max(10000000000),percent:z.boolean(),rooms:targetsList,from:date,to:date,first:date,last:date,minimum:money,nights:amount.max(365),limit:amount})).max(250),
});
export const selectionSchema = z.object({ code:z.string().max(32).optional(), extras:z.record(z.uuid(),amount.max(999)).optional() });
const draft = z.object({
  selection: selectionSchema.optional(),
  guestId: identifier.optional(),
  separateGuest: z.boolean().optional(),
  note: noteBody.optional(),
  ...stay,
  schedule: z.object({ kind: z.enum(['overnight', 'day', 'fixed', 'hourly']), start: minute, end: minute }).optional(),
  guest: z.object({
    name: text,
    email: z.union([z.literal(''), z.email()]),
    phone: z.string().max(64),
  }),
  partySize: z.int().positive(),
  choices: z.record(identifier, z.array(z.string().max(128)).max(999)).optional(),
  move: move.optional(),
  quantities: z.record(identifier, z.int().nonnegative().optional()),
  expectedArrivalMinutes: z.int().min(0).max(1439).optional(),
  wholeResort: z.object({
    total: amount,
    deposit: z.int().nonnegative(),
    holdUntil: z.iso.datetime().optional(),
  }).optional(),
});
const payment = z.object({ amount, reference: text });
const categoryFields = { bookingType: z.enum(['stay', 'day', 'facility']).optional(), name: z.string().trim().min(1).max(48), facility: z.boolean() };
const exclusive = z.object({
  nightly: amount.optional(),
  day: z.object({ start: minute, end: minute, guests: z.int().positive(), price: amount }).optional(),
});
const change = z.discriminatedUnion('kind', [
  z.object({ kind:z.literal('review'), reference:identifier, id:z.uuid(), requestType:z.enum(['modify','cancel','checkout']),
    decision:z.enum(['approve','decline','resolve','collect','release']), receipt:text.optional(), reason:z.string().trim().max(500) }),
  z.object({ kind: z.literal('guest-edit'), id: identifier, guest: draft.shape.guest }),
  z.object({ kind: z.literal('note'), body: noteBody, target: z.union([
    z.strictObject({ guestId: identifier }), z.strictObject({ reference: identifier }),
  ]) }),
  z.object({ kind: z.literal('confirmation'), reference: identifier, id: z.uuid() }),
  z.object({ kind: z.literal('create'), draft }),
  z.object({ kind: z.literal('edit'), reference: identifier, draft }),
  z.object({ kind: z.literal('assign'), move }),
  z.object({ kind: z.literal('refund'), reference: identifier, payment }),
  z.object({ kind: z.literal('payment'), reference: identifier, payment }),
  z.object({ kind: z.enum(['check-in', 'check-out']), reference: identifier, payment: payment.optional() }),
  z.object({ kind: z.enum(['undo-check-in', 'cancel', 'no-show']), reference: identifier, cancellationReason: z.enum(cancellationReasons).optional() }),
  z.object({ kind: z.literal('policy'), policy: z.object({ catalog:catalog.optional(), terms: terms.optional(), rules: rules.optional(), exclusive: exclusive.optional(), start: minute, end: minute, cleaning: z.int().min(0).max(1440) }) }),
  z.object({ kind: z.literal('category'), id: identifier.optional(), archived: z.boolean().optional(), ...categoryFields }),
  z.object({ kind: z.literal('room'),
    physical: z.array(z.object({ id: identifier.optional(), name: text, archived: z.boolean().optional() })).optional(),
    website: z.object({
      published: z.boolean(), typeLabel: z.string().trim().max(48).optional(), description: z.string().trim().max(600),
      heading: z.string().trim().max(100), story: z.string().trim().max(3000),
      features: z.array(z.string().trim().min(1).max(80)).max(24),
      captions: z.record(z.uuid(), z.string().trim().max(140)).refine(c => Object.keys(c).length <= maxPhotos),
    }).optional(),
    photoIds: z.array(z.uuid()).max(maxPhotos).refine(ids => new Set(ids).size === ids.length).optional(),
    id: identifier.optional(), category: identifier, newCategory: z.object(categoryFields).optional(),
    name: text, occupancy: z.int().positive(), capacity: z.int().positive(), nightlyPrice: z.int().nonnegative(),
    customHours: z.boolean().optional(), customCleaning: z.boolean().optional(), minimumNights: z.int().min(1).max(365).optional(),
    rates: z.array(rate).min(1).max(4).optional(), cleaning: z.int().min(0).max(1440).optional() }),
  z.object({ kind: z.literal('block'), id: identifier, block: z.object({
    unitIds: z.array(identifier).max(999).optional(), startMinute: minute.optional(), endMinute: minute.optional(),
    ...stay, units: z.int().positive(), reason: text, kind: z.enum(['maintenance', 'out']),
  }) }),
  z.object({ kind: z.literal('release'), id: identifier, blockId: identifier }),
  z.object({ kind: z.literal('read-notifications'), id: identifier.optional() }),
]);

export const demoRequest = z.union([
  z.strictObject({ kind: z.literal('load') }),
  z.object({ version: z.int().positive(), change }),
]);

export type DemoChange = z.infer<typeof change>;
export type DemoRequest = z.infer<typeof demoRequest>;
export type DemoData = Pick<WorkspaceState, 'rooms' | 'reservations' | 'notifications' | 'guests' | 'notes' | 'communications'> & { policy?: WorkspaceState['policy'] };
export type DemoSnapshot = DemoData & { testRecipient?: string; version: number; startDate: string };
export type DemoResponse = { snapshot: DemoSnapshot; reference?: string } | { error: string; stale?: boolean };
