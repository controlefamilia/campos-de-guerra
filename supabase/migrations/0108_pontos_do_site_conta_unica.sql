-- Pontos do site em uma conta só (pontos_extrato): acumulado define a patente, saldo vale para trocas.
alter table public.pontos_extrato add column if not exists libera_em timestamptz not null default now();
alter table public.pontos_extrato drop constraint if exists pontos_extrato_motivo_check;
alter table public.pontos_extrato add constraint pontos_extrato_motivo_check check (motivo = any (array['jogo', 'destaque', 'bonus', 'resgate', 'devolucao', 'ajuste', 'xp_antigo', 'competicao', 'compra']));
alter table public.pontos_regras
  add column if not exists vitorias_max integer not null default 5,
  add column if not exists ponto_jogo integer not null default 20,
  add column if not exists pontos_jogo_max integer not null default 50,
  add column if not exists campeao integer not null default 3000,
  add column if not exists vice integer not null default 1500,
  add column if not exists terceiro integer not null default 750,
  add column if not exists min_jogadores integer not null default 6,
  add column if not exists dias_carencia integer not null default 7;
update public.pontos_regras set presenca = 1000, vitoria = 300, fair_play = 200, destaque = 1000, pontos_por_real = 10, pontos_medios_jogo = coalesce(pontos_medios_jogo, 2500) where id = 1;

-- Patentes na nova escala (x10). Só roda uma vez: Soldado ainda em 500.
do $$ begin
 if exists (select 1 from public.patentes where ordem = 2 and xp_minimo = 500) then -- em dois passos por causa do índice único
  update public.patentes set xp_minimo = xp_minimo * 10 + 100000000;
  update public.patentes set xp_minimo = xp_minimo - 100000000;
 end if; end $$;

-- XP antigo vira pontos acumulados (x10). Conta para a patente, não para o saldo de trocas.
insert into public.pontos_extrato (user_id, pontos, motivo, referencia, descricao)
select user_id, sum(xp)::int * 10, 'xp_antigo', 'xp_antigo:' || user_id::text, 'XP de antes da conta única (x10)'
from public.xp_ledger group by user_id having sum(xp) > 0
on conflict (referencia) do nothing;

-- Acumulado: tudo que entrou e já foi liberado (trocas não diminuem). Mantém o nome xp_total para o Hall e a carreira.
create or replace function public.xp_total(p_user uuid) returns integer language sql stable security definer set search_path to '' as $$
  select coalesce(sum(pontos) filter (where pontos > 0 and libera_em <= now()), 0)::integer from public.pontos_extrato where user_id = p_user;
$$;
-- Saldo para trocas: liberado, sem o XP antigo
create or replace function public.saldo_pontos(p_user uuid) returns integer language sql stable security definer set search_path to '' as $$
  select coalesce(sum(pontos) filter (where libera_em <= now() and motivo <> 'xp_antigo'), 0)::integer from public.pontos_extrato where user_id = p_user;
$$;
revoke all on function public.saldo_pontos(uuid) from public, anon, authenticated;
create or replace function public.meu_saldo_pontos() returns integer language sql stable security definer set search_path to '' as $$
  select public.saldo_pontos((select auth.uid()));
$$;
create or replace function public.meus_pontos_resumo() returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('saldo', public.saldo_pontos(u), 'acumulado', public.xp_total(u),
    'a_liberar', coalesce((select sum(pontos) from public.pontos_extrato where user_id = u and libera_em > now() and pontos > 0), 0),
    'proxima_liberacao', (select min(libera_em) from public.pontos_extrato where user_id = u and libera_em > now()))
  from (select (select auth.uid()) as u) x;
$$;
grant execute on function public.meus_pontos_resumo() to authenticated;

