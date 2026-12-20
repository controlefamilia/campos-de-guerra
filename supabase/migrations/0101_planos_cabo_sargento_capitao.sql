-- Três pacotes para donos de campo: Cabo, Sargento e Capitão. O plano Comando antigo sai da página (fica guardado, inativo).
-- O que cada plano libera, com a explicação de cada item, fica no catálogo da página de Planos (fase16.js).
insert into public.planos_venda (codigo, publico, nome, subtitulo, preco_mensal_centavos, meses_gratis_anual, beneficios, destaque, ordem, ativo, usuarios_inclusos, cobranca)
values
  ('cabo', 'comando', 'Cabo', 'Para organizar o campo e vender ingressos online', 11990, 2,
   array['Página do campo, agenda de jogos e venda de ingressos online', 'Portaria automática com QR Code', 'Jogo ao vivo Forfun para SAR, MilSim, CQB e outros', 'Pontos por jogador e soma do time em cada jogo', '3 usuários'], false, 1, true, 3, 'recorrente'),
  ('sargento', 'comando', 'Sargento', 'Para controlar o lucro e fazer jogos com formato', 23990, 2,
   array['Tudo do Cabo', 'Financeiro completo: receitas, despesas e lucro do mês', 'Modalidades Rei da Colina e Liga', '6 usuários'], true, 2, true, 6, 'recorrente'),
  ('capitao', 'comando', 'Capitão', 'Tudo o que o sistema tem, para o campo completo', 35990, 2,
   array['Tudo do Sargento', 'Todas as modalidades, incluindo Torneio', 'Aluguel de equipamento', 'Transmissão na TV ou projetor do evento', '10 usuários'], false, 3, true, 10, 'recorrente')
on conflict (codigo) do update set publico = excluded.publico, nome = excluded.nome, subtitulo = excluded.subtitulo, preco_mensal_centavos = excluded.preco_mensal_centavos,
  meses_gratis_anual = excluded.meses_gratis_anual, beneficios = excluded.beneficios, destaque = excluded.destaque, ordem = excluded.ordem, ativo = true,
  usuarios_inclusos = excluded.usuarios_inclusos, cobranca = excluded.cobranca, atualizado_em = now();
update public.planos_venda set ativo = false, atualizado_em = now() where codigo = 'comando';
