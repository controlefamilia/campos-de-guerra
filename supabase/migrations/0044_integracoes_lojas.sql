-- Etapa 5: integração com as plataformas das lojas e rastreio automático das vendas.
-- O cliente paga sempre direto para a loja. A plataforma avisa o nosso servidor e a venda que veio
-- de um clique da vitrine entra aqui, com a % do pacote daquele momento.

alter table public.produtos drop constraint if exists produtos_origem_check;
alter table public.produtos add constraint produtos_origem_check
  check (origem in ('manual', 'catalogo', 'nuvemshop', 'shopify', 'mercadolivre', 'shopee'));

create table if not exists public.lojas_integracoes (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  plataforma text not null check (plataforma in ('nuvemshop', 'shopify', 'mercadolivre', 'shopee')),
  loja_externa text,
  loja_url text,
  status text not null default 'pendente' check (status in ('pendente', 'ativa', 'erro', 'desligada')),
  conectado_em timestamptz,
  ultima_sinc timestamptz,
  ultimo_erro text,
  produtos_importados integer not null default 0,
  created_at timestamptz not null default now(),
  unique (parceiro_id, plataforma)
);
alter table public.lojas_integracoes enable row level security;
drop policy if exists lojas_integracoes_ver on public.lojas_integracoes;
create policy lojas_integracoes_ver on public.lojas_integracoes for select to authenticated
  using (public.is_admin() or public.loja_do_usuario(parceiro_id));
grant select on public.lojas_integracoes to authenticated;

-- Tokens de acesso: só o servidor (service role) lê. Nenhuma política = ninguém pelo site.
create table if not exists public.lojas_tokens (
  integracao_id uuid primary key references public.lojas_integracoes(id) on delete cascade,
  access_token text not null,
  atualizado_em timestamptz not null default now()
);
alter table public.lojas_tokens enable row level security;
revoke all on public.lojas_tokens from anon, authenticated;

-- "state" do OAuth: amarra a volta da plataforma à loja que pediu a conexão
create table if not exists public.integracao_estados (
  state uuid primary key default gen_random_uuid(),
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  plataforma text not null,
  loja_externa text,
  criado_por uuid default auth.uid(),
  expira_em timestamptz not null default now() + interval '30 minutes'
);
alter table public.integracao_estados enable row level security;
revoke all on public.integracao_estados from anon, authenticated;

