-- Central de bloqueio por pagamento.
-- Loja ou Comando com mensalidade vencida há mais de 7 dias (ou assinatura cancelada) fica bloqueado:
--  - a loja some da vitrine (os produtos deixam de aparecer) e o lojista vê "Efetue seu pagamento para continuar acessando";
--  - o Comando e a equipe do campo veem a mesma mensagem ao abrir o painel.
-- Pagou: desbloqueia na hora (o aviso do Asaas recalcula).
alter table public.parceiros add column if not exists bloqueado_pagamento boolean not null default false;
alter table public.organizacoes add column if not exists bloqueado_pagamento boolean not null default false;

-- Loja bloqueada não tem plano válido: some da vitrine
create or replace function public.plano_da_loja(p_parceiro uuid)
returns table (codigo text, nome text, limite_produtos integer, destaques integer, plano_ate date)
language sql stable security definer set search_path = '' as $$
  select l.codigo, l.nome, l.limite_produtos, l.destaques, p.plano_ate
  from public.parceiros p join public.loja_planos l on l.codigo = p.plano
  where p.id = p_parceiro and p.ativo and not p.bloqueado_pagamento and (p.plano_ate is null or p.plano_ate >= current_date);
$$;

-- Recalcula quem está bloqueado (roda todo dia e a cada pagamento)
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
              where a.organizacao_id = o.id and c.status in ('pendente', 'vencido') and c.vencimento < v_limite)
      or (exists (select 1 from public.assinaturas a where a.organizacao_id = o.id and a.status = 'cancelada')
          and not exists (select 1 from public.assinaturas a where a.organizacao_id = o.id and a.status in ('ativa', 'atrasada'))) as bloq
    from public.organizacoes o
  )
  update public.organizacoes o set bloqueado_pagamento = d.bloq from deve d where d.id = o.id and o.bloqueado_pagamento is distinct from d.bloq;
  get diagnostics v_x = row_count; v_n := v_n + v_x;
  return v_n;
end $$;
revoke all on function public.bloqueios_pagamento() from public, anon, authenticated;

-- A cada mudança de cobrança (pagou, venceu, cancelou), recalcula na hora
create or replace function public.gatilho_bloqueios() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bloqueios_pagamento();
  return null;
end $$;
drop trigger if exists asaas_cobrancas_bloqueio on public.asaas_cobrancas;
create trigger asaas_cobrancas_bloqueio after insert or update of status, vencimento on public.asaas_cobrancas
  for each statement execute function public.gatilho_bloqueios();
drop trigger if exists assinaturas_bloqueio on public.assinaturas;
create trigger assinaturas_bloqueio after update of status on public.assinaturas
  for each statement execute function public.gatilho_bloqueios();

-- Todo dia às 6h (horário de Brasília) confere quem passou dos 7 dias
do $$ begin
  perform cron.unschedule('bloqueios-pagamento') where exists (select 1 from cron.job where jobname = 'bloqueios-pagamento');
  perform cron.schedule('bloqueios-pagamento', '0 9 * * *', 'select public.bloqueios_pagamento()');
end $$;

-- O que o usuário logado precisa pagar para continuar (loja e/ou Comando). Admin nunca é bloqueado.
create or replace function public.minha_pendencia() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); r jsonb := '[]'::jsonb; x record; v_tk uuid; v_val integer; v_venc date; v_cancel boolean;
begin
  if v_uid is null or public.is_admin() then return r; end if;
  -- Lojas do usuário
  for x in select p.id, p.nome from public.parceiros p join public.parceiro_usuarios u on u.parceiro_id = p.id
           where u.user_id = v_uid and p.bloqueado_pagamento loop
    select c.token, c.valor_centavos, c.vencimento into v_tk, v_val, v_venc from public.asaas_cobrancas c join public.assinaturas a on a.id = c.assinatura_id
      where a.parceiro_id = x.id and c.status in ('pendente', 'vencido') order by c.vencimento limit 1;
    v_cancel := v_tk is null;
    r := r || jsonb_build_object('tipo', 'loja', 'nome', x.nome, 'token', v_tk, 'valor_centavos', v_val, 'vencimento', v_venc, 'cancelada', v_cancel);
  end loop;
  -- Organização do Comando: o titular ou quem trabalha em um campo dela
  for x in select distinct o.id, o.nome from public.organizacoes o
           where o.bloqueado_pagamento and (o.titular_id = v_uid or exists (select 1 from public.campos cp where cp.organizacao_id = o.id and public.tem_acesso_campo(cp.id))) loop
    select c.token, c.valor_centavos, c.vencimento into v_tk, v_val, v_venc from public.asaas_cobrancas c join public.assinaturas a on a.id = c.assinatura_id
      where a.organizacao_id = x.id and c.status in ('pendente', 'vencido') order by c.vencimento limit 1;
    v_cancel := v_tk is null;
    r := r || jsonb_build_object('tipo', 'comando', 'nome', x.nome, 'token', v_tk, 'valor_centavos', v_val, 'vencimento', v_venc, 'cancelada', v_cancel);
  end loop;
  return r;
end $$;
revoke all on function public.minha_pendencia() from public, anon;
grant execute on function public.minha_pendencia() to authenticated;

select public.bloqueios_pagamento();
