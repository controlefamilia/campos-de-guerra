-- Pagamento online automático (Asaas do campo) passa a ser do Sargento para cima. A taxa de R$ 0,40 por ingresso sai por enquanto.
create or replace function public.campo_tem_recurso(p_campo uuid, p_recurso text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (case public.plano_do_campo(p_campo) when 'cabo' then 1 when 'sargento' then 2 else 3 end)
      >= (case p_recurso
            when 'financeiro' then 2 when 'rei' then 2 when 'liga' then 2 when 'pagamento_online' then 2
            when 'torneio' then 3 when 'aluguel' then 3 when 'transmissao' then 3 when 'fidelidade' then 3 when 'multicampo' then 3
            else 1 end);
$$;
-- Campo sem o recurso não fica com o pagamento automático ligado (nem depois de descer de plano)
create or replace function public.pix_automatico_por_plano() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'campos' then
    if new.pix_automatico and not public.campo_tem_recurso(new.id, 'pagamento_online') then new.pix_automatico := false; end if;
  else
    update public.campos c set pix_automatico = false where c.organizacao_id = new.id and c.pix_automatico and not public.campo_tem_recurso(c.id, 'pagamento_online');
  end if;
  return new;
end $$;
drop trigger if exists pix_automatico_plano_campo on public.campos;
create trigger pix_automatico_plano_campo before insert or update of pix_automatico, organizacao_id on public.campos for each row execute function public.pix_automatico_por_plano();
drop trigger if exists pix_automatico_plano_org on public.organizacoes;
create trigger pix_automatico_plano_org after update of plano, vitalicio, gratis_ate on public.organizacoes for each row execute function public.pix_automatico_por_plano();
update public.campos c set pix_automatico = false where c.pix_automatico and not public.campo_tem_recurso(c.id, 'pagamento_online');
