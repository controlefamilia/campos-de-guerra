-- Fase 6: patrocinadores e lojas parceiras (espaço de divulgação com métricas agregadas), fidelidade com benefício garantido e avisos dentro do site.
insert into public.permissoes_catalogo (chave, modulo, rotulo, ordem) values ('fidelidade.gerenciar', 'Fidelidade', 'Criar campanhas de fidelidade e entregar benefícios', 80);

-- ---------- Parceiros ----------
create table public.parceiros (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 80),
  tipo text not null check (tipo in ('patrocinador', 'loja')),
  categoria text check (categoria is null or length(categoria) <= 60),
  descricao text check (descricao is null or length(descricao) <= 600),
  site_url text not null check (site_url ~* '^https://[^\s]+$' and length(site_url) <= 300),
  logo_path text, banner_path text, cidade text, uf text check (uf is null or length(uf) = 2),
  cota text check (cota is null or length(cota) <= 40), destaque boolean not null default false, ordem integer not null default 0,
  ativo boolean not null default true, contrato_inicio date, contrato_fim date,
  temporada_id uuid references public.temporadas(id) on delete set null,
  notas_internas text check (notas_internas is null or length(notas_internas) <= 2000),
  created_at timestamptz not null default now(), criado_por uuid default auth.uid() references public.profiles(id) on delete set null);
create index parceiros_temporada_idx on public.parceiros (temporada_id);
create index parceiros_criado_por_idx on public.parceiros (criado_por);
create table public.parceiro_metricas (
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  dia date not null, local text not null check (local in ('home', 'lojas', 'hall', 'evento', 'rodape')),
  impressoes integer not null default 0, cliques integer not null default 0,
  primary key (parceiro_id, dia, local));
alter table public.parceiros enable row level security;
alter table public.parceiro_metricas enable row level security;
create policy parceiros_admin on public.parceiros for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy parceiro_metricas_admin on public.parceiro_metricas for select to authenticated using (public.is_admin());
revoke all on public.parceiros, public.parceiro_metricas from anon, authenticated;
grant select, insert, update on public.parceiros to authenticated;
grant select on public.parceiro_metricas to authenticated;
create trigger auditar_parceiros after insert or update on public.parceiros for each row execute function public.auditar();

create or replace function public.parceiros_ativos(p_tipo text default null, p_temporada uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'tipo', p.tipo, 'categoria', p.categoria, 'descricao', p.descricao, 'site_url', p.site_url,
    'logo_path', p.logo_path, 'banner_path', p.banner_path, 'cidade', p.cidade, 'uf', p.uf, 'cota', p.cota, 'destaque', p.destaque) order by p.destaque desc, p.ordem, lower(p.nome)), '[]'::jsonb)
  from public.parceiros p
  where p.ativo and (p.contrato_inicio is null or p.contrato_inicio <= current_date) and (p.contrato_fim is null or p.contrato_fim >= current_date)
    and (p_tipo is null or p.tipo = p_tipo) and (p_temporada is null or p.temporada_id = p_temporada);
$$;
grant execute on function public.parceiros_ativos(text, uuid) to anon, authenticated;

-- Só contagem agregada por dia e por lugar do site: nada de quem viu ou clicou.
create or replace function public.registrar_parceiro(p_ids uuid[], p_local text, p_clique boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) not between 1 and 30 or p_local not in ('home', 'lojas', 'hall', 'evento', 'rodape') then return; end if;
  insert into public.parceiro_metricas (parceiro_id, dia, local, impressoes, cliques)
  select p.id, current_date, p_local, case when p_clique then 0 else 1 end, case when p_clique then 1 else 0 end
  from public.parceiros p where p.id = any (p_ids) and p.ativo
  on conflict (parceiro_id, dia, local) do update set impressoes = public.parceiro_metricas.impressoes + excluded.impressoes, cliques = public.parceiro_metricas.cliques + excluded.cliques;
end $$;
grant execute on function public.registrar_parceiro(uuid[], text, boolean) to anon, authenticated;

