-- Ajuste de permissões de clientes: suporte técnico e equipe podem consultar,
-- mas somente owner/admin podem criar, editar ou excluir cadastros.
-- Requer migrações 001-004 aplicadas.
begin;

drop policy if exists barber_clients_staff_all on public.barber_clients;
drop policy if exists barber_clients_staff_read on public.barber_clients;
drop policy if exists barber_clients_manager_write on public.barber_clients;
drop policy if exists barber_clients_self_read on public.barber_clients;

create policy barber_clients_staff_read
on public.barber_clients
for select to authenticated
using (public.is_barbearia_staff());

create policy barber_clients_manager_write
on public.barber_clients
for all to authenticated
using (public.is_barbearia_manager())
with check (public.is_barbearia_manager());

create policy barber_clients_self_read
on public.barber_clients
for select to authenticated
using (auth_user_id = auth.uid());

commit;
