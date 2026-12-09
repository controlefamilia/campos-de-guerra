# Campo de Batalha — Fase 0: diagnóstico e plano

Data: 08/12/2026. Base: Blueprint e Prompt Mestre v1.0.

## Stack encontrada

- Frontend: site estático (HTML, CSS, JavaScript sem framework), três áreas: `/` (jogadores), `/equipe`, `/admin`.
- Backend: Supabase (Postgres com regras de acesso por linha, autenticação, armazenamento privado, três funções de servidor).
- Hospedagem: Netlify, publicada a partir do repositório `controlefamilia/campos-de-guerra` (branch `main`).
- Migrações versionadas em `supabase/migrations/` (0001 a 0009). Todas são aditivas; nenhuma apaga dados.
- Plano gratuito do Supabase e do Netlify: adequado a testes, não a operação nacional (ver Riscos).

## Inventário por seção do Prompt Mestre

Legenda: **Pronto** (implementado e testado), **Parcial**, **Ausente**, **Bloqueado** (depende de decisão ou credencial).

| Seção | Situação | O que existe | O que falta |
|---|---|---|---|
| 02 Identidade | Pronto | Logo verde/caqui, paleta do documento, títulos condensados, tema escuro responsivo | Favicon com o símbolo (precisa de aprovação visual); revisão formal de contraste AA |
| 03 Multi-campo e comercial | Parcial | Vários campos, cada um com equipe e financeiro próprios; Admin Master global | Organização/tenant acima do campo; planos SaaS, assinatura, taxa de serviço; país, moeda e fuso por campo |
| 04 Usuários e permissões | Parcial | Papéis (cliente, gerente, admin), gerente restrito aos campos liberados, permissões de portaria e de financeiro por pessoa, histórico de ações, checagem no banco | Catálogo de permissões por módulo e ação com caixas de seleção; negar por padrão para gerente; MFA; proteção do último admin; revogação de sessões |
| 05 Portal público | Parcial | Home com busca por texto, UF, modalidade, data, preço e vagas; eventos passados saem da vitrine | Mapa em lista; ranking e equipes na home; SEO por página (o site usa rotas por `#`), sitemap; diretório de jogadores |
| 06 Página do campo | Parcial | Página própria, descrição, estrutura, contato, endereço, rota Google Maps/Waze pela entrada cadastrada, calendário mensal, próximos eventos e arquivo | Logo, banner, galeria e vídeos; avaliações verificadas; favoritos; regras versionadas |
| 07 Evento, inscrição e tickets | Parcial | Página do evento, briefing, regras, checklist, reserva com prazo, limite por pessoa, vagas sem estouro, QR único, .ics, aceite de termo | Banner; lotes; inscrição em grupo e tickets nominativos; lista de espera; transferência; pagamento por provedor com webhook; estorno |
| 08 Operação e portaria | Parcial | Leitura de QR pela câmera, código manual, entrada única, confirmação de dinheiro por pessoa autorizada, colaboradores por evento, caixa da portaria | Check-out, busca por nome, cadastro presencial, equipamentos e estoque, ocorrências, procedimento para falha de rede |
| 09 Financeiro em três níveis | Pronto (núcleo) | Geral, por campo e por evento sobre a mesma base; recebido, pendente e previsto; recorrências; comprovantes; categorias; filtros; gráficos; CSV; permissões; histórico | Fornecedores; conciliação e fechamento; estornos por ajuste em vez de exclusão; PDF; receita da plataforma separada |
| 10 Central do Operador e perfil | Ausente | Conta com ingressos | Nickname, skin, perfil público com privacidade, busca, comparação |
| 11 Equipes e squads | Ausente | — | Tudo |
| 12 Ciclo do evento e resultados | Parcial | Estados do evento e do ingresso; presença pelo check-in | Súmula, validação, publicação, contestação, retificação |
| 13 K/D, AAR e comparação | Ausente | — | Tudo |
| 14 XP, patentes e conquistas | Ausente | — | Tudo |
| 15 Ranking e temporadas | Ausente | — | Tudo |
| 16 Fidelidade e patrocinadores | Ausente | — | Tudo. Roleta e sorteios nascem bloqueados até parecer jurídico |
| 17 Comunidade e notificações | Ausente | — | Tudo. Envio de e-mail depende de serviço contratado |
| 18 Segurança e LGPD | Parcial | Regras de acesso no banco, arquivos privados com links temporários, limite de tentativas na recuperação de senha, páginas legais, aceite registrado | MFA, limite de requisições geral, backups testados, exportação e exclusão de dados do titular |

## Plano de execução

1. **Fase 1 — Fundação** (em andamento). Entregue: busca na home, página do campo com mapa e calendário, detalhes do evento, identidade do documento. Próximo: central de permissões com caixas de seleção e negar por padrão; organização acima do campo; mídia (banner e galeria).
2. **Fase 2 — Produto vendável.** Lotes, tickets nominativos e em grupo, lista de espera, estorno, portaria completa, fechamento financeiro. Pagamento automático depende da escolha do provedor.
3. **Fase 3 — Jogador.** Central do Operador, nickname e skin, perfil público com privacidade, equipes, squads e convites.
4. **Fase 4 — Resultados.** Súmula, validação, publicação, AAR, K/D e comparação.
5. **Fase 5 — Jogo digital.** XP, patentes, conquistas, temporadas e ranking nacional.
6. **Fase 6 — Crescimento.** Fidelidade, patrocinadores, notificações. Sorteios bloqueados.
7. **Fase 7 — Escala.** Revisão de segurança, desempenho, PWA, preparação internacional.

