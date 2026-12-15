-- Menores: documento do responsável E do menor (frente e verso). A conferência automática lê os dois
-- e aprova quando o nome do pai ou da mãe que fez o cadastro aparece na filiação do documento do menor.

alter table public.dependente_documentos add column if not exists menor_frente_path text;
alter table public.dependente_documentos add column if not exists menor_verso_path text;
alter table public.dependente_documentos add column if not exists analise jsonb;
alter table public.dependente_documentos add column if not exists analisado_em timestamptz;

-- Reenvio: agora com os 4 documentos
drop function if exists public.dependente_reenviar_documentos(uuid, text, text);
create or replace function public.dependente_reenviar_documentos(p_menor uuid, p_frente text, p_verso text, p_menor_frente text, p_menor_verso text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.profiles where id = p_menor and responsavel_id = v_uid) then raise exception 'Dependente não encontrado.'; end if;
  if split_part(coalesce(p_frente, ''), '/', 1) <> v_uid::text or split_part(coalesce(p_verso, ''), '/', 1) <> v_uid::text
     or split_part(coalesce(p_menor_frente, ''), '/', 1) <> v_uid::text or split_part(coalesce(p_menor_verso, ''), '/', 1) <> v_uid::text then
    raise exception 'Envie as 4 fotos pela tela de dependentes.'; end if;
  insert into public.dependente_documentos (dependente_id, responsavel_id, frente_path, verso_path, menor_frente_path, menor_verso_path)
    values (p_menor, v_uid, p_frente, p_verso, p_menor_frente, p_menor_verso);
  update public.profiles set menor_status = 'pendente', menor_motivo = null where id = p_menor;
end $$;
revoke all on function public.dependente_reenviar_documentos(uuid, text, text, text, text) from public, anon;
grant execute on function public.dependente_reenviar_documentos(uuid, text, text, text, text) to authenticated;

-- A tela de conferência (Admin e Suporte) também vê os documentos do menor e o resultado da leitura
drop function if exists public.menores_para_conferir();
create or replace function public.menores_para_conferir()
returns table(id uuid, nome text, usuario text, data_nascimento date, parentesco text, menor_status text, menor_motivo text, criado_em timestamptz,
  responsavel_id uuid, responsavel_nome text, responsavel_email text, responsavel_telefone text, responsavel_nascimento date,
  frente_path text, verso_path text, consentimento_em timestamptz, menor_frente_path text, menor_verso_path text, analise jsonb, conferido_auto boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.pode_suporte('menores') then raise exception 'Apenas o Admin Master e o Suporte liberado conferem os documentos.'; end if;
  return query
    select p.id, p.nome, p.usuario, p.data_nascimento, p.parentesco, p.menor_status, p.menor_motivo, p.created_at,
      r.id, r.nome, r.email, r.telefone, r.data_nascimento, d.frente_path, d.verso_path, d.consentimento_em,
      d.menor_frente_path, d.menor_verso_path, d.analise, (p.menor_conferido_em is not null and p.menor_conferido_por is null)
    from public.profiles p join public.profiles r on r.id = p.responsavel_id
    left join lateral (select * from public.dependente_documentos x where x.dependente_id = p.id order by x.created_at desc limit 1) d on true
    order by (p.menor_status = 'pendente') desc, p.created_at desc;
end $$;
revoke all on function public.menores_para_conferir() from public, anon;
grant execute on function public.menores_para_conferir() to authenticated;
