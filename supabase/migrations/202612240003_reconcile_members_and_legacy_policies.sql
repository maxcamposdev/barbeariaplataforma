-- Reconciliação das migrações 001 e 002.
-- Execute DEPOIS de 001 e 002. Não apaga dados.
begin;

-- A migração 001 criou barbearia_members com um CHECK incompatível com os papéis
-- usados pela migração 002. Removemos somente CHECKs da coluna role e recriamos
-- uma única regra compatível com os dois modelos.
do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace n on n.oid = rel.relnamespace
    where n.nspname = 'public'
      and rel.relname = 'barbearia_members'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%role%'
  loop
    execute format('alter table public.barbearia_members drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.barbearia_members
  add column if not exists display_name text not null default '',
  add column if not exists collaborator_id uuid,
  add column if not exists updated_at timestamptz not null default now();

alter table public.barbearia_members
  add constraint barbearia_members_role_check
  check (role in ('owner','technical','admin','barber','collaborator','client'));

-- Sincroniza barber_name/display_name sem descartar registros existentes.
update public.barbearia_members
set display_name = coalesce(nullif(display_name, ''), barber_name, '')
where display_name = '';

-- A política antiga da migração 001 permitia a qualquer membro escrever
-- no snapshot/agenda. Removemos políticas antigas permissivas que se somariam
-- por OR às políticas novas da migração 002.
drop policy if exists "authorized roles update app state" on public.barbearia_app_state;
drop policy if exists "authorized roles manage schedule" on public.barbearia_schedule_items;
drop policy if exists "authorized roles manage notifications" on public.barbearia_notifications;

-- Snapshot legado: leitura para membros ativos; escrita somente owner/admin.
drop policy if exists "members read app state" on public.barbearia_app_state;
create policy "members read app state" on public.barbearia_app_state
for select to authenticated using (public.barbearia_is_member());

create policy "owner admin write app state" on public.barbearia_app_state
for all to authenticated
using (public.barbearia_has_role(array['owner','admin']))
with check (public.barbearia_has_role(array['owner','admin']));

-- Agenda legada: leitura para equipe; escrita gerencial apenas owner/admin.
drop policy if exists "members read schedule" on public.barbearia_schedule_items;
create policy "members read schedule" on public.barbearia_schedule_items
for select to authenticated using (public.barbearia_has_role(array['owner','technical','admin','barber','collaborator']));

create policy "manager write schedule" on public.barbearia_schedule_items
for all to authenticated
using (public.barbearia_has_role(array['owner','admin']))
with check (public.barbearia_has_role(array['owner','admin']));

-- Notificações legadas: leitura para membros; escrita gerencial.
drop policy if exists "members read notifications" on public.barbearia_notifications;
create policy "members read notifications" on public.barbearia_notifications
for select to authenticated using (public.barbearia_is_member());

create policy "manager write notifications" on public.barbearia_notifications
for all to authenticated
using (public.barbearia_has_role(array['owner','admin']))
with check (public.barbearia_has_role(array['owner','admin']));

commit;
