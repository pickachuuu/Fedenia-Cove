import { validateCommand } from './continuity.ts';
import { manifest } from '../_shared/demo/manifest.ts';
import { continuity, notice } from '../_shared/demo/continuity.ts';
import { demoCatalog } from '../_shared/demo/commerce.ts';
import { report, validFilters, reportBases } from '../_shared/demo/reports.ts';
import { emailMedia } from '../_shared/demo/email-media.ts';
import { sweepPhotos } from '../_shared/demo/photo-storage.ts';
import { z } from 'zod';
import { templateKinds, scheduleKinds } from '../_shared/demo/email-templates.ts';
import { testTemplate } from './template-test.ts';
import { configuredMailbox, commitWithConfirmation } from '../_shared/demo/resend.ts';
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
  const service = continuity(admin, propertyId, actorId);
  if (body?.continuity) {
    const command = validateCommand(body.continuity,role==='resort_admin',canView && permissions.includes('guests.view'),permissions.includes('communications.send'));
    if (command.action==='manifest') {
      const {data,error}=await admin.rpc('read_operations_demo',{p_property_id:propertyId,p_actor_id:actorId});
      if (error || !data) throw new TeamError(503,'Manifest unavailable.');
      const sheet=manifest(today('Asia/Manila').toString(),data.rooms,data.reservations);
      await service({...command,day:sheet.day,rows:sheet.rows.length});
      return sheet;
    }
    if (command.action==='health') return {...await service(command),status:await service({action:'status'})};
    return service(command);
  }
  const status=await service({action:'status'});
  if (status.paused && body?.emailSettings && body.emailSettings.action!=='settings') return {error:notice(status)};
  if (body?.report) {
    if (role!=='resort_admin' || !canView) throw new TeamError(403,'Admin access required.');
    const parsed=z.object({from:z.string(),to:z.string(),room:z.string(),source:z.string(),status:z.string(),basis:z.enum(reportBases).optional()}).safeParse(body.report);
    if (!parsed.success || !validFilters(parsed.data)) throw new TeamError(400,'Check report filters.');
    const {data,error}=await admin.rpc('read_operations_demo',{p_property_id:propertyId,p_actor_id:actorId});
    if (error || !data) throw new TeamError(503,'Reports unavailable.');
    return report(data.rooms,data.reservations,parsed.data);
  }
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
  const parsed = demoRequest.safeParse(body?.activityPhotoRequest ?? body?.unitRequest ?? body?.spaceRequest ?? body?.guestRequest ?? body?.inventoryRequest ?? body?.ratedRequest ?? body);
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

  const attempt=body?.operationId;
  if (attempt!==undefined && !z.uuid().safeParse(attempt).success) throw new TeamError(400,'Invalid operation.');
  const digest=attempt && change ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(JSON.stringify(input)))),b=>b.toString(16).padStart(2,'0')).join('') : undefined;
  let activityPhotos = false;
  const savingPhotos = change?.kind === 'room' && change.photoIds !== undefined;
  async function save(version: number, action: string, changes: DemoData | { id?: string }) {
    const rpc = activityPhotos && action === 'policy' ? 'save_demo_activity_photos'
      : savingPhotos && action !== 'expire' && action !== 'seed' ? 'save_demo_space' : 'save_operations_demo';
    const track=attempt && change && action!=='seed' && action!=='expire';
    if (track) {
      const reference='reference' in change ? change.reference :
        ('reservations' in changes ? changes.reservations[0]?.reference : undefined);
      const record=await service({action:'begin',id:attempt,digest,kind:change.kind,reference});
      if (record.result!=='pending') return false;
    }
    const { data, error } = await admin.rpc(track?'commit_demo_attempt':rpc, {
      ...(track?{p_id:attempt,p_digest:digest,p_target:rpc}:{}),
      ...ids, p_version: version, p_action: action, p_changes: changes,
    });
    if (error?.code === '22023' && activityPhotos) throw new TeamError(400, 'Photo unavailable. Reopen the activity and upload again.');
    if (error?.code === '22023' && savingPhotos) throw new TeamError(400, 'Photo selection expired. Reopen the space and upload again.');
    if (error) throw error;
    return data === true;
  }

  const startDate = today('Asia/Manila').toString();
  let saved = await read();
  if (!saved) {
    if (Deno.env.get('PAYMONGO_MODE')) throw new TeamError(503, 'Configure the test property before accepting payments.');
    const { rooms, reservations, notifications, guests, notes, communications } = createWorkspace(startDate, actor, true).getState();
    await save(0, 'seed', { rooms, reservations, notifications, guests, notes, communications });
    saved = await read();
    if (!saved) throw new Error('Demo initialization failed');
  }
  if (!saved.guests || !saved.notes || !saved.communications) return { error: 'Install the guest records migration before using the demo.' };
  if (change && ['category', 'room', 'policy'].includes(change.kind) && !saved.policy) return { error: 'Install the resort settings migration before saving.' };
  if (change && attempt) {
    const prior=await service({action:'lookup',id:attempt,digest});
    if (prior.result==='saved') {
      const current=createWorkspace(startDate,actor,false);
      current.setState(saved);
      return {snapshot:staffSnapshot(current.getState(),saved.version,permissions),reference:prior.reference};
    }
    if (prior.result!=='absent') return {error:'Review the earlier operation before trying again.'};
  }
  if (change && status.paused) return {error:notice(status)};
  if ('version' in input && input.version !== saved.version) return stale;

  if (change && saved.rooms.some(room => !room.physical)) return { error: 'Physical inventory setup is in progress. Refresh shortly.' };
  const store = createWorkspace(startDate, actor, false);
  if (saved.policy) saved.policy = { ...saved.policy, catalog: demoCatalog(saved.policy.catalog) };
  activityPhotos = change?.kind === 'policy' && !!(change.policy.catalog?.addons.some(a => a.photoId)
    || saved.policy?.catalog?.addons.some(a => a.photoId));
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
    if (change.kind === 'room' && change.id && !body?.unitRequest && !body?.spaceRequest && !body?.guestRequest && !body?.inventoryRequest) {
      const current = saved.rooms.find(item => item.id === change.id);
      if (current) change.category = categoryId(current);
    }
    const before = store.getState();
    const result = applyChange(store, change, permissions.includes('guests.view'), role === 'resort_admin');
    if (result.error) return { error: result.error };
    const { rooms, reservations, notifications, guests, notes, communications } = store.getState();
    // Only attempt a newly generated email. Loading a workspace never sends its history.
    const message = communications.find(item => !before.communications.includes(item));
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
    const { committed, resultSaved } = await commitWithConfirmation(message, bookingKey, testMailbox,
      () => save(saved.version, 'policy' in changes ? 'policy' : change.kind, changes),
      (id, outcome) => admin.rpc('finish_demo_confirmation', {
        p_property_id: propertyId, p_id: id, p_result: outcome,
      }), fetch, emailMedia(admin, propertyId, rooms));
    if (!committed) return stale;
    if (savingPhotos || activityPhotos) await sweepPhotos(admin, propertyId);
    if (change.kind !== 'read-notifications') saved.version++;
    if (resultSaved) saved.version++;
  }

  const snapshot = staffSnapshot(store.getState(), saved.version, permissions);
  if (bookingKey && permissions.includes('communications.view')) snapshot.testRecipient = testMailbox;
  return { snapshot, service: { paused:status.paused, notice:notice(status) } };
});

Deno.serve(handler);
