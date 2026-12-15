-- Endereços com nome: airsoftbasebrasil.com.br/nome-do-campo e /nome-do-campo/nome-do-jogo (sem códigos e sem #).
-- O endereço é criado uma vez, a partir do nome, e não muda depois (links já compartilhados continuam valendo).

create or replace function public.texto_endereco(t text) returns text
language sql immutable set search_path = '' as $$
  select trim(both '-' from regexp_replace(lower(translate(coalesce(t, ''),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '[^a-z0-9]+', '-', 'g'));
$$;

-- Palavras que já são páginas do site: um campo com esse nome ganha "-airsoft" no fim
create or replace function public.endereco_reservado(s text) returns boolean
language sql immutable set search_path = '' as $$
  select s = any (array['aar','airsoft','alugueis','app','assinar','ativar','avisos','beneficios','cadastro','calculadora','campo','campos','cancelamento','carteira',
    'comparar','convite','dependentes','em-jogo','entrar','evento','eventos','guia','hall','ingressos','lojas','loja','meus-times','minha-loja','minha-unidade',
    'operador','operadores','pagar','painel','planos','privacidade','recuperar','resultado','seguranca','senha','termos','unidade','unidades','uso',
    'equipe','admin','assets','vendor','functions','sitemap-xml','robots-txt','favicon-ico','manifest-webmanifest','sw-js','jogo','jogos','s','api',
    'login','conta','perfil','ajuda','suporte','contato','sobre','blog','transmissao','tv','missao','vitrine','teste']);
$$;
revoke all on function public.texto_endereco(text), public.endereco_reservado(text) from public, anon, authenticated;

alter table public.campos add column if not exists slug text;
alter table public.eventos add column if not exists slug text;

create or replace function public.novo_slug_campo(p_nome text, p_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare base text; tentativa text; n int := 1;
begin
  base := left(public.texto_endereco(p_nome), 60);
  if base = '' then base := 'campo'; end if;
  if public.endereco_reservado(base) then base := base || '-airsoft'; end if;
  tentativa := base;
  while exists (select 1 from public.campos where slug = tentativa and id <> p_id) loop n := n + 1; tentativa := base || '-' || n; end loop;
  return tentativa;
end $$;

-- Jogo com o mesmo nome no mesmo campo (ex.: toda semana): leva a data
create or replace function public.novo_slug_evento(p_titulo text, p_campo uuid, p_data timestamptz, p_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare base text; tentativa text; n int := 1;
begin
  base := left(public.texto_endereco(p_titulo), 60);
  if base = '' then base := 'jogo'; end if;
  tentativa := base;
  if exists (select 1 from public.eventos where campo_id = p_campo and slug = tentativa and id <> p_id) then
    base := base || '-' || to_char(coalesce(p_data, now()) at time zone 'America/Sao_Paulo', 'DD-MM-YYYY');
    tentativa := base;
    while exists (select 1 from public.eventos where campo_id = p_campo and slug = tentativa and id <> p_id) loop n := n + 1; tentativa := base || '-' || n; end loop;
  end if;
  return tentativa;
end $$;

create or replace function public.campos_definir_slug() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.slug is null or new.slug = '' then new.slug := public.novo_slug_campo(new.nome, new.id); end if;
  return new;
end $$;
create or replace function public.eventos_definir_slug() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.slug is null or new.slug = '' then new.slug := public.novo_slug_evento(new.titulo, new.campo_id, new.data_inicio, new.id); end if;
  return new;
end $$;
revoke all on function public.novo_slug_campo(text, uuid), public.novo_slug_evento(text, uuid, timestamptz, uuid), public.campos_definir_slug(), public.eventos_definir_slug() from public, anon, authenticated;

drop trigger if exists campos_slug on public.campos;
create trigger campos_slug before insert or update of slug on public.campos for each row execute function public.campos_definir_slug();
drop trigger if exists eventos_slug on public.eventos;
create trigger eventos_slug before insert or update of slug on public.eventos for each row execute function public.eventos_definir_slug();

-- Preenche os que já existem sem disparar os outros gatilhos (histórico etc.); os mais antigos ficam com o nome sem número
alter table public.campos disable trigger user;
alter table public.eventos disable trigger user;
do $$ declare r record; begin
  for r in select id, nome from public.campos where slug is null order by created_at loop
    update public.campos set slug = public.novo_slug_campo(r.nome, r.id) where id = r.id; end loop;
  for r in select id, titulo, campo_id, data_inicio from public.eventos where slug is null order by data_inicio, created_at loop
    update public.eventos set slug = public.novo_slug_evento(r.titulo, r.campo_id, r.data_inicio, r.id) where id = r.id; end loop;
end $$;
alter table public.campos enable trigger user;
alter table public.eventos enable trigger user;

create unique index if not exists campos_slug_unico on public.campos (slug);
create unique index if not exists eventos_slug_unico on public.eventos (campo_id, slug);

-- A vitrine leva os dois endereços
create or replace view public.vitrine_eventos with (security_invoker = true) as
 SELECT e.id, e.campo_id, e.titulo, e.modalidade, e.descricao, e.regras, e.data_inicio, e.preco_centavos, e.vagas, e.status, e.created_by, e.created_at,
    e.data_fim, e.briefing, e.checklist, e.banner_path,
    c.nome AS campo_nome, c.endereco AS campo_endereco, c.cidade AS campo_cidade, c.uf AS campo_uf, c.latitude AS campo_latitude, c.longitude AS campo_longitude,
    c.banner_path AS campo_banner_path, c.logo_path AS campo_logo_path,
    GREATEST(e.vagas - public.vagas_ocupadas(e.id), 0) AS vagas_restantes,
    COALESCE(e.limites_fps, c.limites_fps, '{}'::jsonb) AS limites_fps, e.limites_fps IS NOT NULL AS limites_proprios,
    COALESCE(e.aceita_iniciante, c.aceita_iniciante, false) AS aceita_iniciante, e.aceita_iniciante IS NOT NULL AS iniciante_proprio,
    c.aluga_equipamento AS campo_aluga_equipamento,
    e.slug, c.slug AS campo_slug
   FROM public.eventos e JOIN public.campos c ON c.id = e.campo_id;
