-- Portaria mostra o time escolhido online (e o número) na leitura do QR, também offline;
-- equipe do jogo vê o nome da conta de quem não preencheu o nome do participante.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.validar_ingresso(uuid,uuid)'::regprocedure);
  if position('''jogo_faccao''' in d) = 0 then
    d := replace(d, '''parentesco'', v_tit.parentesco);', '''parentesco'', v_tit.parentesco, ''jogo_faccao'', v_ing.jogo_faccao, ''jogo_numero'', v_ing.jogo_numero, ''cod'', v_tit.codigo, ''avatar'', v_tit.avatar_path);');
    execute d;
  end if;
  d := pg_get_functiondef('public.portaria_lista_offline(uuid)'::regprocedure);
  if position('''jogo_faccao''' in d) = 0 then
    d := replace(d, '''avatar'', p.avatar_path)', '''avatar'', p.avatar_path, ''jogo_faccao'', i.jogo_faccao, ''jogo_numero'', i.jogo_numero)');
    execute d;
  end if;
end $$;

create or replace function public.operadores_do_jogo(p_evento uuid)
returns table (id uuid, nome text, codigo int, avatar_path text, jogo_faccao text, jogo_numero int, status text, checkin_em timestamptz, checkout_em timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.pode_ler_qr(p_evento) or public.pode_jogo(p_evento, false) or public.gerencia_times(p_evento)
          or public.tem_permissao('cronagem.registrar', public.campo_do_evento(p_evento)) or public.tem_permissao('transmissao.exibir', public.campo_do_evento(p_evento))) then
    raise exception 'Sem permissão neste jogo.';
  end if;
  return query select i.id, coalesce(i.participante_nome, p.nome), p.codigo, p.avatar_path, i.jogo_faccao, i.jogo_numero, i.status::text, i.checkin_em, i.checkout_em
    from public.ingressos i left join public.profiles p on p.id = i.cliente_id
    where i.evento_id = p_evento and i.status in ('pago', 'utilizado')
    order by i.jogo_numero nulls last, 2;
end $$;
revoke all on function public.operadores_do_jogo(uuid) from public, anon;
grant execute on function public.operadores_do_jogo(uuid) to authenticated;
