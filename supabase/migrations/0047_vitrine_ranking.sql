-- Ordem da vitrine pelo pacote, de forma justa:
-- 1) Destaques do Master primeiro.
-- 2) Depois os produtos se intercalam entre as lojas, com peso pelo pacote
--    (Básico 1, Premium 2, Pro 3, Master 4): a cada produto de uma loja Básico,
--    uma loja Master mostra 4. Nenhuma loja enche a página sozinha.
-- 3) Empate entre lojas do mesmo pacote: rodízio diário (cada dia uma começa na frente).
-- 4) Produtos sem estoque vão para o fim.
create or replace function public.vitrine_produtos()
returns table(id uuid, nome text, descricao text, categoria text, preco_centavos integer, preco_promo_centavos integer, imagem_url text, imagem_path text,
  link text, disponivel boolean, destaque boolean, parceiro_id uuid, loja_nome text, loja_logo text, loja_cidade text, loja_uf text, cupom text)
language sql stable security definer set search_path = '' as $$
  with base as (
    select pr.*, p.nome as loja_nome, p.logo_path, p.cidade, p.uf, p.cupom,
           (pr.destaque and pl.destaques > 0) as dest,
           greatest(coalesce(lp.ordem, 1), 1) as peso,
           row_number() over (partition by pr.parceiro_id order by pr.disponivel desc, (pr.destaque and pl.destaques > 0) desc, pr.ordem, pr.updated_at desc) as pos_loja
    from public.produtos pr
    join public.parceiros p on p.id = pr.parceiro_id
    join lateral public.plano_da_loja(p.id) pl on true
    left join public.loja_planos lp on lp.codigo = pl.codigo
    where pr.ativo and public.loja_conectada(p.id, pr.origem)
  )
  select b.id, b.nome, b.descricao, b.categoria, b.preco_centavos, b.preco_promo_centavos, b.imagem_url, b.imagem_path,
         b.link, b.disponivel, b.dest, b.parceiro_id, b.loja_nome, b.logo_path, b.cidade, b.uf, b.cupom
  from base b
  order by b.dest desc, b.disponivel desc,
           ceil(b.pos_loja::numeric / b.peso),
           b.peso desc,
           md5(b.parceiro_id::text || current_date::text),
           b.pos_loja
  limit 2000;
$$;
