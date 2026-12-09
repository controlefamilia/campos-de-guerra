-- Backup baixado pelo Admin Master: dados de cada tabela, lista de arquivos guardados e o histórico de alterações do banco.
-- Tudo só para Admin Master; cada download fica registrado no histórico de ações.

create or replace function public.backup_tabelas()
returns setof text language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'Só o Admin Master baixa o backup.'; end if;
  return query select c.relname::text from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' order by c.relname;
end $$;

create or replace function public.backup_tabela(p_tabela text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'Só o Admin Master baixa o backup.'; end if;
  if not exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relkind = 'r' and c.relname = p_tabela) then
    raise exception 'Tabela desconhecida.';
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t', p_tabela) into v;
  return v;
end $$;

create or replace function public.backup_arquivos()
returns table (bucket text, caminho text, bytes bigint, criado_em timestamptz) language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'Só o Admin Master baixa o backup.'; end if;
  return query select o.bucket_id::text, o.name::text, (o.metadata->>'size')::bigint, o.created_at from storage.objects o order by o.bucket_id, o.name;
end $$;

create or replace function public.backup_migracoes()
returns table (versao text, nome text, sql text) language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'Só o Admin Master baixa o backup.'; end if;
  insert into public.auditoria (quem, acao, tabela) values ((select auth.uid()), 'baixou o backup', 'backup');
  return query select m.version::text, m.name::text, array_to_string(m.statements, E';\n') from supabase_migrations.schema_migrations m order by m.version;
end $$;

revoke all on function public.backup_tabelas() from public, anon;
revoke all on function public.backup_tabela(text) from public, anon;
revoke all on function public.backup_arquivos() from public, anon;
revoke all on function public.backup_migracoes() from public, anon;
grant execute on function public.backup_tabelas() to authenticated;
grant execute on function public.backup_tabela(text) to authenticated;
grant execute on function public.backup_arquivos() to authenticated;
grant execute on function public.backup_migracoes() to authenticated;
