-- Backup semanal automático: devolve tudo num só JSON (dados de todas as tabelas, lista de arquivos e alterações do banco).
-- Não pode ser chamada pelo site: nenhum login (nem o Admin Master) tem acesso. Só a administração do banco executa.
create or replace function public.backup_completo_servico()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t text; v jsonb; dados jsonb := '{}'::jsonb;
begin
  for t in select c.relname::text from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' order by c.relname loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into v;
    dados := dados || jsonb_build_object(t, v);
  end loop;
  return jsonb_build_object(
    'gerado_em', now(),
    'dados', dados,
    'arquivos', (select coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'caminho', o.name, 'bytes', (o.metadata->>'size')::bigint, 'criado_em', o.created_at) order by o.bucket_id, o.name), '[]'::jsonb) from storage.objects o),
    'migracoes', (select coalesce(jsonb_agg(jsonb_build_object('versao', m.version, 'nome', m.name, 'sql', array_to_string(m.statements, E';\n')) order by m.version), '[]'::jsonb) from supabase_migrations.schema_migrations m));
end $$;
revoke all on function public.backup_completo_servico() from public, anon, authenticated;
