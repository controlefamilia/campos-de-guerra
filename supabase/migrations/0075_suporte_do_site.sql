-- Suporte do site: pessoas que ajudam o Admin Master e só veem o que ele liberar.
-- Também organiza o cadastro: ligar um Comando a um campo e aprovar o campo em um passo só.

create table if not exists public.suporte_site (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  permissoes text[] not null default '{}',
  ativo boolean not null default true,
  criado_por uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.suporte_site enable row level security;
revoke all on public.suporte_site from anon, authenticated;
grant select, insert, update, delete on public.suporte_site to authenticated;
create policy suporte_site_ver on public.suporte_site for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy suporte_site_admin on public.suporte_site for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Admin pode tudo; Suporte só o que estiver marcado
create or replace function public.pode_suporte(p_chave text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.suporte_site s
    where s.user_id = (select auth.uid()) and s.ativo and (p_chave = any (s.permissoes) or p_chave = '*'));
$$;
grant execute on function public.pode_suporte(text) to authenticated;

-- O que o Suporte pode ler, conforme o que foi liberado
create policy chamados_ver_suporte on public.chamados for select to authenticated using (public.pode_suporte('chamados'));
create policy chamados_responder_suporte on public.chamados for update to authenticated using (public.pode_suporte('chamados')) with check (public.pode_suporte('chamados'));
create policy denuncias_ver_suporte on public.denuncias for select to authenticated using (public.pode_suporte('moderacao'));
create policy profiles_ver_suporte on public.profiles for select to authenticated using (public.pode_suporte('*'));
create policy campos_ver_suporte on public.campos for select to authenticated using (public.pode_suporte('campos') or public.pode_suporte('comandos'));
create policy eventos_ver_suporte on public.eventos for select to authenticated using (public.pode_suporte('campos'));
create policy campo_gerentes_ver_suporte on public.campo_gerentes for select to authenticated using (public.pode_suporte('comandos') or public.pode_suporte('campos'));
create policy parceiros_ver_suporte on public.parceiros for select to authenticated using (public.pode_suporte('lojistas'));
create policy loja_faturas_ver_suporte on public.loja_faturas for select to authenticated using (public.pode_suporte('lojistas'));
create policy lojas_integracoes_ver_suporte on public.lojas_integracoes for select to authenticated using (public.pode_suporte('lojistas'));
create policy parceiro_usuarios_ver_suporte on public.parceiro_usuarios for select to authenticated using (public.pode_suporte('lojistas'));

-- Moderação e menores: as funções que já existiam passam a aceitar o Suporte liberado
do $$
declare f record; corpo text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('denuncias_abertas', 'moderar_denuncia', 'reativar_perfil', 'menor_conferir', 'menores_para_conferir') loop
    corpo := pg_get_functiondef(f.oid);
    corpo := regexp_replace(corpo, '(public\.)?is_admin\(\)',
      case when f.proname like 'menor%' then 'public.pode_suporte(''menores'')' else 'public.pode_suporte(''moderacao'')' end, 'g');
    execute corpo;
  end loop;
end $$;

-- Painéis do Admin também servem ao Suporte (só leitura)
do $$
declare corpo text;
begin
  corpo := pg_get_functiondef('public.admin_painel()'::regprocedure);
  corpo := replace(corpo, 'if not public.is_admin() then', 'if not (public.pode_suporte(''painel'') or public.pode_suporte(''comandos'') or public.pode_suporte(''operadores'') or public.pode_suporte(''campos'')) then');
  execute corpo;
  corpo := pg_get_functiondef('public.admin_equipes_campos()'::regprocedure);
  corpo := replace(corpo, 'if not public.is_admin() then', 'if not public.pode_suporte(''comandos'') then');
  execute corpo;
end $$;

-- Unidades (times de operadores) para a aba do Admin
create or replace function public.admin_unidades()
returns table (id uuid, nome text, sigla text, tipo text, cidade text, uf text, ativa boolean, publica boolean, recrutando boolean, membros int, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pode_suporte('operadores') then raise exception 'Sem acesso às unidades.'; end if;
  return query select e.id, e.nome, e.sigla, e.tipo, e.cidade, e.uf, e.ativa, e.publica, e.recrutando,
    (select count(*)::int from equipe_membros m where m.equipe_id = e.id), e.created_at
  from equipes e order by e.nome;
end; $$;

-- Ligar ou desligar um Comando de um campo, com todas as permissões do campo, em um passo
create or replace function public.admin_vincular_comando(p_user uuid, p_campo uuid, p_ligar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Só o Admin Master define o Comando de um campo.'; end if;
  if p_ligar then
    update profiles set papel = 'gerente' where id = p_user and papel = 'cliente';
    insert into campo_gerentes (campo_id, user_id) values (p_campo, p_user) on conflict do nothing;
    insert into permissoes (user_id, campo_id, chave, concedido_por)
      select p_user, p_campo, c.chave, auth.uid() from permissoes_catalogo c on conflict do nothing;
  else
    delete from campo_gerentes where campo_id = p_campo and user_id = p_user;
    delete from permissoes where campo_id = p_campo and user_id = p_user;
  end if;
end; $$;

create or replace function public.admin_aprovar_campo(p_campo uuid, p_aprovado boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Só o Admin Master aprova campos.'; end if;
  update campos set aprovado = p_aprovado where id = p_campo;
end; $$;

-- Ficha de uma pessoa para o Admin: tudo o que ela é no site, em uma chamada
create or replace function public.admin_ficha(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Só o Admin Master abre a ficha completa.'; end if;
  return jsonb_build_object(
    'perfil', (select to_jsonb(p) - 'bio' from (select id, nome, email, telefone, papel, codigo, usuario, nickname, cidade, uf, avatar_path, created_at, perfil_suspenso, menor_status from profiles where id = p_user) p),
    'campos_comando', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'aprovado', c.aprovado, 'ativo', c.ativo) order by c.nome), '[]')
                       from campo_gerentes g join campos c on c.id = g.campo_id where g.user_id = p_user),
    'campos_equipe', (select coalesce(jsonb_agg(x order by x->>'nome'), '[]') from (
        select jsonb_build_object('id', c.id, 'nome', c.nome, 'permissoes', count(pe.chave),
          'funcao', (select cf.funcao from colaborador_funcoes cf where cf.campo_id = c.id and cf.user_id = p_user limit 1)) x
        from permissoes pe join campos c on c.id = pe.campo_id
        where pe.user_id = p_user and not exists (select 1 from campo_gerentes g where g.campo_id = c.id and g.user_id = p_user)
        group by c.id, c.nome) z),
    'suporte', (select to_jsonb(s) from suporte_site s where s.user_id = p_user),
    'lojas', (select coalesce(jsonb_agg(jsonb_build_object('id', pa.id, 'nome', pa.nome, 'ativo', pa.ativo) order by pa.nome), '[]')
              from parceiro_usuarios pu join parceiros pa on pa.id = pu.parceiro_id where pu.user_id = p_user)
  );
end; $$;

revoke all on function public.admin_unidades(), public.admin_vincular_comando(uuid, uuid, boolean), public.admin_aprovar_campo(uuid, boolean), public.admin_ficha(uuid) from public, anon;
grant execute on function public.admin_unidades(), public.admin_vincular_comando(uuid, uuid, boolean), public.admin_aprovar_campo(uuid, boolean), public.admin_ficha(uuid) to authenticated;

-- Suporte liberado para menores vê os documentos enviados pelos responsáveis
create policy documentos_ver_suporte on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.pode_suporte('menores'));
