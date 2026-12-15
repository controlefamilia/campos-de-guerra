-- Planos: Comando por R$ 349,90/mês com 6 usuários (Comando ou equipe), usuário extra por R$ 29,90
-- (todo mês ou só por 1 mês) e plano Campeonato ou Evento (R$ 2.500,00, pagamento único, 4 meses, 20 usuários).
-- Tudo cobrado pelo Asaas, no mesmo fluxo das assinaturas.

-- 1) Planos: novos públicos e colunas
alter table public.planos_venda drop constraint if exists planos_venda_publico_check;
alter table public.planos_venda add constraint planos_venda_publico_check check (publico in ('comando', 'loja', 'patrocinio', 'evento', 'adicional'));
alter table public.planos_venda add column if not exists usuarios_inclusos integer check (usuarios_inclusos is null or usuarios_inclusos between 1 and 500);
alter table public.planos_venda add column if not exists cobranca text not null default 'recorrente' check (cobranca in ('recorrente', 'unica', 'ambas'));
alter table public.planos_venda add column if not exists meses_validade integer check (meses_validade is null or meses_validade between 1 and 24);

update public.planos_venda set preco_mensal_centavos = 34990, usuarios_inclusos = 6 where codigo = 'comando';

insert into public.planos_venda (codigo, publico, nome, subtitulo, preco_mensal_centavos, meses_gratis_anual, destaque, ordem, cobranca, meses_validade, usuarios_inclusos, beneficios)
values ('evento', 'evento', 'Campeonato ou Evento', 'Para usar o sistema em um campeonato ou evento', 250000, 0, true, 1, 'unica', 4, 20, array[
  'Login de Comando com até 20 usuários (Comando ou equipe)',
  'Todas as funcionalidades do site por 4 meses',
  'Suporte exclusivo para o evento',
  'Acompanhamento presencial na portaria no dia do evento',
  'Ao vivo do evento funcionando no dia: placar, tempo e mapa para exibir na TV ou projetor do próprio evento',
  'Venda de ingressos online com lotes, lista de espera e QR Code',
  'Financeiro do evento: entradas, saídas e relatórios'])
on conflict (codigo) do nothing;

insert into public.planos_venda (codigo, publico, nome, subtitulo, preco_mensal_centavos, meses_gratis_anual, destaque, ordem, cobranca, meses_validade, usuarios_inclusos, beneficios)
values ('usuario_extra', 'adicional', 'Usuário extra', 'Mais um login para o Comando ou a equipe', 2990, 0, false, 1, 'ambas', 1, 1, array[
  'Fixo todo mês, junto com o plano', 'Ou só por 1 mês, para cobrir um evento no campo'])
on conflict (codigo) do nothing;

-- 2) Assinaturas: pagamento único e quantidade (usuários extras)
alter table public.assinaturas drop constraint if exists assinaturas_ciclo_check;
alter table public.assinaturas add constraint assinaturas_ciclo_check check (ciclo in ('mensal', 'anual', 'unico'));
alter table public.assinaturas add column if not exists quantidade integer not null default 1 check (quantidade between 1 and 50);

