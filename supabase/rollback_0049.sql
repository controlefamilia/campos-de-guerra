-- Desfaz a 0049 (só se precisar). Estado anterior anotado em 09/12/2026 21:37.
grant execute on function public.auditar(), public.config_marketing_carimbo(), public.eventos_ao_cancelar(), public.eventos_pontos_trg(), public.gatilho_avisos(), public.gatilho_xp(), public.handle_new_user(), public.handle_novo_campo(), public.invalidar_hall(), public.produtos_limites(), public.produtos_so_escolha(), public.proteger_aprovacao(), public.proteger_resultado(), public.registrar_escalacao(), public.travar_evento_fechado(), public.vendas_cupom_comissao(), public.vendas_rastreadas_comissao() to anon, authenticated;
grant execute on function public.lojas_gerar_faturas(date) to anon;
alter policy parceiro_usuarios_ver on public.parceiro_usuarios using ((user_id = auth.uid()) or is_admin());
-- Os índices novos (*_fk_idx) podem ficar: não mudam comportamento.
