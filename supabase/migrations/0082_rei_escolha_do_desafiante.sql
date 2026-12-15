-- Rei da Colina: o Comando escolhe se o próximo desafiante entra sozinho (ordem da fila) ou se ele escolhe na hora.
-- formato_config.proximo = 'auto' (padrão) | 'manual'.
-- Equipe cadastrada depois do sorteio entra no fim da fila (antes ficava de fora).

-- 1) Equipe nova no Rei da Colina já sorteado vai para o fim da fila
create or replace function public.formato_equipe_na_fila() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fila_pos is null
     and exists (select 1 from public.eventos where id = new.evento_id and formato = 'rei')
     and exists (select 1 from public.formato_confrontos where evento_id = new.evento_id) then
    select coalesce(max(fila_pos), 0) + 1 into new.fila_pos from public.formato_equipes where evento_id = new.evento_id;
  end if;
  return new;
end $$;
revoke all on function public.formato_equipe_na_fila() from public, anon, authenticated;
drop trigger if exists formato_equipes_fila on public.formato_equipes;
create trigger formato_equipes_fila before insert on public.formato_equipes for each row execute function public.formato_equipe_na_fila();

-- 2) Encerrar o duelo: no modo manual o próximo duelo fica sem desafiante até o Comando escolher
create or replace function public.formato_encerrar(p_conf uuid) returns public.formato_confrontos
language plpgsql security definer set search_path = '' as $$
declare c public.formato_confrontos; e public.eventos; v uuid; perdedor uuid; prox uuid; ult int;
begin
  select * into c from public.formato_confrontos where id = p_conf for update;
  if not found or not public.pode_formato(c.evento_id) then raise exception 'Confronto não encontrado.'; end if;
  if c.status = 'encerrado' then return c; end if;
  if c.equipe_a is null or c.equipe_b is null then raise exception 'Este confronto ainda espera as duas equipes.'; end if;
  select * into e from public.eventos where id = c.evento_id;
  v := case when c.placar_a > c.placar_b then c.equipe_a when c.placar_b > c.placar_a then c.equipe_b
            when c.objetivos_a > c.objetivos_b then c.equipe_a when c.objetivos_b > c.objetivos_a then c.equipe_b end;
  if v is null and e.formato <> 'liga' then raise exception 'Empate: lance o ponto do desempate antes de encerrar.'; end if;
  update public.formato_confrontos set status = 'encerrado', vencedor = v, encerrado_em = now(), iniciado_em = coalesce(iniciado_em, now()) where id = p_conf returning * into c;
  if e.formato = 'torneio' then perform public.formato_avancar(p_conf); end if;
  if e.formato = 'rei' then
    perdedor := case when v = c.equipe_a then c.equipe_b else c.equipe_a end;
    -- O vencedor é o rei (posição 0); o perdedor sai do campo e vai para o fim da fila
    select coalesce(max(fila_pos), 0) into ult from public.formato_equipes where evento_id = c.evento_id;
    update public.formato_equipes set fila_pos = ult + 1 where id = perdedor;
    update public.formato_equipes set fila_pos = 0 where id = v;
    if coalesce(e.formato_config->>'proximo', 'auto') = 'manual' then
      prox := null; -- o Comando escolhe quem entra
    else
      select id into prox from public.formato_equipes where evento_id = c.evento_id and id <> v and id <> perdedor and fila_pos is not null order by fila_pos limit 1;
      if prox is null then prox := perdedor; end if;
    end if;
    insert into public.formato_confrontos (evento_id, fase, rodada, ordem, equipe_a, equipe_b) values (c.evento_id, 'duelo', c.rodada + 1, 1, v, prox);
  end if;
  return c;
end $$;

