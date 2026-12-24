/* Fase 16: Planos (Comando e Lojista), assinatura pelo Asaas e cadastro liberado depois do pagamento.
   - /planos: chave Mensal / Anual (no anual a pessoa paga 12 menos os meses grátis), benefícios de cada plano e botão Assinar.
   - Assinar: dados de quem paga → assinatura no Asaas (recorrente) → página de pagamento com Pix, boleto e cartão.
   - Pagou: e-mail com o link /ativar/<token>; o mesmo botão aparece na tela de pagamento confirmado.
   - Admin Master: preços, benefícios e cotas de patrocínio (com link de pagamento), e a lista de assinaturas. */

let cicloPlanos = 'mensal';

// O que cada pacote do dono de campo libera, com a explicação que abre ao tocar no item.
// "de" = primeiro plano que tem o recurso (cabo < sargento < capitao). A mesma lista alimenta as travas por plano.
const ORDEM_PLANO = { cabo: 1, sargento: 2, capitao: 3 };
const RECURSOS_CAMPO = [
  { de: 'cabo', t: 'Página do campo no site e no app', x: 'O seu campo ganha uma página própria com fotos, endereço com mapa, regras, contato e as avaliações dos jogadores. Ela aparece nas buscas do site e do Google e tem um link curto para mandar no WhatsApp e no Instagram.' },
  { de: 'cabo', t: 'Agenda de jogos publicada', x: 'Você cria cada jogo com data, horário, modalidade, vagas, valor e regras. O jogo aparece na agenda do site e do app, e quem segue o seu campo recebe aviso de jogo novo.' },
  { de: 'cabo', t: 'Venda de ingressos online', x: 'O jogador compra pelo site ou pelo app e paga pela chave Pix do campo, enviando o comprovante. A venda online vai até 1 hora antes do jogo; dinheiro, só na portaria. A equipe confirma o pagamento no painel e o ingresso com QR Code chega para o jogador.' },
  { de: 'cabo', t: 'Portaria automática com QR Code', x: 'Cada ingresso tem um QR Code. Na entrada, a equipe lê o código pelo celular e o sistema confere na hora se está pago, se o termo foi aceito e se o menor de idade tem responsável. Funciona até sem internet e sincroniza quando o sinal volta.' },
  { de: 'cabo', t: 'Termo de responsabilidade digital', x: 'O jogador aceita o termo do seu campo pelo celular antes do jogo. Fica registrado com data e hora, sem papel e sem fila na entrada.' },
  { de: 'cabo', t: 'Cronagem de réplicas', x: 'A equipe registra a medição de cada réplica antes do jogo, ligada ao jogador. Fica o histórico de quem cronou e com qual resultado.' },
  { de: 'cabo', t: 'Jogo ao vivo no formato Forfun', x: 'Para qualquer tipo de jogo: SAR, MilSim, CQB, Speedsoft e outros. Cronômetro, lados (Alfa, Bravo), objetivos da missão, mapa e registro de cada lance pelo celular do árbitro.' },
  { de: 'cabo', t: 'Pontos por jogador e soma do time', x: 'Cada jogo já vem com a pontuação pronta: +1 por baixa, objetivo cumprido e missão concluída, e −1 por morte, falha de objetivo e infração. Cada ponto vai para o jogador que fez, e o lado soma os pontos dos seus jogadores. Os objetivos da missão podem ter valores próprios.' },
  { de: 'cabo', t: 'Resultados e pontos no site', x: 'No fim, o resultado fica publicado com os pontos de cada jogador e de cada lado. Os jogadores ganham pontos no site, sobem de patente e trocam por prêmios, o que traz eles de volta ao seu campo.' },
  { de: 'cabo', t: 'Advertências, expulsões e ocorrências', x: 'Registre advertências e expulsões por jogador, com motivo. O bloqueio vale para novas compras no seu campo. As ocorrências durante o jogo podem ter foto.' },
  { de: 'cabo', t: 'Usuários para a equipe', x: 'Logins para você e para a sua equipe (portaria, árbitros, financeiro), cada um só com as permissões que você escolher. Se precisar de mais, cada usuário extra custa R$ 29,90 por mês.', usuarios: true },
  { de: 'sargento', t: 'Pagamento online automático', x: 'O jogador paga o ingresso por Pix, débito ou crédito dentro do site ou do app. O dinheiro cai direto na conta Asaas do campo e o ingresso é liberado sozinho, sem conferir comprovante. Para ligar, é só colar a chave de API do Asaas do campo.' },
  { de: 'sargento', t: 'Financeiro completo', x: 'Lance receitas e despesas, cadastre as despesas fixas (aluguel, luz, funcionários) e veja o lucro e a margem de cada mês em gráficos. As vendas de ingresso entram sozinhas, sem digitar.' },
  { de: 'sargento', t: 'Modalidade Rei da Colina', x: 'Uma equipe fica na arena e enfrenta a fila de desafiantes. O sistema sorteia a fila, marca o tempo de cada duelo com aviso no fim, conta as coroas e trata o empate: as duas saem e entram as próximas.' },
  { de: 'sargento', t: 'Modalidade Liga (pontos corridos)', x: 'Todos contra todos. O sistema monta as rodadas e a tabela: vitória 3, empate 1, derrota 0, com desempate pelo saldo de pontos de jogo.' },
  { de: 'capitao', t: 'Modalidade Torneio (chave)', x: 'Mata-mata com chave sorteada: oitavas, quartas, semifinal e final. Quem vence avança sozinho na chave até sair o campeão.' },
  { de: 'capitao', t: 'Aluguel de equipamento', x: 'Cadastre réplicas, coletes e acessórios com estoque. O jogador reserva e paga online antes do jogo, a equipe libera na hora e o sistema controla a devolução no prazo que você definir. Os aluguéis entram sozinhos no financeiro.' },
  { de: 'capitao', t: 'Transmissão ao vivo na TV ou projetor', x: 'Mostre na TV ou projetor do próprio evento o placar, o cronômetro, o mapa com os jogadores, a fila do Rei da Colina e a chave do torneio, atualizados ao vivo.' },
  { de: 'capitao', t: 'Fidelidade e campanhas', x: 'Crie campanhas para os jogadores voltarem: a cada tantos jogos, um benefício no seu campo, entregue pelo próprio sistema.' },
  { de: 'capitao', t: 'Até 3 campos na mesma conta', x: 'Se você tem mais de uma unidade, administre até 3 campos com o mesmo login, cada um com a sua página, jogos e equipe.' },
  { de: 'capitao', t: 'Suporte prioritário no WhatsApp', x: 'Atendimento na frente da fila pelo WhatsApp da nossa equipe, inclusive em dia de evento.' },
];
const VALE_TODOS = [
  { t: '7 dias grátis com tudo liberado', x: 'Cadastre-se como Comando com CPF ou CNPJ e use o sistema completo por 7 dias, sem cartão. No fim, você escolhe o plano e continua de onde parou: nada se perde.' },
  { t: 'Plano anual com 2 meses grátis', x: 'No anual você paga 10 meses e usa 12. A cobrança vem uma vez por ano.' },
  { t: 'Troque de plano quando quiser', x: 'Subiu o movimento? Troque de pacote pelo painel a qualquer momento. O novo pacote vale assim que o primeiro pagamento dele cair, e a assinatura anterior para de ser cobrada na mesma hora.' },
  { t: 'Nada trava no meio do jogo', x: 'Se você trocar para um plano menor, os ingressos já vendidos e os aluguéis em andamento continuam valendo. Só as vendas novas seguem o plano novo.' },
];
const itemPlano = (r, usuarios) => `<details class="pl3-item"><summary><span>${esc(r.usuarios && usuarios ? `${usuarios} usuários para a equipe` : r.t)}</span></summary><p>${esc(r.x)}</p></details>`;
const ROT_FORMA = { pix: 'Pix Automático', cartao: 'cartão de crédito recorrente', boleto: 'boleto no WhatsApp' };
async function formasAtivas() {
  const l = await q(sb.from('formas_pagamento_planos').select('forma, ativo').order('ordem')).catch(() => []);
  const a = l.filter((x) => x.ativo).map((x) => x.forma);
  return a.length ? a : ['pix', 'cartao'];
}
const listaFormas = (fs) => { const r = fs.map((f) => ROT_FORMA[f]); return r.length > 1 ? `${r.slice(0, -1).join(', ')} ou ${r.at(-1)}` : r[0]; };
const precoCiclo = (p, ciclo) => (ciclo === 'anual' ? p.preco_mensal_centavos * (12 - p.meses_gratis_anual) : p.preco_mensal_centavos);
const brlInteiro = (c) => brl(c).replace(/,00$/, '');

