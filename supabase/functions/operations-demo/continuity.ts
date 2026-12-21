import { z } from 'zod';
import { TeamError } from '../_shared/team.ts';
const id=z.uuid(), note=z.string().trim().min(3).max(500);
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('health')}),
  z.object({action:z.literal('manifest')}),
  z.object({action:z.literal('ack'),id}),
  z.object({action:z.literal('reconcile'),id}),
  z.object({action:z.literal('lookup'),id}),
  z.object({action:z.literal('resolve'),id,actor:id,result:z.enum(['pending','saved','conflict']),note}),
  z.object({action:z.literal('retry'),id:z.string().max(100)}),
  z.object({action:z.literal('mailReview'),id:z.string().max(100),note}),
  z.object({action:z.literal('backup'),verified:z.boolean(),note}),
  z.object({action:z.literal('schedule'),start:z.iso.datetime(),end:z.iso.datetime()}),
  z.object({action:z.literal('cancel')}),
  z.object({action:z.literal('incident'),id,state:z.enum(['Degraded','Partial outage','Major outage','Recovering','Operational']),
    impact:note,step:note,phase:z.enum(['Detected','Acknowledged','Update','Resolved']),cause:note.optional(),prevention:note.optional()}),
]);
export function validateCommand(data:unknown,admin:boolean,desk:boolean,send:boolean) {
  const parsed=command.safeParse(data);
  if (!parsed.success) throw new TeamError(400,'Check the request.');
  const c=parsed.data;
  if (c.action==='manifest'? !desk : !admin && !['ack','lookup','reconcile'].includes(c.action))
    throw new TeamError(403,'Insufficient permission.');
  if (c.action==='retry' && !send) throw new TeamError(403,'Email permission required.');
  if (c.action==='schedule' && (Date.parse(c.start)>=Date.parse(c.end) || Date.parse(c.end)<=Date.now()))
    throw new TeamError(400,'Check the maintenance window.');
  if (c.action==='incident' && ((c.phase==='Resolved')!==(c.state==='Operational') ||
    (c.phase==='Resolved' && (!c.cause || !c.prevention)))) throw new TeamError(400,'Include cause and prevention before resolving.');
  return c;
}
