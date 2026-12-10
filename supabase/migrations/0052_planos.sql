-- Planos à venda (Comando, Lojista Básico/Premium/Pro/Master e cotas de patrocínio) e assinaturas pelo Asaas.
-- Preço e benefícios são editados pelo Admin Master e aparecem na hora na página /planos.
-- O preço dos planos de lojista continua igual ao de loja_planos (os dois ficam em sincronia).

create table if not exists public.planos_venda (
  codigo text primary key check (codigo ~ '^[a-z0-9_]{2,40}$'),
  publico text not null check (publico in ('comando', 'loja', 'patrocinio')),
  nome text not null check (length(nome) between 2 and 60),
  subtitulo text,
  preco_mensal_centavos integer not null check (preco_mensal_centavos >= 500),
  meses_gratis_anual integer not null default 2 check (meses_gratis_anual between 0 and 11),
  beneficios text[] not null default '{}',
  destaque boolean not null default false,
  ordem integer not null default 0,
  ativo boolean not null default true,
  loja_plano text references public.loja_planos (codigo) on update cascade on delete set null,
  atualizado_em timestamptz not null default now()
);
create index if not exists planos_venda_loja_plano_idx on public.planos_venda (loja_plano);
alter table public.planos_venda enable row level security;
revoke all on public.planos_venda from anon, authenticated;
grant select on public.planos_venda to anon, authenticated;
grant insert, update on public.planos_venda to authenticated;
-- Todo mundo vê os planos ativos de Comando e de lojista; cotas de patrocínio só o Admin Master.
create policy planos_venda_ver on public.planos_venda for select to anon, authenticated using ((ativo and publico <> 'patrocinio') or (select public.is_admin()));
create policy planos_venda_admin_inserir on public.planos_venda for insert to authenticated with check ((select public.is_admin()));
create policy planos_venda_admin_mudar on public.planos_venda for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Sincronia de preço com loja_planos (nos dois sentidos, sem laço: só grava quando muda)
create or replace function public.planos_venda_sincronizar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'planos_venda' then
    new.atualizado_em := now();
    if new.loja_plano is not null then
      update public.loja_planos set preco_centavos = new.preco_mensal_centavos where codigo = new.loja_plano and preco_centavos is distinct from new.preco_mensal_centavos;
    end if;
  else
    update public.planos_venda set preco_mensal_centavos = new.preco_centavos where loja_plano = new.codigo and preco_mensal_centavos is distinct from new.preco_centavos;
  end if;
  return new;
end $$;
revoke execute on function public.planos_venda_sincronizar() from public, anon, authenticated;
drop trigger if exists planos_venda_sincronizar on public.planos_venda;
create trigger planos_venda_sincronizar before insert or update on public.planos_venda for each row execute function public.planos_venda_sincronizar();
drop trigger if exists loja_planos_sincronizar on public.loja_planos;
create trigger loja_planos_sincronizar after update of preco_centavos on public.loja_planos for each row execute function public.planos_venda_sincronizar();

insert into public.planos_venda (codigo, publico, nome, subtitulo, preco_mensal_centavos, destaque, ordem, beneficios) values
('comando', 'comando', 'Comando', 'Para o dono do campo que quer rodar tudo num lugar só', 25000, true, 1, array[
  'Venda de ingressos online com lotes, lista de espera e QR Code',
  'Portaria pelo celular: leitor de QR Code que funciona até sem internet',
  'Jogo ao vivo: cronômetro, placar, registros e súmulas',
  'Resultados, XP, ranking dos operadores e Hall da temporada',
  'Financeiro completo do campo: entradas, saídas, despesas fixas e relatórios',
  'Equipe com permissões: portaria, árbitros, financeiro e suporte',
  'Página do campo no Google e botão de compartilhar no WhatsApp',
  'Avisos automáticos para os operadores e suporte da plataforma'])
on conflict (codigo) do nothing;
insert into public.planos_venda (codigo, publico, nome, subtitulo, preco_mensal_centavos, destaque, ordem, loja_plano, beneficios)
select 'loja_' || lp.codigo, 'loja', 'Lojista ' || lp.nome,
  case lp.codigo when 'basico' then 'Para começar a vender para quem joga' when 'premium' then 'Mais produtos na frente dos operadores'
                 when 'pro' then 'Para a loja que quer escala' else 'Destaque máximo na vitrine' end,
  lp.preco_centavos, lp.codigo = 'pro', 1 + lp.ordem, lp.codigo,
  array_remove(array[
    'Até ' || lp.limite_produtos || ' produtos na vitrine da plataforma',
    case when lp.destaques > 0 then lp.destaques || ' produtos em destaque (aparecem primeiro)' end,
    'Integração com Nuvemshop e Shopify: nome, foto, preço e estoque entram sozinhos',
    'Vendas vindas da plataforma reconhecidas sozinhas (comissão de ' || to_char(lp.comissao_pct, 'FM90.##') || '%)',
    'Relatório de cliques, pedidos e vendas',
    'Cupom da plataforma para os operadores'], null)
from public.loja_planos lp
on conflict (codigo) do nothing;

