-- Fila offline: lançamentos de baixa, objetivo e infração feitos sem internet
create or replace function public.offline_aplicar(p_id uuid, p_tipo text, p_args jsonb, p_quando timestamp with time zone)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_feito jsonb; a jsonb := coalesce(p_args, '{}'::jsonb); v_res jsonb; v_ing public.ingressos;
begin
  if v_uid is null then raise exception 'Entre na sua conta para enviar os dados.'; end if;
  select resultado into v_feito from public.offline_operacoes where id = p_id;
  if found then return v_feito; end if;
  begin
    if p_tipo = 'entrada' then
      v_res := public.portaria_entrada_em((a->>'evento')::uuid, (a->>'codigo')::uuid, p_quando);
    elsif p_tipo = 'receber' then
      select * into v_ing from public.ingressos where id = (a->>'ingresso')::uuid;
      if v_ing.status = 'aguardando_pagamento' then perform public.confirmar_pagamento(v_ing.id); end if;
      v_res := public.portaria_entrada_em(v_ing.evento_id, v_ing.codigo, p_quando);
    elsif p_tipo = 'saida' then
      perform public.portaria_saida((a->>'ingresso')::uuid, (a->>'saiu')::boolean); v_res := jsonb_build_object('ok', true);
    elsif p_tipo = 'venda_avulsa' then
      perform public.portaria_venda_avulsa((a->>'evento')::uuid, a->>'nome', nullif(a->>'telefone', ''), (a->>'forma')::public.forma_pagamento, true, nullif(a->>'lote', '')::uuid);
      v_res := jsonb_build_object('ok', true);
    elsif p_tipo = 'ocorrencia' then
      perform public.registrar_ocorrencia((a->>'evento')::uuid, a->>'tipo', a->>'gravidade', a->>'descricao', nullif(a->>'envolvidos', ''));
      v_res := jsonb_build_object('ok', true);
    elsif p_tipo = 'jogo_controle' then
      perform public.partida_controle_em((a->>'partida')::uuid, a->>'acao', p_quando); v_res := jsonb_build_object('ok', true);
    elsif p_tipo = 'jogo_registro' then
      perform public.partida_registrar_em((a->>'partida')::uuid, a->>'tipo', nullif(a->>'faccao', ''), nullif(a->>'acao_chave', ''), nullif(a->>'descricao', ''), nullif(a->>'gravidade', ''), nullif(a->>'foto', ''), p_quando);
      v_res := jsonb_build_object('ok', true);
    elsif p_tipo = 'jogo_lancar' then
      perform public.partida_lancar((a->>'partida')::uuid, a->>'tipo', nullif(a->>'faccao', ''), nullif(a->>'ingresso', '')::uuid, nullif(a->>'alvo', '')::uuid,
        nullif(a->>'objetivo', '')::integer, nullif(a->>'infracao', ''), coalesce(nullif(a->>'penalidade', '')::integer, 0), nullif(a->>'descricao', ''), nullif(a->>'gravidade', ''), nullif(a->>'foto', ''));
      v_res := jsonb_build_object('ok', true);
    elsif p_tipo = 'time' then
      perform public.definir_time((a->>'ingresso')::uuid, a->>'faccao'); v_res := jsonb_build_object('ok', true);
    else
      v_res := jsonb_build_object('ok', false, 'erro', 'Tipo de registro desconhecido.');
    end if;
  exception when others then
    v_res := jsonb_build_object('ok', false, 'erro', sqlerrm);
  end;
  insert into public.offline_operacoes (id, user_id, tipo, args, quando, resultado) values (p_id, v_uid, p_tipo, a, p_quando, v_res)
  on conflict (id) do nothing;
  return v_res;
end $function$;
