-- Etapa 1: campo para iniciantes, limites de FPS por classe e mapa da missão (evento e partida).

-- Campo: aceita iniciante, aluga equipamento e limites de FPS por classe (medidos com BB de 0,20 g)
alter table public.campos
  add column if not exists aceita_iniciante boolean not null default false,
  add column if not exists aluga_equipamento boolean not null default false,
  add column if not exists limites_fps jsonb not null default '{}'::jsonb;
create or replace function public.limites_fps_validos(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object' and not exists (select 1 from jsonb_each(p) j
    where j.key not in ('cqb', 'aeg', 'dmr', 'sniper')
       or jsonb_typeof(j.value) <> 'number' or (j.value)::numeric < 100 or (j.value)::numeric > 800);
$$;
do $$ begin
  alter table public.campos add constraint campos_limites_fps_check check (public.limites_fps_validos(limites_fps));
exception when duplicate_object then null; end $$;

-- Mapa da missão: um no evento e, se o Comando quiser, um por partida
alter table public.eventos
  add column if not exists mapa_path text,
  add column if not exists mapa_legenda text;
do $$ begin
  alter table public.eventos add constraint eventos_mapa_legenda_check check (mapa_legenda is null or char_length(mapa_legenda) <= 500);
exception when duplicate_object then null; end $$;
alter table public.partidas add column if not exists mapa_path text;

-- Área privada das imagens dos mapas: pasta = id do evento
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mapas', 'mapas', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Quem vê o mapa: equipe do campo, Admin Master e quem tem ingresso pago (como titular ou comprador)
create or replace function public.pode_ver_mapa(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.eventos e where e.id = p_evento and (
    public.is_admin()
    or exists (select 1 from public.campo_gerentes g where g.campo_id = e.campo_id and g.user_id = auth.uid())
    or exists (select 1 from public.permissoes k where k.campo_id = e.campo_id and k.user_id = auth.uid())
    or exists (select 1 from public.evento_colaboradores c where c.evento_id = e.id and c.user_id = auth.uid())
    or exists (select 1 from public.ingressos i where i.evento_id = e.id and auth.uid() in (i.cliente_id, i.comprador_id) and i.status in ('pago', 'utilizado'))));
$$;

-- Quem envia ou troca o mapa: quem gerencia eventos do campo ou conduz o jogo
create or replace function public.pode_editar_mapa(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.eventos e where e.id = p_evento
    and (public.tem_permissao('eventos.gerenciar', e.campo_id) or public.pode_jogo(e.id, true)));
$$;

revoke all on function public.pode_ver_mapa(uuid) from public, anon;
revoke all on function public.pode_editar_mapa(uuid) from public, anon;
grant execute on function public.pode_ver_mapa(uuid) to authenticated;
grant execute on function public.pode_editar_mapa(uuid) to authenticated;

drop policy if exists mapas_ver on storage.objects;
drop policy if exists mapas_enviar on storage.objects;
drop policy if exists mapas_apagar on storage.objects;
create policy mapas_ver on storage.objects for select to authenticated using (
  bucket_id = 'mapas' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and public.pode_ver_mapa(((storage.foldername(name))[1])::uuid));
create policy mapas_enviar on storage.objects for insert to authenticated with check (
  bucket_id = 'mapas' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and public.pode_editar_mapa(((storage.foldername(name))[1])::uuid));
create policy mapas_apagar on storage.objects for delete to authenticated using (
  bucket_id = 'mapas' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and public.pode_editar_mapa(((storage.foldername(name))[1])::uuid));

-- Define ou tira o mapa do evento (p_partida nulo) ou de uma partida
create or replace function public.definir_mapa(p_evento uuid, p_partida uuid, p_path text, p_legenda text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.pode_editar_mapa(p_evento) then raise exception 'Sem permissão para alterar o mapa deste evento.'; end if;
  if p_path is not null and p_path not like p_evento::text || '/%' then raise exception 'Arquivo de mapa inválido.'; end if;
  if p_partida is null then
    update public.eventos set mapa_path = p_path, mapa_legenda = nullif(btrim(coalesce(p_legenda, '')), '') where id = p_evento;
  else
    update public.partidas set mapa_path = p_path where id = p_partida and evento_id = p_evento;
    if not found then raise exception 'Partida não encontrada neste evento.'; end if;
  end if;
  insert into public.auditoria (quem, acao, tabela, registro_id)
  values (auth.uid(), case when p_path is null then 'tirou o mapa da missão' else 'enviou o mapa da missão' end,
          case when p_partida is null then 'eventos' else 'partidas' end, coalesce(p_partida, p_evento));
end $$;
revoke all on function public.definir_mapa(uuid, uuid, text, text) from public, anon;
grant execute on function public.definir_mapa(uuid, uuid, text, text) to authenticated;
