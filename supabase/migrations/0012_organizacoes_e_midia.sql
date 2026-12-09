-- Organização (cliente do SaaS) acima do campo; assinatura preparada, sem valores comerciais definidos
create table public.organizacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  documento text,
  contato text,
  plano text,
  assinatura_status text not null default 'teste' check (assinatura_status in ('teste', 'ativa', 'suspensa', 'cancelada')),
  criado_por uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index organizacoes_criado_por_idx on public.organizacoes (criado_por);
revoke all on public.organizacoes from anon, authenticated;
grant select, insert, update on public.organizacoes to authenticated;
alter table public.organizacoes enable row level security;
create policy organizacoes_select on public.organizacoes for select to authenticated using (public.is_admin());
create policy organizacoes_insert on public.organizacoes for insert to authenticated with check (public.is_admin());
create policy organizacoes_update on public.organizacoes for update to authenticated using (public.is_admin()) with check (public.is_admin());
create trigger auditar_organizacoes after insert or update on public.organizacoes for each row execute function public.auditar();

alter table public.campos
  add column organizacao_id uuid references public.organizacoes (id) on delete set null,
  add column logo_path text,
  add column banner_path text;
create index campos_organizacao_idx on public.campos (organizacao_id);
alter table public.eventos add column banner_path text;

-- Só o Admin Master vincula um campo a uma organização
create or replace function public.proteger_aprovacao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    if tg_op = 'INSERT' then new.aprovado := false; new.organizacao_id := null;
    else new.aprovado := old.aprovado; new.organizacao_id := old.organizacao_id; end if;
  end if;
  if tg_op = 'INSERT' then
    new.financeiro_visivel_plataforma := false;
  elsif not public.tem_grant('financeiro.editar', new.id) then
    new.financeiro_visivel_plataforma := old.financeiro_visivel_plataforma;
  end if;
  return new;
end $$;

-- Galeria do campo
create table public.campo_fotos (
  id uuid primary key default gen_random_uuid(),
  campo_id uuid not null references public.campos (id) on delete cascade,
  path text not null,
  legenda text,
  enviado_por uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index campo_fotos_campo_idx on public.campo_fotos (campo_id, created_at);
create index campo_fotos_enviado_por_idx on public.campo_fotos (enviado_por);
revoke all on public.campo_fotos from anon, authenticated;
grant select on public.campo_fotos to anon, authenticated;
grant insert, delete on public.campo_fotos to authenticated;
alter table public.campo_fotos enable row level security;
create policy campo_fotos_select on public.campo_fotos for select to anon, authenticated using (public.campo_publico(campo_id) or public.gerencia_campo(campo_id));
create policy campo_fotos_insert on public.campo_fotos for insert to authenticated with check (public.tem_permissao('campo.editar', campo_id));
create policy campo_fotos_delete on public.campo_fotos for delete to authenticated using (public.tem_permissao('campo.editar', campo_id));

-- Imagens públicas (logo, banner, galeria, banner de evento). Pasta: campos/<id do campo>/... ou eventos/<id do evento>/...
create function public.pode_gerir_midia(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_tipo text := split_part(p_nome, '/', 1); v_id uuid;
begin
  begin v_id := split_part(p_nome, '/', 2)::uuid; exception when others then return false; end;
  if v_tipo = 'campos' then return public.tem_permissao('campo.editar', v_id);
  elsif v_tipo = 'eventos' then return public.tem_permissao('eventos.gerenciar', public.campo_do_evento(v_id));
  end if;
  return false;
end $$;
revoke execute on function public.pode_gerir_midia(text) from public, anon;
grant execute on function public.pode_gerir_midia(text) to authenticated;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('midia', 'midia', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy midia_insert on storage.objects for insert to authenticated with check (bucket_id = 'midia' and public.pode_gerir_midia(name));
create policy midia_delete on storage.objects for delete to authenticated using (bucket_id = 'midia' and public.pode_gerir_midia(name));
create policy midia_select_gestor on storage.objects for select to authenticated using (bucket_id = 'midia' and public.pode_gerir_midia(name));

-- Vitrine com as imagens (substitui eventos_vitrine nas telas)
create view public.vitrine_eventos with (security_invoker = true) as
select e.*, c.nome as campo_nome, c.endereco as campo_endereco, c.cidade as campo_cidade, c.uf as campo_uf,
       c.latitude as campo_latitude, c.longitude as campo_longitude, c.banner_path as campo_banner_path, c.logo_path as campo_logo_path,
       greatest(e.vagas - public.vagas_ocupadas(e.id), 0) as vagas_restantes
from public.eventos e join public.campos c on c.id = e.campo_id;
revoke all on public.vitrine_eventos from anon, authenticated;
grant select on public.vitrine_eventos to anon, authenticated;
