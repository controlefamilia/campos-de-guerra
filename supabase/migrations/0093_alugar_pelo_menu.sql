-- 0093 · Menu Aluguéis > Alugar equipamento: lista os campos que alugam pelo site
create or replace function public.campos_aluguel_site()
returns table (id uuid, nome text, cidade text, uf text, banner_path text, slug text, online boolean, itens int)
language sql stable security definer set search_path = '' as $$
  select c.id, c.nome, c.cidade, c.uf, c.banner_path, c.slug,
    (c.pix_automatico and exists (select 1 from public.campo_asaas a where a.campo_id = c.id)) as online,
    (select count(*) from public.equipamentos e where e.campo_id = c.id and e.ativo)::int as itens
  from public.campos c
  where c.ativo and c.aprovado and c.aluguel_pelo_site
    and exists (select 1 from public.equipamentos e where e.campo_id = c.id and e.ativo)
  order by c.nome;
$$;
revoke all on function public.campos_aluguel_site() from public;
grant execute on function public.campos_aluguel_site() to anon, authenticated;