create or replace function public.resgatar_premio(p_premio uuid) returns resgates_pontos language plpgsql security definer set search_path to '' as $function$
declare v_user uuid := (select auth.uid()); pr public.premios; v_saldo integer; r public.resgates_pontos;
begin
  if v_user is null then raise exception 'Entre na sua conta para trocar pontos.'; end if;
  perform pg_advisory_xact_lock(hashtext('pontos:' || v_user::text));
  select * into pr from public.premios where id = p_premio for update;
  if not found or not pr.ativo then raise exception 'Este produto não está disponível.'; end if;
  if pr.estoque <= 0 then raise exception 'Produto esgotado.'; end if;
  v_saldo := public.saldo_pontos(v_user);
  if v_saldo < pr.pontos then raise exception 'Faltam % pontos para esta troca.', pr.pontos - v_saldo; end if;
  insert into public.resgates_pontos (user_id, premio_id, premio_nome, pontos) values (v_user, pr.id, pr.nome, pr.pontos) returning * into r;
  insert into public.pontos_extrato (user_id, pontos, motivo, referencia, descricao, criado_por) values (v_user, -pr.pontos, 'resgate', 'resgate:' || r.id::text, 'Troca: ' || pr.nome, v_user);
  update public.premios set estoque = estoque - 1 where id = pr.id;
  return r;
end $function$;

-- Carreira: extrato vem da conta única
create or replace function public.carreira(p_nickname text default null::text) returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('xp', x.xp, 'patente', public.patente_de(x.xp),
    'proxima', (select jsonb_build_object('nome', nome, 'xp_minimo', xp_minimo) from public.patentes where xp_minimo > x.xp order by xp_minimo limit 1),
    'piso', (select max(xp_minimo) from public.patentes where xp_minimo <= x.xp),
    'conquistas', (select coalesce(jsonb_agg(jsonb_build_object('chave', c.chave, 'nome', c.nome, 'descricao', c.descricao, 'raridade', c.raridade, 'em', o.conquistada_em) order by c.ordem), '[]'::jsonb)
                   from public.conquistas_operador o join public.conquistas c on c.chave = o.chave where o.user_id = x.id and not o.revogada),
    'extrato', case when x.id = (select auth.uid()) then (select coalesce(jsonb_agg(jsonb_build_object('xp', l.pontos, 'em', l.created_at, 'evento', e.titulo, 'motivo', l.descricao, 'libera_em', l.libera_em) order by l.created_at desc), '[]'::jsonb)
                   from (select * from public.pontos_extrato where user_id = x.id order by created_at desc limit 30) l left join public.eventos e on e.id = l.evento_id) end)
  from (select p.id, public.xp_total(p.id) as xp from public.profiles p
        where case when p_nickname is null then p.id = (select auth.uid())
              else lower(p.nickname) = lower(trim(p_nickname)) and (p.id = (select auth.uid()) or (p.perfil_publico and not p.perfil_suspenso and p.mostrar_estatisticas)) end) x;
$function$;

