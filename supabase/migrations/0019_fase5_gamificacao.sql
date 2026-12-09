-- Fase 5: XP permanente com ledger idempotente, patentes, conquistas, temporadas com pontos competitivos, Hall dos Operadores e sinais de anomalia.
create table public.regras_xp (
  versao integer primary key, ativa boolean not null default false,
  pesos jsonb not null, limites jsonb not null, limite_por_evento integer not null default 2000 check (limite_por_evento > 0),
  criada_em timestamptz not null default now(), criada_por uuid references public.profiles(id) on delete set null);
create unique index regras_xp_ativa_idx on public.regras_xp (ativa) where ativa;
create index regras_xp_criada_por_idx on public.regras_xp (criada_por);
insert into public.regras_xp (versao, ativa, pesos, limites) values (1, true,
  '{"presenca":100,"vitoria":50,"eliminacao":5,"objetivo":50,"reanimacao":15,"especialista":30,"fair_play":50}',
  '{"eliminacoes":40,"objetivos":10,"reanimacoes":20,"especialista":10}');
create table public.patentes (ordem integer primary key, nome text not null, xp_minimo integer not null unique check (xp_minimo >= 0));
insert into public.patentes values (1,'Recruta',0),(2,'Soldado',500),(3,'Cabo',1500),(4,'3º Sargento',3000),(5,'2º Sargento',5000),(6,'1º Sargento',8000),(7,'Subtenente',12000),
  (8,'Tenente',18000),(9,'Capitão',25000),(10,'Major',35000),(11,'Tenente-Coronel',50000),(12,'Coronel',70000),(13,'General',100000),(14,'Operador Lendário',150000);
create table public.xp_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  evento_id uuid references public.eventos(id) on delete set null,
  chave text not null unique, xp integer not null, regra_versao integer not null, resultado_versao integer not null default 0,
  detalhe jsonb, created_at timestamptz not null default now());
create index xp_ledger_user_idx on public.xp_ledger (user_id);
create index xp_ledger_evento_idx on public.xp_ledger (evento_id);
create table public.temporadas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 3 and 60),
  inicio date not null, fim date not null, check (fim >= inicio),
  regulamento text check (regulamento is null or length(regulamento) <= 4000),
  modalidades text[], min_partidas integer not null default 5 check (min_partidas between 1 and 100),
  pontos jsonb not null default '{"vitoria":3,"empate":1,"objetivo":1,"fair_play":1,"limite_objetivos":5}',
  status text not null default 'planejada' check (status in ('planejada', 'ativa', 'encerrada')),
  banner_path text, created_at timestamptz not null default now(), encerrada_em timestamptz,
  criada_por uuid references public.profiles(id) on delete set null);
create index temporadas_criada_por_idx on public.temporadas (criada_por);
create table public.temporada_snapshots (
  temporada_id uuid not null references public.temporadas(id) on delete cascade,
  posicao integer not null, user_id uuid references public.profiles(id) on delete set null,
  nickname text, pontos numeric not null, partidas integer not null, dados jsonb,
  primary key (temporada_id, posicao));
create index temporada_snapshots_user_idx on public.temporada_snapshots (user_id);
create table public.conquistas (chave text primary key, nome text not null, descricao text not null, raridade text not null default 'comum' check (raridade in ('comum', 'rara', 'epica', 'lendaria')), ordem integer not null default 0, ativo boolean not null default true, versao integer not null default 1);
insert into public.conquistas (chave, nome, descricao, raridade, ordem) values
  ('primeira_missao', 'Primeira Missão', 'Primeira presença registrada na portaria', 'comum', 1),
  ('veterano', 'Veterano', '25 jogos com presença registrada', 'rara', 2),
  ('explorador', 'Explorador de Campos', 'Presença em 5 campos diferentes', 'rara', 3),
  ('operador_noturno', 'Operador Noturno', 'Presença em 3 eventos que começaram entre 18h e 5h', 'comum', 4),
  ('especialista_objetivos', 'Especialista em Objetivos', '20 objetivos confirmados em súmula', 'rara', 5),
  ('medico_honra', 'Médico de Honra', '25 reanimações simuladas confirmadas em súmula', 'rara', 6),
  ('engenheiro_elite', 'Engenheiro de Elite', '20 ações de especialista confirmadas em súmula', 'rara', 7),
  ('lider_unidade', 'Líder de Unidade', 'Comandar uma unidade com 5 ou mais integrantes', 'rara', 8),
  ('espirito_esportivo', 'Espírito Esportivo', 'Fair play confirmado em 10 partidas, sem nenhuma penalidade', 'epica', 9),
  ('campeao_temporada', 'Campeão da Temporada', 'Primeiro lugar em uma temporada encerrada', 'lendaria', 10);
