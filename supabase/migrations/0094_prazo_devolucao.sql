-- 0094 · Prazo de devolução do campo: o Comando define quantos dias o equipamento pode ficar com o cliente.
-- Vale para todo aluguel do campo: o feito na loja ganha a data na hora; a reserva ganha na retirada.
-- 0 = devolve no mesmo dia; N = até o fim do dia da retirada + N dias (23h59, horário de Brasília). Vazio = sem prazo.

alter table public.campos add column if not exists aluguel_prazo_dias int;
do $$ begin
  alter table public.campos add constraint campos_aluguel_prazo_ck check (aluguel_prazo_dias is null or aluguel_prazo_dias between 0 and 90);
exception when duplicate_object then null; end $$;

create or replace function public.prazo_devolucao(p_campo uuid, p_base timestamptz default now())
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when c.aluguel_prazo_dias is null then null
    else ((((p_base at time zone 'America/Sao_Paulo')::date + c.aluguel_prazo_dias)::timestamp + time '23:59') at time zone 'America/Sao_Paulo') end
  from public.campos c where c.id = p_campo;
$$;
grant execute on function public.prazo_devolucao(uuid, timestamptz) to authenticated;

-- Aluguel feito direto na loja já nasce liberado: recebe a data de devolução do campo
create or replace function public.locacao_prazo_padrao()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'liberado' and new.devolucao_prevista is null then
    new.devolucao_prevista := public.prazo_devolucao(new.campo_id, coalesce(new.liberado_em, new.created_at, now()));
  end if;
  return new;
end $$;
create or replace trigger locacoes_prazo_padrao before insert on public.locacoes for each row execute function public.locacao_prazo_padrao();

-- Reserva marcada pela equipe: a data só vale na retirada
create or replace function public.marcar_como_reserva(p_locacao uuid)
returns public.locacoes language plpgsql security definer set search_path = '' as $$
declare v public.locacoes;
begin
  select * into v from public.locacoes where id = p_locacao for update;
  if not found then raise exception 'Aluguel não encontrado.'; end if;
  if not (public.tem_permissao('estoque.gerenciar', v.campo_id) or (v.evento_id is not null and public.pode_ler_qr(v.evento_id))) then raise exception 'Sem permissão.'; end if;
  if v.status <> 'liberado' or v.liberado_em is not null or v.created_at < now() - interval '10 minutes' then raise exception 'Este aluguel não pode mais virar reserva.'; end if;
  update public.locacoes set status = 'reservado', devolvido_em = null, expira_em = null, devolucao_prevista = null where id = p_locacao returning * into v;
  perform public.notificar(v.cliente_id, 'sistema', 'Equipamento reservado para você',
    'A loja do campo separou equipamentos no seu nome. Retire na loja; a equipe marca a data de devolução na retirada.', '#/alugueis');
  return v;
end $$;

-- O Comando (ou quem cuida do estoque) define o prazo
create or replace function public.definir_prazo_devolucao(p_campo uuid, p_dias int)
returns int language plpgsql security definer set search_path = '' as $$
begin
  if not (public.tem_permissao('estoque.gerenciar', p_campo) or public.is_admin()) then raise exception 'Sem permissão.'; end if;
  if p_dias is not null and (p_dias < 0 or p_dias > 90) then raise exception 'Prazo entre 0 e 90 dias.'; end if;
  update public.campos set aluguel_prazo_dias = p_dias where id = p_campo;
  return p_dias;
end $$;
revoke all on function public.definir_prazo_devolucao(uuid, int) from public, anon;
grant execute on function public.definir_prazo_devolucao(uuid, int) to authenticated;

-- A vitrine do operador mostra o prazo
do $do$
declare d text := pg_get_functiondef('public.vitrine_aluguel(uuid)'::regprocedure); n text;
begin
  n := replace(d, $a$'online', coalesce(v_online, false));$a$, $a$'online', coalesce(v_online, false), 'prazo_dias', (select aluguel_prazo_dias from public.campos where id = p_campo));$a$);
  if n = d then raise exception 'vitrine: trecho não encontrado'; end if;
  execute n;
end $do$;
