-- Ingresso sempre de um operador cadastrado; menores de idade vinculados a um responsável; portaria só no dia do evento.

------------------------------------------------------------------------------------------------
-- 1) Quem comprou x quem joga. cliente_id passa a ser sempre o operador que joga (QR, XP, pontos);
--    comprador_id é quem pagou. Venda avulsa da portaria continua sem cadastro (cliente_id nulo).
------------------------------------------------------------------------------------------------
alter table public.ingressos add column if not exists comprador_id uuid references public.profiles(id) on delete set null;
update public.ingressos set comprador_id = cliente_id where comprador_id is null and cliente_id is not null;
create index if not exists ingressos_comprador_idx on public.ingressos (comprador_id);

drop policy if exists ingressos_select on public.ingressos;
create policy ingressos_select on public.ingressos for select to authenticated
  using (cliente_id = (select auth.uid()) or comprador_id = (select auth.uid()) or public.tem_permissao('ingressos.ver', public.campo_do_evento(evento_id)));

------------------------------------------------------------------------------------------------
-- 2) Menores de idade: conta criada pelo responsável (pai, mãe ou responsável legal)
------------------------------------------------------------------------------------------------
alter table public.profiles
  add column if not exists responsavel_id uuid references public.profiles(id) on delete restrict,
  add column if not exists parentesco text check (parentesco is null or parentesco in ('pai', 'mae', 'responsavel_legal')),
  add column if not exists menor_status text check (menor_status is null or menor_status in ('pendente', 'aprovado', 'recusado')),
  add column if not exists menor_motivo text check (menor_motivo is null or char_length(menor_motivo) <= 300),
  add column if not exists menor_conferido_por uuid references public.profiles(id) on delete set null,
  add column if not exists menor_conferido_em timestamptz,
  add column if not exists login_liberado boolean not null default true,
  add column if not exists usuario text unique check (usuario is null or usuario ~ '^[a-z0-9._]{4,20}$');
create index if not exists profiles_responsavel_idx on public.profiles (responsavel_id);

create table if not exists public.dependente_documentos (
  id uuid primary key default gen_random_uuid(),
  dependente_id uuid not null references public.profiles(id) on delete cascade,
  responsavel_id uuid not null references public.profiles(id) on delete cascade,
  frente_path text not null,
  verso_path text,
  consentimento_em timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.dependente_documentos enable row level security;
revoke all on public.dependente_documentos from anon;
grant select on public.dependente_documentos to authenticated;
create policy dependente_documentos_ver on public.dependente_documentos for select to authenticated
  using (responsavel_id = (select auth.uid()) or public.is_admin());

-- Fotos dos documentos: pasta privada por responsável; só o responsável e o Admin Master abrem
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy documentos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy documentos_ver on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin()));

-- Motivo pelo qual um operador não pode receber ingresso (nulo = pode)
create or replace function public.operador_impedido(p_user uuid)
returns text language sql stable security definer set search_path to '' as $$
  select case
    when p.id is null then 'Operador não encontrado.'
    when p.perfil_suspenso then 'Este operador está suspenso.'
    when p.responsavel_id is not null and coalesce(p.menor_status, 'pendente') <> 'aprovado' then 'Os documentos deste menor ainda não foram aprovados pela plataforma.'
    when p.responsavel_id is not null and not p.login_liberado then 'O responsável ainda não liberou a conta deste menor.'
  end
  from (select 1) x left join public.profiles p on p.id = p_user;
$$;
revoke all on function public.operador_impedido(uuid) from public, anon, authenticated;

-- Busca exata por nickname ou e-mail, para comprar ingresso para outro operador
create or replace function public.buscar_operador_compra(p_termo text)
returns table (id uuid, nome text, nickname text, menor boolean, impedimento text)
language plpgsql stable security definer set search_path to '' as $$
declare t text := lower(btrim(coalesce(p_termo, '')));
begin
  if (select auth.uid()) is null then raise exception 'Entre na sua conta.'; end if;
  if char_length(t) < 3 then return; end if;
  return query
    select p.id, p.nome, p.nickname, p.responsavel_id is not null,
      coalesce(public.operador_impedido(p.id), case when p.responsavel_id is not null and p.responsavel_id <> (select auth.uid()) then 'Ingresso de menor só pode ser comprado pelo responsável dele.' end)
    from public.profiles p
    where (lower(p.nickname) = t or lower(p.email) = t or lower(p.usuario) = t) and p.papel = 'cliente'
    limit 1;
