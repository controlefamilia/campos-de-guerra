alter function public.equipe_detalhe(uuid) rename to equipe_detalhe_base;
revoke all on function public.equipe_detalhe_base(uuid) from public, anon, authenticated;
create or replace function public.equipe_detalhe(p_equipe uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (b - 'membros') || jsonb_build_object('lista_membros', b -> 'membros', 'membros', (select count(*) from public.equipe_membros m where m.equipe_id = p_equipe))
  from (select public.equipe_detalhe_base(p_equipe) as b) x where b is not null;
$$;
grant execute on function public.equipe_detalhe(uuid) to anon, authenticated;
