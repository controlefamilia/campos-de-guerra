-- 0095 · O prazo de devolução é regra do campo e só o Comando define.
-- Na retirada ("Equipamento liberado"), a data passa a ser sempre a do prazo do campo (sem campo para mudar).

create or replace function public.definir_prazo_devolucao(p_campo uuid, p_dias int)
returns int language plpgsql security definer set search_path = '' as $$
begin
  if not (public.gerente_do_campo(p_campo) or public.is_admin()) then raise exception 'Só o Comando do campo define o prazo de devolução.'; end if;
  if p_dias is not null and (p_dias < 0 or p_dias > 90) then raise exception 'Prazo entre 0 e 90 dias.'; end if;
  update public.campos set aluguel_prazo_dias = p_dias where id = p_campo;
  return p_dias;
end $$;

do $do$
declare d text := pg_get_functiondef('public.liberar_locacao(uuid,timestamptz,public.forma_pagamento)'::regprocedure); n text;
begin
  n := replace(d, $a$  if p_devolucao is null then raise exception 'Marque a data da devolução.'; end if;$a$,
    $a$  -- Com prazo definido pelo Comando, a data é sempre a do prazo do campo
  p_devolucao := coalesce(public.prazo_devolucao(v.campo_id, now()), p_devolucao);
  if p_devolucao is null then raise exception 'Marque a data da devolução.'; end if;$a$);
  if n = d then raise exception 'liberar: trecho não encontrado'; end if;
  execute n;
end $do$;
