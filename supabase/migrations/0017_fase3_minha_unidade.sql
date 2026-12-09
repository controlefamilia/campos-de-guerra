-- Fase 3 (parte 2): Minha Unidade — equipes, squads, convites, pedidos de ingresso, cargos, avisos, calendário e snapshot de escalação.
create table public.equipes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 3 and 40),
  sigla text not null check (sigla ~ '^[A-Z0-9]{2,5}$'),
  tipo text not null default 'equipe' check (tipo in ('equipe', 'squad')),
  descricao text check (descricao is null or length(descricao) <= 500),
  cidade text, uf text check (uf is null or length(uf) = 2),
  brasao_path text, banner_path text,
  publica boolean not null default true, recrutando boolean not null default false,
  limite_membros integer not null default 30 check (limite_membros between 2 and 200),
  ativa boolean not null default true,
  criado_por uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now());
create unique index equipes_nome_idx on public.equipes (lower(nome)) where ativa;
create index equipes_criado_por_idx on public.equipes (criado_por);
create table public.squads (
  id uuid primary key default gen_random_uuid(),
  equipe_id uuid not null references public.equipes(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 30),
  created_at timestamptz not null default now());
create unique index squads_nome_idx on public.squads (equipe_id, lower(nome));
create table public.equipe_membros (
  equipe_id uuid not null references public.equipes(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  cargo text not null default 'membro' check (cargo in ('comandante', 'subcomandante', 'lider_squad', 'lider_grupo', 'membro')),
  squad_id uuid references public.squads(id) on delete set null,
  entrou_em timestamptz not null default now(),
  primary key (equipe_id, user_id));
create index equipe_membros_squad_idx on public.equipe_membros (squad_id);
create table public.convites_equipe (
  id uuid primary key default gen_random_uuid(),
  equipe_id uuid not null references public.equipes(id) on delete cascade,
  convidado_id uuid references public.profiles(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  criado_por uuid references public.profiles(id) on delete set null,
  status text not null default 'pendente' check (status in ('pendente', 'aceito', 'recusado', 'expirado', 'revogado')),
  max_usos integer not null default 1 check (max_usos between 1 and 50), usos integer not null default 0,
  expira_em timestamptz not null default now() + interval '7 days', created_at timestamptz not null default now());
create index convites_equipe_idx on public.convites_equipe (equipe_id);
create index convites_convidado_idx on public.convites_equipe (convidado_id);
create index convites_criado_por_idx on public.convites_equipe (criado_por);
create table public.pedidos_equipe (
  id uuid primary key default gen_random_uuid(),
  equipe_id uuid not null references public.equipes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  mensagem text check (mensagem is null or length(mensagem) <= 300),
  status text not null default 'pendente' check (status in ('pendente', 'aceito', 'recusado', 'cancelado')),
  created_at timestamptz not null default now(), resolvido_por uuid references public.profiles(id) on delete set null);
create index pedidos_equipe_idx on public.pedidos_equipe (equipe_id);
create index pedidos_user_idx on public.pedidos_equipe (user_id);
create index pedidos_resolvido_por_idx on public.pedidos_equipe (resolvido_por);
create table public.avisos_equipe (
  id uuid primary key default gen_random_uuid(),
  equipe_id uuid not null references public.equipes(id) on delete cascade,
  autor_id uuid references public.profiles(id) on delete set null,
  texto text not null check (length(trim(texto)) between 1 and 500),
  created_at timestamptz not null default now());
create index avisos_equipe_idx on public.avisos_equipe (equipe_id);
create index avisos_autor_idx on public.avisos_equipe (autor_id);
create table public.escalacoes (
  evento_id uuid not null references public.eventos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  equipe_id uuid references public.equipes(id) on delete set null,
  equipe_nome text, equipe_sigla text, squad_nome text, cargo text, classe text,
  registrado_em timestamptz not null default now(),
  primary key (evento_id, user_id));
create index escalacoes_user_idx on public.escalacoes (user_id);
create index escalacoes_equipe_idx on public.escalacoes (equipe_id);
alter table public.equipes enable row level security;
alter table public.squads enable row level security;
alter table public.equipe_membros enable row level security;
alter table public.convites_equipe enable row level security;
alter table public.pedidos_equipe enable row level security;
alter table public.avisos_equipe enable row level security;
alter table public.escalacoes enable row level security;
revoke all on public.equipes, public.squads, public.equipe_membros, public.convites_equipe, public.pedidos_equipe, public.avisos_equipe, public.escalacoes from anon, authenticated;
create policy escalacoes_select on public.escalacoes for select to authenticated using (user_id = (select auth.uid()));
grant select on public.escalacoes to authenticated;

create or replace function public.cargo_na_equipe(p_equipe uuid) returns text
language sql stable security definer set search_path = '' as $$
  select cargo from public.equipe_membros where equipe_id = p_equipe and user_id = (select auth.uid());
$$;
revoke all on function public.cargo_na_equipe(uuid) from public, anon, authenticated;

create or replace function public.pode_gerir_midia(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_tipo text := split_part(p_nome, '/', 1); v_id uuid;
begin
  begin v_id := split_part(p_nome, '/', 2)::uuid; exception when others then return false; end;
  if v_tipo = 'campos' then return public.tem_permissao('campo.editar', v_id);
  elsif v_tipo = 'eventos' then return public.tem_permissao('eventos.gerenciar', public.campo_do_evento(v_id));
  elsif v_tipo = 'perfis' then return v_id = (select auth.uid());
  elsif v_tipo = 'equipes' then return coalesce(public.cargo_na_equipe(v_id) in ('comandante', 'subcomandante'), false);
  end if;
  return false;
end $$;

create or replace function public.entrar_na_equipe(p_equipe uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_eq public.equipes;
begin
  select * into v_eq from public.equipes where id = p_equipe and ativa for update;
  if not found then raise exception 'Esta unidade não existe mais.'; end if;
  if (select nickname from public.profiles where id = p_user) is null then raise exception 'Escolha um nickname na Central do Operador antes de entrar em uma unidade.'; end if;
  if exists (select 1 from public.equipe_membros where user_id = p_user) then raise exception 'Você já faz parte de uma unidade. Saia dela antes de entrar em outra.'; end if;
  if (select count(*) from public.equipe_membros where equipe_id = p_equipe) >= v_eq.limite_membros then raise exception 'Esta unidade está com o limite de integrantes completo.'; end if;
  insert into public.equipe_membros (equipe_id, user_id) values (p_equipe, p_user);
  update public.pedidos_equipe set status = 'cancelado' where user_id = p_user and status = 'pendente' and equipe_id <> p_equipe;
end $$;
revoke all on function public.entrar_na_equipe(uuid, uuid) from public, anon, authenticated;

create or replace function public.criar_equipe(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_id uuid; v_nome text := trim(coalesce(p ->> 'nome', '')); v_sigla text := upper(trim(coalesce(p ->> 'sigla', '')));
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  if (select nickname from public.profiles where id = v_uid) is null then raise exception 'Escolha um nickname na Central do Operador antes de criar uma unidade.'; end if;
  if exists (select 1 from public.equipe_membros where user_id = v_uid) then raise exception 'Você já faz parte de uma unidade.'; end if;
  if length(v_nome) not between 3 and 40 then raise exception 'O nome deve ter de 3 a 40 caracteres.'; end if;
  if v_sigla !~ '^[A-Z0-9]{2,5}$' then raise exception 'A sigla deve ter de 2 a 5 letras ou números.'; end if;
  if exists (select 1 from public.equipes where lower(nome) = lower(v_nome) and ativa) then raise exception 'Já existe uma unidade com este nome.'; end if;
  insert into public.equipes (nome, sigla, tipo, descricao, cidade, uf, publica, recrutando, criado_por)
  values (v_nome, v_sigla, case when p ->> 'tipo' = 'squad' then 'squad' else 'equipe' end, nullif(trim(coalesce(p ->> 'descricao', '')), ''), nullif(trim(coalesce(p ->> 'cidade', '')), ''),
          nullif(upper(trim(coalesce(p ->> 'uf', ''))), ''), coalesce((p ->> 'publica')::boolean, true), coalesce((p ->> 'recrutando')::boolean, false), v_uid)
  returning id into v_id;
  insert into public.equipe_membros (equipe_id, user_id, cargo) values (v_id, v_uid, 'comandante');
  update public.pedidos_equipe set status = 'cancelado' where user_id = v_uid and status = 'pendente';
  return v_id;
end $$;
revoke all on function public.criar_equipe(jsonb) from public, anon;
grant execute on function public.criar_equipe(jsonb) to authenticated;

create or replace function public.editar_equipe(p_equipe uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare k text; caminho text; v_nome text := trim(coalesce(p ->> 'nome', '')); v_sigla text := upper(trim(coalesce(p ->> 'sigla', '')));
begin
  if coalesce(public.cargo_na_equipe(p_equipe), '') not in ('comandante', 'subcomandante') then raise exception 'Só o comando da unidade altera estes dados.'; end if;
  if length(v_nome) not between 3 and 40 then raise exception 'O nome deve ter de 3 a 40 caracteres.'; end if;
  if v_sigla !~ '^[A-Z0-9]{2,5}$' then raise exception 'A sigla deve ter de 2 a 5 letras ou números.'; end if;
  if exists (select 1 from public.equipes where lower(nome) = lower(v_nome) and ativa and id <> p_equipe) then raise exception 'Já existe uma unidade com este nome.'; end if;
  foreach k in array array['brasao_path', 'banner_path'] loop
    caminho := nullif(p ->> k, '');
    if caminho is not null and caminho not like 'equipes/' || p_equipe || '/%' then raise exception 'Imagem inválida.'; end if;
  end loop;
  if (p ->> 'limite_membros')::int < (select count(*) from public.equipe_membros where equipe_id = p_equipe) then raise exception 'O limite não pode ficar abaixo do número atual de integrantes.'; end if;
  update public.equipes set nome = v_nome, sigla = v_sigla, descricao = nullif(trim(coalesce(p ->> 'descricao', '')), ''), cidade = nullif(trim(coalesce(p ->> 'cidade', '')), ''),
    uf = nullif(upper(trim(coalesce(p ->> 'uf', ''))), ''), publica = coalesce((p ->> 'publica')::boolean, true), recrutando = coalesce((p ->> 'recrutando')::boolean, false),
    limite_membros = coalesce((p ->> 'limite_membros')::int, limite_membros),
    brasao_path = case when p ? 'brasao_path' then nullif(p ->> 'brasao_path', '') else brasao_path end,
    banner_path = case when p ? 'banner_path' then nullif(p ->> 'banner_path', '') else banner_path end
  where id = p_equipe and ativa;
end $$;
revoke all on function public.editar_equipe(uuid, jsonb) from public, anon;
grant execute on function public.editar_equipe(uuid, jsonb) to authenticated;

create or replace function public.cartao_equipe(e public.equipes) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'nome', e.nome, 'sigla', e.sigla, 'tipo', e.tipo, 'cidade', e.cidade, 'uf', e.uf, 'brasao_path', e.brasao_path,
    'recrutando', e.recrutando, 'membros', (select count(*) from public.equipe_membros m where m.equipe_id = e.id), 'limite_membros', e.limite_membros);
$$;
revoke all on function public.cartao_equipe(public.equipes) from public, anon, authenticated;

create or replace function public.buscar_equipes(p_termo text default '', p_uf text default null, p_recrutando boolean default false) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select public.cartao_equipe(e) from public.equipes e
  where e.ativa and e.publica and (coalesce(trim(p_termo), '') = '' or e.nome ilike '%' || replace(trim(p_termo), '%', '') || '%' or e.sigla ilike replace(trim(p_termo), '%', '') || '%')
    and (p_uf is null or e.uf = upper(p_uf)) and (not p_recrutando or e.recrutando)
  order by lower(e.nome) limit 60;
$$;
grant execute on function public.buscar_equipes(text, text, boolean) to anon, authenticated;

create or replace function public.equipes_publicas() returns setof uuid
language sql stable security definer set search_path = '' as $$ select id from public.equipes where ativa and publica order by created_at limit 5000; $$;
grant execute on function public.equipes_publicas() to anon, authenticated;

create or replace function public.minha_equipe() returns uuid
language sql stable security definer set search_path = '' as $$ select equipe_id from public.equipe_membros where user_id = (select auth.uid()); $$;
revoke all on function public.minha_equipe() from public, anon;
grant execute on function public.minha_equipe() to authenticated;

create or replace function public.equipe_do_operador(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'nome', e.nome, 'sigla', e.sigla, 'squad', s.nome)
  from public.equipe_membros m join public.equipes e on e.id = m.equipe_id join public.profiles p on p.id = m.user_id left join public.squads s on s.id = m.squad_id
  where m.user_id = p_user and e.ativa and e.publica and p.mostrar_equipe and ((p.perfil_publico and not p.perfil_suspenso) or p.id = (select auth.uid()));
$$;
grant execute on function public.equipe_do_operador(uuid) to anon, authenticated;

create or replace function public.equipe_detalhe(p_equipe uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e public.equipes; v_uid uuid := (select auth.uid()); v_cargo text := public.cargo_na_equipe(p_equipe); v_lider boolean; r jsonb;
begin
  select * into e from public.equipes where id = p_equipe and ativa;
  if not found or (not e.publica and v_cargo is null) then return null; end if;
  v_lider := coalesce(v_cargo in ('comandante', 'subcomandante'), false);
  r := public.cartao_equipe(e) || jsonb_build_object('descricao', e.descricao, 'banner_path', e.banner_path, 'publica', e.publica, 'meu_cargo', v_cargo, 'desde', e.created_at,
    'squads', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome) order by s.nome), '[]'::jsonb) from public.squads s where s.equipe_id = e.id),
    'membros', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname, 'avatar_path', case when p.mostrar_foto then p.avatar_path end, 'cargo', m.cargo, 'squad_id', m.squad_id,
        'classe', (select c.nome from public.classes_jogo c where c.chave = p.classe_preferida), 'publico', p.perfil_publico and not p.perfil_suspenso)
        order by array_position(array['comandante', 'subcomandante', 'lider_squad', 'lider_grupo', 'membro'], m.cargo), lower(p.nickname)), '[]'::jsonb)
      from public.equipe_membros m join public.profiles p on p.id = m.user_id
      where m.equipe_id = e.id and (v_cargo is not null or (p.perfil_publico and not p.perfil_suspenso and p.mostrar_equipe))),
    'meu_pedido', (select d.id from public.pedidos_equipe d where d.equipe_id = e.id and d.user_id = v_uid and d.status = 'pendente'));
  if v_cargo is not null then
    r := r || jsonb_build_object(
      'avisos', (select coalesce(jsonb_agg(x order by x ->> 'created_at' desc), '[]'::jsonb) from (select jsonb_build_object('id', a.id, 'texto', a.texto, 'created_at', a.created_at, 'autor', p.nickname) x
                 from public.avisos_equipe a left join public.profiles p on p.id = a.autor_id where a.equipe_id = e.id order by a.created_at desc limit 20) t),
      'calendario', (select coalesce(jsonb_agg(x order by x ->> 'data_inicio'), '[]'::jsonb) from (select jsonb_build_object('id', ev.id, 'titulo', ev.titulo, 'data_inicio', ev.data_inicio, 'campo', c.nome, 'vao', count(distinct i.cliente_id)) x
                 from public.ingressos i join public.eventos ev on ev.id = i.evento_id join public.campos c on c.id = ev.campo_id join public.equipe_membros m on m.user_id = i.cliente_id
                 where m.equipe_id = e.id and i.status in ('pago', 'aguardando_pagamento') and ev.data_inicio > now() group by ev.id, c.nome) t));
  end if;
  if v_lider or v_cargo = 'lider_squad' then
    r := r || jsonb_build_object(
      'pedidos', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'nickname', p.nickname, 'mensagem', d.mensagem, 'created_at', d.created_at) order by d.created_at), '[]'::jsonb)
                  from public.pedidos_equipe d join public.profiles p on p.id = d.user_id where d.equipe_id = e.id and d.status = 'pendente'),
      'convites', (select coalesce(jsonb_agg(jsonb_build_object('id', cv.id, 'nickname', p.nickname, 'token', case when cv.convidado_id is null then cv.token end, 'usos', cv.usos, 'max_usos', cv.max_usos, 'expira_em', cv.expira_em) order by cv.created_at desc), '[]'::jsonb)
                  from public.convites_equipe cv left join public.profiles p on p.id = cv.convidado_id where cv.equipe_id = e.id and cv.status = 'pendente' and cv.expira_em > now()));
  end if;
  return r;
