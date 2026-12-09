-- Campo x Jogo: o campo guarda o PADRÃO dos limites de FPS e de "recebe iniciantes";
-- cada jogo pode usar o padrão (nulo) ou ter regras próprias.

alter table public.eventos add column if not exists limites_fps jsonb;
alter table public.eventos add column if not exists aceita_iniciante boolean;
do $$ begin
  alter table public.eventos add constraint eventos_limites_fps_check check (limites_fps is null or public.limites_fps_validos(limites_fps));
exception when duplicate_object then null; end $$;

comment on column public.campos.limites_fps is 'Padrão do campo. O jogo usa este valor quando eventos.limites_fps é nulo.';
comment on column public.campos.aceita_iniciante is 'Padrão do campo. O jogo usa este valor quando eventos.aceita_iniciante é nulo.';
comment on column public.eventos.limites_fps is 'Limites próprios deste jogo. Nulo = usa o padrão do campo.';
comment on column public.eventos.aceita_iniciante is 'Próprio deste jogo. Nulo = usa o padrão do campo.';

-- A vitrine de eventos passa a entregar o que vale para cada jogo
create or replace view public.vitrine_eventos with (security_invoker = true) as
select e.id, e.campo_id, e.titulo, e.modalidade, e.descricao, e.regras, e.data_inicio, e.preco_centavos, e.vagas, e.status,
  e.created_by, e.created_at, e.data_fim, e.briefing, e.checklist, e.banner_path,
  c.nome as campo_nome, c.endereco as campo_endereco, c.cidade as campo_cidade, c.uf as campo_uf,
  c.latitude as campo_latitude, c.longitude as campo_longitude, c.banner_path as campo_banner_path, c.logo_path as campo_logo_path,
  greatest(e.vagas - public.vagas_ocupadas(e.id), 0) as vagas_restantes,
  coalesce(e.limites_fps, c.limites_fps, '{}'::jsonb) as limites_fps,
  (e.limites_fps is not null) as limites_proprios,
  coalesce(e.aceita_iniciante, c.aceita_iniciante, false) as aceita_iniciante,
  (e.aceita_iniciante is not null) as iniciante_proprio,
  c.aluga_equipamento as campo_aluga_equipamento
from public.eventos e
join public.campos c on c.id = e.campo_id;
