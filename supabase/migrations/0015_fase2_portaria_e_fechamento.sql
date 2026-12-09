-- Fase 2: portaria completa (busca por nome, saída, venda na hora, equipamentos, ocorrências),
-- fila de espera para a equipe, fechamento financeiro do evento e conciliação.

insert into public.permissoes_catalogo (chave, modulo, rotulo, ordem) values
  ('estoque.gerenciar', 'Portaria', 'Cadastrar equipamentos de aluguel e ajustar o estoque', 41),
  ('ocorrencias.gerenciar', 'Portaria', 'Ver todas as ocorrências e registrar a resolução', 42);

-- ---------- Ingresso: saída, venda na hora, conciliação ----------
alter table public.ingressos alter column cliente_id drop not null;
alter table public.ingressos
  add column checkout_em timestamptz,
  add column checkout_por uuid references public.profiles(id) on delete set null,
  add column avulso boolean not null default false,
  add column conciliado_em timestamptz,
  add column conciliado_por uuid references public.profiles(id) on delete set null;
create index ingressos_checkout_por_idx on public.ingressos (checkout_por);
create index ingressos_conciliado_por_idx on public.ingressos (conciliado_por);
alter table public.lancamentos
  add column conciliado_em timestamptz,
  add column conciliado_por uuid references public.profiles(id) on delete set null;
create index lancamentos_conciliado_por_idx on public.lancamentos (conciliado_por);