// Chamada que vai no fim da página inicial e da página de Campos
function chamadaPlanos(soCampo = false) {
  return `<section class="faixa chamada-planos" aria-label="Planos para campos${soCampo ? '' : ' e lojas'}">
    <div class="chamada-planos-caixa"><div><p class="rotulo">// Para donos de campo</p><h2>Quer ter seu campo em nosso site?</h2>
      <p>Ingressos online, portaria pelo celular, jogo ao vivo, ranking e financeiro do campo num lugar só.</p></div>
      <a class="btn grande" href="#/planos">Entenda como funciona</a></div>
    ${soCampo ? '' : `<div class="chamada-planos-caixa sec"><div><p class="rotulo">// Para lojistas</p><h2>Tem uma loja de airsoft?</h2>
      <p>Coloque seus produtos na frente de quem joga. Integração com Nuvemshop e Shopify.</p></div>
      <a class="btn sec grande" href="#/planos?para=lojistas">Ver planos para lojistas</a></div>`}
  </section>`;
}

async function planosPagina(consulta) {
  tituloPagina('Planos para campos e lojas');
  const [planos, formas] = await Promise.all([q(sb.from('planos_venda').select('*').eq('ativo', true).in('publico', ['comando', 'loja', 'evento', 'adicional']).order('ordem')), formasAtivas()]);
  const comando = planos.filter((p) => p.publico === 'comando'), lojas = planos.filter((p) => p.publico === 'loja');
  const eventos = planos.filter((p) => p.publico === 'evento'), extra = planos.find((p) => p.codigo === 'usuario_extra');
  const gratis = Math.max(0, ...planos.filter((p) => p.publico !== 'evento' && p.publico !== 'adicional').map((p) => p.meses_gratis_anual));
  // Linha de usuários do plano (Comando e equipe) e o preço do usuário extra
  const linhaUsuarios = (p) => p.usuarios_inclusos ? `<p class="plano-usuarios"><b>${p.usuarios_inclusos} usuários inclusos</b> · Comando ou equipe${extra && p.publico === 'comando' ? `<br><span>Precisa de mais? Usuário extra por ${brl(extra.preco_mensal_centavos)}, fixo todo mês ou só por 1 mês (para um evento no campo).</span>` : ''}</p>` : '';
  const cartaoEvento = (p) => `<article class="plano destaque" id="plano-${p.codigo}">
      <span class="plano-selo">Campeonatos e eventos</span>
      <h3>${esc(p.nome)}</h3>${p.subtitulo ? `<p class="plano-sub">${esc(p.subtitulo)}</p>` : ''}
      <p class="plano-preco"><b>${brlInteiro(p.preco_mensal_centavos)}</b><span>pagamento único</span></p>
      <p class="plano-nota">${p.meses_validade || 4} meses de uso, sem mensalidade e sem renovação automática</p>
      ${linhaUsuarios(p)}
      <button class="btn grande" type="button" data-assinar="${p.codigo}">Contratar para o meu evento</button>
      <ul class="plano-lista">${p.beneficios.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></article>`;
  const cartao = (p) => {
    const v = precoCiclo(p, cicloPlanos), eco = p.preco_mensal_centavos * 12 - v;
    return `<article class="plano${p.destaque ? ' destaque' : ''}" id="plano-${p.codigo}">
      ${p.destaque ? `<span class="plano-selo">${p.publico === 'comando' ? 'Para o seu campo' : 'Mais escolhido'}</span>` : ''}
      <h3>${esc(p.nome)}</h3>${p.subtitulo ? `<p class="plano-sub">${esc(p.subtitulo)}</p>` : ''}
      <p class="plano-preco"><b>${brlInteiro(v)}</b><span>${cicloPlanos === 'anual' ? '/ano' : '/mês'}</span></p>
      <p class="plano-nota">${cicloPlanos === 'anual' ? `Equivale a ${brl(Math.round(v / 12))} por mês · você economiza ${brlInteiro(eco)}` : `Ou ${brlInteiro(precoCiclo(p, 'anual'))} por ano, com ${p.meses_gratis_anual} meses grátis`}</p>
      ${linhaUsuarios(p)}
      <button class="btn grande" type="button" data-assinar="${p.codigo}">Assinar ${cicloPlanos === 'anual' ? 'anual' : 'mensal'}</button>
      <ul class="plano-lista">${p.beneficios.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></article>`;
  };
  const anterior = { sargento: 'Cabo', capitao: 'Sargento' };
  const cartaoCampo = (p) => {
    const v = precoCiclo(p, cicloPlanos), eco = p.preco_mensal_centavos * 12 - v, meus = RECURSOS_CAMPO.filter((r) => r.de === p.codigo || (r.usuarios && p.codigo !== 'cabo'));
    return `<article class="pl3${p.destaque ? ' destaque' : ''}" id="plano-${p.codigo}">
      ${p.destaque ? '<span class="pl3-selo">Mais escolhido</span>' : ''}
      <h3>${esc(p.nome)}</h3><p class="pl3-sub">${esc(p.subtitulo || '')}</p>
      <p class="pl3-preco"><b>${brlInteiro(v)}</b><span>${cicloPlanos === 'anual' ? '/ano' : '/mês'}</span></p>
      <p class="pl3-nota">${cicloPlanos === 'anual' ? `Equivale a ${brl(Math.round(v / 12))} por mês · economia de ${brlInteiro(eco)}` : `Ou ${brlInteiro(precoCiclo(p, 'anual'))} por ano, com ${p.meses_gratis_anual} meses grátis`}</p>
      <p class="pl3-usu"><b>${p.usuarios_inclusos} usuários</b> · usuário extra ${extra ? brl(extra.preco_mensal_centavos) : 'R$ 29,90'}/mês</p>
      <div class="pl3-botoes"><a class="btn" href="#/teste-gratis?plano=${p.codigo}">Testar grátis</a><button class="btn sec" type="button" data-assinar="${p.codigo}">Assinar</button></div>
      <p class="pl3-titulo">${anterior[p.codigo] ? `Tudo do ${anterior[p.codigo]}, mais:` : 'O que vem no plano:'} <small>toque para ver a explicação</small></p>
      <div class="pl3-lista">${meus.map((r) => itemPlano(r, p.usuarios_inclusos)).join('')}</div></article>`;
  };
  const tabelaComparar = () => `<div class="tabela-box pl3-comparar"><table class="manter-tabela"><thead><tr><th>Recurso</th>${comando.map((p) => `<th class="num">${esc(p.nome)}</th>`).join('')}</tr></thead><tbody>
    <tr><td>Usuários</td>${comando.map((p) => `<td class="num">${p.usuarios_inclusos}</td>`).join('')}</tr>
    ${RECURSOS_CAMPO.filter((r) => !r.usuarios).map((r) => `<tr><td>${esc(r.t)}</td>${comando.map((p) => `<td class="num">${(ORDEM_PLANO[p.codigo] || 9) >= ORDEM_PLANO[r.de] ? '<span class="pl3-sim" aria-label="Sim">✓</span>' : '<span class="pl3-nao" aria-label="Não">—</span>'}</td>`).join('')}</tr>`).join('')}
    <tr><td>Preço por mês</td>${comando.map((p) => `<td class="num"><b>${brlInteiro(p.preco_mensal_centavos)}</b></td>`).join('')}</tr></tbody></table></div>`;
  app.innerHTML = `${capaPagina('campos', 'Planos', 'Leve o seu campo ou a sua loja para o Airsoft Base Brasil', `Teste 7 dias grátis, sem cartão. Depois, pague com ${listaFormas(formas)}.`)}
    <div class="planos-teste"><div><b>Dono de campo: teste 7 dias grátis</b><span>Cadastre o seu Comando e use o sistema completo, sem cartão. No fim, escolha o pacote e continue de onde parou.</span></div>
      <a class="btn" href="#/teste-gratis">Começar teste grátis</a></div>
    <p class="planos-conversar"><a href="#falar" id="ir-falar">Prefere conversar antes de assinar? Fale com a nossa equipe</a></p>
    <div class="planos-chave" role="group" aria-label="Forma de cobrança">
      <button type="button" class="${cicloPlanos === 'mensal' ? 'ativa' : ''}" data-ciclo="mensal" aria-pressed="${cicloPlanos === 'mensal'}">Mensal</button>
      <button type="button" class="${cicloPlanos === 'anual' ? 'ativa' : ''}" data-ciclo="anual" aria-pressed="${cicloPlanos === 'anual'}">Anual${gratis ? ` <small>${gratis} meses grátis</small>` : ''}</button></div>
    <section class="planos-bloco" id="comando"><p class="rotulo">// Para donos de campo</p><h2>Escolha o pacote do seu campo</h2>
      <p class="vazio planos-intro">Os três pacotes vendem ingressos online e têm portaria automática; o pagamento online automático começa no Sargento. Toque em cada item para ver o que ele faz.</p>
      <div class="pl3-grade">${comando.map(cartaoCampo).join('')}</div>
      <div class="caixa pl3-todos"><h3>Vale para todos os pacotes</h3><div class="pl3-lista">${VALE_TODOS.map((r) => itemPlano(r)).join('')}</div></div>
      <details class="caixa pl3-cmp"><summary>Comparar os pacotes lado a lado</summary>${tabelaComparar()}</details></section>
    ${eventos.length ? `<section class="planos-bloco" id="eventos"><p class="rotulo">// Campeonatos e eventos</p><h2>Vai fazer um campeonato ou evento?</h2>
      <p class="vazio planos-intro">Use o sistema só para o seu evento: ingressos, portaria, ao vivo e financeiro, com a nossa equipe junto no dia.</p>
      <div class="planos-grade um">${eventos.map(cartaoEvento).join('')}</div></section>` : ''}
    <section class="planos-bloco" id="lojistas"><p class="rotulo">// Para lojistas</p><h2>Planos para lojas</h2>
      <div class="planos-grade">${lojas.map(cartao).join('')}</div></section>
    <section class="caixa planos-falar" id="falar"><p class="rotulo">// Prefere conversar antes?</p><h2>Fale com a nossa equipe</h2>
      <p class="vazio">Deixe seu contato e a gente chama você no WhatsApp para mostrar o sistema funcionando no seu campo.</p>
      <form id="int-form" class="campos-form" novalidate>
        <label>Seu nome<input id="int-nome" required maxlength="120" autocomplete="name" value="${esc(perfil?.nome || '')}"></label>
        <label>WhatsApp com DDD<input id="int-fone" required inputmode="tel" maxlength="20" autocomplete="tel" placeholder="34 99999-0000" value="${esc(perfil?.telefone || '')}"></label>
        <label>Cidade<input id="int-cidade" maxlength="80" value="${esc(perfil?.cidade || '')}"></label>
        <label>Estado (UF)<input id="int-uf" maxlength="2" placeholder="MG" autocapitalize="characters" value="${esc(perfil?.uf || '')}"></label>
        <label>Nome do campo ou evento<input id="int-campo" maxlength="120"></label>
        <label>Jogos por mês<select id="int-jogos"><option value="">Escolha</option><option>Ainda não tenho campo</option><option>1 a 2 por mês</option><option>3 a 4 por mês</option><option>5 ou mais por mês</option><option>Só eventos e campeonatos</option></select></label>
        <label class="int-largo">Quer contar algo? (opcional)<textarea id="int-msg" maxlength="600" rows="2"></textarea></label>
        <button class="btn" type="submit">Quero falar com a equipe</button>
      </form>
      <p class="vazio int-lgpd">Usamos esses dados só para entrar em contato sobre os planos. <a href="#/privacidade">Privacidade</a></p></section>
    <section class="caixa planos-como"><h2>Como funciona</h2><ol class="passos">
      <li><b>Teste 7 dias grátis:</b> crie a sua conta, informe o CPF ou CNPJ e use tudo, sem cartão.</li>
      <li><b>Escolha o plano</b> e a forma de cobrança: mensal, ou anual com ${gratis} meses grátis.</li>
      <li><b>Escolha como pagar:</b> ${listaFormas(formas)}. A cobrança se repete sozinha, sem você precisar lembrar.</li>
      <li><b>Acesso na hora:</b> quem já está no teste continua usando assim que o pagamento é confirmado. Quem assina direto recebe o cadastro por e-mail.</li>
      <li><b>Renovação automática:</b> no mensal, a cobrança chega todo mês. No anual, só no ano seguinte.</li></ol>
      <p class="vazio">Dúvidas antes de assinar? <a href="#/privacidade">Política de privacidade</a> · <a href="#/termos">Termos de uso</a> · <a href="#/cancelamento">Cancelamento</a></p></section>`;
  $$('[data-ciclo]').forEach((b) => b.addEventListener('click', () => { cicloPlanos = b.dataset.ciclo; const y = window.scrollY; planosPagina(consulta).then(() => window.scrollTo(0, y)); }));
  $('#int-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget, bt = $('[type=submit]', f);
    if ($('#int-nome', f).value.trim().length < 2) { $('#int-nome', f).focus(); return aviso('Informe o seu nome.', true); }
    if ($('#int-fone', f).value.replace(/\D/g, '').length < 10) { $('#int-fone', f).focus(); return aviso('Informe um WhatsApp com DDD.', true); }
    bt.disabled = true; bt.textContent = 'Enviando…';
    try {
      const o = typeof origemDaVisita === 'function' ? origemDaVisita() : {};
      await q(sb.rpc('registrar_interesse', { p: { nome: $('#int-nome', f).value, whatsapp: $('#int-fone', f).value, cidade: $('#int-cidade', f).value, uf: $('#int-uf', f).value,
        campo_nome: $('#int-campo', f).value, jogos_mes: $('#int-jogos', f).value, mensagem: $('#int-msg', f).value, email: user?.email || '',
        sessao: (() => { try { return sessionStorage.getItem('cb_sessao') || ''; } catch { return ''; } })(), origem: o.origem || '', utm_campaign: o.utm_campaign || '' } }));
      $('#falar').innerHTML = '<p class="rotulo">// Contato recebido</p><h2>Obrigado! Em breve falamos com você</h2><p class="vazio">Nossa equipe vai chamar você no WhatsApp informado. Se preferir, já pode assinar o plano acima.</p>';
      if (typeof rastrear === 'function') rastrear('interessado');
    } catch (e) { bt.disabled = false; bt.textContent = 'Quero falar com a equipe'; aviso(e.message, true); }
  });
  $$('[data-assinar]').forEach((b) => b.addEventListener('click', () => { location.hash = `#/assinar/${b.dataset.assinar}${b.dataset.assinar === 'evento' ? '' : `?ciclo=${cicloPlanos}`}`; }));
  $('#ir-falar').addEventListener('click', (e) => { e.preventDefault(); $('#falar').scrollIntoView({ behavior: 'smooth' }); });
  const alvo = new URLSearchParams(consulta || '').get('para');
  if (alvo === 'lojistas' || alvo === 'eventos') setTimeout(() => $('#' + alvo)?.scrollIntoView({ behavior: 'smooth' }), 60);
}

