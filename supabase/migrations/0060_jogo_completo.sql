-- Jogo completo: baixas, objetivos e infrações com operador, times e números na portaria,
-- advertências e expulsões no campo, classes e BBs aceitas, cronagem, transmissão e posições ao vivo.

-- Novas permissões (quem já é Comando do campo recebe todas)
insert into public.permissoes_catalogo (chave, modulo, rotulo, ordem) values
  ('sancoes.gerenciar', 'Campo', 'Aplicar advertências e expulsões e retirar bloqueios', 12),
  ('cronagem.registrar', 'Portaria', 'Cronar réplicas antes do jogo', 43),
  ('transmissao.exibir', 'Jogo ao vivo', 'Abrir a transmissão ao vivo (telão) com o mapa dos operadores', 133)
on conflict (chave) do nothing;
insert into public.permissoes (user_id, campo_id, chave)
select distinct p.user_id, p.campo_id, k.chave from public.permissoes p
cross join (values ('sancoes.gerenciar'), ('cronagem.registrar'), ('transmissao.exibir')) as k(chave)
where p.chave = 'equipe.gerenciar'
on conflict do nothing;

-- Classes e BBs aceitas
alter table public.campos add column if not exists classes_aceitas text[];
alter table public.campos add column if not exists bbs_aceitas numeric[];
alter table public.eventos add column if not exists bbs_aceitas numeric[];

-- Partida: objetivos com nome e pontos, e contagem de baixas
alter table public.partidas add column if not exists objetivos jsonb not null default '[]'::jsonb;
alter table public.partidas add column if not exists conta_baixas boolean not null default false;
alter table public.partidas add column if not exists pontos_baixa integer not null default 1;

-- Registro: quem fez (operador), quem foi eliminado, qual objetivo, qual infração
alter table public.partida_registros add column if not exists ingresso_id uuid references public.ingressos(id) on delete set null;
alter table public.partida_registros add column if not exists alvo_ingresso_id uuid references public.ingressos(id) on delete set null;
alter table public.partida_registros add column if not exists objetivo text;
alter table public.partida_registros add column if not exists infracao text;

-- Times e números definidos na portaria
alter table public.ingressos add column if not exists jogo_faccao text;
alter table public.ingressos add column if not exists jogo_numero integer;

create or replace function public.definir_time(p_ingresso uuid, p_faccao text)
returns public.ingressos language plpgsql security definer set search_path to '' as $$
declare v public.ingressos; v_num integer;
begin
  select * into v from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if not (public.pode_ler_qr(v.evento_id) or public.pode_jogo(v.evento_id, true)) then raise exception 'Seu login não pode definir o time deste jogador.'; end if;
  if coalesce(btrim(p_faccao), '') = '' then
    update public.ingressos set jogo_faccao = null, jogo_numero = null where id = p_ingresso returning * into v; return v;
  end if;
  if v.jogo_faccao = btrim(p_faccao) and v.jogo_numero is not null then return v; end if;
  select coalesce(max(jogo_numero), 0) + 1 into v_num from public.ingressos where evento_id = v.evento_id;
  update public.ingressos set jogo_faccao = left(btrim(p_faccao), 40), jogo_numero = coalesce(v.jogo_numero, v_num) where id = p_ingresso returning * into v;
  return v;
end $$;
revoke all on function public.definir_time(uuid, text) from public, anon;
grant execute on function public.definir_time(uuid, text) to authenticated;

-- Lançamentos do árbitro: baixa, objetivo cumprido e infração (com time e operador)
create or replace function public.partida_lancar(p_partida uuid, p_tipo text, p_faccao text default null, p_ingresso uuid default null, p_alvo uuid default null,
  p_objetivo integer default null, p_infracao text default null, p_penalidade integer default 0, p_descricao text default null, p_gravidade text default null, p_foto text default null)
