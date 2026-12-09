-- Encerra as sessões abertas de um usuário: os aparelhos conectados deixam de renovar o acesso (vale em até uma hora, quando o acesso atual expira)
create function public.encerrar_sessoes(p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not (public.is_admin() or p_user = (select auth.uid())) then raise exception 'Sem permissão.'; end if;
  update auth.refresh_tokens set revoked = true, updated_at = now() where user_id = p_user::text and not revoked;
  update auth.sessions set not_after = now() where user_id = p_user and (not_after is null or not_after > now());
  get diagnostics v_n = row_count;
  insert into public.auditoria (quem, acao, tabela, registro_id) values ((select auth.uid()), 'encerrou as sessões', 'profiles', p_user::text);
  return v_n;
end $$;
revoke execute on function public.encerrar_sessoes(uuid) from public, anon;
grant execute on function public.encerrar_sessoes(uuid) to authenticated;
