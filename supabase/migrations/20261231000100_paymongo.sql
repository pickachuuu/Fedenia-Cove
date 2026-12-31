begin;

-- Private to the service RPC. Scope includes mode and merchant account.
create table operations_demo.payment_attempts (
  property_id uuid not null references operations_demo.revisions(property_id),
  scope text not null, id uuid primary key, reference text not null,
  plan text not null check (plan in ('deposit','full')),
  amount bigint not null check(amount > 0), snapshot jsonb not null, request jsonb not null,
  deadline timestamptz not null, created_at timestamptz not null default now(),
  session_id text, checkout_url text, state text not null default 'creating'
    check(state in ('creating','open','closing','expired','paid','review')),
  next_check timestamptz not null default now(), failures int not null default 0,
  unique(property_id,reference), unique(scope,session_id)
);
create index on operations_demo.payment_attempts(property_id,scope,next_check) where state in ('creating','open','closing');
create table operations_demo.payment_events (
  property_id uuid not null references operations_demo.revisions(property_id), scope text not null,
  id text not null, payload jsonb not null, received_at timestamptz not null default now(),
  processed_at timestamptz, tries int not null default 0, next_try timestamptz not null default now(),
  primary key(scope,id)
);
create index on operations_demo.payment_events(property_id,scope,next_try) where processed_at is null;
create table operations_demo.payments (
  property_id uuid not null references operations_demo.revisions(property_id), scope text not null,
  id text not null, attempt_id uuid references operations_demo.payment_attempts(id),
  session_id text not null, amount bigint not null check(amount>0), currency text not null,
  fee bigint, net bigint, method text not null, paid_at timestamptz not null, credited boolean not null,
  primary key(scope,id)
);
create unique index on operations_demo.payments(attempt_id) where credited;
create table operations_demo.payment_allocations (
  scope text not null, payment_id text not null, reference text not null, amount bigint not null check(amount>0),
  primary key(scope,payment_id,reference),foreign key(scope,payment_id) references operations_demo.payments(scope,id)
);
create table operations_demo.payment_refunds (
  scope text not null, id text not null, payment_id text not null, amount bigint not null check(amount>0),
  status text not null check(status in ('processing','succeeded','failed')), reason text not null,
  updated_at timestamptz not null, allocations jsonb, applied_at timestamptz, actor_id uuid,
  primary key(scope,id),foreign key(scope,payment_id) references operations_demo.payments(scope,id)
);
create table operations_demo.payment_reviews (
  property_id uuid not null references operations_demo.revisions(property_id), scope text not null,
  id text not null, reason text not null, created_at timestamptz not null default now(),
  closed_at timestamptz, actor_id uuid, outcome text, primary key(scope,id)
);
create table operations_demo.payment_mail (
  property_id uuid not null, scope text not null, id text primary key, created_at timestamptz default now(),
  next_try timestamptz default now(), tries int not null default 0, done boolean default false
);
create table operations_demo.payment_settlements (
  property_id uuid not null references operations_demo.revisions(property_id), scope text not null,
  day date not null, reference text not null, amount bigint not null, actor_id uuid not null,
  recorded_at timestamptz not null default clock_timestamp(), primary key(property_id,scope,day,recorded_at)
);
revoke all on operations_demo.payment_settlements from public,anon,authenticated,service_role;
create table operations_demo.payment_limits (
  property_id uuid not null, bucket text not null, hits int not null, until_at timestamptz not null,
  primary key(property_id,bucket)
);
revoke all on operations_demo.payment_attempts,operations_demo.payment_events,operations_demo.payments,
  operations_demo.payment_allocations,operations_demo.payment_refunds,operations_demo.payment_reviews,
  operations_demo.payment_mail,operations_demo.payment_limits from public,anon,authenticated,service_role;

