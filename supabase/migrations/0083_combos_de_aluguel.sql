-- Loja de aluguel: combos montados pelo Comando (ex.: réplica + munição + capacete + luva + roupa, por um preço fechado)
-- e itens consumíveis (munição, gás, BBs): saem do estoque e não precisam de devolução.

alter table public.equipamentos add column if not exists consumivel boolean not null default false;
alter table public.locacoes add column if not exists combos jsonb not null default '[]'::jsonb;

create table if not exists public.equipamento_combos (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 2 and 80),
  descricao text check (descricao is null or char_length(descricao) <= 400),
  preco_centavos int not null default 0 check (preco_centavos >= 0),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.equipamento_combo_itens (
  combo_id uuid not null references public.equipamento_combos(id) on delete cascade,
  equipamento_id uuid not null references public.equipamentos(id) on delete cascade,
  quantidade int not null default 1 check (quantidade between 1 and 999),
  primary key (combo_id, equipamento_id)
);
create index if not exists equipamento_combos_campo on public.equipamento_combos (campo_id);

alter table public.equipamento_combos enable row level security;
alter table public.equipamento_combo_itens enable row level security;
create policy combos_ver on public.equipamento_combos for select using (public.tem_acesso_campo(campo_id));
create policy combos_criar on public.equipamento_combos for insert with check (public.tem_permissao('estoque.gerenciar', campo_id));
create policy combos_mudar on public.equipamento_combos for update using (public.tem_permissao('estoque.gerenciar', campo_id)) with check (public.tem_permissao('estoque.gerenciar', campo_id));
create policy combos_apagar on public.equipamento_combos for delete using (public.tem_permissao('estoque.gerenciar', campo_id));
create policy combo_itens_ver on public.equipamento_combo_itens for select
  using (exists (select 1 from public.equipamento_combos c where c.id = combo_id and public.tem_acesso_campo(c.campo_id)));
create policy combo_itens_mudar on public.equipamento_combo_itens for all
  using (exists (select 1 from public.equipamento_combos c where c.id = combo_id and public.tem_permissao('estoque.gerenciar', c.campo_id)))
  with check (exists (select 1 from public.equipamento_combos c join public.equipamentos e on e.id = equipamento_id and e.campo_id = c.campo_id
                      where c.id = combo_id and public.tem_permissao('estoque.gerenciar', c.campo_id)));
grant select, insert, update, delete on public.equipamento_combos, public.equipamento_combo_itens to authenticated;