-- 3) Escolher quem entra contra o rei (p_equipe nulo = próximo da fila)
create or replace function public.formato_desafiante(p_conf uuid, p_equipe uuid) returns public.formato_confrontos
language plpgsql security definer set search_path = '' as $$
declare c public.formato_confrontos; escolhida uuid;
begin
  select * into c from public.formato_confrontos where id = p_conf for update;
  if not found or not public.pode_formato(c.evento_id) then raise exception 'Duelo não encontrado.'; end if;
  if c.fase <> 'duelo' or c.status <> 'agendado' then raise exception 'Só dá para trocar o desafiante antes do duelo começar.'; end if;
  if p_equipe is null then
    select id into escolhida from public.formato_equipes where evento_id = c.evento_id and id <> c.equipe_a and fila_pos is not null order by fila_pos limit 1;
  else
    select id into escolhida from public.formato_equipes where id = p_equipe and evento_id = c.evento_id and id <> c.equipe_a;
  end if;
  if escolhida is null then raise exception 'Equipe não encontrada na fila.'; end if;
  update public.formato_confrontos set equipe_b = escolhida where id = p_conf returning * into c;
  return c;
end $$;
revoke all on function public.formato_desafiante(uuid, uuid) from public, anon;
grant execute on function public.formato_desafiante(uuid, uuid) to authenticated;

-- (retorna quantos foram sorteados e quantos ficaram sem vaga)
-- 4) Forfun: sortear nos times do jogo quem ainda não escolheu (equilibrando a quantidade e respeitando as vagas)
create or replace function public.formato_sortear_times(p_evento uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record; alvo text; n int := 0;
begin
  if not public.pode_formato(p_evento) then raise exception 'Seu login não organiza este jogo.'; end if;
  if not exists (select 1 from public.jogo_times where evento_id = p_evento) then raise exception 'Crie os times do jogo antes de sortear.'; end if;
  for r in select id from public.ingressos where evento_id = p_evento and jogo_faccao is null
           and status in ('aguardando_pagamento', 'pago', 'utilizado') order by random() loop
    select t.nome into alvo from public.jogo_times t
      left join lateral (select count(*) qtd from public.ingressos i where i.evento_id = p_evento and i.jogo_faccao = t.nome and i.status in ('aguardando_pagamento', 'pago', 'utilizado')) o on true
      where t.evento_id = p_evento and (t.vagas is null or o.qtd < t.vagas)
      order by o.qtd, random() limit 1;
    exit when alvo is null;
    perform public.definir_time(r.id, alvo);
    n := n + 1;
  end loop;
  return jsonb_build_object('sorteados', n, 'sem_vaga', (select count(*) from public.ingressos where evento_id = p_evento and jogo_faccao is null and status in ('aguardando_pagamento', 'pago', 'utilizado')));
end $$;
revoke all on function public.formato_sortear_times(uuid) from public, anon;
grant execute on function public.formato_sortear_times(uuid) to authenticated;

-- 5) Trocar o formato apaga a disputa montada no formato anterior (a chave do torneio não vira fila do rei)
create or replace function public.formato_salvar(p_evento uuid, p_formato text, p_config jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare antigo text;
begin
  if not public.pode_formato(p_evento) then raise exception 'Seu login não organiza este jogo.'; end if;
  if p_formato not in ('forfun', 'torneio', 'rei', 'liga') then raise exception 'Formato inválido.'; end if;
  select formato into antigo from public.eventos where id = p_evento;
  if antigo is distinct from p_formato then
    delete from public.formato_confrontos where evento_id = p_evento;
    update public.formato_equipes set fila_pos = null where evento_id = p_evento;
  end if;
  update public.eventos set formato = p_formato, formato_config = coalesce(p_config, '{}'::jsonb) where id = p_evento;
end $$;

-- A equipe nova só entra sozinha na fila quando o rei já foi sorteado
create or replace function public.formato_equipe_na_fila() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fila_pos is null
     and exists (select 1 from public.eventos where id = new.evento_id and formato = 'rei')
     and exists (select 1 from public.formato_confrontos where evento_id = new.evento_id and fase = 'duelo') then
    select coalesce(max(fila_pos), 0) + 1 into new.fila_pos from public.formato_equipes where evento_id = new.evento_id;
  end if;
  return new;
end $$;
