-- Assinatura com cartão de crédito em cobrança automática: o cliente digita o cartão só na página segura do Asaas,
-- e o Asaas cobra as próximas mensalidades no mesmo cartão. O nosso site nunca recebe os dados do cartão.
alter table public.assinaturas add column if not exists cartao_automatico boolean not null default false;
