-- Busca de operadores "como Instagram": sem diferença de acento e maiúscula, palavras em qualquer ordem,
-- pedaço do nome, do usuário, do nickname ou do #número, e tolerância a erro de digitação.
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create or replace function public.norm_busca(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, '')))
$$;

-- Nota de 0 a 1 de quanto o termo casa com o texto (0 = não casa).
create or replace function public.nota_busca(alvo text, termo text) returns real
language plpgsql immutable parallel safe set search_path = '' as $$
declare
  a text := public.norm_busca(alvo);
  t text := btrim(regexp_replace(public.norm_busca(termo), '[^a-z0-9]+', ' ', 'g'));
  w text; todas boolean := true; s real;
begin
  if t = '' then return 0; end if;
  foreach w in array regexp_split_to_array(t, '\s+') loop
    if position(w in a) = 0 then todas := false; exit; end if;
  end loop;
  if todas then
    if a like t || '%' then return 1.0; end if;
    if a ~ ('(^|[^a-z0-9])' || split_part(t, ' ', 1)) then return 0.8; end if;
    return 0.6;
  end if;
  if char_length(t) < 3 then return 0; end if;
  s := extensions.word_similarity(t, a);
  if s >= 0.45 then return s * 0.55; end if;
  return 0;
end $$;

create or replace function public.buscar_pessoas(p_termo text, p_limite integer default 12)
returns table(id uuid, nome text, usuario text, codigo integer, avatar_path text, cidade text, uf text, email text)
language plpgsql stable security definer set search_path = '' as $$
declare
  t text := lower(btrim(coalesce(p_termo, '')));
  num int; dig text; txt text;
  equipe boolean := public.is_admin() or exists (select 1 from public.permissoes pm where pm.user_id = (select auth.uid()));
begin
  if (select auth.uid()) is null then raise exception 'Entre na sua conta para buscar.'; end if;
  t := regexp_replace(t, '^@', '');
  if char_length(t) < 2 then return; end if;
  num := nullif(substring(t from '#?(\d{4,6})$'), '')::int;
  dig := substring(t from '^#?(\d{2,6})$');
  txt := split_part(t, '#', 1);
  return query
    select x.id, x.nome, x.usuario, x.codigo, x.avatar_path, x.cidade, x.uf, x.email from (
      select p.id, p.nome, p.usuario, p.codigo,
             case when equipe or p.mostrar_foto then p.avatar_path end as avatar_path,
             case when equipe or p.mostrar_cidade then p.cidade end as cidade,
             case when equipe or p.mostrar_cidade then p.uf end as uf,
             case when equipe then p.email end as email,
             greatest(
               case when num is not null and p.codigo = num then 2.0 else 0 end,
               case when dig is not null and p.codigo::text like dig || '%' then 0.9 else 0 end,
               case when equipe and lower(p.email) = t then 1.5
                    when equipe and position('@' in t) > 0 and lower(p.email) like t || '%' then 0.9 else 0 end,
               case when txt <> '' and (num is null or position('#' in t) = 0)
                    then public.nota_busca(coalesce(p.nome, '') || ' ' || coalesce(p.usuario, '') || ' ' || coalesce(p.nickname, ''), txt) else 0 end
             ) as nota
      from public.profiles p
      where not coalesce(p.perfil_suspenso, false) and p.papel <> 'admin'
        and (equipe or p.perfil_publico or p.id = (select auth.uid()))
        and (num is null or position('#' in t) = 0 or p.codigo = num)
    ) x
    where x.nota > 0
    order by x.nota desc, x.nome
    limit least(greatest(coalesce(p_limite, 12), 1), 30);
end $$;

