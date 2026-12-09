-- Fase 7: ajustes da revisão de segurança, cache do Hall e métricas de produto.
-- 1) A tabela lotes tinha ficado com os privilégios padrão para visitantes (o RLS barrava a escrita, mas o privilégio não devia existir).
revoke all on public.lotes from anon, authenticated;
grant select on public.lotes to anon, authenticated;
grant insert, update, delete on public.lotes to authenticated;
-- 2) Funções de gatilho não precisam ser chamáveis por ninguém.
revoke all on function public.gatilho_avisos() from public, anon, authenticated;
revoke all on function public.gatilho_xp() from public, anon, authenticated;
revoke all on function public.registrar_escalacao() from public, anon, authenticated;
revoke all on function public.travar_evento_fechado() from public, anon, authenticated;
revoke all on function public.proteger_aprovacao() from public, anon, authenticated;
revoke all on function public.proteger_resultado() from public, anon, authenticated;
revoke all on function public.auditar() from public, anon, authenticated;

-- 3) Hall com cache de 10 minutos, invalidado quando um resultado é publicado: o ranking não é recalculado a cada visita.
create table public.hall_cache (chave text primary key, dados jsonb not null, atualizado_em timestamptz not null default now());
alter table public.hall_cache enable row level security;
revoke all on public.hall_cache from anon, authenticated;

create or replace function public.hall_rapido(p_tipo text default 'xp', p_temporada uuid default null, p_ano integer default null, p_uf text default null, p_campo uuid default null, p_modalidade text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_chave text; r jsonb;
begin
  if p_tipo not in ('xp', 'pontos', 'kd', 'eliminacoes', 'objetivos', 'especialistas', 'presenca', 'equipes') then return '[]'::jsonb; end if;
  if p_uf is not null and p_uf !~ '^[A-Za-z]{2}$' then return '[]'::jsonb; end if;
  if p_modalidade is not null and length(p_modalidade) > 40 then return '[]'::jsonb; end if;
  if p_ano is not null and p_ano not between 2020 and 2100 then return '[]'::jsonb; end if;
  v_chave := md5(concat_ws('|', p_tipo, coalesce(p_temporada::text, '-'), coalesce(p_ano::text, '-'), coalesce(upper(p_uf), '-'), coalesce(p_campo::text, '-'), coalesce(p_modalidade, '-')));
  select dados into r from public.hall_cache where chave = v_chave and atualizado_em > now() - interval '10 minutes';
  if found then return r; end if;
  if p_tipo = 'equipes' then r := public.hall_equipes(p_temporada, p_ano, 100);
  else r := public.hall(p_tipo, p_temporada, p_ano, p_uf, p_campo, p_modalidade, 100); end if;
  if (select count(*) from public.hall_cache) > 3000 then execute 'delete from public.hall_cache where atualizado_em < now() - interval ''10 minutes'''; end if;
  insert into public.hall_cache (chave, dados) values (v_chave, r) on conflict (chave) do update set dados = excluded.dados, atualizado_em = now();
  return r;
end $$;
grant execute on function public.hall_rapido(text, uuid, integer, text, uuid, text) to anon, authenticated;

create or replace function public.invalidar_hall() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'eventos' and new.resultado_versao is not distinct from old.resultado_versao and new.apuracao is not distinct from old.apuracao then return new; end if;
  update public.hall_cache set atualizado_em = 'epoch';
  return new;
end $$;
revoke all on function public.invalidar_hall() from public, anon, authenticated;
create trigger eventos_invalidar_hall after update on public.eventos for each row execute function public.invalidar_hall();
create trigger temporadas_invalidar_hall after insert or update on public.temporadas for each row execute function public.invalidar_hall();
create trigger regras_xp_invalidar_hall after insert on public.regras_xp for each row execute function public.invalidar_hall();

-- 4) Métricas de produto para o Admin Master: só o que os dados permitem calcular.
create or replace function public.metricas_produto() returns jsonb
language sql stable security definer set search_path = '' as $$
  with pres as (select i.cliente_id as u, e.id as ev, e.data_inicio as dt from public.ingressos i join public.eventos e on e.id = i.evento_id where i.status = 'utilizado' and i.checkin_em is not null and i.cliente_id is not null),
  por_user as (select u, count(distinct ev) as n from pres group by u),
  base90 as (select distinct u from pres where dt between now() - interval '180 days' and now() - interval '90 days'),
  base30 as (select distinct u from pres where dt between now() - interval '60 days' and now() - interval '30 days'),
  passados as (select e.id, e.resultado_status from public.eventos e where e.data_inicio < now() and exists (select 1 from public.ingressos i where i.evento_id = e.id and i.status = 'utilizado'))
  select jsonb_build_object(
    'organizacoes', (select count(*) from public.organizacoes), 'campos_ativos', (select count(*) from public.campos where ativo and aprovado),
    'eventos_publicados_futuros', (select count(*) from public.eventos where status = 'publicado' and data_inicio > now()),
    'eventos_realizados', (select count(*) from passados),
    'contas', (select count(*) from public.profiles), 'perfis_publicos', (select count(*) from public.profiles where perfil_publico), 'unidades', (select count(*) from public.equipes where ativa),
    'reservas', (select count(*) from public.ingressos where not avulso), 'reservas_pagas', (select count(*) from public.ingressos where not avulso and pago_em is not null),
    'ingressos_pagos', (select count(*) from public.ingressos where pago_em is not null and status in ('pago', 'utilizado') and evento_id in (select id from public.eventos where data_inicio < now())),
    'presencas', (select count(*) from public.ingressos where status = 'utilizado' and evento_id in (select id from public.eventos where data_inicio < now())),
    'jogadores_30d', (select count(distinct u) from pres where dt > now() - interval '30 days'), 'jogadores_90d', (select count(distinct u) from pres where dt > now() - interval '90 days'),
    'base_retencao_30', (select count(*) from base30), 'retidos_30', (select count(*) from base30 b where exists (select 1 from pres p where p.u = b.u and p.dt > now() - interval '30 days')),
    'base_retencao_90', (select count(*) from base90), 'retidos_90', (select count(*) from base90 b where exists (select 1 from pres p where p.u = b.u and p.dt > now() - interval '90 days')),
    'jogadores_total', (select count(*) from por_user), 'jogadores_que_voltaram', (select count(*) from por_user where n >= 2),
    'eventos_com_resultado', (select count(*) from passados where resultado_status in ('publicado', 'retificado')),
    'avaliacao_media', (select round(avg(nota)::numeric, 2) from public.avaliacoes), 'avaliacoes', (select count(*) from public.avaliacoes),
    'parceiros_no_ar', (select count(*) from public.parceiros where ativo and (contrato_fim is null or contrato_fim >= current_date)))
  where public.is_admin();
$$;
revoke all on function public.metricas_produto() from public, anon;
grant execute on function public.metricas_produto() to authenticated;