end $$;
revoke all on function public.buscar_operador_compra(text) from public, anon;
grant execute on function public.buscar_operador_compra(text) to authenticated;

-- Compra: um ingresso por operador cadastrado. Quem compra paga; cada operador recebe o próprio QR, XP e pontos.
create or replace function public.comprar_ingressos(p_evento uuid, p_forma public.forma_pagamento, p_titulares uuid[], p_lote uuid default null)
returns setof public.ingressos language plpgsql security definer set search_path to '' as $function$
declare
  v_uid uuid := (select auth.uid());
  v_ev public.eventos; v_lote public.lotes; v_ing public.ingressos; v_eu public.profiles; v_tit public.profiles;
  v_n int; v_pend int; v_total int; v_hold int; v_livre int; v_preco int; v_resta int; v_motivo text;
  v_compra uuid := gen_random_uuid(); v_t uuid;
begin
  if v_uid is null then raise exception 'Faça login para comprar.'; end if;
  select * into v_eu from public.profiles where id = v_uid;
  if v_eu.responsavel_id is not null then raise exception 'Ingresso de menor é comprado pelo responsável dele.'; end if;
  if v_eu.perfil_suspenso then raise exception 'Sua conta está suspensa.'; end if;
  if p_titulares is null or cardinality(p_titulares) < 1 then raise exception 'Escolha ao menos um operador.'; end if;
  if cardinality(p_titulares) <> (select count(distinct x) from unnest(p_titulares) x) then raise exception 'O mesmo operador aparece duas vezes.'; end if;
  v_n := cardinality(p_titulares);
  select * into v_ev from public.eventos where id = p_evento for update;
  if not found or v_ev.status <> 'publicado' then raise exception 'Evento indisponível.'; end if;
  if v_ev.data_inicio <= now() then raise exception 'Este evento já começou.'; end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = 'Reserva expirada sem pagamento', cancelado_em = now()
  where evento_id = p_evento and status = 'aguardando_pagamento' and expira_em < now();
  perform public.processar_lista_espera(p_evento);
  select count(*) filter (where status = 'aguardando_pagamento'), count(*) into v_pend, v_total
  from public.ingressos where evento_id = p_evento and comprador_id = v_uid and status <> 'cancelado';
  if v_pend >= 1 then raise exception 'Você já tem uma reserva aguardando pagamento neste evento.'; end if;
  if v_total + v_n > v_ev.limite_por_pessoa then raise exception 'Limite de % ingressos por pessoa neste evento.', v_ev.limite_por_pessoa; end if;
  foreach v_t in array p_titulares loop
    select * into v_tit from public.profiles where id = v_t;
    if not found or v_tit.papel <> 'cliente' and v_t <> v_uid then raise exception 'Operador não encontrado.'; end if;
    v_motivo := public.operador_impedido(v_t);
    if v_motivo is not null then raise exception '%: %', v_tit.nome, v_motivo; end if;
    if v_tit.responsavel_id is not null and v_tit.responsavel_id <> v_uid then raise exception '%: ingresso de menor só pode ser comprado pelo responsável dele.', v_tit.nome; end if;
    if exists (select 1 from public.ingressos where evento_id = p_evento and cliente_id = v_t and status <> 'cancelado') then
      raise exception '% já tem ingresso neste evento.', v_tit.nome; end if;
  end loop;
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

  foreach v_t in array p_titulares loop
    select * into v_tit from public.profiles where id = v_t;
    insert into public.ingressos (evento_id, cliente_id, comprador_id, forma_pagamento, valor_centavos, expira_em, lote_id, compra_id, participante_nome, participante_telefone)
    values (p_evento, v_t, v_uid, p_forma, v_preco, v_ev.data_inicio, v_lote.id, v_compra, v_tit.nome, v_tit.telefone)
    returning * into v_ing;
    return next v_ing;
  end loop;
  update public.lista_espera set status = 'atendido' where evento_id = p_evento and cliente_id = v_uid and status = 'convocado';
  return;
