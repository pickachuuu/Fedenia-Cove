import { z } from 'zod';
import { templateKinds, scheduleKinds } from '../_shared/demo/email-templates.ts';
import { testTemplate } from './template-test.ts';
import { configuredMailbox, saveDeliveryResult, sendTestConfirmation } from './resend.ts';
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
  const testMailbox = configuredMailbox(Deno.env.get('BOOKING_TEST_RECIPIENT'));
  const bookingKey = testMailbox && Deno.env.get('RESEND_BOOKINGS_API_KEY');
  if (body?.emailSettings) {
    if (role !== 'resort_admin' || !permissions.includes('communications.view')) throw new TeamError(403, 'Admin access required.');
    const input = z.discriminatedUnion('action', [
      z.strictObject({ action: z.literal('settings') }),
      z.strictObject({ action: z.literal('toggle'), kind: z.enum(scheduleKinds), enabled: z.boolean() }),
      z.strictObject({ action: z.literal('test'), kind: z.enum(templateKinds), id: z.uuid(), day: z.iso.date() }),
    ]).safeParse(body.emailSettings);
    if (!input.success) throw new TeamError(400, 'Invalid email settings request.');
    const command = input.data;
    if (command.action !== 'settings' && !permissions.includes('communications.send')) throw new TeamError(403, 'Email permission required.');
    if (command.action === 'test') {
      if (!testMailbox || !bookingKey) return { error: 'Test email is not configured.' };
      if (command.day !== today('Asia/Manila').toString()) return { error: 'Reload to preview today’s sample.' };
      return testTemplate(admin, propertyId, command.kind, command.day, command.id, testMailbox, bookingKey);
    }
    const { data, error } = await admin.rpc('demo_email_settings', { p_property_id: propertyId,
      ...(command.action === 'toggle' ? { p_kind: command.kind, p_enabled: command.enabled } : {}) });
    if (error || !data) throw new TeamError(503, 'Email settings are unavailable.');
    return data;
  }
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
    // Only attempt a newly generated email. Loading a workspace never sends its history.
    const pending = bookingKey && communications.find(item => item.status === 'simulated' && !before.communications.includes(item));
    if (pending) {
      pending.status = 'pending';
      pending.testRecipient = testMailbox;
    }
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
    // Commit the reservation first. A failed or stale save must never trigger an email.
    if (pending) {
      const outcome = await sendTestConfirmation(pending, bookingKey, testMailbox);
      const savedResult = await saveDeliveryResult(() => admin.rpc('finish_demo_confirmation', {
        p_property_id: propertyId, p_id: pending.id, p_result: outcome,
      }));
      if (!savedResult) {
        console.error('Booking email status not saved', { id: pending.id });
      } else {
        Object.assign(pending, outcome);
        saved.version++;
      }
    }
  }

  const snapshot = staffSnapshot(store.getState(), saved.version, permissions);
  if (bookingKey && permissions.includes('communications.view')) snapshot.testRecipient = testMailbox;
  return { snapshot };
});

Deno.serve(handler);
