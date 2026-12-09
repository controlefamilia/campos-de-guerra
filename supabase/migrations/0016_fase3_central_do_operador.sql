-- Fase 3 (parte 1): Central do Operador, perfil público com privacidade por padrão, busca, seguir, bloquear, denúncia, moderação e LGPD.
alter table public.profiles
  add column nickname text check (nickname is null or nickname ~ '^[A-Za-z0-9_.-]{3,20}$'),
  add column avatar_path text, add column banner_path text,
  add column bio text check (bio is null or length(bio) <= 300),
  add column cidade text, add column uf text check (uf is null or length(uf) = 2),
  add column classe_preferida text,
  add column perfil_publico boolean not null default false,
  add column mostrar_foto boolean not null default true,
  add column mostrar_equipe boolean not null default true,
  add column mostrar_cidade boolean not null default false,
  add column mostrar_estatisticas boolean not null default true,
  add column perfil_suspenso boolean not null default false;
create unique index profiles_nickname_idx on public.profiles (lower(nickname));

create table public.classes_jogo (chave text primary key, nome text not null, descricao text, ordem integer not null default 0, ativo boolean not null default true);
alter table public.classes_jogo enable row level security;
create policy classes_select on public.classes_jogo for select using (true);
revoke all on public.classes_jogo from anon, authenticated;
grant select on public.classes_jogo to anon, authenticated;
insert into public.classes_jogo (chave, nome, descricao, ordem) values
  ('assalto', 'Assalto', null, 1), ('fuzileiro', 'Fuzileiro / Rifleman', null, 2), ('suporte', 'Suporte', null, 3),
  ('medico', 'Médico', 'Reanimações simuladas, conforme a regra do evento', 4), ('engenheiro', 'Engenheiro', 'Objetivos simulados', 5),
  ('dmr', 'DMR / Atirador designado', null, 6), ('sniper', 'Sniper', null, 7), ('reconhecimento', 'Reconhecimento', null, 8),
  ('comunicacoes', 'Comunicações', null, 9), ('logistica', 'Logística', null, 10);

create table public.seguidores (
  seguidor_id uuid not null references public.profiles(id) on delete cascade,
  alvo_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (seguidor_id, alvo_id), check (seguidor_id <> alvo_id));
create index seguidores_alvo_idx on public.seguidores (alvo_id);
create table public.bloqueios (
  user_id uuid not null references public.profiles(id) on delete cascade,
  bloqueado_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, bloqueado_id), check (user_id <> bloqueado_id));
create index bloqueios_bloqueado_idx on public.bloqueios (bloqueado_id);
create table public.denuncias (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid references public.profiles(id) on delete set null,
  alvo_id uuid not null references public.profiles(id) on delete cascade,
  motivo text not null check (motivo in ('foto', 'nickname', 'assedio', 'fraude', 'outro')),
  detalhes text check (detalhes is null or length(detalhes) <= 1000),
  status text not null default 'aberta' check (status in ('aberta', 'procedente', 'improcedente')),
  decisao text, created_at timestamptz not null default now(), resolvida_em timestamptz,
  resolvida_por uuid references public.profiles(id) on delete set null);
create index denuncias_alvo_idx on public.denuncias (alvo_id);
create index denuncias_autor_idx on public.denuncias (autor_id);
create index denuncias_resolvida_por_idx on public.denuncias (resolvida_por);
create table public.solicitacoes_lgpd (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tipo text not null default 'exclusao' check (tipo in ('exclusao')),
  motivo text check (motivo is null or length(motivo) <= 1000),
  status text not null default 'aberta' check (status in ('aberta', 'atendida', 'recusada', 'cancelada')),
  resposta text, created_at timestamptz not null default now(), resolvida_em timestamptz);
