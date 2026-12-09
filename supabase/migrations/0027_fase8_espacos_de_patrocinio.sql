-- Fase 8: espaços de patrocínio durante a navegação (banners por posição e pop-up). Usa o banner já cadastrado no parceiro.
create table if not exists public.anuncios (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid not null references public.parceiros(id) on delete cascade,
  posicao text not null check (posicao in ('home_meio', 'eventos_topo', 'campos_topo', 'evento_pagina', 'hall_topo', 'central_topo', 'rodape', 'popup')),
  titulo text check (titulo is null or char_length(titulo) <= 80),
  inicio date not null default current_date,
  fim date,
  peso integer not null default 1 check (peso between 1 and 10),
  ativo boolean not null default true,
  criado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.anuncios enable row level security;
revoke all on public.anuncios from anon;
grant select, insert, update on public.anuncios to authenticated;
create policy anuncios_admin_ver on public.anuncios for select to authenticated using (public.is_admin());
create policy anuncios_admin_criar on public.anuncios for insert to authenticated with check (public.is_admin());
create policy anuncios_admin_editar on public.anuncios for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- O site só enxerga o necessário para exibir: nada de contrato, valor ou anotação interna.
create or replace function public.anuncios_ativos()
returns table (id uuid, parceiro_id uuid, posicao text, titulo text, peso integer, nome text, site_url text, banner_path text, logo_path text)
language sql stable security definer set search_path to '' as $$
  select a.id, a.parceiro_id, a.posicao, a.titulo, a.peso, p.nome, p.site_url, p.banner_path, p.logo_path
  from public.anuncios a join public.parceiros p on p.id = a.parceiro_id
  where a.ativo and p.ativo and a.inicio <= current_date and (a.fim is null or a.fim >= current_date)
    and (p.banner_path is not null or p.logo_path is not null);
$$;
revoke all on function public.anuncios_ativos() from public;
grant execute on function public.anuncios_ativos() to anon, authenticated;
