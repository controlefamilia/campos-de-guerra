-- Fase 8, etapa 4: pontos de troca por produtos (loja de pontos dentro de Benefícios). Sem dinheiro e sem sorteio.

create table if not exists public.pontos_regras (
  id integer primary key default 1 check (id = 1),
  presenca integer not null default 100 check (presenca >= 0),
  vitoria integer not null default 150 check (vitoria >= 0),
  objetivo integer not null default 50 check (objetivo >= 0),
  objetivos_max integer not null default 5 check (objetivos_max >= 0),
  fair_play integer not null default 50 check (fair_play >= 0),
  destaque integer not null default 300 check (destaque >= 0),
  pontos_por_real integer not null default 100 check (pontos_por_real > 0),
  updated_at timestamptz not null default now()
);
insert into public.pontos_regras (id) values (1) on conflict (id) do nothing;
alter table public.pontos_regras enable row level security;
revoke all on public.pontos_regras from anon;
grant select, update on public.pontos_regras to authenticated;
create policy pontos_regras_ver on public.pontos_regras for select to authenticated using (true);
create policy pontos_regras_editar on public.pontos_regras for update to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.pontos_extrato (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  pontos integer not null check (pontos <> 0),
  motivo text not null check (motivo in ('jogo', 'destaque', 'bonus', 'resgate', 'devolucao', 'ajuste')),
  evento_id uuid references public.eventos(id) on delete set null,
  referencia text unique,
  descricao text check (descricao is null or char_length(descricao) <= 200),
  criado_por uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists pontos_extrato_user_idx on public.pontos_extrato (user_id, created_at desc);
alter table public.pontos_extrato enable row level security;
revoke all on public.pontos_extrato from anon;
grant select on public.pontos_extrato to authenticated;
create policy pontos_extrato_ver on public.pontos_extrato for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());

create table if not exists public.premios (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 2 and 100),
  descricao text check (descricao is null or char_length(descricao) <= 600),
  categoria text check (categoria is null or char_length(categoria) <= 40),
  parceiro_id uuid references public.parceiros(id) on delete set null,
  valor_centavos integer not null default 0 check (valor_centavos >= 0),
  pontos integer not null check (pontos > 0),
  estoque integer not null default 0 check (estoque >= 0),
  destaque boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.premios enable row level security;
revoke all on public.premios from anon;
grant select, insert, update on public.premios to authenticated;
create policy premios_ver on public.premios for select to authenticated using (ativo or public.is_admin());
create policy premios_criar on public.premios for insert to authenticated with check (public.is_admin());
create policy premios_editar on public.premios for update to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.resgates_pontos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  premio_id uuid not null references public.premios(id) on delete restrict,
  premio_nome text not null,
  pontos integer not null check (pontos > 0),
  status text not null default 'solicitado' check (status in ('solicitado', 'separado', 'entregue', 'cancelado')),
  observacao text check (observacao is null or char_length(observacao) <= 300),
  created_at timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists resgates_pontos_user_idx on public.resgates_pontos (user_id, created_at desc);
alter table public.resgates_pontos enable row level security;
revoke all on public.resgates_pontos from anon;
grant select on public.resgates_pontos to authenticated;
create policy resgates_pontos_ver on public.resgates_pontos for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());

create or replace function public.meu_saldo_pontos()
returns integer language sql stable security definer set search_path to '' as $$
  select coalesce(sum(pontos), 0)::integer from public.pontos_extrato where user_id = (select auth.uid());
$$;

create or replace function public.resgatar_premio(p_premio uuid)
returns public.resgates_pontos language plpgsql security definer set search_path to '' as $$
declare v_user uuid := (select auth.uid()); pr public.premios; v_saldo integer; r public.resgates_pontos;
begin
  if v_user is null then raise exception 'Entre na sua conta para trocar pontos.'; end if;
  perform pg_advisory_xact_lock(hashtext('pontos:' || v_user::text));
  select * into pr from public.premios where id = p_premio for update;
  if not found or not pr.ativo then raise exception 'Este produto não está disponível.'; end if;
  if pr.estoque <= 0 then raise exception 'Produto esgotado.'; end if;
  select coalesce(sum(pontos), 0) into v_saldo from public.pontos_extrato where user_id = v_user;
  if v_saldo < pr.pontos then raise exception 'Faltam % pontos para esta troca.', pr.pontos - v_saldo; end if;
  insert into public.resgates_pontos (user_id, premio_id, premio_nome, pontos) values (v_user, pr.id, pr.nome, pr.pontos) returning * into r;
  insert into public.pontos_extrato (user_id, pontos, motivo, referencia, descricao, criado_por) values (v_user, -pr.pontos, 'resgate', 'resgate:' || r.id::text, 'Troca: ' || pr.nome, v_user);
  update public.premios set estoque = estoque - 1 where id = pr.id;
  return r;
end $$;

