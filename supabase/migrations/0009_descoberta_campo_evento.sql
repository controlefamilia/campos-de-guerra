-- Fase 1 (descoberta): dados públicos do campo para página própria, mapa e agenda; detalhes do evento
alter table public.campos
  add column uf text check (uf is null or uf ~ '^[A-Z]{2}$'),
  add column cep text,
  add column pais text not null default 'BR',
  add column latitude numeric(9, 6) check (latitude is null or latitude between -90 and 90),
  add column longitude numeric(9, 6) check (longitude is null or longitude between -180 and 180),
  add column como_chegar text,
  add column estrutura text,
  add column modalidades text,
  add column contato text;
update public.campos set uf = 'MG' where uf is null and cidade ilike '%MG%';

alter table public.eventos
  add column data_fim timestamptz,
  add column briefing text,
  add column checklist text;

-- Vitrine: eventos com dados do campo para busca por cidade/UF e vagas restantes (respeita as regras de acesso de quem consulta)
create view public.eventos_vitrine with (security_invoker = true) as
select e.*, c.nome as campo_nome, c.endereco as campo_endereco, c.cidade as campo_cidade, c.uf as campo_uf,
       c.latitude as campo_latitude, c.longitude as campo_longitude,
       greatest(e.vagas - public.vagas_ocupadas(e.id), 0) as vagas_restantes
from public.eventos e join public.campos c on c.id = e.campo_id;
revoke all on public.eventos_vitrine from anon, authenticated;
grant select on public.eventos_vitrine to anon, authenticated;
