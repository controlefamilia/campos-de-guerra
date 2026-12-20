-- Pontos de jogo por jogador: quem leva a baixa perde ponto, rendição e falha de objetivo viram lançamentos,
-- e a súmula da partida sai pronta a partir dos lançamentos.
alter table public.partidas add column if not exists pontos_morte integer not null default 1, add column if not exists pontos_falha integer not null default 1;
alter table public.partida_registros add column if not exists vinculo_id uuid references public.partida_registros(id) on delete cascade;
alter table public.sumulas add column if not exists partida_id uuid references public.partidas(id) on delete set null;

create or replace function public.partida_lancar(p_partida uuid, p_tipo text, p_faccao text DEFAULT NULL::text, p_ingresso uuid DEFAULT NULL::uuid, p_alvo uuid DEFAULT NULL::uuid, p_objetivo integer DEFAULT NULL::integer, p_infracao text DEFAULT NULL::text, p_penalidade integer DEFAULT 0, p_descricao text DEFAULT NULL::text, p_gravidade text DEFAULT NULL::text, p_foto text DEFAULT NULL::text)
 RETURNS partida_registros LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare v public.partidas; r public.partida_registros; v_obj jsonb; v_pontos integer := 0; v_tipo text; v_rot text; v_chave text; v_fac text := nullif(btrim(p_faccao), ''); v_fac_alvo text;
begin
  select * into v from public.partidas where id = p_partida;
  if not found then raise exception 'Partida não encontrada.'; end if;
  if p_tipo not in ('baixa', 'rendicao', 'objetivo', 'falha', 'infracao') then raise exception 'Tipo de lançamento inválido.'; end if;
  if not public.pode_jogo(v.evento_id, p_tipo <> 'infracao') then raise exception 'Seu login não pode fazer este lançamento.'; end if;
  if v.status = 'preparada' and p_tipo <> 'infracao' then raise exception 'Inicie a partida antes de lançar.'; end if;
  if v.status = 'encerrada' and p_tipo <> 'infracao' then raise exception 'A partida já foi encerrada.'; end if;
  if p_ingresso is not null and not exists (select 1 from public.ingressos where id = p_ingresso and evento_id = v.evento_id) then raise exception 'Operador fora deste jogo.'; end if;
  if p_alvo is not null and not exists (select 1 from public.ingressos where id = p_alvo and evento_id = v.evento_id) then raise exception 'Operador fora deste jogo.'; end if;
  if p_alvo is not null and p_alvo = p_ingresso then raise exception 'Quem fez e quem levou não podem ser a mesma pessoa.'; end if;
  if v_fac is null and p_ingresso is not null then select jogo_faccao into v_fac from public.ingressos where id = p_ingresso; end if;
  if v_fac is not null and not (v_fac = any (v.faccoes)) then raise exception 'Escolha um time desta partida.'; end if;
  if p_tipo in ('baixa', 'rendicao') then
    if v_fac is null then raise exception 'Escolha o time que fez a %.', case when p_tipo = 'baixa' then 'baixa' else 'rendição' end; end if;
    v_tipo := 'ponto'; v_chave := p_tipo; v_rot := case when p_tipo = 'baixa' then 'Baixa' else 'Rendição' end; v_pontos := coalesce(v.pontos_baixa, 1);
  elsif p_tipo = 'objetivo' then
    if v_fac is null then raise exception 'Escolha o time que cumpriu o objetivo.'; end if;
    v_obj := v.objetivos -> p_objetivo;
    if v_obj is null then raise exception 'Escolha o objetivo cumprido.'; end if;
    v_tipo := 'ponto'; v_chave := 'objetivo'; v_rot := 'Objetivo cumprido'; v_pontos := coalesce((v_obj->>'pontos')::integer, 0);
  elsif p_tipo = 'falha' then
    if v_fac is null then raise exception 'Escolha o time que falhou.'; end if;
    if p_objetivo is not null then v_obj := v.objetivos -> p_objetivo; end if;
    v_tipo := 'ponto'; v_chave := 'falha'; v_rot := 'Falha de objetivo ou missão'; v_pontos := -abs(coalesce(v.pontos_falha, 1));
  else
    if coalesce(btrim(p_infracao), '') = '' then raise exception 'Escolha a infração.'; end if;
    v_tipo := 'ocorrencia'; v_chave := 'infracao'; v_rot := 'Infração'; v_pontos := -abs(coalesce(p_penalidade, 0));
  end if;
  if p_foto is not null and split_part(p_foto, '/', 1) <> v.evento_id::text then raise exception 'Foto fora da pasta do evento.'; end if;
  insert into public.partida_registros (partida_id, evento_id, tipo, faccao, acao_chave, acao_rotulo, pontos, descricao, gravidade, foto_path, segundo, ingresso_id, alvo_ingresso_id, objetivo, infracao)
  values (v.id, v.evento_id, v_tipo, v_fac, v_chave, v_rot, v_pontos, nullif(btrim(p_descricao), ''),
    case when v_tipo = 'ocorrencia' then coalesce(p_gravidade, 'media') end, p_foto, public.partida_segundos(v), p_ingresso, p_alvo,
    case when p_tipo in ('objetivo', 'falha') then left(v_obj->>'nome', 120) end, case when p_tipo = 'infracao' then left(btrim(p_infracao), 120) end)
  returning * into r;
  -- Quem levou a baixa ou se rendeu perde ponto (lançamento ligado: anular a baixa anula este também)
  if p_tipo in ('baixa', 'rendicao') and p_alvo is not null and coalesce(v.pontos_morte, 0) > 0 then
    select jogo_faccao into v_fac_alvo from public.ingressos where id = p_alvo;
    if v_fac_alvo is not null and not (v_fac_alvo = any (v.faccoes)) then v_fac_alvo := null; end if;
    insert into public.partida_registros (partida_id, evento_id, tipo, faccao, acao_chave, acao_rotulo, pontos, segundo, ingresso_id, vinculo_id)
    values (v.id, v.evento_id, 'ponto', v_fac_alvo, 'morte', case when p_tipo = 'baixa' then 'Baixa sofrida' else 'Rendido' end, -abs(v.pontos_morte), r.segundo, p_alvo, r.id);
  end if;
  return r;