-- 3) Cobrança vinda do Asaas: categoria certa para os novos planos
create or replace function public.assinatura_cobranca(p_assinatura_asaas text, p_pagamento_id text, p_valor numeric, p_vencimento date, p_invoice text, p_boleto text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.assinaturas; v_id uuid; p public.planos_venda;
begin
  select * into a from public.assinaturas where asaas_assinatura_id = p_assinatura_asaas;
  if not found then return null; end if;
  select id into v_id from public.asaas_cobrancas where asaas_pagamento_id = p_pagamento_id;
  if v_id is not null then return v_id; end if;
  select * into p from public.planos_venda where codigo = a.plano_codigo;
  insert into public.asaas_cobrancas (origem, assinatura_id, categoria, descricao, valor_centavos, vencimento, cliente_nome, cliente_documento, cliente_email, cliente_telefone,
    asaas_cliente_id, asaas_pagamento_id, invoice_url, boleto_url, ambiente)
  values ('assinatura', a.id, case when p.publico in ('comando', 'evento', 'adicional') then 'mensalidade' else 'loja' end,
    case when p.publico = 'adicional' then a.quantidade || ' usuário' || case when a.quantidade > 1 then 's extras' else ' extra' end || ' · ' || to_char(p_vencimento, 'MM/YYYY')
         else 'Plano ' || coalesce(p.nome, a.plano_codigo) || ' · ' || case a.ciclo when 'anual' then 'anual ' || to_char(p_vencimento, 'YYYY') else to_char(p_vencimento, 'MM/YYYY') end end,
    round(p_valor * 100)::integer, p_vencimento, a.cliente_nome, a.cliente_documento, a.cliente_email, a.cliente_telefone, a.asaas_cliente_id, p_pagamento_id, p_invoice, p_boleto, a.ambiente)
  returning id into v_id;
  return v_id;
end $$;

-- Pagamento único (evento ou usuário extra por 1 mês): a cobrança é ligada direto à assinatura
create or replace function public.assinatura_cobranca_unica(p_assinatura uuid, p_pagamento_id text, p_valor numeric, p_vencimento date, p_invoice text, p_boleto text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.assinaturas; v_id uuid; p public.planos_venda;
begin
  select * into a from public.assinaturas where id = p_assinatura;
  if not found then return null; end if;
  select id into v_id from public.asaas_cobrancas where asaas_pagamento_id = p_pagamento_id;
  if v_id is not null then return v_id; end if;
  select * into p from public.planos_venda where codigo = a.plano_codigo;
  insert into public.asaas_cobrancas (origem, assinatura_id, categoria, descricao, valor_centavos, vencimento, cliente_nome, cliente_documento, cliente_email, cliente_telefone,
    asaas_cliente_id, asaas_pagamento_id, invoice_url, boleto_url, ambiente)
  values ('assinatura', a.id, 'mensalidade',
    case when p.publico = 'adicional' then a.quantidade || ' usuário' || case when a.quantidade > 1 then 's extras' else ' extra' end || ' só por 1 mês'
         else 'Plano ' || p.nome || ' · ' || coalesce(p.meses_validade, 1) || ' meses de uso' end,
    round(p_valor * 100)::integer, p_vencimento, a.cliente_nome, a.cliente_documento, a.cliente_email, a.cliente_telefone, a.asaas_cliente_id, p_pagamento_id, p_invoice, p_boleto, a.ambiente)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.assinatura_cobranca(text, text, numeric, date, text, text), public.assinatura_cobranca_unica(uuid, text, numeric, date, text, text) from public, anon, authenticated;

-- 4) Pagamento confirmado: prazo certo para cada tipo e o usuário extra não troca o plano da organização
create or replace function public.assinatura_paga(p_cobranca uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.asaas_cobrancas; a public.assinaturas; p public.planos_venda; v_ate date; v_primeira boolean;
begin
  select * into c from public.asaas_cobrancas where id = p_cobranca;
  if not found or c.assinatura_id is null then return null; end if;
  select * into a from public.assinaturas where id = c.assinatura_id for update;
  select * into p from public.planos_venda where codigo = a.plano_codigo;
  v_ate := case a.ciclo
    when 'unico' then (current_date + make_interval(months => coalesce(p.meses_validade, 1)))::date
    when 'anual' then (greatest(coalesce(a.pago_ate, c.vencimento), c.vencimento) + interval '1 year')::date
    else (greatest(coalesce(a.pago_ate, c.vencimento), c.vencimento) + interval '1 month')::date end;
  v_primeira := a.convite_enviado_em is null;
  update public.assinaturas set status = 'ativa', pago_ate = v_ate, atualizado_em = now(), convite_enviado_em = coalesce(convite_enviado_em, now()) where id = a.id;
  if a.organizacao_id is not null and p.publico in ('comando', 'evento') then
    update public.organizacoes set assinatura_status = 'ativa', plano = a.plano_codigo where id = a.organizacao_id;
  end if;
  if a.parceiro_id is not null then update public.parceiros set plano = p.loja_plano, plano_ate = v_ate + 5, ativo = true where id = a.parceiro_id; end if;
  return jsonb_build_object('primeira', v_primeira, 'email', a.cliente_email, 'nome', a.cliente_nome, 'plano', p.nome, 'publico', p.publico,
    'token', a.convite_token, 'ciclo', a.ciclo, 'pago_ate', v_ate, 'ja_cadastrado', a.convite_usado_em is not null);
end $$;
revoke execute on function public.assinatura_paga(uuid) from public, anon, authenticated;

-- 5) Limite de usuários (Comando + equipe) por organização
create or replace function public.usuarios_da_org(p_org uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(distinct pm.user_id)::integer from public.permissoes pm join public.campos c on c.id = pm.campo_id where c.organizacao_id = p_org;
$$;
-- null = sem limite (organizações criadas pelo Admin Master, sem plano comprado).
-- Usuário extra cancelado continua valendo até o fim do período já pago.
create or replace function public.limite_usuarios_org(p_org uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case when pv.usuarios_inclusos is null then null else pv.usuarios_inclusos + coalesce((
    select sum(a.quantidade) from public.assinaturas a
     where a.organizacao_id = p_org and a.plano_codigo = 'usuario_extra' and a.status in ('ativa', 'atrasada', 'cancelada') and a.pago_ate >= current_date), 0)::integer end
  from public.organizacoes o left join public.planos_venda pv on pv.codigo = o.plano where o.id = p_org;
$$;
revoke all on function public.usuarios_da_org(uuid), public.limite_usuarios_org(uuid) from public, anon, authenticated;

create or replace function public.conferir_limite_usuarios() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_lim integer; v_tit uuid;
begin
  if public.is_admin() then return new; end if;
  select organizacao_id into v_org from public.campos where id = new.campo_id;
  if v_org is null then return new; end if;
  v_lim := public.limite_usuarios_org(v_org);
  if v_lim is null then return new; end if;
  select titular_id into v_tit from public.organizacoes where id = v_org;
  if new.user_id = v_tit then return new; end if;
  -- Quem já é da equipe em algum campo da organização não conta de novo
  if exists (select 1 from public.permissoes pm join public.campos c on c.id = pm.campo_id where c.organizacao_id = v_org and pm.user_id = new.user_id) then return new; end if;
  if public.usuarios_da_org(v_org) >= v_lim then
    raise exception 'Seu plano permite % usuários (Comando e equipe) e todos já estão em uso. Contrate um usuário extra no Painel, em "Plano e usuários".', v_lim
      using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.conferir_limite_usuarios() from public, anon, authenticated;
drop trigger if exists permissoes_limite_usuarios on public.permissoes;
create trigger permissoes_limite_usuarios before insert on public.permissoes for each row execute function public.conferir_limite_usuarios();

-- Painel do Comando: uso de usuários e o que já foi contratado
create or replace function public.meu_plano_usuarios() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); r jsonb := '[]'::jsonb; x record;
begin
  if v_uid is null then return r; end if;
  for x in select distinct o.id, o.nome, o.plano, o.titular_id from public.organizacoes o
           where o.titular_id = v_uid or exists (select 1 from public.campos cp where cp.organizacao_id = o.id and public.tem_permissao('equipe.gerenciar', cp.id)) loop
    r := r || jsonb_build_object('id', x.id, 'nome', x.nome, 'plano', x.plano,
      'plano_nome', (select nome from public.planos_venda where codigo = x.plano),
      'titular', x.titular_id = v_uid,
      'usados', public.usuarios_da_org(x.id), 'limite', public.limite_usuarios_org(x.id),
      'pago_ate', (select max(a.pago_ate) from public.assinaturas a join public.planos_venda pv on pv.codigo = a.plano_codigo where a.organizacao_id = x.id and pv.publico in ('comando', 'evento') and a.status in ('ativa', 'atrasada')),
      'pode_comprar', exists (select 1 from public.assinaturas a where a.organizacao_id = x.id and a.asaas_cliente_id is not null),
      'extras', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'quantidade', a.quantidade, 'ciclo', a.ciclo, 'status', a.status, 'pago_ate', a.pago_ate, 'valor_centavos', a.valor_centavos) order by a.created_at desc)
        from public.assinaturas a where a.organizacao_id = x.id and a.plano_codigo = 'usuario_extra'
          and (a.status = 'aguardando' or a.pago_ate >= current_date)), '[]'::jsonb));
  end loop;
  return r;
