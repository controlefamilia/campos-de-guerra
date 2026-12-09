create or replace function public.avaliar_conquistas(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s jsonb := public.estatisticas_periodo(p_user); v_noturnos int; v_fair int; v_pen int; v_esp int;
begin
  select count(distinct e.id) into v_noturnos from public.ingressos i join public.eventos e on e.id = i.evento_id
  where i.cliente_id = p_user and i.status = 'utilizado' and i.checkin_em is not null
    and (extract(hour from e.data_inicio at time zone 'America/Sao_Paulo') >= 18 or extract(hour from e.data_inicio at time zone 'America/Sao_Paulo') < 5);
  select count(*) filter (where fair_play), coalesce(sum(penalidades), 0), coalesce(sum(acoes_especialista), 0) into v_fair, v_pen, v_esp
  from public.resultados_publicados where vigente and user_id = p_user;
  insert into public.conquistas_operador (user_id, chave)
  select p_user, c.chave from public.conquistas c
  where c.ativo and case c.chave
    when 'primeira_missao' then (s ->> 'jogos')::int >= 1
    when 'veterano' then (s ->> 'jogos')::int >= 25
    when 'explorador' then (s ->> 'campos')::int >= 5
    when 'operador_noturno' then v_noturnos >= 3
    when 'especialista_objetivos' then coalesce((s ->> 'objetivos')::int, 0) >= 20
    when 'medico_honra' then coalesce((s ->> 'reanimacoes')::int, 0) >= 25
    when 'engenheiro_elite' then v_esp >= 20
    when 'espirito_esportivo' then v_fair >= 10 and v_pen = 0
    when 'lider_unidade' then exists (select 1 from public.equipe_membros m where m.user_id = p_user and m.cargo = 'comandante' and (select count(*) from public.equipe_membros x where x.equipe_id = m.equipe_id) >= 5)
    when 'campeao_temporada' then exists (select 1 from public.temporada_snapshots t where t.user_id = p_user and t.posicao = 1)
    else false end
  on conflict do nothing;
end $$;