create or replace function public.pode_gerir_midia(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_tipo text := split_part(p_nome, '/', 1); v_id uuid;
begin
  begin v_id := split_part(p_nome, '/', 2)::uuid; exception when others then return false; end;
  if v_tipo = 'campos' then return public.tem_permissao('campo.editar', v_id);
  elsif v_tipo = 'eventos' then return public.tem_permissao('eventos.gerenciar', public.campo_do_evento(v_id));
  elsif v_tipo = 'perfis' then return v_id = (select auth.uid());
  elsif v_tipo = 'equipes' then return coalesce(public.cargo_na_equipe(v_id) in ('comandante', 'subcomandante'), false);
  elsif v_tipo in ('temporadas', 'parceiros') then return public.is_admin();
  end if;
  return false;
end $$;

-- ---------- Fidelidade: benefício garantido a quem cumpre a meta (sem sorteio) ----------
create table public.campanhas (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid references public.campos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 3 and 80),
  regras text check (regras is null or length(regras) <= 2000),
  beneficio text not null check (length(trim(beneficio)) between 3 and 200),
  meta_jogos integer not null check (meta_jogos between 1 and 200),
  inicio date not null, fim date not null, check (fim >= inicio),
  estoque integer check (estoque is null or estoque >= 0),
  tipo text not null default 'garantido' check (tipo = 'garantido'),
  status text not null default 'rascunho' check (status in ('rascunho', 'ativa', 'encerrada')),
  parceiro_id uuid references public.parceiros(id) on delete set null,
  created_at timestamptz not null default now(), criado_por uuid default auth.uid() references public.profiles(id) on delete set null);
create index campanhas_campo_idx on public.campanhas (campo_id);
create index campanhas_parceiro_idx on public.campanhas (parceiro_id);
create index campanhas_criado_por_idx on public.campanhas (criado_por);
create table public.resgates (
  id uuid primary key default gen_random_uuid(),
  campanha_id uuid not null references public.campanhas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  codigo text not null default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  status text not null default 'solicitado' check (status in ('solicitado', 'entregue', 'cancelado')),
  created_at timestamptz not null default now(), entregue_em timestamptz, entregue_por uuid references public.profiles(id) on delete set null,
  unique (campanha_id, user_id));
create index resgates_user_idx on public.resgates (user_id);
create index resgates_entregue_por_idx on public.resgates (entregue_por);
alter table public.campanhas enable row level security;
alter table public.resgates enable row level security;
create or replace function public.pode_campanha(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_campo is null then public.is_admin() else public.tem_permissao('fidelidade.gerenciar', p_campo) end;
$$;
grant execute on function public.pode_campanha(uuid) to authenticated;
create policy campanhas_select on public.campanhas for select using (status <> 'rascunho' or public.pode_campanha(campo_id));
create policy campanhas_insert on public.campanhas for insert to authenticated with check (public.pode_campanha(campo_id));
create policy campanhas_update on public.campanhas for update to authenticated using (public.pode_campanha(campo_id)) with check (public.pode_campanha(campo_id));
create policy resgates_select on public.resgates for select to authenticated
  using (user_id = (select auth.uid()) or public.pode_campanha((select c.campo_id from public.campanhas c where c.id = campanha_id)));
revoke all on public.campanhas, public.resgates from anon, authenticated;
grant select on public.campanhas to anon, authenticated;
grant insert, update on public.campanhas to authenticated;
grant select on public.resgates to authenticated;
create trigger auditar_campanhas after insert or update on public.campanhas for each row execute function public.auditar();

-- Conta eventos distintos com presença do próprio jogador, não quantidade de ingressos.
create or replace function public.progresso_campanha(p_campanha uuid, p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(distinct e.id)::integer
  from public.campanhas c join public.eventos e on e.data_inicio::date between c.inicio and c.fim and (c.campo_id is null or e.campo_id = c.campo_id)
    join public.ingressos i on i.evento_id = e.id and i.cliente_id = p_user and i.status = 'utilizado' and i.checkin_em is not null
    join public.profiles p on p.id = i.cliente_id and (i.participante_nome is null or i.participante_nome = p.nome)
  where c.id = p_campanha;
$$;
revoke all on function public.progresso_campanha(uuid, uuid) from public, anon, authenticated;

create or replace function public.campanhas_ativas(p_campo uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'regras', c.regras, 'beneficio', c.beneficio, 'meta', c.meta_jogos, 'inicio', c.inicio, 'fim', c.fim, 'status', c.status,
    'campo_id', c.campo_id, 'campo', (select nome from public.campos where id = c.campo_id), 'parceiro', (select p.nome from public.parceiros p where p.id = c.parceiro_id and p.ativo),
    'restam', case when c.estoque is not null then greatest(c.estoque - (select count(*) from public.resgates r where r.campanha_id = c.id and r.status <> 'cancelado'), 0) end,
    'progresso', case when (select auth.uid()) is not null then public.progresso_campanha(c.id, (select auth.uid())) end,
    'resgate', (select jsonb_build_object('codigo', r.codigo, 'status', r.status) from public.resgates r where r.campanha_id = c.id and r.user_id = (select auth.uid()))) order by c.fim), '[]'::jsonb)
  from public.campanhas c
  where (c.status = 'ativa' or (c.status = 'encerrada' and exists (select 1 from public.resgates r where r.campanha_id = c.id and r.user_id = (select auth.uid()))))
    and (p_campo is null or c.campo_id = p_campo);
