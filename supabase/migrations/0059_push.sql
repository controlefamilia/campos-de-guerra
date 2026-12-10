-- Avisos no celular (Web Push): cada aparelho que ativa os avisos vira uma inscrição.
-- Todo aviso novo em notificacoes dispara a função "push", que entrega nos aparelhos da pessoa.
create table if not exists public.push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  aparelho text,
  criado_em timestamptz not null default now()
);
create index if not exists push_inscricoes_user_idx on public.push_inscricoes (user_id);
alter table public.push_inscricoes enable row level security;
create policy push_insc_sel on public.push_inscricoes for select to authenticated using (user_id = (select auth.uid()));
create policy push_insc_ins on public.push_inscricoes for insert to authenticated with check (user_id = (select auth.uid()));
create policy push_insc_upd on public.push_inscricoes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_insc_del on public.push_inscricoes for delete to authenticated using (user_id = (select auth.uid()));

-- Configuração interna (sem acesso pelo site): endereço das funções e chaves do push
create table if not exists public.config_privada (chave text primary key, valor text not null);
alter table public.config_privada enable row level security;

alter table public.notificacoes add column if not exists push_em timestamptz;

create or replace function public.disparar_push() returns trigger language plpgsql security definer set search_path = public as $$
declare v_url text;
begin
  select valor into v_url from public.config_privada where chave = 'url_funcoes';
  if v_url is null or not exists (select 1 from public.push_inscricoes where user_id = new.user_id) then return new; end if;
  perform net.http_post(url := v_url || '/push', body := jsonb_build_object('id', new.id), headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 8000);
  return new;
exception when others then return new; -- aviso nunca deixa de ser gravado por causa do push
end $$;
create trigger notificacoes_push after insert on public.notificacoes for each row execute function public.disparar_push();

-- "Seu jogo é amanhã": todo dia às 18h (Brasília) avisa quem tem ingresso pago para um jogo no dia seguinte
create or replace function public.lembrar_jogos_amanha() returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0; v_amanha date := ((now() at time zone 'America/Sao_Paulo')::date + 1);
begin
  for r in
    select distinct i.cliente_id as uid, e.id as evento_id, e.titulo, e.data_inicio, c.nome as campo
    from public.ingressos i join public.eventos e on e.id = i.evento_id left join public.campos c on c.id = e.campo_id
    where i.status = 'pago' and i.cliente_id is not null and e.status = 'publicado'
      and (e.data_inicio at time zone 'America/Sao_Paulo')::date = v_amanha
  loop
    if not exists (select 1 from public.notificacoes where user_id = r.uid and tipo = 'ingresso' and link = '#/ingressos' and titulo like 'Seu jogo é amanhã%' and created_at > now() - interval '20 hours') then
      insert into public.notificacoes (user_id, tipo, titulo, texto, link)
      values (r.uid, 'ingresso', left('Seu jogo é amanhã: ' || r.titulo, 120),
        left('Às ' || to_char(r.data_inicio at time zone 'America/Sao_Paulo', 'HH24:MI') || coalesce(' em ' || r.campo, '') || '. Separe o equipamento e leve o QR Code do ingresso.', 400), '#/ingressos');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.lembrar_jogos_amanha() from public, anon, authenticated;
select cron.schedule('lembrete-jogo-amanha', '0 21 * * *', 'select public.lembrar_jogos_amanha()');
