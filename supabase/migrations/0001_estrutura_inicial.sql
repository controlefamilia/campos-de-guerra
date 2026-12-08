-- Campos de Guerra: estrutura inicial
-- Papéis: cliente (compra ingressos), gerente (administra os campos liberados para ele), admin (Admin Master, acesso total)

create type public.papel as enum ('cliente', 'gerente', 'admin');
create type public.evento_status as enum ('rascunho', 'publicado', 'encerrado', 'cancelado');
create type public.ingresso_status as enum ('aguardando_pagamento', 'pago', 'utilizado', 'cancelado');
create type public.forma_pagamento as enum ('pix', 'dinheiro');

-- ---------- Tabelas ----------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  telefone text,
  email text,
  papel public.papel not null default 'cliente',
  created_at timestamptz not null default now()
);

create table public.campos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descricao text,
  endereco text,
  cidade text default 'Uberlândia - MG',
  pix_chave text,
  pix_favorecido text,
  ativo boolean not null default true,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.campo_gerentes (
  campo_id uuid not null references public.campos (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (campo_id, user_id)
);
create index campo_gerentes_user_idx on public.campo_gerentes (user_id);

create table public.eventos (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos (id) on delete cascade,
  titulo text not null,
  modalidade text not null,
  descricao text,
  regras text,
  data_inicio timestamptz not null,
  preco_centavos integer not null check (preco_centavos >= 0),
  vagas integer not null check (vagas > 0),
  status public.evento_status not null default 'rascunho',
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index eventos_campo_idx on public.eventos (campo_id);
create index eventos_created_by_idx on public.eventos (created_by);
create index campos_created_by_idx on public.campos (created_by);

create table public.ingressos (
  id uuid primary key default gen_random_uuid(),
  codigo uuid not null unique default gen_random_uuid(), -- conteúdo do QR Code
  evento_id uuid not null references public.eventos (id) on delete restrict,
  cliente_id uuid not null references public.profiles (id) on delete restrict,
  forma_pagamento public.forma_pagamento not null,
  valor_centavos integer not null,
  status public.ingresso_status not null default 'aguardando_pagamento',
  pago_em timestamptz,
  confirmado_por uuid references public.profiles (id) on delete set null,
  checkin_em timestamptz,
  checkin_por uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index ingressos_evento_idx on public.ingressos (evento_id);
create index ingressos_cliente_idx on public.ingressos (cliente_id);
create index ingressos_confirmado_por_idx on public.ingressos (confirmado_por);
create index ingressos_checkin_por_idx on public.ingressos (checkin_por);

-- ---------- Funções de permissão ----------

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and papel = 'admin');
$$;

create function public.is_gerente() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and papel in ('gerente', 'admin'));
$$;

create function public.gerencia_campo(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.campo_gerentes g
    join public.profiles p on p.id = g.user_id and p.papel = 'gerente'
    where g.campo_id = p_campo and g.user_id = (select auth.uid())
  );
$$;

create function public.gerencia_evento(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select public.gerencia_campo(e.campo_id) from public.eventos e where e.id = p_evento), false);
$$;

create function public.pode_ver_cliente(p_cliente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ingressos i
    join public.eventos e on e.id = i.evento_id
    where i.cliente_id = p_cliente and public.gerencia_campo(e.campo_id)
  );
$$;

create function public.vagas_ocupadas(p_evento uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.ingressos where evento_id = p_evento and status <> 'cancelado';
$$;

-- ---------- Gatilhos ----------

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nome, telefone, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), new.raw_user_meta_data ->> 'telefone', new.email);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create function public.handle_novo_campo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null then
    insert into public.campo_gerentes (campo_id, user_id) values (new.id, new.created_by) on conflict do nothing;
  end if;
  return new;
end $$;

create trigger on_campo_created after insert on public.campos
for each row execute function public.handle_novo_campo();

-- ---------- Visão pública com vagas restantes ----------

create view public.eventos_publicos with (security_invoker = true) as
select e.*, c.nome as campo_nome, c.endereco as campo_endereco,
       greatest(e.vagas - public.vagas_ocupadas(e.id), 0) as vagas_restantes
from public.eventos e join public.campos c on c.id = e.campo_id;

-- ---------- Operações (RPC) ----------

create function public.comprar_ingresso(p_evento uuid, p_forma public.forma_pagamento) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare
  v_evento public.eventos;
  v_ing public.ingressos;
begin
  if (select auth.uid()) is null then raise exception 'Faça login para comprar.'; end if;
  select * into v_evento from public.eventos where id = p_evento for update;
  if not found or v_evento.status <> 'publicado' then raise exception 'Evento indisponível.'; end if;
  if v_evento.data_inicio <= now() then raise exception 'Este evento já começou.'; end if;
  if public.vagas_ocupadas(p_evento) >= v_evento.vagas then raise exception 'Vagas esgotadas.'; end if;
  insert into public.ingressos (evento_id, cliente_id, forma_pagamento, valor_centavos)
  values (p_evento, (select auth.uid()), p_forma, v_evento.preco_centavos)
  returning * into v_ing;
  return v_ing;
