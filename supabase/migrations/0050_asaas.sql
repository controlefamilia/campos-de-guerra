-- Recebimentos da plataforma pelo Asaas (Admin Master).
-- Cada cobrança nasce no servidor (função asaas), que guarda aqui o que o Asaas devolveu.
-- O pagador abre o link público /#/pagar/<token>; o aviso do Asaas (webhook) dá baixa sozinho
-- e, se a cobrança veio de um contrato ou de uma fatura de loja, marca a origem como paga também.
create table if not exists public.asaas_cobrancas (
  id uuid primary key default gen_random_uuid(),
  token uuid not null unique default gen_random_uuid(),
  origem text not null default 'avulsa' check (origem in ('avulsa', 'plataforma', 'loja')),
  plataforma_cobranca_id uuid references public.plataforma_cobrancas (id) on delete set null,
  loja_fatura_id uuid references public.loja_faturas (id) on delete set null,
  categoria text not null default 'outro' check (categoria in ('mensalidade', 'comissao', 'patrocinio', 'campo', 'loja', 'outro')),
  descricao text not null check (length(descricao) between 3 and 300),
  valor_centavos integer not null check (valor_centavos >= 500),
  vencimento date not null,
  cliente_nome text not null,
  cliente_documento text not null,
  cliente_email text,
  cliente_telefone text,
  asaas_cliente_id text,
  asaas_pagamento_id text unique,
  invoice_url text,
  boleto_url text,
  comprovante_url text,
  status text not null default 'pendente' check (status in ('pendente', 'pago', 'vencido', 'cancelado', 'estornado')),
  forma_paga text,
  pago_em timestamptz,
  valor_liquido_centavos integer,
  ambiente text not null default 'sandbox' check (ambiente in ('sandbox', 'producao')),
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists asaas_cobrancas_plataforma_idx on public.asaas_cobrancas (plataforma_cobranca_id);
create index if not exists asaas_cobrancas_loja_idx on public.asaas_cobrancas (loja_fatura_id);
create index if not exists asaas_cobrancas_criado_por_idx on public.asaas_cobrancas (criado_por);
create index if not exists asaas_cobrancas_status_idx on public.asaas_cobrancas (status, vencimento);

alter table public.asaas_cobrancas enable row level security;
revoke all on public.asaas_cobrancas from anon, authenticated;
grant select on public.asaas_cobrancas to authenticated;
-- Só o Admin Master lê. Criar, mudar e dar baixa: só o servidor (chave de serviço).
create policy asaas_cobrancas_admin_ver on public.asaas_cobrancas for select to authenticated using ((select public.is_admin()));

-- Avisos recebidos do Asaas (para conferência e para não processar o mesmo aviso duas vezes)
create table if not exists public.asaas_eventos (
  id text primary key,
  evento text not null,
  pagamento_id text,
  recebido_em timestamptz not null default now(),
  corpo jsonb
);
alter table public.asaas_eventos enable row level security;
revoke all on public.asaas_eventos from anon, authenticated;
grant select on public.asaas_eventos to authenticated;
create policy asaas_eventos_admin_ver on public.asaas_eventos for select to authenticated using ((select public.is_admin()));

-- Token que o Asaas manda em cada aviso (cabeçalho asaas-access-token). Gerado aqui; só o servidor lê.
create table if not exists public.asaas_config (
  id integer primary key default 1 check (id = 1),
  aviso_token text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  criado_em timestamptz not null default now()
);
alter table public.asaas_config enable row level security;
revoke all on public.asaas_config from public, anon, authenticated;
insert into public.asaas_config (id) values (1) on conflict do nothing;
