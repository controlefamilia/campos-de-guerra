-- Busca pública de operadores: nickname, usuário, nome ou número (#12345); o cartão mostra o número
create or replace function public.buscar_operadores(p_termo text default '', p_uf text default null, p_classe text default null, p_limite integer default 30, p_pagina integer default 0)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  with t as (select lower(regexp_replace(replace(replace(trim(coalesce(p_termo, '')), '%', ''), '_', '\_'), '^[@#]', '')) termo,
                    nullif(substring(trim(coalesce(p_termo, '')) from '#?(\d{4,6})$'), '')::int num)
  select public.cartao_operador(p, false) || jsonb_build_object('codigo', p.codigo, 'usuario', p.usuario) from public.profiles p, t
  where p.perfil_publico and not p.perfil_suspenso and p.nickname is not null
    and (t.termo = '' or (t.num is not null and p.codigo = t.num)
      or lower(p.nickname) like '%' || split_part(t.termo, '#', 1) || '%'
      or lower(coalesce(p.usuario, '')) like '%' || split_part(t.termo, '#', 1) || '%'
      or lower(p.nome) like '%' || split_part(t.termo, '#', 1) || '%')
    and (t.num is null or p.codigo = t.num or position('#' in t.termo) = 0)
    and (p_uf is null or (p.mostrar_cidade and p.uf = upper(p_uf)))
    and (p_classe is null or p.classe_preferida = p_classe)
    and not exists (select 1 from public.bloqueios b where b.user_id = p.id and b.bloqueado_id = (select auth.uid()))
  order by (t.num is not null and p.codigo = t.num) desc, lower(p.nickname)
  limit least(greatest(p_limite, 1), 50) offset greatest(p_pagina, 0) * least(greatest(p_limite, 1), 50);
$$;
