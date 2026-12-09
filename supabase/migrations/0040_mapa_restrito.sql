-- Marcações e legenda do mapa saem das tabelas de eventos/partidas (que todo mundo lê)
-- e vão para uma tabela que só quem tem ingresso pago, a equipe e o admin conseguem ler.

create table if not exists public.mapas_missao (
  evento_id uuid not null references public.eventos (id) on delete cascade,
  partida_id uuid references public.partidas (id) on delete cascade,
  chave uuid generated always as (coalesce(partida_id, evento_id)) stored primary key,
  marcacoes jsonb not null default '[]'::jsonb check (public.marcacoes_validas(marcacoes)),
  legenda text check (char_length(legenda) <= 500),
  atualizado_em timestamptz not null default now()
);
create index if not exists mapas_missao_evento on public.mapas_missao (evento_id);
alter table public.mapas_missao enable row level security;
revoke all on public.mapas_missao from anon;
grant select on public.mapas_missao to authenticated;
drop policy if exists mapas_missao_ver on public.mapas_missao;
create policy mapas_missao_ver on public.mapas_missao for select to authenticated using (public.pode_ver_mapa(evento_id));

-- Copia o que já existe
insert into public.mapas_missao (evento_id, marcacoes, legenda)
select id, mapa_marcacoes, mapa_legenda from public.eventos
where mapa_marcacoes <> '[]'::jsonb or mapa_legenda is not null
on conflict (chave) do nothing;
insert into public.mapas_missao (evento_id, partida_id, marcacoes)
select evento_id, id, mapa_marcacoes from public.partidas where mapa_marcacoes <> '[]'::jsonb
on conflict (chave) do nothing;

alter table public.eventos drop column if exists mapa_marcacoes, drop column if exists mapa_legenda;
alter table public.partidas drop column if exists mapa_marcacoes;

create or replace function public.definir_marcacoes(p_evento uuid, p_partida uuid, p_marcacoes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pode_editar_mapa(p_evento) then raise exception 'Sem permissão para alterar o mapa deste evento.'; end if;
  if not public.marcacoes_validas(p_marcacoes) then raise exception 'Marcações inválidas.'; end if;
  if p_partida is not null and not exists (select 1 from public.partidas where id = p_partida and evento_id = p_evento) then
    raise exception 'Partida não encontrada neste evento.';
  end if;
  insert into public.mapas_missao (evento_id, partida_id, marcacoes) values (p_evento, p_partida, p_marcacoes)
  on conflict (chave) do update set marcacoes = excluded.marcacoes, atualizado_em = now();
  insert into public.auditoria (quem, acao, tabela, registro_id)
  values (auth.uid(), 'marcou o mapa da missão', case when p_partida is null then 'eventos' else 'partidas' end, coalesce(p_partida, p_evento));
end $$;

create or replace function public.definir_mapa(p_evento uuid, p_partida uuid, p_path text, p_legenda text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_antigo text;
begin
  if not public.pode_editar_mapa(p_evento) then raise exception 'Sem permissão para alterar o mapa deste evento.'; end if;
  if p_path is not null and p_path not like p_evento::text || '/%' then raise exception 'Arquivo de mapa inválido.'; end if;
  if p_partida is null then
    select mapa_path into v_antigo from public.eventos where id = p_evento;
    update public.eventos set mapa_path = p_path where id = p_evento;
    insert into public.mapas_missao (evento_id, legenda) values (p_evento, nullif(btrim(coalesce(p_legenda, '')), ''))
    on conflict (chave) do update set legenda = excluded.legenda, atualizado_em = now();
  else
    select mapa_path into v_antigo from public.partidas where id = p_partida and evento_id = p_evento;
    if not found then raise exception 'Partida não encontrada neste evento.'; end if;
    update public.partidas set mapa_path = p_path where id = p_partida;
  end if;
  -- Trocar ou tirar a imagem apaga as marcações da imagem anterior
  if v_antigo is distinct from p_path then
    update public.mapas_missao set marcacoes = '[]'::jsonb, atualizado_em = now() where chave = coalesce(p_partida, p_evento);
  end if;
  insert into public.auditoria (quem, acao, tabela, registro_id)
  values (auth.uid(), case when p_path is null then 'tirou o mapa da missão' else 'enviou o mapa da missão' end,
          case when p_partida is null then 'eventos' else 'partidas' end, coalesce(p_partida, p_evento));
end $$;
