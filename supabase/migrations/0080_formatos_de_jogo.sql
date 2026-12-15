-- Formatos de jogo: Forfun (jogo aberto), Torneio (chaveamento), Rei da Colina e Liga (pontos corridos).
-- Não mexe em carreira, XP ou pontos de troca: só no placar do jogo, no ao vivo e no resultado.

alter table public.eventos add column if not exists formato text not null default 'forfun';
alter table public.eventos add column if not exists formato_config jsonb not null default '{}'::jsonb;
alter table public.eventos add column if not exists tv_tela int not null default 1;
do $$ begin
  alter table public.eventos add constraint eventos_formato_ck check (formato in ('forfun', 'torneio', 'rei', 'liga'));
exception when duplicate_object then null; end $$;

create table if not exists public.formato_equipes (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 40),
  cor text not null default '#B5A181',
  unidade_id uuid references public.equipes(id) on delete set null,
  time_nome text,
  fila_pos int,
  created_at timestamptz not null default now(),
  unique (evento_id, nome)
);
create table if not exists public.formato_confrontos (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  fase text not null,              -- final, semi, quartas, oitavas, 16avos | rodada | duelo
  rodada int not null default 1,   -- torneio: 1 = primeira fase; liga: número da rodada; rei: número do duelo
  ordem int not null default 1,
  equipe_a uuid references public.formato_equipes(id) on delete set null,
  equipe_b uuid references public.formato_equipes(id) on delete set null,
  placar_a int not null default 0, placar_b int not null default 0,
  objetivos_a int not null default 0, objetivos_b int not null default 0,
  status text not null default 'agendado' check (status in ('agendado', 'ao_vivo', 'encerrado')),
  vencedor uuid references public.formato_equipes(id) on delete set null,
  proximo_id uuid references public.formato_confrontos(id) on delete set null,
  proximo_lado text check (proximo_lado in ('a', 'b')),
  iniciado_em timestamptz, encerrado_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists formato_confrontos_evento on public.formato_confrontos (evento_id, rodada, ordem);
create index if not exists formato_equipes_evento on public.formato_equipes (evento_id);
alter table public.formato_equipes enable row level security;
alter table public.formato_confrontos enable row level security;
revoke all on public.formato_equipes, public.formato_confrontos from anon, authenticated;
grant select on public.formato_equipes, public.formato_confrontos to anon, authenticated;
create policy formato_equipes_ver on public.formato_equipes for select using (true);
create policy formato_confrontos_ver on public.formato_confrontos for select using (true);

-- Quem organiza o formato: quem gerencia os jogos do campo ou conduz o jogo
create or replace function public.pode_formato(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or public.pode_jogo(p_evento, true)
    or public.tem_permissao('eventos.gerenciar', public.campo_do_evento(p_evento))
    or public.tem_permissao('transmissao.exibir', public.campo_do_evento(p_evento));
$$;

-- Tudo do formato em uma chamada (público: o resultado do jogo é público)
create or replace function public.formato_dados(p_evento uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'formato', e.formato, 'config', e.formato_config, 'tv_tela', e.tv_tela,
    'equipes', coalesce((select jsonb_agg(to_jsonb(q) order by q.fila_pos nulls last, q.nome) from public.formato_equipes q where q.evento_id = e.id), '[]'::jsonb),
    'confrontos', coalesce((select jsonb_agg(to_jsonb(c) order by c.rodada, c.ordem) from public.formato_confrontos c where c.evento_id = e.id), '[]'::jsonb),
    'pode', public.pode_formato(e.id))
  from public.eventos e where e.id = p_evento;
$$;

create or replace function public.formato_salvar(p_evento uuid, p_formato text, p_config jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pode_formato(p_evento) then raise exception 'Seu login não organiza este jogo.'; end if;
  if p_formato not in ('forfun', 'torneio', 'rei', 'liga') then raise exception 'Formato inválido.'; end if;
  update public.eventos set formato = p_formato, formato_config = coalesce(p_config, '{}'::jsonb) where id = p_evento;
end $$;

create or replace function public.formato_equipe(p_evento uuid, p_nome text, p_cor text, p_unidade uuid, p_time text) returns public.formato_equipes
language plpgsql security definer set search_path = '' as $$
declare r public.formato_equipes;
begin
  if not public.pode_formato(p_evento) then raise exception 'Seu login não organiza este jogo.'; end if;
  insert into public.formato_equipes (evento_id, nome, cor, unidade_id, time_nome)
    values (p_evento, left(btrim(p_nome), 40), coalesce(nullif(p_cor, ''), '#B5A181'), p_unidade, p_time)
    on conflict (evento_id, nome) do update set cor = excluded.cor returning * into r;
  return r;
end $$;

create or replace function public.formato_equipe_remover(p_equipe uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select evento_id into v from public.formato_equipes where id = p_equipe;
  if v is null or not public.pode_formato(v) then raise exception 'Equipe não encontrada.'; end if;
  if exists (select 1 from public.formato_confrontos where evento_id = v and status <> 'agendado' and (equipe_a = p_equipe or equipe_b = p_equipe)) then
    raise exception 'Esta equipe já jogou. Para tirar, monte a disputa de novo.'; end if;
  delete from public.formato_equipes where id = p_equipe;
end $$;

-- Traz os times do jogo (Alfa, Bravo…) como equipes do formato
create or replace function public.formato_importar_times(p_evento uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.pode_formato(p_evento) then raise exception 'Seu login não organiza este jogo.'; end if;
  insert into public.formato_equipes (evento_id, nome, cor, time_nome)
    select p_evento, t.nome, t.cor, t.nome from public.jogo_times t where t.evento_id = p_evento
    on conflict (evento_id, nome) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Coloca o vencedor no próximo confronto da chave (torneio)
create or replace function public.formato_avancar(p_conf uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.formato_confrontos;
begin
  select * into c from public.formato_confrontos where id = p_conf;
  if c.proximo_id is null or c.vencedor is null then return; end if;
  if c.proximo_lado = 'a' then update public.formato_confrontos set equipe_a = c.vencedor where id = c.proximo_id;
  else update public.formato_confrontos set equipe_b = c.vencedor where id = c.proximo_id; end if;
end $$;

-- Monta a disputa: chave sorteada (torneio), todos contra todos (liga) ou fila do Rei da Colina
create or replace function public.formato_gerar(p_evento uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare e public.eventos; ids uuid[]; n int; tam int; fases int; f int; jogos int; k int; nome_fase text;
  novo uuid; ant uuid[]; atual uuid[]; r int; i int; a uuid; b uuid; lista uuid[]; meio int;
begin
  if not public.pode_formato(p_evento) then raise exception 'Seu login não organiza este jogo.'; end if;
  select * into e from public.eventos where id = p_evento;
  select array_agg(id order by random()) into ids from public.formato_equipes where evento_id = p_evento;
  n := coalesce(array_length(ids, 1), 0);
  if e.formato = 'forfun' then raise exception 'O Forfun não tem chave: o placar é por time na partida.'; end if;
  if n < 2 then raise exception 'Cadastre pelo menos 2 equipes.'; end if;
  delete from public.formato_confrontos where evento_id = p_evento;
  update public.formato_equipes set fila_pos = null where evento_id = p_evento;

  if e.formato = 'torneio' then
    tam := 2; while tam < n loop tam := tam * 2; end loop;
    fases := round(ln(tam) / ln(2));
    -- Cria da final para trás, ligando cada jogo ao próximo
    ant := array[]::uuid[];
    for f in reverse fases..1 loop
      jogos := tam / (2 ^ f)::int;
      nome_fase := case jogos when 1 then 'final' when 2 then 'semi' when 4 then 'quartas' when 8 then 'oitavas' else '16avos' end;
      atual := array[]::uuid[];
      for k in 1..jogos loop
        insert into public.formato_confrontos (evento_id, fase, rodada, ordem, proximo_id, proximo_lado)
          values (p_evento, nome_fase, f, k, case when f < fases then ant[(k + 1) / 2] end, case when f < fases then case when k % 2 = 1 then 'a' else 'b' end end)
          returning id into novo;
        atual := atual || novo;
      end loop;
      ant := atual;
    end loop;
    -- ant agora é a 1ª fase: distribui as equipes sorteadas (sem par = passa direto)
    for k in 1..(tam / 2) loop
      a := ids[k]; b := case when tam / 2 + k <= n then ids[tam / 2 + k] end;
      update public.formato_confrontos set equipe_a = a, equipe_b = b,
        status = case when b is null then 'encerrado' else 'agendado' end, vencedor = case when b is null then a end,
        encerrado_em = case when b is null then now() end
        where id = ant[k];
      if b is null then perform public.formato_avancar(ant[k]); end if;
    end loop;
    return tam - 1;

  elsif e.formato = 'liga' then
    lista := ids; if n % 2 = 1 then lista := lista || null::uuid; end if;
    n := array_length(lista, 1); meio := n / 2;
    for r in 1..(n - 1) loop
      for i in 1..meio loop
        a := lista[i]; b := lista[n + 1 - i];
        if a is not null and b is not null then
          insert into public.formato_confrontos (evento_id, fase, rodada, ordem, equipe_a, equipe_b) values (p_evento, 'rodada', r, i, a, b);
        end if;
      end loop;
      -- gira todos menos o primeiro
      lista := array[lista[1]] || lista[n] || lista[2:n - 1];
    end loop;
    return (select count(*) from public.formato_confrontos where evento_id = p_evento);

  else -- rei da colina: o primeiro sorteado é o rei, o resto vira a fila
    for i in 1..n loop update public.formato_equipes set fila_pos = i - 1 where id = ids[i]; end loop;
    insert into public.formato_confrontos (evento_id, fase, rodada, ordem, equipe_a, equipe_b) values (p_evento, 'duelo', 1, 1, ids[1], ids[2]);
    return 1;
  end if;
end $$;

-- Placar ao vivo de um confronto
create or replace function public.formato_placar(p_conf uuid, p_a int, p_b int, p_obj_a int, p_obj_b int) returns public.formato_confrontos
language plpgsql security definer set search_path = '' as $$
declare c public.formato_confrontos;
begin
  select * into c from public.formato_confrontos where id = p_conf for update;
  if not found or not public.pode_formato(c.evento_id) then raise exception 'Confronto não encontrado.'; end if;
  if c.status = 'encerrado' then raise exception 'Este confronto já foi encerrado.'; end if;
  if c.equipe_a is null or c.equipe_b is null then raise exception 'Este confronto ainda espera as duas equipes.'; end if;
  update public.formato_confrontos set placar_a = greatest(p_a, 0), placar_b = greatest(p_b, 0), objetivos_a = greatest(p_obj_a, 0), objetivos_b = greatest(p_obj_b, 0),
    status = 'ao_vivo', iniciado_em = coalesce(iniciado_em, now()) where id = p_conf returning * into c;
  return c;
end $$;

-- Encerra o confronto: define o vencedor e anda a disputa (chave, fila do rei)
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
    -- O vencedor é o rei (posição 0); o perdedor vai para o fim da fila
    select coalesce(max(fila_pos), 0) into ult from public.formato_equipes where evento_id = c.evento_id;
    update public.formato_equipes set fila_pos = ult + 1 where id = perdedor;
    update public.formato_equipes set fila_pos = 0 where id = v;
    select id into prox from public.formato_equipes where evento_id = c.evento_id and id <> v and id <> perdedor order by fila_pos limit 1;
    if prox is null then prox := perdedor; end if;
    insert into public.formato_confrontos (evento_id, fase, rodada, ordem, equipe_a, equipe_b) values (c.evento_id, 'duelo', c.rodada + 1, 1, v, prox);
  end if;
  return c;
end $$;

-- Reabre um confronto encerrado por engano (só se nada depois dele já começou)
create or replace function public.formato_reabrir(p_conf uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.formato_confrontos; e public.eventos;
begin
  select * into c from public.formato_confrontos where id = p_conf for update;
  if not found or not public.pode_formato(c.evento_id) then raise exception 'Confronto não encontrado.'; end if;
  select * into e from public.eventos where id = c.evento_id;
  if e.formato = 'torneio' and exists (select 1 from public.formato_confrontos where id = c.proximo_id and status <> 'agendado') then raise exception 'O próximo confronto já começou.'; end if;
  if e.formato = 'rei' then
    if exists (select 1 from public.formato_confrontos where evento_id = c.evento_id and rodada > c.rodada and status <> 'agendado') then raise exception 'O próximo duelo já começou.'; end if;
    delete from public.formato_confrontos where evento_id = c.evento_id and rodada > c.rodada;
  end if;
  if e.formato = 'torneio' and c.proximo_id is not null then
    if c.proximo_lado = 'a' then update public.formato_confrontos set equipe_a = null where id = c.proximo_id;
    else update public.formato_confrontos set equipe_b = null where id = c.proximo_id; end if;
  end if;
  update public.formato_confrontos set status = 'ao_vivo', vencedor = null, encerrado_em = null where id = p_conf;
end $$;

-- Tela do telão escolhida pelo comentarista (F1 a F9): outro computador pode seguir
create or replace function public.formato_tela(p_evento uuid, p_tela int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pode_formato(p_evento) then raise exception 'Seu login não controla a transmissão.'; end if;
  update public.eventos set tv_tela = least(greatest(p_tela, 1), 10) where id = p_evento;
end $$;

revoke all on function public.pode_formato(uuid), public.formato_salvar(uuid, text, jsonb), public.formato_equipe(uuid, text, text, uuid, text), public.formato_equipe_remover(uuid),
  public.formato_importar_times(uuid), public.formato_avancar(uuid), public.formato_gerar(uuid), public.formato_placar(uuid, int, int, int, int), public.formato_encerrar(uuid),
  public.formato_reabrir(uuid), public.formato_tela(uuid, int) from public, anon;
grant execute on function public.pode_formato(uuid), public.formato_salvar(uuid, text, jsonb), public.formato_equipe(uuid, text, text, uuid, text), public.formato_equipe_remover(uuid),
  public.formato_importar_times(uuid), public.formato_gerar(uuid), public.formato_placar(uuid, int, int, int, int), public.formato_encerrar(uuid),
  public.formato_reabrir(uuid), public.formato_tela(uuid, int) to authenticated;
grant execute on function public.formato_dados(uuid) to anon, authenticated;
