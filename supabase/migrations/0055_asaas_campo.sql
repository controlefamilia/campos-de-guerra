-- Recebimento automático do ingresso na conta Asaas do próprio campo (sem passar pela plataforma).
-- A chave de API do campo fica só aqui, e só o servidor lê (RLS ligado e sem nenhuma política).
create table if not exists public.campo_asaas (
  campo_id uuid primary key references public.campos(id) on delete cascade,
  chave_api text not null,
  ambiente text not null check (ambiente in ('sandbox', 'producao')),
  aviso_token text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  webhook_id text,
  conta_nome text,
  conta_documento text,
  ativo boolean not null default true,
  conectado_por uuid references public.profiles(id) on delete set null,
  conectado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.campo_asaas enable row level security;
revoke all on public.campo_asaas from anon, authenticated;

-- O site precisa saber só se o campo usa a cobrança automática (nunca a chave)
alter table public.campos add column if not exists pix_automatico boolean not null default false;

-- Uma cobrança Pix por compra (vários ingressos de uma vez). compra_id = id da compra, ou do ingresso quando ele é avulso
create table if not exists public.ingresso_cobrancas (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null,
  campo_id uuid not null references public.campos(id) on delete cascade,
  evento_id uuid not null references public.eventos(id) on delete cascade,
  asaas_pagamento_id text unique,
  valor_centavos integer not null check (valor_centavos > 0),
  status text not null default 'pendente' check (status in ('pendente', 'pago', 'cancelado', 'estornado')),
  pix_copiaecola text,
  pix_imagem text,
  invoice_url text,
  ambiente text not null,
  criado_por uuid references public.profiles(id) on delete set null,
  criado_em timestamptz not null default now(),
  pago_em timestamptz
);
create index if not exists ingresso_cobrancas_compra_idx on public.ingresso_cobrancas (compra_id);
alter table public.ingresso_cobrancas enable row level security;
revoke all on public.ingresso_cobrancas from anon, authenticated;

-- Pagamento confirmado pelo Asaas do campo: libera todos os ingressos da compra (só o servidor chama)
create or replace function public.confirmar_compra_asaas(p_compra uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.ingressos set status = 'pago', pago_em = now()
  where (compra_id = p_compra or (compra_id is null and id = p_compra)) and status = 'aguardando_pagamento' and forma_pagamento = 'pix';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.confirmar_compra_asaas(uuid) from public, anon, authenticated;
grant execute on function public.confirmar_compra_asaas(uuid) to service_role;
