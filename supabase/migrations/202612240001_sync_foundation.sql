-- Fundação de sincronização multi-dispositivo da Barbearia.
-- Execute no SQL Editor do projeto Supabase antes de habilitar a aplicação.
create table if not exists public.barbearia_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','technical','admin','collaborator')),
  barber_name text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.barbearia_app_state (
  id integer primary key check (id = 1),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.barbearia_app_state (id, payload) values (1, '{}'::jsonb)
on conflict (id) do nothing;

create table if not exists public.barbearia_schedule_items (
  id text primary key,
  barber_name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  constraint schedule_valid_interval check (ends_at > starts_at)
);
create index if not exists barbearia_schedule_range_idx
  on public.barbearia_schedule_items (barber_name, starts_at, ends_at);

create table if not exists public.barbearia_notifications (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  title text not null,
  body text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.barbearia_is_member()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (
  select 1 from public.barbearia_members m
  where m.user_id = auth.uid() and m.active = true
); $$;
create or replace function public.barbearia_has_role(allowed text[])
returns boolean language sql stable security definer set search_path = public
as $$ select exists (
  select 1 from public.barbearia_members m
  where m.user_id = auth.uid() and m.active = true and m.role = any(allowed)
); $$;

alter table public.barbearia_members enable row level security;
alter table public.barbearia_app_state enable row level security;
alter table public.barbearia_schedule_items enable row level security;
alter table public.barbearia_notifications enable row level security;

drop policy if exists "members read own membership" on public.barbearia_members;
create policy "members read own membership" on public.barbearia_members
for select to authenticated using (user_id = auth.uid() or public.barbearia_has_role(array['owner','technical']));
drop policy if exists "owner manages memberships" on public.barbearia_members;
create policy "owner manages memberships" on public.barbearia_members
for all to authenticated using (public.barbearia_has_role(array['owner']))
with check (public.barbearia_has_role(array['owner']));

drop policy if exists "members read app state" on public.barbearia_app_state;
create policy "members read app state" on public.barbearia_app_state
for select to authenticated using (public.barbearia_is_member());
drop policy if exists "authorized roles update app state" on public.barbearia_app_state;
create policy "authorized roles update app state" on public.barbearia_app_state
for all to authenticated using (public.barbearia_has_role(array['owner','technical','admin']))
with check (public.barbearia_has_role(array['owner','technical','admin']));

drop policy if exists "members read schedule" on public.barbearia_schedule_items;
create policy "members read schedule" on public.barbearia_schedule_items
for select to authenticated using (public.barbearia_is_member());
drop policy if exists "authorized roles manage schedule" on public.barbearia_schedule_items;
create policy "authorized roles manage schedule" on public.barbearia_schedule_items
for all to authenticated using (public.barbearia_has_role(array['owner','technical','admin','collaborator']))
with check (public.barbearia_has_role(array['owner','technical','admin','collaborator']));

drop policy if exists "members read notifications" on public.barbearia_notifications;
create policy "members read notifications" on public.barbearia_notifications
for select to authenticated using (public.barbearia_is_member());
drop policy if exists "authorized roles manage notifications" on public.barbearia_notifications;
create policy "authorized roles manage notifications" on public.barbearia_notifications
for all to authenticated using (public.barbearia_has_role(array['owner','technical','admin']))
with check (public.barbearia_has_role(array['owner','technical','admin']));

-- Realtime para atualização entre navegador, celular e PWA.
do $$ begin
  alter publication supabase_realtime add table public.barbearia_app_state;
exception when duplicate_object then null; when undefined_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.barbearia_schedule_items;
exception when duplicate_object then null; when undefined_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.barbearia_notifications;
exception when duplicate_object then null; when undefined_object then null;
end $$;

-- Bootstrap: depois de criar o usuário do proprietário em Authentication > Users,
-- substitua o UUID abaixo pelo ID dele e execute separadamente:
-- insert into public.barbearia_members (user_id, role) values ('UUID_DO_PROPRIETARIO', 'owner');
-- Seu acesso técnico deve ser criado pelo proprietário, com consentimento, como role='technical'.