create or replace function public.buscar_operadores(p_termo text default '', p_uf text default null, p_classe text default null, p_limite integer default 30, p_pagina integer default 0)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  with t as (select lower(regexp_replace(btrim(coalesce(p_termo, '')), '^[@#]', '')) termo,
                    nullif(substring(btrim(coalesce(p_termo, '')) from '#?(\d{4,6})$'), '')::int num,
                    substring(btrim(coalesce(p_termo, '')) from '^#?(\d{2,6})$') dig),
  base as (
    select p, greatest(
             case when t.num is not null and p.codigo = t.num then 2.0 else 0 end,
             case when t.dig is not null and p.codigo::text like t.dig || '%' then 0.9 else 0 end,
             public.nota_busca(coalesce(p.nome, '') || ' ' || coalesce(p.usuario, '') || ' ' || coalesce(p.nickname, ''), split_part(t.termo, '#', 1))
           ) as nota, t.termo
    from public.profiles p, t
    where p.perfil_publico and not p.perfil_suspenso and p.nickname is not null and p.papel <> 'admin'
      and (t.num is null or position('#' in t.termo) = 0 or p.codigo = t.num)
      and (p_uf is null or (p.mostrar_cidade and p.uf = upper(p_uf)))
      and (p_classe is null or p.classe_preferida = p_classe)
      and not exists (select 1 from public.bloqueios b where b.user_id = p.id and b.bloqueado_id = (select auth.uid()))
  )
  select public.cartao_operador(b.p, false) || jsonb_build_object('codigo', (b.p).codigo, 'usuario', (b.p).usuario)
  from base b
  where b.termo = '' or b.nota > 0
  order by b.nota desc, lower((b.p).nickname)
  limit least(greatest(p_limite, 1), 50) offset greatest(p_pagina, 0) * least(greatest(p_limite, 1), 50);
$$;

-- Comprar ou passar ingresso: além de nickname/usuário/email exatos, aceita o id escolhido na lista de sugestões.
create or replace function public.buscar_operador_compra(p_termo text)
returns table(id uuid, nome text, nickname text, menor boolean, impedimento text)
language plpgsql stable security definer set search_path = '' as $$
declare t text := lower(btrim(coalesce(p_termo, '')));
begin
  if (select auth.uid()) is null then raise exception 'Entre na sua conta.'; end if;
  if char_length(t) < 3 then return; end if;
  return query
    select p.id, p.nome, p.nickname, p.responsavel_id is not null,
      coalesce(public.operador_impedido(p.id), case when p.responsavel_id is not null and p.responsavel_id <> (select auth.uid()) then 'Ingresso de menor só pode ser comprado pelo responsável dele.' end)
    from public.profiles p
    where (lower(p.nickname) = t or lower(p.email) = t or lower(p.usuario) = t
           or (t ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and p.id = t::uuid))
      and p.papel = 'cliente'
    limit 1;
end $$;

-- Portaria: nome sem acento e em qualquer ordem, ou pedaço do telefone.
create or replace function public.portaria_buscar(p_evento uuid, p_termo text default '')
returns table(id uuid, codigo uuid, participante text, comprador text, telefone text, status public.ingresso_status, forma public.forma_pagamento, valor_centavos integer, checkin_em timestamptz, checkout_em timestamptz, expirada boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.codigo, coalesce(i.participante_nome, p.nome), p.nome, coalesce(i.participante_telefone, p.telefone), i.status, i.forma_pagamento,
         i.valor_centavos, i.checkin_em, i.checkout_em,
         i.status = 'aguardando_pagamento' and i.expira_em is not null and i.expira_em < now()
  from public.ingressos i left join public.profiles p on p.id = i.cliente_id
  where i.evento_id = p_evento and public.pode_ler_qr(p_evento) and i.status <> 'cancelado'
    and (coalesce(btrim(p_termo), '') = ''
      or public.nota_busca(coalesce(i.participante_nome, '') || ' ' || coalesce(p.nome, '') || ' ' || coalesce(p.usuario, '') || ' ' || coalesce(p.nickname, ''), p_termo) > 0
      or regexp_replace(coalesce(i.participante_telefone, '') || ' ' || coalesce(p.telefone, ''), '\D', '', 'g') like '%' || nullif(regexp_replace(btrim(p_termo), '\D', '', 'g'), '') || '%')
  order by coalesce(i.participante_nome, p.nome)
  limit 200;
$$;
