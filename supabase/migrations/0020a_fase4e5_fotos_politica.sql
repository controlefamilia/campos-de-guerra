create or replace function public.total_fotos_evento(p_evento uuid) returns integer
language sql stable security definer set search_path = '' as $$ select count(*)::integer from public.evento_fotos where evento_id = p_evento; $$;
revoke all on function public.total_fotos_evento(uuid) from public, anon;
grant execute on function public.total_fotos_evento(uuid) to authenticated;
alter policy evento_fotos_insert on public.evento_fotos
  with check (public.tem_permissao('eventos.gerenciar', public.campo_do_evento(evento_id)) and path like 'eventos/' || evento_id || '/%' and public.total_fotos_evento(evento_id) < 40);
