-- Etapa 4: vitrine de produtos das lojas parceiras, com pacotes, login da loja, catálogo automático e relatório.
-- A compra acontece no site da loja. Aqui ficam o produto, o nome da loja embaixo, as vistas, os cliques e as vendas por cupom.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

/* ---------- Pacotes ---------- */
create table if not exists public.loja_planos (
  codigo text primary key check (codigo in ('basico', 'premium', 'pro', 'master')),
  nome text not null,
  limite_produtos integer not null check (limite_produtos between 1 and 500),
  destaques integer not null default 0 check (destaques between 0 and 50),
  preco_centavos integer not null default 0 check (preco_centavos >= 0),
  ordem integer not null default 0
);
insert into public.loja_planos (codigo, nome, limite_produtos, destaques, ordem) values
  ('basico', 'Básico', 5, 0, 1), ('premium', 'Premium', 10, 0, 2), ('pro', 'Pro', 50, 0, 3), ('master', 'Master', 50, 5, 4)
on conflict (codigo) do nothing;
alter table public.loja_planos enable row level security;
grant select on public.loja_planos to anon, authenticated;
grant update on public.loja_planos to authenticated;
drop policy if exists loja_planos_ler on public.loja_planos;
drop policy if exists loja_planos_admin on public.loja_planos;
create policy loja_planos_ler on public.loja_planos for select to anon, authenticated using (true);
create policy loja_planos_admin on public.loja_planos for update to authenticated using (public.is_admin()) with check (public.is_admin());

/* ---------- Loja: pacote, cupom, catálogo e login ---------- */
alter table public.parceiros
  add column if not exists plano text references public.loja_planos(codigo),
  add column if not exists plano_ate date,
  add column if not exists cupom text,
  add column if not exists catalogo_url text,
  add column if not exists catalogo_pedido bigint,
  add column if not exists catalogo_status text,
  add column if not exists catalogo_atualizado_em timestamptz;
