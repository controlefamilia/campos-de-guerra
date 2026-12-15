-- Cortesia: o Admin cadastra Comando ou Lojista sem cobrança, com data de fim.
-- O campo e a loja continuam sendo criados pela própria pessoa (o campo já nasce aprovado para o titular).

alter table public.organizacoes add column if not exists cortesia_ate date;
alter table public.parceiros add column if not exists cortesia boolean not null default false;

create or replace function public.admin_cortesia_comando(p_user uuid, p_nome text, p_ate date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  if not public.is_admin() then raise exception 'Só o Admin Master dá cortesia.'; end if;
  if p_ate is null or p_ate < current_date then raise exception 'Escolha uma data de fim da cortesia a partir de hoje.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe o nome da organização (campo ou empresa).'; end if;
  update profiles set papel = 'gerente' where id = p_user and papel = 'cliente';
  select id into v_org from organizacoes where titular_id = p_user order by created_at limit 1;
  if v_org is null then
    insert into organizacoes (nome, plano, assinatura_status, titular_id, criado_por, cortesia_ate)
    values (trim(p_nome), 'cortesia', 'ativa', p_user, auth.uid(), p_ate) returning id into v_org;
  else
    update organizacoes set plano = 'cortesia', assinatura_status = 'ativa', bloqueado_pagamento = false, cortesia_ate = p_ate where id = v_org;
  end if;
  return v_org;
end; $$;

create or replace function public.admin_cortesia_lojista(p_user uuid, p_loja text, p_site text, p_plano text, p_ate date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_loja uuid; v_site text := trim(coalesce(p_site, ''));
begin
  if not public.is_admin() then raise exception 'Só o Admin Master dá cortesia.'; end if;
  if p_ate is null or p_ate < current_date then raise exception 'Escolha uma data de fim da cortesia a partir de hoje.'; end if;
  if p_plano not in ('basico', 'pro', 'premium', 'master') then raise exception 'Escolha o plano da loja.'; end if;
  if v_site !~* '^https?://' then v_site := 'https://' || v_site; end if;
  v_site := regexp_replace(v_site, '^http:', 'https:', 'i');
  insert into parceiros (nome, tipo, site_url, plano, plano_ate, ativo, cortesia, criado_por)
  values (trim(p_loja), 'loja', v_site, p_plano, p_ate, true, true, auth.uid()) returning id into v_loja;
  insert into parceiro_usuarios (parceiro_id, user_id, criado_por) values (v_loja, p_user, auth.uid()) on conflict do nothing;
  return v_loja;
end; $$;

-- Mudar a data da cortesia (ou dar cortesia a quem já existe)
create or replace function public.admin_definir_cortesia(p_tipo text, p_id uuid, p_ate date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Só o Admin Master muda cortesias.'; end if;
  if p_ate is null then raise exception 'Escolha a data.'; end if;
  if p_tipo = 'comando' then
    update organizacoes set cortesia_ate = p_ate, plano = 'cortesia',
      assinatura_status = case when p_ate >= current_date then 'ativa' else 'cancelada' end,
      bloqueado_pagamento = p_ate < current_date where id = p_id;
  elsif p_tipo = 'loja' then
    update parceiros set cortesia = true, plano_ate = p_ate, bloqueado_pagamento = p_ate < current_date where id = p_id;
  end if;
end; $$;

-- Todo dia: cortesia vencida fecha o acesso (mesma tela de "efetue seu pagamento")
create or replace function public.cortesias_vencidas()
returns void language plpgsql security definer set search_path = public as $$
begin
  update organizacoes set bloqueado_pagamento = true, assinatura_status = 'cancelada'
    where cortesia_ate is not null and cortesia_ate < current_date and not bloqueado_pagamento;
  update parceiros set bloqueado_pagamento = true
    where cortesia and plano_ate is not null and plano_ate < current_date and not bloqueado_pagamento;
end; $$;
select cron.schedule('cortesias-vencidas', '5 9 * * *', 'select public.cortesias_vencidas()');

-- Ficha da pessoa: organização (Comando) e lojas com plano e cortesia
do $$
declare corpo text;
begin
  corpo := pg_get_functiondef('public.admin_ficha(uuid)'::regprocedure);
  corpo := replace(corpo, $q$'lojas', (select coalesce(jsonb_agg(jsonb_build_object('id', pa.id, 'nome', pa.nome, 'ativo', pa.ativo) order by pa.nome), '[]')$q$,
    $q$'organizacoes', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome, 'plano', o.plano, 'status', o.assinatura_status, 'cortesia_ate', o.cortesia_ate, 'bloqueado', o.bloqueado_pagamento) order by o.created_at), '[]') from organizacoes o where o.titular_id = p_user),
    'lojas', (select coalesce(jsonb_agg(jsonb_build_object('id', pa.id, 'nome', pa.nome, 'ativo', pa.ativo, 'plano', pa.plano, 'plano_ate', pa.plano_ate, 'cortesia', pa.cortesia, 'bloqueado', pa.bloqueado_pagamento) order by pa.nome), '[]')$q$);
  execute corpo;
end $$;

revoke all on function public.admin_cortesia_comando(uuid, text, date), public.admin_cortesia_lojista(uuid, text, text, text, date), public.admin_definir_cortesia(text, uuid, date), public.cortesias_vencidas() from public, anon;
grant execute on function public.admin_cortesia_comando(uuid, text, date), public.admin_cortesia_lojista(uuid, text, text, text, date), public.admin_definir_cortesia(text, uuid, date) to authenticated;
