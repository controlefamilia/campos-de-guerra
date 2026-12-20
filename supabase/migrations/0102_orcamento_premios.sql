-- Orçamento dos prêmios da loja de pontos: R$ 0,15 por jogador presente e R$ 15 por campo ativo, por mês.
-- O Admin informa o valor do produto e o sistema calcula quantos jogos (e pontos) o produto custa sem dar prejuízo.
alter table public.pontos_regras
  add column if not exists orcamento_jogador_centavos integer not null default 15 check (orcamento_jogador_centavos >= 0),
  add column if not exists orcamento_campo_centavos integer not null default 1500 check (orcamento_campo_centavos >= 0),
  add column if not exists pontos_medios_jogo integer check (pontos_medios_jogo is null or pontos_medios_jogo > 0),
  add column if not exists presencas_campo_mes integer check (presencas_campo_mes is null or presencas_campo_mes > 0),
  add column if not exists inicio_fundo date not null default date '2026-12-01';

create or replace function public.admin_orcamento_premios()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare g public.pontos_regras; ini_mes timestamptz; r jsonb;
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master vê o orçamento dos prêmios.'; end if;
  select * into g from public.pontos_regras where id = 1;
  ini_mes := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  with pres as (
    select i.id, i.checkin_em, e.campo_id from public.ingressos i join public.eventos e on e.id = i.evento_id
    where i.checkin_em is not null and i.cliente_id is not null),
  camp as (select id from public.campos where ativo and aprovado),
  meses as (select greatest(1, (extract(year from age(now(), g.inicio_fundo::timestamptz)) * 12 + extract(month from age(now(), g.inicio_fundo::timestamptz)))::int + 1) n),
  pts as (select user_id, evento_id, sum(pontos) p from public.pontos_extrato where motivo = 'jogo' and created_at > now() - interval '90 days' group by 1, 2)
  select jsonb_build_object(
    'orcamento_jogador_centavos', g.orcamento_jogador_centavos,
    'orcamento_campo_centavos', g.orcamento_campo_centavos,
    'campos_ativos', (select count(*) from camp),
    'presencas_mes', (select count(*) from pres where checkin_em >= ini_mes),
    'presencas_campo_mes_real', (select round(count(*)::numeric / nullif((select count(*) from camp), 0) / 3) from pres where checkin_em > now() - interval '90 days'),
    'presencas_campo_mes', g.presencas_campo_mes,
    'pontos_medios_jogo_real', (select round(avg(p)) from pts),
    'pontos_medios_jogo', g.pontos_medios_jogo,
    'pontos_estimados_jogo', g.presenca + g.vitoria + g.fair_play,
    'fundo_mes_centavos', (select count(*) from pres where checkin_em >= ini_mes) * g.orcamento_jogador_centavos + (select count(*) from camp) * g.orcamento_campo_centavos,
    'fundo_total_centavos', (select count(*) from pres where checkin_em >= g.inicio_fundo) * g.orcamento_jogador_centavos + (select count(*) from camp) * g.orcamento_campo_centavos * (select n from meses),
    'gasto_trocas_centavos', coalesce((select sum(p.valor_centavos) from public.resgates_pontos rp join public.premios p on p.id = rp.premio_id where rp.status not in ('cancelado', 'recusado') and rp.created_at >= g.inicio_fundo), 0),
    'inicio_fundo', g.inicio_fundo
  ) into r;
  return r;
end $$;
revoke all on function public.admin_orcamento_premios() from public;
grant execute on function public.admin_orcamento_premios() to authenticated;
