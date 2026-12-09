-- Fase 8, etapa 3: área do Chefe. Contratos da plataforma (campos, lojas, patrocinadores), cobranças, cortesia e chamados.

create table if not exists public.plataforma_contratos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('campo', 'loja', 'patrocinador')),
  campo_id uuid references public.campos(id) on delete set null,
  parceiro_id uuid references public.parceiros(id) on delete set null,
  nome text not null check (char_length(nome) between 1 and 120),
  valor_centavos integer not null default 0 check (valor_centavos >= 0),
  periodicidade text not null default 'mensal' check (periodicidade in ('mensal', 'trimestral', 'semestral', 'anual', 'unico')),
  inicio date not null default current_date,
  fim date,
  cortesia_ate date,
  status text not null default 'ativo' check (status in ('ativo', 'suspenso', 'encerrado')),
  observacao text check (observacao is null or char_length(observacao) <= 1000),
  criado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.plataforma_contratos enable row level security;
revoke all on public.plataforma_contratos from anon;
grant select, insert, update on public.plataforma_contratos to authenticated;
create policy plataforma_contratos_admin_ver on public.plataforma_contratos for select to authenticated using (public.is_admin());
create policy plataforma_contratos_admin_criar on public.plataforma_contratos for insert to authenticated with check (public.is_admin());
create policy plataforma_contratos_admin_editar on public.plataforma_contratos for update to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.plataforma_cobrancas (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.plataforma_contratos(id) on delete cascade,
  competencia date not null,
  vencimento date not null,
  valor_centavos integer not null check (valor_centavos >= 0),
  pago_em timestamptz,
  forma text check (forma is null or forma in ('pix', 'dinheiro', 'transferencia', 'boleto', 'cartao', 'outro')),
  cancelada boolean not null default false,
  observacao text check (observacao is null or char_length(observacao) <= 500),
  criado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (contrato_id, competencia)
);
alter table public.plataforma_cobrancas enable row level security;
revoke all on public.plataforma_cobrancas from anon;
grant select, insert, update on public.plataforma_cobrancas to authenticated;
create policy plataforma_cobrancas_admin_ver on public.plataforma_cobrancas for select to authenticated using (public.is_admin());
create policy plataforma_cobrancas_admin_criar on public.plataforma_cobrancas for insert to authenticated with check (public.is_admin());
create policy plataforma_cobrancas_admin_editar on public.plataforma_cobrancas for update to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.chamados (
  id uuid primary key default gen_random_uuid(),
  aberto_por uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  campo_id uuid references public.campos(id) on delete set null,
  categoria text not null default 'problema' check (categoria in ('problema', 'melhoria', 'financeiro', 'duvida', 'outro')),
  titulo text not null check (char_length(titulo) between 3 and 120),
  descricao text not null check (char_length(descricao) between 3 and 4000),
  prioridade text not null default 'media' check (prioridade in ('baixa', 'media', 'alta')),
  status text not null default 'aberto' check (status in ('aberto', 'em_andamento', 'resolvido', 'fechado')),
  resposta text check (resposta is null or char_length(resposta) <= 4000),
  respondido_em timestamptz,
  respondido_por uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chamados_status_idx on public.chamados (status, created_at desc);
alter table public.chamados enable row level security;
revoke all on public.chamados from anon;
grant select, insert, update on public.chamados to authenticated;
create policy chamados_ver on public.chamados for select to authenticated using (aberto_por = (select auth.uid()) or public.is_admin());
create policy chamados_abrir on public.chamados for insert to authenticated
  with check (aberto_por = (select auth.uid()) and status = 'aberto' and resposta is null and respondido_em is null and respondido_por is null);
create policy chamados_responder on public.chamados for update to authenticated using (public.is_admin()) with check (public.is_admin());