end $$;
revoke all on function public.meu_plano_usuarios() from public, anon;
grant execute on function public.meu_plano_usuarios() to authenticated;

-- 6) Bloqueio por pagamento: usuário extra "só por 1 mês" que não foi pago não bloqueia o campo;
--    o plano de evento que terminou bloqueia (o acesso era por 4 meses)
create or replace function public.bloqueios_pagamento() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_limite date := current_date - 7; v_n integer := 0; v_x integer;
begin
  with deve as (
    select p.id,
      exists (select 1 from public.assinaturas a join public.asaas_cobrancas c on c.assinatura_id = a.id
              where a.parceiro_id = p.id and c.status in ('pendente', 'vencido') and c.vencimento < v_limite)
      or (exists (select 1 from public.assinaturas a where a.parceiro_id = p.id and a.status = 'cancelada')
          and not exists (select 1 from public.assinaturas a where a.parceiro_id = p.id and a.status in ('ativa', 'atrasada'))) as bloq
    from public.parceiros p where p.tipo = 'loja'
  )
  update public.parceiros p set bloqueado_pagamento = d.bloq from deve d where d.id = p.id and p.bloqueado_pagamento is distinct from d.bloq;
  get diagnostics v_x = row_count; v_n := v_n + v_x;
  with deve as (
    select o.id,
      exists (select 1 from public.assinaturas a join public.asaas_cobrancas c on c.assinatura_id = a.id
              where a.organizacao_id = o.id and a.ciclo <> 'unico' and c.status in ('pendente', 'vencido') and c.vencimento < v_limite)
      or (exists (select 1 from public.assinaturas a where a.organizacao_id = o.id and a.status = 'cancelada' and a.plano_codigo <> 'usuario_extra')
          and not exists (select 1 from public.assinaturas a where a.organizacao_id = o.id and a.status in ('ativa', 'atrasada') and a.plano_codigo <> 'usuario_extra'))
      or (coalesce(o.plano, '') = 'evento' and not exists (select 1 from public.assinaturas a join public.planos_venda pv on pv.codigo = a.plano_codigo
              where a.organizacao_id = o.id and pv.publico in ('comando', 'evento') and a.status in ('ativa', 'atrasada') and (a.pago_ate is null or a.pago_ate >= current_date))) as bloq
    from public.organizacoes o
  )
  update public.organizacoes o set bloqueado_pagamento = d.bloq from deve d where d.id = o.id and o.bloqueado_pagamento is distinct from d.bloq;
  get diagnostics v_x = row_count; v_n := v_n + v_x;
  return v_n;