Cada fase só é dada como concluída com os testes de aceite do item 19 do Prompt Mestre executados.

## Decisões que bloqueiam

- **Provedor de pagamento** (Pix automático, cartão, repasse ao campo com split): sem ele, o pagamento segue por confirmação manual.
- **Serviço de e-mail**: sem ele, não há confirmação de e-mail nem notificações por e-mail.
- **Planos pagos** de banco e hospedagem antes de operar com campos reais (o gratuito pausa por inatividade e tem limites baixos).
- **Dados da empresa** (razão social, CNPJ, contato) para as páginas legais, e revisão jurídica dos termos.
- **Modelo comercial**: valores de assinatura e taxa por ingresso.
- **Parecer jurídico** para qualquer promoção com sorteio.
- **Método de apuração** de eliminações por campo, antes do ranking oficial.

## Riscos

- O site usa rotas por `#`, que buscadores não indexam por página. SEO real por campo e evento exige mudar a forma de servir as páginas; é uma mudança de arquitetura a decidir antes da Fase 3.
- O cadastro não verifica e-mail (decisão tomada para funcionar sem serviço de envio).
- A recuperação de senha por e-mail, telefone e data de nascimento é mais fraca que um código enviado ao usuário.
- Repositório público: o código é visível; não há segredos nele.

## Andamento (atualizado em 08/12/2026)

### Fase 1 — concluída, com uma pendência
Feito: descoberta pública com busca e filtros, página de campo e de evento, organizações, mídia, central de permissões,
financeiro em três níveis pertencente ao campo, verificação em duas etapas, proteção do último Admin Master, encerrar sessões,
vídeo do campo, favoritos e avaliações.
Pendente: páginas indexáveis (SEO) de campo e evento. Exige mudar a forma de servir o site e fica como bloco próprio antes da Fase 3.

### Fase 2 — entregue (migrações 0014 e 0015, arquivo fase2.js)
- Lotes e tipos de ingresso, com preço, quantidade, período e ordem.
- Compra em grupo com ingressos nominativos, um QR Code por participante, troca de participante e limite por pessoa configurável.
- Lista de espera com fila automática e vaga reservada por 24 horas. O aviso é só dentro do site (não há serviço de e-mail).
- Estorno total, parcial ou sem devolução, com reflexo no financeiro. O sistema registra; a devolução do dinheiro é manual.
- Portaria: QR Code, busca por nome ou telefone, entrada, saída e retorno, venda na hora, contadores ao vivo.
- Equipamentos de aluguel com estoque, retirada e devolução; receita de aluguel entra sozinha no financeiro.
- Ocorrências com tipo, gravidade e resolução.
- Fechamento financeiro do evento com conferência de caixa e trava; conciliação com o extrato; exportação em PDF.

Não entrou na Fase 2: pagamento automático (depende de escolher o provedor) e avisos por e-mail ou WhatsApp (depende do serviço de envio).

Testado só no banco, não nas telas: lista de espera, venda na hora, empréstimo de equipamento, ocorrências, fechamento e conciliação
(o Admin Master não enxerga o financeiro dos campos, então essas telas precisam de um login de gerente).

### Páginas indexáveis — entregue
Endereços próprios para evento, campo e operador (/evento/<id>, /campo/<id>, /operador/<nickname>), com título, descrição,
dados estruturados, imagem de pré-visualização, sitemap.xml e robots.txt. Perfil privado responde 404 com noindex.

### Fase 3 — parte 1 entregue (migração 0016, arquivo fase3.js)
Central do Operador, nickname único, skin e banner com recorte e regravação sem EXIF, privacidade por padrão, perfil público,
busca, comparação (só com os dados que existem; o resto aparece como N/D), seguir, bloquear, denunciar, moderação pelo Admin Master,
exportação dos próprios dados e pedido de exclusão.

Falta na Fase 3: equipes, squads, convites, pedidos de ingresso, cargos internos, avisos e calendário da equipe (seção 11).
Pendências técnicas: copiar o SQL integral da migração 0016 para o repositório; a exclusão de conta pedida pela LGPD ainda é manual.

### Fase 3 — parte 2 entregue (migração 0017): Minha Unidade
Equipe permanente ou squad independente, squads internos, cargos (comandante, subcomandante, líder de squad, líder de grupo, membro),
convite por nickname e por link/QR com validade, limite de usos e revogação, pedidos de ingresso, avisos, calendário da unidade,
transferência de comando, saída, brasão e banner, busca pública e página indexável (/unidade/<id>).
O snapshot de equipe, squad, cargo e classe é gravado quando a entrada é registrada na portaria.

