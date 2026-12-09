-- Fase 4: súmulas, validação, publicação versionada, contestação, K/D e relatório pós-operação.
insert into public.permissoes_catalogo (chave, modulo, rotulo, ordem) values
  ('resultados.lancar', 'Resultados', 'Lançar súmulas e enviar para validação', 70),
  ('resultados.publicar', 'Resultados', 'Validar, publicar e retificar resultados; responder contestações', 71);

alter table public.eventos
  add column resultado_status text not null default 'nao_iniciado' check (resultado_status in ('nao_iniciado', 'rascunho', 'em_validacao', 'publicado', 'retificado')),
  add column apuracao text not null default 'casual' check (apuracao in ('casual', 'classificado', 'parcial')),
  add column cobertura text not null default 'nenhuma' check (cobertura in ('nenhuma', 'coletiva', 'individual')),
  add column regras_apuracao text check (regras_apuracao is null or length(regras_apuracao) <= 2000),
  add column prazo_contestacao_dias integer not null default 7 check (prazo_contestacao_dias between 0 and 60),
  add column resultado_versao integer not null default 0,
  add column resultado_hash text, add column resultado_publicado_em timestamptz,
  add column resultado_enviado_por uuid references public.profiles(id) on delete set null;
create index eventos_resultado_enviado_por_idx on public.eventos (resultado_enviado_por);

create or replace function public.proteger_resultado() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.resultado_status, new.resultado_versao, new.resultado_hash, new.resultado_publicado_em, new.resultado_enviado_por)
     is distinct from (old.resultado_status, old.resultado_versao, old.resultado_hash, old.resultado_publicado_em, old.resultado_enviado_por)
     and coalesce(current_setting('app.resultado', true), '') <> '1' then
    raise exception 'O estado do resultado só muda pelo fluxo de súmula, validação e publicação.';
  end if;
  return new;
end $$;
create trigger eventos_proteger_resultado before update on public.eventos for each row execute function public.proteger_resultado();

create table public.sumulas (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  escopo text not null check (escopo in ('evento', 'rodada')),
  nome text not null check (length(trim(nome)) between 1 and 60),
  ordem integer not null default 1, created_at timestamptz not null default now(),
  criado_por uuid references public.profiles(id) on delete set null);
create index sumulas_evento_idx on public.sumulas (evento_id);
create index sumulas_criado_por_idx on public.sumulas (criado_por);
create table public.sumula_linhas (
  id uuid primary key default gen_random_uuid(),
  sumula_id uuid not null references public.sumulas(id) on delete cascade,
  ingresso_id uuid not null references public.ingressos(id) on delete cascade,
  faccao text check (faccao is null or length(faccao) <= 40),
  resultado text check (resultado is null or resultado in ('vitoria', 'derrota', 'empate', 'sem_resultado')),
  eliminacoes integer check (eliminacoes between 0 and 999), sofridas integer check (sofridas between 0 and 999),
  objetivos integer check (objetivos between 0 and 999), reanimacoes integer check (reanimacoes between 0 and 999),
  acoes_especialista integer check (acoes_especialista between 0 and 999), penalidades integer check (penalidades between 0 and 999),
  fair_play boolean, observacao text check (observacao is null or length(observacao) <= 300),
  unique (sumula_id, ingresso_id));
create index sumula_linhas_ingresso_idx on public.sumula_linhas (ingresso_id);
create table public.resultados_publicados (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  versao integer not null, vigente boolean not null default true,
  sumula_nome text not null, sumula_ordem integer not null, escopo text not null,
  ingresso_id uuid references public.ingressos(id) on delete set null,
  user_id uuid references public.profiles(id) on delete set null,
  participante_nome text, faccao text, equipe_id uuid references public.equipes(id) on delete set null, equipe_nome text, equipe_sigla text, squad_nome text, classe text,
  resultado text, eliminacoes integer, sofridas integer, objetivos integer, reanimacoes integer, acoes_especialista integer, penalidades integer, fair_play boolean,
  publicado_em timestamptz not null default now(), publicado_por uuid references public.profiles(id) on delete set null);