end $function$;
revoke all on function public.comprar_ingressos(uuid, public.forma_pagamento, uuid[], uuid) from public, anon;
grant execute on function public.comprar_ingressos(uuid, public.forma_pagamento, uuid[], uuid) to authenticated;
-- A compra com nome digitado deixa de existir
revoke execute on function public.comprar_ingressos(uuid, public.forma_pagamento, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.renomear_participante(uuid, text, text) from public, anon, authenticated;

-- Passar o ingresso para outro operador cadastrado (antes do evento)
create or replace function public.transferir_ingresso(p_ingresso uuid, p_titular uuid)
returns public.ingressos language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid()); v_ing public.ingressos; v_tit public.profiles; v_motivo text;
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found or coalesce(v_ing.comprador_id, v_ing.cliente_id) <> v_uid then raise exception 'Só quem comprou pode passar o ingresso para outro operador.'; end if;
  if v_ing.status not in ('aguardando_pagamento', 'pago') then raise exception 'Este ingresso não pode mais ser alterado.'; end if;
  if (select data_inicio from public.eventos where id = v_ing.evento_id) <= now() then raise exception 'O evento já começou.'; end if;
  select * into v_tit from public.profiles where id = p_titular;
  if not found or (v_tit.papel <> 'cliente' and p_titular <> v_uid) then raise exception 'Operador não encontrado.'; end if;
  v_motivo := public.operador_impedido(p_titular);
  if v_motivo is not null then raise exception '%', v_motivo; end if;
  if v_tit.responsavel_id is not null and v_tit.responsavel_id <> v_uid then raise exception 'Ingresso de menor só pode ser comprado pelo responsável dele.'; end if;
  if exists (select 1 from public.ingressos where evento_id = v_ing.evento_id and cliente_id = p_titular and status <> 'cancelado' and id <> p_ingresso) then
    raise exception '% já tem ingresso neste evento.', v_tit.nome; end if;
  update public.ingressos set cliente_id = p_titular, participante_nome = v_tit.nome, participante_telefone = v_tit.telefone, classe = null
  where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;
revoke all on function public.transferir_ingresso(uuid, uuid) from public, anon;
grant execute on function public.transferir_ingresso(uuid, uuid) to authenticated;

-- Cancelar reserva não paga: quem comprou ou o próprio operador
create or replace function public.cancelar_ingresso(p_ingresso uuid, p_motivo text default null)
returns public.ingressos language plpgsql security definer set search_path to '' as $function$
declare v_ing public.ingressos; v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if v_ing.status = 'cancelado' then raise exception 'Ingresso já cancelado.'; end if;
  if public.tem_permissao('ingressos.cancelar', public.campo_do_evento(v_ing.evento_id)) then
    if v_ing.status in ('pago', 'utilizado') then raise exception 'Ingresso já pago: use o estorno para cancelar e registrar o valor devolvido.'; end if;
  elsif (select auth.uid()) in (v_ing.cliente_id, v_ing.comprador_id) then
    if v_ing.status <> 'aguardando_pagamento' then raise exception 'Só é possível cancelar antes do pagamento.'; end if;
    v_motivo := coalesce(v_motivo, 'Cancelado pelo cliente');
  else
    raise exception 'Sem permissão.';
  end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = v_motivo, cancelado_em = now(), cancelado_por = (select auth.uid())
  where id = p_ingresso returning * into v_ing;
  perform public.processar_lista_espera(v_ing.evento_id);
  return v_ing;
end $function$;

