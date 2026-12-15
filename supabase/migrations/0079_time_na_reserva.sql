-- Escolha de time online já na reserva: quem reservou escolhe o time antes do pagamento ser confirmado.
-- Reserva aguardando pagamento ocupa a vaga do time (aparece em amarelo); paga aparece em branco; cancelada sai do time.

create or replace function public.escolher_time(p_ingresso uuid, p_time uuid)
returns public.ingressos language plpgsql security definer set search_path = '' as $$
declare v public.ingressos; e public.eventos; t public.jogo_times; v_ocup int; v_num int;
begin
  select * into v from public.ingressos where id = p_ingresso for update;
  if not found or v.cliente_id is distinct from (select auth.uid()) then raise exception 'Ingresso não encontrado.'; end if;
  if v.status not in ('aguardando_pagamento', 'pago', 'utilizado') then raise exception 'Este ingresso foi cancelado.'; end if;
  select * into e from public.eventos where id = v.evento_id;
  if e.escolha_time <> 'online' then raise exception 'Neste jogo os times são montados pela equipe do campo.'; end if;
  if e.data_inicio <= now() then raise exception 'O jogo já começou; fale com a equipe do campo para trocar de time.'; end if;
  select * into t from public.jogo_times where id = p_time and evento_id = v.evento_id for update;
  if not found then raise exception 'Time não encontrado neste jogo.'; end if;
  if v.jogo_faccao = t.nome then return v; end if;
  select count(*) into v_ocup from public.ingressos where evento_id = v.evento_id and jogo_faccao = t.nome and status in ('aguardando_pagamento', 'pago', 'utilizado');
  if t.vagas is not null and v_ocup >= t.vagas then raise exception 'O time % já está completo.', t.nome; end if;
  select coalesce(max(jogo_numero), 0) + 1 into v_num from public.ingressos where evento_id = v.evento_id;
  update public.ingressos set jogo_faccao = t.nome, jogo_numero = coalesce(jogo_numero, v_num) where id = p_ingresso returning * into v;
  return v;
end $$;

-- Ocupação do time conta reservas e pagos
create or replace function public.times_do_jogo(p_evento uuid)
returns table(id uuid, nome text, cor text, vagas integer, ordem integer, ocupadas integer)
language sql stable security definer set search_path = '' as $$
  select t.id, t.nome, t.cor, t.vagas, t.ordem,
    (select count(*)::int from public.ingressos i where i.evento_id = t.evento_id and i.jogo_faccao = t.nome and i.status in ('aguardando_pagamento', 'pago', 'utilizado'))
  from public.jogo_times t where t.evento_id = p_evento order by t.ordem, t.nome;
$$;

-- Quem está em cada time (nome curto e #número), com a situação: pago (branco) ou reservado (amarelo)
create or replace function public.membros_dos_times(p_evento uuid)
returns table(ingresso_id uuid, time_nome text, nome text, codigo integer, pago boolean, meu boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.jogo_faccao,
    coalesce(nullif(p.nickname, ''), split_part(coalesce(nullif(i.participante_nome, ''), p.nome, 'Operador'), ' ', 1)),
    p.codigo, i.status in ('pago', 'utilizado'), i.cliente_id = (select auth.uid()) or i.comprador_id = (select auth.uid())
  from public.ingressos i left join public.profiles p on p.id = i.cliente_id
  where i.evento_id = p_evento and i.jogo_faccao is not null and i.status in ('aguardando_pagamento', 'pago', 'utilizado')
    and (select auth.uid()) is not null
  order by i.jogo_faccao, (i.status in ('pago', 'utilizado')) desc, i.jogo_numero;
$$;
revoke all on function public.membros_dos_times(uuid) from public, anon;
grant execute on function public.membros_dos_times(uuid) to authenticated;

-- Árbitro/Comando: vaga do time também conta reservas
do $$
declare corpo text;
begin
  corpo := pg_get_functiondef('public.definir_time(uuid, text)'::regprocedure);
  corpo := replace(corpo, 'and jogo_faccao = t.nome and status in (''pago'', ''utilizado'') and id <> p_ingresso',
                          'and jogo_faccao = t.nome and status in (''aguardando_pagamento'', ''pago'', ''utilizado'') and id <> p_ingresso');
  execute corpo;
end $$;

-- Ingresso cancelado sai do time
create or replace function public.tirar_do_time_ao_cancelar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'cancelado' and old.status is distinct from 'cancelado' then new.jogo_faccao := null; end if;
  return new;
end $$;
drop trigger if exists ingressos_cancelado_sai_do_time on public.ingressos;
create trigger ingressos_cancelado_sai_do_time before update of status on public.ingressos
  for each row execute function public.tirar_do_time_ao_cancelar();
update public.ingressos set jogo_faccao = null where status = 'cancelado' and jogo_faccao is not null;
