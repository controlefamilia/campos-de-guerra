-- Escolha de time em todo jogo, definida pelo Comando: automática (o sistema distribui na reserva),
-- pelo jogador (escolhe na compra) ou no campo (a equipe monta depois da portaria). Em todas, o Comando e a equipe podem trocar.
alter table public.eventos drop constraint if exists eventos_escolha_time_ck;
alter table public.eventos add constraint eventos_escolha_time_ck check (escolha_time in ('nenhuma', 'online', 'campo', 'automatico'));

-- Cria os times padrão da modalidade quando o jogo ainda não tem nenhum
create or replace function public.garantir_times_padrao(p_evento uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_mod text; v_base text[]; k int; cores text[] := array['#E5484D', '#3E8ED0', '#46A758', '#F5C542', '#A970FF', '#F76B15'];
begin
  if exists (select 1 from public.jogo_times where evento_id = p_evento) then return; end if;
  select modalidade into v_mod from public.eventos where id = p_evento;
  select faccoes into v_base from public.modalidade_regras where modalidade = v_mod;
  if v_base is null or array_length(v_base, 1) is null then v_base := array['Alfa', 'Bravo']; end if;
  for k in 1..least(array_length(v_base, 1), 6) loop
    insert into public.jogo_times (evento_id, nome, cor, ordem) values (p_evento, v_base[k], cores[k], k);
  end loop;
end $$;

-- Jogo com escolha automática ou pelo jogador nasce com times
create or replace function public.eventos_times_padrao_trg() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.escolha_time in ('online', 'automatico') then perform public.garantir_times_padrao(new.id); end if;
  return new;
end $$;
drop trigger if exists eventos_times_padrao on public.eventos;
create trigger eventos_times_padrao after insert or update of escolha_time on public.eventos for each row execute function public.eventos_times_padrao_trg();

-- Escolha automática: na reserva, o jogador vai para o time com menos gente (respeitando as vagas)
create or replace function public.ingressos_time_automatico_trg() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_modo text; v_time text; v_num int;
begin
  if new.jogo_faccao is not null or new.status not in ('aguardando_pagamento', 'pago', 'utilizado') then return new; end if;
  select escolha_time into v_modo from public.eventos where id = new.evento_id;
  if v_modo is distinct from 'automatico' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('times:' || new.evento_id::text));
  perform public.garantir_times_padrao(new.evento_id);
  select t.nome into v_time from public.jogo_times t
   cross join lateral (select count(*) n from public.ingressos i where i.evento_id = t.evento_id and i.jogo_faccao = t.nome and i.status in ('aguardando_pagamento', 'pago', 'utilizado')) o
   where t.evento_id = new.evento_id and (t.vagas is null or o.n < t.vagas)
   order by o.n, t.ordem, t.nome limit 1;
  if v_time is null then return new; end if;
  select coalesce(max(jogo_numero), 0) + 1 into v_num from public.ingressos where evento_id = new.evento_id;
  update public.ingressos set jogo_faccao = v_time, jogo_numero = coalesce(jogo_numero, v_num) where id = new.id;
  return new;
end $$;
drop trigger if exists ingressos_time_automatico on public.ingressos;
create trigger ingressos_time_automatico after insert on public.ingressos for each row execute function public.ingressos_time_automatico_trg();

-- Escolha pelo jogador: quem comprou também escolhe pelos operadores da compra (dependentes, amigos)
do $$
declare d text; a text;
begin
  d := pg_get_functiondef('public.escolher_time'::regproc);
  a := 'if not found or v.cliente_id is distinct from (select auth.uid()) then raise exception ''Ingresso não encontrado.''; end if;';
  if position(a in d) = 0 then raise exception 'escolher_time mudou'; end if;
  d := replace(d, a, 'if not found or ((select auth.uid()) is distinct from v.cliente_id and (select auth.uid()) is distinct from v.comprador_id) then raise exception ''Ingresso não encontrado.''; end if;');
  execute d;
end $$;