create or replace function public.validar_ingresso(p_evento uuid, p_codigo uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos; v_base jsonb;
begin
  if not public.pode_ler_qr(p_evento) then raise exception 'Você não tem permissão de leitura de QR Code neste evento.'; end if;
  select * into v_ing from public.ingressos where codigo = p_codigo for update;
  if not found then return jsonb_build_object('resultado', 'invalido'); end if;
  if v_ing.evento_id <> p_evento then return jsonb_build_object('resultado', 'outro_evento'); end if;
  v_base := jsonb_build_object('ingresso_id', v_ing.id, 'forma_pagamento', v_ing.forma_pagamento, 'valor_centavos', v_ing.valor_centavos,
    'participante', v_ing.participante_nome, 'checkout_em', v_ing.checkout_em,
    'cliente', coalesce(v_ing.participante_nome, (select p.nome from public.profiles p where p.id = v_ing.cliente_id)),
    'comprador', (select p.nome from public.profiles p where p.id = v_ing.cliente_id));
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

create or replace function public.portaria_buscar(p_evento uuid, p_termo text default '')
returns table (id uuid, codigo uuid, participante text, comprador text, telefone text, status public.ingresso_status, forma public.forma_pagamento,
               valor_centavos integer, checkin_em timestamptz, checkout_em timestamptz, expirada boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.codigo, coalesce(i.participante_nome, p.nome), p.nome, coalesce(i.participante_telefone, p.telefone), i.status, i.forma_pagamento,
         i.valor_centavos, i.checkin_em, i.checkout_em,
         i.status = 'aguardando_pagamento' and i.expira_em is not null and i.expira_em < now()
  from public.ingressos i left join public.profiles p on p.id = i.cliente_id
  where i.evento_id = p_evento and public.pode_ler_qr(p_evento) and i.status <> 'cancelado'
    and (coalesce(trim(p_termo), '') = ''
      or coalesce(i.participante_nome, '') ilike '%' || trim(p_termo) || '%'
      or coalesce(p.nome, '') ilike '%' || trim(p_termo) || '%'
      or regexp_replace(coalesce(i.participante_telefone, '') || ' ' || coalesce(p.telefone, ''), '\D', '', 'g') like '%' || nullif(regexp_replace(trim(p_termo), '\D', '', 'g'), '') || '%')
  order by coalesce(i.participante_nome, p.nome)
  limit 200;
$$;
revoke all on function public.portaria_buscar(uuid, text) from public, anon;
grant execute on function public.portaria_buscar(uuid, text) to authenticated;

create or replace function public.portaria_saida(p_ingresso uuid, p_saiu boolean default true) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos;
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if not public.pode_ler_qr(v_ing.evento_id) then raise exception 'Sem permissão na portaria deste evento.'; end if;
  if v_ing.status <> 'utilizado' then raise exception 'Só dá para registrar saída de quem já entrou.'; end if;
  if p_saiu and v_ing.checkout_em is not null then raise exception 'A saída deste participante já foi registrada.'; end if;
  if not p_saiu and v_ing.checkout_em is null then raise exception 'Este participante não tem saída registrada.'; end if;
  update public.ingressos set checkout_em = case when p_saiu then now() end, checkout_por = case when p_saiu then (select auth.uid()) end
  where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;
revoke all on function public.portaria_saida(uuid, boolean) from public, anon;
grant execute on function public.portaria_saida(uuid, boolean) to authenticated;

-- Venda na hora para quem chegou sem cadastro: ingresso já pago e com entrada registrada.
create or replace function public.portaria_venda_avulsa(p_evento uuid, p_nome text, p_telefone text, p_forma public.forma_pagamento, p_termo_assinado boolean, p_lote uuid default null)
returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ev public.eventos; v_lote public.lotes; v_ing public.ingressos; v_preco int;
  v_nome text := nullif(trim(coalesce(p_nome, '')), ''); v_tel text := nullif(trim(coalesce(p_telefone, '')), '');
begin
  if not (public.pode_ler_qr(p_evento) and public.pode_receber(p_evento)) then
    raise exception 'A venda na hora exige permissão de portaria e de recebimento neste evento.';
  end if;
  if v_nome is null or length(v_nome) < 3 or length(v_nome) > 120 then raise exception 'Informe o nome completo do participante.'; end if;
  if v_tel is not null and length(v_tel) > 30 then raise exception 'Telefone inválido.'; end if;
  if not coalesce(p_termo_assinado, false) then raise exception 'O participante precisa assinar o termo de responsabilidade antes de entrar.'; end if;
  select * into v_ev from public.eventos where id = p_evento for update;
  if not found or v_ev.status <> 'publicado' then raise exception 'Evento indisponível para venda.'; end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = 'Reserva expirada sem pagamento', cancelado_em = now()
  where evento_id = p_evento and status = 'aguardando_pagamento' and expira_em < now();
  if public.vagas_ocupadas(p_evento) >= v_ev.vagas then raise exception 'Evento lotado: não há vaga para venda na hora.'; end if;
  if exists (select 1 from public.lotes where evento_id = p_evento and ativo) then
    select l.* into v_lote from public.lotes l
    where l.evento_id = p_evento and l.ativo and (p_lote is null or l.id = p_lote)
      and (l.inicio_venda is null or l.inicio_venda <= now()) and (l.fim_venda is null or l.fim_venda > now())
      and (l.quantidade is null or public.lote_vendidos(l.id) < l.quantidade)
    order by l.ordem desc, l.created_at desc limit 1;
    v_preco := coalesce(v_lote.preco_centavos, v_ev.preco_centavos);
  else
    v_preco := v_ev.preco_centavos;
  end if;
  insert into public.ingressos (evento_id, cliente_id, forma_pagamento, valor_centavos, status, pago_em, confirmado_por, checkin_em, checkin_por,
                                lote_id, compra_id, participante_nome, participante_telefone, avulso)
  values (p_evento, null, p_forma, v_preco, 'utilizado', now(), (select auth.uid()), now(), (select auth.uid()),
          v_lote.id, gen_random_uuid(), v_nome, v_tel, true)
  returning * into v_ing;
  return v_ing;
end $$;
revoke all on function public.portaria_venda_avulsa(uuid, text, text, public.forma_pagamento, boolean, uuid) from public, anon;
grant execute on function public.portaria_venda_avulsa(uuid, text, text, public.forma_pagamento, boolean, uuid) to authenticated;

create or replace function public.lista_espera_do_evento(p_evento uuid)
returns table (id uuid, nome text, telefone text, email text, quantidade integer, status text, created_at timestamptz, expira_em timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.id, p.nome, p.telefone, p.email, l.quantidade, l.status, l.created_at, l.expira_em
  from public.lista_espera l join public.profiles p on p.id = l.cliente_id
  where l.evento_id = p_evento and public.tem_permissao('ingressos.ver', public.campo_do_evento(p_evento))
  order by l.created_at, l.id;
$$;
revoke all on function public.lista_espera_do_evento(uuid) from public, anon;
grant execute on function public.lista_espera_do_evento(uuid) to authenticated;

-- ---------- Equipamentos de aluguel e estoque ----------
create table public.equipamentos (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  quantidade_total integer not null default 0 check (quantidade_total >= 0),
  aluguel_centavos integer not null default 0 check (aluguel_centavos >= 0),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
create index equipamentos_campo_idx on public.equipamentos (campo_id);
alter table public.equipamentos enable row level security;
create policy equipamentos_select on public.equipamentos for select to authenticated using (public.tem_acesso_campo(campo_id));
create policy equipamentos_insert on public.equipamentos for insert to authenticated with check (public.tem_permissao('estoque.gerenciar', campo_id));
create policy equipamentos_update on public.equipamentos for update to authenticated using (public.tem_permissao('estoque.gerenciar', campo_id))
  with check (public.tem_permissao('estoque.gerenciar', campo_id));
revoke all on public.equipamentos from anon, authenticated;
grant select, insert, update on public.equipamentos to authenticated;
create trigger auditar_equipamentos after insert or update or delete on public.equipamentos for each row execute function public.auditar();

create table public.emprestimos (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos(id) on delete cascade,
  evento_id uuid not null references public.eventos(id) on delete restrict,
  equipamento_id uuid not null references public.equipamentos(id) on delete restrict,
  ingresso_id uuid references public.ingressos(id) on delete set null,
  participante_nome text not null,
  quantidade integer not null default 1 check (quantidade > 0),
  valor_centavos integer not null default 0 check (valor_centavos >= 0),
  forma_pagamento public.forma_pagamento,
  retirado_em timestamptz not null default now(),
  retirado_por uuid references public.profiles(id) on delete set null,
  devolvido_em timestamptz,
  devolvido_por uuid references public.profiles(id) on delete set null,
  observacao text
);
create index emprestimos_evento_idx on public.emprestimos (evento_id);
create index emprestimos_campo_idx on public.emprestimos (campo_id);
create index emprestimos_equipamento_idx on public.emprestimos (equipamento_id);
create index emprestimos_ingresso_idx on public.emprestimos (ingresso_id);
create index emprestimos_retirado_por_idx on public.emprestimos (retirado_por);
create index emprestimos_devolvido_por_idx on public.emprestimos (devolvido_por);
alter table public.emprestimos enable row level security;
create policy emprestimos_select on public.emprestimos for select to authenticated
  using (public.pode_ler_qr(evento_id) or public.tem_permissao('estoque.gerenciar', campo_id));
revoke all on public.emprestimos from anon, authenticated;
grant select on public.emprestimos to authenticated;

create or replace function public.estoque_do_evento(p_evento uuid)
returns table (id uuid, nome text, quantidade_total integer, emprestados integer, disponivel integer, aluguel_centavos integer)
language sql stable security definer set search_path = '' as $$
  select q.id, q.nome, q.quantidade_total, q.fora, greatest(q.quantidade_total - q.fora, 0), q.aluguel_centavos
  from (select e.id, e.nome, e.quantidade_total, e.aluguel_centavos,
               (select coalesce(sum(m.quantidade), 0)::integer from public.emprestimos m where m.equipamento_id = e.id and m.devolvido_em is null) as fora
        from public.equipamentos e
        where e.campo_id = public.campo_do_evento(p_evento) and e.ativo and public.pode_ler_qr(p_evento)) q
  order by q.nome;
$$;
revoke all on function public.estoque_do_evento(uuid) from public, anon;
grant execute on function public.estoque_do_evento(uuid) to authenticated;

create or replace function public.emprestar_equipamento(p_evento uuid, p_equipamento uuid, p_nome text, p_quantidade integer, p_valor_centavos integer,
                                                        p_forma public.forma_pagamento default null, p_ingresso uuid default null, p_obs text default null)
returns public.emprestimos
language plpgsql security definer set search_path = '' as $$
declare v_eq public.equipamentos; v_fora int; v_row public.emprestimos; v_nome text := nullif(trim(coalesce(p_nome, '')), '');
begin
  if not public.pode_ler_qr(p_evento) then raise exception 'Sem permissão na portaria deste evento.'; end if;
  select * into v_eq from public.equipamentos where id = p_equipamento and campo_id = public.campo_do_evento(p_evento) and ativo for update;
  if not found then raise exception 'Equipamento não encontrado neste campo.'; end if;
  if v_nome is null or length(v_nome) < 3 then raise exception 'Informe o nome de quem está retirando.'; end if;
  if p_quantidade is null or p_quantidade < 1 then raise exception 'Quantidade inválida.'; end if;
  if p_valor_centavos is null or p_valor_centavos < 0 then raise exception 'Valor inválido.'; end if;
  if p_valor_centavos > 0 and not public.pode_receber(p_evento) then raise exception 'Você não tem permissão para receber valores neste evento.'; end if;
  if p_valor_centavos > 0 and p_forma is null then raise exception 'Informe a forma de pagamento do aluguel.'; end if;
  if p_ingresso is not null and not exists (select 1 from public.ingressos where id = p_ingresso and evento_id = p_evento) then raise exception 'Ingresso de outro evento.'; end if;
  select coalesce(sum(quantidade), 0) into v_fora from public.emprestimos where equipamento_id = p_equipamento and devolvido_em is null;
  if v_fora + p_quantidade > v_eq.quantidade_total then
    raise exception 'Estoque insuficiente de %: disponível %.', v_eq.nome, greatest(v_eq.quantidade_total - v_fora, 0);
  end if;
  insert into public.emprestimos (campo_id, evento_id, equipamento_id, ingresso_id, participante_nome, quantidade, valor_centavos, forma_pagamento, retirado_por, observacao)
  values (v_eq.campo_id, p_evento, p_equipamento, p_ingresso, v_nome, p_quantidade, p_valor_centavos,
          case when p_valor_centavos > 0 then p_forma end, (select auth.uid()), nullif(trim(coalesce(p_obs, '')), ''))
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.emprestar_equipamento(uuid, uuid, text, integer, integer, public.forma_pagamento, uuid, text) from public, anon;
grant execute on function public.emprestar_equipamento(uuid, uuid, text, integer, integer, public.forma_pagamento, uuid, text) to authenticated;

create or replace function public.devolver_equipamento(p_emprestimo uuid, p_obs text default null) returns public.emprestimos
language plpgsql security definer set search_path = '' as $$
declare v_row public.emprestimos;
begin
  select * into v_row from public.emprestimos where id = p_emprestimo for update;
  if not found then raise exception 'Empréstimo não encontrado.'; end if;
  if not public.pode_ler_qr(v_row.evento_id) then raise exception 'Sem permissão na portaria deste evento.'; end if;
  if v_row.devolvido_em is not null then raise exception 'Este equipamento já foi devolvido.'; end if;
  update public.emprestimos set devolvido_em = now(), devolvido_por = (select auth.uid()),
    observacao = coalesce(nullif(trim(coalesce(p_obs, '')), ''), observacao)
  where id = p_emprestimo returning * into v_row;
  return v_row;
end $$;
revoke all on function public.devolver_equipamento(uuid, text) from public, anon;
grant execute on function public.devolver_equipamento(uuid, text) to authenticated;

-- Receita de aluguel entra no financeiro sem lançamento duplicado.
create or replace function public.financeiro_alugueis(p_campo uuid default null)
returns table (campo_id uuid, evento_id uuid, titulo text, forma text, dia date, qtd integer, total bigint)
language sql stable security definer set search_path = '' as $$
  select m.campo_id, m.evento_id, e.titulo, m.forma_pagamento::text, (m.retirado_em at time zone 'America/Sao_Paulo')::date,
         sum(m.quantidade)::integer, sum(m.valor_centavos)::bigint
  from public.emprestimos m join public.eventos e on e.id = m.evento_id join public.campos c on c.id = m.campo_id
  where m.valor_centavos > 0
    and ((p_campo is null and public.is_admin() and c.financeiro_visivel_plataforma)
      or (p_campo is not null and m.campo_id = p_campo and public.pode_ver_financeiro(p_campo)))
  group by 1, 2, 3, 4, 5;
$$;
revoke all on function public.financeiro_alugueis(uuid) from public, anon;
grant execute on function public.financeiro_alugueis(uuid) to authenticated;

-- ---------- Ocorrências ----------
create table public.ocorrencias (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos(id) on delete cascade,
  evento_id uuid not null references public.eventos(id) on delete restrict,
  tipo text not null check (tipo in ('seguranca', 'atendimento', 'conduta', 'equipamento', 'outro')),
  gravidade text not null default 'leve' check (gravidade in ('leve', 'media', 'grave')),
  descricao text not null check (length(trim(descricao)) between 5 and 2000),
  envolvidos text,
  registrado_por uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  resolvida boolean not null default false,
  resolucao text,
  resolvida_em timestamptz,
  resolvida_por uuid references public.profiles(id) on delete set null
);
create index ocorrencias_evento_idx on public.ocorrencias (evento_id);
create index ocorrencias_campo_idx on public.ocorrencias (campo_id);
create index ocorrencias_registrado_por_idx on public.ocorrencias (registrado_por);
create index ocorrencias_resolvida_por_idx on public.ocorrencias (resolvida_por);
alter table public.ocorrencias enable row level security;
create policy ocorrencias_select on public.ocorrencias for select to authenticated
  using (registrado_por = (select auth.uid()) or public.tem_permissao('ocorrencias.gerenciar', campo_id));
revoke all on public.ocorrencias from anon, authenticated;
grant select on public.ocorrencias to authenticated;

create or replace function public.registrar_ocorrencia(p_evento uuid, p_tipo text, p_gravidade text, p_descricao text, p_envolvidos text default null)
returns public.ocorrencias
language plpgsql security definer set search_path = '' as $$
declare v_row public.ocorrencias; v_campo uuid := public.campo_do_evento(p_evento);
begin
  if not (public.pode_ler_qr(p_evento) or public.tem_permissao('ocorrencias.gerenciar', v_campo)) then raise exception 'Sem permissão para registrar ocorrências neste evento.'; end if;
  insert into public.ocorrencias (campo_id, evento_id, tipo, gravidade, descricao, envolvidos, registrado_por)
  values (v_campo, p_evento, p_tipo, p_gravidade, trim(p_descricao), nullif(trim(coalesce(p_envolvidos, '')), ''), (select auth.uid()))
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.registrar_ocorrencia(uuid, text, text, text, text) from public, anon;
grant execute on function public.registrar_ocorrencia(uuid, text, text, text, text) to authenticated;

create or replace function public.resolver_ocorrencia(p_ocorrencia uuid, p_resolucao text) returns public.ocorrencias
language plpgsql security definer set search_path = '' as $$
declare v_row public.ocorrencias;
begin
  select * into v_row from public.ocorrencias where id = p_ocorrencia for update;
  if not found then raise exception 'Ocorrência não encontrada.'; end if;
  if not public.tem_permissao('ocorrencias.gerenciar', v_row.campo_id) then raise exception 'Sem permissão para resolver ocorrências neste campo.'; end if;
  if nullif(trim(coalesce(p_resolucao, '')), '') is null then raise exception 'Descreva o que foi feito.'; end if;
  update public.ocorrencias set resolvida = true, resolucao = trim(p_resolucao), resolvida_em = now(), resolvida_por = (select auth.uid())
  where id = p_ocorrencia returning * into v_row;
  return v_row;
end $$;
revoke all on function public.resolver_ocorrencia(uuid, text) from public, anon;
grant execute on function public.resolver_ocorrencia(uuid, text) to authenticated;

-- ---------- Fechamento financeiro do evento ----------
create table public.fechamentos (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos(id) on delete cascade,
  evento_id uuid not null references public.eventos(id) on delete restrict,
  fechado_em timestamptz not null default now(),
  fechado_por uuid references public.profiles(id) on delete set null,
  resumo jsonb not null,
  dinheiro_contado_centavos integer check (dinheiro_contado_centavos is null or dinheiro_contado_centavos >= 0),
  observacao text,
  reaberto_em timestamptz,
  reaberto_por uuid references public.profiles(id) on delete set null,
  reaberto_motivo text
);
create unique index fechamentos_ativo_idx on public.fechamentos (evento_id) where reaberto_em is null;
create index fechamentos_campo_idx on public.fechamentos (campo_id);
create index fechamentos_fechado_por_idx on public.fechamentos (fechado_por);
create index fechamentos_reaberto_por_idx on public.fechamentos (reaberto_por);
alter table public.fechamentos enable row level security;
create policy fechamentos_select on public.fechamentos for select to authenticated using (public.pode_ver_financeiro(campo_id));
revoke all on public.fechamentos from anon, authenticated;
grant select on public.fechamentos to authenticated;
create trigger auditar_fechamentos after insert or update on public.fechamentos for each row execute function public.auditar();

create or replace function public.evento_fechado(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fechamentos where evento_id = p_evento and reaberto_em is null);
$$;
grant execute on function public.evento_fechado(uuid) to authenticated;

create or replace function public.fechar_evento(p_evento uuid, p_dinheiro_contado_centavos integer default null, p_obs text default null)
returns public.fechamentos
language plpgsql security definer set search_path = '' as $$
declare v_campo uuid := public.campo_do_evento(p_evento); v_row public.fechamentos; v_resumo jsonb;
  v_rec bigint; v_est bigint; v_din bigint; v_pend int; v_alug bigint; v_alug_din bigint; v_outras bigint; v_desp bigint; v_desp_aberto bigint; v_fora int;
begin
  if v_campo is null then raise exception 'Evento não encontrado.'; end if;
  if not public.pode_editar_financeiro(v_campo) then raise exception 'Sem permissão para fechar o financeiro deste campo.'; end if;
  if public.evento_fechado(p_evento) then raise exception 'O financeiro deste evento já está fechado.'; end if;
  select coalesce(sum(valor_centavos) filter (where status in ('pago', 'utilizado') or (status = 'cancelado' and estorno_centavos is not null and pago_em is not null)), 0),
         coalesce(sum(estorno_centavos) filter (where status = 'cancelado'), 0),
         coalesce(sum(valor_centavos) filter (where forma_pagamento = 'dinheiro' and (status in ('pago', 'utilizado') or (status = 'cancelado' and estorno_centavos is not null and pago_em is not null))), 0)
           - coalesce(sum(estorno_centavos) filter (where status = 'cancelado' and estorno_forma = 'dinheiro'), 0),
         count(*) filter (where status = 'aguardando_pagamento' and (expira_em is null or expira_em >= now()))
    into v_rec, v_est, v_din, v_pend
  from public.ingressos where evento_id = p_evento;
  select coalesce(sum(valor_centavos), 0), coalesce(sum(valor_centavos) filter (where forma_pagamento = 'dinheiro'), 0),
         coalesce(sum(quantidade) filter (where devolvido_em is null), 0)
    into v_alug, v_alug_din, v_fora
  from public.emprestimos where evento_id = p_evento;
  select coalesce(sum(valor_centavos) filter (where tipo = 'receita' and pago), 0),
         coalesce(sum(valor_centavos) filter (where tipo = 'despesa' and pago), 0),
         coalesce(sum(valor_centavos) filter (where tipo = 'despesa' and not pago), 0)
    into v_outras, v_desp, v_desp_aberto
  from public.lancamentos where evento_id = p_evento;
  v_resumo := jsonb_build_object(
    'ingressos_recebidos', v_rec, 'estornos', v_est, 'alugueis', v_alug, 'outras_receitas', v_outras,
    'despesas_pagas', v_desp, 'despesas_em_aberto', v_desp_aberto,
    'resultado', v_rec - v_est + v_alug + v_outras - v_desp,
    'dinheiro_esperado', v_din + v_alug_din, 'dinheiro_contado', p_dinheiro_contado_centavos,
    'diferenca_caixa', case when p_dinheiro_contado_centavos is not null then p_dinheiro_contado_centavos - (v_din + v_alug_din) end,
    'ingressos_pendentes', v_pend, 'equipamentos_nao_devolvidos', v_fora,
    'entradas', (select count(*) from public.ingressos where evento_id = p_evento and checkin_em is not null and status = 'utilizado'));
  insert into public.fechamentos (campo_id, evento_id, fechado_por, resumo, dinheiro_contado_centavos, observacao)
  values (v_campo, p_evento, (select auth.uid()), v_resumo, p_dinheiro_contado_centavos, nullif(trim(coalesce(p_obs, '')), ''))
  returning * into v_row;
  return v_row;
end $$;
revoke all on function public.fechar_evento(uuid, integer, text) from public, anon;
grant execute on function public.fechar_evento(uuid, integer, text) to authenticated;

create or replace function public.reabrir_evento(p_evento uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pode_editar_financeiro(public.campo_do_evento(p_evento)) then raise exception 'Sem permissão para reabrir o financeiro deste campo.'; end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Informe o motivo da reabertura.'; end if;
  update public.fechamentos set reaberto_em = now(), reaberto_por = (select auth.uid()), reaberto_motivo = trim(p_motivo)
  where evento_id = p_evento and reaberto_em is null;
  if not found then raise exception 'Este evento não está fechado.'; end if;
end $$;
revoke all on function public.reabrir_evento(uuid, text) from public, anon;
grant execute on function public.reabrir_evento(uuid, text) to authenticated;

-- Com o evento fechado, nada que mexe em dinheiro muda sem reabrir.
create or replace function public.travar_evento_fechado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ev uuid;
begin
  if tg_table_name = 'lancamentos' then
    if tg_op = 'UPDATE' then
      if (to_jsonb(new) - 'conciliado_em' - 'conciliado_por') = (to_jsonb(old) - 'conciliado_em' - 'conciliado_por') then return new; end if;
      if new.evento_id is distinct from old.evento_id and new.evento_id is not null and public.evento_fechado(new.evento_id) then
        raise exception 'O financeiro deste evento está fechado. Reabra para alterar.';
      end if;
    end if;
    if tg_op = 'INSERT' then v_ev := new.evento_id; else v_ev := old.evento_id; end if;
    if v_ev is not null and public.evento_fechado(v_ev) then raise exception 'O financeiro deste evento está fechado. Reabra para alterar.'; end if;
  elsif tg_table_name = 'ingressos' then
    if tg_op = 'INSERT' then
      if public.evento_fechado(new.evento_id) then raise exception 'O financeiro deste evento está fechado. Reabra para vender.'; end if;
    elsif (new.status, new.valor_centavos, new.estorno_centavos, new.pago_em) is distinct from (old.status, old.valor_centavos, old.estorno_centavos, old.pago_em)
          and not (new.status = 'utilizado' and old.status = 'pago') and public.evento_fechado(old.evento_id) then
      raise exception 'O financeiro deste evento está fechado. Reabra para alterar.';
    end if;
  elsif tg_table_name = 'emprestimos' then
    if new.valor_centavos > 0 and public.evento_fechado(new.evento_id) then
      raise exception 'O financeiro deste evento está fechado. Reabra para registrar aluguel pago.';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger travar_lancamentos before insert or update or delete on public.lancamentos for each row execute function public.travar_evento_fechado();
create trigger travar_ingressos before insert or update on public.ingressos for each row execute function public.travar_evento_fechado();
create trigger travar_emprestimos before insert on public.emprestimos for each row execute function public.travar_evento_fechado();

-- ---------- Conciliação (conferência com o extrato) ----------
create or replace function public.conciliar(p_tipo text, p_id uuid, p_ok boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare v_campo uuid;
begin
  if p_tipo = 'ingresso' then
    select public.campo_do_evento(evento_id) into v_campo from public.ingressos where id = p_id and pago_em is not null;
  elsif p_tipo = 'lancamento' then
    select campo_id into v_campo from public.lancamentos where id = p_id and pago;
  else raise exception 'Tipo inválido.'; end if;
  if v_campo is null then raise exception 'Registro não encontrado ou ainda não pago.'; end if;
  if not public.pode_editar_financeiro(v_campo) then raise exception 'Sem permissão para conciliar neste campo.'; end if;
  if p_tipo = 'ingresso' then
    update public.ingressos set conciliado_em = case when p_ok then now() end, conciliado_por = case when p_ok then (select auth.uid()) end where id = p_id;
  else
    update public.lancamentos set conciliado_em = case when p_ok then now() end, conciliado_por = case when p_ok then (select auth.uid()) end where id = p_id;
  end if;
end $$;
revoke all on function public.conciliar(text, uuid, boolean) from public, anon;
grant execute on function public.conciliar(text, uuid, boolean) to authenticated;

-- Pagamentos de ingressos para conferir com o extrato (quem tem o financeiro do campo).
create or replace function public.pagamentos_para_conciliar(p_campo uuid, p_evento uuid default null)
returns table (id uuid, evento_id uuid, titulo text, nome text, forma text, valor_centavos integer, pago_em timestamptz, estorno_centavos integer, conciliado_em timestamptz, comprovante_path text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.evento_id, e.titulo, coalesce(i.participante_nome, p.nome), i.forma_pagamento::text, i.valor_centavos, i.pago_em, i.estorno_centavos, i.conciliado_em, i.comprovante_path
  from public.ingressos i join public.eventos e on e.id = i.evento_id left join public.profiles p on p.id = i.cliente_id
  where e.campo_id = p_campo and public.pode_ver_financeiro(p_campo) and i.pago_em is not null
    and (p_evento is null or i.evento_id = p_evento)
  order by i.pago_em desc
  limit 1000;
$$;
revoke all on function public.pagamentos_para_conciliar(uuid, uuid) from public, anon;
grant execute on function public.pagamentos_para_conciliar(uuid, uuid) to authenticated;
