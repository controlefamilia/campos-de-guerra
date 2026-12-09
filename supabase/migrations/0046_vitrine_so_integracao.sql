-- Vitrine só com lojas online conectadas (Nuvemshop, Shopify, ...).
-- - Nada de produto cadastrado à mão nem catálogo XML: os produtos vêm sozinhos da loja do lojista.
-- - O lojista só ESCOLHE quais produtos aparecem (ativo), até o limite do pacote.
-- - Nome, preço, foto, link e estoque são da plataforma: o lojista não edita aqui.
-- - Master passa a 100 produtos.

update public.loja_planos set limite_produtos = 100 where codigo = 'master';

-- Catálogo XML desligado
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('catalogo-pedir', 'catalogo-processar');
  end if;
end $$;
drop function if exists public.catalogo_atualizar(uuid);
drop function if exists public.catalogo_resultado(uuid);
drop function if exists public.loja_definir_catalogo(uuid, text);
drop function if exists public.catalogo_rotina(boolean);
drop function if exists public.catalogo_pedir_interno(uuid);
drop function if exists public.catalogo_processar_interno();
drop function if exists public.catalogo_processar_interno(uuid);
drop function if exists public.catalogo_pedir_interno();

-- Produtos à mão e de catálogo saem
delete from public.produtos where origem in ('manual', 'catalogo');
alter table public.produtos drop constraint if exists produtos_origem_check;
alter table public.produtos add constraint produtos_origem_check check (origem in ('nuvemshop', 'shopify', 'mercadolivre', 'shopee'));

-- A loja não cria nem apaga produto; só o servidor da integração
drop policy if exists produtos_loja_criar on public.produtos;
drop policy if exists produtos_loja_apagar on public.produtos;

-- A loja só muda a escolha (ativo), o destaque e a ordem
create or replace function public.produtos_so_escolha() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') = 'service_role' or public.is_admin() then return new; end if;
  if new.parceiro_id is distinct from old.parceiro_id or new.origem is distinct from old.origem or new.externo_id is distinct from old.externo_id
     or new.nome is distinct from old.nome or new.descricao is distinct from old.descricao or new.categoria is distinct from old.categoria
     or new.preco_centavos is distinct from old.preco_centavos or new.preco_promo_centavos is distinct from old.preco_promo_centavos
     or new.imagem_url is distinct from old.imagem_url or new.imagem_path is distinct from old.imagem_path
     or new.link is distinct from old.link or new.disponivel is distinct from old.disponivel or new.oculto is distinct from old.oculto then
    raise exception 'Os dados do produto vêm da sua loja online. Altere lá que a vitrine atualiza sozinha.';
  end if;
  if new.ativo and new.oculto then raise exception 'Este produto saiu da sua loja online e não pode ir para a vitrine.'; end if;
  return new;
end $$;
drop trigger if exists produtos_so_escolha on public.produtos;
create trigger produtos_so_escolha before update on public.produtos for each row execute function public.produtos_so_escolha();

-- Só aparece na vitrine produto de loja com a integração daquela plataforma ativa
create or replace function public.loja_conectada(p_parceiro uuid, p_plataforma text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lojas_integracoes i where i.parceiro_id = p_parceiro and i.plataforma = p_plataforma and i.status = 'ativa');
$$;

drop policy if exists produtos_ver on public.produtos;
create policy produtos_ver on public.produtos for select using (
  (ativo and public.loja_conectada(parceiro_id, origem) and exists (select 1 from public.plano_da_loja(parceiro_id)))
  or public.loja_do_usuario(parceiro_id) or public.is_admin()
);

create or replace function public.vitrine_produtos()
returns table(id uuid, nome text, descricao text, categoria text, preco_centavos integer, preco_promo_centavos integer, imagem_url text, imagem_path text,
  link text, disponivel boolean, destaque boolean, parceiro_id uuid, loja_nome text, loja_logo text, loja_cidade text, loja_uf text, cupom text)
language sql stable security definer set search_path = '' as $$
  select pr.id, pr.nome, pr.descricao, pr.categoria, pr.preco_centavos, pr.preco_promo_centavos, pr.imagem_url, pr.imagem_path,
         pr.link, pr.disponivel, pr.destaque and pl.destaques > 0, p.id, p.nome, p.logo_path, p.cidade, p.uf, p.cupom
  from public.produtos pr
  join public.parceiros p on p.id = pr.parceiro_id
  join lateral public.plano_da_loja(p.id) pl on true
  where pr.ativo and public.loja_conectada(p.id, pr.origem)
  order by (pr.destaque and pl.destaques > 0) desc, pr.disponivel desc, pr.ordem, pr.updated_at desc
  limit 2000;
$$;

-- Ao desligar a integração, os produtos daquela plataforma saem da vitrine
create or replace function public.desligar_integracao(p_parceiro uuid, p_plataforma text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or public.loja_do_usuario(p_parceiro)) then raise exception 'Esta loja não está liberada para o seu login.'; end if;
  update public.lojas_integracoes set status = 'desligada' where parceiro_id = p_parceiro and plataforma = p_plataforma;
  delete from public.lojas_tokens t using public.lojas_integracoes i
  where t.integracao_id = i.id and i.parceiro_id = p_parceiro and i.plataforma = p_plataforma;
  update public.produtos set ativo = false where parceiro_id = p_parceiro and origem = p_plataforma;
  insert into public.auditoria (quem, acao, tabela, registro_id) values (auth.uid(), 'desligou a integração ' || p_plataforma, 'parceiros', p_parceiro);
end $$;
