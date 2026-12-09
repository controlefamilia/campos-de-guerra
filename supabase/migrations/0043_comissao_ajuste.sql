-- Correção: preencher a % dos meses que ainda não tinham, mesmo em atualização
create or replace function public.vendas_cupom_comissao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    -- a loja não escolhe a própria %: vale a do pacote; só o Admin Master corrige um mês já lançado
    new.comissao_pct := case when tg_op = 'UPDATE' then old.comissao_pct else null end;
  end if;
  if new.comissao_pct is null then
    select lp.comissao_pct into new.comissao_pct
    from public.parceiros p join public.loja_planos lp on lp.codigo = p.plano where p.id = new.parceiro_id;
    new.comissao_pct := coalesce(new.comissao_pct, 0);
  end if;
  return new;
end $$;
update public.loja_vendas_cupom set comissao_pct = null where comissao_pct is null;
