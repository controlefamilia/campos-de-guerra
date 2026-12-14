-- Advertências: 1ª e 2ª bloqueiam a compra pelos dias que o Comando escolher.
-- A 3ª advertência exclui o jogador do campo pelo tempo que o Comando definir (ou até ele retirar).
-- Só o Comando (dono do campo) retira a exclusão; a contagem recomeça depois de cada exclusão.
drop function if exists public.aplicar_sancao(uuid, uuid, text, integer, text);
create or replace function public.aplicar_sancao(p_campo uuid, p_user uuid, p_tipo text, p_dias integer default 0, p_motivo text default null, p_dias_exclusao integer default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_adv integer := 0; v_excluido boolean := false; v_desde timestamptz; v_ate timestamptz; v_campo text; v_motivo text := nullif(btrim(p_motivo), '');
begin
  if not public.tem_permissao('sancoes.gerenciar', p_campo) then raise exception 'Seu login não pode aplicar advertências neste campo.'; end if;
  if p_tipo not in ('advertencia', 'expulsao') then raise exception 'Tipo inválido.'; end if;
  if p_user = (select auth.uid()) then raise exception 'Você não pode se advertir.'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'Jogador não encontrado.'; end if;
  if p_dias_exclusao is not null and (p_dias_exclusao < 1 or p_dias_exclusao > 3650) then raise exception 'Prazo da exclusão inválido.'; end if;
  select nome into v_campo from public.campos where id = p_campo;
  v_ate := case when p_dias_exclusao is not null then now() + make_interval(days => p_dias_exclusao) end;
  if p_tipo = 'advertencia' then
    -- conta só as advertências depois da última exclusão
    select max(created_at) into v_desde from public.campo_sancoes where campo_id = p_campo and user_id = p_user and tipo = 'expulsao';
    select count(*) into v_adv from public.campo_sancoes where campo_id = p_campo and user_id = p_user and tipo = 'advertencia' and retirada_em is null and created_at > coalesce(v_desde, '-infinity');
    v_adv := v_adv + 1;
    if v_adv >= 3 then
      insert into public.campo_sancoes (campo_id, user_id, tipo, motivo, dias) values (p_campo, p_user, 'advertencia', v_motivo, null);
      insert into public.campo_sancoes (campo_id, user_id, tipo, motivo, dias, bloqueado_ate, automatica)
        values (p_campo, p_user, 'expulsao', '3ª advertência' || coalesce(': ' || v_motivo, ''), p_dias_exclusao, v_ate, true);
      v_excluido := true;
    else
      insert into public.campo_sancoes (campo_id, user_id, tipo, motivo, dias, bloqueado_ate)
        values (p_campo, p_user, 'advertencia', v_motivo, greatest(coalesce(p_dias, 0), 0), case when coalesce(p_dias, 0) > 0 then now() + make_interval(days => p_dias) end);
    end if;
  else
    insert into public.campo_sancoes (campo_id, user_id, tipo, motivo, dias, bloqueado_ate) values (p_campo, p_user, 'expulsao', v_motivo, p_dias_exclusao, v_ate);
    v_excluido := true;
  end if;
  perform public.notificar(p_user, 'sistema',
    case when v_excluido then 'Você foi excluído de um campo' else 'Você recebeu uma advertência (' || v_adv || ' de 3)' end,
    left(v_campo || ': ' || coalesce(v_motivo, 'conduta no jogo') ||
      case when v_excluido and v_ate is not null then '. Sem jogar neste campo até ' || to_char(v_ate at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '.'
           when v_excluido then '. Sem jogar neste campo até o organizador liberar.'
           when coalesce(p_dias, 0) > 0 then '. Sem compra de ingresso neste campo por ' || p_dias || ' dias.' else '.' end, 400), '#/avisos');
  return jsonb_build_object('expulso', v_excluido, 'advertencias', v_adv, 'ate', v_ate);
end $$;
revoke all on function public.aplicar_sancao(uuid, uuid, text, integer, text, integer) from public, anon;
grant execute on function public.aplicar_sancao(uuid, uuid, text, integer, text, integer) to authenticated;

-- Exclusão com prazo vence sozinha; sem prazo, vale até o Comando retirar
create or replace function public.bloqueio_no_campo(p_user uuid, p_campo uuid)
returns text language sql stable security definer set search_path to '' as $$
  select case
    when exists (select 1 from public.campo_sancoes where user_id = p_user and campo_id = p_campo and tipo = 'expulsao' and retirada_em is null and (bloqueado_ate is null or bloqueado_ate > now())) then 'expulsao'
    when exists (select 1 from public.campo_sancoes where user_id = p_user and campo_id = p_campo and tipo = 'advertencia' and retirada_em is null and bloqueado_ate > now()) then 'advertencia'
  end;
$$;

create or replace function public.conferir_sancao(p_user uuid, p_evento uuid) returns void language plpgsql stable security definer set search_path to '' as $$
declare v_campo uuid := public.campo_do_evento(p_evento); v_bloq text; v_ate timestamptz; v_sem_prazo boolean;
begin
  if p_user is null then return; end if;
  v_bloq := public.bloqueio_no_campo(p_user, v_campo);
  if v_bloq = 'expulsao' then
    select bool_or(bloqueado_ate is null), max(bloqueado_ate) into v_sem_prazo, v_ate from public.campo_sancoes
      where user_id = p_user and campo_id = v_campo and tipo = 'expulsao' and retirada_em is null and (bloqueado_ate is null or bloqueado_ate > now());
    if v_sem_prazo then raise exception 'Este operador está excluído deste campo até o organizador liberar.'; end if;
    raise exception 'Este operador está excluído deste campo até %.', to_char(v_ate at time zone 'America/Sao_Paulo', 'DD/MM/YYYY');
  end if;
  if v_bloq = 'advertencia' then
    select max(bloqueado_ate) into v_ate from public.campo_sancoes where user_id = p_user and campo_id = v_campo and tipo = 'advertencia' and retirada_em is null;
    raise exception 'Este operador está com advertência neste campo e só pode comprar ingresso a partir de %.', to_char(v_ate at time zone 'America/Sao_Paulo', 'DD/MM/YYYY');
  end if;
end $$;

-- Retirar: advertência por quem cuida das sanções; exclusão só pelo Comando (dono do campo)
create or replace function public.retirar_sancao(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare s public.campo_sancoes;
begin
  select * into s from public.campo_sancoes where id = p_id for update;
  if not found then raise exception 'Registro não encontrado.'; end if;
  if s.tipo = 'expulsao' and not (public.tem_permissao('equipe.gerenciar', s.campo_id) or public.is_admin()) then raise exception 'Só o Comando do campo pode retirar uma exclusão.'; end if;
  if not public.tem_permissao('sancoes.gerenciar', s.campo_id) and not public.is_admin() then raise exception 'Seu login não pode retirar este registro.'; end if;
  update public.campo_sancoes set retirada_em = now(), retirada_por = (select auth.uid()) where id = p_id and retirada_em is null;
  if s.tipo = 'expulsao' then
    perform public.notificar(s.user_id, 'sistema', 'Exclusão retirada', (select nome from public.campos where id = s.campo_id) || ': você já pode voltar a comprar ingresso neste campo.', '#/avisos');
  end if;
end $$;
notify pgrst, 'reload schema';