end $$;
grant execute on function public.equipe_detalhe(uuid) to anon, authenticated;

create or replace function public.convidar_para_equipe(p_equipe uuid, p_nickname text default null, p_max_usos integer default 10, p_dias integer default 7) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_alvo uuid; v_token uuid;
begin
  if coalesce(public.cargo_na_equipe(p_equipe), '') not in ('comandante', 'subcomandante', 'lider_squad') then raise exception 'Só a liderança da unidade convida.'; end if;
  if (select count(*) from public.convites_equipe where equipe_id = p_equipe and status = 'pendente' and expira_em > now()) >= 30 then raise exception 'Muitos convites em aberto. Revogue alguns antes de criar outros.'; end if;
  if (select count(*) from public.convites_equipe where criado_por = v_uid and created_at > now() - interval '1 day') >= 20 then raise exception 'Limite de convites por dia atingido.'; end if;
  if nullif(trim(coalesce(p_nickname, '')), '') is not null then
    select id into v_alvo from public.profiles where lower(nickname) = lower(trim(p_nickname));
    if v_alvo is null then raise exception 'Nenhum operador com este nickname.'; end if;
    if v_alvo = v_uid then raise exception 'Você já está na unidade.'; end if;
    if exists (select 1 from public.bloqueios where user_id = v_alvo and bloqueado_id = v_uid) then raise exception 'Não é possível convidar este operador.'; end if;
    if exists (select 1 from public.equipe_membros where equipe_id = p_equipe and user_id = v_alvo) then raise exception 'Este operador já está na unidade.'; end if;
    if exists (select 1 from public.convites_equipe where equipe_id = p_equipe and convidado_id = v_alvo and status = 'pendente' and expira_em > now()) then raise exception 'Este operador já tem um convite em aberto.'; end if;
    insert into public.convites_equipe (equipe_id, convidado_id, criado_por) values (p_equipe, v_alvo, v_uid) returning token into v_token;
  else
    insert into public.convites_equipe (equipe_id, criado_por, max_usos, expira_em)
    values (p_equipe, v_uid, least(greatest(coalesce(p_max_usos, 10), 1), 50), now() + make_interval(days => least(greatest(coalesce(p_dias, 7), 1), 30))) returning token into v_token;
  end if;
  return v_token;