$$;
grant execute on function public.campanhas_ativas(uuid) to anon, authenticated;

create or replace function public.resgatar_beneficio(p_campanha uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); c public.campanhas; v_codigo text;
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  select * into c from public.campanhas where id = p_campanha for update;
  if not found or c.status <> 'ativa' then raise exception 'Campanha indisponível.'; end if;
  if current_date > c.fim + 30 then raise exception 'O prazo para pedir este benefício terminou.'; end if;
  if exists (select 1 from public.resgates where campanha_id = p_campanha and user_id = v_uid) then raise exception 'Você já pediu este benefício.'; end if;
  if public.progresso_campanha(p_campanha, v_uid) < c.meta_jogos then raise exception 'Você ainda não atingiu a meta desta campanha.'; end if;
  if c.estoque is not null and (select count(*) from public.resgates where campanha_id = p_campanha and status <> 'cancelado') >= c.estoque then raise exception 'Os benefícios desta campanha acabaram.'; end if;
  insert into public.resgates (campanha_id, user_id) values (p_campanha, v_uid) returning codigo into v_codigo;
  return v_codigo;
end $$;
revoke all on function public.resgatar_beneficio(uuid) from public, anon;
grant execute on function public.resgatar_beneficio(uuid) to authenticated;

create or replace function public.resgates_da_campanha(p_campanha uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'codigo', r.codigo, 'status', r.status, 'nome', p.nome, 'nickname', p.nickname, 'telefone', p.telefone, 'created_at', r.created_at, 'entregue_em', r.entregue_em) order by r.created_at), '[]'::jsonb)
  from public.resgates r join public.profiles p on p.id = r.user_id join public.campanhas c on c.id = r.campanha_id
  where r.campanha_id = p_campanha and public.pode_campanha(c.campo_id);
$$;
revoke all on function public.resgates_da_campanha(uuid) from public, anon;
grant execute on function public.resgates_da_campanha(uuid) to authenticated;

create or replace function public.entregar_beneficio(p_resgate uuid, p_entregue boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.resgates r set status = case when p_entregue then 'entregue' else 'cancelado' end, entregue_em = case when p_entregue then now() end, entregue_por = (select auth.uid())
  where r.id = p_resgate and r.status = 'solicitado' and public.pode_campanha((select c.campo_id from public.campanhas c where c.id = r.campanha_id));
  if not found then raise exception 'Pedido não encontrado, já tratado ou sem permissão.'; end if;
end $$;
revoke all on function public.entregar_beneficio(uuid, boolean) from public, anon;
grant execute on function public.entregar_beneficio(uuid, boolean) to authenticated;

-- ---------- Avisos dentro do site ----------
alter table public.profiles add column avisos_desligados text[] not null default '{}';
create table public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tipo text not null check (tipo in ('pagamento', 'ingresso', 'vaga', 'convite', 'resultado', 'patente', 'conquista', 'beneficio', 'evento', 'sistema')),
  titulo text not null, texto text, link text, lida_em timestamptz, created_at timestamptz not null default now());
create index notificacoes_user_idx on public.notificacoes (user_id, created_at desc);
alter table public.notificacoes enable row level security;
create policy notificacoes_select on public.notificacoes for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.notificacoes from anon, authenticated;
grant select on public.notificacoes to authenticated;