create index solicitacoes_lgpd_user_idx on public.solicitacoes_lgpd (user_id);
alter table public.seguidores enable row level security;
alter table public.bloqueios enable row level security;
alter table public.denuncias enable row level security;
alter table public.solicitacoes_lgpd enable row level security;
create policy seguidores_select on public.seguidores for select to authenticated using (seguidor_id = (select auth.uid()));
create policy bloqueios_select on public.bloqueios for select to authenticated using (user_id = (select auth.uid()));
create policy denuncias_select on public.denuncias for select to authenticated using (autor_id = (select auth.uid()) or public.is_admin());
create policy lgpd_select on public.solicitacoes_lgpd for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
revoke all on public.seguidores, public.bloqueios, public.denuncias, public.solicitacoes_lgpd from anon, authenticated;
grant select on public.seguidores, public.bloqueios, public.denuncias, public.solicitacoes_lgpd to authenticated;
create trigger auditar_denuncias after insert or update on public.denuncias for each row execute function public.auditar();
create trigger auditar_lgpd after insert or update on public.solicitacoes_lgpd for each row execute function public.auditar();

create or replace function public.pode_gerir_midia(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_tipo text := split_part(p_nome, '/', 1); v_id uuid;
begin
  begin v_id := split_part(p_nome, '/', 2)::uuid; exception when others then return false; end;
  if v_tipo = 'campos' then return public.tem_permissao('campo.editar', v_id);
  elsif v_tipo = 'eventos' then return public.tem_permissao('eventos.gerenciar', public.campo_do_evento(v_id));
  elsif v_tipo = 'perfis' then return v_id = (select auth.uid());
  end if;
  return false;
end $$;

create or replace function public.salvar_perfil(p jsonb) returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_row public.profiles; v_nick text := nullif(trim(coalesce(p ->> 'nickname', '')), '');
  v_classe text := nullif(p ->> 'classe_preferida', ''); v_pub boolean := coalesce((p ->> 'perfil_publico')::boolean, false);
  caminho text; k text;
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  if v_nick is not null and v_nick !~ '^[A-Za-z0-9_.-]{3,20}$' then raise exception 'O nickname deve ter de 3 a 20 caracteres: letras sem acento, números, ponto, traço ou sublinhado.'; end if;
  if v_nick is not null and exists (select 1 from public.profiles where lower(nickname) = lower(v_nick) and id <> v_uid) then raise exception 'Este nickname já está em uso.'; end if;
  if v_pub and v_nick is null then raise exception 'Escolha um nickname para ter perfil público.'; end if;
  if v_classe is not null and not exists (select 1 from public.classes_jogo where chave = v_classe and ativo) then raise exception 'Classe inválida.'; end if;
  foreach k in array array['avatar_path', 'banner_path'] loop
    caminho := nullif(p ->> k, '');
    if caminho is not null and caminho not like 'perfis/' || v_uid || '/%' then raise exception 'Imagem inválida.'; end if;
  end loop;
  update public.profiles set nickname = v_nick, bio = nullif(trim(coalesce(p ->> 'bio', '')), ''), cidade = nullif(trim(coalesce(p ->> 'cidade', '')), ''),
    uf = nullif(upper(trim(coalesce(p ->> 'uf', ''))), ''), classe_preferida = v_classe,
    avatar_path = case when p ? 'avatar_path' then nullif(p ->> 'avatar_path', '') else avatar_path end,
    banner_path = case when p ? 'banner_path' then nullif(p ->> 'banner_path', '') else banner_path end,
    perfil_publico = v_pub, mostrar_foto = coalesce((p ->> 'mostrar_foto')::boolean, true), mostrar_equipe = coalesce((p ->> 'mostrar_equipe')::boolean, true),
    mostrar_cidade = coalesce((p ->> 'mostrar_cidade')::boolean, false), mostrar_estatisticas = coalesce((p ->> 'mostrar_estatisticas')::boolean, true)
  where id = v_uid returning * into v_row;
  return v_row;
end $$;
revoke all on function public.salvar_perfil(jsonb) from public, anon;
grant execute on function public.salvar_perfil(jsonb) to authenticated;

-- Estatísticas oficiais disponíveis hoje: presenças com entrada registrada. K/D e XP chegam com as súmulas (Fases 4 e 5).
create or replace function public.estatisticas_operador(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('jogos', count(*), 'campos', count(distinct e.campo_id), 'primeiro_jogo', min(i.checkin_em),
    'ultimo_jogo', max(i.checkin_em), 'modalidades', coalesce(jsonb_agg(distinct e.modalidade) filter (where e.modalidade is not null), '[]'::jsonb))
  from public.ingressos i join public.eventos e on e.id = i.evento_id
  where i.cliente_id = p_user and i.status = 'utilizado' and i.checkin_em is not null;
$$;
revoke all on function public.estatisticas_operador(uuid) from public, anon, authenticated;

create or replace function public.cartao_operador(p public.profiles, p_completo boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'nickname', p.nickname, 'avatar_path', case when p.mostrar_foto then p.avatar_path end,
    'classe', (select c.nome from public.classes_jogo c where c.chave = p.classe_preferida),
    'cidade', case when p.mostrar_cidade then p.cidade end, 'uf', case when p.mostrar_cidade then p.uf end)
  || case when p_completo then jsonb_build_object('banner_path', case when p.mostrar_foto then p.banner_path end, 'bio', p.bio, 'desde', p.created_at,
       'seguidores', (select count(*) from public.seguidores s where s.alvo_id = p.id),
       'estatisticas', case when p.mostrar_estatisticas then public.estatisticas_operador(p.id) end,
       'sigo', exists (select 1 from public.seguidores s where s.alvo_id = p.id and s.seguidor_id = (select auth.uid())),
       'bloqueei', exists (select 1 from public.bloqueios b where b.bloqueado_id = p.id and b.user_id = (select auth.uid())),
       'sou_eu', p.id = (select auth.uid())) else '{}'::jsonb end;
$$;
revoke all on function public.cartao_operador(public.profiles, boolean) from public, anon, authenticated;

create or replace function public.perfil_publico(p_nickname text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.cartao_operador(p, true) from public.profiles p
  where lower(p.nickname) = lower(trim(p_nickname))
    and ((p.perfil_publico and not p.perfil_suspenso) or p.id = (select auth.uid()))
    and not exists (select 1 from public.bloqueios b where b.user_id = p.id and b.bloqueado_id = (select auth.uid()));
$$;
grant execute on function public.perfil_publico(text) to anon, authenticated;

create or replace function public.buscar_operadores(p_termo text default '', p_uf text default null, p_classe text default null, p_limite integer default 30, p_pagina integer default 0)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select public.cartao_operador(p, false) from public.profiles p
  where p.perfil_publico and not p.perfil_suspenso and p.nickname is not null
    and (coalesce(trim(p_termo), '') = '' or p.nickname ilike '%' || replace(replace(trim(p_termo), '%', ''), '_', '\_') || '%')
    and (p_uf is null or (p.mostrar_cidade and p.uf = upper(p_uf)))
    and (p_classe is null or p.classe_preferida = p_classe)
    and not exists (select 1 from public.bloqueios b where b.user_id = p.id and b.bloqueado_id = (select auth.uid()))
  order by lower(p.nickname) limit least(greatest(p_limite, 1), 50) offset greatest(p_pagina, 0) * least(greatest(p_limite, 1), 50);
$$;
grant execute on function public.buscar_operadores(text, text, text, integer, integer) to anon, authenticated;

create or replace function public.nicknames_publicos() returns setof text
language sql stable security definer set search_path = '' as $$
  select nickname from public.profiles where perfil_publico and not perfil_suspenso and nickname is not null order by created_at limit 5000;
$$;
grant execute on function public.nicknames_publicos() to anon, authenticated;

create or replace function public.seguir_operador(p_alvo uuid, p_seguir boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  if not p_seguir then update public.seguidores set created_at = created_at where false; perform 1;
    execute 'delete from public.seguidores where seguidor_id = $1 and alvo_id = $2' using v_uid, p_alvo; return; end if;
  if p_alvo = v_uid then raise exception 'Você não pode seguir o próprio perfil.'; end if;
  if not exists (select 1 from public.profiles where id = p_alvo and perfil_publico and not perfil_suspenso) then raise exception 'Perfil indisponível.'; end if;
  if exists (select 1 from public.bloqueios where (user_id = p_alvo and bloqueado_id = v_uid) or (user_id = v_uid and bloqueado_id = p_alvo)) then raise exception 'Perfil indisponível.'; end if;
  if (select count(*) from public.seguidores where seguidor_id = v_uid) >= 500 then raise exception 'Limite de perfis seguidos atingido.'; end if;
  insert into public.seguidores (seguidor_id, alvo_id) values (v_uid, p_alvo) on conflict do nothing;
end $$;
revoke all on function public.seguir_operador(uuid, boolean) from public, anon;
grant execute on function public.seguir_operador(uuid, boolean) to authenticated;

create or replace function public.bloquear_operador(p_alvo uuid, p_bloquear boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  if p_alvo = v_uid then raise exception 'Ação inválida.'; end if;
  if p_bloquear then
    insert into public.bloqueios (user_id, bloqueado_id) values (v_uid, p_alvo) on conflict do nothing;
    execute 'delete from public.seguidores where (seguidor_id = $1 and alvo_id = $2) or (seguidor_id = $2 and alvo_id = $1)' using v_uid, p_alvo;
  else
    execute 'delete from public.bloqueios where user_id = $1 and bloqueado_id = $2' using v_uid, p_alvo;
  end if;
end $$;
revoke all on function public.bloquear_operador(uuid, boolean) from public, anon;
grant execute on function public.bloquear_operador(uuid, boolean) to authenticated;

create or replace function public.denunciar_operador(p_alvo uuid, p_motivo text, p_detalhes text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Faça login para denunciar.'; end if;
  if p_alvo = v_uid then raise exception 'Ação inválida.'; end if;
  if (select count(*) from public.denuncias where autor_id = v_uid and created_at > now() - interval '1 day') >= 5 then raise exception 'Limite de denúncias por dia atingido.'; end if;
  if exists (select 1 from public.denuncias where autor_id = v_uid and alvo_id = p_alvo and status = 'aberta') then raise exception 'Você já tem uma denúncia em análise sobre este perfil.'; end if;
  insert into public.denuncias (autor_id, alvo_id, motivo, detalhes) values (v_uid, p_alvo, p_motivo, nullif(trim(coalesce(p_detalhes, '')), ''));
end $$;
revoke all on function public.denunciar_operador(uuid, text, text) from public, anon;
grant execute on function public.denunciar_operador(uuid, text, text) to authenticated;

create or replace function public.denuncias_abertas() returns table (id uuid, created_at timestamptz, motivo text, detalhes text, status text, decisao text, alvo_id uuid, alvo_nickname text, alvo_avatar text, alvo_suspenso boolean, autor text)
language sql stable security definer set search_path = '' as $$
  select d.id, d.created_at, d.motivo, d.detalhes, d.status, d.decisao, a.id, a.nickname, a.avatar_path, a.perfil_suspenso, coalesce(u.nickname, u.nome)
  from public.denuncias d join public.profiles a on a.id = d.alvo_id left join public.profiles u on u.id = d.autor_id
  where public.is_admin() order by (d.status = 'aberta') desc, d.created_at desc limit 200;
$$;
revoke all on function public.denuncias_abertas() from public, anon;
grant execute on function public.denuncias_abertas() to authenticated;

create or replace function public.moderar_denuncia(p_denuncia uuid, p_procedente boolean, p_acao text, p_decisao text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_alvo uuid;
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master modera denúncias.'; end if;
  if nullif(trim(coalesce(p_decisao, '')), '') is null then raise exception 'Escreva a decisão.'; end if;
  if p_acao not in ('nenhuma', 'remover_foto', 'remover_nickname', 'suspender_perfil') then raise exception 'Ação inválida.'; end if;
  update public.denuncias set status = case when p_procedente then 'procedente' else 'improcedente' end, decisao = trim(p_decisao), resolvida_em = now(), resolvida_por = (select auth.uid())
  where id = p_denuncia returning alvo_id into v_alvo;
  if v_alvo is null then raise exception 'Denúncia não encontrada.'; end if;
  if p_acao = 'remover_foto' then update public.profiles set avatar_path = null, banner_path = null where id = v_alvo;
  elsif p_acao = 'remover_nickname' then update public.profiles set nickname = null, perfil_publico = false where id = v_alvo;
  elsif p_acao = 'suspender_perfil' then update public.profiles set perfil_suspenso = true where id = v_alvo; end if;
end $$;
revoke all on function public.moderar_denuncia(uuid, boolean, text, text) from public, anon;
grant execute on function public.moderar_denuncia(uuid, boolean, text, text) to authenticated;

create or replace function public.reativar_perfil(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master.'; end if;
  update public.profiles set perfil_suspenso = false where id = p_user;
end $$;
revoke all on function public.reativar_perfil(uuid) from public, anon;
grant execute on function public.reativar_perfil(uuid) to authenticated;

create or replace function public.pedir_exclusao_conta(p_motivo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  if exists (select 1 from public.solicitacoes_lgpd where user_id = v_uid and status = 'aberta') then raise exception 'Você já tem um pedido de exclusão em análise.'; end if;
  insert into public.solicitacoes_lgpd (user_id, motivo) values (v_uid, nullif(trim(coalesce(p_motivo, '')), ''));
  update public.profiles set perfil_publico = false where id = v_uid;
end $$;
revoke all on function public.pedir_exclusao_conta(text) from public, anon;
grant execute on function public.pedir_exclusao_conta(text) to authenticated;

create or replace function public.responder_lgpd(p_id uuid, p_status text, p_resposta text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master.'; end if;
  if p_status not in ('atendida', 'recusada') then raise exception 'Situação inválida.'; end if;
  update public.solicitacoes_lgpd set status = p_status, resposta = nullif(trim(coalesce(p_resposta, '')), ''), resolvida_em = now() where id = p_id and status = 'aberta';
  if not found then raise exception 'Pedido não encontrado ou já respondido.'; end if;
end $$;
revoke all on function public.responder_lgpd(uuid, text, text) from public, anon;
grant execute on function public.responder_lgpd(uuid, text, text) to authenticated;

create or replace function public.pedidos_lgpd() returns table (id uuid, created_at timestamptz, nome text, email text, motivo text, status text, resposta text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, p.nome, p.email, s.motivo, s.status, s.resposta from public.solicitacoes_lgpd s join public.profiles p on p.id = s.user_id
  where public.is_admin() order by (s.status = 'aberta') desc, s.created_at desc limit 200;
$$;
revoke all on function public.pedidos_lgpd() from public, anon;
grant execute on function public.pedidos_lgpd() to authenticated;

create or replace function public.exportar_meus_dados() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('gerado_em', now(),
    'conta', (select to_jsonb(p) - 'precisa_trocar_senha' from public.profiles p where p.id = u.id),
    'ingressos', (select coalesce(jsonb_agg(to_jsonb(i) - 'codigo' order by i.created_at), '[]'::jsonb) from public.ingressos i where i.cliente_id = u.id),
    'lista_de_espera', (select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) from public.lista_espera l where l.cliente_id = u.id),
    'favoritos', (select coalesce(jsonb_agg(to_jsonb(f)), '[]'::jsonb) from public.favoritos f where f.user_id = u.id),
    'avaliacoes', (select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) from public.avaliacoes a where a.user_id = u.id),
    'seguindo', (select coalesce(jsonb_agg(s.alvo_id), '[]'::jsonb) from public.seguidores s where s.seguidor_id = u.id),
    'bloqueios', (select coalesce(jsonb_agg(b.bloqueado_id), '[]'::jsonb) from public.bloqueios b where b.user_id = u.id),
    'denuncias_feitas', (select coalesce(jsonb_agg(to_jsonb(d) - 'decisao' - 'resolvida_por'), '[]'::jsonb) from public.denuncias d where d.autor_id = u.id),
    'pedidos_lgpd', (select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.solicitacoes_lgpd s where s.user_id = u.id))
  from (select (select auth.uid()) as id) u where u.id is not null;
$$;
revoke all on function public.exportar_meus_dados() from public, anon;
grant execute on function public.exportar_meus_dados() to authenticated;

create or replace function public.seguindo() returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select public.cartao_operador(p, false) from public.seguidores s join public.profiles p on p.id = s.alvo_id
  where s.seguidor_id = (select auth.uid()) and p.perfil_publico and not p.perfil_suspenso order by lower(p.nickname);
$$;
revoke all on function public.seguindo() from public, anon;
grant execute on function public.seguindo() to authenticated;