/* ---------------- Checkout da assinatura (página própria) ---------------- */
async function checkoutPagina(codigo, consulta) {
  const [lista, formas] = await Promise.all([q(sb.from('planos_venda').select('*').eq('codigo', codigo).eq('ativo', true).in('publico', ['comando', 'loja', 'evento'])), formasAtivas()]);
  const p = lista[0];
  if (!p) { app.innerHTML = '<div class="caixa estreita"><h2>Plano não encontrado</h2><a class="btn sec" href="#/planos">Ver planos</a></div>'; return; }
  // Evento: pagamento único, sem mensal/anual
  const unico = p.cobranca === 'unica';
  const ciclo = unico ? 'unico' : new URLSearchParams(consulta || '').get('ciclo') === 'anual' ? 'anual' : 'mensal';
  tituloPagina(`Assinar ${p.nome}`);
  const v = unico ? p.preco_mensal_centavos : precoCiclo(p, ciclo), eco = p.preco_mensal_centavos * 12 - precoCiclo(p, 'anual');
  const foto = p.publico === 'loja' ? FOTOS_CAPA.lojas : FOTOS_CAPA.operadores;
  const forma = (k, ic, t, d, marcado) => `<label class="co-forma"><input type="radio" name="co-forma" value="${k}"${marcado ? ' checked' : ''}>
      <span class="co-forma-ic"><i class="ck-ic ${ic}" aria-hidden="true"></i></span><span class="co-forma-txt"><b>${t}</b><small>${d}</small></span></label>`;
  const minhaOrgCo = user && p.publico === 'comando' ? await q(sb.rpc('minha_org_resumo')).catch(() => null) : null;
  app.innerHTML = `<section class="co">
    <aside class="co-foto">
      <img src="${fotoBanco(foto.base, 1000)}" alt="" style="object-position:${foto.pos || '50% 40%'}" decoding="async" fetchpriority="high">
      <div class="co-foto-texto">
        <p class="rotulo">// ${p.publico === 'loja' ? 'Para lojistas' : unico ? 'Campeonatos e eventos' : 'Para donos de campo'}</p>
        <h1>Plano ${esc(p.nome.replace(/^Loja /, 'Loja '))}</h1>
        <p class="co-preco"><b>${brlInteiro(v)}</b><span>${unico ? ' pagamento único' : ciclo === 'anual' ? '/ano' : '/mês'}</span></p>
        ${unico ? `<p class="co-nota">${p.meses_validade || 4} meses de uso${p.usuarios_inclusos ? ` · até ${p.usuarios_inclusos} usuários (Comando ou equipe)` : ''}. Sem renovação automática.</p>` : `<div class="co-ciclo" role="group" aria-label="Forma de cobrança">
          <a class="${ciclo === 'mensal' ? 'ativa' : ''}" href="#/assinar/${p.codigo}?ciclo=mensal">Mensal</a>
          <a class="${ciclo === 'anual' ? 'ativa' : ''}" href="#/assinar/${p.codigo}?ciclo=anual">Anual · ${p.meses_gratis_anual} meses grátis</a></div>`}
        ${!unico && p.usuarios_inclusos ? `<p class="co-nota">${p.usuarios_inclusos} usuários inclusos (Comando ou equipe).</p>` : ''}
        ${ciclo === 'anual' ? `<p class="co-nota">Equivale a ${brl(Math.round(v / 12))} por mês. Você economiza ${brlInteiro(eco)}.</p>` : ''}
        <ul class="co-lista">${p.beneficios.slice(0, 6).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      </div>
    </aside>
    <div class="co-lado">
      <a class="co-voltar" href="#/planos">← Todos os planos</a>
      <ol class="co-passos"><li class="ativo">Seus dados</li><li>Pagamento</li><li>Acesso liberado</li></ol>
      <form id="co-form" class="co-cartao" novalidate>
        <h2>${unico ? 'Finalize sua compra' : 'Finalize sua assinatura'}</h2>
        <div class="co-grade">
          <label class="co-largo">Nome completo ou razão social<input id="co-nome" required minlength="3" maxlength="120" autocomplete="name" value="${esc(perfil?.nome || '')}"></label>
          <label>CPF ou CNPJ<input id="co-doc" required inputmode="numeric" maxlength="18" placeholder="Só números" value="${esc(minhaOrgCo?.documento || '')}"></label>
          <label>WhatsApp com DDD<input id="co-fone" required inputmode="tel" maxlength="20" autocomplete="tel" placeholder="34 99999-0000" value="${esc(perfil?.telefone || '')}"></label>
          <label class="co-largo">E-mail (o acesso chega por aqui)<input type="email" id="co-email" required maxlength="120" autocomplete="email" value="${esc(user?.email || '')}"></label>
        </div>
        <p class="co-titulo">Forma de pagamento · ${unico ? 'pagamento único' : ciclo === 'anual' ? 'renova todo ano' : 'cobrança automática todo mês'}</p>
        <div class="co-formas" style="--n:${formas.length}">
          ${formas.map((k, i) => (unico ? { pix: () => forma('pix', 'pix', 'Pix', 'Pague na hora pelo app do banco', !i),
            cartao: () => forma('cartao', 'cartao', 'Cartão de crédito', 'À vista, na página segura do Asaas', !i),
            boleto: () => forma('boleto', 'boleto', 'Boleto', 'Vence em 3 dias, chega no WhatsApp', !i) } : { pix: () => forma('pix', 'pix', 'Pix Automático', 'Autorize no app do banco uma vez', !i),
            cartao: () => forma('cartao', 'cartao', 'Cartão de crédito', 'Recorrente, cadastrado no Asaas', !i),
            boleto: () => forma('boleto', 'boleto', 'Boleto', `Chega ${ciclo === 'anual' ? 'todo ano' : 'todo mês'} no WhatsApp`, !i) })[k]()).join('')}
        </div>
        <div class="co-total"><span>Total ${unico ? '(pagamento único)' : ciclo === 'anual' ? 'por ano' : 'por mês'}</span><b>${brl(v)}</b></div>
        <label class="inline co-aceite"><input type="checkbox" id="co-aceite"> <span>Li e aceito os <a href="#/termos" target="_blank">termos de uso</a> e a <a href="#/cancelamento" target="_blank">política de cancelamento</a></span></label>
        <button class="btn grande" type="submit">Continuar para o pagamento</button>
        <ul class="co-selos"><li><i class="ck-ic cadeado" aria-hidden="true"></i>Conexão protegida</li><li><i class="ck-ic escudo" aria-hidden="true"></i>Processado pelo Asaas</li><li><i class="ck-ic cartao" aria-hidden="true"></i>Cartão não passa pelo site</li></ul>
      </form>
    </div></section>`;
  $('#co-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget, bt = $('[type=submit]', f);
    const falta = [['#co-nome', (x) => x.length >= 3, 'Informe o seu nome completo ou a razão social.'], ['#co-doc', (x) => [11, 14].includes(x.replace(/\D/g, '').length), 'Informe um CPF (11 números) ou CNPJ (14 números).'],
      ['#co-fone', (x) => x.replace(/\D/g, '').length >= 10, 'Informe um WhatsApp com DDD.'], ['#co-email', (x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x), 'Informe um e-mail válido.']].find(([s, ok]) => !ok($(s, f).value.trim()));
    if (falta) { $(falta[0], f).focus(); aviso(falta[2], true); return; }
    if (!$('#co-aceite', f).checked) { aviso('Marque que leu e aceita os termos para continuar.', true); return; }
    bt.disabled = true; bt.textContent = 'Preparando o pagamento…';
    try {
      const r = await chamarAsaas({ acao: 'assinar', plano: p.codigo, ciclo, forma: $('[name=co-forma]:checked', f)?.value || formas[0],
        cliente: { nome: $('#co-nome', f).value.trim(), documento: $('#co-doc', f).value, email: $('#co-email', f).value.trim(), telefone: $('#co-fone', f).value } });
      location.hash = '#/pagar/' + r.token;
    } catch (e) { bt.disabled = false; bt.textContent = 'Continuar para o pagamento'; aviso(e.message, true); }
  });
}

