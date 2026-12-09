-- Etapa 1: segurança (reservas com prazo, comprovante, cancelamento registrado, aprovação de campos,
-- aceite de termos, histórico de ações) e financeiro (receitas e contas a pagar por campo)

-- ---------- Ingressos: prazo, comprovante e cancelamento registrado ----------
alter table public.ingressos
  add column expira_em timestamptz,
  add column comprovante_path text,
  add column cancelado_motivo text,
  add column cancelado_em timestamptz,
  add column cancelado_por uuid references public.profiles (id) on delete set null;
create index ingressos_cancelado_por_idx on public.ingressos (cancelado_por);

-- Reserva não paga e vencida deixa de ocupar vaga
create or replace function public.vagas_ocupadas(p_evento uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.ingressos
  where evento_id = p_evento and status <> 'cancelado'
    and not (status = 'aguardando_pagamento' and expira_em is not null and expira_em < now());
$$;

create or replace function public.comprar_ingresso(p_evento uuid, p_forma public.forma_pagamento) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare
  v_evento public.eventos;
  v_ing public.ingressos;
  v_pendentes int; v_total int;
begin
  if (select auth.uid()) is null then raise exception 'Faça login para comprar.'; end if;
  select * into v_evento from public.eventos where id = p_evento for update;
  if not found or v_evento.status <> 'publicado' then raise exception 'Evento indisponível.'; end if;
  if v_evento.data_inicio <= now() then raise exception 'Este evento já começou.'; end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = 'Reserva expirada sem pagamento', cancelado_em = now()
  where evento_id = p_evento and status = 'aguardando_pagamento' and expira_em < now();
  select count(*) filter (where status = 'aguardando_pagamento'), count(*) into v_pendentes, v_total
  from public.ingressos where evento_id = p_evento and cliente_id = (select auth.uid()) and status <> 'cancelado';
  if v_pendentes >= 1 then raise exception 'Você já tem uma reserva aguardando pagamento neste evento.'; end if;
  if v_total >= 4 then raise exception 'Limite de 4 ingressos por pessoa neste evento.'; end if;
  if public.vagas_ocupadas(p_evento) >= v_evento.vagas then raise exception 'Vagas esgotadas.'; end if;
  insert into public.ingressos (evento_id, cliente_id, forma_pagamento, valor_centavos, expira_em)
  values (p_evento, (select auth.uid()), p_forma, v_evento.preco_centavos,
          case when p_forma = 'pix' then least(now() + interval '24 hours', v_evento.data_inicio) else v_evento.data_inicio end)
  returning * into v_ing;
  return v_ing;
end $$;

create or replace function public.confirmar_pagamento(p_ingresso uuid) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos; v_vagas int;
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if not public.pode_receber(v_ing.evento_id) then raise exception 'Sem permissão para confirmar pagamentos neste evento.'; end if;
  if v_ing.status <> 'aguardando_pagamento' then raise exception 'Este ingresso não está aguardando pagamento.'; end if;
  if v_ing.expira_em is not null and v_ing.expira_em < now() then
    select vagas into v_vagas from public.eventos where id = v_ing.evento_id;
    if public.vagas_ocupadas(v_ing.evento_id) >= v_vagas then raise exception 'Reserva expirada e o evento já está lotado.'; end if;
  end if;
  update public.ingressos set status = 'pago', pago_em = now(), confirmado_por = (select auth.uid())
  where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;

drop function public.cancelar_ingresso(uuid);
create function public.cancelar_ingresso(p_ingresso uuid, p_motivo text default null) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos; v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if v_ing.status = 'cancelado' then raise exception 'Ingresso já cancelado.'; end if;
  if public.gerencia_evento(v_ing.evento_id) then
    if v_ing.status = 'utilizado' then raise exception 'Ingresso já utilizado.'; end if;
    if v_ing.status = 'pago' and v_motivo is null then raise exception 'Informe o motivo para cancelar um ingresso pago.'; end if;
  elsif v_ing.cliente_id = (select auth.uid()) then
    if v_ing.status <> 'aguardando_pagamento' then raise exception 'Só é possível cancelar antes do pagamento.'; end if;
    v_motivo := coalesce(v_motivo, 'Cancelado pelo cliente');
  else
    raise exception 'Sem permissão.';
  end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = v_motivo, cancelado_em = now(), cancelado_por = (select auth.uid())
  where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;

create function public.anexar_comprovante(p_ingresso uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_path not like (select auth.uid())::text || '/%' then raise exception 'Arquivo inválido.'; end if;
  update public.ingressos set comprovante_path = p_path
  where id = p_ingresso and cliente_id = (select auth.uid()) and status = 'aguardando_pagamento';
  if not found then raise exception 'Este ingresso não aceita comprovante.'; end if;
end $$;

create function public.pode_ver_comprovante(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ingressos i where i.comprovante_path = p_path and public.pode_receber(i.evento_id));
$$;

revoke execute on function public.cancelar_ingresso(uuid, text), public.anexar_comprovante(uuid, text), public.pode_ver_comprovante(text) from public, anon;
grant execute on function public.cancelar_ingresso(uuid, text), public.anexar_comprovante(uuid, text), public.pode_ver_comprovante(text) to authenticated;

-- Comprovantes: arquivos privados; só o dono e quem recebe pagamentos do evento enxergam
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
create policy comprovantes_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy comprovantes_select on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.pode_ver_comprovante(name)));

