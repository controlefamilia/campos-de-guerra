-- Até o gateway de pagamento: o jogador paga o Pix e manda o comprovante no WhatsApp do campo.
-- O site não recebe mais comprovante; a reserva Pix não vence sozinha em 24 horas: a equipe confirma ou cancela.

alter table public.campos add column if not exists whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,13}$');
comment on column public.campos.whatsapp is 'WhatsApp do campo para pagamentos, só números com DDI e DDD (ex.: 5534999990000)';

revoke execute on function public.anexar_comprovante(uuid, text) from authenticated;

create or replace function public.comprar_ingressos(p_evento uuid, p_forma public.forma_pagamento, p_participantes jsonb, p_lote uuid default null::uuid)
returns setof public.ingressos language plpgsql security definer set search_path to '' as $function$
declare
  v_uid uuid := (select auth.uid());
  v_ev public.eventos; v_lote public.lotes; v_ing public.ingressos;
  v_n int; v_pend int; v_total int; v_hold int; v_livre int; v_preco int; v_resta int;
  v_compra uuid := gen_random_uuid(); v_p jsonb; v_nome text; v_tel text;
begin
  if v_uid is null then raise exception 'Faça login para comprar.'; end if;
  if p_participantes is null or jsonb_typeof(p_participantes) <> 'array' then raise exception 'Informe os participantes.'; end if;
  v_n := jsonb_array_length(p_participantes);
  if v_n < 1 then raise exception 'Informe ao menos um participante.'; end if;
  select * into v_ev from public.eventos where id = p_evento for update;
  if not found or v_ev.status <> 'publicado' then raise exception 'Evento indisponível.'; end if;
  if v_ev.data_inicio <= now() then raise exception 'Este evento já começou.'; end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = 'Reserva expirada sem pagamento', cancelado_em = now()
  where evento_id = p_evento and status = 'aguardando_pagamento' and expira_em < now();
  perform public.processar_lista_espera(p_evento);
  select count(*) filter (where status = 'aguardando_pagamento'), count(*) into v_pend, v_total
  from public.ingressos where evento_id = p_evento and cliente_id = v_uid and status <> 'cancelado';
  if v_pend >= 1 then raise exception 'Você já tem uma reserva aguardando pagamento neste evento.'; end if;
  if v_total + v_n > v_ev.limite_por_pessoa then
    raise exception 'Limite de % ingressos por pessoa neste evento.', v_ev.limite_por_pessoa;
  end if;
  select quantidade into v_hold from public.lista_espera
  where evento_id = p_evento and cliente_id = v_uid and status = 'convocado' and expira_em >= now();
  if v_hold is null and exists (select 1 from public.lista_espera where evento_id = p_evento and status = 'aguardando') then
    raise exception 'Este evento tem lista de espera. Entre na lista para ser chamado na sua vez.';
  end if;
  v_livre := v_ev.vagas - public.vagas_ocupadas(p_evento) + coalesce(v_hold, 0);
  if v_livre <= 0 then raise exception 'Vagas esgotadas.'; end if;
  if v_livre < v_n then raise exception 'Só restam % vagas neste evento.', v_livre; end if;

  if exists (select 1 from public.lotes where evento_id = p_evento and ativo) then
    select l.* into v_lote from public.lotes l
    where l.evento_id = p_evento and l.ativo and (p_lote is null or l.id = p_lote)
      and (l.inicio_venda is null or l.inicio_venda <= now()) and (l.fim_venda is null or l.fim_venda > now())
      and (l.quantidade is null or public.lote_vendidos(l.id) < l.quantidade)
    order by l.ordem, l.created_at limit 1;
    if not found then raise exception 'Este lote não está à venda no momento.'; end if;
    if v_lote.quantidade is not null then
      v_resta := v_lote.quantidade - public.lote_vendidos(v_lote.id);
      if v_resta < v_n then raise exception 'Só restam % ingressos no lote %.', v_resta, v_lote.nome; end if;
    end if;
    v_preco := v_lote.preco_centavos;
  else
    if p_lote is not null then raise exception 'Lote não encontrado.'; end if;
    v_preco := v_ev.preco_centavos;
  end if;

  for v_p in select * from jsonb_array_elements(p_participantes) loop
    v_nome := nullif(trim(coalesce(v_p ->> 'nome', '')), '');
    v_tel := nullif(trim(coalesce(v_p ->> 'telefone', '')), '');
    if v_nome is null or length(v_nome) < 3 or length(v_nome) > 120 then raise exception 'Informe o nome completo de cada participante.'; end if;
    if v_tel is not null and length(v_tel) > 30 then raise exception 'Telefone inválido.'; end if;
    -- A reserva fica de pé até a equipe confirmar ou cancelar; só cai sozinha quando o evento começa
    insert into public.ingressos (evento_id, cliente_id, forma_pagamento, valor_centavos, expira_em, lote_id, compra_id, participante_nome, participante_telefone)
    values (p_evento, v_uid, p_forma, v_preco, v_ev.data_inicio, v_lote.id, v_compra, v_nome, v_tel)
    returning * into v_ing;
    return next v_ing;
  end loop;
  update public.lista_espera set status = 'atendido' where evento_id = p_evento and cliente_id = v_uid and status = 'convocado';
  return;
end $function$;
