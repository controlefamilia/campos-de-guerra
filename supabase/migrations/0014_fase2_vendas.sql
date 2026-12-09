-- Fase 2, vendas: lotes, compra em grupo com ingressos nominativos, lista de espera e estorno.

-- ---------- Lotes (também servem como tipos de ingresso) ----------
create table public.lotes (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 60),
  preco_centavos integer not null check (preco_centavos >= 0),
  quantidade integer check (quantidade is null or quantidade > 0),
  inicio_venda timestamptz,
  fim_venda timestamptz,
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  check (inicio_venda is null or fim_venda is null or fim_venda > inicio_venda)
);
create index lotes_evento_idx on public.lotes (evento_id);
alter table public.lotes enable row level security;
create policy lotes_select on public.lotes for select using (exists (select 1 from public.eventos e where e.id = evento_id));
create policy lotes_insert on public.lotes for insert with check (public.tem_permissao('eventos.gerenciar', public.campo_do_evento(evento_id)));
create policy lotes_update on public.lotes for update using (public.tem_permissao('eventos.gerenciar', public.campo_do_evento(evento_id)))
  with check (public.tem_permissao('eventos.gerenciar', public.campo_do_evento(evento_id)));
create policy lotes_delete on public.lotes for delete using (public.tem_permissao('eventos.gerenciar', public.campo_do_evento(evento_id)));
grant select on public.lotes to anon, authenticated;
grant insert, update, delete on public.lotes to authenticated;
create trigger auditar_lotes after insert or update or delete on public.lotes for each row execute function public.auditar();

alter table public.eventos add column limite_por_pessoa integer not null default 4 check (limite_por_pessoa between 1 and 20);

alter table public.ingressos
  add column lote_id uuid references public.lotes(id) on delete set null,
  add column compra_id uuid,
  add column participante_nome text,
  add column participante_telefone text,
  add column estorno_centavos integer check (estorno_centavos is null or estorno_centavos >= 0),
  add column estornado_em timestamptz,
  add column estornado_por uuid references public.profiles(id) on delete set null,
  add column estorno_forma text check (estorno_forma is null or estorno_forma in ('pix', 'dinheiro'));
create index ingressos_lote_idx on public.ingressos (lote_id);
create index ingressos_compra_idx on public.ingressos (compra_id);
create index ingressos_estornado_por_idx on public.ingressos (estornado_por);

insert into public.permissoes_catalogo (chave, modulo, rotulo, ordem)
values ('ingressos.estornar', 'Inscrições', 'Estornar ingressos pagos (devolução de valores)', 33);

-- ---------- Lista de espera ----------
create table public.lista_espera (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  cliente_id uuid not null references public.profiles(id) on delete cascade,
  quantidade integer not null default 1 check (quantidade between 1 and 20),
  status text not null default 'aguardando' check (status in ('aguardando', 'convocado', 'atendido', 'saiu', 'expirado')),
  created_at timestamptz not null default now(),
  convocado_em timestamptz,
  expira_em timestamptz
);
create unique index lista_espera_ativa_idx on public.lista_espera (evento_id, cliente_id) where status in ('aguardando', 'convocado');
create index lista_espera_cliente_idx on public.lista_espera (cliente_id);
alter table public.lista_espera enable row level security;
create policy lista_espera_select on public.lista_espera for select to authenticated
  using (cliente_id = (select auth.uid()) or public.tem_permissao('ingressos.ver', public.campo_do_evento(evento_id)));
revoke all on public.lista_espera from anon, authenticated;
grant select on public.lista_espera to authenticated;

-- Vagas seguradas para quem foi chamado da lista de espera contam como ocupadas.
create or replace function public.vagas_ocupadas(p_evento uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.ingressos
          where evento_id = p_evento and status <> 'cancelado'
            and not (status = 'aguardando_pagamento' and expira_em is not null and expira_em < now()))::integer
       + (select coalesce(sum(quantidade), 0) from public.lista_espera
          where evento_id = p_evento and status = 'convocado' and expira_em >= now())::integer;
$$;