Limites atuais: um operador participa de uma unidade por vez; a escolha de squad e função por evento na inscrição fica para a Fase 4,
junto com as súmulas; seguir unidades e o export LGPD com dados de unidade ainda não entraram.
Testado só no banco: a tela da unidade com integrantes precisa de contas com nickname para ser percorrida.
Pendência técnica: copiar para o repositório o SQL integral das migrações 0016 e 0017 (hoje só no histórico do Supabase).

### Fase 4 — entregue (migração 0018, arquivo fase4.js)
Súmula por evento ou por rodada (nunca as duas), só com quem teve presença na portaria; importação de CSV com prévia e relatório de erros;
envio para validação, publicação versionada e retificação; contestação com prazo; página pública do resultado; relatório pós-operação;
K/D agregado com cobertura; comparação por período e modalidade; regras de apuração visíveis na página do evento.
Conferido no banco: 12/4 + 6/3 = 18/7 = 2,57; rascunho não conta; republicar sem mudança não cria versão; retificar não duplica; N/D não vira zero.

Ficou para depois: XP, pontuação competitiva, conquistas e patente (Fase 5); aviso ao jogador quando o resultado sai (Fase 6, notificações);
álbum de fotos do evento e card de compartilhamento do relatório; relatório agregado por squad e por equipe;
escolha de squad e função na inscrição.

### Fase 5 — entregue (migração 0019, arquivo fase5.js)
XP de carreira em ledger com lançamento compensatório, regras versionadas e teto por evento; 14 patentes configuráveis; 10 conquistas com
critério objetivo e revogação; temporadas com pontos próprios, amostra mínima, regulamento e snapshot no encerramento; Hall dos Operadores
com XP, pontos, K/D, eliminações, objetivos, especialistas, presença e unidades; sinais de anomalia para revisão.
Conferido no banco: presença 100 XP; publicação 360 e 300 conforme a regra; retificação lança -60; recálculo geral sem mudança lança zero.

Ficou para depois: filtro do Hall por cidade, campo e squad na tela; insígnias desenhadas para cada patente; banner e patrocinadores da
temporada; ledger de fidelidade (Fase 6); contestação específica de posição no ranking.

### Hospedagem (09/12/2026)
O site saiu da Netlify (publicações pausadas por créditos do plano gratuito) e passou para a Cloudflare Pages:
https://campo-de-batalha.pages.dev, projeto "campo-de-batalha", ligado à linha principal deste repositório, sem etapa de montagem.
As páginas indexáveis são a Pages Function em functions/_middleware.js, limitada pelas rotas de _routes.json.

### Pendências das Fases 4 e 5 fechadas (migração 0020)
Função pretendida por ingresso (entra no snapshot da escalação), álbum de fotos do evento, resultado agregado por lado e por unidade,
compartilhar o relatório pós-operação, insígnias das patentes, filtro do Hall por campo e banner da temporada.
Ainda em aberto dessas fases: aviso ao jogador quando o resultado sai e patrocinadores da temporada (Fase 6); filtro do Hall por cidade
e por squad; confirmação da função pela organização antes do evento; contestação específica de posição no ranking.

### Fase 6 — entregue (migração 0021, arquivo fase6.js)
Patrocinadores (faixa de logos com link, na home, no Hall e por temporada) e aba Lojas parceiras (logo, banner, descrição e botão
"Acessar site"), com contrato, cota, datas e relatório de vistas e cliques agregados; fidelidade com meta de presenças e benefício
garantido (sorteio bloqueado no banco); avisos dentro do site com preferências.
Ficou para depois: e-mail e notificação no celular (dependem de serviço de envio); lembrete automático antes do evento;
central de suporte; seguir unidades; PWA instalável; métricas de produto.

### Fase 7 — entregue (migração 0022, arquivos fase7.js, sw.js, manifest.webmanifest, _headers)
Revisão de segurança: privilégios padrão da tabela lotes removidos, funções de gatilho fechadas, cabeçalhos de segurança com política
de conteúdo (sem script embutido), conferência de RLS em todas as tabelas, buckets com limite de tamanho e tipo.
Aplicativo instalável com cache só dos arquivos do site. Hall com cache de 10 minutos. Métricas de produto. Guia comercial em docs/guia-comercial.md.
Idioma, moeda e país centralizados em LOCAL (app.js); os textos das telas continuam escritos direto em português.

Pendências gerais do projeto:
- Copiar para o repositório o SQL integral das migrações 0016 a 0022 (hoje só no histórico do Supabase).
- Decisões do dono: provedor de pagamento, serviço de e-mail/push, dados da empresa para as páginas legais, revisão jurídica,
  modelo de preços, domínio próprio, plano pago do Supabase (backups automáticos e proteção contra senhas vazadas).
- Verificação em duas etapas do Admin Master ainda não ativada na conta.
- Telas que só foram testadas no banco, por falta de dados reais: lista de espera, venda na hora, empréstimos, ocorrências, fechamento,
  conciliação, unidade com integrantes, súmula preenchida, resultado publicado, cartão de loja e faixa de patrocinadores.
