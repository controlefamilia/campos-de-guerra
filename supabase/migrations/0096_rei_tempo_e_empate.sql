-- 0096 · Rei da Colina (e demais formatos com confronto): cronômetro por duelo e empate.
-- 1) Cada duelo tem relógio próprio: o Comando define o tempo (ex.: 3 min) e inicia/pausa/retoma/zera no celular.
-- 2) Empate no Rei da Colina: ninguém pontua, as duas equipes saem para o fim da fila e entram as duas próximas.

alter table public.formato_confrontos
  add column if not exists relogio_em timestamptz,
  add column if not exists pausado_em timestamptz,
  add column if not exists segundos_pausados int not null default 0;

create or replace function public.formato_relogio(p_conf uuid, p_acao text) returns public.formato_confrontos
language plpgsql security definer set search_path = '' as $$
declare c public.formato_confrontos;
begin
  select * into c from public.formato_confrontos where id = p_conf for update;
  if not found or not public.pode_formato(c.evento_id) then raise exception 'Confronto não encontrado.'; end if;
  if c.status = 'encerrado' then raise exception 'Este confronto já foi encerrado.'; end if;
  if c.equipe_a is null or c.equipe_b is null then raise exception 'Este confronto ainda espera as duas equipes.'; end if;
  if p_acao = 'iniciar' then
    update public.formato_confrontos set relogio_em = now(), pausado_em = null, segundos_pausados = 0, status = 'ao_vivo', iniciado_em = coalesce(iniciado_em, now())
      where id = p_conf returning * into c;
  elsif p_acao = 'pausar' then
    if c.relogio_em is null or c.pausado_em is not null then return c; end if;
    update public.formato_confrontos set pausado_em = now() where id = p_conf returning * into c;
  elsif p_acao = 'retomar' then
    if c.pausado_em is null then return c; end if;
    update public.formato_confrontos set segundos_pausados = segundos_pausados + extract(epoch from now() - pausado_em)::int, pausado_em = null where id = p_conf returning * into c;
  elsif p_acao = 'zerar' then
    update public.formato_confrontos set relogio_em = null, pausado_em = null, segundos_pausados = 0 where id = p_conf returning * into c;
  else
    raise exception 'Ação inválida.';
  end if;
  return c;
end $$;
revoke all on function public.formato_relogio(uuid, text) from public, anon;
grant execute on function public.formato_relogio(uuid, text) to authenticated;

create or replace function public.formato_encerrar(p_conf uuid) returns public.formato_confrontos
language plpgsql security definer set search_path = '' as $$
declare c public.formato_confrontos; e public.eventos; v uuid; perdedor uuid; prox uuid; prox2 uuid; ult int;
begin
  select * into c from public.formato_confrontos where id = p_conf for update;
  if not found or not public.pode_formato(c.evento_id) then raise exception 'Confronto não encontrado.'; end if;
  if c.status = 'encerrado' then return c; end if;
  if c.equipe_a is null or c.equipe_b is null then raise exception 'Este confronto ainda espera as duas equipes.'; end if;
  select * into e from public.eventos where id = c.evento_id;
  v := case when c.placar_a > c.placar_b then c.equipe_a when c.placar_b > c.placar_a then c.equipe_b
            when c.objetivos_a > c.objetivos_b then c.equipe_a when c.objetivos_b > c.objetivos_a then c.equipe_b end;
  if v is null and e.formato = 'torneio' then raise exception 'Empate: lance o ponto do desempate antes de encerrar.'; end if;
  update public.formato_confrontos set status = 'encerrado', vencedor = v, encerrado_em = now(), iniciado_em = coalesce(iniciado_em, now()),
    pausado_em = null where id = p_conf returning * into c;
  if e.formato = 'torneio' then perform public.formato_avancar(p_conf); end if;
  if e.formato = 'rei' and v is null then
    -- Empate: ninguém pontua, as duas saem para o fim da fila e entram as duas próximas (sem rei até alguém vencer)
    select coalesce(max(fila_pos), 0) into ult from public.formato_equipes where evento_id = c.evento_id;
    update public.formato_equipes set fila_pos = ult + 1 where id = c.equipe_a;
    update public.formato_equipes set fila_pos = ult + 2 where id = c.equipe_b;
    select id into prox from public.formato_equipes where evento_id = c.evento_id and id not in (c.equipe_a, c.equipe_b) and fila_pos > 0 order by fila_pos limit 1;
    select id into prox2 from public.formato_equipes where evento_id = c.evento_id and id not in (c.equipe_a, c.equipe_b) and id <> coalesce(prox, c.equipe_a) and fila_pos > 0 order by fila_pos limit 1;
    if prox is null then prox := c.equipe_a; prox2 := c.equipe_b;
    elsif prox2 is null then prox2 := c.equipe_a; end if;
    update public.formato_equipes set fila_pos = -1 where id in (prox, prox2); -- em campo, sem rei
    insert into public.formato_confrontos (evento_id, fase, rodada, ordem, equipe_a, equipe_b) values (c.evento_id, 'duelo', c.rodada + 1, 1, prox, prox2);
  elsif e.formato = 'rei' then
    perdedor := case when v = c.equipe_a then c.equipe_b else c.equipe_a end;
    -- O vencedor é o rei (posição 0); o perdedor sai do campo e vai para o fim da fila
    select coalesce(max(fila_pos), 0) into ult from public.formato_equipes where evento_id = c.evento_id;
    update public.formato_equipes set fila_pos = ult + 1 where id = perdedor;
    update public.formato_equipes set fila_pos = 0 where id = v;
    if coalesce(e.formato_config->>'proximo', 'auto') = 'manual' then
      prox := null; -- o Comando escolhe quem entra
    else
      select id into prox from public.formato_equipes where evento_id = c.evento_id and id <> v and id <> perdedor and fila_pos > 0 order by fila_pos limit 1;
      if prox is null then prox := perdedor; end if;
    end if;
    insert into public.formato_confrontos (evento_id, fase, rodada, ordem, equipe_a, equipe_b) values (c.evento_id, 'duelo', c.rodada + 1, 1, v, prox);
  end if;
  return c;
end $$;

-- Desafiante automático: só quem está na fila (posição 1 em diante)
create or replace function public.formato_desafiante(p_conf uuid, p_equipe uuid) returns public.formato_confrontos
language plpgsql security definer set search_path = '' as $$
declare c public.formato_confrontos; escolhida uuid;
begin
  select * into c from public.formato_confrontos where id = p_conf for update;
  if not found or not public.pode_formato(c.evento_id) then raise exception 'Duelo não encontrado.'; end if;
  if c.fase <> 'duelo' or c.status <> 'agendado' then raise exception 'Só dá para trocar o desafiante antes do duelo começar.'; end if;
  if p_equipe is null then
    select id into escolhida from public.formato_equipes where evento_id = c.evento_id and id <> c.equipe_a and fila_pos > 0 order by fila_pos limit 1;
  else
    select id into escolhida from public.formato_equipes where id = p_equipe and evento_id = c.evento_id and id <> c.equipe_a;
  end if;
  if escolhida is null then raise exception 'Equipe não encontrada na fila.'; end if;
  update public.formato_confrontos set equipe_b = escolhida where id = p_conf returning * into c;
  return c;
end $$;
