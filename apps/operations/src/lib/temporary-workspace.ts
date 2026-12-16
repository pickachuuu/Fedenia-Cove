import 'server-only';

import { today } from '@internationalized/date';
import { cookies } from 'next/headers';
import { createWorkspace } from '../features/reservations/workspace';
import type { ActivityEvent, ActivityRow } from '../../../../supabase/functions/_shared/activity';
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
    preview = { store: createWorkspace(date, actor, false), version: 1, activity: [], invitations: [], lastUsed: now };
    previews.set(key, preview);
  }
  preview.lastUsed = now;
  const { startDate, policy, rooms, reservations, notifications } = preview.store.getState();
  if (startDate !== date) {
    preview.store = createWorkspace(date, actor, false);
    preview.store.setState({ policy, rooms, reservations, notifications });
    preview.version++;
  }
  return preview;
}

export function logTemporary(preview: TemporaryWorkspace, actor: string, events: ActivityEvent[]) {
  const at = new Date().toISOString();
  preview.activity.unshift(...events.map(event => ({ ...event, actor, at, id: crypto.randomUUID() })));
}
