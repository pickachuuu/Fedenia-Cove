-- Private records, reachable only through the authenticated Edge dispatcher.
create table operations_demo.attempts (
 property_id uuid not null, actor_id uuid not null, id uuid not null, digest text not null,
 action text not null, reference text, started timestamptz default now() not null,
 result text not null default 'pending', finished timestamptz, acknowledged timestamptz,
 primary key(property_id,actor_id,id)
);
create table operations_demo.continuity_events (
 property_id uuid not null, actor_id uuid not null, at timestamptz default now() not null,
 event jsonb not null, seq bigint generated always as identity primary key
);
create index on operations_demo.continuity_events(property_id,seq desc);
create index on operations_demo.attempts(property_id,started desc);
alter table operations_demo.attempts enable row level security;
alter table operations_demo.continuity_events enable row level security;

create function public.demo_continuity(p_property_id uuid,p_actor_id uuid,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 cmd text := p_input->>'action';
 item operations_demo.attempts;
 window_data jsonb;
 incident jsonb;
begin
 select event into window_data from operations_demo.continuity_events
 where property_id=p_property_id and event->>'action' in ('schedule','cancel') order by seq desc limit 1;
 select event into incident from operations_demo.continuity_events
 where property_id=p_property_id and event->>'action'='incident' order by seq desc limit 1;
 if cmd='status' then
   return jsonb_build_object('start',window_data->>'start','end',window_data->>'end',
     'paused',coalesce(now()>=(window_data->>'start')::timestamptz and now()<(window_data->>'end')::timestamptz,false),
     'state',coalesce(incident->>'state','Operational'));
 end if;
 if p_actor_id is null then raise exception 'Actor required'; end if;
 if cmd in ('lookup','begin','ack','reconcile') then
   if cmd='reconcile' then
     -- Seal an absent ID so a delayed first submission cannot land after a negative check.
     insert into operations_demo.attempts(property_id,actor_id,id,digest,action,result,finished,acknowledged)
       values(p_property_id,p_actor_id,(p_input->>'id')::uuid,'','unreceived','abandoned',now(),now())
       on conflict do nothing;
   end if;
   if cmd='begin' then
     insert into operations_demo.attempts(property_id,actor_id,id,digest,action,reference)
       values(p_property_id,p_actor_id,(p_input->>'id')::uuid,p_input->>'digest',p_input->>'kind',p_input->>'reference')
       on conflict do nothing;
   end if;
   if cmd='ack' then
     update operations_demo.attempts set acknowledged=now() where property_id=p_property_id and actor_id=p_actor_id
       and id=(p_input->>'id')::uuid and result<>'pending';
   end if;
   select * into item from operations_demo.attempts where property_id=p_property_id and actor_id=p_actor_id and id=(p_input->>'id')::uuid;
   if not found then return '{"result":"absent"}'; end if;
   if p_input ? 'digest' and item.digest<>p_input->>'digest' then return '{"result":"mismatch"}'; end if;
   return jsonb_build_object('result',item.result,'reference',item.reference,'kind',item.action);
 end if;
 if cmd='health' then
   return jsonb_build_object(
    'events',(select coalesce(jsonb_agg(e),'[]') from (select at,actor_id,event from operations_demo.continuity_events
       where property_id=p_property_id order by seq desc limit 100) e),
    'review',(select coalesce(jsonb_agg(a),'[]') from (select actor_id,id,action,reference,started,result,finished
       from operations_demo.attempts where property_id=p_property_id and acknowledged is null and started<now()-interval '30 seconds'
       order by started) a),
    'mail',(select coalesce(jsonb_agg(m),'[]') from (select id,reference,record->>'status' as status,attempt_no,retry_at,superseded,
       record->>'at' as at from operations_demo.communications where property_id=p_property_id and
       record->>'status' in ('failed','unknown','bounced','complained') order by claimed_at desc) m),
    'backup',(select event from operations_demo.continuity_events where property_id=p_property_id and event->>'action'='backup' order by seq desc limit 1),
    'incidents',(select coalesce(jsonb_agg(i),'[]') from (
      select event->>'id' as id,min(at) as detected,min(at) filter(where event->>'phase'='Acknowledged') as acknowledged,
        max(at) filter(where event->>'phase'='Resolved') as resolved,
        extract(epoch from coalesce(max(at) filter(where event->>'phase'='Resolved'),now())-min(at))::int as seconds,
        (array_agg(event order by seq desc))[1] as latest
      from operations_demo.continuity_events where property_id=p_property_id and event->>'action'='incident'
      group by event->>'id' order by min(at) desc limit 50) i),
    'incident',incident);
 end if;
 if cmd='incident' then
   perform pg_advisory_xact_lock(hashtextextended(p_property_id::text,1));
   select event into incident from operations_demo.continuity_events
    where property_id=p_property_id and event->>'action'='incident' order by seq desc limit 1;
   if (p_input->>'phase'='Detected' and incident is not null and incident->>'phase'<>'Resolved')
     or (p_input->>'phase'<>'Detected' and (incident is null or incident->>'phase'='Resolved' or incident->>'id'<>p_input->>'id')) then
     return '{"error":"Reload the active incident."}';
   end if;
 elsif cmd='resolve' then
   update operations_demo.attempts set acknowledged=now(),finished=coalesce(finished,now()),
     result=case when result='pending' then 'abandoned' else result end
    where property_id=p_property_id and actor_id=(p_input->>'actor')::uuid and id=(p_input->>'id')::uuid
      and result=p_input->>'result' and acknowledged is null and started<now()-interval '30 seconds';
   if not found then return '{"error":"Refresh and review the outcome again."}'; end if;
 elsif cmd='retry' then
   update operations_demo.communications set retry_at=now() where property_id=p_property_id and id=p_input->>'id'
    and not superseded and attempt_no<3 and retry_at>now() and record->>'status'='failed';
   if not found then return '{"error":"This attempt cannot be retried."}'; end if;
 elsif cmd not in ('incident','manifest','schedule','cancel','backup','mailReview') then
   raise exception 'Unsupported command';
 end if;
 insert into operations_demo.continuity_events(property_id,actor_id,event) values(p_property_id,p_actor_id,p_input);
 return '{"ok":true}';
end $$;

-- Serialize concurrent retries. Only the winner may dispatch an email.
create function public.commit_demo_attempt(p_property_id uuid,p_actor_id uuid,p_id uuid,p_digest text,
 p_version bigint,p_action text,p_changes jsonb,p_target text)
returns boolean language plpgsql security definer set search_path='' as $$
declare saved boolean;
begin
 perform 1 from operations_demo.attempts where property_id=p_property_id and actor_id=p_actor_id and id=p_id
   and digest=p_digest and result='pending' for update;
 if not found then return false; end if;
 if (public.demo_continuity(p_property_id,null,'{"action":"status"}')->>'paused')::boolean then return false; end if;
 saved := case p_target
   when 'save_demo_space' then public.save_demo_space(p_property_id,p_actor_id,p_version,p_action,p_changes)
   when 'save_demo_activity_photos' then public.save_demo_activity_photos(p_property_id,p_actor_id,p_version,p_action,p_changes)
   when 'save_operations_demo' then public.save_operations_demo(p_property_id,p_actor_id,p_version,p_action,p_changes)
   else false end;
 update operations_demo.attempts set result=case when saved then 'saved' else 'conflict' end,finished=now()
   where property_id=p_property_id and actor_id=p_actor_id and id=p_id;
 return saved;
end $$;
revoke all on function public.demo_continuity(uuid,uuid,jsonb), public.commit_demo_attempt(uuid,uuid,uuid,text,bigint,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.demo_continuity(uuid,uuid,jsonb), public.commit_demo_attempt(uuid,uuid,uuid,text,bigint,text,jsonb,text) to service_role;
