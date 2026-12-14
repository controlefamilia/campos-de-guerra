-- Portaria: a lista offline leva usuário, número (#12345), email e foto para a busca e para reconhecer a pessoa
do $$
declare d text := pg_get_functiondef('public.portaria_lista_offline(uuid)'::regprocedure);
begin
  if position('''cod''' in d) = 0 then
    d := replace(d, '''parentesco'', p.parentesco)', '''parentesco'', p.parentesco, ''usuario'', coalesce(p.usuario, p.nickname), ''cod'', p.codigo, ''email'', p.email, ''avatar'', p.avatar_path)');
    execute d;
  end if;
end $$;
