-- Gerente enxerga nome e contato de clientes e colaboradores dos eventos dos seus campos
create or replace function public.pode_ver_cliente(p_cliente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ingressos i
    join public.eventos e on e.id = i.evento_id
    where i.cliente_id = p_cliente and public.gerencia_campo(e.campo_id)
  ) or exists (
    select 1 from public.evento_colaboradores c
    join public.eventos e on e.id = c.evento_id
    where c.user_id = p_cliente and public.gerencia_campo(e.campo_id)
  );
$$;
