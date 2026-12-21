-- Torneio com disputa de 3º lugar: os perdedores das semifinais se enfrentam; quem vence fica com o 3º lugar.
-- Só existe com 4 equipes ou mais (com 3, o perdedor da semifinal já é o 3º).
do $$
declare d text; a text;
begin
  -- Gerar a chave: cria o confronto do 3º lugar
  d := pg_get_functiondef('public.formato_gerar'::regproc);
  a := '    for k in 1..(tam / 2) loop';
  if position(a in d) = 0 then raise exception 'formato_gerar mudou'; end if;
  d := replace(d, a, '    if n >= 4 then
      insert into public.formato_confrontos (evento_id, fase, rodada, ordem) values (p_evento, ''terceiro'', fases + 1, 1);
    end if;
' || a);
  execute d;

  -- Encerrar a semifinal: o perdedor vai para a disputa do 3º lugar
  d := pg_get_functiondef('public.formato_encerrar'::regproc);
  a := '  if e.formato = ''torneio'' then perform public.formato_avancar(p_conf); end if;';
  if position(a in d) = 0 then raise exception 'formato_encerrar mudou'; end if;
  d := replace(d, a, a || '
  if e.formato = ''torneio'' and c.fase = ''semi'' then
    perdedor := case when v = c.equipe_a then c.equipe_b else c.equipe_a end;
    if c.ordem = 1 then update public.formato_confrontos set equipe_a = perdedor where evento_id = c.evento_id and fase = ''terceiro'';
    else update public.formato_confrontos set equipe_b = perdedor where evento_id = c.evento_id and fase = ''terceiro''; end if;
  end if;');
  execute d;

  -- Reabrir a semifinal: tira o perdedor da disputa do 3º, se ela ainda não começou
  d := pg_get_functiondef('public.formato_reabrir'::regproc);
  a := '  update public.formato_confrontos set status = ''ao_vivo'', vencedor = null, encerrado_em = null where id = p_conf;';
  if position(a in d) = 0 then raise exception 'formato_reabrir mudou'; end if;
  d := replace(d, a, '  if e.formato = ''torneio'' and c.fase = ''semi'' then
    if exists (select 1 from public.formato_confrontos where evento_id = c.evento_id and fase = ''terceiro'' and status <> ''agendado'') then raise exception ''A disputa do 3º lugar já começou.''; end if;
    if c.ordem = 1 then update public.formato_confrontos set equipe_a = null where evento_id = c.evento_id and fase = ''terceiro'';
    else update public.formato_confrontos set equipe_b = null where evento_id = c.evento_id and fase = ''terceiro''; end if;
  end if;
' || a);
  execute d;

  -- Pontos do site: o 3º lugar do torneio é quem vence a disputa do 3º; a final nunca é confundida com ela
  d := pg_get_functiondef('public.pontos_apurar_evento_interno'::regproc);
  a := 'c.status = ''encerrado'' order by c.rodada desc, c.ordem limit 1';
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 2 then raise exception 'pontos_apurar_evento_interno mudou'; end if;
  d := replace(d, a, 'c.status = ''encerrado'' and c.fase <> ''terceiro'' order by c.rodada desc, c.ordem limit 1');
  a := ' then 2 end
          else dense_rank()';
  if position(a in d) = 0 then raise exception 'pontos_apurar_evento_interno mudou (2)'; end if;
  d := replace(d, a, ' then 2
                 when q.id = (select c.vencedor from public.formato_confrontos c where c.evento_id = p_evento and c.fase = ''terceiro'' and c.status = ''encerrado'') then 3 end
          else dense_rank()');
  execute d;
end $$;
