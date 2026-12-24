-- Venda pelo site e pelo app: só Pix (ou cartão, para campo com Asaas). Dinheiro, só na portaria do evento.
-- A venda online vai até 1 hora antes do horário do jogo; depois, só na portaria.
do $$
declare f regprocedure; d text; a text;
begin
  a := 'if v_ev.data_inicio <= now() then raise exception ''Este evento já começou.''; end if;';
  for f in select oid::regprocedure from pg_proc where proname = 'comprar_ingressos' and pronamespace = 'public'::regnamespace loop
    d := pg_get_functiondef(f);
    if position(a in d) = 0 then raise exception 'comprar_ingressos mudou (%)', f; end if;
    d := replace(d, a, a || '
  if v_ev.data_inicio - interval ''1 hour'' <= now() then raise exception ''Olá, você não consegue mais comprar online. Adquira seu ingresso na portaria do jogo.''; end if;
  if p_forma = ''dinheiro'' then raise exception ''A venda pelo site e pelo app é só no Pix. Pagamento em dinheiro, só na portaria do evento.''; end if;');
    execute d;
  end loop;
end $$;