create table public.conquistas_operador (
  user_id uuid not null references public.profiles(id) on delete cascade,
  chave text not null references public.conquistas(chave) on delete cascade,
  conquistada_em timestamptz not null default now(), versao integer not null default 1,
  revogada boolean not null default false, revogada_motivo text, revogada_por uuid references public.profiles(id) on delete set null,
  primary key (user_id, chave));
create index conquistas_operador_chave_idx on public.conquistas_operador (chave);
create index conquistas_operador_revogada_por_idx on public.conquistas_operador (revogada_por);
alter table public.regras_xp enable row level security; alter table public.patentes enable row level security; alter table public.xp_ledger enable row level security;
alter table public.temporadas enable row level security; alter table public.temporada_snapshots enable row level security;
alter table public.conquistas enable row level security; alter table public.conquistas_operador enable row level security;
create policy regras_xp_select on public.regras_xp for select using (true);
create policy patentes_select on public.patentes for select using (true);
create policy temporadas_select on public.temporadas for select using (true);
create policy conquistas_select on public.conquistas for select using (true);
create policy xp_ledger_select on public.xp_ledger for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
revoke all on public.regras_xp, public.patentes, public.xp_ledger, public.temporadas, public.temporada_snapshots, public.conquistas, public.conquistas_operador from anon, authenticated;
grant select on public.regras_xp, public.patentes, public.temporadas, public.conquistas to anon, authenticated;
grant select on public.xp_ledger to authenticated;
create trigger auditar_regras_xp after insert or update on public.regras_xp for each row execute function public.auditar();
create trigger auditar_temporadas after insert or update on public.temporadas for each row execute function public.auditar();
create trigger auditar_patentes after update on public.patentes for each row execute function public.auditar();