-- Assinaturas (uma por compra). O link de cadastro só é liberado depois do primeiro pagamento.
create table if not exists public.assinaturas (
  id uuid primary key default gen_random_uuid(),
  plano_codigo text not null references public.planos_venda (codigo) on update cascade,
  ciclo text not null check (ciclo in ('mensal', 'anual')),
  valor_centavos integer not null check (valor_centavos >= 500),
  cliente_nome text not null,
  cliente_documento text not null,
  cliente_email text not null,
  cliente_telefone text,
  asaas_cliente_id text,
  asaas_assinatura_id text unique,
  status text not null default 'aguardando' check (status in ('aguardando', 'ativa', 'atrasada', 'cancelada')),
  pago_ate date,
  convite_token uuid not null unique default gen_random_uuid(),
  convite_enviado_em timestamptz,
  convite_usado_em timestamptz,
  user_id uuid references auth.users (id) on delete set null,
  organizacao_id uuid references public.organizacoes (id) on delete set null,
  parceiro_id uuid references public.parceiros (id) on delete set null,
  ambiente text not null default 'sandbox' check (ambiente in ('sandbox', 'producao')),
  created_at timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists assinaturas_plano_idx on public.assinaturas (plano_codigo);
create index if not exists assinaturas_user_idx on public.assinaturas (user_id);
create index if not exists assinaturas_org_idx on public.assinaturas (organizacao_id);
create index if not exists assinaturas_parceiro_idx on public.assinaturas (parceiro_id);
alter table public.assinaturas enable row level security;
revoke all on public.assinaturas from anon, authenticated;
grant select on public.assinaturas to authenticated;
create policy assinaturas_ver on public.assinaturas for select to authenticated using ((select public.is_admin()) or user_id = (select auth.uid()));

alter table public.asaas_cobrancas add column if not exists assinatura_id uuid references public.assinaturas (id) on delete set null;
create index if not exists asaas_cobrancas_assinatura_idx on public.asaas_cobrancas (assinatura_id);
alter table public.asaas_cobrancas drop constraint if exists asaas_cobrancas_origem_check;
alter table public.asaas_cobrancas add constraint asaas_cobrancas_origem_check check (origem in ('avulsa', 'plataforma', 'loja', 'assinatura'));

-- Titular da organização (o login de Comando que comprou o plano)
alter table public.organizacoes add column if not exists titular_id uuid references auth.users (id) on delete set null;
create index if not exists organizacoes_titular_idx on public.organizacoes (titular_id);

-- Campo criado por um Comando com assinatura ativa já nasce aprovado e ligado à organização dele
create or replace function public.proteger_aprovacao() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then
      select o.id into v_org from public.organizacoes o
       where o.titular_id = (select auth.uid()) and o.assinatura_status = 'ativa' and new.created_by = (select auth.uid()) limit 1;
      new.aprovado := v_org is not null; new.organizacao_id := v_org;
    else new.aprovado := old.aprovado; new.organizacao_id := old.organizacao_id; end if;
  end if;
  if tg_op = 'INSERT' then
    new.financeiro_visivel_plataforma := false;
  elsif not public.tem_grant('financeiro.editar', new.id) then
    new.financeiro_visivel_plataforma := old.financeiro_visivel_plataforma;
  end if;
  return new;
end $$;
revoke execute on function public.proteger_aprovacao() from public, anon, authenticated;

-- Loja com assinatura em dia: a mensalidade vem pela assinatura, a fatura do mês cobra só a comissão
create or replace function public.lojas_gerar_faturas(p_mes date) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_mes date := date_trunc('month', p_mes)::date; v_n integer;
begin
  if not public.is_admin() then raise exception 'Só o Admin Master.'; end if;
  with base as (
    select p.id, p.plano,
           case when exists (select 1 from public.assinaturas a where a.parceiro_id = p.id and a.status in ('ativa', 'atrasada')) then 0
                else coalesce(lp.preco_centavos, 0) end as mensalidade,
           coalesce(v.valor_centavos, 0) as vendas, coalesce(v.pedidos, 0) as pedidos, coalesce(v.comissao_centavos, 0) as comissao
    from public.parceiros p
    left join public.loja_planos lp on lp.codigo = p.plano
    left join public.vendas_rastreadas_mes v on v.parceiro_id = p.id and v.mes = v_mes
    where p.tipo = 'loja' and p.ativo and (p.plano is not null or coalesce(v.pedidos, 0) > 0)
      and (p.plano_ate is null or p.plano_ate >= v_mes)
  )
  insert into public.loja_faturas (parceiro_id, mes, plano, mensalidade_centavos, vendas_centavos, pedidos, comissao_centavos, vencimento)
  select id, v_mes, plano, mensalidade, vendas, pedidos, comissao, (v_mes + interval '1 month' + interval '9 days')::date from base
  where mensalidade > 0 or comissao > 0
  on conflict (parceiro_id, mes) do update set
    plano = excluded.plano, mensalidade_centavos = excluded.mensalidade_centavos, vendas_centavos = excluded.vendas_centavos,
    pedidos = excluded.pedidos, comissao_centavos = excluded.comissao_centavos, atualizado_em = now()
  where public.loja_faturas.pago_em is null and not public.loja_faturas.cancelada;
  get diagnostics v_n = row_count;
  insert into public.auditoria (quem, acao, tabela) values (auth.uid(), 'gerou as cobranças das lojas de ' || to_char(v_mes, 'MM/YYYY'), 'loja_faturas');
  return v_n;
end $$;
revoke execute on function public.lojas_gerar_faturas(date) from public, anon;
grant execute on function public.lojas_gerar_faturas(date) to authenticated;
