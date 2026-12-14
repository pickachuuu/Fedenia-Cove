import { z } from 'zod';
import { readDate } from './preview-data.ts';
import type { WorkspaceState } from './workspace.ts';

const identifier = z.string().min(1).max(128);
const text = z.string().trim().min(1).max(256);
const amount = z.int().positive();
const date = z.string().refine((value) => !!readDate(value));
const stay = { arrival: date, departure: date };
const draft = z.object({
  ...stay,
  guest: z.object({
    name: text,
    email: z.union([z.literal(''), z.email()]),
    phone: z.string().max(64),
  }),
  partySize: z.int().positive(),
  quantities: z.record(identifier, z.int().nonnegative().optional()),
  expectedArrivalMinutes: z.int().min(0).max(1439).optional(),
  wholeResort: z.object({
    total: amount,
    deposit: z.int().nonnegative(),
    holdUntil: z.iso.datetime().optional(),
  }).optional(),
});
const payment = z.object({ amount, reference: text });
const change = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('create'), draft }),
  z.object({ kind: z.literal('edit'), reference: identifier, draft }),
  z.object({ kind: z.literal('payment'), reference: identifier, payment }),
  z.object({ kind: z.enum(['check-in', 'check-out']), reference: identifier, payment: payment.optional() }),
  z.object({ kind: z.enum(['undo-check-in', 'cancel', 'no-show']), reference: identifier }),
  z.object({ kind: z.literal('room'), id: identifier.optional(), category: z.enum(['room', 'villa', 'cottage']),
    name: text, occupancy: z.int().positive(), capacity: z.int().positive(), nightlyPrice: amount }),
  z.object({ kind: z.literal('block'), id: identifier, block: z.object({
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
export type DemoData = Pick<WorkspaceState, 'rooms' | 'reservations' | 'notifications'>;
export type DemoSnapshot = DemoData & { version: number; startDate: string };
export type DemoResponse = { snapshot: DemoSnapshot; reference?: string } | { error: string; stale?: boolean };