-- Salva o combo inteiro de uma vez (nome, preço e itens)
create or replace function public.salvar_combo(p_campo uuid, p_combo uuid, p_nome text, p_descricao text, p_preco_centavos int, p_itens jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_combo; v_it jsonb;
begin
  if not (public.tem_permissao('estoque.gerenciar', p_campo) or public.is_admin()) then raise exception 'Sem permissão para montar combos neste campo.'; end if;
  if char_length(btrim(coalesce(p_nome, ''))) < 2 then raise exception 'Dê um nome ao combo.'; end if;
  if coalesce(p_preco_centavos, -1) < 0 then raise exception 'Preço do combo inválido.'; end if;
  if jsonb_typeof(p_itens) <> 'array' or (select count(*) from jsonb_array_elements(p_itens) x where (x->>'quantidade')::int > 0) < 2 then
    raise exception 'Um combo precisa de pelo menos 2 equipamentos.'; end if;
  if v_id is null then
    insert into public.equipamento_combos (campo_id, nome, descricao, preco_centavos) values (p_campo, btrim(p_nome), nullif(btrim(coalesce(p_descricao, '')), ''), p_preco_centavos) returning id into v_id;
  else
    update public.equipamento_combos set nome = btrim(p_nome), descricao = nullif(btrim(coalesce(p_descricao, '')), ''), preco_centavos = p_preco_centavos
      where id = v_id and campo_id = p_campo;
    if not found then raise exception 'Combo não encontrado.'; end if;
    delete from public.equipamento_combo_itens where combo_id = v_id;
  end if;
  for v_it in select * from jsonb_array_elements(p_itens) loop
    if coalesce((v_it->>'quantidade')::int, 0) > 0 then
      if not exists (select 1 from public.equipamentos where id = (v_it->>'equipamento')::uuid and campo_id = p_campo) then raise exception 'Equipamento de outro campo.'; end if;
      insert into public.equipamento_combo_itens (combo_id, equipamento_id, quantidade) values (v_id, (v_it->>'equipamento')::uuid, (v_it->>'quantidade')::int);
    end if;
  end loop;
  return v_id;
end $$;
revoke all on function public.salvar_combo(uuid, uuid, text, text, int, jsonb) from public, anon;
grant execute on function public.salvar_combo(uuid, uuid, text, text, int, jsonb) to authenticated;

-- Aluguel com itens soltos e combos. Consumível: sai do estoque e já fica como entregue (não volta).
drop function if exists public.alugar_equipamentos(uuid, uuid, jsonb, uuid, integer, boolean, public.forma_pagamento, text);
create or replace function public.alugar_equipamentos(p_campo uuid, p_cliente uuid, p_itens jsonb, p_evento uuid default null, p_desconto_centavos integer default 0,
  p_pago boolean default false, p_forma public.forma_pagamento default null, p_obs text default null, p_combos jsonb default '[]'::jsonb)
returns public.locacoes language plpgsql security definer set search_path = '' as $$
declare
  v_loc public.locacoes; v_eq public.equipamentos; v_it jsonb; v_qtd int; v_fora int; v_sub int := 0; v_nome text; v_ingresso uuid;
  v_precisa jsonb := '{}'::jsonb; k text; v_combo public.equipamento_combos; v_cq int; v_combos jsonb := '[]'::jsonb;
  v_soma int; v_resto int; v_val int; r record; v_emp uuid;
begin
  if not (public.tem_permissao('estoque.gerenciar', p_campo) or (p_evento is not null and public.pode_ler_qr(p_evento))) then
    raise exception 'Sem permissão para alugar equipamentos neste campo.';
  end if;
  if p_evento is not null and public.campo_do_evento(p_evento) is distinct from p_campo then raise exception 'Este jogo é de outro campo.'; end if;
  select nome into v_nome from public.profiles where id = p_cliente;
  if v_nome is null then raise exception 'Escolha um operador cadastrado no site.'; end if;
  p_itens := coalesce(p_itens, '[]'::jsonb); p_combos := coalesce(p_combos, '[]'::jsonb);
  if jsonb_typeof(p_itens) <> 'array' or jsonb_typeof(p_combos) <> 'array' or jsonb_array_length(p_itens) + jsonb_array_length(p_combos) = 0 then
    raise exception 'Escolha ao menos um equipamento ou combo.'; end if;
  if public.bloqueio_no_campo(p_cliente, p_campo) is not null then raise exception 'Este operador está bloqueado neste campo.'; end if;

  -- Soma o que sai do estoque (itens soltos + itens dos combos) e o subtotal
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
    for r in select ci.equipamento_id, ci.quantidade from public.equipamento_combo_itens ci join public.equipamentos e on e.id = ci.equipamento_id where ci.combo_id = v_combo.id loop
      v_precisa := jsonb_set(v_precisa, array[r.equipamento_id::text], to_jsonb(coalesce((v_precisa->>r.equipamento_id::text)::int, 0) + r.quantidade * v_cq));
    end loop;
    v_sub := v_sub + v_combo.preco_centavos * v_cq;
    v_combos := v_combos || jsonb_build_object('id', v_combo.id, 'nome', v_combo.nome, 'quantidade', v_cq, 'preco_centavos', v_combo.preco_centavos);
  end loop;
  -- Confere o estoque de tudo junto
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

  insert into public.locacoes (campo_id, evento_id, cliente_id, subtotal_centavos, desconto_centavos, total_centavos, pago, forma_pagamento, pago_em, recebido_por, criado_por, observacao, combos)
  values (p_campo, p_evento, p_cliente, v_sub, coalesce(p_desconto_centavos, 0), v_sub - coalesce(p_desconto_centavos, 0), coalesce(p_pago, false),
          case when p_pago then p_forma end, case when p_pago then now() end, case when p_pago then (select auth.uid()) end,
          (select auth.uid()), nullif(trim(coalesce(p_obs, '')), ''), v_combos)
  returning * into v_loc;
  if p_evento is not null then
    select i.id into v_ingresso from public.ingressos i where i.evento_id = p_evento and i.cliente_id = p_cliente and i.status in ('pago', 'utilizado') order by i.created_at limit 1;
  end if;

  -- Itens soltos
  for v_it in select * from jsonb_array_elements(p_itens) loop
    select * into v_eq from public.equipamentos where id = (v_it->>'equipamento')::uuid;
    v_qtd := (v_it->>'quantidade')::int;
    insert into public.emprestimos (campo_id, evento_id, equipamento_id, participante_nome, quantidade, valor_centavos, retirado_por, locacao_id, cliente_id, ingresso_id,
      devolvido_em, devolvido_por, observacao)
    values (p_campo, p_evento, v_eq.id, v_nome, v_qtd, v_eq.aluguel_centavos * v_qtd, (select auth.uid()), v_loc.id, p_cliente, v_ingresso,
      case when v_eq.consumivel then now() end, case when v_eq.consumivel then (select auth.uid()) end, case when v_eq.consumivel then 'Consumível: não volta' end);
    if v_eq.consumivel then update public.equipamentos set quantidade_total = quantidade_total - v_qtd where id = v_eq.id; end if;
  end loop;
  -- Itens dos combos: o preço do combo é dividido entre os itens na proporção do preço de cada um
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

  -- Só consumíveis: o aluguel já nasce entregue
  if not exists (select 1 from public.emprestimos where locacao_id = v_loc.id and devolvido_em is null) then
    update public.locacoes set devolvido_em = now() where id = v_loc.id returning * into v_loc;
  end if;
  perform public.notificar(p_cliente, 'sistema', 'Equipamentos no seu nome',
    'Você alugou ' || (select string_agg(m.quantidade || 'x ' || e.nome, ', ') from public.emprestimos m join public.equipamentos e on e.id = m.equipamento_id where m.locacao_id = v_loc.id)
    || '. Eles ficam sob sua responsabilidade até a devolução.', '#/alugueis');
  return v_loc;
end $$;
revoke all on function public.alugar_equipamentos(uuid, uuid, jsonb, uuid, integer, boolean, public.forma_pagamento, text, jsonb) from public, anon;
grant execute on function public.alugar_equipamentos(uuid, uuid, jsonb, uuid, integer, boolean, public.forma_pagamento, text, jsonb) to authenticated;

