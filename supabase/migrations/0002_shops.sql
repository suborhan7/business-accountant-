-- Gives every shop its own book. Everything already saved stays with the first one.
begin;
create table public.books (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 1 and 60),
  host boolean not null default false, -- only the first shop can hand the app to other shops
  created_at timestamptz not null default now()
);
insert into public.books (name, host) values ('Bengal Diecast Club', true);

alter table public.members add column book_id uuid references public.books on delete cascade;
update public.members set book_id = (select id from public.books where host) where book_id is null;
alter table public.members alter column book_id set not null;
create index on public.members (book_id);

create function private.my_book() returns uuid language sql stable security definer set search_path = ''
as $$ select book_id from public.members where user_id = (select auth.uid()) $$;
revoke all on function private.my_book() from public, anon;
grant execute on function private.my_book() to authenticated;

alter table public.books enable row level security;
revoke all on public.books from anon, authenticated;
grant select, update (name) on public.books to authenticated;
grant select, insert, update, delete on public.books to service_role;
create policy "own shop" on public.books for select to authenticated using (id = (select private.my_book()));
create policy "rename own shop" on public.books for update to authenticated using (id = (select private.my_book())) with check (id = (select private.my_book()));
alter policy "members see members" on public.members using (book_id = (select private.my_book()));

do $$ declare t text; begin
  foreach t in array array['cars','lots','orders','items','payments','costs'] loop
    execute format('alter table public.%I add column book_id uuid references public.books on delete cascade', t);
    execute format('update public.%I set book_id = (select id from public.books where host) where book_id is null', t);
    execute format('alter table public.%I alter column book_id set not null, alter column book_id set default private.my_book()', t);
    execute format('create index on public.%I (book_id)', t);
    execute format('alter policy "members only" on public.%I using (book_id = (select private.my_book())) with check (book_id = (select private.my_book()))', t);
  end loop;
end $$;

-- A link either adds a person to book_id, sets a new password (reset_user), or opens a new shop.
alter table public.invites add column book_id uuid references public.books on delete cascade, add column new_shop boolean not null default false;
update public.invites set book_id = (select id from public.books where host) where book_id is null;
alter table public.invites add constraint invites_target check (new_shop = (book_id is null));
create index on public.invites (book_id);

create or replace function public.create_invite(reset_for uuid default null) returns text language plpgsql security definer set search_path = '' as $$
declare c text := encode(extensions.gen_random_bytes(24), 'hex'); b uuid := private.my_book();
begin
  if b is null then raise exception 'not a member' using errcode = '42501'; end if;
  if reset_for is not null and not exists (select 1 from public.members where user_id = reset_for and book_id = b) then raise exception 'unknown member'; end if;
  delete from public.invites where expires_at < now();
  insert into public.invites (code_hash, reset_user, book_id) values (encode(extensions.digest(c, 'sha256'), 'hex'), reset_for, b);
  return c;
end $$;

create function public.create_shop_invite() returns text language plpgsql security definer set search_path = '' as $$
declare c text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not exists (select 1 from public.books where id = private.my_book() and host) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.invites (code_hash, new_shop) values (encode(extensions.digest(c, 'sha256'), 'hex'), true);
  return c;
end $$;
revoke all on function public.create_shop_invite() from public, anon;
grant execute on function public.create_shop_invite() to authenticated;
commit;
