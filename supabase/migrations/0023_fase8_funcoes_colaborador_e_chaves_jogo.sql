-- Fase 8, etapa 1: funções de colaborador (Portaria, Árbitro de campo, Suporte de campo) e chaves do jogo ao vivo.
insert into public.permissoes_catalogo (chave, modulo, rotulo, ordem) values
  ('jogo.conduzir', 'Jogo ao vivo', 'Iniciar, pausar e encerrar o jogo e registrar a pontuação', 131),
  ('jogo.registrar', 'Jogo ao vivo', 'Registrar acontecimentos e ocorrências com foto durante o jogo', 132)
on conflict (chave) do nothing;

-- Quem já organiza eventos de um campo recebe as chaves novas, para poder repassá-las à equipe.
insert into public.permissoes (user_id, campo_id, chave)
select p.user_id, p.campo_id, k.chave
from public.permissoes p cross join (values ('jogo.conduzir'), ('jogo.registrar')) as k(chave)
where p.chave = 'eventos.gerenciar'
on conflict do nothing;

create table if not exists public.colaborador_funcoes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  campo_id uuid not null references public.campos(id) on delete cascade,
  funcao text not null check (funcao in ('portaria', 'arbitro', 'suporte')),
  definido_por uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (user_id, campo_id)
);
alter table public.colaborador_funcoes enable row level security;
revoke all on public.colaborador_funcoes from anon;
grant select, insert, update, delete on public.colaborador_funcoes to authenticated;

create policy colaborador_funcoes_select on public.colaborador_funcoes for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin() or public.tem_grant('equipe.gerenciar', campo_id));
create policy colaborador_funcoes_insert on public.colaborador_funcoes for insert to authenticated
  with check (public.is_admin() or (user_id <> (select auth.uid()) and public.tem_grant('equipe.gerenciar', campo_id)));
create policy colaborador_funcoes_update on public.colaborador_funcoes for update to authenticated
  using (public.is_admin() or (user_id <> (select auth.uid()) and public.tem_grant('equipe.gerenciar', campo_id)))
  with check (public.is_admin() or (user_id <> (select auth.uid()) and public.tem_grant('equipe.gerenciar', campo_id)));
create policy colaborador_funcoes_remove on public.colaborador_funcoes for delete to authenticated
  using (public.is_admin() or (user_id <> (select auth.uid()) and public.tem_grant('equipe.gerenciar', campo_id)));