-- Apuração do jogo (roda quando o resultado é publicado). Pontos entram com carência de dias_carencia para contestação.
create or replace function public.pontos_apurar_evento_interno(p_evento uuid) returns integer language plpgsql security definer set search_path to '' as $function$
declare g public.pontos_regras; v_total integer := 0; rec record; v_n integer; v_pres integer; v_lib timestamptz; v_cheio boolean;
begin
  select * into g from public.pontos_regras where id = 1;
  v_lib := now() + make_interval(days => coalesce(g.dias_carencia, 7));
  select count(*) into v_pres from public.ingressos where evento_id = p_evento and checkin_em is not null;
  v_cheio := v_pres >= coalesce(g.min_jogadores, 6);
  for rec in
    with meus as (
      select i.cliente_id as user_id, array_agg(i.id) as ings, max(i.jogo_faccao) as faccao
      from public.ingressos i where i.evento_id = p_evento and i.checkin_em is not null and i.cliente_id is not null and not coalesce(i.avulso, false) group by i.cliente_id),
    lado as ( -- lançamentos do time sem autor, divididos entre quem estava no time
      select r.faccao, sum(r.pontos)::numeric / nullif((select count(*) from public.ingressos x where x.evento_id = p_evento and x.checkin_em is not null and x.jogo_faccao = r.faccao), 0) as cota
      from public.partida_registros r where r.evento_id = p_evento and not r.anulado and r.ingresso_id is null and r.faccao is not null and r.tipo in ('ponto', 'ocorrencia') group by r.faccao)
    select m.user_id,
      (select count(*) from public.sumula_linhas l join public.sumulas s on s.id = l.sumula_id where s.evento_id = p_evento and l.ingresso_id = any (m.ings) and l.resultado = 'vitoria') as vitorias,
      coalesce((select sum(r.pontos) from public.partida_registros r where r.evento_id = p_evento and not r.anulado and r.ingresso_id = any (m.ings) and r.tipo in ('ponto', 'ocorrencia')), 0)
        + coalesce((select cota from lado where lado.faccao = m.faccao), 0) as saldo_jogo,
      not exists (select 1 from public.partida_registros r where r.evento_id = p_evento and not r.anulado and r.acao_chave = 'infracao' and r.ingresso_id = any (m.ings))
        and coalesce((select sum(l.penalidades) from public.sumula_linhas l join public.sumulas s on s.id = l.sumula_id where s.evento_id = p_evento and l.ingresso_id = any (m.ings)), 0) = 0 as limpo
    from meus m
  loop
    insert into public.pontos_extrato (user_id, pontos, motivo, evento_id, referencia, descricao, libera_em)
    values (rec.user_id,
      g.presenca + case when v_cheio then
          g.vitoria * least(rec.vitorias, g.vitorias_max)
        + g.ponto_jogo * least(greatest(floor(rec.saldo_jogo), 0), g.pontos_jogo_max)::int
        + case when rec.limpo then g.fair_play else 0 end else 0 end,
      'jogo', p_evento, 'jogo:' || p_evento::text || ':' || rec.user_id::text,
      case when v_cheio then 'Presença, vitórias, pontos de jogo e fair play' else 'Presença (jogo com menos de ' || g.min_jogadores || ' jogadores)' end, v_lib)
    on conflict (referencia) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end loop;
  if g.destaque > 0 and v_cheio then
    for rec in select distinct i.cliente_id as user_id, d.id as destaque_id from public.partida_destaques d join public.ingressos i on i.id = d.ingresso_id
      where d.evento_id = p_evento and not d.anulado and i.cliente_id is not null and not coalesce(i.avulso, false)
    loop
      insert into public.pontos_extrato (user_id, pontos, motivo, evento_id, referencia, descricao, libera_em)
      values (rec.user_id, g.destaque, 'destaque', p_evento, 'destaque:' || rec.destaque_id::text, 'Destaque da partida', v_lib) on conflict (referencia) do nothing;
      get diagnostics v_n = row_count; v_total := v_total + v_n;
    end loop;
  end if;
  -- Campeão, vice e 3º de Rei da Colina, Liga ou Torneio (todos do time)
  if v_cheio and exists (select 1 from public.formato_confrontos where evento_id = p_evento and status = 'encerrado') then
    for rec in
      with eq as (
        select q.id, q.nome,
          case when (select formato from public.eventos where id = p_evento) = 'torneio' then
            case when q.id = (select vencedor from public.formato_confrontos c where c.evento_id = p_evento and c.status = 'encerrado' order by c.rodada desc, c.ordem limit 1) then 1
                 when q.id in (select unnest(array[c.equipe_a, c.equipe_b]) from (select * from public.formato_confrontos c where c.evento_id = p_evento and c.status = 'encerrado' order by c.rodada desc, c.ordem limit 1) c) then 2 end
          else dense_rank() over (order by (select count(*) * 3 from public.formato_confrontos c where c.evento_id = p_evento and c.status = 'encerrado' and c.vencedor = q.id)
                + (select count(*) from public.formato_confrontos c where c.evento_id = p_evento and c.status = 'encerrado' and c.vencedor is null and q.id in (c.equipe_a, c.equipe_b)) desc) end as pos
        from public.formato_equipes q where q.evento_id = p_evento),
      eqp as (select eq.*, (select count(*) * 3 from public.formato_confrontos c where c.evento_id = p_evento and c.status = 'encerrado' and c.vencedor = eq.id)
        + (select count(*) from public.formato_confrontos c where c.evento_id = p_evento and c.status = 'encerrado' and c.vencedor is null and eq.id in (c.equipe_a, c.equipe_b)) as pts from eq)
      select distinct i.cliente_id as user_id, eq.pos from eqp eq join public.ingressos i on i.evento_id = p_evento and i.checkin_em is not null and i.jogo_faccao = eq.nome
      where eq.pos between 1 and 3 and eq.pts > 0 and i.cliente_id is not null and not coalesce(i.avulso, false)
    loop
      insert into public.pontos_extrato (user_id, pontos, motivo, evento_id, referencia, descricao, libera_em)
      values (rec.user_id, case rec.pos when 1 then g.campeao when 2 then g.vice else g.terceiro end, 'competicao', p_evento,
        'competicao:' || p_evento::text || ':' || rec.user_id::text, case rec.pos when 1 then 'Campeão' when 2 then 'Vice-campeão' else '3º lugar' end, v_lib)
      on conflict (referencia) do nothing;
      get diagnostics v_n = row_count; v_total := v_total + v_n;
    end loop;
  end if;
  return v_total;
