create or replace function public.invalidar_hall() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'eventos' then
    if new.resultado_versao is not distinct from old.resultado_versao and new.apuracao is not distinct from old.apuracao then return new; end if;
  end if;
  update public.hall_cache set atualizado_em = 'epoch';
  return new;
end $$;
