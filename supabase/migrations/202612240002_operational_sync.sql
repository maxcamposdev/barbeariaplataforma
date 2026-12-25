-- Barbearia: base operacional normalizada para sincronização multi-dispositivo.
-- Não apaga nem altera as tabelas antigas. Aplicar somente após backup e revisão.
begin;

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- Papéis vinculados ao Supabase Auth. O proprietário concede/revoga acesso técnico.
create table if not exists public.barbearia_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','technical','admin','barber','client')),
  display_name text not null default '',
  collaborator_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.current_barbearia_role()
returns text language sql stable security definer
set search_path = public, auth
as $$ select role from public.barbearia_members where user_id = auth.uid() and active limit 1 $$;

create or replace function public.is_barbearia_staff()
returns boolean language sql stable security definer
set search_path = public, auth
as $$ select coalesce(public.current_barbearia_role() in ('owner','technical','admin','barber'), false) $$;

create or replace function public.is_barbearia_manager()
returns boolean language sql stable security definer
set search_path = public, auth
as $$ select coalesce(public.current_barbearia_role() in ('owner','admin'), false) $$;

-- Catálogo central.
create table if not exists public.barber_services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price numeric(12,2) not null default 0 check (price >= 0),
  duration_minutes integer not null default 30 check (duration_minutes > 0),
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 100),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.barber_products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sku text unique,
  price numeric(12,2) not null default 0 check (price >= 0),
  cost numeric(12,2) not null default 0 check (cost >= 0),
  stock_qty integer not null default 0 check (stock_qty >= 0),
  min_stock integer not null default 0 check (min_stock >= 0),
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 100),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.barber_clients (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid references auth.users(id) on delete set null,
  full_name text not null,
  whatsapp text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists barber_clients_auth_user_uidx on public.barber_clients(auth_user_id) where auth_user_id is not null;
create index if not exists barber_clients_whatsapp_idx on public.barber_clients(whatsapp);

-- Escalas, almoço, folgas e bloqueios são eventos de agenda por colaborador.
create table if not exists public.barber_schedule_blocks (
  id uuid primary key default gen_random_uuid(),
  collaborator_user_id uuid not null references auth.users(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  block_type text not null check (block_type in ('lunch','day_off','personal','admin_block')),
  label text not null default 'Indisponível',
  recurrence jsonb,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table if not exists public.barber_appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.barber_clients(id) on delete set null,
  guest_name text,
  guest_whatsapp text,
  service_id uuid references public.barber_services(id) on delete set null,
  service_name text not null,
  service_price numeric(12,2) not null default 0 check (service_price >= 0),
  duration_minutes integer not null check (duration_minutes > 0),
  collaborator_user_id uuid not null references auth.users(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','confirmed','in_progress','completed','cancelled','no_show')),
  source text not null default 'online' check (source in ('online','admin','collaborator','phone','walk_in')),
  notes text,
  idempotency_key text unique,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (client_id is not null or (nullif(trim(guest_name),'') is not null and nullif(trim(guest_whatsapp),'') is not null))
);
create index if not exists barber_appointments_start_idx on public.barber_appointments(starts_at);
create index if not exists barber_appointments_collaborator_idx on public.barber_appointments(collaborator_user_id, starts_at);
-- Impede dois agendamentos ativos sobrepostos para o mesmo colaborador.
do $$ begin
  alter table public.barber_appointments add constraint barber_appointments_no_overlap
  exclude using gist (collaborator_user_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
  where (status in ('pending','confirmed','in_progress'));
exception when duplicate_object then null; end $$;

-- Caixa: sessões e movimentos independentes, com chave idempotente contra duplicidade.
create table if not exists public.barber_cash_sessions (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'open' check (status in ('open','closed')),
  opened_at timestamptz not null default now(),
  opened_by uuid not null references auth.users(id),
  opening_float numeric(12,2) not null default 0 check (opening_float >= 0),
  closed_at timestamptz,
  closed_by uuid references auth.users(id),
  expected_cash numeric(12,2),
  counted_cash numeric(12,2),
  difference numeric(12,2),
  notes text,
  created_at timestamptz not null default now()
);
create unique index if not exists barber_cash_one_open_session_uidx on public.barber_cash_sessions((status)) where status = 'open';

create table if not exists public.barber_cash_movements (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.barber_cash_sessions(id) on delete restrict,
  movement_type text not null check (movement_type in ('income','expense')),
  origin text not null check (origin in ('service','product','voucher','purchase','other_income','expense','withdrawal','sangria')),
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  payment_splits jsonb not null default '[]'::jsonb,
  appointment_id uuid references public.barber_appointments(id) on delete set null,
  idempotency_key text not null unique,
  performed_by uuid references auth.users(id),
  recorded_by uuid not null references auth.users(id),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists barber_cash_movements_session_idx on public.barber_cash_movements(session_id, created_at desc);

create table if not exists public.barber_commissions (
  id uuid primary key default gen_random_uuid(),
  collaborator_user_id uuid not null references auth.users(id),
  appointment_id uuid references public.barber_appointments(id) on delete set null,
  movement_id uuid references public.barber_cash_movements(id) on delete set null,
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'pending' check (status in ('pending','paid')),
  created_at timestamptz not null default now(),
  unique (appointment_id, collaborator_user_id)
);

create table if not exists public.barber_employee_transactions (
  id uuid primary key default gen_random_uuid(),
  collaborator_user_id uuid not null references auth.users(id),
  transaction_type text not null check (transaction_type in ('voucher','store_purchase')),
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'open' check (status in ('open','settled','cancelled')),
  cash_movement_id uuid references public.barber_cash_movements(id) on delete set null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.barber_product_sales (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.barber_products(id),
  collaborator_user_id uuid references auth.users(id),
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  cash_movement_id uuid references public.barber_cash_movements(id),
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.barber_club_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price numeric(12,2) not null check (price >= 0),
  benefits jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create table if not exists public.barber_club_subscriptions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.barber_clients(id),
  plan_id uuid not null references public.barber_club_plans(id),
  status text not null default 'pending' check (status in ('pending','active','past_due','cancelled')),
  payment_method text check (payment_method in ('card','pix','debit','other')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  external_reference text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.barber_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid references auth.users(id) on delete cascade,
  event_type text not null,
  title text not null,
  body text not null default '',
  entity_type text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.barber_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

-- RLS em todas as tabelas operacionais.
do $$ declare t text; begin
  foreach t in array array[
    'barbearia_members','barber_services','barber_products','barber_clients',
    'barber_schedule_blocks','barber_appointments','barber_cash_sessions',
    'barber_cash_movements','barber_commissions','barber_employee_transactions',
    'barber_product_sales','barber_club_plans','barber_club_subscriptions',
    'barber_notifications','barber_audit_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Membros: usuário vê o próprio vínculo; proprietário administra vínculos.
drop policy if exists members_select_self_or_owner on public.barbearia_members;
create policy members_select_self_or_owner on public.barbearia_members for select to authenticated
using (user_id = auth.uid() or public.current_barbearia_role() = 'owner');
drop policy if exists members_manage_owner on public.barbearia_members;
create policy members_manage_owner on public.barbearia_members for all to authenticated
using (public.current_barbearia_role() = 'owner') with check (public.current_barbearia_role() = 'owner');

-- Catálogo e dados de gestão: leitura para equipe autenticada, escrita gerencial para owner/admin.
do $$ declare t text; begin
  foreach t in array array['barber_services','barber_products','barber_club_plans'] loop
    execute format('drop policy if exists %I on public.%I', t||'_staff_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_barbearia_staff())', t||'_staff_read', t);
    execute format('drop policy if exists %I on public.%I', t||'_manager_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_barbearia_manager()) with check (public.is_barbearia_manager())', t||'_manager_write', t);
  end loop;
end $$;

-- Clientes: equipe pode gerir; cliente autenticado vê apenas seu cadastro.
drop policy if exists barber_clients_staff_all on public.barber_clients;
create policy barber_clients_staff_all on public.barber_clients for all to authenticated
using (public.is_barbearia_staff()) with check (public.is_barbearia_staff());
drop policy if exists barber_clients_self_read on public.barber_clients;
create policy barber_clients_self_read on public.barber_clients for select to authenticated
using (auth_user_id = auth.uid());

-- Agenda: equipe lê; owner/admin gerem tudo; barbeiro só altera os próprios registros.
drop policy if exists barber_appointments_staff_read on public.barber_appointments;
create policy barber_appointments_staff_read on public.barber_appointments for select to authenticated using (public.is_barbearia_staff());
drop policy if exists barber_appointments_manager_all on public.barber_appointments;
create policy barber_appointments_manager_all on public.barber_appointments for all to authenticated
using (public.is_barbearia_manager()) with check (public.is_barbearia_manager());
drop policy if exists barber_appointments_barber_update_own on public.barber_appointments;
create policy barber_appointments_barber_update_own on public.barber_appointments for update to authenticated
using (public.current_barbearia_role() = 'barber' and collaborator_user_id = auth.uid())
with check (public.current_barbearia_role() = 'barber' and collaborator_user_id = auth.uid());

-- Bloqueios: barbeiro vê os próprios; apenas gestão cria/edita bloqueios de escala.
drop policy if exists schedule_blocks_staff_read on public.barber_schedule_blocks;
create policy schedule_blocks_staff_read on public.barber_schedule_blocks for select to authenticated using (public.is_barbearia_staff());
drop policy if exists schedule_blocks_manager_write on public.barber_schedule_blocks;
create policy schedule_blocks_manager_write on public.barber_schedule_blocks for all to authenticated
using (public.is_barbearia_manager()) with check (public.is_barbearia_manager());

-- Caixa/financeiro: apenas owner/admin; acesso técnico é leitura operacional limitada por policy separada.
-- Não se concede escrita financeira ao perfil technical.
do $$ declare t text; begin
  foreach t in array array['barber_cash_sessions','barber_cash_movements','barber_commissions','barber_employee_transactions','barber_product_sales'] loop
    execute format('drop policy if exists %I on public.%I', t||'_manager_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_barbearia_manager()) with check (public.is_barbearia_manager())', t||'_manager_all', t);
    execute format('drop policy if exists %I on public.%I', t||'_technical_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.current_barbearia_role() = ''technical'')', t||'_technical_read', t);
  end loop;
end $$;

-- Clube: planos visíveis publicamente só via endpoint controlado futuramente; dados pessoais restritos.
drop policy if exists club_subscriptions_staff_read on public.barber_club_subscriptions;
create policy club_subscriptions_staff_read on public.barber_club_subscriptions for select to authenticated using (public.is_barbearia_staff());
drop policy if exists club_subscriptions_manager_write on public.barber_club_subscriptions;
create policy club_subscriptions_manager_write on public.barber_club_subscriptions for all to authenticated using (public.is_barbearia_manager()) with check (public.is_barbearia_manager());

-- Notificações: destinatário vê/atualiza as próprias; gestão pode criar notificações.
drop policy if exists notifications_recipient_read on public.barber_notifications;
create policy notifications_recipient_read on public.barber_notifications for select to authenticated
using (recipient_user_id = auth.uid() or public.is_barbearia_manager());
drop policy if exists notifications_recipient_update on public.barber_notifications;
create policy notifications_recipient_update on public.barber_notifications for update to authenticated
using (recipient_user_id = auth.uid()) with check (recipient_user_id = auth.uid());
drop policy if exists notifications_manager_insert on public.barber_notifications;
create policy notifications_manager_insert on public.barber_notifications for insert to authenticated
with check (public.is_barbearia_manager());

-- Auditoria: leitura owner/technical; inserção pelo usuário autenticado.
drop policy if exists audit_read_owner_technical on public.barber_audit_log;
create policy audit_read_owner_technical on public.barber_audit_log for select to authenticated
using (public.current_barbearia_role() in ('owner','technical'));
drop policy if exists audit_insert_authenticated on public.barber_audit_log;
create policy audit_insert_authenticated on public.barber_audit_log for insert to authenticated
with check (actor_user_id = auth.uid());

-- Realtime para entidades que precisam refletir alterações nos dispositivos conectados.
do $$ declare t text; begin
  foreach t in array array[
    'barber_appointments','barber_schedule_blocks','barber_cash_sessions','barber_cash_movements',
    'barber_commissions','barber_employee_transactions','barber_product_sales','barber_products',
    'barber_clients','barber_club_subscriptions','barber_notifications'
  ] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; when undefined_object then null; end;
  end loop;
end $$;

commit;