-- Avisos opcionais (evento, conquista, patente, beneficio) respeitam a preferência; os demais são transacionais.
create or replace function public.notificar(p_user uuid, p_tipo text, p_titulo text, p_texto text default null, p_link text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  if p_tipo in ('evento', 'conquista', 'patente', 'beneficio') and exists (select 1 from public.profiles where id = p_user and p_tipo = any (avisos_desligados)) then return; end if;
  if (select count(*) from public.notificacoes where user_id = p_user and created_at > now() - interval '1 hour') >= 40 then return; end if;
  insert into public.notificacoes (user_id, tipo, titulo, texto, link) values (p_user, p_tipo, left(p_titulo, 120), left(p_texto, 400), p_link);
end $$;
revoke all on function public.notificar(uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.gatilho_avisos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_titulo text; u record;
begin
  if tg_table_name = 'ingressos' then
    if new.cliente_id is not null and new.status is distinct from old.status then
      select titulo into v_titulo from public.eventos where id = new.evento_id;
      if new.status = 'pago' then perform public.notificar(new.cliente_id, 'pagamento', 'Pagamento confirmado', 'Seu ingresso para ' || v_titulo || ' está liberado. O QR Code está em Meus ingressos.', '#/ingressos');
      elsif new.status = 'cancelado' and new.cancelado_por is distinct from new.cliente_id then
        perform public.notificar(new.cliente_id, 'ingresso', 'Ingresso cancelado', 'Seu ingresso para ' || v_titulo || ' foi cancelado.' || coalesce(' Motivo: ' || new.cancelado_motivo || '.', ''), '#/ingressos');
      end if;
    end if;
  elsif tg_table_name = 'lista_espera' then
    if new.status = 'convocado' and old.status = 'aguardando' then
      select titulo into v_titulo from public.eventos where id = new.evento_id;
      perform public.notificar(new.cliente_id, 'vaga', 'Vaga liberada', 'Abriu vaga em ' || v_titulo || '. Ela fica reservada para você por 24 horas.', '#/evento/' || new.evento_id);
    end if;
  elsif tg_table_name = 'convites_equipe' then
    if new.convidado_id is not null then
      perform public.notificar(new.convidado_id, 'convite', 'Convite para uma unidade', 'Você foi convidado para ' || (select nome from public.equipes where id = new.equipe_id) || '.', '#/unidades');
    end if;
  elsif tg_table_name = 'eventos' then
    if new.resultado_versao is distinct from old.resultado_versao and new.resultado_versao > 0 then
      for u in select distinct user_id from public.resultados_publicados where evento_id = new.id and vigente and user_id is not null loop
        perform public.notificar(u.user_id, 'resultado', case when new.resultado_versao = 1 then 'Resultado publicado' else 'Resultado retificado' end, 'O relatório pós-operação de ' || new.titulo || ' está disponível.', '#/aar/' || new.id);
      end loop;
    end if;
    if new.status = 'publicado' and old.status = 'rascunho' then
      for u in select f.user_id from public.favoritos f where f.campo_id = new.campo_id limit 2000 loop
        perform public.notificar(u.user_id, 'evento', 'Novo evento em um campo favorito', new.titulo || ' em ' || (select nome from public.campos where id = new.campo_id) || '.', '#/evento/' || new.id);
      end loop;
    end if;
  elsif tg_table_name = 'conquistas_operador' then
    perform public.notificar(new.user_id, 'conquista', 'Nova conquista: ' || (select nome from public.conquistas where chave = new.chave), null, '#/operador');
  elsif tg_table_name = 'xp_ledger' then
    if public.patente_de(public.xp_total(new.user_id)) is distinct from public.patente_de(public.xp_total(new.user_id) - new.xp) and new.xp > 0 then
      perform public.notificar(new.user_id, 'patente', 'Nova patente: ' || public.patente_de(public.xp_total(new.user_id)), null, '#/operador');
    end if;
  elsif tg_table_name = 'resgates' then
    if tg_op = 'UPDATE' and new.status = 'entregue' and old.status <> 'entregue' then
      perform public.notificar(new.user_id, 'beneficio', 'Benefício entregue', (select nome from public.campanhas where id = new.campanha_id), '#/beneficios');
    end if;
  end if;
  return new;
end $$;
create trigger ingressos_avisos after update on public.ingressos for each row execute function public.gatilho_avisos();
create trigger lista_espera_avisos after update on public.lista_espera for each row execute function public.gatilho_avisos();
create trigger convites_avisos after insert on public.convites_equipe for each row execute function public.gatilho_avisos();
create trigger eventos_avisos after update on public.eventos for each row execute function public.gatilho_avisos();
create trigger conquistas_avisos after insert on public.conquistas_operador for each row execute function public.gatilho_avisos();
create trigger xp_avisos after insert on public.xp_ledger for each row execute function public.gatilho_avisos();
create trigger resgates_avisos after update on public.resgates for each row execute function public.gatilho_avisos();

create or replace function public.marcar_avisos_lidos(p_id uuid default null) returns void
language sql security definer set search_path = '' as $$
  update public.notificacoes set lida_em = now() where user_id = (select auth.uid()) and lida_em is null and (p_id is null or id = p_id);
$$;
revoke all on function public.marcar_avisos_lidos(uuid) from public, anon;
grant execute on function public.marcar_avisos_lidos(uuid) to authenticated;

create or replace function public.salvar_preferencias_avisos(p_desligados text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set avisos_desligados = coalesce((select array_agg(distinct x) from unnest(p_desligados) x where x in ('evento', 'conquista', 'patente', 'beneficio')), '{}')
  where id = (select auth.uid());
end $$;
revoke all on function public.salvar_preferencias_avisos(text[]) from public, anon;
grant execute on function public.salvar_preferencias_avisos(text[]) to authenticated;
