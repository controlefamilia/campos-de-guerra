-- Ingresso chega no site, no app e no e-mail: reserva feita (aviso + e-mail) e pagamento confirmado (aviso + e-mail com QR Code),
-- seja Pix automático, Pix confirmado à mão, dinheiro na portaria ou venda direta.
alter table public.ingressos add column if not exists email_enviado_em timestamptz;
alter table public.ingressos add column if not exists email_reserva_em timestamptz;
-- O que já existia não recebe e-mail retroativo
update public.ingressos set email_enviado_em = now() where status = 'pago' and email_enviado_em is null;
update public.ingressos set email_reserva_em = now() where email_reserva_em is null;

insert into public.config_privada (chave, valor)
  values ('segredo_interno', md5(random()::text || clock_timestamp()::text) || md5(random()::text || txid_current()::text))
  on conflict (chave) do nothing;

create or replace function public.disparar_email_ingresso() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_seg text; v_tipo text; v_titulo text;
begin
  if new.status = 'pago' and new.email_enviado_em is null and (tg_op = 'INSERT' or old.status is distinct from 'pago') then v_tipo := 'pago';
  elsif tg_op = 'INSERT' and new.status = 'aguardando_pagamento' and new.email_reserva_em is null then v_tipo := 'reserva';
  else return new; end if;
  if v_tipo = 'reserva' and new.cliente_id is not null then
    select titulo into v_titulo from public.eventos where id = new.evento_id;
    perform public.notificar(new.cliente_id, 'ingresso', 'Reserva feita', 'Sua vaga em ' || v_titulo || ' está reservada. Quando o pagamento for confirmado, o QR Code aparece em Meus ingressos.', '#/ingressos');
  end if;
  if coalesce(new.comprador_id, new.cliente_id) is null then return new; end if;
  select valor into v_url from public.config_privada where chave = 'url_funcoes';
  select valor into v_seg from public.config_privada where chave = 'segredo_interno';
  if v_url is null or v_seg is null then return new; end if;
  perform net.http_post(url := v_url || '/asaas-campo/interno',
    body := jsonb_build_object('tipo', v_tipo, 'chave', coalesce(new.compra_id, new.id)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-segredo', v_seg), timeout_milliseconds := 8000);
  return new;
exception when others then return new; -- o ingresso nunca deixa de ser gravado por causa do e-mail
end $$;
revoke all on function public.disparar_email_ingresso() from public, anon, authenticated;
drop trigger if exists ingressos_email on public.ingressos;
create trigger ingressos_email after insert or update of status on public.ingressos for each row execute function public.disparar_email_ingresso();
