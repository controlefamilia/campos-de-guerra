-- Marcações em cima do mapa da missão: bases, objetivos, área segura, retorno, perigo, rotas e áreas.
-- Coordenadas de 0 a 1 em relação à imagem, para valerem em qualquer tamanho de tela.

alter table public.eventos add column if not exists mapa_marcacoes jsonb not null default '[]'::jsonb;
alter table public.partidas add column if not exists mapa_marcacoes jsonb not null default '[]'::jsonb;

create or replace function public.marcacoes_validas(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare m jsonb; pt jsonb; v numeric;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 150 then return false; end if;
  for m in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(m) <> 'object' then return false; end if;
    if m->>'t' = 'marca' then
      if coalesce(m->>'tipo', '') not in ('base_a', 'base_b', 'objetivo', 'seguro', 'retorno', 'perigo', 'ponto') then return false; end if;
      if char_length(coalesce(m->>'rotulo', '')) > 40 then return false; end if;
      for v in select unnest(array[(m->>'x')::numeric, (m->>'y')::numeric]) loop
        if v is null or v < 0 or v > 1 then return false; end if;
      end loop;
    elsif m->>'t' in ('rota', 'area') then
      if coalesce(m->>'tipo', '') not in ('a', 'b', 'neutra', 'seguro', 'perigo', 'objetivo') then return false; end if;
      if char_length(coalesce(m->>'rotulo', '')) > 40 then return false; end if;
      if jsonb_typeof(m->'pts') <> 'array' or jsonb_array_length(m->'pts') < 2 or jsonb_array_length(m->'pts') > 80 then return false; end if;
      for pt in select * from jsonb_array_elements(m->'pts') loop
        if jsonb_typeof(pt) <> 'array' or jsonb_array_length(pt) <> 2 then return false; end if;
        if (pt->>0)::numeric not between 0 and 1 or (pt->>1)::numeric not between 0 and 1 then return false; end if;
      end loop;
    else
      return false;
    end if;
  end loop;
  return true;
exception when others then return false;
end $$;

do $$ begin
  alter table public.eventos add constraint eventos_mapa_marcacoes_check check (public.marcacoes_validas(mapa_marcacoes));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.partidas add constraint partidas_mapa_marcacoes_check check (public.marcacoes_validas(mapa_marcacoes));
exception when duplicate_object then null; end $$;

create or replace function public.definir_marcacoes(p_evento uuid, p_partida uuid, p_marcacoes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pode_editar_mapa(p_evento) then raise exception 'Sem permissão para alterar o mapa deste evento.'; end if;
  if not public.marcacoes_validas(p_marcacoes) then raise exception 'Marcações inválidas.'; end if;
  if p_partida is null then
    update public.eventos set mapa_marcacoes = p_marcacoes where id = p_evento;
  else
    update public.partidas set mapa_marcacoes = p_marcacoes where id = p_partida and evento_id = p_evento;
    if not found then raise exception 'Partida não encontrada neste evento.'; end if;
  end if;
  insert into public.auditoria (quem, acao, tabela, registro_id)
  values (auth.uid(), 'marcou o mapa da missão', case when p_partida is null then 'eventos' else 'partidas' end, coalesce(p_partida, p_evento));
end $$;
revoke all on function public.definir_marcacoes(uuid, uuid, jsonb) from public, anon;
grant execute on function public.definir_marcacoes(uuid, uuid, jsonb) to authenticated;

-- Ao trocar ou tirar a imagem do mapa, as marcações antigas deixam de valer
create or replace function public.definir_mapa(p_evento uuid, p_partida uuid, p_path text, p_legenda text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.pode_editar_mapa(p_evento) then raise exception 'Sem permissão para alterar o mapa deste evento.'; end if;
  if p_path is not null and p_path not like p_evento::text || '/%' then raise exception 'Arquivo de mapa inválido.'; end if;
  if p_partida is null then
    update public.eventos set mapa_marcacoes = case when mapa_path is distinct from p_path then '[]'::jsonb else mapa_marcacoes end,
      mapa_path = p_path, mapa_legenda = nullif(btrim(coalesce(p_legenda, '')), '') where id = p_evento;
  else
    update public.partidas set mapa_marcacoes = case when mapa_path is distinct from p_path then '[]'::jsonb else mapa_marcacoes end,
      mapa_path = p_path where id = p_partida and evento_id = p_evento;
    if not found then raise exception 'Partida não encontrada neste evento.'; end if;
  end if;
  insert into public.auditoria (quem, acao, tabela, registro_id)
  values (auth.uid(), case when p_path is null then 'tirou o mapa da missão' else 'enviou o mapa da missão' end,
          case when p_partida is null then 'eventos' else 'partidas' end, coalesce(p_partida, p_evento));
end $$;
