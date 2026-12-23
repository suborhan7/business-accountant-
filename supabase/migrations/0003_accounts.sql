-- Partners, investors, loans, suppliers, courier money, returns, losses and clothing.
-- Only adds things. Nothing already saved is changed or removed.
begin;
create table public.people (
  id uuid primary key, name text not null check (length(name) between 1 and 60),
  role text not null default 'partner' check (role in ('partner','investor')),
  share numeric(5,2) not null default 0 check (share between 0 and 100), -- % of the profit
  book_id uuid not null default private.my_book() references public.books on delete cascade
);
alter table public.cars add column line text not null default 'diecast' check (line in ('diecast','clothing')), add column grp text not null default '';
alter table public.lots add column supplier text not null default '', add column due numeric(12,2) not null default 0 check (due >= 0), -- not paid when bought
  add column person_id uuid references public.people; -- goods a partner put in
alter table public.orders add column ship_charge numeric(12,2) not null default 0 check (ship_charge >= 0), add column ship_fee numeric(12,2) not null default 0 check (ship_fee >= 0), add column cod boolean not null default false;
alter table public.items drop constraint items_status_check, add constraint items_status_check check (status in ('prebooked','sold','delivered','cancelled','returned'));
alter table public.payments add column via text not null default 'cash' check (via in ('cash','courier'));
alter table public.costs add column line text not null default '' check (line in ('','diecast','clothing')), add column months integer not null default 1 check (months between 1 and 120), add column person_id uuid references public.people; -- paid from a partner's pocket

-- Everything that happens besides buying, selling and ordinary costs. src/lib/logic.ts says what each kind does.
create table public.moves (
  id uuid primary key,
  kind text not null check (kind in ('put_in','take','take_goods','repay','loan_in','loan_out','sup_pay','sup_back','sup_lost','lose','down','fee','refund','allow','bad','kept','courier_in')),
  on_date date not null default current_date, amount numeric(12,2) not null default 0 check (amount >= 0), extra numeric(12,2) not null default 0 check (extra >= 0),
  qty integer not null default 0, person_id uuid references public.people, car_id uuid references public.cars on delete cascade, order_id uuid references public.orders on delete cascade,
  party text not null default '', reason text not null default '', note text not null default '',
  book_id uuid not null default private.my_book() references public.books on delete cascade
);
create index on public.lots (person_id);
create index on public.costs (person_id);
create index on public.moves (person_id);
create index on public.moves (car_id);
create index on public.moves (order_id);
do $$ declare t text; begin
  foreach t in array array['people','moves'] loop
    execute format('create index on public.%I (book_id)', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
    execute format('create policy "members only" on public.%I for all to authenticated using (book_id = (select private.my_book())) with check (book_id = (select private.my_book()))', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;

create or replace function public.save(p jsonb) returns void language plpgsql security invoker set search_path = '' as $$
declare t text;
begin
  if not private.is_member() then raise exception 'not a member' using errcode = '42501'; end if;
  foreach t in array array['moves','payments','items','lots','orders','cars','costs','people'] loop
    if p->'del' ? t then
      execute format('delete from public.%I where id in (select v::uuid from jsonb_array_elements_text($1) v)', t) using p->'del'->t;
    end if;
  end loop;
  insert into public.people (id,name,role,share)
    select id,name,coalesce(role,'partner'),coalesce(share,0) from jsonb_populate_recordset(null::public.people, coalesce(p->'people','[]'))
    on conflict (id) do update set name=excluded.name, role=excluded.role, share=excluded.share;
  insert into public.cars (id,name,brand,price,line,grp)
    select id,name,coalesce(brand,''),coalesce(price,0),coalesce(line,'diecast'),coalesce(grp,'') from jsonb_populate_recordset(null::public.cars, coalesce(p->'cars','[]'))
    on conflict (id) do update set name=excluded.name, brand=excluded.brand, price=excluded.price, line=excluded.line, grp=excluded.grp;
  insert into public.lots (id,car_id,qty,cost,stage,bought_on,supplier,due,person_id)
    select id,car_id,qty,coalesce(cost,0),stage,coalesce(bought_on,current_date),coalesce(supplier,''),coalesce(due,0),person_id from jsonb_populate_recordset(null::public.lots, coalesce(p->'lots','[]'))
    on conflict (id) do update set qty=excluded.qty, cost=excluded.cost, stage=excluded.stage, bought_on=excluded.bought_on, supplier=excluded.supplier, due=excluded.due, person_id=excluded.person_id;
  insert into public.orders (id,customer,note,ordered_on,ship_charge,ship_fee,cod)
    select id,customer,coalesce(note,''),coalesce(ordered_on,current_date),coalesce(ship_charge,0),coalesce(ship_fee,0),coalesce(cod,false) from jsonb_populate_recordset(null::public.orders, coalesce(p->'orders','[]'))
    on conflict (id) do update set customer=excluded.customer, note=excluded.note, ordered_on=excluded.ordered_on, ship_charge=excluded.ship_charge, ship_fee=excluded.ship_fee, cod=excluded.cod;
  insert into public.items (id,order_id,car_id,name,qty,price,status)
    select id,order_id,car_id,name,qty,coalesce(price,0),status from jsonb_populate_recordset(null::public.items, coalesce(p->'items','[]'))
    on conflict (id) do update set car_id=excluded.car_id, name=excluded.name, qty=excluded.qty, price=excluded.price, status=excluded.status;
  insert into public.payments (id,order_id,amount,paid_on,via)
    select id,order_id,amount,coalesce(paid_on,current_date),coalesce(via,'cash') from jsonb_populate_recordset(null::public.payments, coalesce(p->'payments','[]'))
    on conflict (id) do update set amount=excluded.amount, paid_on=excluded.paid_on, via=excluded.via;
  insert into public.costs (id,what,type,amount,spent_on,line,months,person_id)
    select id,coalesce(what,''),coalesce(type,'other'),amount,coalesce(spent_on,current_date),coalesce(line,''),coalesce(months,1),person_id from jsonb_populate_recordset(null::public.costs, coalesce(p->'costs','[]'))
    on conflict (id) do update set what=excluded.what, type=excluded.type, amount=excluded.amount, spent_on=excluded.spent_on, line=excluded.line, months=excluded.months, person_id=excluded.person_id;
  insert into public.moves (id,kind,on_date,amount,extra,qty,person_id,car_id,order_id,party,reason,note)
    select id,kind,coalesce(on_date,current_date),coalesce(amount,0),coalesce(extra,0),coalesce(qty,0),person_id,car_id,order_id,coalesce(party,''),coalesce(reason,''),coalesce(note,'') from jsonb_populate_recordset(null::public.moves, coalesce(p->'moves','[]'))
    on conflict (id) do update set on_date=excluded.on_date, amount=excluded.amount, extra=excluded.extra, qty=excluded.qty, person_id=excluded.person_id, party=excluded.party, reason=excluded.reason, note=excluded.note;
end $$;
commit;