create or replace function public.xp_total(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$ select coalesce(sum(xp), 0)::integer from public.xp_ledger where user_id = p_user; $$;
revoke all on function public.xp_total(uuid) from public, anon, authenticated;
create or replace function public.patente_de(p_xp integer) returns text
language sql stable security definer set search_path = '' as $$ select nome from public.patentes where xp_minimo <= greatest(p_xp, 0) order by xp_minimo desc limit 1; $$;
grant execute on function public.patente_de(integer) to anon, authenticated;

create or replace function public.avaliar_conquistas(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s jsonb := public.estatisticas_periodo(p_user); v_noturnos int; v_fair int; v_pen int; v_esp int; k text;
  ganhas text[] := '{}';
begin
  select count(distinct e.id) into v_noturnos from public.ingressos i join public.eventos e on e.id = i.evento_id
  where i.cliente_id = p_user and i.status = 'utilizado' and i.checkin_em is not null
    and (extract(hour from e.data_inicio at time zone 'America/Sao_Paulo') >= 18 or extract(hour from e.data_inicio at time zone 'America/Sao_Paulo') < 5);
  select count(*) filter (where fair_play), coalesce(sum(penalidades), 0), coalesce(sum(acoes_especialista), 0) into v_fair, v_pen, v_esp
  from public.resultados_publicados where vigente and user_id = p_user;
  if (s ->> 'jogos')::int >= 1 then ganhas := ganhas || 'primeira_missao'; end if;
  if (s ->> 'jogos')::int >= 25 then ganhas := ganhas || 'veterano'; end if;
  if (s ->> 'campos')::int >= 5 then ganhas := ganhas || 'explorador'; end if;
  if v_noturnos >= 3 then ganhas := ganhas || 'operador_noturno'; end if;
  if coalesce((s ->> 'objetivos')::int, 0) >= 20 then ganhas := ganhas || 'especialista_objetivos'; end if;
  if coalesce((s ->> 'reanimacoes')::int, 0) >= 25 then ganhas := ganhas || 'medico_honra'; end if;
  if v_esp >= 20 then ganhas := ganhas || 'engenheiro_elite'; end if;
  if v_fair >= 10 and v_pen = 0 then ganhas := ganhas || 'espirito_esportivo'; end if;
  if exists (select 1 from public.equipe_membros m where m.user_id = p_user and m.cargo = 'comandante' and (select count(*) from public.equipe_membros x where x.equipe_id = m.equipe_id) >= 5) then ganhas := ganhas || 'lider_unidade'; end if;
  if exists (select 1 from public.temporada_snapshots t where t.user_id = p_user and t.posicao = 1) then ganhas := ganhas || 'campeao_temporada'; end if;
  foreach k in array ganhas loop
    insert into public.conquistas_operador (user_id, chave) select p_user, c.chave from public.conquistas c where c.chave = k and c.ativo on conflict do nothing;
  end loop;
end $$;
revoke all on function public.avaliar_conquistas(uuid) from public, anon, authenticated;

-- XP só nasce de fonte validada: presença na portaria e súmula publicada. Correções entram como lançamento compensatório.
create or replace function public.recalcular_xp_evento(p_evento uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare r public.regras_xp; e public.eventos; u record; v_alvo int; v_atual int; v_n int := 0; w jsonb; lim jsonb;
begin
  if (select auth.uid()) is not null and not public.is_admin() and coalesce(current_setting('app.xp', true), '') <> '1' then raise exception 'Apenas o Admin Master recalcula XP.'; end if;
  select * into r from public.regras_xp where ativa; select * into e from public.eventos where id = p_evento;
  if r.versao is null or e.id is null then return 0; end if;
  w := r.pesos; lim := r.limites;
  for u in
    select x.user_id, bool_or(x.presente) as presente from (
      select i.cliente_id as user_id, true as presente from public.ingressos i join public.profiles p on p.id = i.cliente_id
      where i.evento_id = p_evento and i.status = 'utilizado' and i.checkin_em is not null and (i.participante_nome is null or i.participante_nome = p.nome)
      union all select l.user_id, false from public.xp_ledger l where l.evento_id = p_evento) x group by x.user_id
  loop
    v_alvo := 0;
    if u.presente then
      v_alvo := coalesce((w ->> 'presenca')::int, 0);
      if e.apuracao <> 'casual' then
        v_alvo := v_alvo + coalesce((select sum(
            (case when l.resultado = 'vitoria' then coalesce((w ->> 'vitoria')::int, 0) else 0 end)
          + least(coalesce(l.eliminacoes, 0), coalesce((lim ->> 'eliminacoes')::int, 999)) * coalesce((w ->> 'eliminacao')::int, 0)
          + least(coalesce(l.objetivos, 0), coalesce((lim ->> 'objetivos')::int, 999)) * coalesce((w ->> 'objetivo')::int, 0)
          + least(coalesce(l.reanimacoes, 0), coalesce((lim ->> 'reanimacoes')::int, 999)) * coalesce((w ->> 'reanimacao')::int, 0)
          + least(coalesce(l.acoes_especialista, 0), coalesce((lim ->> 'especialista')::int, 999)) * coalesce((w ->> 'especialista')::int, 0)
          + (case when l.fair_play and coalesce(l.penalidades, 0) = 0 then coalesce((w ->> 'fair_play')::int, 0) else 0 end))
          from public.resultados_publicados l where l.evento_id = p_evento and l.vigente and l.user_id = u.user_id), 0)::int;
      end if;
      v_alvo := least(v_alvo, r.limite_por_evento);
    end if;
    select coalesce(sum(xp), 0) into v_atual from public.xp_ledger where evento_id = p_evento and user_id = u.user_id;
    if v_alvo <> v_atual then
      insert into public.xp_ledger (user_id, evento_id, chave, xp, regra_versao, resultado_versao, detalhe)
      values (u.user_id, p_evento, 'ev:' || p_evento || ':u:' || u.user_id || ':rv' || e.resultado_versao || ':rg' || r.versao || ':de' || v_atual || ':para' || v_alvo,
              v_alvo - v_atual, r.versao, e.resultado_versao, jsonb_build_object('de', v_atual, 'para', v_alvo, 'motivo', case when v_atual = 0 then 'lancamento' else 'ajuste' end))
      on conflict (chave) do nothing;
      v_n := v_n + 1;
    end if;
    perform public.avaliar_conquistas(u.user_id);
  end loop;
  return v_n;
end $$;
revoke all on function public.recalcular_xp_evento(uuid) from public, anon;
grant execute on function public.recalcular_xp_evento(uuid) to authenticated;

create or replace function public.gatilho_xp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.xp', '1', true);
  if tg_table_name = 'ingressos' then
    if tg_op = 'INSERT' and new.status = 'utilizado' or tg_op = 'UPDATE' and (new.status = 'utilizado') is distinct from (old.status = 'utilizado') then perform public.recalcular_xp_evento(new.evento_id); end if;
  elsif new.resultado_versao is distinct from old.resultado_versao or new.apuracao is distinct from old.apuracao then
    perform public.recalcular_xp_evento(new.id);
  end if;
  perform set_config('app.xp', '', true);
  return new;
end $$;
create trigger ingressos_xp after insert or update on public.ingressos for each row execute function public.gatilho_xp();
create trigger eventos_xp after update on public.eventos for each row execute function public.gatilho_xp();

create or replace function public.recalcular_xp_tudo() returns integer
language plpgsql security definer set search_path = '' as $$
declare ev record; v_n int := 0;
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master.'; end if;
  for ev in select distinct evento_id as id from public.ingressos where status = 'utilizado' union select distinct evento_id from public.xp_ledger where evento_id is not null loop
    v_n := v_n + public.recalcular_xp_evento(ev.id);
  end loop;
  return v_n;
end $$;
revoke all on function public.recalcular_xp_tudo() from public, anon;
grant execute on function public.recalcular_xp_tudo() to authenticated;

create or replace function public.nova_regra_xp(p_pesos jsonb, p_limites jsonb, p_limite_evento integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare v int; k text;
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master altera as regras de XP.'; end if;
  foreach k in array array['presenca', 'vitoria', 'eliminacao', 'objetivo', 'reanimacao', 'especialista', 'fair_play'] loop
    if coalesce(p_pesos ->> k, '') !~ '^\d{1,4}$' then raise exception 'Peso inválido em %.', k; end if; end loop;
  foreach k in array array['eliminacoes', 'objetivos', 'reanimacoes', 'especialista'] loop
    if coalesce(p_limites ->> k, '') !~ '^\d{1,3}$' then raise exception 'Limite inválido em %.', k; end if; end loop;
  select max(versao) + 1 into v from public.regras_xp;
  update public.regras_xp set ativa = false where ativa;
  insert into public.regras_xp (versao, ativa, pesos, limites, limite_por_evento, criada_por) values (v, true, p_pesos, p_limites, p_limite_evento, (select auth.uid()));
  return v;
end $$;
revoke all on function public.nova_regra_xp(jsonb, jsonb, integer) from public, anon;
grant execute on function public.nova_regra_xp(jsonb, jsonb, integer) to authenticated;

create or replace function public.salvar_patente(p_ordem integer, p_nome text, p_xp integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master.'; end if;
  if p_ordem = 1 and p_xp <> 0 then raise exception 'A primeira patente começa em 0 XP.'; end if;
  if exists (select 1 from public.patentes where (ordem < p_ordem and xp_minimo >= p_xp) or (ordem > p_ordem and xp_minimo <= p_xp)) then raise exception 'O XP mínimo precisa crescer junto com a ordem das patentes.'; end if;
  update public.patentes set nome = trim(p_nome), xp_minimo = p_xp where ordem = p_ordem;
end $$;
revoke all on function public.salvar_patente(integer, text, integer) from public, anon;
grant execute on function public.salvar_patente(integer, text, integer) to authenticated;

create or replace function public.salvar_temporada(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_mods text[] := case when jsonb_typeof(p -> 'modalidades') = 'array' and jsonb_array_length(p -> 'modalidades') > 0 then array(select jsonb_array_elements_text(p -> 'modalidades')) end;
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master cria temporadas.'; end if;
  if v_id is null then
    insert into public.temporadas (nome, inicio, fim, regulamento, modalidades, min_partidas, pontos, status, criada_por)
    values (trim(p ->> 'nome'), (p ->> 'inicio')::date, (p ->> 'fim')::date, nullif(trim(coalesce(p ->> 'regulamento', '')), ''), v_mods, coalesce((p ->> 'min_partidas')::int, 5),
            coalesce(p -> 'pontos', '{"vitoria":3,"empate":1,"objetivo":1,"fair_play":1,"limite_objetivos":5}'::jsonb), coalesce(nullif(p ->> 'status', ''), 'planejada'), (select auth.uid()))
    returning id into v_id;
  else
    if (select status from public.temporadas where id = v_id) = 'encerrada' then raise exception 'Temporada encerrada não muda mais.'; end if;
    if p ->> 'status' = 'encerrada' then raise exception 'Use o encerramento da temporada.'; end if;
    update public.temporadas set nome = trim(p ->> 'nome'), inicio = (p ->> 'inicio')::date, fim = (p ->> 'fim')::date, regulamento = nullif(trim(coalesce(p ->> 'regulamento', '')), ''),
      modalidades = v_mods, min_partidas = coalesce((p ->> 'min_partidas')::int, min_partidas), pontos = coalesce(p -> 'pontos', pontos), status = coalesce(nullif(p ->> 'status', ''), status) where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.salvar_temporada(jsonb) from public, anon;
grant execute on function public.salvar_temporada(jsonb) to authenticated;

-- Hall dos Operadores. Só eventos com apuração (não casuais) e só perfis públicos. Desempate: valor, partidas válidas, nickname.
create or replace function public.hall(p_tipo text default 'xp', p_temporada uuid default null, p_ano integer default null, p_uf text default null, p_campo uuid default null, p_modalidade text default null, p_limite integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.temporadas; v_de date; v_ate date; v_min int := 1; pt jsonb := '{"vitoria":3,"empate":1,"objetivo":1,"fair_play":1,"limite_objetivos":5}'; r jsonb;
begin
  if p_temporada is not null then
    select * into t from public.temporadas where id = p_temporada;
    if t.id is null then return '[]'::jsonb; end if;
    if t.status = 'encerrada' and p_tipo = 'pontos' and p_uf is null and p_campo is null and p_modalidade is null then
      return (select coalesce(jsonb_agg(s.dados || jsonb_build_object('pos', s.posicao) order by s.posicao), '[]'::jsonb) from public.temporada_snapshots s where s.temporada_id = t.id and s.posicao <= p_limite);
    end if;
    v_de := t.inicio; v_ate := t.fim; pt := t.pontos; if p_tipo in ('pontos', 'kd') then v_min := t.min_partidas; end if;
  elsif p_ano is not null then v_de := make_date(p_ano, 1, 1); v_ate := make_date(p_ano, 12, 31); end if;
  if p_tipo = 'kd' and p_temporada is null then v_min := 5; end if;
  with pub as (
    select p.id, p.nickname, case when p.mostrar_foto then p.avatar_path end as avatar_path, public.patente_de(public.xp_total(p.id)) as patente, public.xp_total(p.id) as xp,
      (select e.sigla from public.equipe_membros m join public.equipes e on e.id = m.equipe_id and e.ativa and e.publica where m.user_id = p.id and p.mostrar_equipe) as equipe
    from public.profiles p where p.perfil_publico and not p.perfil_suspenso and p.nickname is not null and (p_uf is null or (p.mostrar_cidade and p.uf = upper(p_uf)))),
  lin as (
    select r.user_id, r.equipe_id, r.equipe_nome, r.equipe_sigla, r.resultado, r.eliminacoes, r.sofridas, r.objetivos, r.reanimacoes, r.acoes_especialista, r.fair_play, r.penalidades
    from public.resultados_publicados r join public.eventos e on e.id = r.evento_id
    where r.vigente and e.apuracao <> 'casual' and (v_de is null or e.data_inicio::date between v_de and v_ate) and (p_campo is null or e.campo_id = p_campo)
      and (p_modalidade is null or e.modalidade = p_modalidade) and (t.modalidades is null or e.modalidade = any (t.modalidades))),
  pres as (
    select i.cliente_id as user_id, count(distinct e.id) as jogos from public.ingressos i join public.eventos e on e.id = i.evento_id
    where i.status = 'utilizado' and i.checkin_em is not null and (v_de is null or e.data_inicio::date between v_de and v_ate) and (p_campo is null or e.campo_id = p_campo) and (p_modalidade is null or e.modalidade = p_modalidade) group by 1),
  ag as (
    select user_id, count(*) as partidas, count(*) filter (where eliminacoes is not null and sofridas is not null) as partidas_kd,
      sum(eliminacoes) as elim, sum(eliminacoes) filter (where eliminacoes is not null and sofridas is not null) as e_kd, sum(sofridas) filter (where eliminacoes is not null and sofridas is not null) as s_kd,
      sum(objetivos) as obj, sum(coalesce(reanimacoes, 0) + coalesce(acoes_especialista, 0)) as esp,
      sum((case resultado when 'vitoria' then (pt ->> 'vitoria')::numeric when 'empate' then (pt ->> 'empate')::numeric else 0 end)
        + least(coalesce(objetivos, 0), (pt ->> 'limite_objetivos')::int) * (pt ->> 'objetivo')::numeric
        + case when fair_play and coalesce(penalidades, 0) = 0 then (pt ->> 'fair_play')::numeric else 0 end) as pontos
    from lin where user_id is not null group by user_id),
  val as (
    select pub.*, coalesce(ag.partidas, 0) as partidas, coalesce(ag.partidas_kd, 0) as partidas_kd, coalesce(pres.jogos, 0) as jogos,
      case p_tipo when 'xp' then pub.xp::numeric when 'pontos' then ag.pontos when 'eliminacoes' then ag.elim::numeric when 'objetivos' then ag.obj::numeric when 'especialistas' then ag.esp::numeric
        when 'presenca' then pres.jogos::numeric when 'kd' then case when ag.s_kd > 0 then round(ag.e_kd::numeric / ag.s_kd, 2) end end as valor
    from pub left join ag on ag.user_id = pub.id left join pres on pres.user_id = pub.id
    where p_tipo in ('xp', 'presenca') or (case when p_tipo = 'kd' then coalesce(ag.partidas_kd, 0) else coalesce(ag.partidas, 0) end) >= v_min)
  select coalesce(jsonb_agg(x order by (x ->> 'pos')::int), '[]'::jsonb) into r from (
    select jsonb_build_object('pos', row_number() over (order by valor desc, partidas desc, lower(nickname)), 'nickname', nickname, 'avatar_path', avatar_path, 'patente', patente, 'equipe', equipe,
      'valor', valor, 'partidas', partidas, 'partidas_kd', partidas_kd, 'jogos', jogos) x
    from val where valor is not null and valor > 0 order by valor desc, partidas desc, lower(nickname) limit least(greatest(p_limite, 1), 200)) q;
  return r;
end $$;
grant execute on function public.hall(text, uuid, integer, text, uuid, text, integer) to anon, authenticated;

-- Ranking de unidades pela escalação histórica: total e média por participação, para tamanho não decidir sozinho.
create or replace function public.hall_equipes(p_temporada uuid default null, p_ano integer default null, p_limite integer default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (select * from public.temporadas where id = p_temporada),
  lin as (
    select r.equipe_id, r.resultado, r.objetivos, r.fair_play, r.penalidades, r.user_id
    from public.resultados_publicados r join public.eventos e on e.id = r.evento_id left join t on true
    where r.vigente and r.equipe_id is not null and e.apuracao <> 'casual'
      and (p_temporada is null or (e.data_inicio::date between t.inicio and t.fim and (t.modalidades is null or e.modalidade = any (t.modalidades))))
      and (p_ano is null or extract(year from e.data_inicio) = p_ano)),
  ag as (
    select equipe_id, count(*) as participacoes, count(distinct user_id) as operadores,
      sum((case resultado when 'vitoria' then 3 when 'empate' then 1 else 0 end) + least(coalesce(objetivos, 0), 5) + case when fair_play and coalesce(penalidades, 0) = 0 then 1 else 0 end) as pontos
    from lin group by equipe_id)
  select coalesce(jsonb_agg(x order by (x ->> 'pos')::int), '[]'::jsonb) from (
    select jsonb_build_object('pos', row_number() over (order by round(ag.pontos::numeric / ag.participacoes, 2) desc, ag.pontos desc, lower(e.nome)), 'id', e.id, 'nome', e.nome, 'sigla', e.sigla, 'brasao_path', e.brasao_path,
      'pontos', ag.pontos, 'media', round(ag.pontos::numeric / ag.participacoes, 2), 'participacoes', ag.participacoes, 'operadores', ag.operadores) x
    from ag join public.equipes e on e.id = ag.equipe_id and e.ativa and e.publica where ag.participacoes >= 5 limit least(greatest(p_limite, 1), 200)) q;
$$;
grant execute on function public.hall_equipes(uuid, integer, integer) to anon, authenticated;

create or replace function public.encerrar_temporada(p_temporada uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare t public.temporadas; j jsonb; x jsonb; v_n int := 0; v_user uuid;
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master encerra temporadas.'; end if;
  select * into t from public.temporadas where id = p_temporada for update;
  if t.id is null or t.status = 'encerrada' then raise exception 'Temporada não encontrada ou já encerrada.'; end if;
  j := public.hall('pontos', p_temporada, null, null, null, null, 200);
  for x in select * from jsonb_array_elements(j) loop
    select id into v_user from public.profiles where lower(nickname) = lower(x ->> 'nickname');
    insert into public.temporada_snapshots (temporada_id, posicao, user_id, nickname, pontos, partidas, dados)
    values (p_temporada, (x ->> 'pos')::int, v_user, x ->> 'nickname', (x ->> 'valor')::numeric, (x ->> 'partidas')::int, x - 'pos');
    v_n := v_n + 1;
    if (x ->> 'pos')::int = 1 and v_user is not null then perform public.avaliar_conquistas(v_user); end if;
  end loop;
  update public.temporadas set status = 'encerrada', encerrada_em = now() where id = p_temporada;
  return v_n;
end $$;
revoke all on function public.encerrar_temporada(uuid) from public, anon;
grant execute on function public.encerrar_temporada(uuid) to authenticated;

create or replace function public.carreira(p_nickname text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('xp', x.xp, 'patente', public.patente_de(x.xp),
    'proxima', (select jsonb_build_object('nome', nome, 'xp_minimo', xp_minimo) from public.patentes where xp_minimo > x.xp order by xp_minimo limit 1),
    'piso', (select max(xp_minimo) from public.patentes where xp_minimo <= x.xp),
    'conquistas', (select coalesce(jsonb_agg(jsonb_build_object('chave', c.chave, 'nome', c.nome, 'descricao', c.descricao, 'raridade', c.raridade, 'em', o.conquistada_em) order by c.ordem), '[]'::jsonb)
                   from public.conquistas_operador o join public.conquistas c on c.chave = o.chave where o.user_id = x.id and not o.revogada),
    'extrato', case when x.id = (select auth.uid()) then (select coalesce(jsonb_agg(jsonb_build_object('xp', l.xp, 'em', l.created_at, 'evento', e.titulo, 'motivo', l.detalhe ->> 'motivo', 'regra', l.regra_versao) order by l.created_at desc), '[]'::jsonb)
                   from (select * from public.xp_ledger where user_id = x.id order by created_at desc limit 30) l left join public.eventos e on e.id = l.evento_id) end)
  from (select p.id, public.xp_total(p.id) as xp from public.profiles p
        where case when p_nickname is null then p.id = (select auth.uid())
              else lower(p.nickname) = lower(trim(p_nickname)) and (p.id = (select auth.uid()) or (p.perfil_publico and not p.perfil_suspenso and p.mostrar_estatisticas)) end) x;
$$;
grant execute on function public.carreira(text) to anon, authenticated;

create or replace function public.revogar_conquista(p_nickname text, p_chave text, p_motivo text, p_revogar boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master.'; end if;
  if p_revogar and nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Informe o motivo.'; end if;
  update public.conquistas_operador set revogada = p_revogar, revogada_motivo = case when p_revogar then trim(p_motivo) end, revogada_por = case when p_revogar then (select auth.uid()) end
  where chave = p_chave and user_id = (select id from public.profiles where lower(nickname) = lower(trim(p_nickname)));
  if not found then raise exception 'Conquista não encontrada para este operador.'; end if;
end $$;
revoke all on function public.revogar_conquista(text, text, text, boolean) from public, anon;
grant execute on function public.revogar_conquista(text, text, text, boolean) to authenticated;

-- Sinais para revisão humana. Não é acusação: só aponta o que merece ser conferido.
create or replace function public.anomalias_resultados() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x ->> 'quando' desc), '[]'::jsonb) from (
    select jsonb_build_object('tipo', 'Eliminações muito altas em uma partida', 'evento_id', e.id, 'evento', e.titulo, 'detalhe', coalesce(r.participante_nome, '') || ': ' || r.eliminacoes || ' em ' || r.sumula_nome, 'quando', r.publicado_em) x
    from public.resultados_publicados r join public.eventos e on e.id = r.evento_id where r.vigente and r.eliminacoes >= 40
    union all
    select jsonb_build_object('tipo', 'Quem publicou também está na súmula', 'evento_id', e.id, 'evento', e.titulo, 'detalhe', coalesce(r.participante_nome, ''), 'quando', r.publicado_em)
    from public.resultados_publicados r join public.eventos e on e.id = r.evento_id where r.vigente and r.user_id is not null and r.user_id = r.publicado_por
    union all
    select jsonb_build_object('tipo', 'Mesma pessoa lançou e publicou', 'evento_id', e.id, 'evento', e.titulo, 'detalhe', 'Versão ' || e.resultado_versao, 'quando', e.resultado_publicado_em)
    from public.eventos e where e.resultado_versao > 0 and e.resultado_enviado_por is not null
      and e.resultado_enviado_por = (select r.publicado_por from public.resultados_publicados r where r.evento_id = e.id and r.vigente limit 1)
    union all
    select jsonb_build_object('tipo', 'Resultado retificado 3 vezes ou mais', 'evento_id', e.id, 'evento', e.titulo, 'detalhe', 'Versão ' || e.resultado_versao, 'quando', e.resultado_publicado_em)
    from public.eventos e where e.resultado_versao >= 4
    union all
    select jsonb_build_object('tipo', 'Mesmo participante duas vezes na mesma partida', 'evento_id', e.id, 'evento', e.titulo, 'detalhe', r.sumula_nome, 'quando', max(r.publicado_em))
    from public.resultados_publicados r join public.eventos e on e.id = r.evento_id where r.vigente and r.user_id is not null group by e.id, e.titulo, r.sumula_nome, r.user_id having count(*) > 1) q
  where public.is_admin();
$$;
revoke all on function public.anomalias_resultados() from public, anon;
grant execute on function public.anomalias_resultados() to authenticated;