returns public.partida_registros language plpgsql security definer set search_path to '' as $$
declare v public.partidas; r public.partida_registros; v_obj jsonb; v_pontos integer := 0; v_tipo text; v_rot text; v_chave text; v_fac text := nullif(btrim(p_faccao), '');
begin
  select * into v from public.partidas where id = p_partida;
  if not found then raise exception 'Partida não encontrada.'; end if;
  if p_tipo not in ('baixa', 'objetivo', 'infracao') then raise exception 'Tipo de lançamento inválido.'; end if;
  if not public.pode_jogo(v.evento_id, p_tipo <> 'infracao') then raise exception 'Seu login não pode fazer este lançamento.'; end if;
  if v.status = 'preparada' and p_tipo <> 'infracao' then raise exception 'Inicie a partida antes de lançar.'; end if;
  if v.status = 'encerrada' and p_tipo <> 'infracao' then raise exception 'A partida já foi encerrada.'; end if;
  if p_ingresso is not null and not exists (select 1 from public.ingressos where id = p_ingresso and evento_id = v.evento_id) then raise exception 'Operador fora deste jogo.'; end if;
  if p_alvo is not null and not exists (select 1 from public.ingressos where id = p_alvo and evento_id = v.evento_id) then raise exception 'Operador fora deste jogo.'; end if;
  if v_fac is null and p_ingresso is not null then select jogo_faccao into v_fac from public.ingressos where id = p_ingresso; end if;
  if v_fac is not null and not (v_fac = any (v.faccoes)) then raise exception 'Escolha um time desta partida.'; end if;
  if p_tipo = 'baixa' then
    if v_fac is null then raise exception 'Escolha o time que fez a baixa.'; end if;
    v_tipo := 'ponto'; v_chave := 'baixa'; v_rot := 'Baixa'; v_pontos := coalesce(v.pontos_baixa, 1);
  elsif p_tipo = 'objetivo' then
    if v_fac is null then raise exception 'Escolha o time que cumpriu o objetivo.'; end if;
    v_obj := v.objetivos -> p_objetivo;
    if v_obj is null then raise exception 'Escolha o objetivo cumprido.'; end if;
    v_tipo := 'ponto'; v_chave := 'objetivo'; v_rot := 'Objetivo cumprido'; v_pontos := coalesce((v_obj->>'pontos')::integer, 0);
  else
    if coalesce(btrim(p_infracao), '') = '' then raise exception 'Escolha a infração.'; end if;
    v_tipo := 'ocorrencia'; v_chave := 'infracao'; v_rot := 'Infração'; v_pontos := -abs(coalesce(p_penalidade, 0));
  end if;
  if p_foto is not null and split_part(p_foto, '/', 1) <> v.evento_id::text then raise exception 'Foto fora da pasta do evento.'; end if;
  insert into public.partida_registros (partida_id, evento_id, tipo, faccao, acao_chave, acao_rotulo, pontos, descricao, gravidade, foto_path, segundo, ingresso_id, alvo_ingresso_id, objetivo, infracao)
  values (v.id, v.evento_id, v_tipo, v_fac, v_chave, v_rot, v_pontos, nullif(btrim(p_descricao), ''),
    case when v_tipo = 'ocorrencia' then coalesce(p_gravidade, 'media') end, p_foto, public.partida_segundos(v), p_ingresso, p_alvo,
    case when p_tipo = 'objetivo' then left(v_obj->>'nome', 120) end, case when p_tipo = 'infracao' then left(btrim(p_infracao), 120) end)
  returning * into r;
  return r;
end $$;
revoke all on function public.partida_lancar(uuid, text, text, uuid, uuid, integer, text, integer, text, text, text) from public, anon;
grant execute on function public.partida_lancar(uuid, text, text, uuid, uuid, integer, text, integer, text, text, text) to authenticated;

-- Advertências e expulsões do campo
create table if not exists public.campo_sancoes (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tipo text not null check (tipo in ('advertencia', 'expulsao')),
  motivo text check (motivo is null or char_length(motivo) <= 500),
  dias integer check (dias is null or dias between 0 and 3650),
  bloqueado_ate timestamptz,
  automatica boolean not null default false,
  criado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  retirada_em timestamptz,
  retirada_por uuid references public.profiles(id) on delete set null
);
create index if not exists campo_sancoes_idx on public.campo_sancoes (campo_id, user_id);
alter table public.campo_sancoes enable row level security;
revoke all on public.campo_sancoes from anon;
grant select on public.campo_sancoes to authenticated;
create policy campo_sancoes_select on public.campo_sancoes for select to authenticated
  using (user_id = (select auth.uid()) or public.tem_permissao('sancoes.gerenciar', campo_id) or public.tem_permissao('ingressos.ver', campo_id));