create or replace function public.resgate_atualizar(p_resgate uuid, p_status text, p_observacao text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare r public.resgates_pontos;
begin
  if not public.is_admin() then raise exception 'Só o Admin Master atualiza as trocas.'; end if;
  if p_status not in ('solicitado', 'separado', 'entregue', 'cancelado') then raise exception 'Situação inválida.'; end if;
  select * into r from public.resgates_pontos where id = p_resgate for update;
  if not found then raise exception 'Troca não encontrada.'; end if;
  if r.status = 'cancelado' then raise exception 'Esta troca já foi cancelada.'; end if;
  if p_status = 'cancelado' then
    insert into public.pontos_extrato (user_id, pontos, motivo, referencia, descricao, criado_por) values (r.user_id, r.pontos, 'devolucao', 'devolucao:' || r.id::text, 'Troca cancelada: ' || r.premio_nome, (select auth.uid()));
    update public.premios set estoque = estoque + 1 where id = r.premio_id;
  end if;
  update public.resgates_pontos set status = p_status, observacao = coalesce(nullif(btrim(p_observacao), ''), observacao), atualizado_em = now() where id = p_resgate;
end $$;

create or replace function public.pontos_lancar(p_nickname text, p_pontos integer, p_descricao text)
returns void language plpgsql security definer set search_path to '' as $$
declare v_user uuid;
begin
  if not public.is_admin() then raise exception 'Só o Admin Master lança pontos.'; end if;
  if p_pontos = 0 or abs(p_pontos) > 5000000 then raise exception 'Quantidade de pontos inválida.'; end if;
  if coalesce(btrim(p_descricao), '') = '' then raise exception 'Descreva o motivo do lançamento.'; end if;
  select id into v_user from public.profiles where lower(nickname) = lower(btrim(p_nickname));
  if v_user is null then raise exception 'Nenhum operador com este nickname.'; end if;
  insert into public.pontos_extrato (user_id, pontos, motivo, descricao, criado_por) values (v_user, p_pontos, case when p_pontos > 0 then 'bonus' else 'ajuste' end, btrim(p_descricao), (select auth.uid()));
end $$;

-- Apuração de um evento: presença, vitórias, objetivos, fair play e destaques. Pode rodar de novo sem duplicar.
create or replace function public.pontos_apurar_evento_interno(p_evento uuid)
returns integer language plpgsql security definer set search_path to '' as $$
declare g public.pontos_regras; v_total integer := 0; rec record; v_n integer;
begin
  select * into g from public.pontos_regras where id = 1;
  for rec in
    select i.cliente_id as user_id,
      g.presenca
      + g.vitoria * coalesce((select count(*) from public.sumula_linhas l join public.sumulas s on s.id = l.sumula_id where s.evento_id = p_evento and l.ingresso_id = min(i.id::text)::uuid and l.resultado = 'vitoria'), 0)
      + g.objetivo * least(g.objetivos_max, coalesce((select sum(coalesce(l.objetivos, 0)) from public.sumula_linhas l join public.sumulas s on s.id = l.sumula_id where s.evento_id = p_evento and l.ingresso_id = min(i.id::text)::uuid), 0))
      + g.fair_play * (case when exists (select 1 from public.sumula_linhas l join public.sumulas s on s.id = l.sumula_id where s.evento_id = p_evento and l.ingresso_id = min(i.id::text)::uuid and l.fair_play) then 1 else 0 end) as pontos
    from public.ingressos i
    where i.evento_id = p_evento and i.checkin_em is not null and i.cliente_id is not null and not coalesce(i.avulso, false)
    group by i.cliente_id
  loop
    if rec.pontos > 0 then
      insert into public.pontos_extrato (user_id, pontos, motivo, evento_id, referencia, descricao)
      values (rec.user_id, rec.pontos::integer, 'jogo', p_evento, 'jogo:' || p_evento::text || ':' || rec.user_id::text, 'Presença e resultado do jogo')
      on conflict (referencia) do nothing;
      get diagnostics v_n = row_count; v_total := v_total + v_n;
    end if;
  end loop;
  if g.destaque > 0 then
    for rec in
      select distinct i.cliente_id as user_id, d.id as destaque_id
      from public.partida_destaques d join public.ingressos i on i.id = d.ingresso_id
      where d.evento_id = p_evento and not d.anulado and i.cliente_id is not null and not coalesce(i.avulso, false)
    loop
      insert into public.pontos_extrato (user_id, pontos, motivo, evento_id, referencia, descricao)
      values (rec.user_id, g.destaque, 'destaque', p_evento, 'destaque:' || rec.destaque_id::text, 'Destaque da partida')
      on conflict (referencia) do nothing;
      get diagnostics v_n = row_count; v_total := v_total + v_n;
    end loop;
  end if;
  return v_total;
end $$;

create or replace function public.pontos_apurar_evento(p_evento uuid)
returns integer language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'Só o Admin Master apura os pontos.'; end if;
  if not exists (select 1 from public.eventos where id = p_evento and resultado_status in ('publicado', 'retificado')) then raise exception 'Publique o resultado do evento antes de apurar os pontos.'; end if;
  return public.pontos_apurar_evento_interno(p_evento);
end $$;

-- Ao publicar o resultado, os pontos entram sozinhos. Uma falha aqui nunca impede a publicação.
create or replace function public.eventos_pontos_trg()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.resultado_status = 'publicado' and old.resultado_status is distinct from 'publicado' then
    begin perform public.pontos_apurar_evento_interno(new.id); exception when others then null; end;
  end if;
  return new;
end $$;
create trigger eventos_pontos after update of resultado_status on public.eventos for each row execute function public.eventos_pontos_trg();

revoke all on function public.meu_saldo_pontos() from public, anon;
revoke all on function public.resgatar_premio(uuid) from public, anon;
revoke all on function public.resgate_atualizar(uuid, text, text) from public, anon;
revoke all on function public.pontos_lancar(text, integer, text) from public, anon;
revoke all on function public.pontos_apurar_evento_interno(uuid) from public, anon, authenticated;
revoke all on function public.pontos_apurar_evento(uuid) from public, anon;
revoke all on function public.eventos_pontos_trg() from public, anon, authenticated;
grant execute on function public.meu_saldo_pontos() to authenticated;
grant execute on function public.resgatar_premio(uuid) to authenticated;
grant execute on function public.resgate_atualizar(uuid, text, text) to authenticated;
grant execute on function public.pontos_lancar(text, integer, text) to authenticated;
grant execute on function public.pontos_apurar_evento(uuid) to authenticated;
