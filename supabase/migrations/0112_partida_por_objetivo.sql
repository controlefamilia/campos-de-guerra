-- Partida por objetivo: começa e segue até alguém cumprir o objetivo; cada objetivo cumprido fecha uma rodada.
-- Vence o time que cumprir o objetivo mais vezes. 'tempo' mantém a regra de sempre (placar por pontos no tempo previsto).
alter table public.partidas add column if not exists criterio text not null default 'tempo';
alter table public.partidas drop constraint if exists partidas_criterio_ck;
alter table public.partidas add constraint partidas_criterio_ck check (criterio in ('tempo', 'objetivo'));
