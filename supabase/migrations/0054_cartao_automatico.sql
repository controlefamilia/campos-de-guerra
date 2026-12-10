-- Planos só por recorrência: Pix Automático, boleto todo mês (e-mail e WhatsApp) ou cartão de crédito recorrente.
-- O cartão é digitado só na página segura do Asaas; o nosso site nunca recebe os dados.
alter table public.assinaturas add column if not exists cartao_automatico boolean not null default false;
alter table public.assinaturas add column if not exists forma_pagamento text check (forma_pagamento is null or forma_pagamento in ('pix', 'boleto', 'cartao'));

-- Lojas: a mensalidade do pacote vem só da assinatura recorrente. A fatura mensal da loja passa a ser SÓ a comissão,
-- e só existe se houve venda com comissão no mês.
create or replace function public.lojas_gerar_faturas(p_mes date) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_mes date := date_trunc('month', p_mes)::date; v_n integer;
begin
  if not public.is_admin() then raise exception 'Só o Admin Master.'; end if;
  with base as (
    select p.id, p.plano, coalesce(v.valor_centavos, 0) as vendas, coalesce(v.pedidos, 0) as pedidos, coalesce(v.comissao_centavos, 0) as comissao
    from public.parceiros p
    join public.vendas_rastreadas_mes v on v.parceiro_id = p.id and v.mes = v_mes
    where p.tipo = 'loja'
  )
  insert into public.loja_faturas (parceiro_id, mes, plano, mensalidade_centavos, vendas_centavos, pedidos, comissao_centavos, vencimento)
  select id, v_mes, plano, 0, vendas, pedidos, comissao, (v_mes + interval '1 month' + interval '9 days')::date from base
  where comissao > 0
  on conflict (parceiro_id, mes) do update set
    plano = excluded.plano, mensalidade_centavos = 0, vendas_centavos = excluded.vendas_centavos,
    pedidos = excluded.pedidos, comissao_centavos = excluded.comissao_centavos, atualizado_em = now()
  where public.loja_faturas.pago_em is null and not public.loja_faturas.cancelada;
  get diagnostics v_n = row_count;
  insert into public.auditoria (quem, acao, tabela) values (auth.uid(), 'gerou as comissões das lojas de ' || to_char(v_mes, 'MM/YYYY'), 'loja_faturas');
  return v_n;
end $$;
revoke execute on function public.lojas_gerar_faturas(date) from public, anon;
grant execute on function public.lojas_gerar_faturas(date) to authenticated;
