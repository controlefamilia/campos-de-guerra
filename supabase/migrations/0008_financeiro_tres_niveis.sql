-- Financeiro em três níveis (geral > campo > evento) sobre os mesmos lançamentos, sem duplicar valores.
-- Ingressos nunca viram lançamento: a receita deles é sempre calculada a partir da tabela de ingressos.

-- ---------- Permissões financeiras por usuário (concedidas pelo Admin Master) ----------
create table public.financeiro_permissoes (
  campo_id uuid not null references public.campos (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  nivel text not null default 'ver' check (nivel in ('ver', 'editar')),
  concedido_por uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (campo_id, user_id)
);
create index financeiro_permissoes_user_idx on public.financeiro_permissoes (user_id);
create index financeiro_permissoes_concedido_idx on public.financeiro_permissoes (concedido_por);

create function public.pode_ver_financeiro(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.gerencia_campo(p_campo) or exists (
    select 1 from public.financeiro_permissoes where campo_id = p_campo and user_id = (select auth.uid()));
$$;
create function public.pode_editar_financeiro(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.gerencia_campo(p_campo) or exists (
    select 1 from public.financeiro_permissoes where campo_id = p_campo and user_id = (select auth.uid()) and nivel = 'editar');
$$;
revoke execute on function public.pode_ver_financeiro(uuid), public.pode_editar_financeiro(uuid) from public, anon;
grant execute on function public.pode_ver_financeiro(uuid), public.pode_editar_financeiro(uuid) to authenticated;

revoke all on public.financeiro_permissoes from anon, authenticated;
grant select, insert, update, delete on public.financeiro_permissoes to authenticated;
alter table public.financeiro_permissoes enable row level security;
create policy fin_perm_select on public.financeiro_permissoes for select to authenticated
  using (user_id = (select auth.uid()) or public.gerencia_campo(campo_id));
create policy fin_perm_insert on public.financeiro_permissoes for insert to authenticated with check (public.is_admin());
create policy fin_perm_update on public.financeiro_permissoes for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy fin_perm_delete on public.financeiro_permissoes for delete to authenticated using (public.is_admin());

-- Quem tem permissão financeira enxerga o nome do campo liberado, mesmo oculto do site
create policy campos_select_financeiro on public.campos for select to authenticated using (public.pode_ver_financeiro(id));

-- ---------- Categorias personalizáveis (campo_id nulo = padrão da plataforma) ----------
create table public.categorias_financeiras (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid references public.campos (id) on delete cascade,
  tipo text not null check (tipo in ('receita', 'despesa')),
  nome text not null check (length(trim(nome)) between 2 and 60),
  created_at timestamptz not null default now()
);
create unique index categorias_financeiras_unica on public.categorias_financeiras
  (coalesce(campo_id, '00000000-0000-0000-0000-000000000000'::uuid), tipo, lower(trim(nome)));
insert into public.categorias_financeiras (tipo, nome) values
  ('despesa', 'Aluguel do campo'), ('despesa', 'Água e luz'), ('despesa', 'Manutenção'), ('despesa', 'Equipe e staff'),
  ('despesa', 'Marketing'), ('despesa', 'Impostos e taxas'), ('despesa', 'Equipamentos'), ('despesa', 'Outras despesas'),
  ('receita', 'Patrocínio'), ('receita', 'Aluguel de equipamento'), ('receita', 'Venda de BBs e cantina'), ('receita', 'Outras receitas');
revoke all on public.categorias_financeiras from anon, authenticated;
grant select, insert, update, delete on public.categorias_financeiras to authenticated;
alter table public.categorias_financeiras enable row level security;
create policy cat_fin_select on public.categorias_financeiras for select to authenticated
  using (campo_id is null or public.pode_ver_financeiro(campo_id));
create policy cat_fin_insert on public.categorias_financeiras for insert to authenticated
  with check ((campo_id is null and public.is_admin()) or (campo_id is not null and public.pode_editar_financeiro(campo_id)));
create policy cat_fin_delete on public.categorias_financeiras for delete to authenticated
  using ((campo_id is null and public.is_admin()) or (campo_id is not null and public.pode_editar_financeiro(campo_id)));

-- ---------- Despesas e receitas fixas (recorrentes) ----------
create table public.recorrencias (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos (id) on delete cascade,
  tipo text not null check (tipo in ('receita', 'despesa')),
  categoria text not null,
  descricao text not null,
  valor_centavos integer not null check (valor_centavos > 0),
  dia_vencimento integer not null check (dia_vencimento between 1 and 28),
  inicio date not null default date_trunc('month', now())::date,
  fim date,
  ativo boolean not null default true,
  criado_por uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index recorrencias_campo_idx on public.recorrencias (campo_id);
create index recorrencias_criado_por_idx on public.recorrencias (criado_por);
revoke all on public.recorrencias from anon, authenticated;
grant select, insert, update, delete on public.recorrencias to authenticated;
alter table public.recorrencias enable row level security;
create policy recorrencias_select on public.recorrencias for select to authenticated using (public.pode_ver_financeiro(campo_id));
create policy recorrencias_insert on public.recorrencias for insert to authenticated with check (public.pode_editar_financeiro(campo_id));
create policy recorrencias_update on public.recorrencias for update to authenticated using (public.pode_editar_financeiro(campo_id)) with check (public.pode_editar_financeiro(campo_id));
create policy recorrencias_delete on public.recorrencias for delete to authenticated using (public.pode_editar_financeiro(campo_id));

-- ---------- Lançamentos: origem, recorrência, comprovante e permissões extras ----------
alter table public.lancamentos
  add column origem text not null default 'manual' check (origem in ('manual', 'recorrente')),
  add column recorrencia_id uuid references public.recorrencias (id) on delete set null,
  add column competencia date,
  add column anexo_path text;
create unique index lancamentos_recorrencia_unica on public.lancamentos (recorrencia_id, competencia) where recorrencia_id is not null;
create policy lancamentos_select_perm on public.lancamentos for select to authenticated using (public.pode_ver_financeiro(campo_id));
create policy lancamentos_insert_perm on public.lancamentos for insert to authenticated with check (public.pode_editar_financeiro(campo_id));
create policy lancamentos_update_perm on public.lancamentos for update to authenticated using (public.pode_editar_financeiro(campo_id)) with check (public.pode_editar_financeiro(campo_id));
create policy lancamentos_delete_perm on public.lancamentos for delete to authenticated using (public.pode_editar_financeiro(campo_id));

-- Gera os lançamentos das recorrências ativas, do início até o mês que vem, uma única vez por mês
create function public.gerar_recorrencias(p_campo uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_total integer := 0; v_n integer;
begin
  if not public.pode_ver_financeiro(p_campo) then return 0; end if;
  insert into public.lancamentos (campo_id, tipo, categoria, descricao, valor_centavos, vencimento, pago, origem, recorrencia_id, competencia, criado_por)
  select r.campo_id, r.tipo, r.categoria, r.descricao, r.valor_centavos, (m + (r.dia_vencimento - 1) * interval '1 day')::date, false, 'recorrente', r.id, m::date, r.criado_por
  from public.recorrencias r
  cross join lateral generate_series(
    greatest(date_trunc('month', r.inicio::timestamp), date_trunc('month', now()::timestamp) - interval '24 months'),
    least(date_trunc('month', now()::timestamp) + interval '1 month', coalesce(date_trunc('month', r.fim::timestamp), date_trunc('month', now()::timestamp) + interval '1 month')),
    interval '1 month') as m
  where r.campo_id = p_campo and r.ativo
  on conflict (recorrencia_id, competencia) where recorrencia_id is not null do nothing;
  get diagnostics v_n = row_count; v_total := v_n;
  return v_total;
end $$;

-- Receita de ingressos agregada (sem dados de clientes), para quem pode ver o financeiro do campo.
-- p_campo nulo: todos os campos, só para o Admin Master.
create function public.financeiro_ingressos(p_campo uuid default null)
returns table (campo_id uuid, evento_id uuid, titulo text, situacao text, forma text, dia date, qtd integer, total bigint)
language sql stable security definer set search_path = '' as $$
  select e.campo_id, e.id, e.titulo,
         case when i.status in ('pago', 'utilizado') then 'recebido' else 'pendente' end,
         i.forma_pagamento::text,
         (coalesce(i.pago_em, i.created_at) at time zone 'America/Sao_Paulo')::date,
         count(*)::integer, sum(i.valor_centavos)::bigint
  from public.ingressos i join public.eventos e on e.id = i.evento_id
  where ((p_campo is null and public.is_admin()) or (p_campo is not null and e.campo_id = p_campo and public.pode_ver_financeiro(p_campo)))
    and (i.status in ('pago', 'utilizado') or (i.status = 'aguardando_pagamento' and (i.expira_em is null or i.expira_em >= now())))
  group by 1, 2, 3, 4, 5, 6;
$$;
revoke execute on function public.gerar_recorrencias(uuid), public.financeiro_ingressos(uuid) from public, anon;
grant execute on function public.gerar_recorrencias(uuid), public.financeiro_ingressos(uuid) to authenticated;

-- ---------- Comprovantes de lançamentos (arquivos privados, pasta = id do campo) ----------
create function public.pasta_campo(p_nome text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return split_part(p_nome, '/', 1)::uuid;
exception when others then return null;
end $$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('financeiro', 'financeiro', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
create policy financeiro_anexo_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'financeiro' and public.pode_editar_financeiro(public.pasta_campo(name)));
create policy financeiro_anexo_select on storage.objects for select to authenticated
  using (bucket_id = 'financeiro' and public.pode_ver_financeiro(public.pasta_campo(name)));

-- ---------- Histórico: registra o campo, para o responsável ver só as movimentações do seu ----------
alter table public.auditoria add column campo_id uuid;
create index auditoria_campo_idx on public.auditoria (campo_id, quando desc);
create or replace function public.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a jsonb; d jsonb; k text; da jsonb := '{}'; dd jsonb := '{}'; v_campo uuid;
begin
  if tg_op <> 'INSERT' then a := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then d := to_jsonb(new); end if;
  begin
    v_campo := coalesce(d ->> 'campo_id', a ->> 'campo_id', case when tg_table_name = 'campos' then coalesce(d ->> 'id', a ->> 'id') end)::uuid;
  exception when others then v_campo := null; end;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(d) loop
      if (a -> k) is distinct from (d -> k) then
        da := da || jsonb_build_object(k, a -> k); dd := dd || jsonb_build_object(k, d -> k);
      end if;
    end loop;
    if dd = '{}'::jsonb then return new; end if;
    insert into public.auditoria (quem, acao, tabela, registro_id, antes, depois, campo_id)
    values ((select auth.uid()), 'alterou', tg_table_name, coalesce(d ->> 'id', d ->> 'evento_id', d ->> 'campo_id'), da, dd, v_campo);
    return new;
  elsif tg_op = 'INSERT' then
    insert into public.auditoria (quem, acao, tabela, registro_id, depois, campo_id)
    values ((select auth.uid()), 'criou', tg_table_name, coalesce(d ->> 'id', d ->> 'evento_id', d ->> 'campo_id'), d, v_campo);
    return new;
  else
    insert into public.auditoria (quem, acao, tabela, registro_id, antes, campo_id)
    values ((select auth.uid()), 'excluiu', tg_table_name, coalesce(a ->> 'id', a ->> 'evento_id', a ->> 'campo_id'), a, v_campo);
    return old;
  end if;
end $$;
create policy auditoria_select_financeiro on public.auditoria for select to authenticated
  using (tabela in ('lancamentos', 'recorrencias', 'categorias_financeiras') and campo_id is not null and public.pode_ver_financeiro(campo_id));

create trigger auditar_recorrencias after insert or update or delete on public.recorrencias for each row execute function public.auditar();
create trigger auditar_categorias after insert or delete on public.categorias_financeiras for each row execute function public.auditar();
create trigger auditar_fin_permissoes after insert or update or delete on public.financeiro_permissoes for each row execute function public.auditar();
