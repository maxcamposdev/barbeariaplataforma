-- RPC segura para agendamento público.
-- Requer migrações 001, 002 e 003 aplicadas.
begin;

create or replace function public.create_public_barber_appointment(
  p_client_name text,
  p_whatsapp text,
  p_service_id uuid,
  p_collaborator_user_id uuid,
  p_starts_at timestamptz,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_service public.barber_services%rowtype;
  v_client_id uuid;
  v_appointment_id uuid;
  v_end timestamptz;
  v_name text;
  v_phone text;
begin
  v_name := nullif(trim(p_client_name), '');
  v_phone := regexp_replace(coalesce(p_whatsapp,''), '\D', '', 'g');

  if v_name is null or length(v_name) < 2 then
    raise exception 'Informe o nome do cliente.';
  end if;
  if length(v_phone) < 10 or length(v_phone) > 13 then
    raise exception 'WhatsApp inválido.';
  end if;
  if p_starts_at is null or p_starts_at <= now() then
    raise exception 'Escolha um horário futuro.';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 16 then
    raise exception 'Chave de idempotência inválida.';
  end if;

  select * into v_service
  from public.barber_services
  where id = p_service_id and active = true;

  if not found then raise exception 'Serviço indisponível.'; end if;

  if not exists (
    select 1 from public.barbearia_members m
    where m.user_id = p_collaborator_user_id
      and m.active = true and m.role = 'barber'
  ) then
    raise exception 'Profissional indisponível.';
  end if;

  v_end := p_starts_at + make_interval(mins => v_service.duration_minutes);

  -- Reutiliza cliente pelo telefone, evitando duplicidade de cadastro.
  select id into v_client_id
  from public.barber_clients
  where regexp_replace(coalesce(whatsapp,''), '\D', '', 'g') = v_phone
  order by created_at
  limit 1;

  if v_client_id is null then
    insert into public.barber_clients(full_name, whatsapp)
    values (v_name, v_phone)
    returning id into v_client_id;
  else
    update public.barber_clients
    set full_name = v_name, whatsapp = v_phone, updated_at = now()
    where id = v_client_id;
  end if;

  -- Bloqueios de almoço, folga e indisponibilidade são validados no servidor.
  if exists (
    select 1 from public.barber_schedule_blocks b
    where b.collaborator_user_id = p_collaborator_user_id
      and tstzrange(b.starts_at, b.ends_at, '[)')
          && tstzrange(p_starts_at, v_end, '[)')
  ) then
    raise exception 'Horário indisponível.';
  end if;

  insert into public.barber_appointments(
    client_id, service_id, service_name, service_price, duration_minutes,
    collaborator_user_id, starts_at, ends_at, status, source, idempotency_key
  )
  values (
    v_client_id, v_service.id, v_service.name, v_service.price,
    v_service.duration_minutes, p_collaborator_user_id, p_starts_at, v_end,
    'pending', 'online', p_idempotency_key
  )
  on conflict (idempotency_key) do nothing
  returning id into v_appointment_id;

  if v_appointment_id is null then
    select id into v_appointment_id
    from public.barber_appointments
    where idempotency_key = p_idempotency_key;
  end if;

  return v_appointment_id;
exception
  when exclusion_violation then
    raise exception 'Este horário acabou de ser reservado. Escolha outro.';
end;
$$;

revoke all on function public.create_public_barber_appointment(text,text,uuid,uuid,timestamptz,text) from public;
grant execute on function public.create_public_barber_appointment(text,text,uuid,uuid,timestamptz,text) to anon, authenticated;

commit;
