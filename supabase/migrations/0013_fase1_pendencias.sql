create or replace function public.definir_papel(p_user uuid, p_papel public.papel) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master pode alterar papéis.'; end if;
  if p_papel <> 'admin' and exists (select 1 from public.profiles where id = p_user and papel = 'admin')
     and (select count(*) from public.profiles where papel = 'admin') <= 1 then
    raise exception 'Este é o último Admin Master. Promova outra pessoa antes de alterar este cargo.';
  end if;
  update public.profiles set papel = p_papel where id = p_user;
end $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and papel = 'admin')
    and (not exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified')
         or coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2');
$$;

alter table public.campos add column video_url text check (video_url is null or video_url ~ '^https://');

create table public.favoritos (
  user_id uuid not null references public.profiles (id) on delete cascade,
  campo_id uuid not null references public.campos (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, campo_id)
);
create index favoritos_campo_idx on public.favoritos (campo_id);
revoke all on public.favoritos from anon, authenticated;
grant select, insert, delete on public.favoritos to authenticated;
alter table public.favoritos enable row level security;
create policy favoritos_select on public.favoritos for select to authenticated using (user_id = (select auth.uid()));
create policy favoritos_insert on public.favoritos for insert to authenticated with check (user_id = (select auth.uid()));
create policy favoritos_delete on public.favoritos for delete to authenticated using (user_id = (select auth.uid()));

create table public.avaliacoes (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  nota integer not null check (nota between 1 and 5),
  comentario text check (comentario is null or length(comentario) <= 600),
  created_at timestamptz not null default now(),
  unique (campo_id, user_id)
);
create index avaliacoes_user_idx on public.avaliacoes (user_id);
create function public.pode_avaliar(p_campo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ingressos i join public.eventos e on e.id = i.evento_id
                 where i.cliente_id = (select auth.uid()) and i.status = 'utilizado' and e.campo_id = p_campo);
$$;
create function public.avaliacoes_do_campo(p_campo uuid)
returns table (nota integer, comentario text, autor text, dia date, media numeric, total integer)
language sql stable security definer set search_path = '' as $$
  select a.nota, a.comentario, split_part(coalesce(nullif(trim(p.nome), ''), 'Jogador'), ' ', 1), a.created_at::date,
         round(avg(a.nota) over (), 1), (count(*) over ())::integer
  from public.avaliacoes a join public.profiles p on p.id = a.user_id
  where a.campo_id = p_campo and (public.campo_publico(p_campo) or public.gerencia_campo(p_campo))
  order by a.created_at desc limit 50;
$$;
revoke execute on function public.pode_avaliar(uuid), public.avaliacoes_do_campo(uuid) from public;
grant execute on function public.pode_avaliar(uuid) to authenticated;
grant execute on function public.avaliacoes_do_campo(uuid) to anon, authenticated;
revoke all on public.avaliacoes from anon, authenticated;
grant select, insert, update, delete on public.avaliacoes to authenticated;
alter table public.avaliacoes enable row level security;
create policy avaliacoes_select on public.avaliacoes for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy avaliacoes_insert on public.avaliacoes for insert to authenticated with check (user_id = (select auth.uid()) and public.pode_avaliar(campo_id));
create policy avaliacoes_update on public.avaliacoes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and public.pode_avaliar(campo_id));
create policy avaliacoes_delete on public.avaliacoes for delete to authenticated using (user_id = (select auth.uid()) or public.is_admin());
