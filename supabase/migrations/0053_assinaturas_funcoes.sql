-- Funções do servidor para as assinaturas (só a chave de serviço chama).

-- Cobrança nova gerada pelo Asaas para uma assinatura (todo mês ou todo ano): cria a linha com link de pagamento
create or replace function public.assinatura_cobranca(p_assinatura_asaas text, p_pagamento_id text, p_valor numeric, p_vencimento date, p_invoice text, p_boleto text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.assinaturas; v_id uuid; v_plano text;
begin
  select * into a from public.assinaturas where asaas_assinatura_id = p_assinatura_asaas;
  if not found then return null; end if;
  select id into v_id from public.asaas_cobrancas where asaas_pagamento_id = p_pagamento_id;
  if v_id is not null then return v_id; end if;
  select nome into v_plano from public.planos_venda where codigo = a.plano_codigo;
  insert into public.asaas_cobrancas (origem, assinatura_id, categoria, descricao, valor_centavos, vencimento, cliente_nome, cliente_documento, cliente_email, cliente_telefone,
    asaas_cliente_id, asaas_pagamento_id, invoice_url, boleto_url, ambiente)
  values ('assinatura', a.id, case when a.plano_codigo = 'comando' then 'mensalidade' else 'loja' end,
    'Plano ' || coalesce(v_plano, a.plano_codigo) || ' · ' || case a.ciclo when 'anual' then 'anual ' || to_char(p_vencimento, 'YYYY') else to_char(p_vencimento, 'MM/YYYY') end,
    round(p_valor * 100)::integer, p_vencimento, a.cliente_nome, a.cliente_documento, a.cliente_email, a.cliente_telefone, a.asaas_cliente_id, p_pagamento_id, p_invoice, p_boleto, a.ambiente)
  returning id into v_id;
  return v_id;
end $$;

-- Pagamento de assinatura confirmado: ativa, estende o prazo e libera o que foi comprado.
-- Devolve o que o servidor precisa para mandar o e-mail de boas-vindas (só na primeira vez).
create or replace function public.assinatura_paga(p_cobranca uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.asaas_cobrancas; a public.assinaturas; p public.planos_venda; v_ate date; v_primeira boolean;
begin
  select * into c from public.asaas_cobrancas where id = p_cobranca;
  if not found or c.assinatura_id is null then return null; end if;
  select * into a from public.assinaturas where id = c.assinatura_id for update;
  select * into p from public.planos_venda where codigo = a.plano_codigo;
  v_ate := (greatest(coalesce(a.pago_ate, c.vencimento), c.vencimento) + case a.ciclo when 'anual' then interval '1 year' else interval '1 month' end)::date;
  v_primeira := a.convite_enviado_em is null;
  update public.assinaturas set status = 'ativa', pago_ate = v_ate, atualizado_em = now(), convite_enviado_em = coalesce(convite_enviado_em, now()) where id = a.id;
  if a.organizacao_id is not null then update public.organizacoes set assinatura_status = 'ativa', plano = a.plano_codigo where id = a.organizacao_id; end if;
  if a.parceiro_id is not null then update public.parceiros set plano = p.loja_plano, plano_ate = v_ate + 5, ativo = true where id = a.parceiro_id; end if;
  return jsonb_build_object('primeira', v_primeira, 'email', a.cliente_email, 'nome', a.cliente_nome, 'plano', p.nome, 'publico', p.publico,
    'token', a.convite_token, 'ciclo', a.ciclo, 'pago_ate', v_ate, 'ja_cadastrado', a.convite_usado_em is not null);
end $$;

-- Pagamento atrasado: marca a assinatura (o acesso continua até o fim do período já pago)
create or replace function public.assinatura_atrasada(p_cobranca uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.asaas_cobrancas;
begin
  select * into c from public.asaas_cobrancas where id = p_cobranca;
  if c.assinatura_id is null then return; end if;
  update public.assinaturas set status = 'atrasada', atualizado_em = now() where id = c.assinatura_id and status = 'ativa';
  update public.organizacoes o set assinatura_status = 'suspensa' from public.assinaturas a
   where a.id = c.assinatura_id and o.id = a.organizacao_id and (a.pago_ate is null or a.pago_ate < current_date);
end $$;

revoke execute on function public.assinatura_cobranca(text, text, numeric, date, text, text), public.assinatura_paga(uuid), public.assinatura_atrasada(uuid) from public, anon, authenticated;