end $$;
revoke all on function public.convidar_para_equipe(uuid, text, integer, integer) from public, anon;
grant execute on function public.convidar_para_equipe(uuid, text, integer, integer) to authenticated;

create or replace function public.revogar_convite(p_convite uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.convites_equipe set status = 'revogado' where id = p_convite and status = 'pendente'
    and coalesce(public.cargo_na_equipe(equipe_id), '') in ('comandante', 'subcomandante', 'lider_squad');
  if not found then raise exception 'Convite não encontrado ou sem permissão.'; end if;
end $$;
revoke all on function public.revogar_convite(uuid) from public, anon;
grant execute on function public.revogar_convite(uuid) to authenticated;

create or replace function public.meus_convites() returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', cv.id, 'expira_em', cv.expira_em, 'de', p.nickname, 'equipe', public.cartao_equipe(e))
  from public.convites_equipe cv join public.equipes e on e.id = cv.equipe_id and e.ativa left join public.profiles p on p.id = cv.criado_por
  where cv.convidado_id = (select auth.uid()) and cv.status = 'pendente' and cv.expira_em > now() order by cv.created_at desc;
$$;
revoke all on function public.meus_convites() from public, anon;
grant execute on function public.meus_convites() to authenticated;

create or replace function public.convite_por_token(p_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.cartao_equipe(e) || jsonb_build_object('expira_em', cv.expira_em)
  from public.convites_equipe cv join public.equipes e on e.id = cv.equipe_id and e.ativa
  where cv.token = p_token and cv.status = 'pendente' and cv.expira_em > now() and cv.usos < cv.max_usos;
$$;
grant execute on function public.convite_por_token(uuid) to anon, authenticated;

create or replace function public.responder_convite(p_convite uuid default null, p_token uuid default null, p_aceitar boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); cv public.convites_equipe;
begin
  if v_uid is null then raise exception 'Faça login para responder ao convite.'; end if;
  if p_token is not null then select * into cv from public.convites_equipe where token = p_token for update;
  else select * into cv from public.convites_equipe where id = p_convite and convidado_id = v_uid for update; end if;
  if not found or cv.status <> 'pendente' or cv.usos >= cv.max_usos then raise exception 'Este convite não vale mais.'; end if;
  if cv.expira_em <= now() then update public.convites_equipe set status = 'expirado' where id = cv.id; return null; end if;
  if cv.convidado_id is not null and cv.convidado_id <> v_uid then raise exception 'Este convite é de outro operador.'; end if;
  if not p_aceitar then
    if cv.convidado_id is not null then update public.convites_equipe set status = 'recusado' where id = cv.id; end if;
    return null;
  end if;
  perform public.entrar_na_equipe(cv.equipe_id, v_uid);
  update public.convites_equipe set usos = usos + 1, status = case when usos + 1 >= max_usos then 'aceito' else status end where id = cv.id;
  return cv.equipe_id;
end $$;
revoke all on function public.responder_convite(uuid, uuid, boolean) from public, anon;
grant execute on function public.responder_convite(uuid, uuid, boolean) to authenticated;

create or replace function public.pedir_ingresso_equipe(p_equipe uuid, p_mensagem text default null, p_cancelar boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  if p_cancelar then update public.pedidos_equipe set status = 'cancelado' where equipe_id = p_equipe and user_id = v_uid and status = 'pendente'; return; end if;
  if not exists (select 1 from public.equipes where id = p_equipe and ativa and publica and recrutando) then raise exception 'Esta unidade não está recrutando.'; end if;
  if (select nickname from public.profiles where id = v_uid) is null then raise exception 'Escolha um nickname na Central do Operador antes de pedir para entrar.'; end if;
  if exists (select 1 from public.equipe_membros where user_id = v_uid) then raise exception 'Você já faz parte de uma unidade.'; end if;
  if exists (select 1 from public.pedidos_equipe where equipe_id = p_equipe and user_id = v_uid and status = 'pendente') then raise exception 'Você já pediu para entrar nesta unidade.'; end if;
  if (select count(*) from public.pedidos_equipe where user_id = v_uid and status = 'pendente') >= 3 then raise exception 'Você já tem 3 pedidos em aberto.'; end if;
  if (select count(*) from public.pedidos_equipe where equipe_id = p_equipe and user_id = v_uid and created_at > now() - interval '30 days') >= 2 then raise exception 'Aguarde antes de pedir de novo para esta unidade.'; end if;
  insert into public.pedidos_equipe (equipe_id, user_id, mensagem) values (p_equipe, v_uid, nullif(trim(coalesce(p_mensagem, '')), ''));
end $$;
revoke all on function public.pedir_ingresso_equipe(uuid, text, boolean) from public, anon;
grant execute on function public.pedir_ingresso_equipe(uuid, text, boolean) to authenticated;

create or replace function public.responder_pedido_equipe(p_pedido uuid, p_aceitar boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.pedidos_equipe;
begin
  select * into d from public.pedidos_equipe where id = p_pedido and status = 'pendente' for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if coalesce(public.cargo_na_equipe(d.equipe_id), '') not in ('comandante', 'subcomandante', 'lider_squad') then raise exception 'Só a liderança da unidade responde pedidos.'; end if;
  if p_aceitar then perform public.entrar_na_equipe(d.equipe_id, d.user_id); end if;
  update public.pedidos_equipe set status = case when p_aceitar then 'aceito' else 'recusado' end, resolvido_por = (select auth.uid()) where id = p_pedido;
end $$;
revoke all on function public.responder_pedido_equipe(uuid, boolean) from public, anon;
grant execute on function public.responder_pedido_equipe(uuid, boolean) to authenticated;

create or replace function public.gerir_membro(p_equipe uuid, p_user uuid, p_acao text, p_cargo text default null, p_squad uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_meu text := public.cargo_na_equipe(p_equipe); v_dele text;
begin
  select cargo into v_dele from public.equipe_membros where equipe_id = p_equipe and user_id = p_user;
  if v_dele is null then raise exception 'Este operador não está na unidade.'; end if;
  if coalesce(v_meu, '') not in ('comandante', 'subcomandante') then raise exception 'Só o comando da unidade gerencia integrantes.'; end if;
  if p_user = v_uid and p_acao <> 'squad' then raise exception 'Use "Sair da unidade" ou transfira o comando.'; end if;
  if v_meu = 'subcomandante' and v_dele in ('comandante', 'subcomandante') and p_user <> v_uid then raise exception 'O subcomandante não altera o comando.'; end if;
  if p_acao = 'cargo' then
    if p_cargo not in ('subcomandante', 'lider_squad', 'lider_grupo', 'membro') then raise exception 'Cargo inválido.'; end if;
    if v_dele = 'comandante' then raise exception 'Para trocar o comandante, transfira o comando.'; end if;
    if p_cargo = 'subcomandante' and v_meu <> 'comandante' then raise exception 'Só o comandante nomeia subcomandante.'; end if;
    update public.equipe_membros set cargo = p_cargo where equipe_id = p_equipe and user_id = p_user;
  elsif p_acao = 'squad' then
    if p_squad is not null and not exists (select 1 from public.squads where id = p_squad and equipe_id = p_equipe) then raise exception 'Squad inválido.'; end if;
    update public.equipe_membros set squad_id = p_squad where equipe_id = p_equipe and user_id = p_user;
  elsif p_acao = 'transferir' then
    if v_meu <> 'comandante' then raise exception 'Só o comandante transfere o comando.'; end if;
    update public.equipe_membros set cargo = 'subcomandante' where equipe_id = p_equipe and user_id = v_uid;
    update public.equipe_membros set cargo = 'comandante' where equipe_id = p_equipe and user_id = p_user;
  elsif p_acao = 'remover' then
    if v_dele = 'comandante' then raise exception 'O comandante não pode ser removido.'; end if;
    execute 'delete from public.equipe_membros where equipe_id = $1 and user_id = $2' using p_equipe, p_user;
  else raise exception 'Ação inválida.'; end if;
end $$;
revoke all on function public.gerir_membro(uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.gerir_membro(uuid, uuid, text, text, uuid) to authenticated;

create or replace function public.sair_da_equipe() returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); m public.equipe_membros; v_outros int;
begin
  select * into m from public.equipe_membros where user_id = v_uid;
  if not found then raise exception 'Você não está em nenhuma unidade.'; end if;
  select count(*) into v_outros from public.equipe_membros where equipe_id = m.equipe_id and user_id <> v_uid;
  if m.cargo = 'comandante' and v_outros > 0 then raise exception 'Transfira o comando antes de sair.'; end if;
  execute 'delete from public.equipe_membros where user_id = $1' using v_uid;
  if v_outros = 0 then
    update public.equipes set ativa = false where id = m.equipe_id;
    update public.convites_equipe set status = 'revogado' where equipe_id = m.equipe_id and status = 'pendente';
    update public.pedidos_equipe set status = 'cancelado' where equipe_id = m.equipe_id and status = 'pendente';
  end if;
end $$;
revoke all on function public.sair_da_equipe() from public, anon;
grant execute on function public.sair_da_equipe() to authenticated;

create or replace function public.gerir_squad(p_equipe uuid, p_nome text default null, p_excluir uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.cargo_na_equipe(p_equipe), '') not in ('comandante', 'subcomandante') then raise exception 'Só o comando da unidade organiza os squads.'; end if;
  if p_excluir is not null then execute 'delete from public.squads where id = $1 and equipe_id = $2' using p_excluir, p_equipe; return; end if;
  if length(trim(coalesce(p_nome, ''))) not between 2 and 30 then raise exception 'O nome do squad deve ter de 2 a 30 caracteres.'; end if;
  if (select count(*) from public.squads where equipe_id = p_equipe) >= 20 then raise exception 'Limite de squads atingido.'; end if;
  if exists (select 1 from public.squads where equipe_id = p_equipe and lower(nome) = lower(trim(p_nome))) then raise exception 'Já existe um squad com este nome.'; end if;
  insert into public.squads (equipe_id, nome) values (p_equipe, trim(p_nome));
end $$;
revoke all on function public.gerir_squad(uuid, text, uuid) from public, anon;
grant execute on function public.gerir_squad(uuid, text, uuid) to authenticated;

create or replace function public.publicar_aviso_equipe(p_equipe uuid, p_texto text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.cargo_na_equipe(p_equipe), '') not in ('comandante', 'subcomandante', 'lider_squad') then raise exception 'Só a liderança publica avisos.'; end if;
  if (select count(*) from public.avisos_equipe where equipe_id = p_equipe and created_at > now() - interval '1 day') >= 10 then raise exception 'Limite de avisos por dia atingido.'; end if;
  insert into public.avisos_equipe (equipe_id, autor_id, texto) values (p_equipe, (select auth.uid()), trim(p_texto));
end $$;
revoke all on function public.publicar_aviso_equipe(uuid, text) from public, anon;
grant execute on function public.publicar_aviso_equipe(uuid, text) to authenticated;

-- Snapshot da escalação no momento da entrada: mudanças futuras de equipe não reescrevem o histórico.
create or replace function public.registrar_escalacao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'utilizado' and new.cliente_id is not null and (tg_op = 'INSERT' or old.status is distinct from 'utilizado') then
    insert into public.escalacoes (evento_id, user_id, equipe_id, equipe_nome, equipe_sigla, squad_nome, cargo, classe)
    select new.evento_id, p.id, e.id, e.nome, e.sigla, s.nome, m.cargo, (select c.nome from public.classes_jogo c where c.chave = p.classe_preferida)
    from public.profiles p left join public.equipe_membros m on m.user_id = p.id left join public.equipes e on e.id = m.equipe_id left join public.squads s on s.id = m.squad_id
    where p.id = new.cliente_id
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger ingressos_escalacao after insert or update on public.ingressos for each row execute function public.registrar_escalacao();
