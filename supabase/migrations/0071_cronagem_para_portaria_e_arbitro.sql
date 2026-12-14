-- Portaria e árbitros que já existiam ganham a cronagem (as funções novas já vêm com ela)
insert into public.permissoes (user_id, campo_id, chave)
select distinct p.user_id, p.campo_id, 'cronagem.registrar' from public.permissoes p
where p.chave in ('portaria.ler_qr', 'jogo.conduzir')
on conflict do nothing;
