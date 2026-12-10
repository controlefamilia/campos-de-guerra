-- Lojas sem comissão: a plataforma ganha só a mensalidade do pacote (e como afiliada). Nada de cobrança por venda.
update public.loja_planos set comissao_pct = 0 where comissao_pct <> 0;
update public.planos_venda set beneficios = array(select b from unnest(beneficios) b where b !~* 'comiss') where publico = 'loja';
-- O cálculo mensal de comissão das lojas deixa de existir (a função fica desligada)
create or replace function public.lojas_gerar_faturas(p_mes date) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'A plataforma não cobra mais comissão das lojas.';
end $$;
