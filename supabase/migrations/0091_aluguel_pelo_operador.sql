-- 0091 · O operador aluga pelo site, na página do campo.
-- A reserva separa o estoque na hora; a equipe toca em "Equipamento liberado" na retirada e marca a data de devolução.
-- Pagamento: online pelo Asaas do campo (Pix, débito ou crédito) ou na loja (Pix, débito, crédito ou dinheiro).

alter table public.locacoes
  add column if not exists origem text not null default 'loja',
  add column if not exists pagamento_modo text,
  add column if not exists status text not null default 'liberado',
  add column if not exists devolucao_prevista timestamptz,
  add column if not exists liberado_em timestamptz,
  add column if not exists liberado_por uuid references auth.users(id) on delete set null,
  add column if not exists cancelado_em timestamptz;
do $$ begin
  alter table public.locacoes add constraint locacoes_status_ck check (status in ('reservado', 'liberado', 'cancelado'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.locacoes add constraint locacoes_origem_ck check (origem in ('loja', 'operador'));
exception when duplicate_object then null; end $$;

alter table public.campos add column if not exists aluguel_pelo_site boolean not null default true;

-- Cobranças online do aluguel (só o servidor lê e escreve)
create table if not exists public.locacao_cobrancas (
  id uuid primary key default gen_random_uuid(),
  locacao_id uuid not null references public.locacoes(id) on delete cascade,
  campo_id uuid not null references public.campos(id) on delete cascade,
  asaas_pagamento_id text not null,
  valor_centavos int not null,
  aluguel_centavos int not null,
  taxa_centavos int not null default 0,
  metodo text not null default 'pix',
  status text not null default 'pendente',
  pix_copiaecola text, pix_imagem text, invoice_url text, ambiente text,
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  pago_em timestamptz);
alter table public.locacao_cobrancas enable row level security;
create index if not exists locacao_cobrancas_locacao on public.locacao_cobrancas(locacao_id);
create index if not exists locacao_cobrancas_asaas on public.locacao_cobrancas(asaas_pagamento_id);

-- O que o campo aluga pelo site, com o que ainda está disponível
create or replace function public.vitrine_aluguel(p_campo uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_itens jsonb; v_combos jsonb; v_online boolean;
begin
  if not exists (select 1 from public.campos where id = p_campo and aluguel_pelo_site) then return null; end if;
  with disp as (
    select e.id, e.nome, e.descricao, e.aluguel_centavos, e.consumivel, e.foto_path,
      greatest(e.quantidade_total - case when e.consumivel then 0 else coalesce((select sum(m.quantidade) from public.emprestimos m where m.equipamento_id = e.id and m.devolvido_em is null), 0) end, 0)::int disponivel
    from public.equipamentos e where e.campo_id = p_campo and e.ativo)
  select coalesce(jsonb_agg(to_jsonb(d) order by d.nome), '[]'::jsonb) into v_itens from disp d;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'descricao', c.descricao, 'preco_centavos', c.preco_centavos, 'foto_path', c.foto_path,
      'itens', (select jsonb_agg(jsonb_build_object('nome', e.nome, 'quantidade', ci.quantidade)) from public.equipamento_combo_itens ci join public.equipamentos e on e.id = ci.equipamento_id where ci.combo_id = c.id),
      'disponivel', (select coalesce(min(((x->>'disponivel')::int) / ci.quantidade), 0) from public.equipamento_combo_itens ci
                       join lateral (select it as x from jsonb_array_elements(v_itens) it where (it->>'id')::uuid = ci.equipamento_id) j on true where ci.combo_id = c.id)
    ) order by c.nome), '[]'::jsonb) into v_combos
  from public.equipamento_combos c where c.campo_id = p_campo and c.ativo
    and exists (select 1 from public.equipamento_combo_itens ci where ci.combo_id = c.id);
  select (c.pix_automatico and exists (select 1 from public.campo_asaas a where a.campo_id = c.id)) into v_online from public.campos c where c.id = p_campo;
  return jsonb_build_object('itens', v_itens, 'combos', v_combos, 'online', coalesce(v_online, false));
