-- Fotos dos itens e combos da loja de aluguel (pasta aluguel/<campo>/ do bucket midia).
alter table public.equipamentos add column if not exists foto_path text;
alter table public.equipamento_combos add column if not exists foto_path text;

create or replace function public.pode_gerir_midia(p_nome text)
returns boolean language plpgsql stable security definer set search_path = '' as $function$
declare v_tipo text := split_part(p_nome, '/', 1); v_id uuid;
begin
  begin v_id := split_part(p_nome, '/', 2)::uuid; exception when others then return false; end;
  if v_tipo = 'campos' then return public.tem_permissao('campo.editar', v_id);
  elsif v_tipo = 'aluguel' then return public.tem_permissao('estoque.gerenciar', v_id);
  elsif v_tipo = 'eventos' then return public.tem_permissao('eventos.gerenciar', public.campo_do_evento(v_id));
  elsif v_tipo = 'perfis' then return v_id = (select auth.uid());
  elsif v_tipo = 'equipes' then return coalesce(public.cargo_na_equipe(v_id) in ('comandante', 'subcomandante'), false);
  elsif v_tipo in ('temporadas', 'parceiros') then return public.is_admin();
  end if;
  return false;
end $function$;
