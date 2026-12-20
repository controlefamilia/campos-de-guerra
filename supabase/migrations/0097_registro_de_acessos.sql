-- Registro próprio de acessos ao site (sem depender de Google Analytics).
-- Anônimo: sem IP, sem nome. "sessao" é um código aleatório da aba (some ao fechar);
-- "visitante" só existe para quem aceitou os cookies. user_id só quando a pessoa está logada.
create table if not exists public.acessos (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  sessao text not null,
  visitante text,
  user_id uuid references auth.users(id) on delete set null,
  area text not null default 'site',
  pagina text not null,
  rota text,
  origem text,
  utm_source text, utm_medium text, utm_campaign text,
  referencia text,
  dispositivo text,
  app boolean not null default false,
  cidade text, uf text, pais text
);
create index if not exists acessos_criado_idx on public.acessos (criado_em desc);
create index if not exists acessos_sessao_idx on public.acessos (sessao, criado_em desc);
create index if not exists acessos_user_idx on public.acessos (user_id, criado_em desc) where user_id is not null;
alter table public.acessos enable row level security;
-- Ninguém lê a tabela direto: só o Admin, pelas funções abaixo
create policy acessos_admin on public.acessos for select using (public.is_admin());

create or replace function public.registrar_acesso(p jsonb)
returns void language plpgsql security definer set search_path to '' as $$
declare
  v_sessao text := left(coalesce(p->>'sessao', ''), 40);
  v_pagina text := left(coalesce(p->>'pagina', ''), 200);
  t text := left(coalesce(p->>'area', 'site'), 10);
begin
  if v_sessao !~ '^[A-Za-z0-9_-]{8,40}$' or v_pagina = '' or t not in ('site', 'equipe') then return; end if;
  -- Mesma página na mesma aba em menos de 5 segundos (recarregar, voltar): conta uma vez só
  if exists (select 1 from public.acessos a where a.sessao = v_sessao and a.pagina = v_pagina and a.criado_em > now() - interval '5 seconds') then return; end if;
  -- Limite por aba para não encher a tabela com robôs
  if (select count(*) from public.acessos a where a.sessao = v_sessao and a.criado_em > now() - interval '1 day') >= 400 then return; end if;
  insert into public.acessos (sessao, visitante, user_id, area, pagina, rota, origem, utm_source, utm_medium, utm_campaign, referencia, dispositivo, app, cidade, uf, pais)
  values (v_sessao,
    nullif(left(case when p->>'visitante' ~ '^[A-Za-z0-9_-]{8,40}$' then p->>'visitante' end, 40), ''),
    auth.uid(), t, v_pagina,
    nullif(left(p->>'rota', 60), ''), nullif(left(p->>'origem', 60), ''),
    nullif(left(p->>'utm_source', 80), ''), nullif(left(p->>'utm_medium', 80), ''), nullif(left(p->>'utm_campaign', 120), ''),
    nullif(left(p->>'referencia', 120), ''),
    case when p->>'dispositivo' in ('celular', 'tablet', 'computador') then p->>'dispositivo' end,
    coalesce((p->>'app')::boolean, false),
    nullif(left(p->>'cidade', 80), ''), nullif(left(p->>'uf', 4), ''), nullif(left(p->>'pais', 4), ''));
exception when others then return; -- registro de acesso nunca pode atrapalhar a navegação
end $$;
revoke all on function public.registrar_acesso(jsonb) from public;
grant execute on function public.registrar_acesso(jsonb) to anon, authenticated;

-- Resumo para o painel "Acessos" do Admin
create or replace function public.admin_acessos(p_dias int default 30)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare d int := least(greatest(coalesce(p_dias, 30), 1), 365); desde timestamptz; r jsonb;
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master vê os acessos.'; end if;
  desde := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - make_interval(days => d - 1);
  with a as (select * from public.acessos where criado_em >= desde),
  ses as (select sessao, min(criado_em) ini, (array_agg(origem order by criado_em))[1] origem, (array_agg(dispositivo order by criado_em))[1] disp,
            bool_or(app) app, max(user_id::text) uid, count(*) pags, (array_agg(cidade order by criado_em))[1] cidade, (array_agg(uf order by criado_em))[1] uf,
            (array_agg(utm_campaign order by criado_em) filter (where utm_campaign is not null))[1] camp
          from a group by sessao)
  select jsonb_build_object(
    'dias', d,
    'paginas_vistas', (select count(*) from a),
    'sessoes', (select count(*) from ses),
    'visitantes', (select count(distinct coalesce(visitante, sessao)) from a),
    'logados', (select count(distinct user_id) from a where user_id is not null),
    'paginas_por_sessao', (select round(avg(pags)::numeric, 1) from ses),
    'cadastros', (select count(*) from public.profiles where created_at >= desde),
    'hoje', (select count(distinct sessao) from a where criado_em >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
    'agora', (select count(distinct sessao) from a where criado_em > now() - interval '5 minutes'),
    'por_dia', coalesce((select jsonb_agg(x order by x->>'dia') from (
        select jsonb_build_object('dia', to_char(g, 'YYYY-MM-DD'),
          'sessoes', (select count(*) from ses where (ini at time zone 'America/Sao_Paulo')::date = g::date),
          'paginas', (select count(*) from a where (criado_em at time zone 'America/Sao_Paulo')::date = g::date)) x
        from generate_series((desde at time zone 'America/Sao_Paulo')::date, (now() at time zone 'America/Sao_Paulo')::date, interval '1 day') g) z), '[]'),
    'paginas', coalesce((select jsonb_agg(x) from (select jsonb_build_object('pagina', pagina, 'vistas', count(*), 'pessoas', count(distinct sessao)) x
        from a group by pagina order by count(*) desc limit 15) z), '[]'),
    'origens', coalesce((select jsonb_agg(x) from (select jsonb_build_object('origem', coalesce(origem, 'direto'), 'sessoes', count(*)) x
        from ses group by coalesce(origem, 'direto') order by count(*) desc limit 12) z), '[]'),
    'campanhas', coalesce((select jsonb_agg(x) from (select jsonb_build_object('campanha', camp, 'sessoes', count(*)) x
        from ses where camp is not null group by camp order by count(*) desc limit 10) z), '[]'),
    'dispositivos', coalesce((select jsonb_agg(x) from (select jsonb_build_object('dispositivo', coalesce(disp, 'outro'), 'sessoes', count(*)) x
        from ses group by coalesce(disp, 'outro') order by count(*) desc) z), '[]'),
    'app', (select count(*) from ses where app),
    'cidades', coalesce((select jsonb_agg(x) from (select jsonb_build_object('cidade', cidade, 'uf', uf, 'sessoes', count(*)) x
        from ses where cidade is not null group by cidade, uf order by count(*) desc limit 12) z), '[]'),
    'planos', jsonb_build_object(
        'visitas', (select count(distinct sessao) from a where pagina like '/planos%' or pagina like '/assinar%'),
        'logados', (select count(distinct user_id) from a where user_id is not null and (pagina like '/planos%' or pagina like '/assinar%')))
  ) into r;
  return r;
end $$;
revoke all on function public.admin_acessos(int) from public;
grant execute on function public.admin_acessos(int) to authenticated;