-- O jogador está bloqueado neste campo agora? (expulsão ativa ou advertência dentro do prazo)
create or replace function public.bloqueio_no_campo(p_user uuid, p_campo uuid)
returns text language sql stable security definer set search_path to '' as $$
  select case
    when exists (select 1 from public.campo_sancoes where user_id = p_user and campo_id = p_campo and tipo = 'expulsao' and retirada_em is null) then 'expulsao'
    when exists (select 1 from public.campo_sancoes where user_id = p_user and campo_id = p_campo and tipo = 'advertencia' and retirada_em is null and bloqueado_ate > now()) then 'advertencia'
  end;
$$;

create or replace function public.aplicar_sancao(p_campo uuid, p_user uuid, p_tipo text, p_dias integer default 0, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_adv integer; v_expulso boolean := false;
begin
  if not public.tem_permissao('sancoes.gerenciar', p_campo) then raise exception 'Seu login não pode aplicar advertências neste campo.'; end if;
  if p_tipo not in ('advertencia', 'expulsao') then raise exception 'Tipo inválido.'; end if;
  if p_user = (select auth.uid()) then raise exception 'Você não pode se advertir.'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Jogador não encontrado.'; end if;
  insert into public.campo_sancoes (campo_id, user_id, tipo, motivo, dias, bloqueado_ate)
  values (p_campo, p_user, p_tipo, nullif(btrim(p_motivo), ''), case when p_tipo = 'advertencia' then greatest(coalesce(p_dias, 0), 0) end,
    case when p_tipo = 'advertencia' and coalesce(p_dias, 0) > 0 then now() + make_interval(days => p_dias) end);
  -- 3 advertências (que não foram retiradas) viram expulsão automática
  if p_tipo = 'advertencia' then
    select count(*) into v_adv from public.campo_sancoes where campo_id = p_campo and user_id = p_user and tipo = 'advertencia' and retirada_em is null;
    if v_adv >= 3 and not exists (select 1 from public.campo_sancoes where campo_id = p_campo and user_id = p_user and tipo = 'expulsao' and retirada_em is null) then
      insert into public.campo_sancoes (campo_id, user_id, tipo, motivo, automatica) values (p_campo, p_user, 'expulsao', '3 advertências', true);
      v_expulso := true;
    end if;
  end if;
  perform public.notificar(p_user, 'sistema',
    case when p_tipo = 'expulsao' or v_expulso then 'Você foi expulso de um campo' else 'Você recebeu uma advertência' end,
    left((select nome from public.campos where id = p_campo) || ': ' || coalesce(nullif(btrim(p_motivo), ''), 'conduta no jogo') ||
      case when p_tipo = 'advertencia' and coalesce(p_dias, 0) > 0 then '. Sem compra de ingresso neste campo por ' || p_dias || ' dias.' else '.' end, 400), '#/avisos');
  return jsonb_build_object('expulso', v_expulso or p_tipo = 'expulsao', 'advertencias', coalesce(v_adv, 0));
end $$;
revoke all on function public.aplicar_sancao(uuid, uuid, text, integer, text) from public, anon;
grant execute on function public.aplicar_sancao(uuid, uuid, text, integer, text) to authenticated;

-- Retirar: advertência por quem gerencia sanções; expulsão só pelo dono do campo (quem gerencia a equipe)
create or replace function public.retirar_sancao(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare s public.campo_sancoes;
begin
  select * into s from public.campo_sancoes where id = p_id for update;
  if not found then raise exception 'Registro não encontrado.'; end if;
  if s.tipo = 'expulsao' and not (public.tem_permissao('equipe.gerenciar', s.campo_id) or public.is_admin()) then raise exception 'Só o dono do campo pode retirar uma expulsão.'; end if;
  if not public.tem_permissao('sancoes.gerenciar', s.campo_id) then raise exception 'Seu login não pode retirar este registro.'; end if;
  update public.campo_sancoes set retirada_em = now(), retirada_por = (select auth.uid()) where id = p_id and retirada_em is null;
end $$;
revoke all on function public.retirar_sancao(uuid) from public, anon;
grant execute on function public.retirar_sancao(uuid) to authenticated;

-- Bloqueio na compra: ingresso e lista de espera
create or replace function public.conferir_sancao(p_user uuid, p_evento uuid) returns void language plpgsql stable security definer set search_path to '' as $$
declare v_campo uuid := public.campo_do_evento(p_evento); v_bloq text; v_ate timestamptz;
begin
  if p_user is null then return; end if;
  v_bloq := public.bloqueio_no_campo(p_user, v_campo);
  if v_bloq = 'expulsao' then raise exception 'Este operador foi expulso deste campo e não pode comprar ingresso aqui.'; end if;
  if v_bloq = 'advertencia' then
    select max(bloqueado_ate) into v_ate from public.campo_sancoes where user_id = p_user and campo_id = v_campo and tipo = 'advertencia' and retirada_em is null;
    raise exception 'Este operador está com advertência neste campo e só pode comprar ingresso a partir de %.', to_char(v_ate at time zone 'America/Sao_Paulo', 'DD/MM/YYYY');
  end if;
end $$;
create or replace function public.barrar_sancionado_ingresso() returns trigger language plpgsql security definer set search_path to '' as $$
begin perform public.conferir_sancao(new.cliente_id, new.evento_id); perform public.conferir_sancao(new.comprador_id, new.evento_id); return new; end $$;
create or replace function public.barrar_sancionado_espera() returns trigger language plpgsql security definer set search_path to '' as $$
begin perform public.conferir_sancao(new.cliente_id, new.evento_id); return new; end $$;
create trigger ingressos_barrar_sancionado before insert on public.ingressos for each row execute function public.barrar_sancionado_ingresso();
create trigger espera_barrar_sancionado before insert on public.lista_espera for each row execute function public.barrar_sancionado_espera();

-- Cronagem: cada medição fica registrada no jogo
create table if not exists public.cronagens (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  ingresso_id uuid references public.ingressos(id) on delete set null,
  operador text not null check (char_length(operador) between 1 and 120),
  classe text not null,
  replica text check (replica is null or char_length(replica) <= 120),
  fps integer not null check (fps between 50 and 1000),
  bb numeric(4,2) not null check (bb between 0.10 and 0.60),
  joules numeric(6,3) not null,
  limite_fps integer,
  aprovado boolean not null,
  observacao text check (observacao is null or char_length(observacao) <= 300),
  registrado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  em timestamptz not null default now()
);
create index if not exists cronagens_evento_idx on public.cronagens (evento_id, em);
alter table public.cronagens enable row level security;
revoke all on public.cronagens from anon;
grant select, insert, delete on public.cronagens to authenticated;
create policy cronagens_select on public.cronagens for select to authenticated using (
  public.tem_permissao('cronagem.registrar', public.campo_do_evento(evento_id)) or public.pode_ler_qr(evento_id) or public.pode_jogo(evento_id, false)
  or exists (select 1 from public.ingressos i where i.id = ingresso_id and (i.cliente_id = (select auth.uid()) or i.comprador_id = (select auth.uid()))));
create policy cronagens_insert on public.cronagens for insert to authenticated with check (public.tem_permissao('cronagem.registrar', public.campo_do_evento(evento_id)));
create policy cronagens_delete on public.cronagens for delete to authenticated using (public.tem_permissao('cronagem.registrar', public.campo_do_evento(evento_id)) and em > now() - interval '1 day');

-- Posições ao vivo: o operador que passou pela portaria envia a própria localização durante o jogo
create table if not exists public.posicoes_ao_vivo (
  evento_id uuid not null references public.eventos(id) on delete cascade,
  ingresso_id uuid not null references public.ingressos(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  precisao real,
  em timestamptz not null default now(),
  primary key (evento_id, ingresso_id)
);
alter table public.posicoes_ao_vivo enable row level security;
revoke all on public.posicoes_ao_vivo from anon, authenticated;

create or replace function public.enviar_posicao(p_ingresso uuid, p_lat double precision, p_lng double precision, p_precisao real default null)
returns void language plpgsql security definer set search_path to '' as $$
declare v public.ingressos;
begin
  select * into v from public.ingressos where id = p_ingresso and cliente_id = (select auth.uid());
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if v.checkin_em is null or v.checkout_em is not null then raise exception 'A localização só vale depois da entrada na portaria.'; end if;
  insert into public.posicoes_ao_vivo (evento_id, ingresso_id, lat, lng, precisao, em) values (v.evento_id, v.id, p_lat, p_lng, p_precisao, now())
  on conflict (evento_id, ingresso_id) do update set lat = excluded.lat, lng = excluded.lng, precisao = excluded.precisao, em = now();
end $$;
revoke all on function public.enviar_posicao(uuid, double precision, double precision, real) from public, anon;
grant execute on function public.enviar_posicao(uuid, double precision, double precision, real) to authenticated;

create or replace function public.parar_posicao(p_ingresso uuid)
returns void language sql security definer set search_path to '' as $$
  delete from public.posicoes_ao_vivo where ingresso_id = p_ingresso and exists (select 1 from public.ingressos where id = p_ingresso and cliente_id = (select auth.uid()));
$$;
revoke all on function public.parar_posicao(uuid) from public, anon;
grant execute on function public.parar_posicao(uuid) to authenticated;

-- Tudo que a transmissão precisa, de uma vez (só para quem pode abrir a transmissão ou conduzir o jogo)
create or replace function public.transmissao_dados(p_evento uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_campo uuid := public.campo_do_evento(p_evento);
begin
  if not (public.tem_permissao('transmissao.exibir', v_campo) or public.pode_jogo(p_evento, true)) then raise exception 'A transmissão não está liberada para o seu login.'; end if;
  return jsonb_build_object(
    'evento', (select jsonb_build_object('id', e.id, 'titulo', e.titulo, 'modalidade', e.modalidade, 'data_inicio', e.data_inicio, 'campo', c.nome, 'lat', c.latitude, 'lng', c.longitude)
               from public.eventos e join public.campos c on c.id = e.campo_id where e.id = p_evento),
    'partidas', coalesce((select jsonb_agg(to_jsonb(p) - 'criada_por' order by p.ordem) from public.partidas p where p.evento_id = p_evento), '[]'::jsonb),
    'registros', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'partida_id', r.partida_id, 'tipo', r.tipo, 'faccao', r.faccao, 'acao_chave', r.acao_chave, 'acao_rotulo', r.acao_rotulo,
        'pontos', r.pontos, 'descricao', r.descricao, 'gravidade', r.gravidade, 'segundo', r.segundo, 'em', r.em, 'objetivo', r.objetivo, 'infracao', r.infracao,
        'operador', (select participante_nome from public.ingressos where id = r.ingresso_id), 'numero', (select jogo_numero from public.ingressos where id = r.ingresso_id),
        'alvo', (select participante_nome from public.ingressos where id = r.alvo_ingresso_id)) order by r.em desc)
      from (select * from public.partida_registros where evento_id = p_evento and not anulado order by em desc limit 300) r), '[]'::jsonb),
    'operadores', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'nome', i.participante_nome, 'faccao', i.jogo_faccao, 'numero', i.jogo_numero, 'classe', i.classe,
        'lat', pv.lat, 'lng', pv.lng, 'em', pv.em) order by i.jogo_numero nulls last)
      from public.ingressos i left join public.posicoes_ao_vivo pv on pv.ingresso_id = i.id and pv.em > now() - interval '3 minutes'
      where i.evento_id = p_evento and i.checkin_em is not null and i.checkout_em is null), '[]'::jsonb),
    'agora', now());
end $$;
revoke all on function public.transmissao_dados(uuid) from public, anon;
grant execute on function public.transmissao_dados(uuid) to authenticated;

-- Posições não ficam guardadas depois do jogo
select cron.schedule('limpar-posicoes', '17 * * * *', $$delete from public.posicoes_ao_vivo where em < now() - interval '6 hours'$$);
