-- Cancelar um evento passa a valer para os ingressos:
--   reservas não pagas são canceladas (o jogador recebe o aviso de ingresso cancelado);
--   ingressos pagos ficam aguardando o reembolso registrado pelo campo (Estornar) e o jogador é avisado;
--   a lista de espera é encerrada e avisada;
--   a portaria recusa o QR Code de evento cancelado.

create or replace function public.eventos_ao_cancelar()
returns trigger language plpgsql security definer set search_path to '' as $$
declare u record;
begin
  if new.status = 'cancelado' and old.status is distinct from 'cancelado' then
    update public.ingressos
      set status = 'cancelado', cancelado_motivo = 'Evento cancelado pelo organizador', cancelado_em = now(), cancelado_por = (select auth.uid())
    where evento_id = new.id and status = 'aguardando_pagamento';

    for u in
      select cliente_id, count(*) as n, sum(valor_centavos) as total from public.ingressos
      where evento_id = new.id and status in ('pago', 'utilizado') and cliente_id is not null
      group by cliente_id
    loop
      perform public.notificar(u.cliente_id, 'ingresso', 'Evento cancelado',
        new.titulo || ' foi cancelado pelo organizador. O valor pago (R$ ' || replace(to_char(u.total / 100.0, 'FM9999990.00'), '.', ',') ||
        ') será devolvido pelo campo. Você recebe outro aviso quando a devolução for registrada.', '#/ingressos');
    end loop;

    for u in select cliente_id from public.lista_espera where evento_id = new.id and status in ('aguardando', 'convocado') loop
      perform public.notificar(u.cliente_id, 'evento', 'Evento cancelado', new.titulo || ' foi cancelado pelo organizador. Sua inscrição na lista de espera foi encerrada.', '#/evento/' || new.id);
    end loop;
    update public.lista_espera set status = 'expirado' where evento_id = new.id and status in ('aguardando', 'convocado');
  end if;
  return new;
end $$;
revoke all on function public.eventos_ao_cancelar() from public, anon, authenticated;

drop trigger if exists eventos_ao_cancelar on public.eventos;
create trigger eventos_ao_cancelar after update of status on public.eventos for each row execute function public.eventos_ao_cancelar();

-- Portaria: QR de evento cancelado ou ainda em rascunho não libera entrada
create or replace function public.validar_ingresso(p_evento uuid, p_codigo uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_ing public.ingressos; v_base jsonb; v_status public.evento_status;
begin
  if not public.pode_ler_qr(p_evento) then raise exception 'Você não tem permissão de leitura de QR Code neste evento.'; end if;
  select * into v_ing from public.ingressos where codigo = p_codigo for update;
  if not found then return jsonb_build_object('resultado', 'invalido'); end if;
  if v_ing.evento_id <> p_evento then return jsonb_build_object('resultado', 'outro_evento'); end if;
  v_base := jsonb_build_object('ingresso_id', v_ing.id, 'forma_pagamento', v_ing.forma_pagamento, 'valor_centavos', v_ing.valor_centavos,
    'participante', v_ing.participante_nome, 'checkout_em', v_ing.checkout_em,
    'cliente', coalesce(v_ing.participante_nome, (select p.nome from public.profiles p where p.id = v_ing.cliente_id)),
    'comprador', (select p.nome from public.profiles p where p.id = v_ing.cliente_id));
  select status into v_status from public.eventos where id = p_evento;
  if v_status = 'cancelado' then return v_base || jsonb_build_object('resultado', 'evento_cancelado'); end if;
  if v_status = 'rascunho' then return v_base || jsonb_build_object('resultado', 'evento_indisponivel'); end if;
  if v_ing.status = 'pago' then
    update public.ingressos set status = 'utilizado', checkin_em = now(), checkin_por = (select auth.uid()) where id = v_ing.id;
    return v_base || jsonb_build_object('resultado', 'liberado');
  elsif v_ing.status = 'utilizado' then
    return v_base || jsonb_build_object('resultado', 'ja_utilizado', 'checkin_em', v_ing.checkin_em);
  elsif v_ing.status = 'aguardando_pagamento' then
    return v_base || jsonb_build_object('resultado', 'aguardando_pagamento');
  else
    return v_base || jsonb_build_object('resultado', 'cancelado');
  end if;
end $$;

-- Pagamento não pode ser confirmado em evento cancelado
create or replace function public.confirmar_pagamento(p_ingresso uuid)
returns public.ingressos language plpgsql security definer set search_path to '' as $$
declare v_ing public.ingressos; v_vagas int;
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if not public.pode_receber(v_ing.evento_id) then raise exception 'Sem permissão para confirmar pagamentos neste evento.'; end if;
  if v_ing.status <> 'aguardando_pagamento' then raise exception 'Este ingresso não está aguardando pagamento.'; end if;
  if (select status from public.eventos where id = v_ing.evento_id) = 'cancelado' then raise exception 'Este evento foi cancelado.'; end if;
  if v_ing.expira_em is not null and v_ing.expira_em < now() then
    select vagas into v_vagas from public.eventos where id = v_ing.evento_id;
    if public.vagas_ocupadas(v_ing.evento_id) >= v_vagas then raise exception 'Reserva expirada e o evento já está lotado.'; end if;
  end if;
  update public.ingressos set status = 'pago', pago_em = now(), confirmado_por = (select auth.uid())
  where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;
