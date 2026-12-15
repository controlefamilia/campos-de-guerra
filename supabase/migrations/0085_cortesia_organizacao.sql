-- Cortesias por organização: grátis até uma data (ex.: 1 ano) ou vitalício (nunca bloqueia por pagamento).
alter table public.organizacoes add column if not exists gratis_ate date;
alter table public.organizacoes add column if not exists vitalicio boolean not null default false;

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
    -- Vitalício nunca bloqueia; cortesia em dia também não
    select o.id, not o.vitalicio and not coalesce(o.gratis_ate >= current_date, false) and (
      exists (select 1 from public.assinaturas a join public.asaas_cobrancas c on c.assinatura_id = a.id
              where a.organizacao_id = o.id and a.ciclo <> 'unico' and c.status in ('pendente', 'vencido') and c.vencimento < v_limite)
      or (exists (select 1 from public.assinaturas a where a.organizacao_id = o.id and a.status = 'cancelada' and a.plano_codigo <> 'usuario_extra')
          and not exists (select 1 from public.assinaturas a where a.organizacao_id = o.id and a.status in ('ativa', 'atrasada') and a.plano_codigo <> 'usuario_extra'))
      or (coalesce(o.plano, '') = 'evento' and not exists (select 1 from public.assinaturas a join public.planos_venda pv on pv.codigo = a.plano_codigo
              where a.organizacao_id = o.id and pv.publico in ('comando', 'evento') and a.status in ('ativa', 'atrasada') and (a.pago_ate is null or a.pago_ate >= current_date)))
      -- Cortesia que terminou e o campo não assinou
      or (o.gratis_ate is not null and o.gratis_ate < current_date and not exists (select 1 from public.assinaturas a join public.planos_venda pv on pv.codigo = a.plano_codigo
              where a.organizacao_id = o.id and pv.publico in ('comando', 'evento') and a.status in ('ativa', 'atrasada') and (a.pago_ate is null or a.pago_ate >= current_date)))) as bloq
    from public.organizacoes o
  )
  update public.organizacoes o set bloqueado_pagamento = d.bloq from deve d where d.id = o.id and o.bloqueado_pagamento is distinct from d.bloq;
  get diagnostics v_x = row_count; v_n := v_n + v_x;
  return v_n;
end $$;
revoke all on function public.bloqueios_pagamento() from public, anon, authenticated;

-- Painel do Comando: mostra a cortesia (grátis até / vitalício) no quadro "Plano e usuários"
create or replace function public.meu_plano_usuarios() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); r jsonb := '[]'::jsonb; x record;
begin
  if v_uid is null then return r; end if;
  for x in select distinct o.id, o.nome, o.plano, o.titular_id, o.gratis_ate, o.vitalicio from public.organizacoes o
           where o.titular_id = v_uid or exists (select 1 from public.campos cp where cp.organizacao_id = o.id and public.tem_permissao('equipe.gerenciar', cp.id)) loop
    r := r || jsonb_build_object('id', x.id, 'nome', x.nome, 'plano', x.plano,
      'plano_nome', (select nome from public.planos_venda where codigo = x.plano),
      'titular', x.titular_id = v_uid, 'gratis_ate', x.gratis_ate, 'vitalicio', x.vitalicio,
      'usados', public.usuarios_da_org(x.id), 'limite', public.limite_usuarios_org(x.id),
      'pago_ate', (select max(a.pago_ate) from public.assinaturas a join public.planos_venda pv on pv.codigo = a.plano_codigo where a.organizacao_id = x.id and pv.publico in ('comando', 'evento') and a.status in ('ativa', 'atrasada')),
      'pode_comprar', exists (select 1 from public.assinaturas a where a.organizacao_id = x.id and a.asaas_cliente_id is not null),
      'extras', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'quantidade', a.quantidade, 'ciclo', a.ciclo, 'status', a.status, 'pago_ate', a.pago_ate, 'valor_centavos', a.valor_centavos) order by a.created_at desc)
        from public.assinaturas a where a.organizacao_id = x.id and a.plano_codigo = 'usuario_extra'
          and (a.status = 'aguardando' or a.pago_ate >= current_date)), '[]'::jsonb));
  end loop;
  return r;
end $$;
revoke all on function public.meu_plano_usuarios() from public, anon;
grant execute on function public.meu_plano_usuarios() to authenticated;
