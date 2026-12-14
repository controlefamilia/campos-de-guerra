-- Transmissão: quem não preencheu o nome do participante aparece com o nome da conta
do $$
declare d text := pg_get_functiondef('public.transmissao_dados(uuid)'::regprocedure);
begin
  if position('coalesce(x.participante_nome' in d) = 0 then
    d := replace(d, 'select participante_nome from public.ingressos where id = ', 'select coalesce(x.participante_nome, (select pp.nome from public.profiles pp where pp.id = x.cliente_id)) from public.ingressos x where x.id = ');
    d := replace(d, '''nome'', i.participante_nome,', '''nome'', coalesce(i.participante_nome, (select pp.nome from public.profiles pp where pp.id = i.cliente_id)),');
    execute d;
  end if;
end $$;
