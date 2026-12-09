-- Fase 8: destaques indicados por quem conduz o jogo (substituem K/D como reconhecimento individual).
create table if not exists public.partida_destaques (
  id uuid primary key default gen_random_uuid(),
  partida_id uuid not null references public.partidas(id) on delete cascade,
  evento_id uuid not null references public.eventos(id) on delete cascade,
  ingresso_id uuid not null references public.ingressos(id) on delete cascade,
  tipo text not null check (tipo in ('jogo', 'fair_play', 'objetivo')),
  motivo text check (motivo is null or char_length(motivo) <= 200),
  anulado boolean not null default false,
  indicado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (partida_id, ingresso_id, tipo)
);
alter table public.partida_destaques enable row level security;
revoke all on public.partida_destaques from anon;
grant select, insert, update on public.partida_destaques to authenticated;
create policy partida_destaques_select on public.partida_destaques for select to authenticated using (public.pode_jogo(evento_id, false));
create policy partida_destaques_insert on public.partida_destaques for insert to authenticated
  with check (public.pode_jogo(evento_id, true)
    and exists (select 1 from public.partidas p where p.id = partida_id and p.evento_id = partida_destaques.evento_id)
    and exists (select 1 from public.ingressos i where i.id = ingresso_id and i.evento_id = partida_destaques.evento_id and i.checkin_em is not null));
create policy partida_destaques_update on public.partida_destaques for update to authenticated using (public.pode_jogo(evento_id, true)) with check (public.pode_jogo(evento_id, true));
