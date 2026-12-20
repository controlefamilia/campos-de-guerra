-- Travas por plano (Cabo, Sargento, Capitão) conferidas também no banco.
-- O que já foi vendido continua valendo: só as ações novas são bloqueadas.

create or replace function public.plano_do_evento(p_evento uuid) returns text
language sql stable security definer set search_path = '' as $$
  select public.plano_do_campo((select campo_id from public.eventos where id = p_evento));
$$;
grant execute on function public.plano_do_evento(uuid) to authenticated;

-- Conta com cortesia vitalícia não tem limite de usuários
create or replace function public.limite_usuarios_org(p_org uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case when o.vitalicio or pv.usuarios_inclusos is null then null else pv.usuarios_inclusos + coalesce((
    select sum(a.quantidade) from public.assinaturas a
     where a.organizacao_id = p_org and a.plano_codigo = 'usuario_extra' and a.status in ('ativa', 'atrasada', 'cancelada') and a.pago_ate >= current_date), 0)::integer end
  from public.organizacoes o left join public.planos_venda pv on pv.codigo = o.plano where o.id = p_org;
$$;

-- Aluguel pelo site: só campos com plano Capitão aparecem na lista
create or replace function public.campos_aluguel_site()
returns table(id uuid, nome text, cidade text, uf text, banner_path text, slug text, online boolean, itens integer)
language sql stable security definer set search_path = '' as $$
  select c.id, c.nome, c.cidade, c.uf, c.banner_path, c.slug,
    (c.pix_automatico and exists (select 1 from public.campo_asaas a where a.campo_id = c.id)) as online,
    (select count(*) from public.equipamentos e where e.campo_id = c.id and e.ativo)::int as itens
  from public.campos c
  where c.ativo and c.aprovado and c.aluguel_pelo_site and public.campo_tem_recurso(c.id, 'aluguel')
    and exists (select 1 from public.equipamentos e where e.campo_id = c.id and e.ativo)
  order by c.nome;
$$;

do $$
declare d text; antes text; depois text;
begin
  -- Reserva de aluguel pelo operador
  d := pg_get_functiondef('public.reservar_aluguel(uuid, jsonb, jsonb, uuid, text, text)'::regprocedure);
  antes := 'if p_cliente is null then raise exception ''Entre na sua conta para alugar.''; end if;';
  if position(antes in d) = 0 then raise exception 'reservar_aluguel mudou'; end if;
  d := replace(d, antes, antes || E'\n  if not public.campo_tem_recurso(p_campo, ''aluguel'') then raise exception ''Este campo não aluga pelo site.''; end if;');
  execute d;

  -- Aluguel feito pela equipe na loja do campo
  d := pg_get_functiondef('public.alugar_equipamentos(uuid, uuid, jsonb, uuid, integer, boolean, forma_pagamento, text, jsonb)'::regprocedure);
  antes := 'if not (public.tem_permissao(''estoque.gerenciar'', p_campo)';
  if position(antes in d) = 0 then raise exception 'alugar_equipamentos mudou'; end if;
  d := replace(d, antes, 'if not public.campo_tem_recurso(p_campo, ''aluguel'') then raise exception ''O aluguel de equipamento faz parte do plano Capitão.''; end if;' || E'\n  ' || antes);
  execute d;

  -- Modalidades: Rei da Colina e Liga a partir do Sargento, Torneio no Capitão
  d := pg_get_functiondef('public.formato_salvar(uuid, text, jsonb)'::regprocedure);
  antes := 'if p_formato not in (''forfun'', ''torneio'', ''rei'', ''liga'') then raise exception ''Formato inválido.''; end if;';
  if position(antes in d) = 0 then raise exception 'formato_salvar mudou'; end if;
  depois := antes || E'\n  if p_formato <> ''forfun'' and not public.campo_tem_recurso(public.campo_do_evento(p_evento), p_formato) then\n    raise exception ''Esta modalidade faz parte do plano %.'', case when p_formato = ''torneio'' then ''Capitão'' else ''Sargento'' end;\n  end if;';
  d := replace(d, antes, depois);
  execute d;

  -- Quantidade de campos por conta: 1 no Cabo e no Sargento, até 3 no Capitão
  d := pg_get_functiondef('public.proteger_aprovacao()'::regprocedure);
  antes := 'new.aprovado := v_org is not null; new.organizacao_id := v_org;';
  if position(antes in d) = 0 then raise exception 'proteger_aprovacao mudou'; end if;
  d := replace(d, antes, 'if v_org is not null and (select count(*) from public.campos where organizacao_id = v_org) >= (case when public.plano_efetivo(v_org) = ''capitao'' then 3 else 1 end) then' || E'\n        ' ||
    'raise exception ''O seu plano permite % campo(s). Para cadastrar mais campos, passe para o plano Capitão.'', case when public.plano_efetivo(v_org) = ''capitao'' then 3 else 1 end;' || E'\n      end if;\n      ' || antes);
  execute d;
end $$;
