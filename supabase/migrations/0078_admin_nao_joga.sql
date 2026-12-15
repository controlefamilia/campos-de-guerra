-- A conta Admin Master administra; quem joga é a conta de jogador.
-- O Admin não compra ingresso e não aparece nas buscas de operadores e pessoas.
do $$
declare f record; corpo text;
begin
  -- Compra de ingressos: barra o Admin logo no começo
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'comprar_ingressos' loop
    corpo := pg_get_functiondef(f.oid);
    if position('A conta Admin não compra' in corpo) = 0 then
      corpo := regexp_replace(corpo, E'\nbegin\n', E'\nbegin\n  if public.is_admin() then raise exception ''A conta Admin não compra ingressos. Entre com a sua conta de jogador.''; end if;\n');
      execute corpo;
    end if;
  end loop;
  -- Buscas: Admin fica de fora
  corpo := pg_get_functiondef('public.buscar_pessoas(text, integer)'::regprocedure);
  if position('p.papel <> ''admin''' in corpo) = 0 then
    corpo := replace(corpo, 'where not coalesce(p.perfil_suspenso, false)', 'where not coalesce(p.perfil_suspenso, false) and p.papel <> ''admin''');
    execute corpo;
  end if;
  corpo := pg_get_functiondef('public.buscar_operadores(text, text, text, integer, integer)'::regprocedure);
  if position('p.papel <> ''admin''' in corpo) = 0 then
    corpo := replace(corpo, 'where p.perfil_publico and not p.perfil_suspenso and p.nickname is not null', 'where p.perfil_publico and not p.perfil_suspenso and p.nickname is not null and p.papel <> ''admin''');
    execute corpo;
  end if;
end $$;
