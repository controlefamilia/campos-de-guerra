-- Troca de pontos é definitiva: não há cancelamento nem devolução de pontos. Só é possível registrar troca de tamanho.
alter table public.resgates_pontos add column if not exists troca_tamanho text check (troca_tamanho is null or char_length(troca_tamanho) <= 120);

create or replace function public.resgate_atualizar(p_resgate uuid, p_status text, p_observacao text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare r public.resgates_pontos;
begin
  if not public.is_admin() then raise exception 'Só o Admin Master atualiza as trocas.'; end if;
  if p_status not in ('solicitado', 'separado', 'entregue') then raise exception 'Troca de pontos não tem cancelamento nem devolução. Use a troca de tamanho, se for o caso.'; end if;
  select * into r from public.resgates_pontos where id = p_resgate for update;
  if not found then raise exception 'Troca não encontrada.'; end if;
  update public.resgates_pontos set status = p_status, observacao = coalesce(nullif(btrim(p_observacao), ''), observacao), atualizado_em = now() where id = p_resgate;
end $$;

create or replace function public.resgate_troca_tamanho(p_resgate uuid, p_tamanho text)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception 'Só o Admin Master registra a troca de tamanho.'; end if;
  if coalesce(btrim(p_tamanho), '') = '' then raise exception 'Informe o novo tamanho.'; end if;
  update public.resgates_pontos set troca_tamanho = btrim(p_tamanho), status = 'separado', atualizado_em = now() where id = p_resgate;
  if not found then raise exception 'Troca não encontrada.'; end if;
end $$;
revoke all on function public.resgate_troca_tamanho(uuid, text) from public, anon;
grant execute on function public.resgate_troca_tamanho(uuid, text) to authenticated;
