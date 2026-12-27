-- Run this once in Supabase: SQL Editor > New query > paste > Run.
create sequence if not exists public.planner_rev;
create table if not exists public.planner_docs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  path text not null check (length(path) <= 200),
  data jsonb,
  t bigint not null,
  rev bigint not null default 0,
  primary key (user_id, path)
);
create index if not exists planner_docs_rev on public.planner_docs (user_id, rev);

-- An older edit never replaces a newer one, and each saved change gets the next number.
create or replace function public.planner_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.t < old.t then return null; end if;
  new.rev := nextval('public.planner_rev');
  return new;
end $$;
drop trigger if exists planner_touch on public.planner_docs;
create trigger planner_touch before insert or update on public.planner_docs
  for each row execute function public.planner_touch();

-- Each person can only reach their own rows.
alter table public.planner_docs enable row level security;
drop policy if exists "own rows" on public.planner_docs;
create policy "own rows" on public.planner_docs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.planner_docs from anon;
grant select, insert, update, delete on public.planner_docs to authenticated;

-- A private folder for vision board photos and the climber photo.
insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict (id) do nothing;
drop policy if exists "own photos" on storage.objects;
create policy "own photos" on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
