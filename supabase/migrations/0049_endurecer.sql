-- 0049: endurecimento antes de crescer
-- 1) Funções de gatilho não são chamáveis pela API (o gatilho continua rodando normalmente).
revoke execute on function public.auditar(), public.config_marketing_carimbo(), public.eventos_ao_cancelar(), public.eventos_pontos_trg(), public.gatilho_avisos(), public.gatilho_xp(), public.handle_new_user(), public.handle_novo_campo(), public.invalidar_hall(), public.produtos_limites(), public.produtos_so_escolha(), public.proteger_aprovacao(), public.proteger_resultado(), public.registrar_escalacao(), public.travar_evento_fechado(), public.vendas_cupom_comissao(), public.vendas_rastreadas_comissao() from public, anon, authenticated;
-- 2) Ações só de quem está logado deixam de aceitar visitante anônimo.
revoke execute on function public.lojas_gerar_faturas(date) from public, anon;
-- 3) Regra de acesso que recalculava o usuário a cada linha.
alter policy parceiro_usuarios_ver on public.parceiro_usuarios using ((user_id = (select auth.uid())) or (select public.is_admin()));
-- 4) Índices nas ligações entre tabelas (consultas rápidas quando o volume crescer).
create index if not exists categorias_financeiras_campo_id_fk_idx on public.categorias_financeiras (campo_id);
create index if not exists permissoes_chave_fk_idx on public.permissoes (chave);
create index if not exists colaborador_funcoes_campo_id_fk_idx on public.colaborador_funcoes (campo_id);
create index if not exists colaborador_funcoes_definido_por_fk_idx on public.colaborador_funcoes (definido_por);
create index if not exists partidas_criada_por_fk_idx on public.partidas (criada_por);
create index if not exists partida_registros_evento_id_fk_idx on public.partida_registros (evento_id);
create index if not exists partida_registros_anulado_por_fk_idx on public.partida_registros (anulado_por);
create index if not exists partida_registros_registrado_por_fk_idx on public.partida_registros (registrado_por);
create index if not exists partida_destaques_evento_id_fk_idx on public.partida_destaques (evento_id);
create index if not exists partida_destaques_ingresso_id_fk_idx on public.partida_destaques (ingresso_id);
create index if not exists partida_destaques_indicado_por_fk_idx on public.partida_destaques (indicado_por);
create index if not exists plataforma_contratos_campo_id_fk_idx on public.plataforma_contratos (campo_id);
create index if not exists plataforma_contratos_parceiro_id_fk_idx on public.plataforma_contratos (parceiro_id);
create index if not exists plataforma_contratos_criado_por_fk_idx on public.plataforma_contratos (criado_por);
create index if not exists plataforma_cobrancas_criado_por_fk_idx on public.plataforma_cobrancas (criado_por);
create index if not exists chamados_aberto_por_fk_idx on public.chamados (aberto_por);
create index if not exists chamados_campo_id_fk_idx on public.chamados (campo_id);
create index if not exists chamados_respondido_por_fk_idx on public.chamados (respondido_por);
create index if not exists premios_parceiro_id_fk_idx on public.premios (parceiro_id);
create index if not exists anuncios_parceiro_id_fk_idx on public.anuncios (parceiro_id);
create index if not exists anuncios_criado_por_fk_idx on public.anuncios (criado_por);
create index if not exists pontos_extrato_evento_id_fk_idx on public.pontos_extrato (evento_id);
create index if not exists pontos_extrato_criado_por_fk_idx on public.pontos_extrato (criado_por);
create index if not exists resgates_pontos_premio_id_fk_idx on public.resgates_pontos (premio_id);
create index if not exists profiles_menor_conferido_por_fk_idx on public.profiles (menor_conferido_por);
create index if not exists dependente_documentos_dependente_id_fk_idx on public.dependente_documentos (dependente_id);
create index if not exists dependente_documentos_responsavel_id_fk_idx on public.dependente_documentos (responsavel_id);
create index if not exists config_marketing_atualizado_por_fk_idx on public.config_marketing (atualizado_por);
create index if not exists parceiros_plano_fk_idx on public.parceiros (plano);
create index if not exists parceiro_usuarios_user_id_fk_idx on public.parceiro_usuarios (user_id);
create index if not exists parceiro_usuarios_criado_por_fk_idx on public.parceiro_usuarios (criado_por);
create index if not exists loja_vendas_cupom_informado_por_fk_idx on public.loja_vendas_cupom (informado_por);
create index if not exists mapas_missao_partida_id_fk_idx on public.mapas_missao (partida_id);
create index if not exists integracao_estados_parceiro_id_fk_idx on public.integracao_estados (parceiro_id);
create index if not exists vitrine_cliques_produto_id_fk_idx on public.vitrine_cliques (produto_id);
create index if not exists vendas_rastreadas_clique_id_fk_idx on public.vendas_rastreadas (clique_id);
