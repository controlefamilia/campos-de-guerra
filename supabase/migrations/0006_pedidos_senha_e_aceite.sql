-- Pedido de nova senha feito pelo próprio site (sem depender de e-mail) e registro do aceite do termo na compra
create table public.pedidos_senha (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  atendido boolean not null default false,
  atendido_em timestamptz,
  created_at timestamptz not null default now()
);
create index pedidos_senha_pendentes_idx on public.pedidos_senha (created_at desc) where not atendido;
revoke all on public.pedidos_senha from anon, authenticated;
grant select, update on public.pedidos_senha to authenticated;
alter table public.pedidos_senha enable row level security;
create policy pedidos_senha_select on public.pedidos_senha for select to authenticated using (public.is_admin());
create policy pedidos_senha_update on public.pedidos_senha for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Qualquer visitante pode pedir; a resposta é sempre a mesma, para não revelar quem tem cadastro
create function public.pedir_nova_senha(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(trim(coalesce(p_email, '')));
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200 then return; end if;
  if exists (select 1 from public.pedidos_senha where email = v_email and not atendido and created_at > now() - interval '30 minutes') then return; end if;
  if (select count(*) from public.pedidos_senha where created_at > now() - interval '1 hour') >= 40 then return; end if;
  if not exists (select 1 from public.profiles where lower(email) = v_email) then return; end if;
  insert into public.pedidos_senha (email) values (v_email);
end $$;
revoke execute on function public.pedir_nova_senha(text) from public;
grant execute on function public.pedir_nova_senha(text) to anon, authenticated;

alter table public.ingressos add column termo_aceito_em timestamptz default now();