end $function$;

create or replace function public.partida_anular(p_registro uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare r public.partida_registros;
begin
  select * into r from public.partida_registros where id = p_registro;
  if not found then raise exception 'Registro não encontrado.'; end if;
  if r.tipo not in ('ponto', 'ocorrencia', 'nota') then raise exception 'Este registro não pode ser anulado.'; end if;
  if not (public.pode_jogo(r.evento_id, true) or r.registrado_por = (select auth.uid())) then raise exception 'Só quem conduz o jogo ou quem registrou pode anular.'; end if;
  update public.partida_registros set anulado = true, anulado_por = (select auth.uid()) where id = p_registro or vinculo_id = p_registro or (r.vinculo_id is not null and id = r.vinculo_id);
end $function$;

-- Súmula da partida montada a partir dos lançamentos (cria ou atualiza a rodada ligada à partida)
create or replace function public.sumula_dos_lances(p_partida uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare v public.partidas; v_id uuid; v_ev public.eventos; v_ordem int; v_max int; v_n int; v_lado jsonb;
begin
  select * into v from public.partidas where id = p_partida;
  if not found then raise exception 'Partida não encontrada.'; end if;
  if not public.pode_resultado(v.evento_id) then raise exception 'Sem permissão para lançar resultados neste campo.'; end if;
  select * into v_ev from public.eventos where id = v.evento_id for update;
  if v_ev.resultado_status = 'em_validacao' then raise exception 'O resultado está em validação. Devolva para rascunho antes de alterar.'; end if;
  if exists (select 1 from public.sumulas where evento_id = v.evento_id and escopo = 'evento') then
    raise exception 'Este evento já tem súmula única do evento. A súmula por partida não pode ser somada a ela.'; end if;
  if not exists (select 1 from public.ingressos where evento_id = v.evento_id and status = 'utilizado' and checkin_em is not null) then
    raise exception 'Nenhuma presença registrada na portaria: não há quem colocar na súmula.'; end if;
  select id into v_id from public.sumulas where partida_id = v.id;
  if v_id is null then
    select coalesce(max(ordem), 0) + 1 into v_ordem from public.sumulas where evento_id = v.evento_id;
    if v_ordem > 30 then raise exception 'Limite de rodadas atingido.'; end if;
    insert into public.sumulas (evento_id, escopo, nome, ordem, criado_por, partida_id)
    values (v.evento_id, 'rodada', left(v.nome, 60), v_ordem, (select auth.uid()), v.id) returning id into v_id;
  end if;
  insert into public.sumula_linhas (sumula_id, ingresso_id)
  select v_id, i.id from public.ingressos i where i.evento_id = v.evento_id and i.status = 'utilizado' and i.checkin_em is not null
  on conflict (sumula_id, ingresso_id) do nothing;
  -- Placar de cada lado (soma dos lançamentos) para vitória, derrota ou empate
  select jsonb_object_agg(f, coalesce((select sum(pontos) from public.partida_registros where partida_id = v.id and not anulado and faccao = f and tipo in ('ponto', 'ocorrencia')), 0)) into v_lado from unnest(v.faccoes) f;
  select max(value::int) into v_max from jsonb_each_text(v_lado); select count(*) into v_n from jsonb_each_text(v_lado) where value::int = v_max;
  update public.sumula_linhas l set
    faccao = i.jogo_faccao,
    eliminacoes = least(999, (select count(*) from public.partida_registros r where r.partida_id = v.id and not r.anulado and r.acao_chave in ('baixa', 'rendicao') and r.ingresso_id = l.ingresso_id)),
    sofridas = least(999, (select count(*) from public.partida_registros r where r.partida_id = v.id and not r.anulado and r.acao_chave in ('baixa', 'rendicao') and r.alvo_ingresso_id = l.ingresso_id)),
    objetivos = least(999, (select count(*) from public.partida_registros r where r.partida_id = v.id and not r.anulado and r.acao_chave = 'objetivo' and r.ingresso_id = l.ingresso_id)),
    penalidades = least(999, (select count(*) from public.partida_registros r where r.partida_id = v.id and not r.anulado and r.acao_chave in ('infracao', 'falha') and r.ingresso_id = l.ingresso_id)),
    resultado = case when i.jogo_faccao is null or not (i.jogo_faccao = any (v.faccoes)) then 'sem_resultado'
      when (v_lado->>i.jogo_faccao)::int = v_max then case when v_n > 1 then 'empate' else 'vitoria' end else 'derrota' end
  from public.ingressos i where i.id = l.ingresso_id and l.sumula_id = v_id;
  if v_ev.resultado_status = 'nao_iniciado' then perform public.estado_resultado(v.evento_id, 'rascunho'); end if;
  return v_id;
end $function$;
revoke all on function public.sumula_dos_lances(uuid) from public;
grant execute on function public.sumula_dos_lances(uuid) to authenticated;
