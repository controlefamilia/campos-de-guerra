-- Ficha do usuário no Admin: último acesso, origem, aparelho, app e o que a pessoa já fez na plataforma
create or replace function public.admin_usuario_atividade(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master vê a atividade.'; end if;
  return jsonb_build_object(
    'ultimo_login', (select last_sign_in_at from auth.users where id = p_user),
    'ultimo_acesso', (select max(criado_em) from public.acessos where user_id = p_user),
    'visitas_30d', (select count(distinct sessao) from public.acessos where user_id = p_user and criado_em > now() - interval '30 days'),
    'paginas_30d', (select count(*) from public.acessos where user_id = p_user and criado_em > now() - interval '30 days'),
    'primeira', (select jsonb_build_object('quando', criado_em, 'origem', origem, 'campanha', utm_campaign) from public.acessos where user_id = p_user order by criado_em limit 1),
    'usa_app', exists (select 1 from public.acessos where user_id = p_user and app),
    'aparelho', (select dispositivo from public.acessos where user_id = p_user and dispositivo is not null order by criado_em desc limit 1),
    'cidade', (select concat_ws(' - ', cidade, uf) from public.acessos where user_id = p_user and cidade is not null order by criado_em desc limit 1),
    'ultimas', coalesce((select jsonb_agg(x) from (select jsonb_build_object('pagina', pagina, 'quando', criado_em) x from public.acessos where user_id = p_user order by criado_em desc limit 6) z), '[]'),
    'ingressos', (select count(*) from public.ingressos where (cliente_id = p_user or comprador_id = p_user)),
    'ingressos_pagos', (select count(*) from public.ingressos where (cliente_id = p_user or comprador_id = p_user) and pago_em is not null),
    'presencas', (select count(*) from public.ingressos where cliente_id = p_user and checkin_em is not null),
    'alugueis', (select count(*) from public.locacoes where cliente_id = p_user),
    'interesse', (select jsonb_build_object('status', status, 'tipo', tipo, 'quando', criado_em) from public.interessados where user_id = p_user order by criado_em desc limit 1)
  );
end $$;
revoke all on function public.admin_usuario_atividade(uuid) from public;
grant execute on function public.admin_usuario_atividade(uuid) to authenticated;
