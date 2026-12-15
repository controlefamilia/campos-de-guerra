-- Painel do Admin Master: números da plataforma inteira (não de um campo).
-- Tudo em uma chamada só, e só para quem é admin.

create or replace function public.admin_painel()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r jsonb;
begin
  if not public.is_admin() then
    raise exception 'Só o Admin Master vê o painel da plataforma.';
  end if;

  with equipe as (
    select distinct campo_id, user_id from (
      select campo_id, user_id from permissoes
      union select campo_id, user_id from colaborador_funcoes
      union select campo_id, user_id from financeiro_permissoes
    ) x
    where not exists (select 1 from campo_gerentes g where g.campo_id = x.campo_id and g.user_id = x.user_id)
  ),
  meses as (
    select generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') as m
  )
  select jsonb_build_object(
    'totais', jsonb_build_object(
      'operadores', (select count(*) from profiles where papel = 'cliente'),
      'operadores_30d', (select count(*) from profiles where papel = 'cliente' and created_at > now() - interval '30 days'),
      'comandos', (select count(*) from profiles where papel = 'gerente'),
      'campos', (select count(*) from campos),
      'campos_ativos', (select count(*) from campos where aprovado and ativo),
      'equipe_campos', (select count(distinct user_id) from equipe),
      'unidades', (select count(*) from equipes where ativa),
      'lojistas', (select count(*) from parceiros where tipo = 'loja' and ativo),
      'patrocinadores', (select count(*) from parceiros where tipo = 'patrocinador' and ativo),
      'jogos_futuros', (select count(*) from eventos where data_inicio > now() and status::text <> 'cancelado'),
      'ingressos_vendidos', (select count(*) from ingressos where status in ('pago', 'utilizado')),
      'ingressos_30d', (select count(*) from ingressos where status in ('pago', 'utilizado') and coalesce(pago_em, created_at) > now() - interval '30 days'),
      'vendido_30d_centavos', (select coalesce(sum(valor_centavos), 0) from ingressos where status in ('pago', 'utilizado') and coalesce(pago_em, created_at) > now() - interval '30 days')
    ),
    'serie', (select jsonb_agg(jsonb_build_object(
        'mes', to_char(m, 'YYYY-MM'),
        'cadastros', (select count(*) from profiles p where date_trunc('month', p.created_at) = m),
        'ingressos', (select count(*) from ingressos i where i.status in ('pago', 'utilizado') and date_trunc('month', coalesce(i.pago_em, i.created_at)) = m),
        'jogos', (select count(*) from eventos e where date_trunc('month', e.data_inicio) = m and e.status::text <> 'cancelado')
      ) order by m) from meses),
    'pendencias', jsonb_build_object(
      'campos_aprovar', (select count(*) from campos where not aprovado),
      'chamados', (select count(*) from chamados where status in ('aberto', 'em_andamento')),
      'denuncias', (select count(*) from denuncias where status = 'aberta'),
      'menores', (select count(*) from profiles where menor_status = 'pendente'),
      'assinaturas', (select count(*) from assinaturas where status = 'aguardando'),
      'lojas_atrasadas', (select count(*) from loja_faturas where pago_em is null and not cancelada and vencimento < current_date),
      'comandos_sem_campo', (select count(*) from profiles p where papel = 'gerente' and not exists (select 1 from campo_gerentes g where g.user_id = p.id))
    ),
    'comandos', (select coalesce(jsonb_agg(c order by c->>'nome'), '[]') from (
      select jsonb_build_object(
        'id', p.id, 'nome', coalesce(nullif(p.nome, ''), p.email), 'email', p.email, 'telefone', p.telefone, 'codigo', p.codigo,
        'campos', (select coalesce(jsonb_agg(jsonb_build_object('id', ca.id, 'nome', ca.nome, 'aprovado', ca.aprovado, 'ativo', ca.ativo, 'pix', ca.pix_automatico) order by ca.nome), '[]')
                   from campo_gerentes g join campos ca on ca.id = g.campo_id where g.user_id = p.id),
        'equipe', (select count(distinct e.user_id) from equipe e join campo_gerentes g on g.campo_id = e.campo_id where g.user_id = p.id),
        'jogos_futuros', (select count(*) from eventos ev join campo_gerentes g on g.campo_id = ev.campo_id where g.user_id = p.id and ev.data_inicio > now() and ev.status::text <> 'cancelado'),
        'ingressos', (select count(*) from ingressos i join eventos ev on ev.id = i.evento_id join campo_gerentes g on g.campo_id = ev.campo_id where g.user_id = p.id and i.status in ('pago', 'utilizado'))
      ) c
      from profiles p where p.papel = 'gerente'
    ) z)
  ) into r;
  return r;
end;
$$;

-- Equipe de cada campo (portaria, árbitro, financeiro, suporte...), para a aba "Equipes dos campos"
create or replace function public.admin_equipes_campos()
returns table (campo_id uuid, campo text, user_id uuid, nome text, email text, codigo int, funcoes text[], permissoes int, financeiro text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Só o Admin Master vê as equipes de todos os campos.';
  end if;
  return query
  with equipe as (
    select distinct x.campo_id, x.user_id from (
      select pe.campo_id, pe.user_id from permissoes pe
      union select cf.campo_id, cf.user_id from colaborador_funcoes cf
      union select fp.campo_id, fp.user_id from financeiro_permissoes fp
    ) x
    where not exists (select 1 from campo_gerentes g where g.campo_id = x.campo_id and g.user_id = x.user_id)
  )
  select e.campo_id, ca.nome, e.user_id, coalesce(nullif(p.nome, ''), p.email), p.email, p.codigo,
    coalesce((select array_agg(cf.funcao order by cf.funcao) from colaborador_funcoes cf where cf.campo_id = e.campo_id and cf.user_id = e.user_id), '{}'),
    (select count(*)::int from permissoes pe where pe.campo_id = e.campo_id and pe.user_id = e.user_id),
    (select fp.nivel from financeiro_permissoes fp where fp.campo_id = e.campo_id and fp.user_id = e.user_id limit 1)
  from equipe e join campos ca on ca.id = e.campo_id join profiles p on p.id = e.user_id
  order by ca.nome, 4;
end;
$$;

revoke all on function public.admin_painel() from public, anon;
revoke all on function public.admin_equipes_campos() from public, anon;
grant execute on function public.admin_painel() to authenticated;
grant execute on function public.admin_equipes_campos() to authenticated;
