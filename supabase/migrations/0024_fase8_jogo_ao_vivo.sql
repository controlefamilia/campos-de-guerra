-- Fase 8, etapa 2: jogo ao vivo (regras por modalidade, partidas com cronômetro, registros em tempo real com foto).

create table if not exists public.modalidade_regras (
  modalidade text primary key,
  duracao_min integer not null default 60 check (duracao_min between 1 and 2880),
  faccoes text[] not null default array['Alfa', 'Bravo'],
  acoes jsonb not null default '[]'::jsonb,
  observacao text,
  updated_at timestamptz not null default now()
);
alter table public.modalidade_regras enable row level security;
revoke all on public.modalidade_regras from anon;
grant select, insert, update on public.modalidade_regras to authenticated;
create policy modalidade_regras_select on public.modalidade_regras for select to authenticated using (true);
create policy modalidade_regras_insert on public.modalidade_regras for insert to authenticated with check (public.is_admin());
create policy modalidade_regras_update on public.modalidade_regras for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Ponto de partida editável pelo Admin Master; cada partida pode ajustar os próprios valores.
insert into public.modalidade_regras (modalidade, duracao_min, acoes, observacao) values
  ('SAR', 240, '[{"chave":"objetivo","rotulo":"Objetivo cumprido","pontos":100},{"chave":"missao","rotulo":"Missão concluída","pontos":200},{"chave":"penalidade","rotulo":"Penalidade","pontos":-50}]', 'Sugestão inicial. Ajuste conforme o regulamento do evento.'),
  ('Pré-SAR', 180, '[{"chave":"objetivo","rotulo":"Objetivo cumprido","pontos":100},{"chave":"missao","rotulo":"Missão concluída","pontos":200},{"chave":"penalidade","rotulo":"Penalidade","pontos":-50}]', 'Sugestão inicial. Ajuste conforme o regulamento do evento.'),
  ('MilSim', 480, '[{"chave":"objetivo","rotulo":"Objetivo cumprido","pontos":100},{"chave":"missao","rotulo":"Missão concluída","pontos":200},{"chave":"penalidade","rotulo":"Penalidade","pontos":-50}]', 'Sugestão inicial. Ajuste conforme o regulamento do evento.'),
  ('CQB', 15, '[{"chave":"round","rotulo":"Round vencido","pontos":1},{"chave":"objetivo","rotulo":"Objetivo cumprido","pontos":1},{"chave":"penalidade","rotulo":"Penalidade","pontos":-1}]', 'Sugestão inicial: partidas curtas por round.'),
  ('Skirmish', 20, '[{"chave":"round","rotulo":"Round vencido","pontos":1},{"chave":"penalidade","rotulo":"Penalidade","pontos":-1}]', 'Sugestão inicial: partidas curtas por round.'),
  ('Speedsoft', 5, '[{"chave":"round","rotulo":"Round vencido","pontos":1},{"chave":"penalidade","rotulo":"Penalidade","pontos":-1}]', 'Sugestão inicial: rounds rápidos.'),
  ('Treino', 60, '[{"chave":"exercicio","rotulo":"Exercício concluído","pontos":1}]', 'Sem placar oficial.'),
  ('Outro', 60, '[{"chave":"ponto","rotulo":"Ponto","pontos":1},{"chave":"penalidade","rotulo":"Penalidade","pontos":-1}]', 'Defina as ações desta modalidade.')
on conflict (modalidade) do nothing;

create or replace function public.pode_jogo(p_evento uuid, p_conduzir boolean)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.eventos e where e.id = p_evento
    and (public.tem_permissao('jogo.conduzir', e.campo_id) or (not p_conduzir and public.tem_permissao('jogo.registrar', e.campo_id))));
$$;
revoke all on function public.pode_jogo(uuid, boolean) from public, anon;
grant execute on function public.pode_jogo(uuid, boolean) to authenticated;

