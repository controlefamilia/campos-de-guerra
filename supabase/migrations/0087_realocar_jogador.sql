-- Realocar jogador: o campo pode trocar de time quem escolheu o time online.
-- Depois que a equipe do campo coloca alguém num time, o jogador não troca mais sozinho, e recebe um aviso.

alter table public.ingressos add column if not exists time_pela_equipe boolean not null default false;

-- Quem pode realocar: o Comando e a equipe do Comando (logins com acesso ao campo ou colaboradores do jogo) e o admin. O jogador só faz a primeira escolha.
create or replace function public.pode_realocar(p_evento uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (select 1 from public.eventos e where e.id = p_evento and (
    public.gerente_do_campo(e.campo_id)
    or exists (select 1 from public.permissoes pm where pm.user_id = (select auth.uid()) and pm.campo_id = e.campo_id)
    or exists (select 1 from public.evento_colaboradores ec where ec.user_id = (select auth.uid()) and ec.evento_id = e.id)));
$$;
revoke all on function public.pode_realocar(uuid) from public, anon;
grant execute on function public.pode_realocar(uuid) to authenticated;

create or replace function public.definir_time(p_ingresso uuid, p_faccao text)
returns public.ingressos language plpgsql security definer set search_path to '' as $$
declare v public.ingressos; v_num integer; t public.jogo_times; v_ocup int; e public.eventos; v_antes text;
begin
  select * into v from public.ingressos where id = p_ingresso for update;
  if not found then raise exception 'Ingresso não encontrado.'; end if;
  if not (public.pode_ler_qr(v.evento_id) or public.pode_jogo(v.evento_id, true) or public.gerencia_times(v.evento_id)) then raise exception 'Seu login não pode definir o time deste jogador.'; end if;
  v_antes := v.jogo_faccao;
  -- Trocar ou tirar quem já tem time: só o Comando e a equipe do Comando.
  if v.jogo_faccao is not null and v.jogo_faccao is distinct from btrim(coalesce(p_faccao, '')) and not public.pode_realocar(v.evento_id) then
    raise exception 'Só o Comando e a equipe do campo podem trocar ou tirar jogadores de time.';
  end if;
  if coalesce(btrim(p_faccao), '') = '' then
    -- Tirado do time: volta a poder escolher (no jogo com escolha online)
    update public.ingressos set jogo_faccao = null, time_pela_equipe = false where id = p_ingresso returning * into v; return v;
  end if;
  if v.jogo_faccao = btrim(p_faccao) and v.jogo_numero is not null then
    update public.ingressos set time_pela_equipe = true where id = p_ingresso returning * into v; return v;
  end if;
  select * into t from public.jogo_times where evento_id = v.evento_id and nome = btrim(p_faccao);
  if found and t.vagas is not null then
    select count(*) into v_ocup from public.ingressos where evento_id = v.evento_id and jogo_faccao = t.nome and status in ('aguardando_pagamento', 'pago', 'utilizado') and id <> p_ingresso;
    if v_ocup >= t.vagas then raise exception 'O time % já está completo (% vagas). Aumente as vagas do time para colocar mais gente.', t.nome, t.vagas; end if;
  end if;
  select coalesce(max(jogo_numero), 0) + 1 into v_num from public.ingressos where evento_id = v.evento_id;
  update public.ingressos set jogo_faccao = left(btrim(p_faccao), 40), jogo_numero = coalesce(v.jogo_numero, v_num), time_pela_equipe = true
    where id = p_ingresso returning * into v;
  -- Quem já tinha time e foi trocado recebe um aviso
  if v_antes is not null and v_antes is distinct from v.jogo_faccao and v.cliente_id is not null then
    select * into e from public.eventos where id = v.evento_id;
    begin
      perform public.notificar(v.cliente_id, 'ingresso', 'Você mudou de time',
        format('A equipe do campo colocou você no time %s no jogo %s.', v.jogo_faccao, e.titulo),
        coalesce((select '#/' || c.slug || '/' || e.slug from public.campos c where c.id = e.campo_id and c.slug is not null and e.slug is not null), '#/evento/' || e.id));
    exception when others then null; -- o aviso nunca impede a troca
    end;
  end if;
  return v;
end $$;

create or replace function public.escolher_time(p_ingresso uuid, p_time uuid)
returns public.ingressos language plpgsql security definer set search_path to '' as $$
declare v public.ingressos; e public.eventos; t public.jogo_times; v_ocup int; v_num int;
begin
  select * into v from public.ingressos where id = p_ingresso for update;
  if not found or v.cliente_id is distinct from (select auth.uid()) then raise exception 'Ingresso não encontrado.'; end if;
  if v.status not in ('aguardando_pagamento', 'pago', 'utilizado') then raise exception 'Este ingresso foi cancelado.'; end if;
  select * into e from public.eventos where id = v.evento_id;
  if e.escolha_time <> 'online' then raise exception 'Neste jogo os times são montados pela equipe do campo.'; end if;
  if e.data_inicio <= now() then raise exception 'O jogo já começou; fale com a equipe do campo para trocar de time.'; end if;
  if v.time_pela_equipe and v.jogo_faccao is not null then
    raise exception 'A equipe do campo colocou você no time %. Para trocar, fale com o campo.', v.jogo_faccao;
  end if;
  select * into t from public.jogo_times where id = p_time and evento_id = v.evento_id for update;
  if not found then raise exception 'Time não encontrado neste jogo.'; end if;
  if v.jogo_faccao = t.nome then return v; end if;
  select count(*) into v_ocup from public.ingressos where evento_id = v.evento_id and jogo_faccao = t.nome and status in ('aguardando_pagamento', 'pago', 'utilizado');
  if t.vagas is not null and v_ocup >= t.vagas then raise exception 'O time % já está completo.', t.nome; end if;
  select coalesce(max(jogo_numero), 0) + 1 into v_num from public.ingressos where evento_id = v.evento_id;
  update public.ingressos set jogo_faccao = t.nome, jogo_numero = coalesce(jogo_numero, v_num) where id = p_ingresso returning * into v;
  return v;
end $$;

-- Ingresso cancelado sai do time e perde a marca de realocado
create or replace function public.tirar_do_time_ao_cancelar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'cancelado' and old.status is distinct from 'cancelado' then new.jogo_faccao := null; new.time_pela_equipe := false; end if;
  return new;
end $$;

-- Membros: diz se o time foi definido pela equipe (para o jogador ver que não troca mais sozinho)
drop function if exists public.membros_dos_times(uuid);
create function public.membros_dos_times(p_evento uuid)
returns table(ingresso_id uuid, time_nome text, nome text, codigo integer, pago boolean, meu boolean, pela_equipe boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.jogo_faccao,
    coalesce(nullif(p.nickname, ''), split_part(coalesce(nullif(i.participante_nome, ''), p.nome, 'Operador'), ' ', 1)),
    p.codigo, i.status in ('pago', 'utilizado'), i.cliente_id = (select auth.uid()) or i.comprador_id = (select auth.uid()), i.time_pela_equipe
  from public.ingressos i left join public.profiles p on p.id = i.cliente_id
  where i.evento_id = p_evento and i.jogo_faccao is not null and i.status in ('aguardando_pagamento', 'pago', 'utilizado')
    and (select auth.uid()) is not null
  order by i.jogo_faccao, (i.status in ('pago', 'utilizado')) desc, i.jogo_numero;
$$;
revoke all on function public.membros_dos_times(uuid) from public, anon;
grant execute on function public.membros_dos_times(uuid) to authenticated;

notify pgrst, 'reload schema';