end $$;
revoke all on function public.vitrine_aluguel(uuid) from public;
grant execute on function public.vitrine_aluguel(uuid) to anon, authenticated;

CREATE OR REPLACE FUNCTION public.reservar_aluguel(p_campo uuid, p_itens jsonb, p_combos jsonb DEFAULT '[]'::jsonb, p_evento uuid DEFAULT NULL::uuid, p_pagamento text DEFAULT 'presencial'::text, p_obs text DEFAULT NULL::text)
 RETURNS locacoes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare
  v_loc public.locacoes; v_eq public.equipamentos; v_it jsonb; v_qtd int; v_fora int; v_sub int := 0; v_nome text; v_ingresso uuid;
  v_precisa jsonb := '{}'::jsonb; k text; v_combo public.equipamento_combos; v_cq int; v_combos jsonb := '[]'::jsonb;
  v_soma int; v_resto int; v_val int; r record;
  p_cliente uuid := (select auth.uid()); p_desconto_centavos int := 0; p_pago boolean := false; p_forma public.forma_pagamento := null;
begin
  if p_cliente is null then raise exception 'Entre na sua conta para alugar.'; end if;
  if not exists (select 1 from public.campos where id = p_campo and aluguel_pelo_site) then raise exception 'Este campo não aluga pelo site.'; end if;
  if (select count(*) from public.locacoes where cliente_id = p_cliente and campo_id = p_campo and status = 'reservado') >= 3 then
    raise exception 'Você já tem 3 reservas esperando retirada neste campo. Retire ou cancele uma antes.'; end if;
  if p_pagamento not in ('presencial', 'online') then raise exception 'Forma de pagamento inválida.'; end if;
  if p_pagamento = 'online' and not exists (select 1 from public.campos c join public.campo_asaas a on a.campo_id = c.id where c.id = p_campo and c.pix_automatico) then
    raise exception 'Este campo ainda não recebe pagamento online. Escolha pagar na loja.'; end if;
  if p_evento is not null and not exists (select 1 from public.eventos e where e.id = p_evento and e.status = 'publicado') then raise exception 'Este jogo não está aberto.'; end if;
  if p_evento is not null and public.campo_do_evento(p_evento) is distinct from p_campo then raise exception 'Este jogo é de outro campo.'; end if;
  select nome into v_nome from public.profiles where id = p_cliente;
  if v_nome is null then raise exception 'Escolha um operador cadastrado no site.'; end if;
  p_itens := coalesce(p_itens, '[]'::jsonb); p_combos := coalesce(p_combos, '[]'::jsonb);
  if jsonb_typeof(p_itens) <> 'array' or jsonb_typeof(p_combos) <> 'array' or jsonb_array_length(p_itens) + jsonb_array_length(p_combos) = 0 then
    raise exception 'Escolha ao menos um equipamento ou combo.'; end if;
  if public.bloqueio_no_campo(p_cliente, p_campo) is not null then raise exception 'Este operador está bloqueado neste campo.'; end if;

  for v_it in select * from jsonb_array_elements(p_itens) loop
    v_qtd := (v_it->>'quantidade')::int;
    if v_qtd is null or v_qtd < 1 then raise exception 'Quantidade inválida.'; end if;
    select * into v_eq from public.equipamentos where id = (v_it->>'equipamento')::uuid and campo_id = p_campo and ativo;
    if not found then raise exception 'Equipamento não encontrado neste campo.'; end if;
    v_precisa := jsonb_set(v_precisa, array[v_eq.id::text], to_jsonb(coalesce((v_precisa->>v_eq.id::text)::int, 0) + v_qtd));
    v_sub := v_sub + v_eq.aluguel_centavos * v_qtd;
  end loop;
  for v_it in select * from jsonb_array_elements(p_combos) loop
    v_cq := (v_it->>'quantidade')::int;
    if v_cq is null or v_cq < 1 then raise exception 'Quantidade de combo inválida.'; end if;
    select * into v_combo from public.equipamento_combos where id = (v_it->>'combo')::uuid and campo_id = p_campo and ativo;
    if not found then raise exception 'Combo não encontrado neste campo.'; end if;
    for r in select ci.equipamento_id, ci.quantidade from public.equipamento_combo_itens ci where ci.combo_id = v_combo.id loop
      v_precisa := jsonb_set(v_precisa, array[r.equipamento_id::text], to_jsonb(coalesce((v_precisa->>r.equipamento_id::text)::int, 0) + r.quantidade * v_cq));
    end loop;
    v_sub := v_sub + v_combo.preco_centavos * v_cq;
    v_combos := v_combos || jsonb_build_object('id', v_combo.id, 'nome', v_combo.nome, 'quantidade', v_cq, 'preco_centavos', v_combo.preco_centavos);
  end loop;
  for k in select jsonb_object_keys(v_precisa) loop
    select * into v_eq from public.equipamentos where id = k::uuid and campo_id = p_campo for update;
    if not found or not v_eq.ativo then raise exception 'Um equipamento do combo foi desligado da loja.'; end if;
    v_qtd := (v_precisa->>k)::int;
    if v_eq.consumivel then
      if v_qtd > v_eq.quantidade_total then raise exception 'Estoque insuficiente de %: disponível %.', v_eq.nome, v_eq.quantidade_total; end if;
    else
      select coalesce(sum(quantidade), 0) into v_fora from public.emprestimos where equipamento_id = v_eq.id and devolvido_em is null;
      if v_fora + v_qtd > v_eq.quantidade_total then raise exception 'Estoque insuficiente de %: disponível %.', v_eq.nome, greatest(v_eq.quantidade_total - v_fora, 0); end if;
    end if;
  end loop;
  if coalesce(p_desconto_centavos, 0) < 0 or coalesce(p_desconto_centavos, 0) > v_sub then raise exception 'Desconto maior que o valor do aluguel.'; end if;
  if p_pago and v_sub - coalesce(p_desconto_centavos, 0) > 0 and p_forma is null then raise exception 'Informe a forma de pagamento.'; end if;

  insert into public.locacoes (campo_id, evento_id, cliente_id, subtotal_centavos, desconto_centavos, total_centavos, pago, forma_pagamento, pago_em, recebido_por, criado_por, observacao, combos, origem, pagamento_modo, status)
  values (p_campo, p_evento, p_cliente, v_sub, 0, v_sub, false, null, null, null,
          (select auth.uid()), nullif(trim(coalesce(p_obs, '')), ''), v_combos, 'operador', p_pagamento, 'reservado')
  returning * into v_loc;
  if p_evento is not null then
    select i.id into v_ingresso from public.ingressos i where i.evento_id = p_evento and i.cliente_id = p_cliente and i.status in ('pago', 'utilizado') order by i.created_at limit 1;
  end if;

  for v_it in select * from jsonb_array_elements(p_itens) loop
    select * into v_eq from public.equipamentos where id = (v_it->>'equipamento')::uuid;
    v_qtd := (v_it->>'quantidade')::int;
    insert into public.emprestimos (campo_id, evento_id, equipamento_id, participante_nome, quantidade, valor_centavos, retirado_por, locacao_id, cliente_id, ingresso_id,
      devolvido_em, devolvido_por, observacao)
    values (p_campo, p_evento, v_eq.id, v_nome, v_qtd, v_eq.aluguel_centavos * v_qtd, (select auth.uid()), v_loc.id, p_cliente, v_ingresso,
      case when v_eq.consumivel then now() end, case when v_eq.consumivel then (select auth.uid()) end, case when v_eq.consumivel then 'Consumível: não volta' end);
    if v_eq.consumivel then update public.equipamentos set quantidade_total = quantidade_total - v_qtd where id = v_eq.id; end if;
  end loop;
  for v_it in select * from jsonb_array_elements(p_combos) loop
    v_cq := (v_it->>'quantidade')::int;
    select * into v_combo from public.equipamento_combos where id = (v_it->>'combo')::uuid;
    select coalesce(sum(e.aluguel_centavos * ci.quantidade), 0) into v_soma from public.equipamento_combo_itens ci join public.equipamentos e on e.id = ci.equipamento_id where ci.combo_id = v_combo.id;
    v_resto := v_combo.preco_centavos * v_cq;
    for r in select ci.equipamento_id, ci.quantidade, e.aluguel_centavos, e.consumivel, count(*) over () n, row_number() over (order by e.aluguel_centavos desc, e.nome) pos
             from public.equipamento_combo_itens ci join public.equipamentos e on e.id = ci.equipamento_id where ci.combo_id = v_combo.id loop
      v_qtd := r.quantidade * v_cq;
      v_val := case when r.pos = r.n then v_resto
                    when v_soma > 0 then round(v_combo.preco_centavos * v_cq * (r.aluguel_centavos * r.quantidade)::numeric / v_soma)::int
                    else round(v_combo.preco_centavos * v_cq::numeric / r.n)::int end;
      v_val := least(v_val, v_resto); v_resto := v_resto - v_val;
      insert into public.emprestimos (campo_id, evento_id, equipamento_id, participante_nome, quantidade, valor_centavos, retirado_por, locacao_id, cliente_id, ingresso_id,
        devolvido_em, devolvido_por, observacao)
      values (p_campo, p_evento, r.equipamento_id, v_nome, v_qtd, v_val, (select auth.uid()), v_loc.id, p_cliente, v_ingresso,
        case when r.consumivel then now() end, case when r.consumivel then (select auth.uid()) end,
        'Combo: ' || v_combo.nome || case when r.consumivel then ' · consumível, não volta' else '' end);
      if r.consumivel then update public.equipamentos set quantidade_total = quantidade_total - v_qtd where id = r.equipamento_id; end if;
    end loop;
  end loop;

  perform public.notificar(p_cliente, 'sistema', 'Aluguel reservado',
    'Você reservou ' || (select string_agg(m.quantidade || 'x ' || e.nome, ', ') from public.emprestimos m join public.equipamentos e on e.id = m.equipamento_id where m.locacao_id = v_loc.id)
    || case when p_pagamento = 'online' then '. Pague online em Meus aluguéis e retire na loja do campo.' else '. Pague e retire na loja do campo.' end, '#/alugueis');
  return v_loc;