/* ---------------- Cadastro liberado depois do pagamento ---------------- */
async function ativarPlano(token) {
  tituloPagina('Fazer meu cadastro');
  let c;
  try { c = await chamarAsaas({ acao: 'convite', token }); }
  catch (e) { app.innerHTML = `<div class="caixa estreita"><h1>Cadastro</h1><p>${esc(e.message)}</p></div>`; return; }
  const loja = c.publico === 'loja';
  if (c.usado) { app.innerHTML = `<div class="caixa estreita"><h1>Cadastro já feito</h1><p>O plano ${esc(c.plano)} já está ligado a um login. Entre com o e-mail ${esc(c.email)}.</p>
    <a class="btn" href="${loja ? '#/entrar' : RAIZ + 'equipe/'}">Entrar</a></div>`; return; }
  if (!c.pago) { app.innerHTML = `<div class="caixa estreita"><h1>Aguardando o pagamento</h1><p>Assim que o pagamento do plano ${esc(c.plano)} for confirmado, este link libera o cadastro. No Pix, leva só alguns segundos; no boleto, até 3 dias úteis.</p></div>`; return; }
  const logado = !!user;
  app.innerHTML = `<div class="caixa estreita"><p class="rotulo">// Pagamento confirmado</p><h1>Plano ${esc(c.plano)} liberado</h1>
    <p>${loja ? 'Crie o seu login e a sua loja. Depois é só conectar a sua loja online e escolher os produtos da vitrine.' : 'Crie o seu login de Comando. Depois, no painel da equipe, cadastre o seu campo: ele já entra aprovado.'}</p>
    <form id="at-form"><div class="campos-form">
      ${logado ? `<p class="vazio">Você está logado como <b>${esc(user.email)}</b>. O plano vai ser ligado a este login.</p>` : `
      <label>Seu nome<input id="at-nome" required minlength="3" maxlength="120" value="${esc(c.nome)}"></label>
      <label>E-mail de acesso<input value="${esc(c.email)}" disabled></label>
      <p class="vazio">A senha provisória é criada na hora e também vai para o seu e-mail. No primeiro acesso você cria a sua.</p>`}
      <label>${loja ? 'Nome da loja' : 'Nome da organização (o nome do campo ou da empresa)'}<input id="at-negocio" required minlength="2" maxlength="80"></label>
      ${loja ? '<label>Site da loja<input id="at-site" required placeholder="https://sualoja.com.br" inputmode="url"></label>' : ''}</div>
      ${logado ? '' : '<label class="inline"><input type="checkbox" id="at-aceite" required> <span>Li e aceito os <a href="#/termos" target="_blank">termos de uso</a> e a <a href="#/privacidade" target="_blank">política de privacidade</a></span></label>'}
      <button class="btn grande" type="submit">${logado ? 'Ligar o plano ao meu login' : 'Criar meu acesso'}</button></form></div>`;
  $('#at-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const bt = $('#at-form [type=submit]'); bt.disabled = true; bt.textContent = 'Criando…';
    try {
      const r = await chamarAsaas({ acao: 'ativar', token, negocio: $('#at-negocio').value.trim(), site: $('#at-site')?.value.trim() || '', nome: $('#at-nome')?.value.trim(), aceite: !!$('#at-aceite')?.checked });
      aviso('Tudo pronto! Seu acesso foi liberado.');
      if (r?.senha) {
        // Mostra o acesso e manda entrar pela área restrita (lá ele troca a senha)
        const area = loja ? '#/entrar' : RAIZ + 'equipe/#/entrar';
        app.innerHTML = `<div class="caixa estreita"><p class="rotulo">// Acesso liberado</p><h1>Seu acesso ${loja ? 'de Lojista' : 'de Comando'}</h1>
          <p>Guarde estes dados. Também mandamos para o seu e-mail.</p>
          <div class="adm-cred"><span>E-mail</span><code>${esc(c.email)}</code><span>Senha provisória</span><code>${esc(r.senha)}</code></div>
          <div class="acoes"><button class="btn sec" type="button" id="at-copiar">Copiar</button><a class="btn grande" href="${area}">Entrar na ${loja ? 'área do Lojista' : 'área do Comando'}</a></div>
          <p class="vazio">No primeiro acesso o site pede para você criar a sua senha.</p></div>`;
        $('#at-copiar').addEventListener('click', async () => { try { await navigator.clipboard.writeText(`E-mail: ${c.email}\nSenha provisória: ${r.senha}`); aviso('Copiado.'); } catch { aviso('Não foi possível copiar.', true); } });
        return;
      }
      if (loja) { await carregarSessao(); location.hash = '#/minha-loja'; } else location.href = RAIZ + 'equipe/#/';
    } catch (e) { bt.disabled = false; bt.textContent = logado ? 'Ligar o plano ao meu login' : 'Criar meu acesso'; aviso(e.message, true); }
  });
}