create table if not exists public.partidas (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  ordem integer not null default 1,
  modalidade text not null,
  duracao_min integer not null default 60 check (duracao_min between 1 and 2880),
  faccoes text[] not null default array['Alfa', 'Bravo'],
  acoes jsonb not null default '[]'::jsonb,
  status text not null default 'preparada' check (status in ('preparada', 'em_andamento', 'pausada', 'encerrada')),
  iniciada_em timestamptz,
  pausada_em timestamptz,
  segundos_pausados integer not null default 0,
  encerrada_em timestamptz,
  criada_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists partidas_evento_idx on public.partidas (evento_id, ordem);
alter table public.partidas enable row level security;
revoke all on public.partidas from anon;
grant select, insert, update on public.partidas to authenticated;
create policy partidas_select on public.partidas for select to authenticated using (public.pode_jogo(evento_id, false));
create policy partidas_insert on public.partidas for insert to authenticated with check (public.pode_jogo(evento_id, true) and status = 'preparada');
create policy partidas_update on public.partidas for update to authenticated using (public.pode_jogo(evento_id, true) and status = 'preparada') with check (public.pode_jogo(evento_id, true) and status = 'preparada');

create table if not exists public.partida_registros (
  id uuid primary key default gen_random_uuid(),
  partida_id uuid not null references public.partidas(id) on delete cascade,
  evento_id uuid not null references public.eventos(id) on delete cascade,
  tipo text not null check (tipo in ('inicio', 'pausa', 'retomada', 'fim', 'ponto', 'ocorrencia', 'nota')),
  faccao text,
  acao_chave text,
  acao_rotulo text,
  pontos integer not null default 0,
  descricao text check (descricao is null or char_length(descricao) <= 1000),
  gravidade text check (gravidade is null or gravidade in ('leve', 'media', 'grave')),
  foto_path text,
  segundo integer not null default 0,
  anulado boolean not null default false,
  anulado_por uuid references public.profiles(id) on delete set null,
  registrado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  em timestamptz not null default now()
);
create index if not exists partida_registros_partida_idx on public.partida_registros (partida_id, em);
alter table public.partida_registros enable row level security;
revoke all on public.partida_registros from anon;
grant select on public.partida_registros to authenticated;
create policy partida_registros_select on public.partida_registros for select to authenticated using (public.pode_jogo(evento_id, false));

-- Segundos de jogo já corridos (desconta as pausas)
create or replace function public.partida_segundos(p public.partidas)
returns integer language sql stable set search_path to '' as $$
  select case when p.iniciada_em is null then 0 else greatest(0, floor(extract(epoch from (coalesce(p.encerrada_em, p.pausada_em, now()) - p.iniciada_em)))::integer - p.segundos_pausados) end;
$$;

create or replace function public.partida_controle(p_partida uuid, p_acao text)
returns public.partidas language plpgsql security definer set search_path to '' as $$
declare v public.partidas; v_tipo text;
begin
  select * into v from public.partidas where id = p_partida for update;
  if not found then raise exception 'Partida não encontrada.'; end if;
  if not public.pode_jogo(v.evento_id, true) then raise exception 'Só quem conduz o jogo pode controlar o cronômetro.'; end if;
  if p_acao = 'iniciar' and v.status = 'preparada' then
    update public.partidas set status = 'em_andamento', iniciada_em = now() where id = p_partida returning * into v; v_tipo := 'inicio';
  elsif p_acao = 'pausar' and v.status = 'em_andamento' then
    update public.partidas set status = 'pausada', pausada_em = now() where id = p_partida returning * into v; v_tipo := 'pausa';
  elsif p_acao = 'retomar' and v.status = 'pausada' then
    update public.partidas set status = 'em_andamento', segundos_pausados = segundos_pausados + floor(extract(epoch from (now() - pausada_em)))::integer, pausada_em = null where id = p_partida returning * into v; v_tipo := 'retomada';
  elsif p_acao = 'encerrar' and v.status in ('em_andamento', 'pausada') then
    update public.partidas set status = 'encerrada', encerrada_em = coalesce(pausada_em, now()), pausada_em = null where id = p_partida returning * into v; v_tipo := 'fim';
  else
    raise exception 'Esta ação não vale para a situação atual da partida.';
  end if;
  insert into public.partida_registros (partida_id, evento_id, tipo, segundo) values (v.id, v.evento_id, v_tipo, public.partida_segundos(v));
  return v;
end $$;

create or replace function public.partida_registrar(p_partida uuid, p_tipo text, p_faccao text default null, p_acao_chave text default null, p_descricao text default null, p_gravidade text default null, p_foto text default null)
returns public.partida_registros language plpgsql security definer set search_path to '' as $$
declare v public.partidas; r public.partida_registros; v_acao jsonb; v_pontos integer := 0; v_rotulo text;
begin
  select * into v from public.partidas where id = p_partida;
  if not found then raise exception 'Partida não encontrada.'; end if;
  if p_tipo not in ('ponto', 'ocorrencia', 'nota') then raise exception 'Tipo de registro inválido.'; end if;
  if not public.pode_jogo(v.evento_id, p_tipo = 'ponto') then raise exception 'Seu login não pode fazer este registro.'; end if;
  if v.status = 'encerrada' and p_tipo = 'ponto' then raise exception 'A partida já foi encerrada.'; end if;
  if p_tipo = 'ponto' then
    if v.status = 'preparada' then raise exception 'Inicie a partida antes de pontuar.'; end if;
    if p_faccao is null or not (p_faccao = any (v.faccoes)) then raise exception 'Escolha a facção.'; end if;
    select a into v_acao from jsonb_array_elements(v.acoes) a where a->>'chave' = p_acao_chave limit 1;
    if v_acao is null then raise exception 'Ação não prevista nas regras desta partida.'; end if;
    v_pontos := (v_acao->>'pontos')::integer; v_rotulo := v_acao->>'rotulo';
  elsif coalesce(btrim(p_descricao), '') = '' and p_foto is null then
    raise exception 'Escreva o que aconteceu ou anexe uma foto.';
  end if;
  if p_foto is not null and split_part(p_foto, '/', 1) <> v.evento_id::text then raise exception 'Foto fora da pasta do evento.'; end if;
  insert into public.partida_registros (partida_id, evento_id, tipo, faccao, acao_chave, acao_rotulo, pontos, descricao, gravidade, foto_path, segundo)
  values (v.id, v.evento_id, p_tipo, p_faccao, p_acao_chave, v_rotulo, v_pontos, nullif(btrim(p_descricao), ''), case when p_tipo = 'ocorrencia' then coalesce(p_gravidade, 'leve') end, p_foto, public.partida_segundos(v))
  returning * into r;
  return r;
end $$;

create or replace function public.partida_anular(p_registro uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare r public.partida_registros;
begin
  select * into r from public.partida_registros where id = p_registro;
  if not found then raise exception 'Registro não encontrado.'; end if;
  if r.tipo not in ('ponto', 'ocorrencia', 'nota') then raise exception 'Este registro não pode ser anulado.'; end if;
  if not (public.pode_jogo(r.evento_id, true) or r.registrado_por = (select auth.uid())) then raise exception 'Só quem conduz o jogo ou quem registrou pode anular.'; end if;
  update public.partida_registros set anulado = true, anulado_por = (select auth.uid()) where id = p_registro;
end $$;

revoke all on function public.partida_segundos(public.partidas) from public, anon;
revoke all on function public.partida_controle(uuid, text) from public, anon;
revoke all on function public.partida_registrar(uuid, text, text, text, text, text, text) from public, anon;
revoke all on function public.partida_anular(uuid) from public, anon;
grant execute on function public.partida_segundos(public.partidas) to authenticated;
grant execute on function public.partida_controle(uuid, text) to authenticated;
grant execute on function public.partida_registrar(uuid, text, text, text, text, text, text) to authenticated;
grant execute on function public.partida_anular(uuid) to authenticated;

-- Fotos do jogo: pasta privada por evento, só para quem atua no jogo
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('jogo', 'jogo', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy jogo_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'jogo' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and public.pode_jogo(((storage.foldername(name))[1])::uuid, false));
create policy jogo_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'jogo' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and public.pode_jogo(((storage.foldername(name))[1])::uuid, false));
