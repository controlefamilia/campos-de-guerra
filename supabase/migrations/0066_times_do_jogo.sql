-- Times do jogo: o Comando liga "escolha de time online" (o jogador escolhe depois de pagar) ou "no campo"
-- (a equipe do jogo monta os times com quem passou pela portaria). Cada time tem nome, cor e vagas.
alter table public.eventos add column if not exists escolha_time text not null default 'nenhuma';
alter table public.eventos drop constraint if exists eventos_escolha_time_ck;
alter table public.eventos add constraint eventos_escolha_time_ck check (escolha_time in ('nenhuma', 'online', 'campo'));

create table if not exists public.jogo_times (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 40),
  cor text not null default '#E5484D' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  vagas integer check (vagas is null or vagas between 1 and 500),
  ordem integer not null default 1,
  created_at timestamptz not null default now(),
  unique (evento_id, nome)
);
create index if not exists jogo_times_evento_idx on public.jogo_times (evento_id, ordem);

create or replace function public.gerencia_times(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (select 1 from public.eventos e where e.id = p_evento
    and (public.tem_permissao('eventos.gerenciar', e.campo_id) or public.tem_permissao('jogo.conduzir', e.campo_id)));
$$;
revoke all on function public.gerencia_times(uuid) from public, anon;
grant execute on function public.gerencia_times(uuid) to authenticated;

alter table public.jogo_times enable row level security;
drop policy if exists jogo_times_select on public.jogo_times;
create policy jogo_times_select on public.jogo_times for select to anon, authenticated using (true);
drop policy if exists jogo_times_insert on public.jogo_times;
create policy jogo_times_insert on public.jogo_times for insert to authenticated with check (public.gerencia_times(evento_id));
drop policy if exists jogo_times_update on public.jogo_times;
create policy jogo_times_update on public.jogo_times for update to authenticated using (public.gerencia_times(evento_id)) with check (public.gerencia_times(evento_id));
drop policy if exists jogo_times_delete on public.jogo_times;
create policy jogo_times_delete on public.jogo_times for delete to authenticated using (public.gerencia_times(evento_id));
revoke all on public.jogo_times from anon, authenticated;
grant select on public.jogo_times to anon, authenticated;
grant insert, update, delete on public.jogo_times to authenticated;

-- Renomear um time leva junto quem já está nele
create or replace function public.jogo_times_renomear() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.nome is distinct from old.nome then
    update public.ingressos set jogo_faccao = new.nome where evento_id = new.evento_id and jogo_faccao = old.nome;
  end if;
  return new;
end $$;
drop trigger if exists jogo_times_renomear on public.jogo_times;
create trigger jogo_times_renomear after update of nome on public.jogo_times for each row execute function public.jogo_times_renomear();
-- Apagar um time tira as pessoas dele
create or replace function public.jogo_times_apagar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.ingressos set jogo_faccao = null where evento_id = old.evento_id and jogo_faccao = old.nome;
  return old;
end $$;
drop trigger if exists jogo_times_apagar on public.jogo_times;
create trigger jogo_times_apagar after delete on public.jogo_times for each row execute function public.jogo_times_apagar();

-- Times com vagas ocupadas (público: só contagem)
create or replace function public.times_do_jogo(p_evento uuid)
returns table (id uuid, nome text, cor text, vagas integer, ordem integer, ocupadas integer)
language sql stable security definer set search_path = '' as $$
  select t.id, t.nome, t.cor, t.vagas, t.ordem,
    (select count(*)::int from public.ingressos i where i.evento_id = t.evento_id and i.jogo_faccao = t.nome and i.status in ('pago', 'utilizado'))
  from public.jogo_times t where t.evento_id = p_evento order by t.ordem, t.nome;
$$;
revoke all on function public.times_do_jogo(uuid) from public;
grant execute on function public.times_do_jogo(uuid) to anon, authenticated;

-- O jogador escolhe o time (escolha online, ingresso pago, antes do início do jogo)
create or replace function public.escolher_time(p_ingresso uuid, p_time uuid) returns public.ingressos
language plpgsql security definer set search_path = '' as $$
declare v public.ingressos; e public.eventos; t public.jogo_times; v_ocup int; v_num int;
begin
  select * into v from public.ingressos where id = p_ingresso for update;
  if not found or v.cliente_id is distinct from (select auth.uid()) then raise exception 'Ingresso não encontrado.'; end if;
  if v.status not in ('pago', 'utilizado') then raise exception 'O time pode ser escolhido depois que o pagamento for confirmado.'; end if;
  select * into e from public.eventos where id = v.evento_id;
  if e.escolha_time <> 'online' then raise exception 'Neste jogo os times são montados pela equipe do campo.'; end if;
  if e.data_inicio <= now() then raise exception 'O jogo já começou; fale com a equipe do campo para trocar de time.'; end if;
  select * into t from public.jogo_times where id = p_time and evento_id = v.evento_id for update;
  if not found then raise exception 'Time não encontrado neste jogo.'; end if;
  if v.jogo_faccao = t.nome then return v; end if;
  select count(*) into v_ocup from public.ingressos where evento_id = v.evento_id and jogo_faccao = t.nome and status in ('pago', 'utilizado');
  if t.vagas is not null and v_ocup >= t.vagas then raise exception 'O time % já está completo.', t.nome; end if;
  select coalesce(max(jogo_numero), 0) + 1 into v_num from public.ingressos where evento_id = v.evento_id;
  update public.ingressos set jogo_faccao = t.nome, jogo_numero = coalesce(jogo_numero, v_num) where id = p_ingresso returning * into v;
  return v;
end $$;
revoke all on function public.escolher_time(uuid, uuid) from public, anon;
grant execute on function public.escolher_time(uuid, uuid) to authenticated;

-- Equipe do jogo põe a pessoa no time (portaria ou montagem no campo), respeitando as vagas
create or replace function public.definir_time(p_ingresso uuid, p_faccao text)
returns public.ingressos language plpgsql security definer set search_path to '' as $$
declare v public.ingressos; v_num integer; t public.jogo_times; v_ocup int;
begin
  select * into v from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if not (public.pode_ler_qr(v.evento_id) or public.pode_jogo(v.evento_id, true) or public.gerencia_times(v.evento_id)) then raise exception 'Seu login não pode definir o time deste jogador.'; end if;
  if coalesce(btrim(p_faccao), '') = '' then
    update public.ingressos set jogo_faccao = null where id = p_ingresso returning * into v; return v;
  end if;
  if v.jogo_faccao = btrim(p_faccao) and v.jogo_numero is not null then return v; end if;
  select * into t from public.jogo_times where evento_id = v.evento_id and nome = btrim(p_faccao);
  if found and t.vagas is not null then
    select count(*) into v_ocup from public.ingressos where evento_id = v.evento_id and jogo_faccao = t.nome and status in ('pago', 'utilizado') and id <> p_ingresso;
    if v_ocup >= t.vagas then raise exception 'O time % já está completo (% vagas).', t.nome, t.vagas; end if;
  end if;
  select coalesce(max(jogo_numero), 0) + 1 into v_num from public.ingressos where evento_id = v.evento_id;
  update public.ingressos set jogo_faccao = left(btrim(p_faccao), 40), jogo_numero = coalesce(v.jogo_numero, v_num) where id = p_ingresso returning * into v;
  return v;
end $$;

-- Transmissão passa a levar os times (com as cores escolhidas)
do $$
declare d text := pg_get_functiondef('public.transmissao_dados(uuid)'::regprocedure);
begin
  if position('''times''' in d) = 0 then
    d := replace(d, '''operadores'',', '''times'', coalesce((select jsonb_agg(jsonb_build_object(''nome'', t.nome, ''cor'', t.cor) order by t.ordem) from public.jogo_times t where t.evento_id = p_evento), ''[]''::jsonb),
    ''operadores'',');
    execute d;
  end if;
end $$;
notify pgrst, 'reload schema';