/* ---------------- Admin Master: planos, preços, patrocínio e assinaturas ---------------- */
const PUBLICO_PLANO = { comando: 'Comando (campo)', loja: 'Lojista', patrocinio: 'Patrocínio (interno)', evento: 'Campeonato ou evento (pagamento único)', adicional: 'Adicional do Comando' };
const SITUACAO_ASSINATURA = { aguardando: ['Aguardando 1º pagamento', 'alerta'], ativa: ['Ativa', 'ok'], atrasada: ['Pagamento atrasado', 'vermelho'], cancelada: ['Cancelada', 'cinza'] };
async function planosAdmin() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Esta área é só do Admin Master.');
  const [planos, assin, formasCfg] = await Promise.all([q(sb.from('planos_venda').select('*').order('publico').order('ordem')), q(sb.from('assinaturas').select('*').order('created_at', { ascending: false }).limit(300)),
    q(sb.from('formas_pagamento_planos').select('*').order('ordem')).catch(() => [])]);
  const nomePlano = (c) => planos.find((p) => p.codigo === c)?.nome || c;
  const linha = (p) => `<tr><td data-rot="Plano"><b>${esc(p.nome)}</b><br><small class="vazio">${PUBLICO_PLANO[p.publico]}${p.ativo ? '' : ' · desativado'}</small></td>
    <td data-rot="Mensal">${p.cobranca === 'unica' ? `${brl(p.preco_mensal_centavos)}<br><small class="vazio">único · ${p.meses_validade || 1} meses</small>` : `${brl(p.preco_mensal_centavos)}${p.publico === 'adicional' ? '<br><small class="vazio">por usuário · mensal ou 1 mês</small>' : ''}`}${p.usuarios_inclusos && p.publico !== 'adicional' ? `<br><small class="vazio">${p.usuarios_inclusos} usuários</small>` : ''}</td>
    <td data-rot="Anual">${p.cobranca === 'recorrente' ? `${brl(precoCiclo(p, 'anual'))}<br><small class="vazio">${p.meses_gratis_anual} meses grátis</small>` : '<span class="vazio">—</span>'}</td>
    <td><div class="acoes">${['comando', 'evento', 'loja'].includes(p.publico) ? `<label class="chave-liga pl-chave"><input type="checkbox" data-pl-ativo="${p.codigo}"${p.ativo ? ' checked' : ''}><span class="chave-trilho" aria-hidden="true"></span><span><b>No site</b><small>${p.ativo ? 'Ligado' : 'Desligado'}</small></span></label>` : ''}<button class="btn sec mini" type="button" data-pl-editar="${p.codigo}">Editar</button>${p.publico === 'patrocinio' ? `<button class="btn mini" type="button" data-pl-link="${p.codigo}">Gerar link de pagamento</button>` : ''}</div></td></tr>`;
  const ativas = assin.filter((a) => a.status === 'ativa');
  // Recorrente: só o que se repete (mensal e anual); evento e usuário extra de 1 mês são pagamento único
  const mrr = ativas.filter((a) => a.ciclo !== 'unico').reduce((t, a) => t + (a.ciclo === 'anual' ? Math.round(a.valor_centavos / 12) : a.valor_centavos), 0);
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Planos e assinaturas</h1>
    <p class="sub">Preços e benefícios que aparecem na página de Planos. O que você muda aqui muda lá na hora. As assinaturas renovam sozinhas pelo Asaas.</p>
    <div class="acoes"><a class="btn sec mini" href="${RAIZ}#/planos" target="_blank" rel="noopener">Ver a página de Planos</a><a class="btn sec mini" href="#/painel/recebimentos">Recebimentos (Asaas)</a></div>
    <div class="stats"><div class="stat"><b>${ativas.length}</b><span>Assinaturas ativas</span></div><div class="stat"><b>${brl(mrr)}</b><span>Receita recorrente por mês</span></div>
      <div class="stat"><b>${assin.filter((a) => a.status === 'atrasada').length}</b><span>Com pagamento atrasado</span></div></div>
    <div class="caixa"><h2>Formas de pagamento das assinaturas</h2>
      <p class="vazio">O que estiver ligado aparece no checkout. Desligar não afeta quem já assinou.</p>
      <div class="formas-cfg">${formasCfg.map((x) => `<label class="chave-liga"><input type="checkbox" data-forma-cfg="${x.forma}"${x.ativo ? ' checked' : ''}><span class="chave-trilho" aria-hidden="true"></span><span><b>${({ pix: 'Pix Automático', cartao: 'Cartão de crédito recorrente', boleto: 'Boleto (WhatsApp e e-mail)' })[x.forma]}</b><small>${x.ativo ? 'Ligado' : 'Desligado'}</small></span></label>`).join('')}</div></div>
    <div class="caixa"><h2>Planos à venda</h2><div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Plano</th><th>Mensal</th><th>Anual</th><th></th></tr></thead>
      <tbody>${planos.filter((p) => p.publico !== 'patrocinio').map(linha).join('')}</tbody></table></div></div>
    <div class="caixa"><div class="linha"><h2>Cotas de patrocínio</h2><button class="btn sec mini" type="button" id="pl-nova-cota">Nova cota</button></div>
      <p class="vazio">Não aparecem na página pública. Gere o link de pagamento e envie para o patrocinador.</p>
      ${planos.some((p) => p.publico === 'patrocinio') ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Cota</th><th>Mensal</th><th>Anual</th><th></th></tr></thead><tbody>${planos.filter((p) => p.publico === 'patrocinio').map(linha).join('')}</tbody></table></div>` : '<p class="vazio">Nenhuma cota cadastrada ainda.</p>'}</div>
    <div class="caixa"><h2>Assinaturas</h2>${assin.length ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Cliente</th><th>Plano</th><th>Valor</th><th>Situação</th><th>Pago até</th><th>Cadastro</th></tr></thead><tbody>
      ${assin.map((a) => `<tr><td data-rot="Cliente"><b>${esc(a.cliente_nome)}</b><br><small class="vazio">${esc(a.cliente_email)}${a.ambiente === 'sandbox' ? ' · teste' : ''}</small></td><td data-rot="Plano">${esc(nomePlano(a.plano_codigo))}</td>
        <td data-rot="Valor">${brl(a.valor_centavos)}<br><small class="vazio">${a.ciclo === 'unico' ? 'pagamento único' : a.ciclo}${a.quantidade > 1 ? ` · ${a.quantidade} usuários` : ''}</small></td><td data-rot="Situação"><span class="chip ${SITUACAO_ASSINATURA[a.status][1]}">${SITUACAO_ASSINATURA[a.status][0]}</span></td>
        <td data-rot="Pago até">${a.pago_ate ? diaBR(a.pago_ate) : '—'}</td><td data-rot="Cadastro">${a.convite_usado_em ? `<span class="chip ok">Feito em ${diaBR(a.convite_usado_em)}</span>` : a.status === 'ativa' ? `<button class="btn sec mini" type="button" data-pl-convite="${a.convite_token}" data-email="${esc(a.cliente_email)}" data-fone="${esc(a.cliente_telefone || '')}">Reenviar link</button>` : '—'}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="vazio">Nenhuma assinatura ainda.</p>'}</div>`;
  $$('[data-forma-cfg]').forEach((c) => c.addEventListener('change', async () => {
    if (!c.checked && $$('[data-forma-cfg]').every((x) => !x.checked)) { c.checked = true; return aviso('Deixe pelo menos uma forma de pagamento ligada.', true); }
    try { await q(sb.from('formas_pagamento_planos').update({ ativo: c.checked, atualizado_em: new Date().toISOString() }).eq('forma', c.dataset.formaCfg)); c.closest('label').querySelector('small').textContent = c.checked ? 'Ligado' : 'Desligado'; aviso('Formas de pagamento atualizadas.'); }
    catch (e) { c.checked = !c.checked; falha(e); }
  }));
  $$('[data-pl-editar]').forEach((b) => b.addEventListener('click', () => editarPlano(planos.find((p) => p.codigo === b.dataset.plEditar))));
  $$('[data-pl-ativo]').forEach((c) => c.addEventListener('change', async () => {
    try { await q(sb.from('planos_venda').update({ ativo: c.checked, atualizado_em: new Date().toISOString() }).eq('codigo', c.dataset.plAtivo)); c.closest('label').querySelector('small').textContent = c.checked ? 'Ligado' : 'Desligado'; aviso(c.checked ? 'Plano ligado: aparece no site.' : 'Plano desligado: saiu do site.'); }
    catch (e) { c.checked = !c.checked; falha(e); }
  }));
  $('#pl-nova-cota').addEventListener('click', () => editarPlano({ publico: 'patrocinio', nome: '', preco_mensal_centavos: 0, meses_gratis_anual: 2, beneficios: [], ativo: true, ordem: 50 }));
  $$('[data-pl-link]').forEach((b) => b.addEventListener('click', () => { const p = planos.find((x) => x.codigo === b.dataset.plLink);
    formCobrancaAsaas({ origem: 'avulsa', categoria: 'patrocinio', descricao: `Patrocínio ${p.nome} · Airsoft Base Brasil`, valor_centavos: p.preco_mensal_centavos, aoCriar: planosAdmin }); }));
  $$('[data-pl-convite]').forEach((b) => b.addEventListener('click', () => {
    const link = `${location.origin}/ativar/${b.dataset.plConvite}`, fone = b.dataset.fone.replace(/\D/g, '');
    const m = abrirModal(`<h2>Link de cadastro</h2><label>Link<input readonly value="${esc(link)}" id="pl-l"></label>
      <div class="acoes"><button class="btn" type="button" data-cp>Copiar link</button><a class="btn sec" target="_blank" rel="noopener" href="https://wa.me/${fone ? (fone.length <= 11 ? '55' + fone : fone) : ''}?text=${encodeURIComponent('Seu pagamento foi confirmado! Faça o seu cadastro no Airsoft Base Brasil: ' + link)}">Enviar no WhatsApp</a><button class="btn sec" type="button" data-f>Fechar</button></div>`);
    m.querySelector('[data-f]').addEventListener('click', fecharModal);
    m.querySelector('[data-cp]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); aviso('Link copiado.'); } catch { m.querySelector('#pl-l').select(); } });
  }));
}

function editarPlano(p) {
  const novo = !p.codigo;
  const m = abrirModal(`<h2>${novo ? 'Nova cota de patrocínio' : 'Editar ' + esc(p.nome)}</h2><form id="pl-form"><div class="campos-form">
    <label>Nome<input id="pl-nome" required minlength="2" maxlength="60" value="${esc(p.nome)}"></label>
    <label>Frase de apoio (opcional)<input id="pl-sub" maxlength="120" value="${esc(p.subtitulo || '')}"></label>
    <label>${p.cobranca === 'unica' ? 'Preço (pagamento único, R$)' : p.publico === 'adicional' ? 'Preço por usuário (R$)' : 'Preço mensal (R$)'}<input type="number" id="pl-preco" min="5" step="0.01" required value="${p.preco_mensal_centavos ? (p.preco_mensal_centavos / 100).toFixed(2) : ''}"></label>
    ${p.cobranca === 'recorrente' || novo ? `<label>Meses grátis no anual<input type="number" id="pl-gratis" min="0" max="11" step="1" required value="${p.meses_gratis_anual}"></label>` : `<input type="hidden" id="pl-gratis" value="${p.meses_gratis_anual}">`}
    ${['comando', 'evento'].includes(p.publico) ? `<label>Usuários inclusos (Comando e equipe)<input type="number" id="pl-usuarios" min="1" max="500" step="1" required value="${p.usuarios_inclusos || ''}"></label>` : ''}
    ${p.cobranca === 'unica' ? `<label>Meses de uso<input type="number" id="pl-meses" min="1" max="24" step="1" required value="${p.meses_validade || 4}"></label>` : ''}
    <label>O que o plano libera (um por linha)<textarea id="pl-benef" rows="7">${esc((p.beneficios || []).join('\n'))}</textarea></label>
    <label class="inline"><input type="checkbox" id="pl-dest"${p.destaque ? ' checked' : ''}> Destacar na página</label>
    <label class="inline"><input type="checkbox" id="pl-ativo"${p.ativo ? ' checked' : ''}> À venda</label></div>
    ${p.loja_plano ? '<p class="vazio">O preço deste plano é o mesmo do pacote da loja na vitrine: mudar aqui muda lá também.</p>' : ''}
    <p class="vazio">Quem já assina continua pagando o valor da assinatura. O preço novo vale para as próximas compras.</p>
    <div class="acoes"><button class="btn sec" type="button" data-f>Voltar</button><button class="btn" type="submit">Salvar</button></div></form>`);
  m.querySelector('[data-f]').addEventListener('click', fecharModal);
  m.querySelector('#pl-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const dados = { nome: $('#pl-nome', m).value.trim(), subtitulo: $('#pl-sub', m).value.trim() || null, preco_mensal_centavos: Math.round(parseFloat($('#pl-preco', m).value) * 100),
      meses_gratis_anual: parseInt($('#pl-gratis', m).value, 10), beneficios: $('#pl-benef', m).value.split('\n').map((x) => x.trim()).filter(Boolean), destaque: $('#pl-dest', m).checked, ativo: $('#pl-ativo', m).checked };
    if ($('#pl-usuarios', m)) dados.usuarios_inclusos = parseInt($('#pl-usuarios', m).value, 10);
    if ($('#pl-meses', m)) dados.meses_validade = parseInt($('#pl-meses', m).value, 10);
    try {
      if (novo) await q(sb.from('planos_venda').insert({ ...dados, codigo: 'patro_' + slug(dados.nome).replace(/-/g, '_').slice(0, 30), publico: 'patrocinio', ordem: 50 }));
      else await q(sb.from('planos_venda').update(dados).eq('codigo', p.codigo));
      fecharModal(); aviso('Plano salvo.'); planosAdmin();
    } catch (e) { aviso(/duplicate|unique/i.test(e.message || '') ? 'Já existe uma cota com esse nome.' : e.message, true); }
  });
}


