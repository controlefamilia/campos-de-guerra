-- Dados da própria conta de Comando para preencher a assinatura (só o titular vê)
create or replace function public.minha_org_resumo() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'nome', o.nome, 'documento', o.documento, 'plano', o.plano, 'gratis_ate', o.gratis_ate, 'vitalicio', o.vitalicio, 'plano_efetivo', public.plano_efetivo(o.id))
  from public.organizacoes o where o.titular_id = auth.uid() order by o.created_at limit 1;
$$;
revoke all on function public.minha_org_resumo() from public;
grant execute on function public.minha_org_resumo() to authenticated;
