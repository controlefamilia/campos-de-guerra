-- Formas de pagamento das assinaturas que o Admin Master liga e desliga (Pix Automático, cartão recorrente, boleto)
create table if not exists public.formas_pagamento_planos (
  forma text primary key check (forma in ('pix', 'cartao', 'boleto')),
  ativo boolean not null default true,
  ordem integer not null default 0,
  atualizado_em timestamptz not null default now()
);
insert into public.formas_pagamento_planos (forma, ativo, ordem) values ('pix', true, 1), ('cartao', true, 2), ('boleto', false, 3)
on conflict (forma) do nothing;
alter table public.formas_pagamento_planos enable row level security;
drop policy if exists formas_pagamento_ver on public.formas_pagamento_planos;
create policy formas_pagamento_ver on public.formas_pagamento_planos for select using (true);
drop policy if exists formas_pagamento_admin on public.formas_pagamento_planos;
create policy formas_pagamento_admin on public.formas_pagamento_planos for update using (public.is_admin()) with check (public.is_admin());
grant select on public.formas_pagamento_planos to anon, authenticated;
grant update (ativo, atualizado_em) on public.formas_pagamento_planos to authenticated;
