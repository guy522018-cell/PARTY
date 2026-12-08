create schema partyqueue;
revoke all on schema partyqueue from public;
grant usage on schema partyqueue to anon;

create table partyqueue.settings (
  id boolean primary key default true check (id),
  server_key_hash bytea not null
);

create table partyqueue.parties (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  game text not null check (game in ('valorant','overwatch','pubg','lol')),
  title text not null check (length(btrim(title)) between 1 and 60),
  description text not null check (length(btrim(description)) between 1 and 240),
  mode text not null check (length(btrim(mode)) between 1 and 25),
  rank text not null check (length(btrim(rank)) between 1 and 25),
  contact text not null check (length(btrim(contact)) between 1 and 64),
  capacity integer not null check (capacity between 2 and 5),
  mic boolean not null,
  closed boolean not null default false,
  created_at timestamptz not null default now()
);
create index parties_recent on partyqueue.parties (created_at desc, id);
create index parties_owner on partyqueue.parties (owner, created_at);
create table partyqueue.members (
  party_id uuid not null references partyqueue.parties(id) on delete cascade,
  actor uuid not null,
  primary key (party_id,actor)
);
create index members_actor on partyqueue.members (actor,party_id);
alter table partyqueue.settings enable row level security;
alter table partyqueue.parties enable row level security;
alter table partyqueue.members enable row level security;

create function partyqueue.request(actor uuid, server_key text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  action text := payload->>'action';
  selected partyqueue.parties%rowtype;
  result jsonb;
begin
  if actor is null or server_key is null or not exists (
    select 1 from partyqueue.settings where server_key_hash = sha256(convert_to(server_key,'UTF8'))
  ) then
    raise insufficient_privilege;
  end if;

  if action = 'create' then
    perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
    if (select count(*) from partyqueue.parties p
        where p.owner = request.actor and p.created_at > now() - interval '1 hour') >= 5 then
      return jsonb_build_object('error','한 시간에 최대 5개까지 모집할 수 있습니다.');
    end if;
    insert into partyqueue.parties (owner,game,title,description,mode,rank,contact,capacity,mic)
    values (actor,payload->>'game',btrim(payload->>'title'),btrim(payload->>'description'),
      btrim(payload->>'mode'),btrim(payload->>'rank'),btrim(payload->>'contact'),
      (payload->>'capacity')::integer,(payload->>'mic')::boolean);
  elsif action in ('join','leave','close') then
    select * into selected from partyqueue.parties
      where id = (payload->>'id')::uuid for update;
    if not found then return jsonb_build_object('error','파티를 찾을 수 없습니다.'); end if;
    if action = 'close' then
      if selected.owner <> actor then return jsonb_build_object('error','파티장만 모집을 종료할 수 있습니다.'); end if;
      update partyqueue.parties set closed = true where id = selected.id;
    elsif action = 'leave' then
      delete from partyqueue.members m where m.party_id = selected.id and m.actor = request.actor;
    elsif selected.owner <> actor and not exists (
      select 1 from partyqueue.members m where m.party_id = selected.id and m.actor = request.actor
    ) then
      if selected.closed or selected.created_at <= now() - interval '12 hours'
        or 1 + (select count(*) from partyqueue.members m where m.party_id = selected.id) >= selected.capacity then
        return jsonb_build_object('error','모집이 종료되었거나 정원이 가득 찼습니다.');
      end if;
      insert into partyqueue.members (party_id,actor) values (selected.id,actor);
    end if;
  elsif action is distinct from 'list' then
    return jsonb_build_object('error','지원하지 않는 요청입니다.');
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object('id',p.id,'game',p.game,'title',p.title,'description',p.description,
      'mode',p.mode,'rank',p.rank,'capacity',p.capacity,'mic',p.mic,
      'closed',p.closed or p.created_at <= now() - interval '12 hours','owner',p.owner = request.actor,
      'joined',mine.party_id is not null,'size',1 + (select count(*) from partyqueue.members m where m.party_id = p.id),
      'contact',case when p.owner = request.actor or mine.party_id is not null then p.contact end)
    order by p.created_at desc,p.id),'[]'::jsonb)
  into result
  from (
    (select active.* from partyqueue.parties active where active.created_at > now() - interval '12 hours'
      order by active.created_at desc,active.id limit 200)
    union
    (select own.* from partyqueue.parties own where own.owner = request.actor or exists (
      select 1 from partyqueue.members membership where membership.party_id = own.id and membership.actor = request.actor)
      order by own.created_at desc,own.id limit 100)
  ) p
  left join partyqueue.members mine on mine.party_id = p.id and mine.actor = request.actor;
  return jsonb_build_object('parties',result);
end;
$$;
revoke all on function partyqueue.request(uuid,text,jsonb) from public;
grant execute on function partyqueue.request(uuid,text,jsonb) to anon;

create function public.party_queue_request(actor uuid, server_key text, payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select partyqueue.request(actor,server_key,payload)
$$;
revoke all on function public.party_queue_request(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.party_queue_request(uuid,text,jsonb) to anon;