-- Capture only the inventory and financial terms. Staff notes don't invalidate a quote.
create function operations_demo.payment_snapshot(r jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_object_agg(key,value) from jsonb_each(r) where key in
 ('reference','companionReference','arrival','departure','schedule','units','partySize','selection',
 'adjustments','charges','deposit','total','terms','holdUntil','deposits','status','source','guestId')
$$;

create function public.payment_store(p_property_id uuid,p_scope text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  op text := p_input->>'op';
  key text := p_input->>'id';
  a operations_demo.payment_attempts%rowtype;
  e operations_demo.payment_events%rowtype;
  pay operations_demo.payments%rowtype;
  refund operations_demo.payment_refunds%rowtype;
  rev bigint;
  actor uuid := coalesce((p_input->>'actor')::uuid,'00000000-0000-4000-8000-000000000001'::uuid);
  updates jsonb := p_input->'changes';
  item jsonb; snap jsonb; body jsonb; result jsonb; rec jsonb;
  amt bigint; portion bigint; remaining bigint; available bigint; hits_now int;
  reason text; booked boolean; ref text;
  at_time timestamptz := clock_timestamp();
begin
  if p_scope is null or p_scope !~ '^(test|live):[A-Za-z0-9_-]+$' then raise exception 'Invalid scope'; end if;
  if op='limit' then
    delete from operations_demo.payment_limits where until_at<now();
    insert into operations_demo.payment_limits as l values(p_property_id,key,1,now()+interval '10 minutes')
      on conflict(property_id,bucket) do update set hits=l.hits+1 returning hits into hits_now;
    return to_jsonb(hits_now <= (p_input->>'max')::int);
  elsif op='attempt' then
    select * into a from operations_demo.payment_attempts where property_id=p_property_id and scope=p_scope
      and (reference=p_input->>'reference' or id::text=key or session_id=p_input->>'session')
      order by (session_id=p_input->>'session') desc nulls last limit 1;
    if not found then return '{}'::jsonb; end if;
    select jsonb_build_object('amount',p.amount,'closed',r.closed_at is not null) into result
      from operations_demo.payments p join operations_demo.payment_reviews r on r.scope=p.scope and r.id=p.id
      where p.attempt_id=a.id order by r.closed_at nulls first limit 1;
    return to_jsonb(a)||jsonb_build_object('review',result);
  elsif op='enqueue' then
    insert into operations_demo.payment_events(property_id,scope,id,payload)
      values(p_property_id,p_scope,key,p_input->'payload') on conflict do nothing;
    return 'true';
  elsif op='work' then
    -- Short leases allow another worker to recover after a crash.
    with due as (select id from operations_demo.payment_events where property_id=p_property_id and scope=p_scope
      and processed_at is null and next_try<=now() order by next_try limit 30 for update skip locked),
    claimed as (update operations_demo.payment_events t set tries=tries+1,next_try=now()+interval '1 minute'
      from due where t.scope=p_scope and t.id=due.id returning t.id)
    select jsonb_build_object('events',coalesce(jsonb_agg(id),'[]')) into result from claimed;
    with due as (select id from operations_demo.payment_attempts where property_id=p_property_id and scope=p_scope
      and state in ('creating','open','closing') and next_check<=now() order by (deadline<=now() or state='closing') desc,next_check limit 20 for update skip locked),
    claimed as (update operations_demo.payment_attempts t set failures=failures+1,next_check=now()+interval '1 minute'
      from due where t.id=due.id returning t.*)
    select result||jsonb_build_object('attempts',coalesce(jsonb_agg(claimed),'[]')) into result from claimed;
    return result;
  elsif op='mail' then
    with due as (select id from operations_demo.payment_mail where property_id=p_property_id and scope=p_scope
      and not done and next_try<=now() and tries<6 order by next_try limit 10 for update skip locked),
    claimed as (update operations_demo.payment_mail m set tries=tries+1,next_try=now()+interval '1 minute'
      from due where m.id=due.id returning m.id,m.tries)
    select coalesce(jsonb_agg(jsonb_build_object('message',c.record,'tries',m.tries)),'[]') into result
      from claimed m join operations_demo.communications c on c.property_id=p_property_id and c.id=m.id;
    return result;
  elsif op='delivered' then
    update operations_demo.payment_mail set done=true where property_id=p_property_id and scope=p_scope and id=key;
    if found then perform public.finish_demo_confirmation(p_property_id,key,p_input->'outcome'); end if;
    return 'true';
  elsif op='event' then
    select payload into result from operations_demo.payment_events where property_id=p_property_id and scope=p_scope
      and id=key and processed_at is null;
    return coalesce(result,'{}');
  elsif op='attach' then
    update operations_demo.payment_attempts set session_id=p_input->>'session',checkout_url=p_input->>'url',
      state=case when state='creating' and deadline>clock_timestamp() then 'open' else 'closing' end,
      failures=0,next_check=least(deadline,now()+interval '45 seconds')
      where property_id=p_property_id and scope=p_scope and id=key::uuid and session_id is null;
    return 'true';
  elsif op='checked' then
    update operations_demo.payment_attempts set failures=0,
      next_check=least(deadline,now()+interval '45 seconds'),
      state=case when p_input->>'expired'='true' then 'expired' else state end
      where property_id=p_property_id and scope=p_scope and id=key::uuid and state in ('open','closing');
    return 'true';
  elsif op='settle' then
    insert into operations_demo.payment_settlements(property_id,scope,day,reference,amount,actor_id)
      values(p_property_id,p_scope,(p_input->>'day')::date,p_input->>'reference',(p_input->>'amount')::bigint,actor);
    return 'true';
  elsif op='resolve' then
    update operations_demo.payment_reviews set actor_id=actor,outcome=p_input->>'outcome',closed_at=now()
      where property_id=p_property_id and scope=p_scope and id=key and closed_at is null;
    return to_jsonb(found);
  end if;

  -- Serialize with all inventory, offline receipt, and booking edits.
  select version into rev from operations_demo.revisions where property_id=p_property_id for update;
  if not found then raise exception 'Property not initialized'; end if;
  if op in ('start','release','apply') and rev is distinct from (p_input->>'version')::bigint then return 'false'; end if;
  if op in ('start','release') then
    if not public.save_operations_demo(p_property_id,actor,rev,'website-checkout',updates) then return 'false'; end if;
    if op='start' and (p_input->>'amount')::bigint>0 then
      select jsonb_agg(operations_demo.payment_snapshot(value)),
        sum((value->>case when p_input->>'plan'='full' then 'total' else 'deposit' end)::bigint)
        into snap,amt from jsonb_array_elements(updates->'reservations');
      if amt is distinct from (p_input->>'amount')::bigint then raise exception 'Invalid amount'; end if;
      insert into operations_demo.payment_attempts(property_id,scope,id,reference,plan,amount,snapshot,request,deadline)
        values(p_property_id,p_scope,key::uuid,snap->0->>'reference',p_input->>'plan',amt,snap,p_input->'request',
          (snap->0->>'holdUntil')::timestamptz);
    elsif op='release' then
      update operations_demo.payment_attempts set state='closing',next_check=now()
        where property_id=p_property_id and scope=p_scope and id=key::uuid and state in ('creating','open');
    end if;
  elsif op in ('apply','refund') then
    select * into e from operations_demo.payment_events where property_id=p_property_id and scope=p_scope and id=key for update;
    if not found or e.processed_at is not null then return 'true'; end if;
    body:=e.payload;
    if op='apply' and body->>'kind'='paid' then
      if exists(select from operations_demo.payments where scope=p_scope and id=body->>'id') then
        update operations_demo.payment_events set processed_at=now() where scope=p_scope and id=key;
        return 'true';
      end if;
      select * into a from operations_demo.payment_attempts where property_id=p_property_id and scope=p_scope
        and session_id=body->>'session' for update;
      if not found then
        if exists(select from operations_demo.payment_attempts where property_id=p_property_id and scope=p_scope
          and id::text=body->>'attempt' and session_id is null) and e.received_at>now()-interval '10 minutes' then return 'false'; end if;
        reason:='Unmatched session';
      elsif a.id::text is distinct from body->>'attempt' or body->>'currency' is distinct from 'PHP'
         or a.amount is distinct from (body->>'amount')::bigint then reason:='Payment details differ';
      elsif a.state='paid' then reason:='Additional payment';
      elsif a.state<>'open' or a.deadline<=clock_timestamp() then reason:='Late or cancelled payment';
      else
        for item in select value from jsonb_array_elements(a.snapshot) loop
          select record into rec from operations_demo.reservations where property_id=p_property_id and reference=item->>'reference';
          if operations_demo.payment_snapshot(rec) is distinct from item or rec->>'status'<>'pending'
            or rec->'deposits'<>'[]'::jsonb then reason:='Booking changed'; exit; end if;
          if (rec->>'arrival')::date < (clock_timestamp() at time zone 'Asia/Manila')::date or
             (rec->>'arrival'=rec->>'departure' and (rec->>'arrival')::date +
               (rec#>>'{schedule,start}')::int*interval '1 minute' <= clock_timestamp() at time zone 'Asia/Manila')
            then reason:='Late or cancelled payment'; exit; end if;
        end loop;
      end if;
      booked:=reason is null;
      insert into operations_demo.payments values(p_property_id,p_scope,body->>'id',a.id,body->>'session',
        (body->>'amount')::bigint,body->>'currency',(body->>'fee')::bigint,(body->>'net')::bigint,
        body->>'method',(body->>'at')::timestamptz,booked);
      if booked then
        if updates is null or jsonb_array_length(updates->'reservations')<>jsonb_array_length(a.snapshot)
          then raise exception 'Missing allocations'; end if;
        for item in select value from jsonb_array_elements(a.snapshot) loop
          portion:=(item->>case when a.plan='full' then 'total' else 'deposit' end)::bigint;
          select value into rec from jsonb_array_elements(updates->'reservations') where value->>'reference'=item->>'reference';
          if rec->>'status' is distinct from 'confirmed' or (portion>0 and rec#>>'{deposits,0,provider}' is distinct from 'paymongo') or coalesce((rec#>>'{deposits,0,amount}')::bigint,0)<>portion
            or (portion>0 and rec#>>'{deposits,0,paymentReference}' is distinct from 'PM:'||(body->>'id')||':'||(item->>'reference'))
            then raise exception 'Allocation mismatch'; end if;
          if portion>0 then
            insert into operations_demo.payment_allocations values(p_scope,body->>'id',item->>'reference',portion);
          end if;
        end loop;
        if not public.save_operations_demo(p_property_id,actor,rev,'website-checkout',updates) then
          raise exception 'Retry after deadline' using errcode='40001';
        end if;
        update operations_demo.payment_attempts set state='paid' where id=a.id;
      else
        insert into operations_demo.payment_reviews(property_id,scope,id,reason) values(p_property_id,p_scope,body->>'id',reason);
        update operations_demo.payment_attempts set state='review' where id=a.id and state<>'paid';
      end if;
    elsif op='refund' and body->>'kind'='refund' then
      select * into pay from operations_demo.payments where property_id=p_property_id and scope=p_scope and id=body->>'payment';
      if not found then return 'false'; end if;
      if body->>'currency' is distinct from pay.currency then raise exception 'Invalid refund currency'; end if;
      insert into operations_demo.payment_refunds as r(scope,id,payment_id,amount,status,reason,updated_at)
        values(p_scope,body->>'id',pay.id,(body->>'amount')::bigint,body->>'status',body->>'reason',(body->>'at')::timestamptz)
        on conflict(scope,id) do update set status=excluded.status,updated_at=excluded.updated_at
        where r.status='processing' and r.payment_id=excluded.payment_id and r.amount=excluded.amount
          and excluded.updated_at>=r.updated_at;
    else raise exception 'Unexpected event'; end if;
    update operations_demo.payment_events set processed_at=now() where scope=p_scope and id=key;
  elsif op='allocate' then
    body:=p_input;
  else raise exception 'Invalid operation'; end if;

  if op in ('refund','allocate') then
    select r.* into refund from operations_demo.payment_refunds r join operations_demo.payments p
      on p.scope=r.scope and p.id=r.payment_id where r.scope=p_scope and r.id=body->>'id' and p.property_id=p_property_id;
    if not found or refund.status<>'succeeded' or refund.applied_at is not null then return 'true'; end if;
    select * into pay from operations_demo.payments where scope=p_scope and id=refund.payment_id;
    select pay.amount-coalesce(sum(amount),0) into remaining from operations_demo.payment_refunds
      where scope=p_scope and payment_id=pay.id and applied_at is not null;
    if refund.amount>remaining then raise exception 'Excess refund'; end if;
    -- An uncredited charge can be returned without touching any booking.
    result:='{}'; amt:=0;
    if pay.credited then
      select count(*) into hits_now from operations_demo.payment_allocations where scope=p_scope and payment_id=pay.id;
      if hits_now>1 and refund.amount<remaining and op='refund' then return 'true'; end if;
      updates:=jsonb_build_object('reservations','[]'::jsonb,'events','[]'::jsonb);
      for ref,available in select reference,amount from operations_demo.payment_allocations where scope=p_scope and payment_id=pay.id loop
        select available-coalesce(sum((allocations->>ref)::bigint),0) into available from operations_demo.payment_refunds
          where scope=p_scope and payment_id=pay.id and applied_at is not null;
        portion:=case when op='allocate' then coalesce((p_input->'allocations'->>ref)::bigint,0)
          when hits_now=1 then refund.amount else available end;
        if portion<0 or portion>available then raise exception 'Invalid refund allocation'; end if;
        if portion=0 then continue; end if;
        select record into strict rec from operations_demo.reservations where property_id=p_property_id and reference=ref;
        amt:=amt+portion;
        result:=result||jsonb_build_object(ref,portion);
        rec:=rec||jsonb_build_object('deposits',jsonb_build_array(jsonb_build_object('at',refund.updated_at,
          'amount',-portion,'provider','paymongo','method',pay.method,'paymentReference','PM:'||refund.id||':'||ref))||(rec->'deposits'),
          'activity',jsonb_build_array(jsonb_build_object('actor','PayMongo','at',at_time,'message','Refund verified · '||refund.id))||(rec->'activity'));
        updates:=jsonb_build_object('reservations',(updates->'reservations')||jsonb_build_array(rec),
          'events',(updates->'events')||jsonb_build_array(jsonb_build_object('module','payments','action','Verified PayMongo refund',
            'target',ref,'details',jsonb_build_array(refund.id,refund.reason))));
      end loop;
      if amt<>refund.amount then raise exception 'Refund must balance'; end if;
      if not public.save_operations_demo(p_property_id,actor,rev,'refund',updates) then raise exception 'Refund conflict'; end if;
    end if;
    update operations_demo.payment_refunds set allocations=result,applied_at=now(),actor_id=actor where scope=p_scope and id=refund.id;
  elsif op='start' or (op='apply' and booked) then
    insert into operations_demo.payment_mail(property_id,scope,id)
      select p_property_id,p_scope,value->>'id' from jsonb_array_elements(updates->'communications') where value->>'status'='pending';
  end if;
  return 'true';
end;
$$;
revoke all on function public.payment_store(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.payment_store(uuid,text,jsonb) to service_role;

create function public.payment_report(p_property_id uuid,p_scope text,p_day date)
returns jsonb language sql security definer stable set search_path='' as $$
  with charges as (
    select p.*,a.reference, r.reason,r.closed_at,r.outcome,r.actor_id,
      coalesce((select jsonb_object_agg(x.reference,x.amount) from operations_demo.payment_allocations x
        where x.scope=p.scope and x.payment_id=p.id),'{}') allocations,
      coalesce((select jsonb_agg(to_jsonb(f)-'scope' order by updated_at desc) from operations_demo.payment_refunds f
        where f.scope=p.scope and f.payment_id=p.id),'[]') refunds
    from operations_demo.payments p left join operations_demo.payment_attempts a on a.id=p.attempt_id
      left join operations_demo.payment_reviews r on r.scope=p.scope and r.id=p.id
    where p.property_id=p_property_id and p.scope=p_scope and
      ((p.paid_at at time zone 'Asia/Manila')::date=p_day or (r.id is not null and r.closed_at is null)
        or exists(select from operations_demo.payment_refunds f where f.scope=p.scope and f.payment_id=p.id
          and ((f.updated_at at time zone 'Asia/Manila')::date=p_day or f.status='processing' or
            (f.status='succeeded' and f.applied_at is null))))
  )
  select jsonb_build_object('payments',coalesce((select jsonb_agg(to_jsonb(charges)-'scope'-'property_id' order by paid_at desc) from charges),'[]'),
    'unresolved',coalesce((select jsonb_agg(jsonb_build_object('reference',reference,'state',state,'amount',amount,'deadline',deadline,
    'session',session_id,'failures',failures)) from operations_demo.payment_attempts
    where property_id=p_property_id and scope=p_scope and state in ('creating','open','closing')),'[]'),
    'settlement',(select to_jsonb(s)-'scope'-'property_id' from operations_demo.payment_settlements s
      where property_id=p_property_id and scope=p_scope and day=p_day order by recorded_at desc limit 1),
    'backlog',(select count(*) from operations_demo.payment_events where property_id=p_property_id and scope=p_scope
       and processed_at is null and received_at<now()-interval '2 minutes'))
$$;
revoke all on function public.payment_report(uuid,text,date) from public,anon,authenticated;
grant execute on function public.payment_report(uuid,text,date) to service_role;

-- If a staff member edits a held booking, retire the outstanding hosted URL.
create function operations_demo.close_superseded_checkout() returns trigger language plpgsql set search_path='' as $$
begin
  if old.record->>'status'='pending' and old.record->>'source'='website'
     and operations_demo.payment_snapshot(old.record) is distinct from operations_demo.payment_snapshot(new.record) then
    update operations_demo.payment_attempts set state='closing',next_check=now() where property_id=new.property_id
      and reference in (old.reference,old.record->>'companionReference') and state in ('creating','open');
  end if;
  return new;
end;
$$;
create trigger close_superseded_checkout after update of record on operations_demo.reservations
for each row execute function operations_demo.close_superseded_checkout();

commit;
