-- Central de permissões: negar por padrão. O Admin Master marca as permissões dos gerentes em cada campo;
-- o gerente com "equipe.gerenciar" marca as dos colaboradores do seu campo, limitado ao que ele mesmo tem.
create table public.permissoes_catalogo (
  chave text primary key,
  modulo text not null,
  rotulo text not null,
  ordem integer not null
);
insert into public.permissoes_catalogo (chave, modulo, rotulo, ordem) values
  ('campo.editar', 'Campo', 'Editar dados do campo, localização e chave Pix', 10),
  ('eventos.gerenciar', 'Eventos', 'Criar, editar, publicar e cancelar eventos', 20),
  ('ingressos.ver', 'Inscrições', 'Ver inscritos e contatos dos jogadores', 30),
  ('ingressos.confirmar_pagamento', 'Inscrições', 'Confirmar pagamentos (Pix e dinheiro)', 31),
  ('ingressos.cancelar', 'Inscrições', 'Cancelar ingressos', 32),
  ('portaria.ler_qr', 'Portaria', 'Ler QR Code e registrar entrada', 40),
  ('financeiro.ver', 'Financeiro', 'Ver o financeiro do campo', 50),
  ('financeiro.editar', 'Financeiro', 'Lançar, pagar e compartilhar o financeiro', 51),
  ('equipe.gerenciar', 'Equipe', 'Adicionar colaboradores e definir as permissões deles', 60);

create table public.permissoes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  campo_id uuid not null references public.campos (id) on delete cascade,
  chave text not null references public.permissoes_catalogo (chave) on delete cascade,
  concedido_por uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, campo_id, chave)
);
create index permissoes_campo_idx on public.permissoes (campo_id, chave);
create index permissoes_concedido_por_idx on public.permissoes (concedido_por);