create or replace function public.processar_lista_espera(p_evento uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ev public.eventos; r public.lista_espera;
begin
  update public.lista_espera set status = 'expirado' where evento_id = p_evento and status = 'convocado' and expira_em < now();
  select * into v_ev from public.eventos where id = p_evento;
  if not found or v_ev.status <> 'publicado' or v_ev.data_inicio <= now() then return; end if;
  for r in select * from public.lista_espera where evento_id = p_evento and status = 'aguardando' order by created_at, id for update loop
    exit when v_ev.vagas - public.vagas_ocupadas(p_evento) < r.quantidade;
    update public.lista_espera set status = 'convocado', convocado_em = now(), expira_em = least(now() + interval '24 hours', v_ev.data_inicio)
    where id = r.id;
  end loop;
end $$;
revoke all on function public.processar_lista_espera(uuid) from public, anon, authenticated;

-- ---------- Lotes: consulta pública ----------
create or replace function public.lote_vendidos(p_lote uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.ingressos
  where lote_id = p_lote and status <> 'cancelado'
    and not (status = 'aguardando_pagamento' and expira_em is not null and expira_em < now());
$$;
revoke all on function public.lote_vendidos(uuid) from public, anon, authenticated;

create or replace function public.lotes_do_evento(p_evento uuid)
returns table (id uuid, nome text, preco_centavos integer, quantidade integer, vendidos integer, inicio_venda timestamptz, fim_venda timestamptz, ordem integer, ativo boolean, disponivel boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, l.nome, l.preco_centavos, l.quantidade, public.lote_vendidos(l.id), l.inicio_venda, l.fim_venda, l.ordem, l.ativo,
         l.ativo and (l.inicio_venda is null or l.inicio_venda <= now()) and (l.fim_venda is null or l.fim_venda > now())
           and (l.quantidade is null or public.lote_vendidos(l.id) < l.quantidade)
  from public.lotes l join public.eventos e on e.id = l.evento_id
  where l.evento_id = p_evento
    and ((e.status in ('publicado', 'encerrado') and public.campo_publico(e.campo_id) and l.ativo) or public.gerencia_campo(e.campo_id))
  order by l.ordem, l.created_at;
$$;
grant execute on function public.lotes_do_evento(uuid) to anon, authenticated;

-- Preço em vigor dos eventos publicados que têm lote (o menor entre os lotes à venda agora).
create or replace function public.precos_atuais()
returns table (evento_id uuid, preco_centavos integer)
language sql stable security definer set search_path = '' as $$
  select l.evento_id, min(l.preco_centavos)::integer
  from public.lotes l join public.eventos e on e.id = l.evento_id
  where e.status = 'publicado' and public.campo_publico(e.campo_id) and l.ativo
    and (l.inicio_venda is null or l.inicio_venda <= now()) and (l.fim_venda is null or l.fim_venda > now())
    and (l.quantidade is null or public.lote_vendidos(l.id) < l.quantidade)
  group by l.evento_id;
$$;
grant execute on function public.precos_atuais() to anon, authenticated;

-- ---------- Compra (um ou vários ingressos nominativos) ----------
create or replace function public.comprar_ingressos(p_evento uuid, p_forma public.forma_pagamento, p_participantes jsonb, p_lote uuid default null)
returns setof public.ingressos
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_ev public.eventos; v_lote public.lotes; v_ing public.ingressos;
  v_n int; v_pend int; v_total int; v_hold int; v_livre int; v_preco int; v_resta int;
  v_compra uuid := gen_random_uuid(); v_p jsonb; v_nome text; v_tel text;
begin
  if v_uid is null then raise exception 'Faça login para comprar.'; end if;
  if p_participantes is null or jsonb_typeof(p_participantes) <> 'array' then raise exception 'Informe os participantes.'; end if;
  v_n := jsonb_array_length(p_participantes);
  if v_n < 1 then raise exception 'Informe ao menos um participante.'; end if;
  select * into v_ev from public.eventos where id = p_evento for update;
  if not found or v_ev.status <> 'publicado' then raise exception 'Evento indisponível.'; end if;
  if v_ev.data_inicio <= now() then raise exception 'Este evento já começou.'; end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = 'Reserva expirada sem pagamento', cancelado_em = now()
  where evento_id = p_evento and status = 'aguardando_pagamento' and expira_em < now();
  perform public.processar_lista_espera(p_evento);
  select count(*) filter (where status = 'aguardando_pagamento'), count(*) into v_pend, v_total
  from public.ingressos where evento_id = p_evento and cliente_id = v_uid and status <> 'cancelado';
  if v_pend >= 1 then raise exception 'Você já tem uma reserva aguardando pagamento neste evento.'; end if;
  if v_total + v_n > v_ev.limite_por_pessoa then
    raise exception 'Limite de % ingressos por pessoa neste evento.', v_ev.limite_por_pessoa;
  end if;
  select quantidade into v_hold from public.lista_espera
  where evento_id = p_evento and cliente_id = v_uid and status = 'convocado' and expira_em >= now();
  if v_hold is null and exists (select 1 from public.lista_espera where evento_id = p_evento and status = 'aguardando') then
    raise exception 'Este evento tem lista de espera. Entre na lista para ser chamado na sua vez.';
  end if;
  v_livre := v_ev.vagas - public.vagas_ocupadas(p_evento) + coalesce(v_hold, 0);
  if v_livre <= 0 then raise exception 'Vagas esgotadas.'; end if;
  if v_livre < v_n then raise exception 'Só restam % vagas neste evento.', v_livre; end if;

  if exists (select 1 from public.lotes where evento_id = p_evento and ativo) then
    select l.* into v_lote from public.lotes l
    where l.evento_id = p_evento and l.ativo and (p_lote is null or l.id = p_lote)
      and (l.inicio_venda is null or l.inicio_venda <= now()) and (l.fim_venda is null or l.fim_venda > now())
      and (l.quantidade is null or public.lote_vendidos(l.id) < l.quantidade)
    order by l.ordem, l.created_at limit 1;
    if not found then raise exception 'Este lote não está à venda no momento.'; end if;
    if v_lote.quantidade is not null then
      v_resta := v_lote.quantidade - public.lote_vendidos(v_lote.id);
      if v_resta < v_n then raise exception 'Só restam % ingressos no lote %.', v_resta, v_lote.nome; end if;
    end if;
    v_preco := v_lote.preco_centavos;
  else
    if p_lote is not null then raise exception 'Lote não encontrado.'; end if;
    v_preco := v_ev.preco_centavos;
  end if;

  for v_p in select * from jsonb_array_elements(p_participantes) loop
    v_nome := nullif(trim(coalesce(v_p ->> 'nome', '')), '');
    v_tel := nullif(trim(coalesce(v_p ->> 'telefone', '')), '');
    if v_nome is null or length(v_nome) < 3 or length(v_nome) > 120 then raise exception 'Informe o nome completo de cada participante.'; end if;
    if v_tel is not null and length(v_tel) > 30 then raise exception 'Telefone inválido.'; end if;
    insert into public.ingressos (evento_id, cliente_id, forma_pagamento, valor_centavos, expira_em, lote_id, compra_id, participante_nome, participante_telefone)
    values (p_evento, v_uid, p_forma, v_preco,
            case when p_forma = 'pix' then least(now() + interval '24 hours', v_ev.data_inicio) else v_ev.data_inicio end,
            v_lote.id, v_compra, v_nome, v_tel)
    returning * into v_ing;
    return next v_ing;
  end loop;
  update public.lista_espera set status = 'atendido' where evento_id = p_evento and cliente_id = v_uid and status = 'convocado';
  return;
end $$;
revoke all on function public.comprar_ingressos(uuid, public.forma_pagamento, jsonb, uuid) from public, anon;
grant execute on function public.comprar_ingressos(uuid, public.forma_pagamento, jsonb, uuid) to authenticated;

create or replace function public.comprar_ingresso(p_evento uuid, p_forma public.forma_pagamento)
returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos;
begin
  select * into v_ing from public.comprar_ingressos(p_evento, p_forma,
    jsonb_build_array(jsonb_build_object('nome', (select nome from public.profiles where id = (select auth.uid())))), null) limit 1;
  return v_ing;
end $$;

create or replace function public.renomear_participante(p_ingresso uuid, p_nome text, p_telefone text default null)
returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos; v_nome text := nullif(trim(coalesce(p_nome, '')), ''); v_tel text := nullif(trim(coalesce(p_telefone, '')), '');
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found or v_ing.cliente_id <> (select auth.uid()) then raise exception 'Ingresso não encontrado.'; end if;
  if v_ing.status not in ('aguardando_pagamento', 'pago') then raise exception 'Este ingresso não pode mais ser alterado.'; end if;
  if (select data_inicio from public.eventos where id = v_ing.evento_id) <= now() then raise exception 'O evento já começou.'; end if;
  if v_nome is null or length(v_nome) < 3 or length(v_nome) > 120 then raise exception 'Informe o nome completo do participante.'; end if;
  if v_tel is not null and length(v_tel) > 30 then raise exception 'Telefone inválido.'; end if;
  update public.ingressos set participante_nome = v_nome, participante_telefone = v_tel where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;
revoke all on function public.renomear_participante(uuid, text, text) from public, anon;
grant execute on function public.renomear_participante(uuid, text, text) to authenticated;

create or replace function public.confirmar_compra(p_compra uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; v_n int := 0;
begin
  for r in select id from public.ingressos where compra_id = p_compra and status = 'aguardando_pagamento' order by created_at, id loop
    perform public.confirmar_pagamento(r.id); v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Nenhum ingresso aguardando pagamento nesta compra.'; end if;
  return v_n;
end $$;
revoke all on function public.confirmar_compra(uuid) from public, anon;
grant execute on function public.confirmar_compra(uuid) to authenticated;

-- ---------- Cancelamento e estorno ----------
create or replace function public.cancelar_ingresso(p_ingresso uuid, p_motivo text default null)
returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos; v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if v_ing.status = 'cancelado' then raise exception 'Ingresso já cancelado.'; end if;
  if public.tem_permissao('ingressos.cancelar', public.campo_do_evento(v_ing.evento_id)) then
    if v_ing.status in ('pago', 'utilizado') then raise exception 'Ingresso já pago: use o estorno para cancelar e registrar o valor devolvido.'; end if;
  elsif v_ing.cliente_id = (select auth.uid()) then
    if v_ing.status <> 'aguardando_pagamento' then raise exception 'Só é possível cancelar antes do pagamento.'; end if;
    v_motivo := coalesce(v_motivo, 'Cancelado pelo cliente');
  else
    raise exception 'Sem permissão.';
  end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = v_motivo, cancelado_em = now(), cancelado_por = (select auth.uid())
  where id = p_ingresso returning * into v_ing;
  perform public.processar_lista_espera(v_ing.evento_id);
  return v_ing;
end $$;

create or replace function public.estornar_ingresso(p_ingresso uuid, p_valor_centavos integer, p_motivo text, p_forma text default 'pix')
returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos; v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if not public.tem_permissao('ingressos.estornar', public.campo_do_evento(v_ing.evento_id)) then raise exception 'Sem permissão para estornar ingressos neste campo.'; end if;
  if v_ing.status not in ('pago', 'utilizado') then raise exception 'Só ingressos pagos podem ser estornados.'; end if;
  if v_motivo is null then raise exception 'Informe o motivo do estorno.'; end if;
  if p_valor_centavos is null or p_valor_centavos < 0 or p_valor_centavos > v_ing.valor_centavos then
    raise exception 'O valor devolvido deve ficar entre zero e o valor pago.';
  end if;
  if p_forma not in ('pix', 'dinheiro') then raise exception 'Forma de devolução inválida.'; end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = v_motivo, cancelado_em = now(), cancelado_por = (select auth.uid()),
    estorno_centavos = p_valor_centavos, estornado_em = now(), estornado_por = (select auth.uid()), estorno_forma = p_forma
  where id = p_ingresso returning * into v_ing;
  perform public.processar_lista_espera(v_ing.evento_id);
  return v_ing;
end $$;
revoke all on function public.estornar_ingresso(uuid, integer, text, text) from public, anon;
grant execute on function public.estornar_ingresso(uuid, integer, text, text) to authenticated;

-- ---------- Lista de espera: entrar e sair ----------
create or replace function public.entrar_lista_espera(p_evento uuid, p_quantidade integer default 1)
returns public.lista_espera
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_ev public.eventos; v_row public.lista_espera; v_total int;
begin
  if v_uid is null then raise exception 'Faça login para entrar na lista de espera.'; end if;
  select * into v_ev from public.eventos where id = p_evento for update;
  if not found or v_ev.status <> 'publicado' or v_ev.data_inicio <= now() then raise exception 'Evento indisponível.'; end if;
  if p_quantidade is null or p_quantidade < 1 then raise exception 'Quantidade inválida.'; end if;
  select count(*) into v_total from public.ingressos where evento_id = p_evento and cliente_id = v_uid and status <> 'cancelado';
  if v_total + p_quantidade > v_ev.limite_por_pessoa then raise exception 'Limite de % ingressos por pessoa neste evento.', v_ev.limite_por_pessoa; end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = 'Reserva expirada sem pagamento', cancelado_em = now()
  where evento_id = p_evento and status = 'aguardando_pagamento' and expira_em < now();
  perform public.processar_lista_espera(p_evento);
  if exists (select 1 from public.lista_espera where evento_id = p_evento and cliente_id = v_uid and status in ('aguardando', 'convocado')) then
    raise exception 'Você já está na lista de espera deste evento.';
  end if;
  if v_ev.vagas - public.vagas_ocupadas(p_evento) >= p_quantidade
     and not exists (select 1 from public.lista_espera where evento_id = p_evento and status = 'aguardando') then
    raise exception 'Ainda há vagas: garanta o ingresso agora.';
  end if;
  insert into public.lista_espera (evento_id, cliente_id, quantidade) values (p_evento, v_uid, p_quantidade) returning * into v_row;
  return v_row;
end $$;
revoke all on function public.entrar_lista_espera(uuid, integer) from public, anon;
grant execute on function public.entrar_lista_espera(uuid, integer) to authenticated;

create or replace function public.sair_lista_espera(p_evento uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.lista_espera set status = 'saiu'
  where evento_id = p_evento and cliente_id = (select auth.uid()) and status in ('aguardando', 'convocado');
  if not found then raise exception 'Você não está na lista de espera deste evento.'; end if;
  perform public.processar_lista_espera(p_evento);
end $$;
revoke all on function public.sair_lista_espera(uuid) from public, anon;
grant execute on function public.sair_lista_espera(uuid) to authenticated;

-- Posição de quem consulta na fila (sem expor os outros nomes).
create or replace function public.minha_posicao_espera(p_evento uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.lista_espera o
          where o.evento_id = m.evento_id and o.status = 'aguardando' and (o.created_at, o.id) <= (m.created_at, m.id))::integer
  from public.lista_espera m
  where m.evento_id = p_evento and m.cliente_id = (select auth.uid()) and m.status = 'aguardando';
$$;
revoke all on function public.minha_posicao_espera(uuid) from public, anon;
grant execute on function public.minha_posicao_espera(uuid) to authenticated;

-- ---------- Financeiro: receita dos ingressos com estornos ----------
create or replace function public.financeiro_ingressos(p_campo uuid default null)
returns table (campo_id uuid, evento_id uuid, titulo text, situacao text, forma text, dia date, qtd integer, total bigint)
language sql stable security definer set search_path = '' as $$
  with base as (
    select i.*, e.campo_id as v_campo, e.titulo as v_titulo
    from public.ingressos i join public.eventos e on e.id = i.evento_id join public.campos c on c.id = e.campo_id
    where (p_campo is null and public.is_admin() and c.financeiro_visivel_plataforma)
       or (p_campo is not null and e.campo_id = p_campo and public.pode_ver_financeiro(p_campo))
  )
  select v_campo, b.evento_id, v_titulo,
         case when b.status = 'aguardando_pagamento' then 'pendente' else 'recebido' end,
         b.forma_pagamento::text,
         (coalesce(b.pago_em, b.created_at) at time zone 'America/Sao_Paulo')::date,
         count(*)::integer, sum(b.valor_centavos)::bigint
  from base b
  where b.status in ('pago', 'utilizado')
     or (b.status = 'aguardando_pagamento' and (b.expira_em is null or b.expira_em >= now()))
     or (b.status = 'cancelado' and b.estorno_centavos is not null and b.pago_em is not null)
  group by 1, 2, 3, 4, 5, 6
  union all
  select v_campo, b.evento_id, v_titulo, 'estornado', b.estorno_forma,
         (b.estornado_em at time zone 'America/Sao_Paulo')::date, count(*)::integer, sum(b.estorno_centavos)::bigint
  from base b
  where b.status = 'cancelado' and b.estorno_centavos > 0
  group by 1, 2, 3, 4, 5, 6;
$$;