end $fn$;
revoke all on function public.reservar_aluguel(uuid, jsonb, jsonb, uuid, text, text) from public, anon;
grant execute on function public.reservar_aluguel(uuid, jsonb, jsonb, uuid, text, text) to authenticated;

-- Retirada: a equipe libera o equipamento e marca quando volta (pode registrar o pagamento na mesma hora)
create or replace function public.liberar_locacao(p_locacao uuid, p_devolucao timestamptz, p_forma public.forma_pagamento default null)
returns public.locacoes language plpgsql security definer set search_path = '' as $$
declare v public.locacoes;
begin
  select * into v from public.locacoes where id = p_locacao for update;
  if not found then raise exception 'Aluguel não encontrado.'; end if;
  if not (public.tem_permissao('estoque.gerenciar', v.campo_id) or (v.evento_id is not null and public.pode_ler_qr(v.evento_id))) then raise exception 'Sem permissão.'; end if;
  if v.status = 'cancelado' then raise exception 'Esta reserva foi cancelada.'; end if;
  if v.status = 'liberado' then raise exception 'Este equipamento já foi liberado.'; end if;
  if p_devolucao is null then raise exception 'Marque a data da devolução.'; end if;
  if p_devolucao < now() - interval '1 hour' then raise exception 'A devolução precisa ser depois de agora.'; end if;
  update public.locacoes set status = 'liberado', liberado_em = now(), liberado_por = (select auth.uid()), devolucao_prevista = p_devolucao,
    pago = case when not pago and p_forma is not null then true else pago end,
    forma_pagamento = case when not pago and p_forma is not null then p_forma else forma_pagamento end,
    pago_em = case when not pago and p_forma is not null then now() else pago_em end,
    recebido_por = case when not pago and p_forma is not null then (select auth.uid()) else recebido_por end
  where id = p_locacao returning * into v;
  perform public.notificar(v.cliente_id, 'sistema', 'Equipamento liberado',
    'Seu aluguel foi liberado. Devolva até ' || to_char(p_devolucao at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '. Ele fica sob sua responsabilidade até a devolução.', '#/alugueis');
  return v;
end $$;
revoke all on function public.liberar_locacao(uuid, timestamptz, public.forma_pagamento) from public, anon;
grant execute on function public.liberar_locacao(uuid, timestamptz, public.forma_pagamento) to authenticated;

-- Cancelar reserva: o próprio operador (antes de pagar e de retirar) ou a equipe. O estoque volta.
create or replace function public.cancelar_reserva(p_locacao uuid)
returns public.locacoes language plpgsql security definer set search_path = '' as $$
declare v public.locacoes; v_equipe boolean;
begin
  select * into v from public.locacoes where id = p_locacao for update;
  if not found then raise exception 'Aluguel não encontrado.'; end if;
  v_equipe := public.tem_permissao('estoque.gerenciar', v.campo_id) or (v.evento_id is not null and public.pode_ler_qr(v.evento_id));
  if not (v_equipe or v.cliente_id = (select auth.uid())) then raise exception 'Sem permissão.'; end if;
  if v.status <> 'reservado' then raise exception 'Só dá para cancelar antes da retirada.'; end if;
  if v.pago and not v_equipe then raise exception 'Este aluguel já foi pago. Fale com a loja do campo para cancelar.'; end if;
  update public.equipamentos e set quantidade_total = e.quantidade_total + m.q
    from (select equipamento_id, sum(quantidade) q from public.emprestimos x join public.equipamentos y on y.id = x.equipamento_id
          where x.locacao_id = p_locacao and y.consumivel group by equipamento_id) m where e.id = m.equipamento_id;
  update public.emprestimos set devolvido_em = now(), devolvido_por = (select auth.uid()),
    observacao = trim(coalesce(observacao, '') || ' · Reserva cancelada') where locacao_id = p_locacao and devolvido_em is null;
  update public.emprestimos set observacao = trim(coalesce(observacao, '') || ' · Reserva cancelada') where locacao_id = p_locacao and coalesce(observacao, '') not like '%Reserva cancelada%';
  update public.locacoes set status = 'cancelado', cancelado_em = now(), devolvido_em = coalesce(devolvido_em, now()) where id = p_locacao returning * into v;
  update public.locacao_cobrancas set status = 'cancelado' where locacao_id = p_locacao and status = 'pendente';
  if v_equipe and v.cliente_id <> (select auth.uid()) then
    perform public.notificar(v.cliente_id, 'sistema', 'Reserva de aluguel cancelada', 'A loja do campo cancelou sua reserva de equipamentos.', '#/alugueis');
  end if;
  return v;
end $$;
revoke all on function public.cancelar_reserva(uuid) from public, anon;
grant execute on function public.cancelar_reserva(uuid) to authenticated;

-- Pago pelo Asaas (chamado só pela função do servidor)
create or replace function public.confirmar_locacao_asaas(p_locacao uuid, p_metodo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.locacoes set pago = true, forma_pagamento = (case when p_metodo in ('credito', 'debito') then p_metodo else 'pix' end)::public.forma_pagamento, pago_em = now()
  where id = p_locacao and not pago;
end $$;
revoke all on function public.confirmar_locacao_asaas(uuid, text) from public, anon, authenticated;
grant execute on function public.confirmar_locacao_asaas(uuid, text) to service_role;

-- Quem cuida do estoque liga ou desliga o aluguel pelo site
create or replace function public.definir_aluguel_pelo_site(p_campo uuid, p_ligado boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not (public.tem_permissao('estoque.gerenciar', p_campo) or public.is_admin()) then raise exception 'Sem permissão.'; end if;
  update public.campos set aluguel_pelo_site = coalesce(p_ligado, false) where id = p_campo;
  return coalesce(p_ligado, false);
end $$;
revoke all on function public.definir_aluguel_pelo_site(uuid, boolean) from public, anon;
grant execute on function public.definir_aluguel_pelo_site(uuid, boolean) to authenticated;
