-- The shop's book. Only people in public.members can read or change anything.
create table public.members (
  user_id uuid primary key references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 60),
  created_at timestamptz not null default now()
);
-- One-time links. Only a hash is kept, and only the join function (service role) reads this table.
create table public.invites (
  code_hash text primary key,
  reset_user uuid references auth.users on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days'
);

create table public.cars (
  id uuid primary key, name text not null check (length(name) between 1 and 200), brand text not null default '',
  price numeric(12,2) not null default 0 check (price >= 0), created_at timestamptz not null default now()
);
create table public.lots (
  id uuid primary key, car_id uuid not null references public.cars on delete cascade,
  qty integer not null check (qty > 0), cost numeric(12,2) not null default 0 check (cost >= 0),
  stage text not null check (stage in ('upcoming','shipping','stock')), bought_on date not null default current_date
);
create table public.orders (
  id uuid primary key, customer text not null check (length(customer) between 1 and 200), note text not null default '',
  ordered_on date not null default current_date, created_at timestamptz not null default now()
);
create table public.items (
  id uuid primary key, order_id uuid not null references public.orders on delete cascade,
  car_id uuid references public.cars on delete set null, name text not null,
  qty integer not null check (qty > 0), price numeric(12,2) not null default 0 check (price >= 0),
  status text not null check (status in ('prebooked','sold','delivered','cancelled'))
);
create table public.payments (
  id uuid primary key, order_id uuid not null references public.orders on delete cascade,
  amount numeric(12,2) not null check (amount > 0), paid_on date not null default current_date
);
create table public.costs (
  id uuid primary key, what text not null default '', type text not null default 'other',
  amount numeric(12,2) not null check (amount > 0), spent_on date not null default current_date
);
create index on public.lots (car_id);
create index on public.items (order_id);
create index on public.items (car_id);
create index on public.payments (order_id);
create index on public.invites (reset_user);

create schema private;
grant usage on schema private to authenticated;
create function private.is_member() returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.members where user_id = (select auth.uid())) $$;
revoke all on function private.is_member() from public, anon;
grant execute on function private.is_member() to authenticated;

alter table public.members enable row level security;
alter table public.invites enable row level security;
revoke all on public.members, public.invites from anon, authenticated;
grant select on public.members to authenticated;
create policy "members see members" on public.members for select to authenticated using ((select private.is_member()));
do $$ declare t text; begin
  foreach t in array array['cars','lots','orders','items','payments','costs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "members only" on public.%I for all to authenticated using ((select private.is_member())) with check ((select private.is_member()))', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;
grant select, insert, update, delete on all tables in schema public to service_role;

-- Every save goes through here, so an order, its cars and its payments are stored together or not at all.
-- p = { cars:[…], lots:[…], orders:[…], items:[…], payments:[…], costs:[…], del:{ cars:[ids], … } }
create function public.save(p jsonb) returns void language plpgsql security invoker set search_path = '' as $$
declare t text;
begin
  if not private.is_member() then raise exception 'not a member' using errcode = '42501'; end if;
  foreach t in array array['payments','items','lots','orders','cars','costs'] loop
    if p->'del' ? t then
      execute format('delete from public.%I where id in (select v::uuid from jsonb_array_elements_text($1) v)', t) using p->'del'->t;
    end if;
  end loop;
  insert into public.cars (id,name,brand,price)
    select id,name,coalesce(brand,''),coalesce(price,0) from jsonb_populate_recordset(null::public.cars, coalesce(p->'cars','[]'))
    on conflict (id) do update set name=excluded.name, brand=excluded.brand, price=excluded.price;
  insert into public.lots (id,car_id,qty,cost,stage,bought_on)
    select id,car_id,qty,coalesce(cost,0),stage,coalesce(bought_on,current_date) from jsonb_populate_recordset(null::public.lots, coalesce(p->'lots','[]'))
    on conflict (id) do update set qty=excluded.qty, cost=excluded.cost, stage=excluded.stage, bought_on=excluded.bought_on;
  insert into public.orders (id,customer,note,ordered_on)
    select id,customer,coalesce(note,''),coalesce(ordered_on,current_date) from jsonb_populate_recordset(null::public.orders, coalesce(p->'orders','[]'))
    on conflict (id) do update set customer=excluded.customer, note=excluded.note, ordered_on=excluded.ordered_on;
  insert into public.items (id,order_id,car_id,name,qty,price,status)
    select id,order_id,car_id,name,qty,coalesce(price,0),status from jsonb_populate_recordset(null::public.items, coalesce(p->'items','[]'))
    on conflict (id) do update set car_id=excluded.car_id, name=excluded.name, qty=excluded.qty, price=excluded.price, status=excluded.status;
  insert into public.payments (id,order_id,amount,paid_on)
    select id,order_id,amount,coalesce(paid_on,current_date) from jsonb_populate_recordset(null::public.payments, coalesce(p->'payments','[]'))
    on conflict (id) do update set amount=excluded.amount, paid_on=excluded.paid_on;
  insert into public.costs (id,what,type,amount,spent_on)
    select id,coalesce(what,''),coalesce(type,'other'),amount,coalesce(spent_on,current_date) from jsonb_populate_recordset(null::public.costs, coalesce(p->'costs','[]'))
    on conflict (id) do update set what=excluded.what, type=excluded.type, amount=excluded.amount, spent_on=excluded.spent_on;
end $$;
revoke all on function public.save(jsonb) from public, anon;
grant execute on function public.save(jsonb) to authenticated;

-- Makes a one-time link code: for a new partner, or a new password for an existing one.
create function public.create_invite(reset_for uuid default null) returns text language plpgsql security definer set search_path = '' as $$
declare c text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not private.is_member() then raise exception 'not a member' using errcode = '42501'; end if;
  if reset_for is not null and not exists (select 1 from public.members where user_id = reset_for) then raise exception 'unknown member'; end if;
  delete from public.invites where expires_at < now();
  insert into public.invites (code_hash, reset_user) values (encode(extensions.digest(c, 'sha256'), 'hex'), reset_for);
  return c;
end $$;
revoke all on function public.create_invite(uuid) from public, anon;
grant execute on function public.create_invite(uuid) to authenticated;
