-- posicoes_ao_vivo tinha chave (evento_id, ingresso_id) com FK para eventos e ingressos: a API passou a enxergar
-- uma segunda ligação ingressos <-> eventos e quebrou as consultas "ingressos com evento". O ingresso já pertence ao jogo
-- (e apaga as posições em cascata), então a FK direta para eventos sai.
alter table public.posicoes_ao_vivo drop constraint if exists posicoes_ao_vivo_evento_id_fkey;
notify pgrst, 'reload schema';
