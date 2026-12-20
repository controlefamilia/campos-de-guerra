-- Interessados em levar o campo (ou a loja) para a plataforma: formulário em Planos,
-- quem começou a assinar e não pagou, e quem visitou Planos logado. O Admin acompanha e chama no WhatsApp.
create table if not exists public.interessados (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  tipo text not null default 'formulario' check (tipo in ('formulario', 'assinatura', 'visita')),
  nome text, whatsapp text, email text, cidade text, uf text,
  campo_nome text, jogos_mes text, mensagem text,
  user_id uuid references auth.users(id) on delete set null,
  assinatura_id uuid references public.assinaturas(id) on delete set null,
  sessao text, origem text, utm_campaign text,
  status text not null default 'novo' check (status in ('novo', 'contatado', 'negociando', 'cliente', 'perdido')),
  anotacao text,
  contatado_em timestamptz
);
create index if not exists interessados_criado_idx on public.interessados (criado_em desc);
create unique index if not exists interessados_assinatura_uk on public.interessados (assinatura_id) where assinatura_id is not null;
create unique index if not exists interessados_visita_uk on public.interessados (user_id) where tipo = 'visita';
alter table public.interessados enable row level security;
create policy interessados_admin on public.interessados for select using (public.is_admin());

-- Formulário público "Quero meu campo na plataforma"
create or replace function public.registrar_interesse(p jsonb)
returns void language plpgsql security definer set search_path to '' as $$
declare
  v_nome text := btrim(left(coalesce(p->>'nome', ''), 120));
  v_fone text := regexp_replace(coalesce(p->>'whatsapp', ''), '\D', '', 'g');
  v_email text := lower(btrim(left(coalesce(p->>'email', ''), 120)));
  v_sessao text := left(coalesce(p->>'sessao', ''), 40);
  v_campo text := btrim(left(coalesce(p->>'campo_nome', ''), 120));
  v_adm record;
