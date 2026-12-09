-- Shopify (apps criados a partir de 01/12/2026) só aceita tokens offline que expiram em 1 h,
-- renovados com um refresh_token de 90 dias. Guardamos os dois e a validade.
alter table public.lojas_tokens
  add column if not exists refresh_token text,
  add column if not exists expira_em timestamptz,
  add column if not exists refresh_expira_em timestamptz;
