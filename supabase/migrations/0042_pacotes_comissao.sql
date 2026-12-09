-- Pacotes de loja: mensalidade + comissão sobre as vendas que vieram da plataforma.

alter table public.loja_planos add column if not exists comissao_pct numeric(5,2) not null default 0
  check (comissao_pct >= 0 and comissao_pct <= 100);

update public.loja_planos set preco_centavos = 8000,  comissao_pct = 3 where codigo = 'basico';
update public.loja_planos set preco_centavos = 15000, comissao_pct = 5 where codigo = 'premium';
update public.loja_planos set preco_centavos = 19000, comissao_pct = 7 where codigo = 'pro';
update public.loja_planos set preco_centavos = 22000, comissao_pct = 8 where codigo = 'master';

-- Cada mês informado guarda a % do pacote que valia naquele mês, para a conta não mudar se a loja trocar de pacote
alter table public.loja_vendas_cupom add column if not exists comissao_pct numeric(5,2);
create or replace function public.vendas_cupom_comissao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.comissao_pct is null then
    select lp.comissao_pct into new.comissao_pct
    from public.parceiros p join public.loja_planos lp on lp.codigo = p.plano where p.id = new.parceiro_id;
    new.comissao_pct := coalesce(new.comissao_pct, 0);
  elsif not public.is_admin() then
    new.comissao_pct := old.comissao_pct;  -- só o Admin Master corrige a % de um mês já lançado
  end if;
  return new;
end $$;
drop trigger if exists vendas_cupom_comissao on public.loja_vendas_cupom;
create trigger vendas_cupom_comissao before insert or update on public.loja_vendas_cupom
  for each row execute function public.vendas_cupom_comissao();
update public.loja_vendas_cupom v set comissao_pct = coalesce(lp.comissao_pct, 0)
from public.parceiros p left join public.loja_planos lp on lp.codigo = p.plano
where p.id = v.parceiro_id and v.comissao_pct is null;
