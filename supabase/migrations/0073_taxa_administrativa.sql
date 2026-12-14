-- Pagamento online pelo Asaas do campo: Pix, cartão de débito ou de crédito.
-- O operador paga ingresso + "Taxa Administrativa do Site" (o que o Asaas desconta), e o campo recebe o ingresso limpo.
alter table public.ingresso_cobrancas add column if not exists metodo text not null default 'pix';
alter table public.ingresso_cobrancas drop constraint if exists ingresso_cobrancas_metodo_ck;
alter table public.ingresso_cobrancas add constraint ingresso_cobrancas_metodo_ck check (metodo in ('pix', 'debito', 'credito'));
alter table public.ingresso_cobrancas add column if not exists taxa_centavos integer not null default 0;
alter table public.ingresso_cobrancas add column if not exists ingressos_centavos integer;
