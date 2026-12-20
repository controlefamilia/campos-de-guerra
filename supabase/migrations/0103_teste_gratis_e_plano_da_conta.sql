-- Pacotes do dono de campo na conta (organização), teste grátis de 7 dias e acompanhamento no Admin.

-- 1) Plano Campeonato/Evento fica desligado por enquanto (o Admin liga pela chave em Planos)
update public.planos_venda set ativo = false, atualizado_em = now() where codigo = 'evento';

-- 2) Contas atuais com cortesia viram Capitão com cortesia vitalícia (decisão de 20/12/2026)
update public.organizacoes set plano = 'capitao', vitalicio = true, gratis_ate = null, bloqueado_pagamento = false
 where (vitalicio or gratis_ate is not null or cortesia_ate is not null) and coalesce(plano, '') <> 'teste';

-- 3) Acompanhamento comercial do teste grátis (situação e anotação do Admin)
alter table public.organizacoes
  add column if not exists teste_inicio timestamptz,
  add column if not exists crm_status text check (crm_status is null or crm_status in ('novo', 'contatado', 'negociando', 'cliente', 'perdido')),
  add column if not exists crm_anotacao text;
create unique index if not exists organizacoes_documento_teste_uk on public.organizacoes (documento) where teste_inicio is not null;

-- 4) Plano que vale na prática para uma organização: cabo, sargento ou capitao
--    Teste em dia, vitalício, Evento, o Comando antigo e contas sem plano (criadas pelo Admin) têm tudo liberado.
create or replace function public.plano_efetivo(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when o.id is null then 'capitao'
    when o.vitalicio then 'capitao'
    when o.plano in ('cabo', 'sargento', 'capitao') then o.plano
    else 'capitao' end
  from (select 1) x left join public.organizacoes o on o.id = p_org;
$$;
create or replace function public.plano_do_campo(p_campo uuid) returns text
language sql stable security definer set search_path = '' as $$
  select public.plano_efetivo((select organizacao_id from public.campos where id = p_campo));
$$;
-- Recurso liberado no campo? (mesma lista de RECURSOS_CAMPO na página de Planos)
create or replace function public.campo_tem_recurso(p_campo uuid, p_recurso text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (case public.plano_do_campo(p_campo) when 'cabo' then 1 when 'sargento' then 2 else 3 end)
      >= (case p_recurso
            when 'financeiro' then 2 when 'rei' then 2 when 'liga' then 2
            when 'torneio' then 3 when 'aluguel' then 3 when 'transmissao' then 3 when 'fidelidade' then 3 when 'multicampo' then 3
            else 1 end);
$$;
grant execute on function public.plano_efetivo(uuid), public.plano_do_campo(uuid), public.campo_tem_recurso(uuid, text) to authenticated;

-- 5) CPF ou CNPJ com dígitos verificadores
create or replace function public.documento_valido(p_doc text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p_doc, ''), '\D', '', 'g'); s int; r int; i int; pesos int[];
begin
  if length(d) = 11 then
    if d ~ '^(\d)\1{10}$' then return false; end if;
    s := 0; for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if; if r <> substr(d, 10, 1)::int then return false; end if;
    s := 0; for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if; return r = substr(d, 11, 1)::int;
  elsif length(d) = 14 then
    if d ~ '^(\d)\1{13}$' then return false; end if;
    pesos := array[5,4,3,2,9,8,7,6,5,4,3,2];
    s := 0; for i in 1..12 loop s := s + substr(d, i, 1)::int * pesos[i]; end loop;
    r := s % 11; r := case when r < 2 then 0 else 11 - r end; if r <> substr(d, 13, 1)::int then return false; end if;
    pesos := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
    s := 0; for i in 1..13 loop s := s + substr(d, i, 1)::int * pesos[i]; end loop;
    r := s % 11; r := case when r < 2 then 0 else 11 - r end; return r = substr(d, 14, 1)::int;
  end if;
  return false;
end $$;