create or replace function public.iniciar_integracao(p_parceiro uuid, p_plataforma text, p_loja text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not (public.is_admin() or public.loja_do_usuario(p_parceiro)) then raise exception 'Esta loja não está liberada para o seu login.'; end if;
  if p_plataforma not in ('nuvemshop', 'shopify', 'mercadolivre', 'shopee') then raise exception 'Plataforma inválida.'; end if;
  if p_plataforma = 'shopify' and (p_loja is null or p_loja !~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$') then
    raise exception 'Informe o endereço da loja Shopify no formato sualoja.myshopify.com.';
  end if;
  delete from public.integracao_estados where expira_em < now();
  insert into public.integracao_estados (parceiro_id, plataforma, loja_externa) values (p_parceiro, p_plataforma, lower(p_loja)) returning state into v;
  insert into public.lojas_integracoes (parceiro_id, plataforma) values (p_parceiro, p_plataforma)
  on conflict (parceiro_id, plataforma) do nothing;
  return v;
end $$;
revoke all on function public.iniciar_integracao(uuid, text, text) from public, anon;
grant execute on function public.iniciar_integracao(uuid, text, text) to authenticated;

create or replace function public.desligar_integracao(p_parceiro uuid, p_plataforma text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.loja_do_usuario(p_parceiro)) then raise exception 'Esta loja não está liberada para o seu login.'; end if;
  update public.lojas_integracoes set status = 'desligada' where parceiro_id = p_parceiro and plataforma = p_plataforma;
  delete from public.lojas_tokens t using public.lojas_integracoes i
  where t.integracao_id = i.id and i.parceiro_id = p_parceiro and i.plataforma = p_plataforma;
  insert into public.auditoria (quem, acao, tabela, registro_id) values (auth.uid(), 'desligou a integração ' || p_plataforma, 'parceiros', p_parceiro);
end $$;
revoke all on function public.desligar_integracao(uuid, text) from public, anon;
grant execute on function public.desligar_integracao(uuid, text) to authenticated;

/* ---------- Cliques da vitrine ---------- */
create table if not exists public.vitrine_cliques (
  id uuid primary key,
  produto_id uuid references public.produtos(id) on delete set null,
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  user_id uuid,
  criado_em timestamptz not null default now()
);
create index if not exists vitrine_cliques_parceiro on public.vitrine_cliques (parceiro_id, criado_em desc);
alter table public.vitrine_cliques enable row level security;
revoke all on public.vitrine_cliques from anon, authenticated;

-- O site gera o código do clique (uuid) e o coloca no link; aqui ele é guardado.
create or replace function public.registrar_clique(p_clique uuid, p_produto uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_parceiro uuid;
begin
  select parceiro_id into v_parceiro from public.produtos where id = p_produto and ativo;
  if v_parceiro is null or p_clique is null then return; end if;
  insert into public.vitrine_cliques (id, produto_id, parceiro_id, user_id) values (p_clique, p_produto, v_parceiro, auth.uid())
  on conflict (id) do nothing;
end $$;
revoke all on function public.registrar_clique(uuid, uuid) from public;
grant execute on function public.registrar_clique(uuid, uuid) to anon, authenticated;

/* ---------- Vendas rastreadas automaticamente ---------- */
create table if not exists public.vendas_rastreadas (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  plataforma text not null,
  pedido_externo text not null,
  pedido_numero text,
  clique_id uuid references public.vitrine_cliques(id) on delete set null,
  atribuicao text not null check (atribuicao in ('clique', 'cupom', 'utm', 'afiliado')),
  valor_centavos integer not null check (valor_centavos >= 0),
  comissao_pct numeric(5,2),
  status text not null default 'pago' check (status in ('pago', 'cancelado')),
  pago_em timestamptz not null default now(),
  cancelado_em timestamptz,
  created_at timestamptz not null default now(),
  unique (parceiro_id, plataforma, pedido_externo)
);
create index if not exists vendas_rastreadas_parceiro on public.vendas_rastreadas (parceiro_id, pago_em desc);
alter table public.vendas_rastreadas enable row level security;
drop policy if exists vendas_rastreadas_ver on public.vendas_rastreadas;
create policy vendas_rastreadas_ver on public.vendas_rastreadas for select to authenticated
  using (public.is_admin() or public.loja_do_usuario(parceiro_id));
grant select on public.vendas_rastreadas to authenticated;

create or replace function public.vendas_rastreadas_comissao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.comissao_pct := old.comissao_pct; end if;
  if new.comissao_pct is null then
    select lp.comissao_pct into new.comissao_pct from public.parceiros p join public.loja_planos lp on lp.codigo = p.plano where p.id = new.parceiro_id;
    new.comissao_pct := coalesce(new.comissao_pct, 0);
  end if;
  return new;
end $$;
drop trigger if exists vendas_rastreadas_comissao on public.vendas_rastreadas;
create trigger vendas_rastreadas_comissao before insert or update on public.vendas_rastreadas
  for each row execute function public.vendas_rastreadas_comissao();

-- Resumo mensal por loja: base da cobrança (vendas pagas e não canceladas)
create or replace view public.vendas_rastreadas_mes with (security_invoker = true) as
select parceiro_id, date_trunc('month', pago_em)::date as mes,
  count(*) filter (where status = 'pago') as pedidos,
  coalesce(sum(valor_centavos) filter (where status = 'pago'), 0) as valor_centavos,
  coalesce(sum(round(valor_centavos * comissao_pct / 100)) filter (where status = 'pago'), 0)::bigint as comissao_centavos,
  count(*) filter (where status = 'cancelado') as cancelados
from public.vendas_rastreadas group by 1, 2;
grant select on public.vendas_rastreadas_mes to authenticated;
