-- Pendências das Fases 4 e 5: função escolhida por ingresso, álbum de fotos do evento e banner da temporada.
alter table public.ingressos add column classe text references public.classes_jogo(chave) on delete set null;
create index ingressos_classe_idx on public.ingressos (classe);

create or replace function public.definir_classe_ingresso(p_ingresso uuid, p_classe text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ing public.ingressos; v_classe text := nullif(p_classe, '');
begin
  select * into v_ing from public.ingressos where id = p_ingresso for update;
  if not found or v_ing.cliente_id is distinct from (select auth.uid()) then raise exception 'Ingresso não encontrado.'; end if;
  if v_ing.status not in ('aguardando_pagamento', 'pago') then raise exception 'Este ingresso não pode mais ser alterado.'; end if;
  if v_classe is not null and not exists (select 1 from public.classes_jogo where chave = v_classe and ativo) then raise exception 'Função inválida.'; end if;
  update public.ingressos set classe = v_classe where id = p_ingresso;
end $$;
revoke all on function public.definir_classe_ingresso(uuid, text) from public, anon;
grant execute on function public.definir_classe_ingresso(uuid, text) to authenticated;

-- O snapshot da escalação passa a usar a função escolhida no ingresso; sem escolha, vale a classe do perfil.
create or replace function public.registrar_escalacao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'utilizado' and new.cliente_id is not null and (tg_op = 'INSERT' or old.status is distinct from 'utilizado') then
    insert into public.escalacoes (evento_id, user_id, equipe_id, equipe_nome, equipe_sigla, squad_nome, cargo, classe)
    select new.evento_id, p.id, e.id, e.nome, e.sigla, s.nome, m.cargo, (select c.nome from public.classes_jogo c where c.chave = coalesce(new.classe, p.classe_preferida))
    from public.profiles p left join public.equipe_membros m on m.user_id = p.id left join public.equipes e on e.id = m.equipe_id left join public.squads s on s.id = m.squad_id
    where p.id = new.cliente_id
    on conflict do nothing;
  end if;
  return new;
end $$;

create table public.evento_fotos (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references public.eventos(id) on delete cascade,
  path text not null, legenda text check (legenda is null or length(legenda) <= 140),
  enviado_por uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now());
create index evento_fotos_evento_idx on public.evento_fotos (evento_id);
create index evento_fotos_enviado_por_idx on public.evento_fotos (enviado_por);
alter table public.evento_fotos enable row level security;
create policy evento_fotos_select on public.evento_fotos for select using (exists (select 1 from public.eventos e where e.id = evento_id));
create policy evento_fotos_insert on public.evento_fotos for insert to authenticated
  with check (public.tem_permissao('eventos.gerenciar', public.campo_do_evento(evento_id)) and path like 'eventos/' || evento_id || '/%'
              and (select count(*) from public.evento_fotos f where f.evento_id = evento_fotos.evento_id) < 40);
create policy evento_fotos_delete on public.evento_fotos for delete to authenticated using (public.tem_permissao('eventos.gerenciar', public.campo_do_evento(evento_id)));
revoke all on public.evento_fotos from anon, authenticated;
grant select on public.evento_fotos to anon, authenticated;
grant insert, delete on public.evento_fotos to authenticated;

create or replace function public.pode_gerir_midia(p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_tipo text := split_part(p_nome, '/', 1); v_id uuid;
begin
  begin v_id := split_part(p_nome, '/', 2)::uuid; exception when others then return false; end;
  if v_tipo = 'campos' then return public.tem_permissao('campo.editar', v_id);
  elsif v_tipo = 'eventos' then return public.tem_permissao('eventos.gerenciar', public.campo_do_evento(v_id));
  elsif v_tipo = 'perfis' then return v_id = (select auth.uid());
  elsif v_tipo = 'equipes' then return coalesce(public.cargo_na_equipe(v_id) in ('comandante', 'subcomandante'), false);
  elsif v_tipo = 'temporadas' then return public.is_admin();
  end if;
  return false;
end $$;

create or replace function public.definir_banner_temporada(p_temporada uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Apenas o Admin Master.'; end if;
  if nullif(p_path, '') is not null and p_path not like 'temporadas/' || p_temporada || '/%' then raise exception 'Imagem inválida.'; end if;
  update public.temporadas set banner_path = nullif(p_path, '') where id = p_temporada;
end $$;
revoke all on function public.definir_banner_temporada(uuid, text) from public, anon;
grant execute on function public.definir_banner_temporada(uuid, text) to authenticated;
