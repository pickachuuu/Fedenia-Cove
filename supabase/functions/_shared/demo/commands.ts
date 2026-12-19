import { maxPhotos } from './photos.ts';
import { z } from 'zod';
import { readDate } from './preview-data.ts';
import type { WorkspaceState } from './workspace.ts';

const identifier = z.string().min(1).max(128);
const text = z.string().trim().min(1).max(256);
const amount = z.int().positive();
const date = z.string().refine((value) => !!readDate(value));
const stay = { arrival: date, departure: date };
const minute = z.int().min(0).max(1439);
const hours = z.int().min(1).max(24);
const rate = z.union([
  z.object({ kind: z.enum(['overnight', 'day']), start: minute, end: minute, price: amount }),
  z.object({ kind: z.enum(['fixed', 'hourly']), hours, price: amount }),
]);
const noteBody = z.string().trim().min(1).max(2000);
const move = z.object({ reference: identifier, lineId: identifier, target: identifier, reason: text });
const draft = z.object({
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
const categoryFields = { name: z.string().trim().min(1).max(48), facility: z.boolean() };
const exclusive = z.object({
  nightly: amount.optional(),
  day: z.object({ start: minute, end: minute, guests: z.int().positive(), price: amount }).optional(),
});
const change = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('guest-edit'), id: identifier, guest: draft.shape.guest }),
  z.object({ kind: z.literal('note'), body: noteBody, target: z.union([
    z.strictObject({ guestId: identifier }), z.strictObject({ reference: identifier }),
  ]) }),
  z.object({ kind: z.literal('confirmation'), reference: identifier, id: z.uuid() }),
  z.object({ kind: z.literal('create'), draft }),
  z.object({ kind: z.literal('edit'), reference: identifier, draft }),
  z.object({ kind: z.literal('assign'), move }),
  z.object({ kind: z.literal('payment'), reference: identifier, payment }),
  z.object({ kind: z.enum(['check-in', 'check-out']), reference: identifier, payment: payment.optional() }),
  z.object({ kind: z.enum(['undo-check-in', 'cancel', 'no-show']), reference: identifier }),
  z.object({ kind: z.literal('policy'), policy: z.object({ exclusive: exclusive.optional(), start: minute, end: minute, cleaning: z.int().min(0).max(1440) }) }),
  z.object({ kind: z.literal('category'), id: identifier.optional(), archived: z.boolean().optional(), ...categoryFields }),
  z.object({ kind: z.literal('room'),
    physical: z.array(z.object({ id: identifier.optional(), name: text, archived: z.boolean().optional() })).optional(),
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
