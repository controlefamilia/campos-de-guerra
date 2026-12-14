-- Nova função de colaborador: Transmissor (abre a transmissão ao vivo no telão)
alter table public.colaborador_funcoes drop constraint if exists colaborador_funcoes_funcao_check;
alter table public.colaborador_funcoes add constraint colaborador_funcoes_funcao_check check (funcao = any (array['portaria', 'arbitro', 'suporte', 'transmissor']));
