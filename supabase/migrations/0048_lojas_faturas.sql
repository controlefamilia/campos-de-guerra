-- Financeiro das lojas: cobrança mensal de cada loja = mensalidade do pacote + comissão das vendas
-- que vieram da plataforma (vendas_rastreadas). O Admin gera/atualiza o mês e marca o recebimento.
create table if not exists public.loja_faturas (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  plano text,
  mensalidade_centavos integer not null default 0 check (mensalidade_centavos >= 0),
  vendas_centavos bigint not null default 0 check (vendas_centavos >= 0),
  pedidos integer not null default 0,
  comissao_centavos bigint not null default 0 check (comissao_centavos >= 0),
  total_centavos bigint generated always as (mensalidade_centavos + comissao_centavos) stored,
  vencimento date not null,
  pago_em timestamptz,
  forma text check (forma is null or forma in ('pix', 'transferencia', 'boleto', 'cartao', 'dinheiro', 'outro')),
  cancelada boolean not null default false,
  observacao text check (observacao is null or char_length(observacao) <= 500),
  atualizado_em timestamptz not null default now(),
  unique (parceiro_id, mes)
);
alter table public.loja_faturas enable row level security;
create policy loja_faturas_ver on public.loja_faturas for select using (public.is_admin() or public.loja_do_usuario(parceiro_id));
create policy loja_faturas_admin on public.loja_faturas for update using (public.is_admin()) with check (public.is_admin());

-- Gera ou atualiza as cobranças do mês (fatura já recebida não muda)
create or replace function public.lojas_gerar_faturas(p_mes date) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_mes date := date_trunc('month', p_mes)::date; v_n integer;
begin
  if not public.is_admin() then raise exception 'Só o Admin Master.'; end if;
  with base as (
    select p.id, p.plano, coalesce(lp.preco_centavos, 0) as mensalidade,
           coalesce(v.valor_centavos, 0) as vendas, coalesce(v.pedidos, 0) as pedidos, coalesce(v.comissao_centavos, 0) as comissao
    from public.parceiros p
    left join public.loja_planos lp on lp.codigo = p.plano
    left join public.vendas_rastreadas_mes v on v.parceiro_id = p.id and v.mes = v_mes
    where p.tipo = 'loja' and p.ativo and (p.plano is not null or coalesce(v.pedidos, 0) > 0)
      and (p.plano_ate is null or p.plano_ate >= v_mes)
  )
  insert into public.loja_faturas (parceiro_id, mes, plano, mensalidade_centavos, vendas_centavos, pedidos, comissao_centavos, vencimento)
  select id, v_mes, plano, mensalidade, vendas, pedidos, comissao, (v_mes + interval '1 month' + interval '9 days')::date from base
  on conflict (parceiro_id, mes) do update set
    plano = excluded.plano, mensalidade_centavos = excluded.mensalidade_centavos, vendas_centavos = excluded.vendas_centavos,
    pedidos = excluded.pedidos, comissao_centavos = excluded.comissao_centavos, atualizado_em = now()
  where public.loja_faturas.pago_em is null and not public.loja_faturas.cancelada;
  get diagnostics v_n = row_count;
  insert into public.auditoria (quem, acao, tabela) values (auth.uid(), 'gerou as cobranças das lojas de ' || to_char(v_mes, 'MM/YYYY'), 'loja_faturas');
  return v_n;
end $$;
