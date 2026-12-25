-- Acesso de administrador técnico total às operações da barbearia.
-- O papel technical pode administrar dados operacionais e financeiros,
-- mas NÃO pode conceder/revogar membros, alterar papéis ou assumir a propriedade.
-- Pré-requisitos: migrações 001 a 005 aplicadas com sucesso.

begin;

-- A função central é usada pelas policies operacionais da migração 002.
-- A inclusão de technical concede escrita operacional/financeira sem mexer
-- na policy members_manage_owner, que permanece exclusiva do owner.
create or replace function public.is_barbearia_manager()
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select coalesce(
    public.current_barbearia_role() in ('owner', 'admin', 'technical'),
    false
  );
$$;

-- Corrige também o snapshot e a agenda legados criados na migração 003.
-- Mantém gestão de membros exclusivamente para owner.
drop policy if exists "owner admin write app state" on public.barbearia_app_state;
create policy "owner admin technical write app state"
on public.barbearia_app_state
for all to authenticated
using (public.current_barbearia_role() in ('owner','admin','technical'))
with check (public.current_barbearia_role() in ('owner','admin','technical'));

drop policy if exists "manager write schedule" on public.barbearia_schedule_items;
create policy "manager technical write schedule"
on public.barbearia_schedule_items
for all to authenticated
using (public.current_barbearia_role() in ('owner','admin','technical'))
with check (public.current_barbearia_role() in ('owner','admin','technical'));

-- Reforça explicitamente a fronteira de administração de membros.
drop policy if exists members_manage_owner on public.barbearia_members;
create policy members_manage_owner
on public.barbearia_members
for all to authenticated
using (public.current_barbearia_role() = 'owner')
with check (public.current_barbearia_role() = 'owner');

-- O técnico pode consultar auditoria e inserir eventos próprios,
-- mas não alterar nem apagar registros de auditoria.
drop policy if exists audit_read_owner_technical on public.barber_audit_log;
create policy audit_read_owner_technical
on public.barber_audit_log
for select to authenticated
using (public.current_barbearia_role() in ('owner','technical'));

drop policy if exists audit_insert_authenticated on public.barber_audit_log;
create policy audit_insert_authenticated
on public.barber_audit_log
for insert to authenticated
with check (actor_user_id = auth.uid());

commit;
