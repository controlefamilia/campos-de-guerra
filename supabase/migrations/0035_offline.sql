-- Modo offline: o aparelho guarda as operações do dia do jogo e envia quando a conexão volta.
-- Cada operação tem um id criado no aparelho: reenviar a mesma operação nunca aplica duas vezes.

create table if not exists public.offline_operacoes (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  tipo text not null,
  args jsonb not null default '{}'::jsonb,
  quando timestamptz,
  recebido_em timestamptz not null default now(),
  resultado jsonb
);
create index if not exists offline_operacoes_user_idx on public.offline_operacoes (user_id, recebido_em desc);
alter table public.offline_operacoes enable row level security;
revoke all on public.offline_operacoes from anon;
grant select on public.offline_operacoes to authenticated;
create policy offline_operacoes_ver on public.offline_operacoes for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());

-- Horário informado pelo aparelho, limitado a agora e a no máximo 3 dias atrás
create or replace function public.horario_offline(p_quando timestamptz)
returns timestamptz language sql stable set search_path to '' as $$
  select least(now(), greatest(coalesce(p_quando, now()), now() - interval '3 days'));
$$;

-- Lista da portaria para guardar no aparelho
create or replace function public.portaria_lista_offline(p_evento uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.pode_ler_qr(p_evento) then raise exception 'Você não tem permissão de leitura de QR Code neste evento.'; end if;
  return jsonb_build_object('gerado_em', now(),
    'evento', (select jsonb_build_object('id', e.id, 'titulo', e.titulo, 'status', e.status, 'data_inicio', e.data_inicio, 'vagas', e.vagas, 'preco_centavos', e.preco_centavos) from public.eventos e where e.id = p_evento),
    'ingressos', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'codigo', i.codigo, 'participante', coalesce(i.participante_nome, p.nome), 'comprador', c.nome, 'telefone', coalesce(i.participante_telefone, p.telefone),
        'status', i.status, 'forma', i.forma_pagamento, 'valor_centavos', i.valor_centavos, 'checkin_em', i.checkin_em, 'checkout_em', i.checkout_em,
        'expirada', i.status = 'aguardando_pagamento' and i.expira_em is not null and i.expira_em < now(),
        'menor', p.responsavel_id is not null, 'responsavel', r.nome, 'parentesco', p.parentesco) order by coalesce(i.participante_nome, p.nome)), '[]'::jsonb)
      from public.ingressos i left join public.profiles p on p.id = i.cliente_id
      left join public.profiles c on c.id = coalesce(i.comprador_id, i.cliente_id)
      left join public.profiles r on r.id = p.responsavel_id
      where i.evento_id = p_evento and i.status <> 'cancelado'));
end $$;
revoke all on function public.portaria_lista_offline(uuid) from public, anon;
grant execute on function public.portaria_lista_offline(uuid) to authenticated;

-- Entrada registrada offline: vale a primeira; a repetida vira alerta
create or replace function public.portaria_entrada_em(p_evento uuid, p_codigo uuid, p_quando timestamptz)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_ing public.ingressos; v_ev public.eventos; v_q timestamptz := public.horario_offline(p_quando); v_nome text;
begin
  if not public.pode_ler_qr(p_evento) then raise exception 'Sem permissão de portaria neste evento.'; end if;
  select * into v_ing from public.ingressos where codigo = p_codigo for update;
  if not found or v_ing.evento_id <> p_evento then return jsonb_build_object('ok', false, 'erro', 'Ingresso não encontrado neste evento.'); end if;
  v_nome := coalesce(v_ing.participante_nome, (select nome from public.profiles where id = v_ing.cliente_id), 'Participante');
  select * into v_ev from public.eventos where id = p_evento;
  if v_ev.status = 'cancelado' then return jsonb_build_object('ok', false, 'erro', v_nome || ': evento cancelado, entrada não registrada.'); end if;
  if v_ing.status = 'pago' then
    update public.ingressos set status = 'utilizado', checkin_em = v_q, checkin_por = (select auth.uid()) where id = v_ing.id;
    return jsonb_build_object('ok', true);
  elsif v_ing.status = 'utilizado' then
    if v_ing.checkin_em is null or v_q < v_ing.checkin_em then update public.ingressos set checkin_em = v_q where id = v_ing.id; end if;
    return jsonb_build_object('ok', true, 'alerta', v_nome || ': entrada duplicada. O ingresso já tinha entrada registrada em outro aparelho; vale a primeira.');
  elsif v_ing.status = 'aguardando_pagamento' then
    return jsonb_build_object('ok', false, 'erro', v_nome || ': pagamento não confirmado, entrada não registrada.');
  end if;
  return jsonb_build_object('ok', false, 'erro', v_nome || ': ingresso cancelado, entrada não registrada.');
end $$;
revoke all on function public.portaria_entrada_em(uuid, uuid, timestamptz) from public, anon, authenticated;

-- Jogo ao vivo com o horário do aparelho
create or replace function public.partida_segundos_em(p public.partidas, p_quando timestamptz)
returns integer language sql stable set search_path to '' as $$
  select case when p.iniciada_em is null then 0 else greatest(0, floor(extract(epoch from (least(coalesce(p.encerrada_em, p.pausada_em, p_quando), p_quando) - p.iniciada_em)))::integer - p.segundos_pausados) end;
$$;