------------------------------------------------------------------------------------------------
-- 3) Portaria: entrada só a partir de 12 horas antes do início; dados do menor; código curto
------------------------------------------------------------------------------------------------
create or replace function public.validar_ingresso(p_evento uuid, p_codigo uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_ing public.ingressos; v_base jsonb; v_ev public.eventos; v_tit public.profiles;
begin
  if not public.pode_ler_qr(p_evento) then raise exception 'Você não tem permissão de leitura de QR Code neste evento.'; end if;
  select * into v_ing from public.ingressos where codigo = p_codigo for update;
  if not found then return jsonb_build_object('resultado', 'invalido'); end if;
  if v_ing.evento_id <> p_evento then return jsonb_build_object('resultado', 'outro_evento'); end if;
  select * into v_tit from public.profiles where id = v_ing.cliente_id;
  v_base := jsonb_build_object('ingresso_id', v_ing.id, 'forma_pagamento', v_ing.forma_pagamento, 'valor_centavos', v_ing.valor_centavos,
    'participante', v_ing.participante_nome, 'checkout_em', v_ing.checkout_em,
    'cliente', coalesce(v_ing.participante_nome, v_tit.nome),
    'comprador', (select p.nome from public.profiles p where p.id = coalesce(v_ing.comprador_id, v_ing.cliente_id)),
    'menor', v_tit.responsavel_id is not null,
    'responsavel', (select r.nome from public.profiles r where r.id = v_tit.responsavel_id),
    'parentesco', v_tit.parentesco);
  select * into v_ev from public.eventos where id = p_evento;
  if v_ev.status = 'cancelado' then return v_base || jsonb_build_object('resultado', 'evento_cancelado'); end if;
  if v_ev.status = 'rascunho' then return v_base || jsonb_build_object('resultado', 'evento_indisponivel'); end if;
  if now() < v_ev.data_inicio - interval '12 hours' then return v_base || jsonb_build_object('resultado', 'fora_do_dia', 'data_inicio', v_ev.data_inicio); end if;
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

-- Código digitado na portaria: basta o começo do código (8 caracteres), que aparece embaixo do QR
create or replace function public.portaria_por_codigo(p_evento uuid, p_inicio text)
returns uuid language plpgsql stable security definer set search_path to '' as $$
declare t text := lower(regexp_replace(coalesce(p_inicio, ''), '[^0-9a-fA-F-]', '', 'g')); v_n int; v_cod uuid;
begin
  if not public.pode_ler_qr(p_evento) then raise exception 'Você não tem permissão de leitura de QR Code neste evento.'; end if;
  if char_length(replace(t, '-', '')) < 6 then raise exception 'Digite ao menos 6 caracteres do código.'; end if;
  select count(*), min(codigo::text)::uuid into v_n, v_cod from public.ingressos where evento_id = p_evento and codigo::text like t || '%';
  if v_n = 0 then return null; end if;
  if v_n > 1 then raise exception 'Mais de um ingresso começa com esse código. Digite mais caracteres.'; end if;
  return v_cod;
end $$;
revoke all on function public.portaria_por_codigo(uuid, text) from public, anon;
grant execute on function public.portaria_por_codigo(uuid, text) to authenticated;

------------------------------------------------------------------------------------------------
-- 4) Responsável e Admin Master
------------------------------------------------------------------------------------------------
create or replace function public.meus_dependentes()
returns table (id uuid, nome text, usuario text, data_nascimento date, parentesco text, menor_status text, menor_motivo text, login_liberado boolean, nickname text)
language sql stable security definer set search_path to '' as $$
  select p.id, p.nome, p.usuario, p.data_nascimento, p.parentesco, p.menor_status, p.menor_motivo, p.login_liberado, p.nickname
  from public.profiles p where p.responsavel_id = (select auth.uid()) order by p.nome;
$$;
revoke all on function public.meus_dependentes() from public, anon;
grant execute on function public.meus_dependentes() to authenticated;

create or replace function public.meu_responsavel()
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('nome', r.nome, 'parentesco', p.parentesco, 'menor_status', p.menor_status, 'menor_motivo', p.menor_motivo)
  from public.profiles p join public.profiles r on r.id = p.responsavel_id where p.id = (select auth.uid());
$$;
revoke all on function public.meu_responsavel() from public, anon;
grant execute on function public.meu_responsavel() to authenticated;