create function public.tem_grant(p_chave text, p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.permissoes where user_id = (select auth.uid()) and campo_id = p_campo and chave = p_chave);
$$;
-- O Admin Master opera qualquer campo, menos o financeiro (que depende do compartilhamento do campo)
create function public.tem_permissao(p_chave text, p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (public.is_admin() and p_chave not like 'financeiro.%') or public.tem_grant(p_chave, p_campo);
$$;
create function public.tem_acesso_campo(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (select 1 from public.permissoes where user_id = (select auth.uid()) and campo_id = p_campo);
$$;
create function public.campo_do_evento(p_evento uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select campo_id from public.eventos where id = p_evento;
$$;
create function public.minhas_permissoes(p_campo uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select case when public.is_admin()
    then (select coalesce(array_agg(chave), '{}') from public.permissoes_catalogo
          where chave not like 'financeiro.%' or (chave = 'financeiro.ver' and exists (select 1 from public.campos where id = p_campo and financeiro_visivel_plataforma)))
    else (select coalesce(array_agg(chave), '{}') from public.permissoes where user_id = (select auth.uid()) and campo_id = p_campo) end;
$$;
-- Quem pode marcar ou desmarcar uma permissão de outra pessoa
create function public.pode_conceder(p_user uuid, p_campo uuid, p_chave text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (
    p_user <> (select auth.uid())
    and p_chave <> 'equipe.gerenciar'
    and public.tem_grant('equipe.gerenciar', p_campo)
    and public.tem_grant(p_chave, p_campo)
    and not exists (select 1 from public.permissoes where user_id = p_user and campo_id = p_campo and chave = 'equipe.gerenciar'));
$$;
revoke execute on function public.tem_grant(text, uuid), public.tem_permissao(text, uuid), public.tem_acesso_campo(uuid), public.campo_do_evento(uuid),
  public.minhas_permissoes(uuid), public.pode_conceder(uuid, uuid, text) from public, anon;
grant execute on function public.tem_grant(text, uuid), public.tem_permissao(text, uuid), public.tem_acesso_campo(uuid), public.campo_do_evento(uuid),
  public.minhas_permissoes(uuid), public.pode_conceder(uuid, uuid, text) to authenticated;

revoke all on public.permissoes_catalogo, public.permissoes from anon, authenticated;
grant select on public.permissoes_catalogo to authenticated;
grant select, insert, delete on public.permissoes to authenticated;
alter table public.permissoes_catalogo enable row level security;
alter table public.permissoes enable row level security;
create policy catalogo_select on public.permissoes_catalogo for select to authenticated using (true);
create policy permissoes_select on public.permissoes for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin() or public.tem_grant('equipe.gerenciar', campo_id));
create policy permissoes_insert on public.permissoes for insert to authenticated with check (public.pode_conceder(user_id, campo_id, chave));
create policy permissoes_delete on public.permissoes for delete to authenticated using (public.pode_conceder(user_id, campo_id, chave));
create trigger auditar_permissoes after insert or delete on public.permissoes for each row execute function public.auditar();

-- Quem já era gerente de um campo mantém tudo marcado (o Admin Master pode desmarcar depois)
insert into public.permissoes (user_id, campo_id, chave, concedido_por)
select g.user_id, g.campo_id, c.chave, null
from public.campo_gerentes g join public.profiles p on p.id = g.user_id and p.papel = 'gerente' cross join public.permissoes_catalogo c
on conflict do nothing;

-- ---------- Funções existentes passam a consultar a central ----------
create or replace function public.gerencia_campo(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select public.tem_acesso_campo(p_campo); $$;

create or replace function public.gerente_do_campo(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select public.tem_grant('equipe.gerenciar', p_campo); $$;

create or replace function public.pode_ler_qr(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_permissao('portaria.ler_qr', public.campo_do_evento(p_evento)) or exists (
    select 1 from public.evento_colaboradores where evento_id = p_evento and user_id = (select auth.uid()) and pode_ler_qr);
$$;
create or replace function public.pode_receber(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_permissao('ingressos.confirmar_pagamento', public.campo_do_evento(p_evento)) or exists (
    select 1 from public.evento_colaboradores where evento_id = p_evento and user_id = (select auth.uid()) and pode_receber_dinheiro);
$$;
create or replace function public.pode_ver_financeiro(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_grant('financeiro.ver', p_campo) or public.tem_grant('financeiro.editar', p_campo)
    or (public.is_admin() and exists (select 1 from public.campos where id = p_campo and financeiro_visivel_plataforma));
$$;
create or replace function public.pode_editar_financeiro(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select public.tem_grant('financeiro.editar', p_campo); $$;

create or replace function public.pode_ver_cliente(p_cliente uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ingressos i join public.eventos e on e.id = i.evento_id
                 where i.cliente_id = p_cliente and public.tem_permissao('ingressos.ver', e.campo_id))
      or exists (select 1 from public.evento_colaboradores c join public.eventos e on e.id = c.evento_id
                 where c.user_id = p_cliente and public.tem_permissao('equipe.gerenciar', e.campo_id))
      or exists (select 1 from public.permissoes pm where pm.user_id = p_cliente and public.tem_permissao('equipe.gerenciar', pm.campo_id));
$$;

create or replace function public.proteger_aprovacao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then new.aprovado := false; else new.aprovado := old.aprovado; end if;
  end if;
  if tg_op = 'INSERT' then
    new.financeiro_visivel_plataforma := false;
  elsif not public.tem_grant('financeiro.editar', new.id) then
    new.financeiro_visivel_plataforma := old.financeiro_visivel_plataforma;
  end if;
  return new;
end $$;

-- Gerente que cadastra o próprio campo recebe as permissões desse campo (ele é o dono); o campo segue aguardando aprovação
create or replace function public.handle_novo_campo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null then
    insert into public.campo_gerentes (campo_id, user_id) values (new.id, new.created_by) on conflict do nothing;
    if exists (select 1 from public.profiles where id = new.created_by and papel = 'gerente') then
      insert into public.permissoes (user_id, campo_id, chave, concedido_por)
      select new.created_by, new.id, chave, null from public.permissoes_catalogo on conflict do nothing;
    end if;
  end if;
  return new;
end $$;

create or replace function public.buscar_usuario_por_email(p_email text) returns table (id uuid, nome text, email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_admin() or exists (select 1 from public.permissoes pm where pm.user_id = (select auth.uid()) and pm.chave = 'equipe.gerenciar')) then
    raise exception 'Sem permissão.';
  end if;
  return query select p.id, p.nome, p.email from public.profiles p where lower(p.email) = lower(trim(p_email));
end $$;

create or replace function public.cancelar_ingresso(p_ingresso uuid, p_motivo text default null) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos; v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if v_ing.status = 'cancelado' then raise exception 'Ingresso já cancelado.'; end if;
  if public.tem_permissao('ingressos.cancelar', public.campo_do_evento(v_ing.evento_id)) then
    if v_ing.status = 'utilizado' then raise exception 'Ingresso já utilizado.'; end if;
    if v_ing.status = 'pago' and v_motivo is null then raise exception 'Informe o motivo para cancelar um ingresso pago.'; end if;
  elsif v_ing.cliente_id = (select auth.uid()) then
    if v_ing.status <> 'aguardando_pagamento' then raise exception 'Só é possível cancelar antes do pagamento.'; end if;
    v_motivo := coalesce(v_motivo, 'Cancelado pelo cliente');
  else
    raise exception 'Sem permissão.';
  end if;
  update public.ingressos set status = 'cancelado', cancelado_motivo = v_motivo, cancelado_em = now(), cancelado_por = (select auth.uid())
  where id = p_ingresso returning * into v_ing;
  return v_ing;
end $$;

-- ---------- Regras de acesso por ação ----------
alter policy campos_update on public.campos using (public.tem_permissao('campo.editar', id)) with check (public.tem_permissao('campo.editar', id));
alter policy eventos_insert on public.eventos with check (public.tem_permissao('eventos.gerenciar', campo_id));
alter policy eventos_update on public.eventos using (public.tem_permissao('eventos.gerenciar', campo_id)) with check (public.tem_permissao('eventos.gerenciar', campo_id));
alter policy eventos_delete on public.eventos using (public.tem_permissao('eventos.gerenciar', campo_id));
alter policy ingressos_select on public.ingressos using (cliente_id = (select auth.uid()) or public.tem_permissao('ingressos.ver', public.campo_do_evento(evento_id)));
alter policy evento_colaboradores_select on public.evento_colaboradores using (user_id = (select auth.uid()) or public.tem_permissao('equipe.gerenciar', public.campo_do_evento(evento_id)));
alter policy evento_colaboradores_insert on public.evento_colaboradores with check (public.tem_permissao('equipe.gerenciar', public.campo_do_evento(evento_id)));
alter policy evento_colaboradores_update on public.evento_colaboradores using (public.tem_permissao('equipe.gerenciar', public.campo_do_evento(evento_id))) with check (public.tem_permissao('equipe.gerenciar', public.campo_do_evento(evento_id)));
alter policy evento_colaboradores_delete on public.evento_colaboradores using (public.tem_permissao('equipe.gerenciar', public.campo_do_evento(evento_id)));