end $function$;

-- Ingresso ou aluguel pago pelo site: pontos por real pago (sem a taxa), com a mesma carência
create or replace function public.pontos_por_compra_trg() returns trigger language plpgsql security definer set search_path to '' as $function$
declare g public.pontos_regras; v_user uuid; v_cent integer;
begin
  if new.status <> 'pago' or old.status = 'pago' then return new; end if;
  select * into g from public.pontos_regras where id = 1;
  if coalesce(g.pontos_por_real, 0) <= 0 then return new; end if;
  if tg_table_name = 'ingresso_cobrancas' then
    select coalesce(i.comprador_id, i.cliente_id) into v_user from public.ingressos i where coalesce(i.compra_id, i.id) = new.compra_id limit 1; v_cent := new.ingressos_centavos;
  else
    select cliente_id into v_user from public.locacoes where id = new.locacao_id; v_cent := new.aluguel_centavos;
  end if;
  if v_user is null or coalesce(v_cent, 0) <= 0 then return new; end if;
  insert into public.pontos_extrato (user_id, pontos, motivo, evento_id, referencia, descricao, libera_em)
  values (v_user, (v_cent / 100) * g.pontos_por_real, 'compra', case when tg_table_name = 'ingresso_cobrancas' then new.evento_id end,
    'compra:' || new.id::text, case when tg_table_name = 'ingresso_cobrancas' then 'Ingresso pago pelo site' else 'Aluguel pago pelo site' end, now() + make_interval(days => coalesce(g.dias_carencia, 7)))
  on conflict (referencia) do nothing;
  return new;
end $function$;
drop trigger if exists pontos_compra_ingresso on public.ingresso_cobrancas;
create trigger pontos_compra_ingresso after update of status on public.ingresso_cobrancas for each row execute function public.pontos_por_compra_trg();
drop trigger if exists pontos_compra_aluguel on public.locacao_cobrancas;
create trigger pontos_compra_aluguel after update of status on public.locacao_cobrancas for each row execute function public.pontos_por_compra_trg();
-- Estorno tira os pontos da compra
create or replace function public.pontos_estorno_trg() returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.status = 'estornado' and old.status = 'pago' then delete from public.pontos_extrato where referencia = 'compra:' || new.id::text and libera_em > now(); end if;
  return new;
end $function$;
drop trigger if exists pontos_estorno_ingresso on public.ingresso_cobrancas;
create trigger pontos_estorno_ingresso after update of status on public.ingresso_cobrancas for each row execute function public.pontos_estorno_trg();
drop trigger if exists pontos_estorno_aluguel on public.locacao_cobrancas;
create trigger pontos_estorno_aluguel after update of status on public.locacao_cobrancas for each row execute function public.pontos_estorno_trg();