-- ---------- Campos: só aparecem no site depois de aprovados pelo Admin Master ----------
alter table public.campos add column aprovado boolean not null default false;
update public.campos set aprovado = true;

create function public.proteger_aprovacao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then new.aprovado := false; else new.aprovado := old.aprovado; end if;
  end if;
  return new;
end $$;
create trigger campos_proteger_aprovacao before insert or update on public.campos
for each row execute function public.proteger_aprovacao();

create function public.campo_publico(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campos where id = p_campo and ativo and aprovado);
$$;
revoke execute on function public.campo_publico(uuid), public.proteger_aprovacao() from public;
grant execute on function public.campo_publico(uuid) to anon, authenticated;

drop policy campos_select on public.campos;
create policy campos_select on public.campos for select to anon, authenticated
  using ((ativo and aprovado) or public.gerencia_campo(id));
drop policy eventos_select on public.eventos;
create policy eventos_select on public.eventos for select to anon, authenticated
  using ((status in ('publicado', 'encerrado') and public.campo_publico(campo_id)) or public.gerencia_campo(campo_id));

-- ---------- Aceite dos termos no cadastro ----------
alter table public.profiles add column aceite_termos_em timestamptz;
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nome, telefone, email, aceite_termos_em)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), new.raw_user_meta_data ->> 'telefone', new.email,
          case when (new.raw_user_meta_data ->> 'aceite_termos') = 'true' then now() end);
  return new;
end $$;

-- ---------- Financeiro: receitas avulsas (patrocínio etc.) e contas a pagar por campo ----------
create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos (id) on delete cascade,
  evento_id uuid references public.eventos (id) on delete set null,
  tipo text not null check (tipo in ('receita', 'despesa')),
  categoria text not null,
  descricao text not null,
  valor_centavos integer not null check (valor_centavos > 0),
  vencimento date,
  pago boolean not null default false,
  pago_em date,
  criado_por uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index lancamentos_campo_idx on public.lancamentos (campo_id);
create index lancamentos_evento_idx on public.lancamentos (evento_id);
create index lancamentos_criado_por_idx on public.lancamentos (criado_por);
revoke all on public.lancamentos from anon, authenticated;
grant select, insert, update, delete on public.lancamentos to authenticated;
alter table public.lancamentos enable row level security;
create policy lancamentos_select on public.lancamentos for select to authenticated using (public.gerencia_campo(campo_id));
create policy lancamentos_insert on public.lancamentos for insert to authenticated with check (public.gerencia_campo(campo_id));
create policy lancamentos_update on public.lancamentos for update to authenticated using (public.gerencia_campo(campo_id)) with check (public.gerencia_campo(campo_id));
create policy lancamentos_delete on public.lancamentos for delete to authenticated using (public.gerencia_campo(campo_id));

-- ---------- Histórico de ações (só o Admin Master lê) ----------
create table public.auditoria (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  quem uuid,
  acao text not null,
  tabela text not null,
  registro_id text,
  antes jsonb,
  depois jsonb
);
create index auditoria_quando_idx on public.auditoria (quando desc);
revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;
alter table public.auditoria enable row level security;
create policy auditoria_select on public.auditoria for select to authenticated using (public.is_admin());

create function public.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a jsonb; d jsonb; k text; da jsonb := '{}'; dd jsonb := '{}';
begin
  if tg_op = 'UPDATE' then
    a := to_jsonb(old); d := to_jsonb(new);
    for k in select jsonb_object_keys(d) loop
      if (a -> k) is distinct from (d -> k) then
        da := da || jsonb_build_object(k, a -> k); dd := dd || jsonb_build_object(k, d -> k);
      end if;
    end loop;
    if dd = '{}'::jsonb then return new; end if;
    insert into public.auditoria (quem, acao, tabela, registro_id, antes, depois)
    values ((select auth.uid()), 'alterou', tg_table_name, coalesce(d ->> 'id', d ->> 'evento_id', d ->> 'campo_id'), da, dd);
    return new;
  elsif tg_op = 'INSERT' then
    d := to_jsonb(new);
    insert into public.auditoria (quem, acao, tabela, registro_id, depois)
    values ((select auth.uid()), 'criou', tg_table_name, coalesce(d ->> 'id', d ->> 'evento_id', d ->> 'campo_id'), d);
    return new;
  else
    a := to_jsonb(old);
    insert into public.auditoria (quem, acao, tabela, registro_id, antes)
    values ((select auth.uid()), 'excluiu', tg_table_name, coalesce(a ->> 'id', a ->> 'evento_id', a ->> 'campo_id'), a);
    return old;
  end if;
end $$;
revoke execute on function public.auditar() from public, anon, authenticated;

create trigger auditar_profiles after update of papel on public.profiles for each row execute function public.auditar();
create trigger auditar_campos after insert or update or delete on public.campos for each row execute function public.auditar();
create trigger auditar_eventos after insert or update or delete on public.eventos for each row execute function public.auditar();
create trigger auditar_ingressos after update of status on public.ingressos for each row execute function public.auditar();
create trigger auditar_lancamentos after insert or update or delete on public.lancamentos for each row execute function public.auditar();
create trigger auditar_campo_gerentes after insert or delete on public.campo_gerentes for each row execute function public.auditar();
create trigger auditar_evento_colaboradores after insert or update or delete on public.evento_colaboradores for each row execute function public.auditar();
