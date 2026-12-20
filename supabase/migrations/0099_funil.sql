-- Funil do Admin: do visitante ao pagamento (jogador) e de quem abre Planos à assinatura paga (dono de campo)
create or replace function public.admin_funil(p_dias int default 30)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare d int := least(greatest(coalesce(p_dias, 30), 1), 365); desde timestamptz;
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master vê o funil.'; end if;
  desde := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - make_interval(days => d - 1);
  return jsonb_build_object(
    'jogador', jsonb_build_array(
      jsonb_build_object('etapa', 'Visitaram o site', 'n', (select count(distinct sessao) from public.acessos where area = 'site' and criado_em >= desde)),
      jsonb_build_object('etapa', 'Abriram um jogo', 'n', (select count(distinct sessao) from public.acessos where area = 'site' and criado_em >= desde and rota in ('evento', 'jogoPorNome'))),
      jsonb_build_object('etapa', 'Criaram conta', 'n', (select count(*) from public.profiles where created_at >= desde)),
      jsonb_build_object('etapa', 'Reservaram vaga', 'n', (select count(distinct coalesce(comprador_id, cliente_id)) from public.ingressos where not avulso and created_at >= desde)),
      jsonb_build_object('etapa', 'Pagaram', 'n', (select count(distinct coalesce(comprador_id, cliente_id)) from public.ingressos where not avulso and created_at >= desde and pago_em is not null))),
    'dono', jsonb_build_array(
      jsonb_build_object('etapa', 'Abriram Planos', 'n', (select count(distinct sessao) from public.acessos where criado_em >= desde and pagina like '/planos%')),
      jsonb_build_object('etapa', 'Abriram a tela de assinar', 'n', (select count(distinct sessao) from public.acessos where criado_em >= desde and pagina like '/assinar%')),
      jsonb_build_object('etapa', 'Pediram contato', 'n', (select count(*) from public.interessados where tipo = 'formulario' and criado_em >= desde)),
      jsonb_build_object('etapa', 'Geraram a cobrança', 'n', (select count(*) from public.assinaturas where plano_codigo <> 'usuario_extra' and created_at >= desde)),
      jsonb_build_object('etapa', 'Pagaram', 'n', (select count(*) from public.assinaturas where plano_codigo <> 'usuario_extra' and created_at >= desde and status = 'ativa')))
  );
end $$;
revoke all on function public.admin_funil(int) from public;
grant execute on function public.admin_funil(int) to authenticated;
