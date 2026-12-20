-- Carteira Asaas da plataforma (recebe R$ 0,40 por ingresso e por aluguel online, por divisão automática)
alter table public.asaas_config add column if not exists wallet_sandbox text, add column if not exists wallet_producao text;
create or replace function public.admin_carteira_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master.'; end if;
  return (select jsonb_build_object('sandbox', nullif(right(coalesce(wallet_sandbox, ''), 6), ''), 'producao', nullif(right(coalesce(wallet_producao, ''), 6), '')) from public.asaas_config where id = 1);
end $$;
revoke all on function public.admin_carteira_status() from public;
grant execute on function public.admin_carteira_status() to authenticated;

-- Prêmios patrocinados: o patrocinador entrega, o custo para o fundo da plataforma é zero
alter table public.premios add column if not exists patrocinado_por text;
-- Orçamento dos prêmios zerado por enquanto (decisão de 20/12/2026: primeiros prêmios virão de patrocínio)
update public.pontos_regras set orcamento_jogador_centavos = 0, orcamento_campo_centavos = 0 where id = 1;
-- Fundo gasto: prêmio patrocinado não conta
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
    'gasto_trocas_centavos', coalesce((select sum(p.valor_centavos) from public.resgates_pontos rp join public.premios p on p.id = rp.premio_id where p.patrocinado_por is null and rp.created_at >= g.inicio_fundo), 0),
    'inicio_fundo', g.inicio_fundo
  ) into r;
  return r;
end $$;

-- Registro da taxa da plataforma em cada cobrança online (divisao_ok = false quando o Asaas do campo não tem o Split habilitado)
alter table public.ingresso_cobrancas add column if not exists plataforma_centavos int not null default 0, add column if not exists divisao_ok boolean;
alter table public.locacao_cobrancas add column if not exists plataforma_centavos int not null default 0, add column if not exists divisao_ok boolean;
create or replace function public.admin_taxa_plataforma(p_dias int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master.'; end if;
  return coalesce((select jsonb_agg(x order by x->>'campo') from (
    select jsonb_build_object('campo', c.nome, 'campo_id', c.id,
      'pagas', count(*), 'recebido', coalesce(sum(t.plataforma_centavos) filter (where t.divisao_ok), 0),
      'perdido', coalesce(sum(t.plataforma_centavos) filter (where t.divisao_ok is not true), 0),
      'sem_split', bool_or(t.divisao_ok is false)) x
    from (select campo_id, plataforma_centavos, divisao_ok from public.ingresso_cobrancas where status = 'pago' and criado_em > now() - make_interval(days => p_dias)
          union all select campo_id, plataforma_centavos, divisao_ok from public.locacao_cobrancas where status = 'pago' and criado_em > now() - make_interval(days => p_dias)) t
    join public.campos c on c.id = t.campo_id group by c.id, c.nome) s), '[]'::jsonb);
end $$;
revoke all on function public.admin_taxa_plataforma(int) from public;
grant execute on function public.admin_taxa_plataforma(int) to authenticated;
