-- Colaboradores por evento e permissão de leitura de QR Code na portaria

create table public.evento_colaboradores (
  evento_id uuid not null references public.eventos (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  funcao text not null default 'Portaria',
  pode_ler_qr boolean not null default false,
  pode_receber_dinheiro boolean not null default false,
  adicionado_por uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (evento_id, user_id)
);
create index evento_colaboradores_user_idx on public.evento_colaboradores (user_id);
create index evento_colaboradores_adicionado_por_idx on public.evento_colaboradores (adicionado_por);

create function public.pode_ler_qr(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.gerencia_evento(p_evento) or exists (
    select 1 from public.evento_colaboradores
    where evento_id = p_evento and user_id = (select auth.uid()) and pode_ler_qr
  );
$$;

create function public.pode_receber(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.gerencia_evento(p_evento) or exists (
    select 1 from public.evento_colaboradores
    where evento_id = p_evento and user_id = (select auth.uid()) and pode_receber_dinheiro
  );
$$;

-- Gerente localiza um usuário já cadastrado pelo e-mail para adicioná-lo como colaborador
create function public.buscar_usuario_por_email(p_email text) returns table (id uuid, nome text, email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_gerente() then raise exception 'Sem permissão.'; end if;
  return query select p.id, p.nome, p.email from public.profiles p where lower(p.email) = lower(trim(p_email));
end $$;

create or replace function public.confirmar_pagamento(p_ingresso uuid) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos;
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if not public.pode_receber(v_ing.evento_id) then raise exception 'Sem permissão para confirmar pagamentos neste evento.'; end if;
  if v_ing.status <> 'aguardando_pagamento' then raise exception 'Este ingresso não está aguardando pagamento.'; end if;
  update public.ingressos set status = 'pago', pago_em = now(), confirmado_por = (select auth.uid())
  where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;

-- p_evento: o evento aberto na tela de leitura. Ingresso de outro evento é recusado.
drop function public.validar_ingresso(uuid);
create function public.validar_ingresso(p_evento uuid, p_codigo uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ing public.ingressos;
  v_base jsonb;
begin
  if not public.pode_ler_qr(p_evento) then raise exception 'Você não tem permissão de leitura de QR Code neste evento.'; end if;
  select * into v_ing from public.ingressos where codigo = p_codigo for update;
  if not found then return jsonb_build_object('resultado', 'invalido'); end if;
  if v_ing.evento_id <> p_evento then return jsonb_build_object('resultado', 'outro_evento'); end if;
  select jsonb_build_object('ingresso_id', v_ing.id, 'cliente', p.nome,
                            'forma_pagamento', v_ing.forma_pagamento, 'valor_centavos', v_ing.valor_centavos)
    into v_base
  from public.profiles p where p.id = v_ing.cliente_id;
  if v_ing.status = 'pago' then
    update public.ingressos set status = 'utilizado', checkin_em = now(), checkin_por = (select auth.uid()) where id = v_ing.id;
    return v_base || jsonb_build_object('resultado', 'liberado');
  elsif v_ing.status = 'utilizado' then
    return v_base || jsonb_build_object('resultado', 'ja_utilizado', 'checkin_em', v_ing.checkin_em);
  elsif v_ing.status = 'aguardando_pagamento' then
    return v_base || jsonb_build_object('resultado', 'aguardando_pagamento');
  else
    return v_base || jsonb_build_object('resultado', 'cancelado');
  end if;
end $$;

revoke all on public.evento_colaboradores from anon, authenticated;
grant select, insert, update, delete on public.evento_colaboradores to authenticated;

revoke execute on function public.pode_ler_qr(uuid), public.pode_receber(uuid),
  public.buscar_usuario_por_email(text), public.validar_ingresso(uuid, uuid) from public, anon;
grant execute on function public.pode_ler_qr(uuid), public.pode_receber(uuid),
  public.buscar_usuario_por_email(text), public.validar_ingresso(uuid, uuid) to authenticated;

alter table public.evento_colaboradores enable row level security;

create policy evento_colaboradores_select on public.evento_colaboradores for select to authenticated
  using (user_id = (select auth.uid()) or public.gerencia_evento(evento_id));
create policy evento_colaboradores_insert on public.evento_colaboradores for insert to authenticated
  with check (public.gerencia_evento(evento_id));
create policy evento_colaboradores_update on public.evento_colaboradores for update to authenticated
  using (public.gerencia_evento(evento_id)) with check (public.gerencia_evento(evento_id));
create policy evento_colaboradores_delete on public.evento_colaboradores for delete to authenticated
  using (public.gerencia_evento(evento_id));