/* ---------------- Painel do Comando: plano e usuários (limite, usuário extra pelo Asaas) ---------------- */
// Data sem hora (o banco guarda só o dia): 2027-01-15 → 15/01/2027
const diaPlano = (d) => String(d || '').slice(0, 10).split('-').reverse().join('/');
async function planoUsuariosPainel(alvo) {
  if (!alvo || !user) return;
  const [orgs, formas, extra] = await Promise.all([q(sb.rpc('meu_plano_usuarios')).catch(() => []), formasAtivas(),
    q(sb.from('planos_venda').select('preco_mensal_centavos').eq('codigo', 'usuario_extra').maybeSingle()).catch(() => null)]);
  const comLimite = (orgs || []).filter((o) => o.limite != null || o.gratis_ate || o.vitalicio);
  if (!comLimite.length) { alvo.innerHTML = ''; return; }
  const preco = extra?.preco_mensal_centavos || 2990;
  alvo.innerHTML = comLimite.map((o) => {
    const semLimite = o.limite == null, cheio = !semLimite && o.usados >= o.limite, pct = semLimite ? 0 : Math.min(100, Math.round(o.usados / o.limite * 100));
    const selo = o.vitalicio ? '<span class="chip ok">Plano vitalício · cortesia</span>' : o.gratis_ate && !o.pago_ate ? `<span class="chip alerta">Teste grátis até ${diaPlano(o.gratis_ate)}</span>` : o.pago_ate ? `<span class="chip ${cheio ? 'alerta' : 'ok'}">Válido até ${diaPlano(o.pago_ate)}</span>` : '';
    const extras = (o.extras || []).map((x) => `<li><span>${x.quantidade} usuário${x.quantidade > 1 ? 's' : ''} · ${x.ciclo === 'unico' ? 'só por 1 mês' : 'todo mês'}</span>
      <span class="vazio">${x.status === 'aguardando' ? 'aguardando pagamento' : x.status === 'cancelada' ? `cancelado · vale até ${diaPlano(x.pago_ate)}` : `ativo até ${diaPlano(x.pago_ate)}`}</span>
      ${x.ciclo === 'mensal' && x.status !== 'cancelada' ? `<button class="btn sec mini" type="button" data-cancelar-extra="${x.id}">Cancelar</button>` : ''}</li>`).join('');
    return `<div class="caixa plano-usuarios-caixa"><div class="linha"><div><p class="rotulo">// Plano e usuários</p><h2>${esc(o.plano_nome || (o.vitalicio ? 'Cortesia' : o.gratis_ate && !o.pago_ate ? 'Teste grátis' : 'Plano'))} · ${esc(o.nome)}</h2></div>${selo}</div>
      ${semLimite ? `<div class="pu-uso"><b>${o.usados}</b><span>usuários em uso (Comando e equipe) · sem limite</span></div>`
        : `<div class="pu-uso"><b>${o.usados} de ${o.limite}</b><span>usuários em uso (Comando e equipe)</span><i style="--pct:${pct}%" class="${cheio ? 'cheio' : ''}"></i></div>`}
      ${extras ? `<ul class="pu-extras">${extras}</ul>` : ''}
      ${semLimite ? (o.gratis_ate && !o.vitalicio && !o.pago_ate ? `<p class="vazio">O teste grátis vale até ${diaPlano(o.gratis_ate)}, com tudo liberado. Para continuar depois disso, escolha o seu pacote: o acesso não para e nada se perde.</p><div class="acoes"><a class="btn mini" href="${RAIZ}#/planos">Escolher meu plano</a></div>` : '')
      : o.pode_comprar ? `<form class="pu-form" data-org="${o.id}">
        <label>Usuários extras<select name="qtd">${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select></label>
        <label>Por quanto tempo<select name="modo"><option value="mensal">Fixo todo mês</option><option value="mes">Só por 1 mês</option></select></label>
        <label>Pagamento<select name="forma">${formas.map((f) => `<option value="${f}">${{ pix: 'Pix', cartao: 'Cartão de crédito', boleto: 'Boleto' }[f]}</option>`).join('')}</select></label>
        <button class="btn" type="submit">Contratar · <span data-total>${brl(preco)}</span></button></form>
      <p class="vazio">${brl(preco)} por usuário. "Fixo todo mês" entra na cobrança mensal até você cancelar; "Só por 1 mês" é um pagamento único para cobrir um evento.</p>`
      : '<p class="vazio">Para contratar usuários extras, fale com o suporte.</p>'}
      ${o.titular && o.pago_ate && !o.vitalicio ? `<details class="pu-troca"><summary>Trocar de pacote</summary>
        <p class="vazio">O novo pacote vale assim que o primeiro pagamento dele cair. Na mesma hora a assinatura atual é cancelada no Asaas, para não cobrar duas vezes. O valor já pago do pacote atual não vira crédito.</p>
        <div class="acoes">${['cabo', 'sargento', 'capitao'].filter((c) => c !== o.plano).map((c) => `<a class="btn sec mini" href="${RAIZ}#/assinar/${c}?ciclo=mensal">${(ORDEM_PLANO[c] || 0) > (ORDEM_PLANO[o.plano] || 0) ? 'Subir para' : 'Mudar para'} ${esc(NOME_PLANO[c] || c)}</a>`).join('')}</div></details>` : ''}</div>`;
  }).join('');
  $$('.pu-form', alvo).forEach((f) => {
    const total = () => { $('[data-total]', f).textContent = brl(preco * +f.qtd.value); };
    f.addEventListener('change', total);
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const bt = $('[type=submit]', f); bt.disabled = true;
      try {
        const r = await chamarAsaas({ acao: 'usuario_extra', organizacao: f.dataset.org, quantidade: +f.qtd.value, modo: f.modo.value, forma: f.forma.value });
        location.href = RAIZ + '#/pagar/' + r.token; // a página de pagamento fica no site
      } catch (e) { bt.disabled = false; aviso(e.message, true); }
    });
  });
  $$('[data-cancelar-extra]', alvo).forEach((b) => {
    let confirmar = false;
    b.addEventListener('click', async () => {
      if (!confirmar) { confirmar = true; b.textContent = 'Toque de novo para cancelar'; setTimeout(() => { confirmar = false; b.textContent = 'Cancelar'; }, 4000); return; }
      b.disabled = true;
      try { await chamarAsaas({ acao: 'cancelar_extra', id: b.dataset.cancelarExtra }); aviso('Cancelado. O que já foi pago vale até o fim do mês.'); planoUsuariosPainel(alvo); }
      catch (e) { b.disabled = false; aviso(e.message, true); }
    });
  });
}

