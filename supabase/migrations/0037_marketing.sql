-- Etapa 3: códigos das ferramentas de anúncio e análise, definidos pelo Admin Master.
-- Os identificadores são públicos por natureza (aparecem no código de qualquer site que os usa), por isso a leitura é aberta.

create table if not exists public.config_marketing (
  id smallint primary key default 1 check (id = 1),
  meta_pixel text check (meta_pixel is null or meta_pixel ~ '^[0-9]{10,20}$'),
  ga4 text check (ga4 is null or ga4 ~ '^G-[A-Z0-9]{4,15}$'),
  gtm text check (gtm is null or gtm ~ '^GTM-[A-Z0-9]{4,12}$'),
  google_ads text check (google_ads is null or google_ads ~ '^AW-[0-9]{6,15}$'),
  google_ads_rotulo_compra text check (google_ads_rotulo_compra is null or google_ads_rotulo_compra ~ '^[A-Za-z0-9_-]{4,40}$'),
  tiktok_pixel text check (tiktok_pixel is null or tiktok_pixel ~ '^[A-Z0-9]{10,30}$'),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.profiles(id) on delete set null
);
insert into public.config_marketing (id) values (1) on conflict (id) do nothing;

alter table public.config_marketing enable row level security;
revoke all on public.config_marketing from anon, authenticated;
grant select on public.config_marketing to anon, authenticated;
grant update on public.config_marketing to authenticated;
drop policy if exists config_marketing_ler on public.config_marketing;
drop policy if exists config_marketing_admin on public.config_marketing;
create policy config_marketing_ler on public.config_marketing for select to anon, authenticated using (true);
create policy config_marketing_admin on public.config_marketing for update to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.config_marketing_carimbo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  insert into public.auditoria (quem, acao, tabela, registro_id) values (auth.uid(), 'alterou os códigos de marketing', 'config_marketing', null);
  return new;
end $$;
drop trigger if exists config_marketing_carimbo on public.config_marketing;
create trigger config_marketing_carimbo before update on public.config_marketing
for each row execute function public.config_marketing_carimbo();