create or replace function public.partida_controle_em(p_partida uuid, p_acao text, p_quando timestamptz)
returns public.partidas language plpgsql security definer set search_path to '' as $$
declare v public.partidas; v_tipo text; v_q timestamptz := public.horario_offline(p_quando);
begin
  select * into v from public.partidas where id = p_partida for update;
  if not found then raise exception 'Partida não encontrada.'; end if;
  if not public.pode_jogo(v.evento_id, true) then raise exception 'Só quem conduz o jogo pode controlar o cronômetro.'; end if;
  if v.iniciada_em is not null and v_q < v.iniciada_em then v_q := greatest(v_q, coalesce(v.pausada_em, v.iniciada_em)); end if;
  if p_acao = 'iniciar' and v.status = 'preparada' then
    update public.partidas set status = 'em_andamento', iniciada_em = v_q where id = p_partida returning * into v; v_tipo := 'inicio';
  elsif p_acao = 'pausar' and v.status = 'em_andamento' then
    update public.partidas set status = 'pausada', pausada_em = v_q where id = p_partida returning * into v; v_tipo := 'pausa';
  elsif p_acao = 'retomar' and v.status = 'pausada' then
    update public.partidas set status = 'em_andamento', segundos_pausados = segundos_pausados + greatest(0, floor(extract(epoch from (v_q - pausada_em)))::integer), pausada_em = null where id = p_partida returning * into v; v_tipo := 'retomada';
  elsif p_acao = 'encerrar' and v.status in ('em_andamento', 'pausada') then
    update public.partidas set status = 'encerrada', encerrada_em = coalesce(pausada_em, v_q), pausada_em = null where id = p_partida returning * into v; v_tipo := 'fim';
  else
    raise exception 'Esta ação não vale para a situação atual da partida.';
  end if;
  insert into public.partida_registros (partida_id, evento_id, tipo, segundo, em) values (v.id, v.evento_id, v_tipo, public.partida_segundos_em(v, v_q), v_q);
  return v;
end $$;

create or replace function public.partida_controle(p_partida uuid, p_acao text)
returns public.partidas language sql security definer set search_path to '' as $$
  select public.partida_controle_em(p_partida, p_acao, now());
$$;

create or replace function public.partida_registrar_em(p_partida uuid, p_tipo text, p_faccao text, p_acao_chave text, p_descricao text, p_gravidade text, p_foto text, p_quando timestamptz)
returns public.partida_registros language plpgsql security definer set search_path to '' as $$
declare v public.partidas; r public.partida_registros; v_acao jsonb; v_pontos integer := 0; v_rotulo text; v_q timestamptz := public.horario_offline(p_quando);
begin
  select * into v from public.partidas where id = p_partida;
  if not found then raise exception 'Partida não encontrada.'; end if;
  if p_tipo not in ('ponto', 'ocorrencia', 'nota') then raise exception 'Tipo de registro inválido.'; end if;
  if not public.pode_jogo(v.evento_id, p_tipo = 'ponto') then raise exception 'Seu login não pode fazer este registro.'; end if;
  if p_tipo = 'ponto' then
    if v.status = 'preparada' then raise exception 'Inicie a partida antes de pontuar.'; end if;
    if v.status = 'encerrada' and v_q > v.encerrada_em then raise exception 'A partida já foi encerrada.'; end if;
    if p_faccao is null or not (p_faccao = any (v.faccoes)) then raise exception 'Escolha a facção.'; end if;
    select a into v_acao from jsonb_array_elements(v.acoes) a where a->>'chave' = p_acao_chave limit 1;
    if v_acao is null then raise exception 'Ação não prevista nas regras desta partida.'; end if;
    v_pontos := (v_acao->>'pontos')::integer; v_rotulo := v_acao->>'rotulo';
  elsif coalesce(btrim(p_descricao), '') = '' and p_foto is null then
    raise exception 'Escreva o que aconteceu ou anexe uma foto.';
  end if;
  if p_foto is not null and split_part(p_foto, '/', 1) <> v.evento_id::text then raise exception 'Foto fora da pasta do evento.'; end if;
  insert into public.partida_registros (partida_id, evento_id, tipo, faccao, acao_chave, acao_rotulo, pontos, descricao, gravidade, foto_path, segundo, em)
  values (v.id, v.evento_id, p_tipo, p_faccao, p_acao_chave, v_rotulo, v_pontos, nullif(btrim(p_descricao), ''), case when p_tipo = 'ocorrencia' then coalesce(p_gravidade, 'leve') end, p_foto, public.partida_segundos_em(v, v_q), v_q)
  returning * into r;
  return r;
end $$;

create or replace function public.partida_registrar(p_partida uuid, p_tipo text, p_faccao text default null, p_acao_chave text default null, p_descricao text default null, p_gravidade text default null, p_foto text default null)
returns public.partida_registros language sql security definer set search_path to '' as $$
  select public.partida_registrar_em(p_partida, p_tipo, p_faccao, p_acao_chave, p_descricao, p_gravidade, p_foto, now());
$$;

revoke all on function public.partida_controle_em(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.partida_registrar_em(uuid, text, text, text, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.partida_segundos_em(public.partidas, timestamptz) from public, anon;

-- Porta única do envio offline. Cada operação é aplicada uma vez; o resultado fica guardado para reenvios.
create or replace function public.offline_aplicar(p_id uuid, p_tipo text, p_args jsonb, p_quando timestamptz)
returns jsonb language plpgsql security definer set search_path to '' as $$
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
    else
      v_res := jsonb_build_object('ok', false, 'erro', 'Tipo de registro desconhecido.');
    end if;
  exception when others then
    v_res := jsonb_build_object('ok', false, 'erro', sqlerrm);
  end;
  insert into public.offline_operacoes (id, user_id, tipo, args, quando, resultado) values (p_id, v_uid, p_tipo, a, p_quando, v_res)
  on conflict (id) do nothing;
  return v_res;
end $$;
revoke all on function public.offline_aplicar(uuid, text, jsonb, timestamptz) from public, anon;
grant execute on function public.offline_aplicar(uuid, text, jsonb, timestamptz) to authenticated;
