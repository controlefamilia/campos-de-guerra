-- Loja de aluguel de equipamentos (com ou sem jogo, para operador cadastrado, pago na hora ou a receber)
-- e número de identificação dos usuários (NOME#12345) com busca por nome, usuário, email ou número.

/* ---------- Número de identificação ---------- */
alter table public.profiles add column if not exists codigo integer;
create or replace function public.novo_codigo_usuario() returns integer language plpgsql volatile set search_path = '' as $$
declare v int;
begin
  loop
    v := 10000 + floor(random() * 90000)::int;
    exit when not exists (select 1 from public.profiles where codigo = v);
  end loop;
  return v;
end $$;
update public.profiles set codigo = public.novo_codigo_usuario() where codigo is null;
alter table public.profiles alter column codigo set default public.novo_codigo_usuario();
alter table public.profiles alter column codigo set not null;
create unique index if not exists profiles_codigo_uk on public.profiles (codigo);
-- ninguém troca o próprio número
create or replace function public.codigo_imutavel() returns trigger language plpgsql set search_path = '' as $$
begin new.codigo := old.codigo; return new; end $$;
drop trigger if exists profiles_codigo_imutavel on public.profiles;
create trigger profiles_codigo_imutavel before update of codigo on public.profiles for each row execute function public.codigo_imutavel();

-- Busca de pessoas: nome, usuário, email ou número (#12345). Equipe de campo e admin acham qualquer cadastro;
-- os demais só acham perfis públicos e nunca pelo email.
create or replace function public.buscar_pessoas(p_termo text, p_limite int default 12)
returns table (id uuid, nome text, usuario text, codigo int, avatar_path text, cidade text, uf text, email text)
language plpgsql stable security definer set search_path = '' as $$
declare
  t text := lower(trim(coalesce(p_termo, '')));
  num int;
  equipe boolean := public.is_admin() or exists (select 1 from public.permissoes pm where pm.user_id = (select auth.uid()));
begin
  if (select auth.uid()) is null then raise exception 'Entre na sua conta para buscar.'; end if;
  t := regexp_replace(t, '^@', '');
  if length(t) < 2 then return; end if;
  num := nullif(substring(t from '#?(\d{4,6})$'), '')::int;
  return query
    select p.id, p.nome, p.usuario, p.codigo,
           case when equipe or p.mostrar_foto then p.avatar_path end,
           case when equipe or p.mostrar_cidade then p.cidade end,
           case when equipe or p.mostrar_cidade then p.uf end,
           case when equipe then p.email end
    from public.profiles p
    where not coalesce(p.perfil_suspenso, false)
      and (equipe or p.perfil_publico or p.id = (select auth.uid()))
      and (
        (num is not null and p.codigo = num)
        or lower(p.nome) like '%' || split_part(t, '#', 1) || '%'
        or lower(coalesce(p.usuario, '')) like '%' || split_part(t, '#', 1) || '%'
        or lower(coalesce(p.nickname, '')) like '%' || split_part(t, '#', 1) || '%'
        or (equipe and lower(p.email) = t)
      )
      and (num is null or p.codigo = num or position('#' in t) = 0)
    order by (num is not null and p.codigo = num) desc, (lower(p.email) = t) desc,
             (lower(coalesce(p.usuario, '')) = t) desc, (lower(p.nome) like t || '%') desc, p.nome
    limit least(greatest(coalesce(p_limite, 12), 1), 30);
end $$;
revoke all on function public.buscar_pessoas(text, int) from public, anon;
grant execute on function public.buscar_pessoas(text, int) to authenticated;

/* ---------- Loja de aluguel ---------- */
alter table public.equipamentos add column if not exists descricao text;
alter table public.emprestimos alter column evento_id drop not null;

create table if not exists public.locacoes (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos(id) on delete cascade,
  evento_id uuid references public.eventos(id) on delete set null,
  cliente_id uuid not null references public.profiles(id) on delete restrict,
  subtotal_centavos integer not null check (subtotal_centavos >= 0),
  desconto_centavos integer not null default 0 check (desconto_centavos >= 0),
  total_centavos integer not null check (total_centavos >= 0),
  pago boolean not null default false,
  forma_pagamento public.forma_pagamento,
  pago_em timestamptz,
  recebido_por uuid references public.profiles(id) on delete set null,
  criado_por uuid references public.profiles(id) on delete set null,
  observacao text,
  devolvido_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists locacoes_campo_idx on public.locacoes (campo_id, created_at desc);
create index if not exists locacoes_cliente_idx on public.locacoes (cliente_id);
create index if not exists locacoes_evento_idx on public.locacoes (evento_id);
create index if not exists locacoes_recebido_por_idx on public.locacoes (recebido_por);
create index if not exists locacoes_criado_por_idx on public.locacoes (criado_por);
alter table public.locacoes enable row level security;
drop policy if exists locacoes_select on public.locacoes;
create policy locacoes_select on public.locacoes for select to authenticated
  using (cliente_id = (select auth.uid()) or public.tem_permissao('estoque.gerenciar', campo_id) or public.pode_ver_financeiro(campo_id) or public.is_admin());
revoke all on public.locacoes from anon, authenticated;
grant select on public.locacoes to authenticated;

alter table public.emprestimos add column if not exists locacao_id uuid references public.locacoes(id) on delete cascade;
alter table public.emprestimos add column if not exists cliente_id uuid references public.profiles(id) on delete set null;
create index if not exists emprestimos_locacao_idx on public.emprestimos (locacao_id);
create index if not exists emprestimos_cliente_idx on public.emprestimos (cliente_id);
-- o operador vê o que está no nome dele
drop policy if exists emprestimos_select_cliente on public.emprestimos;
create policy emprestimos_select_cliente on public.emprestimos for select to authenticated using (cliente_id = (select auth.uid()));

-- Alugar: vários itens em nome de um operador cadastrado, com ou sem jogo, desconto, pago na hora ou a receber
create or replace function public.alugar_equipamentos(p_campo uuid, p_cliente uuid, p_itens jsonb, p_evento uuid default null,
  p_desconto_centavos integer default 0, p_pago boolean default false, p_forma public.forma_pagamento default null, p_obs text default null)
returns public.locacoes language plpgsql security definer set search_path = '' as $$
declare
  v_loc public.locacoes; v_eq public.equipamentos; v_it jsonb; v_qtd int; v_fora int; v_sub int := 0; v_nome text;
begin
  if not (public.tem_permissao('estoque.gerenciar', p_campo) or (p_evento is not null and public.pode_ler_qr(p_evento))) then
    raise exception 'Sem permissão para alugar equipamentos neste campo.';
  end if;
  if p_evento is not null and public.campo_do_evento(p_evento) is distinct from p_campo then raise exception 'Este jogo é de outro campo.'; end if;
  select nome into v_nome from public.profiles where id = p_cliente;
  if v_nome is null then raise exception 'Escolha um operador cadastrado no site.'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'Escolha ao menos um equipamento.'; end if;
  if public.bloqueio_no_campo(p_cliente, p_campo) is not null then raise exception 'Este operador está bloqueado neste campo.'; end if;
  -- confere estoque e soma
  for v_it in select * from jsonb_array_elements(p_itens) loop
    v_qtd := (v_it->>'quantidade')::int;
    if v_qtd is null or v_qtd < 1 then raise exception 'Quantidade inválida.'; end if;
    select * into v_eq from public.equipamentos where id = (v_it->>'equipamento')::uuid and campo_id = p_campo and ativo for update;
    if not found then raise exception 'Equipamento não encontrado neste campo.'; end if;
    select coalesce(sum(quantidade), 0) into v_fora from public.emprestimos where equipamento_id = v_eq.id and devolvido_em is null;
    if v_fora + v_qtd > v_eq.quantidade_total then
      raise exception 'Estoque insuficiente de %: disponível %.', v_eq.nome, greatest(v_eq.quantidade_total - v_fora, 0);
    end if;
    v_sub := v_sub + v_eq.aluguel_centavos * v_qtd;
  end loop;
  if coalesce(p_desconto_centavos, 0) < 0 or coalesce(p_desconto_centavos, 0) > v_sub then raise exception 'Desconto maior que o valor do aluguel.'; end if;
  if p_pago and v_sub - coalesce(p_desconto_centavos, 0) > 0 and p_forma is null then raise exception 'Informe a forma de pagamento.'; end if;
  insert into public.locacoes (campo_id, evento_id, cliente_id, subtotal_centavos, desconto_centavos, total_centavos, pago, forma_pagamento, pago_em, recebido_por, criado_por, observacao)
  values (p_campo, p_evento, p_cliente, v_sub, coalesce(p_desconto_centavos, 0), v_sub - coalesce(p_desconto_centavos, 0), coalesce(p_pago, false),
          case when p_pago then p_forma end, case when p_pago then now() end, case when p_pago then (select auth.uid()) end,
          (select auth.uid()), nullif(trim(coalesce(p_obs, '')), ''))
  returning * into v_loc;
  for v_it in select * from jsonb_array_elements(p_itens) loop
    select * into v_eq from public.equipamentos where id = (v_it->>'equipamento')::uuid;
    insert into public.emprestimos (campo_id, evento_id, equipamento_id, participante_nome, quantidade, valor_centavos, forma_pagamento, retirado_por, locacao_id, cliente_id,
      ingresso_id)
    values (p_campo, p_evento, v_eq.id, v_nome, (v_it->>'quantidade')::int, v_eq.aluguel_centavos * (v_it->>'quantidade')::int, null, (select auth.uid()), v_loc.id, p_cliente,
      case when p_evento is not null then (select i.id from public.ingressos i where i.evento_id = p_evento and i.cliente_id = p_cliente and i.status in ('pago', 'utilizado') order by i.created_at limit 1) end);
  end loop;
  perform public.notificar(p_cliente, 'sistema', 'Equipamentos no seu nome',
    'Você alugou ' || (select string_agg(m.quantidade || 'x ' || e.nome, ', ') from public.emprestimos m join public.equipamentos e on e.id = m.equipamento_id where m.locacao_id = v_loc.id)
    || '. Eles ficam sob sua responsabilidade até a devolução.', '#/alugueis');
  return v_loc;
end $$;
revoke all on function public.alugar_equipamentos(uuid, uuid, jsonb, uuid, integer, boolean, public.forma_pagamento, text) from public, anon;
grant execute on function public.alugar_equipamentos(uuid, uuid, jsonb, uuid, integer, boolean, public.forma_pagamento, text) to authenticated;

-- Receber depois
create or replace function public.receber_locacao(p_locacao uuid, p_forma public.forma_pagamento) returns public.locacoes
language plpgsql security definer set search_path = '' as $$
declare v public.locacoes;
begin
  select * into v from public.locacoes where id = p_locacao for update;
  if not found then raise exception 'Aluguel não encontrado.'; end if;
  if not public.tem_permissao('estoque.gerenciar', v.campo_id) then raise exception 'Sem permissão.'; end if;
  if v.pago then raise exception 'Este aluguel já está pago.'; end if;
  if p_forma is null then raise exception 'Informe a forma de pagamento.'; end if;
  update public.locacoes set pago = true, forma_pagamento = p_forma, pago_em = now(), recebido_por = (select auth.uid()) where id = p_locacao returning * into v;
  return v;
end $$;
revoke all on function public.receber_locacao(uuid, public.forma_pagamento) from public, anon;
grant execute on function public.receber_locacao(uuid, public.forma_pagamento) to authenticated;

-- Devolver tudo de uma locação
create or replace function public.devolver_locacao(p_locacao uuid) returns public.locacoes
language plpgsql security definer set search_path = '' as $$
declare v public.locacoes;
begin
  select * into v from public.locacoes where id = p_locacao for update;
  if not found then raise exception 'Aluguel não encontrado.'; end if;
  if not (public.tem_permissao('estoque.gerenciar', v.campo_id) or (v.evento_id is not null and public.pode_ler_qr(v.evento_id))) then raise exception 'Sem permissão.'; end if;
  update public.emprestimos set devolvido_em = now(), devolvido_por = (select auth.uid()) where locacao_id = p_locacao and devolvido_em is null;
  update public.locacoes set devolvido_em = now() where id = p_locacao returning * into v;
  return v;
end $$;
revoke all on function public.devolver_locacao(uuid) from public, anon;
grant execute on function public.devolver_locacao(uuid) to authenticated;

-- devolução de item avulso de locação continua pela portaria do jogo; sem jogo, pelo dono
create or replace function public.devolver_equipamento(p_emprestimo uuid, p_obs text default null) returns public.emprestimos
language plpgsql security definer set search_path = '' as $$
declare v_row public.emprestimos;
begin
  select * into v_row from public.emprestimos where id = p_emprestimo for update;
  if not found then raise exception 'Empréstimo não encontrado.'; end if;
  if not ((v_row.evento_id is not null and public.pode_ler_qr(v_row.evento_id)) or public.tem_permissao('estoque.gerenciar', v_row.campo_id)) then raise exception 'Sem permissão.'; end if;
  if v_row.devolvido_em is not null then raise exception 'Este equipamento já foi devolvido.'; end if;
  update public.emprestimos set devolvido_em = now(), devolvido_por = (select auth.uid()),
    observacao = coalesce(nullif(trim(coalesce(p_obs, '')), ''), observacao)
  where id = p_emprestimo returning * into v_row;
  if v_row.locacao_id is not null and not exists (select 1 from public.emprestimos where locacao_id = v_row.locacao_id and devolvido_em is null) then
    update public.locacoes set devolvido_em = now() where id = v_row.locacao_id;
  end if;
  return v_row;
end $$;

-- Financeiro: portaria antiga (por item) + loja (por locação, com desconto). Pago entra como recebido; a receber como pendente.
drop function if exists public.financeiro_alugueis(uuid);
create or replace function public.financeiro_alugueis(p_campo uuid default null)
returns table (campo_id uuid, evento_id uuid, titulo text, forma text, dia date, qtd integer, total bigint, pago boolean)
language sql stable security definer set search_path = '' as $$
  with base as (
    select m.campo_id, m.evento_id, m.forma_pagamento::text forma, (m.retirado_em at time zone 'America/Sao_Paulo')::date dia, m.quantidade qtd, m.valor_centavos::bigint total, true pago
    from public.emprestimos m where m.locacao_id is null and m.valor_centavos > 0
    union all
    select l.campo_id, l.evento_id, l.forma_pagamento::text, (coalesce(l.pago_em, l.created_at) at time zone 'America/Sao_Paulo')::date,
           (select coalesce(sum(quantidade), 0)::int from public.emprestimos where locacao_id = l.id), l.total_centavos::bigint, l.pago
    from public.locacoes l where l.total_centavos > 0
  )
  select b.campo_id, b.evento_id, coalesce(e.titulo, 'Aluguel sem jogo'), b.forma, b.dia, sum(b.qtd)::integer, sum(b.total)::bigint, b.pago
  from base b join public.campos c on c.id = b.campo_id left join public.eventos e on e.id = b.evento_id
  where ((p_campo is null and public.is_admin() and c.financeiro_visivel_plataforma)
      or (p_campo is not null and b.campo_id = p_campo and public.pode_ver_financeiro(p_campo)))
  group by 1, 2, 3, 4, 5, 8;
$$;
revoke all on function public.financeiro_alugueis(uuid) from public, anon;
grant execute on function public.financeiro_alugueis(uuid) to authenticated;
notify pgrst, 'reload schema';