create index resultados_evento_idx on public.resultados_publicados (evento_id) where vigente;
create index resultados_user_idx on public.resultados_publicados (user_id) where vigente;
create index resultados_ingresso_idx on public.resultados_publicados (ingresso_id);
create index resultados_equipe_idx on public.resultados_publicados (equipe_id);
create index resultados_publicado_por_idx on public.resultados_publicados (publicado_por);
create table public.contestacoes (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  versao integer not null, texto text not null check (length(trim(texto)) between 10 and 1000),
  status text not null default 'aberta' check (status in ('aberta', 'aceita', 'rejeitada')),
  resposta text, created_at timestamptz not null default now(), resolvida_em timestamptz,
  resolvida_por uuid references public.profiles(id) on delete set null);
create index contestacoes_evento_idx on public.contestacoes (evento_id);
create index contestacoes_user_idx on public.contestacoes (user_id);
create index contestacoes_resolvida_por_idx on public.contestacoes (resolvida_por);
alter table public.sumulas enable row level security;
alter table public.sumula_linhas enable row level security;
alter table public.resultados_publicados enable row level security;
alter table public.contestacoes enable row level security;
revoke all on public.sumulas, public.sumula_linhas, public.resultados_publicados, public.contestacoes from anon, authenticated;
create trigger auditar_contestacoes after insert or update on public.contestacoes for each row execute function public.auditar();

