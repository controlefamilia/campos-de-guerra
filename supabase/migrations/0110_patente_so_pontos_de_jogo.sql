-- Patente conta só pontos de jogo (presença, vitórias, pontos de jogo, objetivos, fair play, destaque, campeonato, XP antigo e ajustes de jogo).
-- Compras pelo site e bônus valem só para o saldo de trocas.
create or replace function public.xp_total(p_user uuid) returns integer language sql stable security definer set search_path to '' as $$
  select coalesce(sum(pontos) filter (where libera_em <= now() and motivo in ('jogo', 'destaque', 'competicao', 'xp_antigo', 'ajuste')), 0)::integer
  from public.pontos_extrato where user_id = p_user;
$$;
