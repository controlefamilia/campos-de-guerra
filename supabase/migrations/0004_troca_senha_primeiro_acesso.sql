-- Usuários cadastrados pelo Admin Master trocam a senha no primeiro acesso
alter table public.profiles add column precisa_trocar_senha boolean not null default false;

create function public.senha_trocada() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set precisa_trocar_senha = false where id = (select auth.uid());
$$;
revoke execute on function public.senha_trocada() from public, anon;
grant execute on function public.senha_trocada() to authenticated;
