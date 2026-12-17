import { staffSnapshot } from '../_shared/demo/snapshot.ts';
import { today } from '@internationalized/date';
import { staffEndpoint, TeamError } from '../_shared/team.ts';
import { demoRequest, type DemoData, type DemoSnapshot } from '../_shared/demo/commands.ts';
import { categoryId } from '../_shared/demo/catalog.ts';
import { createWorkspace } from '../_shared/demo/workspace.ts';
import { describeChange } from './activity.ts';
import { allowed, applyChange } from './actions.ts';

const stale = { error: 'Demo data changed. Reload the page and review the latest details before saving.', stale: true };

const handler = staffEndpoint(async (request, { admin, propertyId, actorId, actor, role, permissions }) => {
  const canView = permissions.includes('reservations.view');
  if (!canView && !permissions.includes('guests.view') && !permissions.includes('calendar.view') && !permissions.includes('accommodations.view')) {
    throw new TeamError(403, 'You don’t have access to booking data.');
  }
  const body = await request.json().catch(() => null);
  const parsed = demoRequest.safeParse(body?.guestRequest ?? body?.inventoryRequest ?? body?.ratedRequest ?? body);
  if (!parsed.success) throw new TeamError(400, 'Check the details and try again.');
  const input = parsed.data;
  const change = 'change' in input ? input.change : undefined;
  if (change && !allowed(change, role, permissions)) throw new TeamError(403, 'You don’t have permission for this action.');

  const ids = { p_property_id: propertyId, p_actor_id: actorId };
  async function read() {
    const { data, error } = await admin.rpc('read_operations_demo', ids);
    if (error) throw error;
    return data as Omit<DemoSnapshot, 'startDate'> | null;
  }

  async function save(version: number, action: string, changes: DemoData | { id?: string }) {
    const { data, error } = await admin.rpc('save_operations_demo', {
      ...ids, p_version: version, p_action: action, p_changes: changes,
    });
    if (error) throw error;
    return data === true;
  }

  const startDate = today('Asia/Manila').toString();
  let saved = await read();
  if (!saved) {
    const { rooms, reservations, notifications, guests, notes, communications } = createWorkspace(startDate, actor, true).getState();
    await save(0, 'seed', { rooms, reservations, notifications, guests, notes, communications });
    saved = await read();
    if (!saved) throw new Error('Demo initialization failed');
  }
  if (!saved.guests || !saved.notes || !saved.communications) return { error: 'Install the guest records migration before using the demo.' };
  if (change && ['category', 'room', 'policy'].includes(change.kind) && !saved.policy) return { error: 'Install the resort settings migration before saving.' };
  if ('version' in input && input.version !== saved.version) return stale;

  const store = createWorkspace(startDate, actor, false);
  store.setState(saved);
  store.getState().expireHolds();
  if (saved.reservations !== store.getState().reservations) {
    const { reservations, notifications } = store.getState();
    const committed = await save(saved.version, 'expire', {
      rooms: [], guests: [], notes: [], communications: [],
      reservations: reservations.filter((item) => !saved.reservations.includes(item)),
      notifications: notifications.filter((item) => !saved.notifications.includes(item)),
    });
    if (!committed || change) return stale;
    saved.version++;
  }

  if (change) {
    // Older editors always sent "room" on edit, even for villas and cottages.
    if (change.kind === 'room' && change.id && !body?.guestRequest && !body?.inventoryRequest) {
      const current = saved.rooms.find(item => item.id === change.id);
      if (current) change.category = categoryId(current);
    }
    const before = store.getState();
    const result = applyChange(store, change, permissions.includes('guests.view'));
    if (result.error) return { error: result.error };
    const { rooms, reservations, notifications, guests, notes, communications } = store.getState();
    const changes = change.kind === 'read-notifications' ? { id: change.id } : {
      guests: guests.filter(item => !saved.guests.includes(item)),
      notes: notes.filter(item => !saved.notes.includes(item)),
      communications: communications.filter(item => !saved.communications.includes(item)),
      events: describeChange(change, before, store.getState()),
      ...(store.getState().policy !== before.policy ? { policy: store.getState().policy } : {}),
      rooms: rooms.filter((item) => !saved.rooms.includes(item)),
      reservations: reservations.filter((item) => !saved.reservations.includes(item)),
      notifications: notifications.filter((item) => !saved.notifications.includes(item)),
    };
    // The policy RPC writes the catalog and inventory together under one property lock.
    if (!await save(saved.version, 'policy' in changes ? 'policy' : change.kind, changes)) return stale;
    if (change.kind !== 'read-notifications') saved.version++;
  }

  return { snapshot: staffSnapshot(store.getState(), saved.version, permissions) };
});

Deno.serve(handler);