create or replace function public.pode_resultado(p_evento uuid, p_publicar boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_permissao(case when p_publicar then 'resultados.publicar' else 'resultados.lancar' end, public.campo_do_evento(p_evento))
      or (not p_publicar and public.tem_permissao('resultados.publicar', public.campo_do_evento(p_evento)));
$$;
revoke all on function public.pode_resultado(uuid, boolean) from public, anon;
grant execute on function public.pode_resultado(uuid, boolean) to authenticated;

create or replace function public.estado_resultado(p_evento uuid, p_status text, p_extra jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.resultado', '1', true);
  update public.eventos set resultado_status = p_status,
    resultado_versao = coalesce((p_extra ->> 'versao')::int, resultado_versao), resultado_hash = coalesce(p_extra ->> 'hash', resultado_hash),
    resultado_publicado_em = case when p_extra ? 'publicado' then now() else resultado_publicado_em end,
    resultado_enviado_por = case when p_extra ? 'enviado_por' then (p_extra ->> 'enviado_por')::uuid else resultado_enviado_por end
  where id = p_evento;
  perform set_config('app.resultado', '', true);
end $$;
revoke all on function public.estado_resultado(uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.abrir_sumula(p_evento uuid, p_escopo text, p_nome text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_ev public.eventos; v_id uuid; v_ordem int;
begin
  if not public.pode_resultado(p_evento) then raise exception 'Sem permissão para lançar resultados neste campo.'; end if;
  select * into v_ev from public.eventos where id = p_evento for update;
  if v_ev.resultado_status = 'em_validacao' then raise exception 'O resultado está em validação. Devolva para rascunho antes de alterar.'; end if;
  if p_escopo not in ('evento', 'rodada') then raise exception 'Tipo de súmula inválido.'; end if;
  if exists (select 1 from public.sumulas where evento_id = p_evento and escopo <> p_escopo) then
    raise exception 'Este evento já tem súmula de outro tipo. Lance por evento ou por rodada, nunca os dois, para não contar em dobro.'; end if;
  if p_escopo = 'evento' and exists (select 1 from public.sumulas where evento_id = p_evento) then raise exception 'A súmula do evento já existe.'; end if;
  if not exists (select 1 from public.ingressos where evento_id = p_evento and status = 'utilizado' and checkin_em is not null) then
    raise exception 'Nenhuma presença registrada na portaria: não há quem colocar na súmula.'; end if;
  select coalesce(max(ordem), 0) + 1 into v_ordem from public.sumulas where evento_id = p_evento;
  if v_ordem > 30 then raise exception 'Limite de rodadas atingido.'; end if;
  insert into public.sumulas (evento_id, escopo, nome, ordem, criado_por)
  values (p_evento, p_escopo, coalesce(nullif(trim(coalesce(p_nome, '')), ''), case when p_escopo = 'evento' then 'Evento' else 'Rodada ' || v_ordem end), v_ordem, (select auth.uid()))
  returning id into v_id;
  insert into public.sumula_linhas (sumula_id, ingresso_id)
  select v_id, i.id from public.ingressos i where i.evento_id = p_evento and i.status = 'utilizado' and i.checkin_em is not null;
  if v_ev.resultado_status = 'nao_iniciado' then perform public.estado_resultado(p_evento, 'rascunho'); end if;
  return v_id;
end $$;
revoke all on function public.abrir_sumula(uuid, text, text) from public, anon;
grant execute on function public.abrir_sumula(uuid, text, text) to authenticated;

create or replace function public.excluir_sumula(p_sumula uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ev uuid;
begin
  select evento_id into v_ev from public.sumulas where id = p_sumula;
  if v_ev is null or not public.pode_resultado(v_ev) then raise exception 'Súmula não encontrada ou sem permissão.'; end if;
  if (select resultado_status from public.eventos where id = v_ev) = 'em_validacao' then raise exception 'O resultado está em validação.'; end if;
  execute 'delete from public.sumulas where id = $1' using p_sumula;
end $$;
revoke all on function public.excluir_sumula(uuid) from public, anon;
grant execute on function public.excluir_sumula(uuid) to authenticated;

create or replace function public.salvar_sumula(p_sumula uuid, p_linhas jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_ev uuid; l jsonb; v_n int := 0; v_ing uuid;
  num constant text[] := array['eliminacoes', 'sofridas', 'objetivos', 'reanimacoes', 'acoes_especialista', 'penalidades']; k text;
begin
  select evento_id into v_ev from public.sumulas where id = p_sumula;
  if v_ev is null or not public.pode_resultado(v_ev) then raise exception 'Súmula não encontrada ou sem permissão.'; end if;
  if (select resultado_status from public.eventos where id = v_ev) = 'em_validacao' then raise exception 'O resultado está em validação. Devolva para rascunho antes de alterar.'; end if;
  for l in select * from jsonb_array_elements(p_linhas) loop
    v_ing := (l ->> 'ingresso_id')::uuid;
    if not exists (select 1 from public.ingressos where id = v_ing and evento_id = v_ev and status = 'utilizado' and checkin_em is not null) then
      raise exception 'Só entra na súmula quem teve a presença registrada na portaria.'; end if;
    foreach k in array num loop
      if nullif(l ->> k, '') is not null and ((l ->> k) !~ '^\d{1,3}$') then raise exception 'Valor inválido em %: use número inteiro de 0 a 999 ou deixe em branco (N/D).', k; end if;
    end loop;
    if nullif(l ->> 'resultado', '') is not null and (l ->> 'resultado') not in ('vitoria', 'derrota', 'empate', 'sem_resultado') then raise exception 'Resultado inválido.'; end if;
    insert into public.sumula_linhas (sumula_id, ingresso_id, faccao, resultado, eliminacoes, sofridas, objetivos, reanimacoes, acoes_especialista, penalidades, fair_play, observacao)
    values (p_sumula, v_ing, nullif(trim(coalesce(l ->> 'faccao', '')), ''), nullif(l ->> 'resultado', ''), nullif(l ->> 'eliminacoes', '')::int, nullif(l ->> 'sofridas', '')::int,
            nullif(l ->> 'objetivos', '')::int, nullif(l ->> 'reanimacoes', '')::int, nullif(l ->> 'acoes_especialista', '')::int, nullif(l ->> 'penalidades', '')::int,
            nullif(l ->> 'fair_play', '')::boolean, nullif(trim(coalesce(l ->> 'observacao', '')), ''))
    on conflict (sumula_id, ingresso_id) do update set faccao = excluded.faccao, resultado = excluded.resultado, eliminacoes = excluded.eliminacoes, sofridas = excluded.sofridas,
      objetivos = excluded.objetivos, reanimacoes = excluded.reanimacoes, acoes_especialista = excluded.acoes_especialista, penalidades = excluded.penalidades,
      fair_play = excluded.fair_play, observacao = excluded.observacao;
    v_n := v_n + 1;
  end loop;
  if (select resultado_status from public.eventos where id = v_ev) = 'nao_iniciado' then perform public.estado_resultado(v_ev, 'rascunho'); end if;
  return v_n;
end $$;
revoke all on function public.salvar_sumula(uuid, jsonb) from public, anon;
grant execute on function public.salvar_sumula(uuid, jsonb) to authenticated;

create or replace function public.sumulas_do_evento(p_evento uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'escopo', s.escopo, 'ordem', s.ordem,
    'linhas', (select coalesce(jsonb_agg((to_jsonb(l) - 'sumula_id' - 'id') || jsonb_build_object('nome', coalesce(i.participante_nome, p.nome), 'nickname', case when i.participante_nome is null or i.participante_nome = p.nome then p.nickname end)
                 order by lower(coalesce(i.participante_nome, p.nome))), '[]'::jsonb)
               from public.sumula_linhas l join public.ingressos i on i.id = l.ingresso_id left join public.profiles p on p.id = i.cliente_id where l.sumula_id = s.id)) order by s.ordem), '[]'::jsonb)
  from public.sumulas s where s.evento_id = p_evento and public.pode_resultado(p_evento);
$$;
revoke all on function public.sumulas_do_evento(uuid) from public, anon;
grant execute on function public.sumulas_do_evento(uuid) to authenticated;

create or replace function public.enviar_resultado(p_evento uuid, p_enviar boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare v_st text;
begin
  if not public.pode_resultado(p_evento) then raise exception 'Sem permissão.'; end if;
  select resultado_status into v_st from public.eventos where id = p_evento for update;
  if p_enviar then
    if v_st = 'em_validacao' then raise exception 'O resultado já está em validação.'; end if;
    if not exists (select 1 from public.sumulas where evento_id = p_evento) then raise exception 'Crie ao menos uma súmula.'; end if;
    perform public.estado_resultado(p_evento, 'em_validacao', jsonb_build_object('enviado_por', (select auth.uid())));
  else
    if v_st <> 'em_validacao' then raise exception 'O resultado não está em validação.'; end if;
    perform public.estado_resultado(p_evento, case when (select resultado_versao from public.eventos where id = p_evento) = 0 then 'rascunho' when (select resultado_versao from public.eventos where id = p_evento) = 1 then 'publicado' else 'retificado' end);
  end if;
end $$;
revoke all on function public.enviar_resultado(uuid, boolean) from public, anon;
grant execute on function public.enviar_resultado(uuid, boolean) to authenticated;

create or replace function public.publicar_resultado(p_evento uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_ev public.eventos; v_hash text; v_versao int;
begin
  if not public.pode_resultado(p_evento, true) then raise exception 'Sem permissão para publicar resultados neste campo.'; end if;
  select * into v_ev from public.eventos where id = p_evento for update;
  if v_ev.resultado_status <> 'em_validacao' then raise exception 'Envie o resultado para validação antes de publicar.'; end if;
  select md5(coalesce(string_agg(s.nome || '|' || s.ordem || '|' || (to_jsonb(l) - 'id' - 'sumula_id')::text, ';' order by s.ordem, l.ingresso_id), '')) into v_hash
  from public.sumula_linhas l join public.sumulas s on s.id = l.sumula_id where s.evento_id = p_evento;
  if v_hash = v_ev.resultado_hash then -- republicar sem mudança não cria versão nova
    perform public.estado_resultado(p_evento, case when v_ev.resultado_versao <= 1 then 'publicado' else 'retificado' end);
    return v_ev.resultado_versao;
  end if;
  v_versao := v_ev.resultado_versao + 1;
  update public.resultados_publicados set vigente = false where evento_id = p_evento and vigente;
  insert into public.resultados_publicados (evento_id, versao, sumula_nome, sumula_ordem, escopo, ingresso_id, user_id, participante_nome, faccao, equipe_id, equipe_nome, equipe_sigla, squad_nome, classe,
    resultado, eliminacoes, sofridas, objetivos, reanimacoes, acoes_especialista, penalidades, fair_play, publicado_por)
  select p_evento, v_versao, s.nome, s.ordem, s.escopo, i.id, case when i.participante_nome is null or i.participante_nome = p.nome then i.cliente_id end, coalesce(i.participante_nome, p.nome), l.faccao,
    x.equipe_id, x.equipe_nome, x.equipe_sigla, x.squad_nome, x.classe, l.resultado, l.eliminacoes, l.sofridas, l.objetivos, l.reanimacoes, l.acoes_especialista, l.penalidades, l.fair_play, (select auth.uid())
  from public.sumula_linhas l join public.sumulas s on s.id = l.sumula_id join public.ingressos i on i.id = l.ingresso_id left join public.profiles p on p.id = i.cliente_id
    left join public.escalacoes x on x.evento_id = p_evento and x.user_id = i.cliente_id and (i.participante_nome is null or i.participante_nome = p.nome)
  where s.evento_id = p_evento;
  perform public.estado_resultado(p_evento, case when v_versao = 1 then 'publicado' else 'retificado' end, jsonb_build_object('versao', v_versao, 'hash', v_hash, 'publicado', true));
  return v_versao;
end $$;
revoke all on function public.publicar_resultado(uuid) from public, anon;
grant execute on function public.publicar_resultado(uuid) to authenticated;

-- Estatísticas oficiais: só linhas vigentes publicadas. K/D = soma das efetuadas / soma das sofridas, usando só partidas com os dois números.
create or replace function public.estatisticas_periodo(p_user uuid, p_de date default null, p_ate date default null, p_modalidade text default null, p_campo uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with pres as (
    select e.id, e.campo_id, e.modalidade, i.checkin_em from public.ingressos i join public.eventos e on e.id = i.evento_id
    where i.cliente_id = p_user and i.status = 'utilizado' and i.checkin_em is not null
      and (p_de is null or e.data_inicio::date >= p_de) and (p_ate is null or e.data_inicio::date <= p_ate) and (p_modalidade is null or e.modalidade = p_modalidade) and (p_campo is null or e.campo_id = p_campo)),
  lin as (
    select r.* from public.resultados_publicados r join public.eventos e on e.id = r.evento_id
    where r.vigente and r.user_id = p_user
      and (p_de is null or e.data_inicio::date >= p_de) and (p_ate is null or e.data_inicio::date <= p_ate) and (p_modalidade is null or e.modalidade = p_modalidade) and (p_campo is null or e.campo_id = p_campo))
  select jsonb_build_object(
    'jogos', (select count(distinct id) from pres), 'campos', (select count(distinct campo_id) from pres),
    'primeiro_jogo', (select min(checkin_em) from pres), 'ultimo_jogo', (select max(checkin_em) from pres),
    'modalidades', (select coalesce(jsonb_agg(distinct modalidade), '[]'::jsonb) from pres),
    'partidas', (select count(*) from lin), 'partidas_com_resultado', (select count(*) from lin where resultado in ('vitoria', 'derrota', 'empate')),
    'vitorias', (select count(*) from lin where resultado = 'vitoria'), 'derrotas', (select count(*) from lin where resultado = 'derrota'), 'empates', (select count(*) from lin where resultado = 'empate'),
    'partidas_kd', (select count(*) from lin where eliminacoes is not null and sofridas is not null),
    'eliminacoes', (select sum(eliminacoes) from lin where eliminacoes is not null),
    'eliminacoes_kd', (select sum(eliminacoes) from lin where eliminacoes is not null and sofridas is not null),
    'sofridas_kd', (select sum(sofridas) from lin where eliminacoes is not null and sofridas is not null),
    'kd', (select case when sum(sofridas) > 0 then round(sum(eliminacoes)::numeric / sum(sofridas), 2) end from lin where eliminacoes is not null and sofridas is not null),
    'objetivos', (select sum(objetivos) from lin where objetivos is not null), 'reanimacoes', (select sum(reanimacoes) from lin where reanimacoes is not null));
$$;
revoke all on function public.estatisticas_periodo(uuid, date, date, text, uuid) from public, anon, authenticated;

create or replace function public.estatisticas_operador(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$ select public.estatisticas_periodo(p_user); $$;

create or replace function public.estatisticas_publicas(p_nickname text, p_de date default null, p_ate date default null, p_modalidade text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.estatisticas_periodo(p.id, p_de, p_ate, p_modalidade) from public.profiles p
  where lower(p.nickname) = lower(trim(p_nickname))
    and (p.id = (select auth.uid()) or (p.perfil_publico and not p.perfil_suspenso and p.mostrar_estatisticas
         and not exists (select 1 from public.bloqueios b where b.user_id = p.id and b.bloqueado_id = (select auth.uid()))));
$$;
grant execute on function public.estatisticas_publicas(text, date, date, text) to anon, authenticated;

-- Resultado público do evento: só a versão vigente. Quem não tem perfil público aparece sem identificação.
create or replace function public.resultado_do_evento(p_evento uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('evento_id', e.id, 'titulo', e.titulo, 'data_inicio', e.data_inicio, 'modalidade', e.modalidade, 'campo', c.nome, 'campo_id', c.id, 'banner_path', coalesce(e.banner_path, c.banner_path),
    'status', e.resultado_status, 'versao', e.resultado_versao, 'publicado_em', e.resultado_publicado_em, 'apuracao', e.apuracao, 'cobertura', e.cobertura, 'regras_apuracao', e.regras_apuracao,
    'prazo_contestacao_dias', e.prazo_contestacao_dias, 'participei', exists (select 1 from public.resultados_publicados r where r.evento_id = e.id and r.vigente and r.user_id = (select auth.uid())),
    'linhas', (select coalesce(jsonb_agg(jsonb_build_object('rodada', r.sumula_nome, 'ordem', r.sumula_ordem, 'faccao', r.faccao, 'resultado', r.resultado,
        'nickname', case when p.perfil_publico and not p.perfil_suspenso then p.nickname end, 'avatar_path', case when p.perfil_publico and not p.perfil_suspenso and p.mostrar_foto then p.avatar_path end,
        'eu', r.user_id = (select auth.uid()), 'equipe', case when p.mostrar_equipe and p.perfil_publico then r.equipe_sigla end,
        'eliminacoes', r.eliminacoes, 'sofridas', r.sofridas, 'objetivos', r.objetivos, 'reanimacoes', r.reanimacoes, 'acoes_especialista', r.acoes_especialista, 'penalidades', r.penalidades)
        order by r.sumula_ordem, r.faccao nulls last, r.eliminacoes desc nulls last), '[]'::jsonb)
      from public.resultados_publicados r left join public.profiles p on p.id = r.user_id where r.evento_id = e.id and r.vigente))
  from public.eventos e join public.campos c on c.id = e.campo_id
  where e.id = p_evento and e.resultado_status in ('publicado', 'retificado') and e.status in ('publicado', 'encerrado') and public.campo_publico(c.id);
$$;
grant execute on function public.resultado_do_evento(uuid) to anon, authenticated;

-- Relatório pós-operação do próprio jogador.
create or replace function public.meu_aar(p_evento uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('escalacao', (select to_jsonb(x) - 'user_id' - 'evento_id' from public.escalacoes x where x.evento_id = p_evento and x.user_id = u.id),
    'presente', exists (select 1 from public.ingressos i where i.evento_id = p_evento and i.cliente_id = u.id and i.status = 'utilizado'),
    'linhas', (select coalesce(jsonb_agg(to_jsonb(r) - 'id' - 'user_id' - 'ingresso_id' - 'publicado_por' - 'participante_nome' order by r.sumula_ordem), '[]'::jsonb) from public.resultados_publicados r where r.evento_id = p_evento and r.vigente and r.user_id = u.id),
    'contestacoes', (select coalesce(jsonb_agg(to_jsonb(c) - 'user_id' - 'resolvida_por' order by c.created_at desc), '[]'::jsonb) from public.contestacoes c where c.evento_id = p_evento and c.user_id = u.id))
  from (select (select auth.uid()) as id) u where u.id is not null;
$$;
revoke all on function public.meu_aar(uuid) from public, anon;
grant execute on function public.meu_aar(uuid) to authenticated;

create or replace function public.minhas_missoes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.titulo, 'data_inicio', e.data_inicio, 'campo', c.nome, 'status', e.resultado_status) order by e.data_inicio desc), '[]'::jsonb)
  from public.eventos e join public.campos c on c.id = e.campo_id
  where exists (select 1 from public.ingressos i where i.evento_id = e.id and i.cliente_id = (select auth.uid()) and i.status = 'utilizado' and i.checkin_em is not null);
$$;
revoke all on function public.minhas_missoes() from public, anon;
grant execute on function public.minhas_missoes() to authenticated;

create or replace function public.contestar_resultado(p_evento uuid, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_ev public.eventos;
begin
  select * into v_ev from public.eventos where id = p_evento;
  if v_ev.resultado_status not in ('publicado', 'retificado') then raise exception 'Este evento não tem resultado publicado.'; end if;
  if not exists (select 1 from public.ingressos where evento_id = p_evento and cliente_id = v_uid and status = 'utilizado') then raise exception 'Só quem participou do evento pode contestar.'; end if;
  if now() > v_ev.resultado_publicado_em + make_interval(days => v_ev.prazo_contestacao_dias) then raise exception 'O prazo de contestação deste resultado terminou.'; end if;
  if exists (select 1 from public.contestacoes where evento_id = p_evento and user_id = v_uid and status = 'aberta') then raise exception 'Você já tem uma contestação em análise neste evento.'; end if;
  insert into public.contestacoes (evento_id, user_id, versao, texto) values (p_evento, v_uid, v_ev.resultado_versao, trim(p_texto));
end $$;
revoke all on function public.contestar_resultado(uuid, text) from public, anon;
grant execute on function public.contestar_resultado(uuid, text) to authenticated;

create or replace function public.contestacoes_do_evento(p_evento uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'quem', coalesce(p.nickname, p.nome), 'texto', c.texto, 'status', c.status, 'resposta', c.resposta, 'versao', c.versao, 'created_at', c.created_at) order by (c.status = 'aberta') desc, c.created_at desc), '[]'::jsonb)
  from public.contestacoes c join public.profiles p on p.id = c.user_id where c.evento_id = p_evento and public.pode_resultado(p_evento, true);
$$;
revoke all on function public.contestacoes_do_evento(uuid) from public, anon;
grant execute on function public.contestacoes_do_evento(uuid) to authenticated;

create or replace function public.responder_contestacao(p_id uuid, p_aceitar boolean, p_resposta text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ev uuid;
begin
  select evento_id into v_ev from public.contestacoes where id = p_id and status = 'aberta';
  if v_ev is null or not public.pode_resultado(v_ev, true) then raise exception 'Contestação não encontrada ou sem permissão.'; end if;
  if nullif(trim(coalesce(p_resposta, '')), '') is null then raise exception 'Escreva a resposta.'; end if;
  update public.contestacoes set status = case when p_aceitar then 'aceita' else 'rejeitada' end, resposta = trim(p_resposta), resolvida_em = now(), resolvida_por = (select auth.uid()) where id = p_id;
end $$;
revoke all on function public.responder_contestacao(uuid, boolean, text) from public, anon;
grant execute on function public.responder_contestacao(uuid, boolean, text) to authenticated;
