import 'server-only';

import { today } from '@internationalized/date';
import { cookies } from 'next/headers';
import { migrateInventory } from '../features/reservations/preview-data';
import { createWorkspace } from '../features/reservations/workspace';
import type { ActivityEvent, ActivityRow } from '../../../../supabase/functions/_shared/activity';
import type { PhotoFiles } from '../../../../supabase/functions/_shared/demo/photos';
import type { TeamInvitation } from '../features/team/types';

export const previewCookie = 'fedenia-operations-empty-preview';

export async function previewId() {
  if (process.env.NODE_ENV !== 'development') return null;
  const value = (await cookies()).get(previewCookie)?.value;
  if (!value) return null;
  // Keep the old read-only flag isolated until the user switches back.
  return /^[0-9a-f-]{36}$/i.test(value) ? value : 'legacy';
}

type TemporaryWorkspace = {
  photos: Map<string, { files: PhotoFiles; created: number }>;
  store: ReturnType<typeof createWorkspace>;
  version: number;
  invitations: TeamInvitation[];
  activity: ActivityRow[];
  lastUsed: number;
};

// Next's development server can load separate module instances for each route.
const runtime = globalThis as typeof globalThis & { fedeniaPreviews?: Map<string, TemporaryWorkspace> };
const previews = runtime.fedeniaPreviews ??= new Map<string, TemporaryWorkspace>();

export function discardPreview(id: string) {
  for (const key of previews.keys()) {
    if (key.startsWith(id + ':')) previews.delete(key);
  }
}

export function temporaryWorkspace(id: string, actor: string) {
  const now = Date.now();
  for (const [key, preview] of previews) {
    if (now - preview.lastUsed > 24 * 60 * 60 * 1000) previews.delete(key);
  }
  const key = id + ':' + actor;
  const date = today('Asia/Manila').toString();
  let preview = previews.get(key);
  if (!preview) {
    preview = { photos: new Map(), store: createWorkspace(date, actor, false), version: 1, activity: [], invitations: [], lastUsed: now };
    previews.set(key, preview);
  }
  preview.photos ??= new Map();
  preview.lastUsed = now;
  const state = preview.store.getState();
  // Hot reload keeps both the old data and the old store methods alive.
  if (state.rooms.some(room => !room.physical) || state.startDate !== date || !state.guests || !state.notes || !state.communications) {
    const { policy, rooms, notifications, notes = [], communications = [] } = state;
    const guests = [...(state.guests ?? [])];
    const at = new Date(now).toISOString();
    const reservations = state.reservations.map(booking => {
      if (booking.guestId) return booking;
      const guestId = crypto.randomUUID();
      guests.push({ ...booking.guest, id: guestId, actor: 'System', createdAt: at, updatedAt: at });
      return { ...booking, guestId };
    });
    const store = createWorkspace(date, actor, false);
    store.setState({ policy, ...migrateInventory(rooms, reservations), notifications, guests, notes, communications });
    preview.store = store;
    preview.version++;
  }
  return preview;
}

export function logTemporary(preview: TemporaryWorkspace, actor: string, events: ActivityEvent[]) {
  const at = new Date().toISOString();
  preview.activity.unshift(...events.map(event => ({ ...event, actor, at, id: crypto.randomUUID() })));
}