end $$;

create function public.confirmar_pagamento(p_ingresso uuid) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos;
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if not public.gerencia_evento(v_ing.evento_id) then raise exception 'Sem permissão para este campo.'; end if;
  if v_ing.status <> 'aguardando_pagamento' then raise exception 'Este ingresso não está aguardando pagamento.'; end if;
  update public.ingressos set status = 'pago', pago_em = now(), confirmado_por = (select auth.uid())
  where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;

create function public.cancelar_ingresso(p_ingresso uuid) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos;
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if public.gerencia_evento(v_ing.evento_id) then
    if v_ing.status = 'utilizado' then raise exception 'Ingresso já utilizado.'; end if;
  elsif v_ing.cliente_id = (select auth.uid()) then
    if v_ing.status <> 'aguardando_pagamento' then raise exception 'Só é possível cancelar antes do pagamento.'; end if;
  else
    raise exception 'Sem permissão.';
  end if;
  update public.ingressos set status = 'cancelado' where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;

-- Portaria: lê o QR Code e dá baixa. Um ingresso só libera a entrada uma vez.
create function public.validar_ingresso(p_codigo uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ing public.ingressos;
  v_base jsonb;
begin
  select * into v_ing from public.ingressos where codigo = p_codigo for update;
  if not found then return jsonb_build_object('resultado', 'invalido'); end if;
  if not public.gerencia_evento(v_ing.evento_id) then raise exception 'Sem permissão para este campo.'; end if;
  select jsonb_build_object('ingresso_id', v_ing.id, 'cliente', p.nome, 'evento', e.titulo,
                            'forma_pagamento', v_ing.forma_pagamento, 'valor_centavos', v_ing.valor_centavos)
    into v_base
  from public.profiles p, public.eventos e where p.id = v_ing.cliente_id and e.id = v_ing.evento_id;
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

create function public.definir_papel(p_user uuid, p_papel public.papel) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master pode alterar papéis.'; end if;
  update public.profiles set papel = p_papel where id = p_user;
end $$;

-- ---------- Permissões de tabela ----------

revoke all on public.profiles, public.campos, public.campo_gerentes, public.eventos, public.ingressos, public.eventos_publicos from anon, authenticated;
grant select on public.campos, public.eventos, public.eventos_publicos to anon, authenticated;
grant select on public.profiles, public.campo_gerentes, public.ingressos to authenticated;
grant update (nome, telefone) on public.profiles to authenticated;
grant insert, update, delete on public.campos, public.eventos, public.campo_gerentes to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin(), public.is_gerente(), public.gerencia_campo(uuid), public.vagas_ocupadas(uuid) to anon, authenticated;
grant execute on function public.gerencia_evento(uuid), public.pode_ver_cliente(uuid),
  public.comprar_ingresso(uuid, public.forma_pagamento), public.confirmar_pagamento(uuid),
  public.cancelar_ingresso(uuid), public.validar_ingresso(uuid), public.definir_papel(uuid, public.papel) to authenticated;

-- ---------- RLS ----------

alter table public.profiles enable row level security;
alter table public.campos enable row level security;
alter table public.campo_gerentes enable row level security;
alter table public.eventos enable row level security;
alter table public.ingressos enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin() or public.pode_ver_cliente(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy campos_select on public.campos for select to anon, authenticated
  using (ativo or public.gerencia_campo(id));
create policy campos_insert on public.campos for insert to authenticated
  with check (public.is_gerente() and created_by = (select auth.uid()));
create policy campos_update on public.campos for update to authenticated
  using (public.gerencia_campo(id)) with check (public.gerencia_campo(id));
create policy campos_delete on public.campos for delete to authenticated
  using (public.is_admin());

create policy campo_gerentes_select on public.campo_gerentes for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());
create policy campo_gerentes_insert on public.campo_gerentes for insert to authenticated
  with check (public.is_admin());
create policy campo_gerentes_update on public.campo_gerentes for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy campo_gerentes_delete on public.campo_gerentes for delete to authenticated
  using (public.is_admin());

create policy eventos_select on public.eventos for select to anon, authenticated
  using (status in ('publicado', 'encerrado') or public.gerencia_campo(campo_id));
create policy eventos_insert on public.eventos for insert to authenticated
  with check (public.gerencia_campo(campo_id));
create policy eventos_update on public.eventos for update to authenticated
  using (public.gerencia_campo(campo_id)) with check (public.gerencia_campo(campo_id));
create policy eventos_delete on public.eventos for delete to authenticated
  using (public.gerencia_campo(campo_id));

create policy ingressos_select on public.ingressos for select to authenticated
  using (cliente_id = (select auth.uid()) or public.gerencia_evento(evento_id));