begin
  if length(v_nome) < 2 then raise exception 'Informe o seu nome.'; end if;
  if length(v_fone) not between 10 and 13 then raise exception 'Informe um WhatsApp com DDD.'; end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Confira o e-mail.'; end if;
  -- Limites contra envio repetido ou robô
  if (select count(*) from public.interessados where whatsapp = v_fone and criado_em > now() - interval '1 day') >= 2
     or (v_sessao <> '' and (select count(*) from public.interessados where sessao = v_sessao and criado_em > now() - interval '1 day') >= 3)
     or (select count(*) from public.interessados where tipo = 'formulario' and criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Já recebemos o seu contato. Em breve falamos com você pelo WhatsApp.';
  end if;
  insert into public.interessados (tipo, nome, whatsapp, email, cidade, uf, campo_nome, jogos_mes, mensagem, user_id, sessao, origem, utm_campaign)
  values ('formulario', v_nome, v_fone, nullif(v_email, ''), nullif(btrim(left(p->>'cidade', 80)), ''), nullif(upper(btrim(left(p->>'uf', 2))), ''),
    nullif(v_campo, ''), nullif(left(p->>'jogos_mes', 30), ''), nullif(btrim(left(p->>'mensagem', 600)), ''), auth.uid(),
    nullif(v_sessao, ''), nullif(left(p->>'origem', 60), ''), nullif(left(p->>'utm_campaign', 120), ''));
  -- Aviso para o Admin Master
  for v_adm in select id from public.profiles where papel = 'admin' loop
    perform public.notificar(v_adm.id, 'sistema', 'Novo interessado: ' || v_nome, coalesce(nullif(v_campo, '') || ' · ', '') || coalesce(nullif(btrim(p->>'cidade'), ''), 'cidade não informada'), '/admin/#/painel/interessados');
  end loop;
end $$;
revoke all on function public.registrar_interesse(jsonb) from public;
grant execute on function public.registrar_interesse(jsonb) to anon, authenticated;

-- Lista para o Admin: formulário + assinaturas iniciadas e não pagas + logados que visitaram Planos sem assinar
create or replace function public.admin_interessados(p_dias int default 90)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare d int := least(greatest(coalesce(p_dias, 90), 1), 730); desde timestamptz := now() - make_interval(days => d);
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master vê os interessados.'; end if;
  return jsonb_build_object(
    'formulario', coalesce((select jsonb_agg(to_jsonb(i) order by i.criado_em desc) from public.interessados i where i.tipo = 'formulario' and i.criado_em >= desde), '[]'),
    'assinaturas', coalesce((select jsonb_agg(x order by x->>'criado_em' desc) from (
        select jsonb_build_object('assinatura_id', a.id, 'criado_em', a.created_at, 'plano', coalesce(pv.nome, a.plano_codigo), 'publico', pv.publico, 'ciclo', a.ciclo,
          'valor_centavos', a.valor_centavos, 'nome', a.cliente_nome, 'email', a.cliente_email, 'whatsapp', a.cliente_telefone, 'forma', a.forma_pagamento,
          'id', i.id, 'status', coalesce(i.status, 'novo'), 'anotacao', i.anotacao, 'contatado_em', i.contatado_em) x
        from public.assinaturas a
        left join public.planos_venda pv on pv.codigo = a.plano_codigo
        left join public.interessados i on i.assinatura_id = a.id
        where a.status = 'aguardando' and a.plano_codigo <> 'usuario_extra' and a.created_at >= desde) z), '[]'),
    'visitas', coalesce((select jsonb_agg(x order by x->>'ultima' desc) from (
        select jsonb_build_object('user_id', v.user_id, 'ultima', v.ultima, 'vezes', v.vezes, 'nome', pr.nome, 'email', pr.email, 'whatsapp', pr.telefone,
          'cidade', pr.cidade, 'uf', pr.uf, 'id', i.id, 'status', coalesce(i.status, 'novo'), 'anotacao', i.anotacao, 'contatado_em', i.contatado_em) x
        from (select user_id, max(criado_em) ultima, count(distinct sessao) vezes from public.acessos
              where user_id is not null and criado_em >= desde and (pagina like '/planos%' or pagina like '/assinar%') group by user_id) v
        join public.profiles pr on pr.id = v.user_id
        left join public.interessados i on i.user_id = v.user_id and i.tipo = 'visita'
        where pr.papel = 'cliente'
          and not exists (select 1 from public.assinaturas a where (a.user_id = v.user_id or lower(a.cliente_email) = lower(pr.email)) and a.status = 'ativa')) z), '[]'),
    'resumo', jsonb_build_object(
      'novos', (select count(*) from public.interessados where tipo = 'formulario' and status = 'novo'),
      'formulario', (select count(*) from public.interessados where tipo = 'formulario' and criado_em >= desde),
      'clientes', (select count(*) from public.interessados where status = 'cliente' and criado_em >= desde))
  );
end $$;
revoke all on function public.admin_interessados(int) from public;
grant execute on function public.admin_interessados(int) to authenticated;

-- Admin marca o andamento (status e anotação). Para assinatura ou visita, cria o registro na primeira mudança.
create or replace function public.admin_interessado_salvar(p_id uuid, p_assinatura uuid, p_user uuid, p_status text, p_anotacao text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare v_id uuid := p_id; a record; pr record;
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master altera os interessados.'; end if;
  if p_status not in ('novo', 'contatado', 'negociando', 'cliente', 'perdido') then raise exception 'Situação inválida.'; end if;
  if v_id is null and p_assinatura is not null then
    select id into v_id from public.interessados where assinatura_id = p_assinatura;
    if v_id is null then
      select * into a from public.assinaturas where id = p_assinatura;
      if a.id is null then raise exception 'Assinatura não encontrada.'; end if;
      insert into public.interessados (tipo, nome, whatsapp, email, assinatura_id) values ('assinatura', a.cliente_nome, regexp_replace(coalesce(a.cliente_telefone, ''), '\D', '', 'g'), a.cliente_email, a.id) returning id into v_id;
    end if;
  elsif v_id is null and p_user is not null then
    select id into v_id from public.interessados where user_id = p_user and tipo = 'visita';
    if v_id is null then
      select * into pr from public.profiles where id = p_user;
      if pr.id is null then raise exception 'Usuário não encontrado.'; end if;
      insert into public.interessados (tipo, nome, whatsapp, email, cidade, uf, user_id) values ('visita', pr.nome, regexp_replace(coalesce(pr.telefone, ''), '\D', '', 'g'), pr.email, pr.cidade, pr.uf, pr.id) returning id into v_id;
    end if;
  end if;
  if v_id is null then raise exception 'Interessado não encontrado.'; end if;
  update public.interessados set status = p_status, anotacao = nullif(btrim(left(coalesce(p_anotacao, ''), 1000)), ''), atualizado_em = now(),
    contatado_em = case when p_status <> 'novo' and contatado_em is null then now() else contatado_em end
  where id = v_id;
  return v_id;
end $$;
revoke all on function public.admin_interessado_salvar(uuid, uuid, uuid, text, text) from public;
grant execute on function public.admin_interessado_salvar(uuid, uuid, uuid, text, text) to authenticated;