create or replace function public.menores_para_conferir()
returns table (id uuid, nome text, usuario text, data_nascimento date, parentesco text, menor_status text, menor_motivo text, criado_em timestamptz,
  responsavel_id uuid, responsavel_nome text, responsavel_email text, responsavel_telefone text, responsavel_nascimento date, frente_path text, verso_path text, consentimento_em timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master confere os documentos.'; end if;
  return query
    select p.id, p.nome, p.usuario, p.data_nascimento, p.parentesco, p.menor_status, p.menor_motivo, p.created_at,
      r.id, r.nome, r.email, r.telefone, r.data_nascimento, d.frente_path, d.verso_path, d.consentimento_em
    from public.profiles p join public.profiles r on r.id = p.responsavel_id
    left join lateral (select * from public.dependente_documentos x where x.dependente_id = p.id order by x.created_at desc limit 1) d on true
    order by (p.menor_status = 'pendente') desc, p.created_at desc;
end $$;
revoke all on function public.menores_para_conferir() from public, anon;
grant execute on function public.menores_para_conferir() to authenticated;

create or replace function public.menor_conferir(p_menor uuid, p_aprovar boolean, p_motivo text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare p public.profiles; v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master confere os documentos.'; end if;
  select * into p from public.profiles where id = p_menor and responsavel_id is not null for update;
  if not found then raise exception 'Cadastro de menor não encontrado.'; end if;
  if not p_aprovar and v_motivo is null then raise exception 'Informe o motivo da recusa para o responsável.'; end if;
  update public.profiles set menor_status = case when p_aprovar then 'aprovado' else 'recusado' end, menor_motivo = case when p_aprovar then null else v_motivo end,
    menor_conferido_por = (select auth.uid()), menor_conferido_em = now() where id = p_menor;
  perform public.notificar(p.responsavel_id, 'sistema', case when p_aprovar then 'Cadastro do menor aprovado' else 'Cadastro do menor recusado' end,
    case when p_aprovar then p.nome || ' já pode receber ingressos. Na portaria, leve seu documento e a autorização.' else 'Motivo: ' || v_motivo || '. Envie os documentos de novo em Meus dependentes.' end, '#/dependentes');
  insert into public.auditoria (quem, acao, tabela, registro_id) values ((select auth.uid()), case when p_aprovar then 'aprovou cadastro de menor' else 'recusou cadastro de menor' end, 'profiles', p_menor::text);
end $$;
revoke all on function public.menor_conferir(uuid, boolean, text) from public, anon;
grant execute on function public.menor_conferir(uuid, boolean, text) to authenticated;

-- Responsável reenvia documentos depois de uma recusa
create or replace function public.dependente_reenviar_documentos(p_menor uuid, p_frente text, p_verso text)
returns void language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.profiles where id = p_menor and responsavel_id = v_uid) then raise exception 'Dependente não encontrado.'; end if;
  if split_part(coalesce(p_frente, ''), '/', 1) <> v_uid::text or (p_verso is not null and split_part(p_verso, '/', 1) <> v_uid::text) then raise exception 'Envie as fotos pela tela de dependentes.'; end if;
  insert into public.dependente_documentos (dependente_id, responsavel_id, frente_path, verso_path) values (p_menor, v_uid, p_frente, p_verso);
  update public.profiles set menor_status = 'pendente', menor_motivo = null where id = p_menor;
end $$;
revoke all on function public.dependente_reenviar_documentos(uuid, text, text) from public, anon;
grant execute on function public.dependente_reenviar_documentos(uuid, text, text) to authenticated;
------------------------------------------------------------------------------------------------
-- 5) XP, resultados, campanhas e súmulas: ingresso comprado no modelo novo é sempre do próprio operador
--    (antes, o nome digitado diferente do cadastro indicava ingresso de outra pessoa).
------------------------------------------------------------------------------------------------
do $$
declare f text; def text; novo text;
begin
  foreach f in array array['public.recalcular_xp_evento(uuid)', 'public.publicar_resultado(uuid)', 'public.progresso_campanha', 'public.sumulas_do_evento(uuid)'] loop
    select pg_get_functiondef(p.oid) into def from pg_proc p where p.oid = (case when f like '%(%' then f::regprocedure::oid else f::regproc::oid end);
    novo := replace(def, 'i.participante_nome is null or i.participante_nome = p.nome', 'i.comprador_id is not null or i.participante_nome is null or i.participante_nome = p.nome');
    if novo = def then raise exception 'Trecho esperado não encontrado em %', f; end if;
    execute novo;
  end loop;
end $$;

-- Venda na hora também só a partir de 12 horas antes do início
do $$
declare def text; novo text;
begin
  def := pg_get_functiondef('public.portaria_venda_avulsa(uuid, text, text, public.forma_pagamento, boolean, uuid)'::regprocedure);
  novo := replace(def, $t$if not found or v_ev.status <> 'publicado' then raise exception 'Evento indisponível para venda.'; end if;$t$,
    $t$if not found or v_ev.status <> 'publicado' then raise exception 'Evento indisponível para venda.'; end if;
  if now() < v_ev.data_inicio - interval '12 hours' then raise exception 'A portaria abre no dia do evento.'; end if;$t$);
  if novo = def then raise exception 'Trecho esperado não encontrado em portaria_venda_avulsa'; end if;
  execute novo;
end $$;