-- 6) Começar o teste grátis: a pessoa logada vira Comando com 7 dias de tudo liberado
create or replace function public.iniciar_teste_gratis(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_doc text := regexp_replace(coalesce(p->>'documento', ''), '\D', '', 'g');
  v_nome text := btrim(left(coalesce(p->>'negocio', ''), 120)); v_fone text := regexp_replace(coalesce(p->>'telefone', ''), '\D', '', 'g'); v_org uuid; v_ate date; v_adm record;
begin
  if v_uid is null then raise exception 'Entre com a sua conta para começar o teste.'; end if;
  if length(v_nome) < 3 then raise exception 'Informe o nome do campo ou da empresa.'; end if;
  if not public.documento_valido(v_doc) then raise exception 'CPF ou CNPJ inválido. Confira os números.'; end if;
  if length(v_fone) < 10 then raise exception 'Informe um WhatsApp com DDD.'; end if;
  if exists (select 1 from public.organizacoes where titular_id = v_uid) then raise exception 'Você já tem uma conta de Comando. Abra o painel da equipe para continuar.'; end if;
  if exists (select 1 from public.organizacoes where documento = v_doc) then raise exception 'Este CPF ou CNPJ já usou o teste grátis. Fale com a nossa equipe para continuar.'; end if;
  v_ate := (now() at time zone 'America/Sao_Paulo')::date + 6; -- hoje + 6 = 7 dias de uso
  insert into public.organizacoes (nome, documento, contato, plano, assinatura_status, titular_id, criado_por, gratis_ate, teste_inicio, crm_status)
  values (v_nome, v_doc, (select email from public.profiles where id = v_uid), 'teste', 'ativa', v_uid, v_uid, v_ate, now(), 'novo')
  returning id into v_org;
  update public.profiles set papel = 'gerente', telefone = coalesce(nullif(telefone, ''), v_fone),
    cidade = coalesce(nullif(cidade, ''), nullif(btrim(left(p->>'cidade', 80)), '')), uf = coalesce(nullif(uf, ''), nullif(upper(btrim(left(p->>'uf', 2))), ''))
   where id = v_uid and papel <> 'admin';
  for v_adm in select id from public.profiles where papel = 'admin' loop
    perform public.notificar(v_adm.id, 'sistema', 'Novo teste grátis: ' || v_nome, 'Teste de 7 dias até ' || to_char(v_ate, 'DD/MM'), '/admin/#/painel/testes');
  end loop;
  return jsonb_build_object('organizacao', v_org, 'ate', v_ate);
end $$;
revoke all on function public.iniciar_teste_gratis(jsonb) from public;
grant execute on function public.iniciar_teste_gratis(jsonb) to authenticated;

-- 7) Pagamento confirmado: plano entra na conta e o painel libera na hora (sem esperar a rotina de bloqueios)
do $$
declare d text;
begin
  d := pg_get_functiondef('public.assinatura_paga(uuid)'::regprocedure);
  if position('update public.organizacoes set assinatura_status = ''ativa'', plano = a.plano_codigo where id = a.organizacao_id;' in d) = 0 then
    raise exception 'assinatura_paga mudou: trecho não encontrado';
  end if;
  d := replace(d, 'update public.organizacoes set assinatura_status = ''ativa'', plano = a.plano_codigo where id = a.organizacao_id;',
    'update public.organizacoes set assinatura_status = ''ativa'', plano = a.plano_codigo, bloqueado_pagamento = false, crm_status = case when teste_inicio is not null then ''cliente'' else crm_status end where id = a.organizacao_id;');
  execute d;
end $$;

-- 8) Tela de bloqueio sabe quando é o fim do teste grátis (mostra a escolha de plano)
do $$
declare d text;
begin
  d := pg_get_functiondef('public.minha_pendencia'::regproc);
  if position('r := r || jsonb_build_object(''tipo'', ''comando'', ''nome'', x.nome,' in d) = 0 then raise exception 'minha_pendencia mudou: trecho não encontrado'; end if;
  d := replace(d, 'r := r || jsonb_build_object(''tipo'', ''comando'', ''nome'', x.nome,',
    'r := r || jsonb_build_object(''tipo'', ''comando'', ''teste'', (select o2.plano = ''teste'' from public.organizacoes o2 where o2.id = x.id), ''nome'', x.nome,');
  execute d;
end $$;

-- 9) Admin: contas em teste grátis, com o que o dono já fez
create or replace function public.admin_testes_gratis() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master vê os testes grátis.'; end if;
  return coalesce((select jsonb_agg(x order by x->>'inicio' desc) from (
    select jsonb_build_object('id', o.id, 'nome', o.nome, 'documento', o.documento, 'inicio', o.teste_inicio, 'ate', o.gratis_ate, 'plano', o.plano,
      'situacao', case when o.plano in ('cabo', 'sargento', 'capitao') then 'cliente' when o.gratis_ate >= (now() at time zone 'America/Sao_Paulo')::date then 'em_teste' else 'terminou' end,
      'dias', o.gratis_ate - (now() at time zone 'America/Sao_Paulo')::date,
      'titular', pr.nome, 'email', pr.email, 'whatsapp', pr.telefone, 'cidade', pr.cidade, 'uf', pr.uf,
      'ultimo_acesso', greatest((select last_sign_in_at from auth.users u where u.id = o.titular_id), (select max(criado_em) from public.acessos a where a.user_id = o.titular_id)),
      'campos', (select count(*) from public.campos c where c.organizacao_id = o.id),
      'jogos', (select count(*) from public.eventos e join public.campos c on c.id = e.campo_id where c.organizacao_id = o.id),
      'equipe', public.usuarios_da_org(o.id),
      'ingressos', (select count(*) from public.ingressos i join public.eventos e on e.id = i.evento_id join public.campos c on c.id = e.campo_id where c.organizacao_id = o.id and i.pago_em is not null),
      'crm_status', coalesce(o.crm_status, 'novo'), 'crm_anotacao', o.crm_anotacao) x
    from public.organizacoes o left join public.profiles pr on pr.id = o.titular_id
    where o.teste_inicio is not null) z), '[]');
end $$;
create or replace function public.admin_teste_salvar(p_org uuid, p_status text, p_anotacao text, p_mais_dias int default 0) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master altera os testes grátis.'; end if;
  if p_status not in ('novo', 'contatado', 'negociando', 'cliente', 'perdido') then raise exception 'Situação inválida.'; end if;
  update public.organizacoes set crm_status = p_status, crm_anotacao = nullif(btrim(left(coalesce(p_anotacao, ''), 1000)), ''),
    gratis_ate = case when coalesce(p_mais_dias, 0) > 0 then greatest(gratis_ate, (now() at time zone 'America/Sao_Paulo')::date - 1) + least(p_mais_dias, 30) else gratis_ate end,
    bloqueado_pagamento = case when coalesce(p_mais_dias, 0) > 0 then false else bloqueado_pagamento end
   where id = p_org and teste_inicio is not null;
end $$;
revoke all on function public.admin_testes_gratis(), public.admin_teste_salvar(uuid, text, text, int) from public;
grant execute on function public.admin_testes_gratis(), public.admin_teste_salvar(uuid, text, text, int) to authenticated;