/* ---------------- Teste grátis de 7 dias (dono de campo) ---------------- */
async function testeGratisPagina(consulta) {
  tituloPagina('Teste grátis de 7 dias');
  const plano = new URLSearchParams(consulta || '').get('plano') || '';
  const topo = `${capaPagina('campos', 'Teste grátis', '7 dias com o sistema completo, sem cartão', 'Use tudo o que o plano Capitão tem. No fim, você escolhe o pacote e continua de onde parou.')}`;
  if (!user) {
    sessionStorage.setItem('voltar', `#/teste-gratis${plano ? '?plano=' + plano : ''}`);
    app.innerHTML = `${topo}<section class="caixa tg-caixa"><h2>Primeiro, entre na sua conta</h2>
      <p class="vazio">O teste fica ligado ao seu login. Se ainda não tem conta, crie em 1 minuto e volte para esta página.</p>
      <div class="pl3-botoes"><a class="btn" href="#/cadastro">Criar minha conta</a><a class="btn sec" href="#/entrar">Já tenho conta</a></div></section>`;
    return;
  }
  const minha = await q(sb.rpc('minha_org_resumo')).catch(() => null);
  if (minha) {
    app.innerHTML = `${topo}<section class="caixa tg-caixa"><h2>Você já tem uma conta de Comando</h2>
      <p class="vazio">${esc(minha.nome)}${minha.plano === 'teste' && minha.gratis_ate ? ` · teste grátis até ${String(minha.gratis_ate).split('-').reverse().join('/')}` : ''}. Abra o painel da equipe para continuar.</p>
      <div class="pl3-botoes"><a class="btn" href="${RAIZ}equipe/">Abrir o painel</a><a class="btn sec" href="#/planos">Ver os planos</a></div></section>`;
    return;
  }
  app.innerHTML = `${topo}<section class="caixa tg-caixa"><h2>Dados do seu campo</h2>
    <p class="vazio">Pedimos o CPF ou CNPJ só para garantir um teste por campo. Não há cobrança nenhuma nos 7 dias.</p>
    <form id="tg-form" class="campos-form" novalidate>
      <label>Nome do campo ou da empresa<input id="tg-nome" required maxlength="120" placeholder="Ex.: Arena Tática Cerrado"></label>
      <label>CPF ou CNPJ<input id="tg-doc" required inputmode="numeric" maxlength="18" placeholder="Só os números"></label>
      <label>WhatsApp com DDD<input id="tg-fone" required inputmode="tel" maxlength="20" value="${esc(perfil?.telefone || '')}"></label>
      <label>Cidade<input id="tg-cidade" maxlength="80" value="${esc(perfil?.cidade || '')}"></label>
      <label>Estado (UF)<input id="tg-uf" maxlength="2" autocapitalize="characters" value="${esc(perfil?.uf || '')}"></label>
      <button class="btn" type="submit">Começar os 7 dias grátis</button>
    </form>
    <p class="vazio int-lgpd">Ao começar, você aceita os <a href="#/termos">Termos de uso</a> e a <a href="#/privacidade">Política de privacidade</a>.</p></section>
    <section class="caixa tg-caixa"><h3>Como funciona</h3><div class="pl3-lista">${[
      { t: 'Hoje: tudo liberado', x: 'Sua conta já nasce com tudo do plano Capitão: página do campo, ingressos online, portaria, jogo ao vivo, financeiro, modalidades e aluguel.' },
      { t: 'Durante os 7 dias', x: 'Cadastre o campo, crie um jogo, convide a equipe e teste a portaria. Nossa equipe pode falar com você pelo WhatsApp para ajudar.' },
      { t: 'No fim do teste', x: 'O painel mostra os pacotes. Escolha Cabo, Sargento ou Capitão e pague por Pix, cartão ou boleto. O acesso volta na hora, com tudo o que você já fez.' },
    ].map((r) => itemPlano(r)).join('')}</div></section>`;
  $('#tg-doc').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/[^\d./-]/g, ''); });
  $('#tg-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const bt = $('#tg-form [type=submit]'), doc = $('#tg-doc').value.replace(/\D/g, '');
    if ($('#tg-nome').value.trim().length < 3) { $('#tg-nome').focus(); return aviso('Informe o nome do campo ou da empresa.', true); }
    if (doc.length !== 11 && doc.length !== 14) { $('#tg-doc').focus(); return aviso('Informe o CPF (11 números) ou o CNPJ (14 números).', true); }
    bt.disabled = true; bt.textContent = 'Criando…';
    try {
      const r = await q(sb.rpc('iniciar_teste_gratis', { p: { negocio: $('#tg-nome').value, documento: doc, telefone: $('#tg-fone').value, cidade: $('#tg-cidade').value, uf: $('#tg-uf').value, plano } }));
      if (typeof rastrear === 'function') rastrear('interessado');
      app.innerHTML = `${topo}<section class="caixa tg-caixa"><h2>Pronto! Seu teste vai até ${String(r.ate).split('-').reverse().join('/')}</h2>
        <p class="vazio">Agora abra o painel da equipe e cadastre o seu campo. Ele já entra no site.</p>
        <div class="pl3-botoes"><a class="btn" href="${RAIZ}equipe/">Abrir o painel</a><a class="btn sec" href="#/planos">Ver os planos</a></div></section>`;
    } catch (e) { bt.disabled = false; bt.textContent = 'Começar os 7 dias grátis'; aviso(e.message, true); }
  });
}