do $$ begin
  alter table public.parceiros add constraint parceiros_cupom_check check (cupom is null or cupom ~ '^[A-Z0-9_-]{3,30}$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.parceiros add constraint parceiros_catalogo_url_check check (catalogo_url is null or (catalogo_url ~ '^https://' and char_length(catalogo_url) <= 500));
exception when duplicate_object then null; end $$;

create table if not exists public.parceiro_usuarios (
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  criado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (parceiro_id, user_id)
);
alter table public.parceiro_usuarios enable row level security;
grant select, insert, delete on public.parceiro_usuarios to authenticated;
drop policy if exists parceiro_usuarios_ver on public.parceiro_usuarios;
drop policy if exists parceiro_usuarios_admin_criar on public.parceiro_usuarios;
drop policy if exists parceiro_usuarios_admin_apagar on public.parceiro_usuarios;
create policy parceiro_usuarios_ver on public.parceiro_usuarios for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy parceiro_usuarios_admin_criar on public.parceiro_usuarios for insert to authenticated with check (public.is_admin());
create policy parceiro_usuarios_admin_apagar on public.parceiro_usuarios for delete to authenticated using (public.is_admin());

create or replace function public.loja_do_usuario(p_parceiro uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (select 1 from public.parceiro_usuarios u where u.parceiro_id = p_parceiro and u.user_id = auth.uid());
$$;

-- Pacote em vigor: com plano escolhido, loja ativa e validade não vencida
create or replace function public.plano_da_loja(p_parceiro uuid)
returns table (codigo text, nome text, limite_produtos integer, destaques integer, plano_ate date)
language sql stable security definer set search_path = '' as $$
  select l.codigo, l.nome, l.limite_produtos, l.destaques, p.plano_ate
  from public.parceiros p join public.loja_planos l on l.codigo = p.plano
  where p.id = p_parceiro and p.ativo and (p.plano_ate is null or p.plano_ate >= current_date);
$$;

-- Dados da própria loja (para a tela "Minha loja"), sem as notas internas da plataforma
create or replace function public.minhas_lojas()
returns table (id uuid, nome text, logo_path text, site_url text, cupom text, catalogo_url text, catalogo_status text, catalogo_atualizado_em timestamptz,
               plano text, plano_nome text, limite_produtos integer, destaques integer, plano_ate date, ativo boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nome, p.logo_path, p.site_url, p.cupom, p.catalogo_url, p.catalogo_status, p.catalogo_atualizado_em,
         p.plano, l.nome, l.limite_produtos, l.destaques, p.plano_ate, p.ativo
  from public.parceiros p left join public.loja_planos l on l.codigo = p.plano
  where exists (select 1 from public.parceiro_usuarios u where u.parceiro_id = p.id and u.user_id = auth.uid())
  order by p.nome;
$$;

-- A loja muda só o endereço do catálogo; pacote, cupom e validade são da plataforma
create or replace function public.loja_definir_catalogo(p_parceiro uuid, p_url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.loja_do_usuario(p_parceiro) then raise exception 'Esta loja não está liberada para o seu login.'; end if;
  p_url := nullif(btrim(coalesce(p_url, '')), '');
  if p_url is not null and (p_url !~ '^https://' or char_length(p_url) > 500) then raise exception 'O endereço do catálogo precisa começar com https://'; end if;
  update public.parceiros set catalogo_url = p_url, catalogo_status = case when p_url is null then null else 'Endereço salvo. Toque em "Atualizar agora".' end where id = p_parceiro;
end $$;

/* ---------- Produtos ---------- */
create table if not exists public.produtos (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  origem text not null default 'manual' check (origem in ('manual', 'catalogo')),
  externo_id text,
  nome text not null check (char_length(nome) between 2 and 160),
  descricao text check (descricao is null or char_length(descricao) <= 2000),
  categoria text check (categoria is null or char_length(categoria) <= 60),
  preco_centavos integer check (preco_centavos is null or preco_centavos >= 0),
  preco_promo_centavos integer check (preco_promo_centavos is null or preco_promo_centavos >= 0),
  imagem_url text check (imagem_url is null or (imagem_url ~ '^https://' and char_length(imagem_url) <= 800)),
  imagem_path text,
  link text not null check (link ~ '^https://' and char_length(link) <= 800),
  disponivel boolean not null default true,
  ativo boolean not null default true,
  destaque boolean not null default false,
  oculto boolean not null default false,
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (parceiro_id, origem, externo_id)
);
alter table public.produtos add column if not exists oculto boolean not null default false; -- produto do catálogo que a loja tirou da vitrine
create index if not exists produtos_parceiro_idx on public.produtos (parceiro_id);

-- Limites do pacote: quantos produtos ativos e quantos destaques
create or replace function public.produtos_limites() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_limite integer; v_dest integer; v_qtd integer;
begin
  new.updated_at := now();
  -- Na leitura do catálogo os produtos são desligados e religados: o destaque escolhido pela loja é mantido
  if not new.ativo then
    if coalesce(current_setting('abb.catalogo', true), '') <> '1' then new.destaque := false; end if;
    return new;
  end if;
  select limite_produtos, destaques into v_limite, v_dest from public.plano_da_loja(new.parceiro_id);
  if v_limite is null then raise exception 'A loja não tem pacote ativo. Fale com a plataforma para ativar.'; end if;
  select count(*) into v_qtd from public.produtos where parceiro_id = new.parceiro_id and ativo and id <> new.id;
  if v_qtd + 1 > v_limite then raise exception 'O seu pacote permite até % produtos ativos na vitrine.', v_limite; end if;
  if new.destaque then
    if coalesce(v_dest, 0) = 0 then raise exception 'Destaques fazem parte do pacote Master.'; end if;
    select count(*) into v_qtd from public.produtos where parceiro_id = new.parceiro_id and ativo and destaque and id <> new.id;
    if v_qtd + 1 > v_dest then raise exception 'O seu pacote permite até % produtos em destaque.', v_dest; end if;
  end if;
  return new;
end $$;
drop trigger if exists produtos_limites on public.produtos;
create trigger produtos_limites before insert or update on public.produtos for each row execute function public.produtos_limites();

alter table public.produtos enable row level security;
revoke all on public.produtos from anon, authenticated;
grant select on public.produtos to anon, authenticated;
grant insert, update, delete on public.produtos to authenticated;
drop policy if exists produtos_ver on public.produtos;
drop policy if exists produtos_loja_criar on public.produtos;
drop policy if exists produtos_loja_editar on public.produtos;
drop policy if exists produtos_loja_apagar on public.produtos;
create policy produtos_ver on public.produtos for select to anon, authenticated using (
  (ativo and exists (select 1 from public.plano_da_loja(parceiro_id))) or public.loja_do_usuario(parceiro_id));
create policy produtos_loja_criar on public.produtos for insert to authenticated with check (public.loja_do_usuario(parceiro_id) and origem = 'manual');
create policy produtos_loja_editar on public.produtos for update to authenticated using (public.loja_do_usuario(parceiro_id)) with check (public.loja_do_usuario(parceiro_id));
create policy produtos_loja_apagar on public.produtos for delete to authenticated using (public.loja_do_usuario(parceiro_id));

-- Fotos enviadas pela loja: midia/lojas/<id da loja>/...
drop policy if exists midia_loja_enviar on storage.objects;
drop policy if exists midia_loja_apagar on storage.objects;
create policy midia_loja_enviar on storage.objects for insert to authenticated with check (
  bucket_id = 'midia' and (storage.foldername(name))[1] = 'lojas' and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
  and public.loja_do_usuario(((storage.foldername(name))[2])::uuid));
create policy midia_loja_apagar on storage.objects for delete to authenticated using (
  bucket_id = 'midia' and (storage.foldername(name))[1] = 'lojas' and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
  and public.loja_do_usuario(((storage.foldername(name))[2])::uuid));

-- Vitrine pública: produtos ativos de lojas com pacote em vigor, destaques do Master primeiro
create or replace function public.vitrine_produtos()
returns table (id uuid, nome text, descricao text, categoria text, preco_centavos integer, preco_promo_centavos integer, imagem_url text, imagem_path text,
               link text, disponivel boolean, destaque boolean, parceiro_id uuid, loja_nome text, loja_logo text, loja_cidade text, loja_uf text, cupom text)
language sql stable security definer set search_path = '' as $$
  select pr.id, pr.nome, pr.descricao, pr.categoria, pr.preco_centavos, pr.preco_promo_centavos, pr.imagem_url, pr.imagem_path,
         pr.link, pr.disponivel, pr.destaque and pl.destaques > 0, p.id, p.nome, p.logo_path, p.cidade, p.uf, p.cupom
  from public.produtos pr
  join public.parceiros p on p.id = pr.parceiro_id
  join lateral public.plano_da_loja(p.id) pl on true
  where pr.ativo
  order by (pr.destaque and pl.destaques > 0) desc, pr.disponivel desc, pr.ordem, pr.updated_at desc
  limit 1000;
$$;
grant execute on function public.vitrine_produtos() to anon, authenticated;

/* ---------- Vistas e cliques ---------- */
create table if not exists public.produto_metricas (
  produto_id uuid not null references public.produtos(id) on delete cascade,
  dia date not null default current_date,
  vistas integer not null default 0,
  cliques integer not null default 0,
  primary key (produto_id, dia)
);
alter table public.produto_metricas enable row level security;
revoke all on public.produto_metricas from anon, authenticated;
grant select on public.produto_metricas to authenticated;
drop policy if exists produto_metricas_ver on public.produto_metricas;
create policy produto_metricas_ver on public.produto_metricas for select to authenticated using (
  exists (select 1 from public.produtos pr where pr.id = produto_id and public.loja_do_usuario(pr.parceiro_id)));

create or replace function public.registrar_produto(p_produtos uuid[], p_tipo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_tipo not in ('vista', 'clique') or p_produtos is null or cardinality(p_produtos) = 0 then return; end if;
  if cardinality(p_produtos) > 200 then p_produtos := p_produtos[1:200]; end if;
  insert into public.produto_metricas (produto_id, dia, vistas, cliques)
  select pr.id, current_date, case when p_tipo = 'vista' then 1 else 0 end, case when p_tipo = 'clique' then 1 else 0 end
  from public.produtos pr where pr.id = any (p_produtos) and pr.ativo
  on conflict (produto_id, dia) do update set vistas = produto_metricas.vistas + excluded.vistas, cliques = produto_metricas.cliques + excluded.cliques;
end $$;
revoke all on function public.registrar_produto(uuid[], text) from public;
grant execute on function public.registrar_produto(uuid[], text) to anon, authenticated;

/* ---------- Vendas pelo cupom (informadas pela loja) ---------- */
create table if not exists public.loja_vendas_cupom (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  pedidos integer not null check (pedidos >= 0),
  valor_centavos integer not null check (valor_centavos >= 0),
  observacao text check (observacao is null or char_length(observacao) <= 300),
  informado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (parceiro_id, mes)
);
alter table public.loja_vendas_cupom enable row level security;
revoke all on public.loja_vendas_cupom from anon, authenticated;
grant select, insert, update, delete on public.loja_vendas_cupom to authenticated;
drop policy if exists loja_vendas_ver on public.loja_vendas_cupom;
drop policy if exists loja_vendas_criar on public.loja_vendas_cupom;
drop policy if exists loja_vendas_editar on public.loja_vendas_cupom;
drop policy if exists loja_vendas_apagar on public.loja_vendas_cupom;
create policy loja_vendas_ver on public.loja_vendas_cupom for select to authenticated using (public.loja_do_usuario(parceiro_id));
create policy loja_vendas_criar on public.loja_vendas_cupom for insert to authenticated with check (public.loja_do_usuario(parceiro_id));
create policy loja_vendas_editar on public.loja_vendas_cupom for update to authenticated using (public.loja_do_usuario(parceiro_id)) with check (public.loja_do_usuario(parceiro_id));
create policy loja_vendas_apagar on public.loja_vendas_cupom for delete to authenticated using (public.loja_do_usuario(parceiro_id));

/* ---------- Catálogo automático (feed de produtos no padrão do Google Shopping) ---------- */
create or replace function public.texto_xml(p xml) returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(replace(replace(replace(replace(replace(replace(coalesce(p::text, ''),
    '<![CDATA[', ''), ']]>', ''), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&amp;', '&')), '');
$$;
create or replace function public.preco_feed(p text) returns integer
language plpgsql immutable set search_path = '' as $$
declare s text := regexp_replace(coalesce(p, ''), '[^0-9.,]', '', 'g');
begin
  if s = '' then return null; end if;
  if s ~ ',' and s ~ '\.' then s := replace(replace(s, '.', ''), ',', '.');
  elsif s ~ ',' then s := replace(s, ',', '.'); end if;
  return round(s::numeric * 100)::integer;
exception when others then return null;
end $$;

create or replace function public.catalogo_pedir_interno(p_parceiro uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_id bigint;
begin
  select catalogo_url into v_url from public.parceiros where id = p_parceiro;
  if v_url is null then return; end if;
  select net.http_get(url := v_url, timeout_milliseconds := 30000) into v_id;
  update public.parceiros set catalogo_pedido = v_id, catalogo_status = 'Buscando o catálogo…' where id = p_parceiro;
end $$;

create or replace function public.catalogo_processar_interno(p_parceiro uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_pedido bigint; v_codigo integer; v_corpo text; v_doc xml; v_n integer; i integer; b text;
  ns text[] := array[array['g', 'http://base.google.com/ns/1.0'], array['a', 'http://www.w3.org/2005/Atom']];
  v_limite integer; v_manuais integer; v_vagas integer; v_total integer := 0; v_ativos integer := 0; v_ids text[] := '{}';
  v_ext text; v_nome text; v_link text; v_img text; v_preco integer; v_promo integer; v_disp text; v_cat text; v_desc text; v_status text; v_ok boolean; v_ocultos integer := 0;
begin
  perform set_config('abb.catalogo', '1', true);
  select catalogo_pedido into v_pedido from public.parceiros where id = p_parceiro;
  if v_pedido is null then return 'sem pedido'; end if;
  select status_code, content into v_codigo, v_corpo from net._http_response where id = v_pedido;
  if not found then return 'aguardando'; end if;
  if v_codigo is distinct from 200 or v_corpo is null then
    v_status := 'Não foi possível abrir o catálogo (resposta ' || coalesce(v_codigo::text, 'sem resposta') || '). Confira o endereço.';
  else
    begin
      v_doc := xmlparse(document regexp_replace(v_corpo, '^﻿', ''));
    exception when others then v_doc := null; end;
    if v_doc is null then
      v_status := 'O endereço não devolveu um catálogo em XML. Use o feed de produtos do Google Shopping da sua loja.';
    else
      v_n := coalesce(((xpath('count(//item | //a:entry)', v_doc, ns))[1]::text)::numeric::integer, 0);
      select limite_produtos into v_limite from public.plano_da_loja(p_parceiro);
      select count(*) into v_manuais from public.produtos where parceiro_id = p_parceiro and origem = 'manual' and ativo;
      v_vagas := greatest(coalesce(v_limite, 0) - v_manuais, 0);
      -- desliga o catálogo antigo antes de religar na ordem do feed (o limite é conferido produto a produto)
      update public.produtos set ativo = false where parceiro_id = p_parceiro and origem = 'catalogo';
      for i in 1 .. least(v_n, 2000) loop
        b := '(//item | //a:entry)[' || i || ']/';
        v_ext := coalesce(public.texto_xml((xpath(b || 'g:id/text()', v_doc, ns))[1]), public.texto_xml((xpath(b || 'a:id/text()', v_doc, ns))[1]), public.texto_xml((xpath(b || 'guid/text()', v_doc, ns))[1]));
        v_nome := coalesce(public.texto_xml((xpath(b || 'g:title/text()', v_doc, ns))[1]), public.texto_xml((xpath(b || 'title/text()', v_doc, ns))[1]), public.texto_xml((xpath(b || 'a:title/text()', v_doc, ns))[1]));
        v_link := coalesce(public.texto_xml((xpath(b || 'g:link/text()', v_doc, ns))[1]), public.texto_xml((xpath(b || 'link/text()', v_doc, ns))[1]), public.texto_xml((xpath(b || 'a:link/@href', v_doc, ns))[1]));
        v_img := public.texto_xml((xpath(b || 'g:image_link/text()', v_doc, ns))[1]);
        v_preco := public.preco_feed(public.texto_xml((xpath(b || 'g:price/text()', v_doc, ns))[1]));
        v_promo := public.preco_feed(public.texto_xml((xpath(b || 'g:sale_price/text()', v_doc, ns))[1]));
        v_disp := lower(coalesce(public.texto_xml((xpath(b || 'g:availability/text()', v_doc, ns))[1]), 'in stock'));
        v_cat := left(coalesce(public.texto_xml((xpath(b || 'g:product_type/text()', v_doc, ns))[1]), public.texto_xml((xpath(b || 'g:google_product_category/text()', v_doc, ns))[1])), 60);
        v_desc := left(coalesce(public.texto_xml((xpath(b || 'g:description/text()', v_doc, ns))[1]), public.texto_xml((xpath(b || 'description/text()', v_doc, ns))[1])), 2000);
        continue when v_ext is null or v_nome is null or v_link is null or v_link !~ '^https://' or v_ext = any (v_ids);
        v_ids := v_ids || v_ext; v_total := v_total + 1;
        if v_img is not null and v_img !~ '^https://' then v_img := null; end if;
        if v_promo is not null and v_preco is not null and v_promo >= v_preco then v_promo := null; end if;
        insert into public.produtos (parceiro_id, origem, externo_id, nome, descricao, categoria, preco_centavos, preco_promo_centavos, imagem_url, link, disponivel, ativo, ordem)
        values (p_parceiro, 'catalogo', left(v_ext, 200), left(v_nome, 160), v_desc, nullif(btrim(split_part(v_cat, '>', 1)), ''), v_preco, v_promo, left(v_img, 800), left(v_link, 800),
                v_disp not in ('out of stock', 'out_of_stock', 'fora de estoque'), v_ativos < v_vagas, v_total)
        on conflict (parceiro_id, origem, externo_id) do update set nome = excluded.nome, descricao = excluded.descricao, categoria = excluded.categoria,
          preco_centavos = excluded.preco_centavos, preco_promo_centavos = excluded.preco_promo_centavos, imagem_url = excluded.imagem_url, link = excluded.link,
          disponivel = excluded.disponivel, ativo = excluded.ativo and not public.produtos.oculto, ordem = excluded.ordem
        returning ativo into v_ok;
        if v_ok then v_ativos := v_ativos + 1; end if;
      end loop;
      delete from public.produtos where parceiro_id = p_parceiro and origem = 'catalogo' and not (externo_id = any (v_ids));
      select count(*) into v_ocultos from public.produtos where parceiro_id = p_parceiro and origem = 'catalogo' and oculto;
      v_status := case when v_total = 0 then 'Catálogo lido, mas nenhum produto válido encontrado (cada produto precisa de id, título e link https).'
        else v_total || ' produtos no catálogo, ' || v_ativos || ' na vitrine'
          || case when v_ocultos > 0 then ', ' || v_ocultos || ' tirado(s) da vitrine pela loja' else '' end
          || case when v_total > v_ativos + v_ocultos then ' (o restante ficou de fora pelo limite do pacote).' else '.' end end;
    end if;
  end if;
  update public.parceiros set catalogo_pedido = null, catalogo_status = v_status, catalogo_atualizado_em = now() where id = p_parceiro;
  perform set_config('abb.catalogo', '', true);
  return v_status;
end $$;

-- Chamadas da tela da loja (conferem o login)
create or replace function public.catalogo_atualizar(p_parceiro uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.loja_do_usuario(p_parceiro) then raise exception 'Esta loja não está liberada para o seu login.'; end if;
  if (select catalogo_url from public.parceiros where id = p_parceiro) is null then raise exception 'Salve o endereço do catálogo primeiro.'; end if;
  perform public.catalogo_pedir_interno(p_parceiro);
end $$;
create or replace function public.catalogo_resultado(p_parceiro uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.loja_do_usuario(p_parceiro) then raise exception 'Esta loja não está liberada para o seu login.'; end if;
  return public.catalogo_processar_interno(p_parceiro);
end $$;

-- Rotina diária e conclusão das buscas pendentes
create or replace function public.catalogo_rotina(p_pedir boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from public.parceiros where catalogo_url is not null and ativo and (p_pedir or catalogo_pedido is not null) loop
    begin
      if p_pedir then perform public.catalogo_pedir_interno(r.id); else perform public.catalogo_processar_interno(r.id); end if;
    exception when others then
      update public.parceiros set catalogo_pedido = null, catalogo_status = 'Erro ao ler o catálogo: ' || left(sqlerrm, 200) where id = r.id;
    end;
  end loop;
end $$;

revoke all on function public.catalogo_pedir_interno(uuid) from public, anon, authenticated;
revoke all on function public.catalogo_processar_interno(uuid) from public, anon, authenticated;
revoke all on function public.catalogo_rotina(boolean) from public, anon, authenticated;
revoke all on function public.catalogo_atualizar(uuid) from public, anon;
revoke all on function public.catalogo_resultado(uuid) from public, anon;
revoke all on function public.loja_definir_catalogo(uuid, text) from public, anon;
revoke all on function public.minhas_lojas() from public, anon;
grant execute on function public.catalogo_atualizar(uuid) to authenticated;
grant execute on function public.catalogo_resultado(uuid) to authenticated;
grant execute on function public.loja_definir_catalogo(uuid, text) to authenticated;
grant execute on function public.minhas_lojas() to authenticated;

do $$ begin
  perform cron.unschedule('catalogo-pedir') where exists (select 1 from cron.job where jobname = 'catalogo-pedir');
  perform cron.unschedule('catalogo-processar') where exists (select 1 from cron.job where jobname = 'catalogo-processar');
end $$;
select cron.schedule('catalogo-pedir', '7 9 * * *', 'select public.catalogo_rotina(true)');      -- 6h07 em Brasília
select cron.schedule('catalogo-processar', '*/10 * * * *', 'select public.catalogo_rotina(false)');
