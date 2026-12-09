-- O financeiro é de cada campo. O Admin Master (plataforma) só enxerga o de um campo se o gerente daquele campo compartilhar.
alter table public.campos add column financeiro_visivel_plataforma boolean not null default false;

create function public.gerente_do_campo(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.campo_gerentes g join public.profiles p on p.id = g.user_id and p.papel = 'gerente'
    where g.campo_id = p_campo and g.user_id = (select auth.uid()));
$$;
revoke execute on function public.gerente_do_campo(uuid) from public, anon;
grant execute on function public.gerente_do_campo(uuid) to authenticated;

create or replace function public.pode_ver_financeiro(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.gerente_do_campo(p_campo)
    or exists (select 1 from public.financeiro_permissoes where campo_id = p_campo and user_id = (select auth.uid()))
    or (public.is_admin() and exists (select 1 from public.campos where id = p_campo and financeiro_visivel_plataforma));
$$;
create or replace function public.pode_editar_financeiro(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.gerente_do_campo(p_campo)
    or exists (select 1 from public.financeiro_permissoes where campo_id = p_campo and user_id = (select auth.uid()) and nivel = 'editar');
$$;

-- Só o gerente do campo decide compartilhar; o Admin Master continua decidindo a aprovação do campo
create or replace function public.proteger_aprovacao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then new.aprovado := false; else new.aprovado := old.aprovado; end if;
  end if;
  if tg_op = 'INSERT' then
    new.financeiro_visivel_plataforma := false;
  elsif not public.gerente_do_campo(new.id) then
    new.financeiro_visivel_plataforma := old.financeiro_visivel_plataforma;
  end if;
  return new;
end $$;

alter policy lancamentos_select on public.lancamentos using (public.pode_ver_financeiro(campo_id));
alter policy lancamentos_insert on public.lancamentos with check (public.pode_editar_financeiro(campo_id));
alter policy lancamentos_update on public.lancamentos using (public.pode_editar_financeiro(campo_id)) with check (public.pode_editar_financeiro(campo_id));
alter policy lancamentos_delete on public.lancamentos using (public.pode_editar_financeiro(campo_id));

alter policy fin_perm_select on public.financeiro_permissoes using (user_id = (select auth.uid()) or public.gerente_do_campo(campo_id));
alter policy fin_perm_insert on public.financeiro_permissoes with check (public.gerente_do_campo(campo_id));
alter policy fin_perm_update on public.financeiro_permissoes using (public.gerente_do_campo(campo_id)) with check (public.gerente_do_campo(campo_id));
alter policy fin_perm_delete on public.financeiro_permissoes using (public.gerente_do_campo(campo_id));

alter policy auditoria_select on public.auditoria using (
  public.is_admin() and (tabela not in ('lancamentos', 'recorrencias', 'categorias_financeiras', 'financeiro_permissoes') or campo_id is null or public.pode_ver_financeiro(campo_id)));
alter policy auditoria_select_financeiro on public.auditoria using (
  tabela in ('lancamentos', 'recorrencias', 'categorias_financeiras', 'financeiro_permissoes') and campo_id is not null and public.pode_ver_financeiro(campo_id));

create or replace function public.financeiro_ingressos(p_campo uuid default null)
returns table (campo_id uuid, evento_id uuid, titulo text, situacao text, forma text, dia date, qtd integer, total bigint)
language sql stable security definer set search_path = '' as $$
  select e.campo_id, e.id, e.titulo,
         case when i.status in ('pago', 'utilizado') then 'recebido' else 'pendente' end,
         i.forma_pagamento::text,
         (coalesce(i.pago_em, i.created_at) at time zone 'America/Sao_Paulo')::date,
         count(*)::integer, sum(i.valor_centavos)::bigint
  from public.ingressos i join public.eventos e on e.id = i.evento_id join public.campos c on c.id = e.campo_id
  where ((p_campo is null and public.is_admin() and c.financeiro_visivel_plataforma)
      or (p_campo is not null and e.campo_id = p_campo and public.pode_ver_financeiro(p_campo)))
    and (i.status in ('pago', 'utilizado') or (i.status = 'aguardando_pagamento' and (i.expira_em is null or i.expira_em >= now())))
  group by 1, 2, 3, 4, 5, 6;
$$;