/* ---------------- Travas por plano (Cabo, Sargento, Capitão) ---------------- */
const RECURSO_PLANO = { financeiro: ['sargento', 'O financeiro completo'], pagamento_online: ['sargento', 'O pagamento online automático'], rei: ['sargento', 'A modalidade Rei da Colina'], liga: ['sargento', 'A modalidade Liga'],
  torneio: ['capitao', 'A modalidade Torneio'], aluguel: ['capitao', 'O aluguel de equipamento'], transmissao: ['capitao', 'A transmissão na TV ou projetor'], fidelidade: ['capitao', 'Fidelidade e campanhas'] };
const NOME_PLANO = { cabo: 'Cabo', sargento: 'Sargento', capitao: 'Capitão' };
const cachePlanoCampo = {};
async function planoDoCampo(campoId) {
  const c = cachePlanoCampo[campoId];
  if (c && Date.now() - c.em < 60000) return c.plano;
  const plano = await q(sb.rpc('plano_do_campo', { p_campo: campoId })).catch(() => 'capitao');
  cachePlanoCampo[campoId] = { plano: plano || 'capitao', em: Date.now() };
  return plano || 'capitao';
}
async function planoDoEvento(eventoId) {
  const e = await q(sb.from('eventos').select('campo_id').eq('id', eventoId).maybeSingle()).catch(() => null);
  return e?.campo_id ? planoDoCampo(e.campo_id) : 'capitao';
}
const temRecurso = (plano, rec) => (ORDEM_PLANO[plano] || 3) >= (ORDEM_PLANO[RECURSO_PLANO[rec]?.[0]] || 1);
const avisoPlano = (rec, plano) => `<div class="caixa trava-plano"><span class="trava-ic" aria-hidden="true"><i class="ck-ic cadeado"></i></span>
  <div><b>${RECURSO_PLANO[rec][1]} faz parte do plano ${NOME_PLANO[RECURSO_PLANO[rec][0]]}</b><p class="vazio">O seu campo está no plano ${NOME_PLANO[plano] || plano}. Passe para o plano ${NOME_PLANO[RECURSO_PLANO[rec][0]]} para liberar.${user && perfil?.papel === 'gerente' ? '' : ' Fale com o Comando do campo.'}</p>
  <div class="acoes"><a class="btn mini" href="${RAIZ}#/planos" target="_blank" rel="noopener">Ver os planos</a></div></div></div>`;
// Telas inteiras que dependem do plano: mostra o aviso no lugar da tela
async function travaPlano(caminho) {
  if (typeof ehAdmin === 'function' && ehAdmin()) return false;
  const ID = '([0-9a-f-]{36})';
  let m, plano, rec;
  if ((m = caminho.match(new RegExp(`^/painel/campo/${ID}/financeiro$`)))) { rec = 'financeiro'; plano = await planoDoCampo(m[1]); }
  else if ((m = caminho.match(new RegExp(`^/painel/campo/${ID}/aluguel$`)))) { rec = 'aluguel'; plano = await planoDoCampo(m[1]); }
  else if ((m = caminho.match(new RegExp(`^/painel/evento/${ID}/(financeiro|transmissao)$`)))) { rec = m[2]; plano = await planoDoEvento(m[1]); }
  else return false;
  if (temRecurso(plano, rec)) return false;
  app.innerHTML = `<a class="voltar" href="javascript:history.back()">← Voltar</a>${avisoPlano(rec, plano)}`;
  return true;
}