end $$;
revoke all on function public.bloqueios_pagamento() from public, anon, authenticated;

-- A tela de bloqueio mostra a cobrança do plano (não a de um usuário extra avulso)
create or replace function public.minha_pendencia() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); r jsonb := '[]'::jsonb; x record; v_tk uuid; v_val integer; v_venc date; v_cancel boolean;
begin
  if v_uid is null or public.is_admin() then return r; end if;
  for x in select p.id, p.nome from public.parceiros p join public.parceiro_usuarios u on u.parceiro_id = p.id
           where u.user_id = v_uid and p.bloqueado_pagamento loop
    select c.token, c.valor_centavos, c.vencimento into v_tk, v_val, v_venc from public.asaas_cobrancas c join public.assinaturas a on a.id = c.assinatura_id
      where a.parceiro_id = x.id and c.status in ('pendente', 'vencido') order by c.vencimento limit 1;
    v_cancel := v_tk is null;
    r := r || jsonb_build_object('tipo', 'loja', 'nome', x.nome, 'token', v_tk, 'valor_centavos', v_val, 'vencimento', v_venc, 'cancelada', v_cancel);
  end loop;
  for x in select distinct o.id, o.nome from public.organizacoes o
           where o.bloqueado_pagamento and (o.titular_id = v_uid or exists (select 1 from public.campos cp where cp.organizacao_id = o.id and public.tem_acesso_campo(cp.id))) loop
    select c.token, c.valor_centavos, c.vencimento into v_tk, v_val, v_venc from public.asaas_cobrancas c join public.assinaturas a on a.id = c.assinatura_id
      where a.organizacao_id = x.id and a.ciclo <> 'unico' and c.status in ('pendente', 'vencido') order by c.vencimento limit 1;
    v_cancel := v_tk is null;
    r := r || jsonb_build_object('tipo', 'comando', 'nome', x.nome, 'token', v_tk, 'valor_centavos', v_val, 'vencimento', v_venc, 'cancelada', v_cancel);
  end loop;
  return r;
end $$;
revoke all on function public.minha_pendencia() from public, anon;
grant execute on function public.minha_pendencia() to authenticated;
