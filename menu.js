// Perguntas frequentes da página inicial (o mesmo texto vai para o Google em functions/_middleware.js)
const PERGUNTAS_AIRSOFT = [
  ['O que é airsoft?', 'Airsoft é um esporte de simulação em equipe. Os jogadores usam réplicas que disparam bolinhas plásticas de 6 mm (BBs) e cumprem objetivos, como dominar uma área ou defender uma base. Quem é atingido levanta a mão e sai do jogo: a honestidade de cada um faz o jogo funcionar.'],
  ['Onde jogar airsoft perto de mim?', 'Aqui você encontra campos de airsoft por estado e por cidade, com endereço, modalidades e a agenda de jogos de cada campo. Escolha o jogo, garanta a vaga online e entre com o QR Code. <a href="/campos">Ver os campos</a>.'],
  ['Preciso ter equipamento para jogar airsoft?', 'Não. Muitos campos alugam réplica, máscara e colete. Na página de cada campo aparece se ele aluga equipamento e se recebe quem nunca jogou. O <a href="/guia">Guia do iniciante</a> explica o que vestir e levar.'],
  ['Quais são as modalidades de airsoft?', 'As mais comuns são SAR e Pré-SAR (jogos de objetivos), CQB (combate em ambiente fechado), Milsim (simulação militar, com jogos longos) e Skirmish (partidas rápidas). Cada jogo mostra a modalidade e as regras.'],
  ['Como funciona o limite de FPS no airsoft?', 'Cada campo define a potência máxima de cada classe de réplica, medida em FPS com BB de 0,20 g, e confere na cronagem antes do jogo. A <a href="/calculadora">Calculadora de FPS</a> mostra se a sua réplica está dentro do limite de cada campo.'],
];
/* Navegação: barra superior enxuta, menu lateral com ícones e subitens, e a página inicial de apresentação. */

const ICONES = {
  inicio: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>',
  evento: '<rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4"/>',
  campo: '<path d="M12 21s6.5-5.6 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5.4 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  ingresso: '<path d="M4 8.5V6h16v2.5a2.5 2.5 0 0 0 0 5V18H4v-4.5a2.5 2.5 0 0 0 0-5z"/><path d="M14 6v12" stroke-dasharray="2 2.2"/>',
  operador: '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c.8-3.8 3.8-5.6 7.5-5.6s6.700 1.800 7.500 5.600"/>',
  comunidade: '<circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2.3"/><path d="M3 19c.6-3 2.900-4.600 6-4.600s5.400 1.600 6 4.600M15.500 14.600c2.600 0 4.600 1.300 5.200 3.900"/>',
  hall: '<path d="M7.500 4.500h9v5a4.500 4.500 0 0 1-9 0z"/><path d="M7.500 6.500H4.500c0 3 1.300 4.300 3.300 4.600M16.500 6.500h3c0 3-1.300 4.300-3.300 4.600M12 14v3.500M8.500 20h7M9.500 17.500h5"/>',
  unidade: '<path d="M12 3.500 19 6v5.500c0 4.300-2.900 7.400-7 9-4.100-1.600-7-4.700-7-9V6z"/><path d="m9 12 2.200 2.200L15.200 10"/>',
  beneficio: '<rect x="4" y="10" width="16" height="10" rx="1.500"/><path d="M3 7h18v3H3zM12 7v13M12 7c-1.500-3.500-5.500-3-5 0M12 7c1.500-3.500 5.500-3 5 0"/>',
  painel: '<rect x="3.500" y="3.500" width="7" height="7" rx="1.500"/><rect x="13.500" y="3.500" width="7" height="7" rx="1.500"/><rect x="3.500" y="13.500" width="7" height="7" rx="1.500"/><rect x="13.500" y="13.500" width="7" height="7" rx="1.500"/>',
  usuarios: '<circle cx="12" cy="8" r="3.400"/><path d="M5 20c.7-3.600 3.500-5.400 7-5.400s6.300 1.800 7 5.400"/><path d="M18.500 4.500v4M16.500 6.500h4"/>',
  financeiro: '<circle cx="12" cy="12" r="8.500"/><path d="M14.800 9.300c-.5-1-1.500-1.500-2.800-1.500-1.600 0-2.800.8-2.800 2.100 0 3 5.800 1.300 5.800 4.300 0 1.300-1.300 2.100-3 2.100-1.400 0-2.600-.6-3-1.700M12 6v1.800M12 16.300V18"/>',
  moderacao: '<path d="M5.500 21V4.500M5.500 5h11l-2 3.500 2 3.500h-11"/>',
  gamificacao: '<path d="m12 3.800 2.500 5.200 5.700.8-4.100 4 1 5.700L12 16.800 6.900 19.500l1-5.700-4.100-4 5.700-.8z"/>',
  comercial: '<path d="M4 9.500 5.500 4.500h13L20 9.500M4 9.500a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0 2.700 2.700 0 0 0 5.300 0M5.500 12v7.500h13V12M10 19.500v-4h4v4"/>',
  metricas: '<path d="M4 20V4M4 20h16.500"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  historico: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
  seguranca: '<rect x="5" y="10.500" width="14" height="9.500" rx="2"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500"/>',
  org: '<rect x="4.500" y="3.500" width="10" height="17"/><path d="M14.500 9.500h5v11h-5M7.500 7h1.500M10.500 7H12M7.500 10.500h1.500M10.500 10.500H12M7.500 14h1.500M10.500 14H12"/>',
  menu: '<path d="M4 6.500h16M4 12h16M4 17.500h16"/>',
  seta: '<path d="m9 6 6 6-6 6"/>',
};
const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONES[n] || ''}</svg>`;

let abaLateral = null;
const abertosLateral = new Set();

// Endereço de uma tela em outra área (jogador, equipe, admin) a partir da área atual
function elo(area, hash) {
  if (area === 'lojista') area = 'site'; // a área do Lojista vive no site, junto com a do jogador
  if (area === 'suporte') area = 'admin'; // o Suporte do site usa a mesma área do Admin
  if (area === AREA) return hash;
  const raiz = AREA === 'site' ? '' : '../';
  return raiz + (area === 'site' ? '' : area + '/') + hash;
}

function menusLaterais() {
  // Admin Master não joga: no lugar da área do jogador, só as páginas públicas para conferir o site
  if (user && ehAdmin()) {
    const ver = [{ ic: 'inicio', rot: 'Início', href: '#/' }, { ic: 'evento', rot: 'Jogos', href: '#/eventos' }, { ic: 'campo', rot: 'Campos', href: '#/campos' }, { ic: 'comercial', rot: 'Lojas parceiras', href: '#/lojas' },
      { ic: 'comunidade', rot: 'Comunidade', sub: [{ rot: 'Hall dos Operadores', href: '#/hall' }, { rot: 'Buscar unidades', href: '#/unidades' }] }];
    const ms = [{ id: 'site', rot: 'Ver o site', itens: ver }, { id: 'admin', rot: 'Admin', itens: typeof menuAdminMaster === 'function' ? menuAdminMaster() : [] }];
    if (typeof menuSuporte === 'function') ms.push({ id: 'suporte', rot: 'Suporte', itens: menuSuporte() });
    return AREA === 'admin' ? ms.filter((x) => x.id !== 'site') : ms;
  }
  const menus = [{ id: 'site', rot: 'Jogador', itens: [
    { ic: 'inicio', rot: 'Início', href: '#/' },
    { ic: 'evento', rot: 'Jogos', href: '#/eventos' },
    { ic: 'campo', rot: 'Campos', href: '#/campos' },
    { ic: 'comercial', rot: 'Lojas parceiras', href: '#/lojas' },
    { ic: 'beneficio', rot: 'Primeiro jogo', sub: [{ rot: 'Guia do iniciante', href: '#/guia' }, { rot: 'Calculadora de FPS', href: '#/calculadora' }] },
    ...(user ? [{ ic: 'ingresso', rot: 'Meus ingressos', href: '#/ingressos' }, { ic: 'comercial', rot: 'Aluguéis', sub: [{ rot: 'Meus aluguéis', href: '#/alugueis' }, { rot: 'Alugar equipamento', href: '#/alugar' }] },
      { ic: 'operador', rot: 'Central do Operador', sub: [{ rot: 'Meu perfil e carreira', href: '#/operador' }, { rot: 'Benefícios e pontos', href: '#/beneficios' }, { rot: 'Minha unidade', href: '#/minha-unidade' }, { rot: 'Meus dependentes', href: '#/dependentes' }] }] : []),
    { ic: 'comunidade', rot: 'Comunidade', sub: [{ rot: 'Hall dos Operadores', href: '#/hall' }, { rot: 'Buscar operadores', href: '#/operadores' }, { rot: 'Buscar unidades', href: '#/unidades' }] },
    ...(typeof MODO_APP !== 'undefined' && MODO_APP ? [] : [{ ic: 'baixar', rot: 'Baixar o app', href: '#/app' }]),
  ] }];
  if (!user) return menus;
  // Área do Lojista: configurar a loja na vitrine (a conta de jogador continua a mesma)
  if (ehLojista) menus.push({ id: 'lojista', rot: 'Lojista', itens: [
    { ic: 'comercial', rot: 'Minha loja', href: '#/minha-loja' },
    { ic: 'comercial', rot: 'Ver a vitrine', href: '#/lojas' },
  ] });
  const daEquipe = perfil?.papel === 'gerente' || ehColaborador || ehFinanceiro;
  if (daEquipe && !ehAdmin()) menus.push({ id: 'equipe', rot: 'Equipe', itens: [
    { ic: 'painel', rot: 'Painel', href: '#/' },
    ...(typeof itensMenuPainel === 'function' ? itensMenuPainel() : []),
    { ic: 'comunidade', rot: 'Solicitar suporte', href: '#/painel/chamados' },
    { ic: 'seguranca', rot: 'Segurança da conta', href: '#/painel/seguranca' },
  ] });
  if (ehAdmin()) menus.push({ id: 'admin', rot: 'Admin', itens: typeof menuAdminMaster === 'function' ? menuAdminMaster() : [
    { ic: 'painel', rot: 'Painel e campos', href: '#/' },
    ...(AREA !== 'site' && typeof itensMenuPainel === 'function' ? itensMenuPainel() : []),
    { ic: 'org', rot: 'Organizações', href: '#/painel/organizacoes' },
    { ic: 'usuarios', rot: 'Usuários e papéis', href: '#/painel/usuarios' },
    { ic: 'usuarios', rot: 'Menores de idade', href: '#/painel/menores' },
    { ic: 'financeiro', rot: 'Financeiro', sub: [{ rot: 'Recebimentos (Asaas)', href: '#/painel/recebimentos' }, { rot: 'Planos e assinaturas', href: '#/painel/planos' }, { rot: 'Receita da plataforma', href: '#/painel/plataforma' }, { rot: 'Financeiro dos campos', href: '#/painel/financeiro' }] },
    { ic: 'seguranca', rot: 'Chamados de suporte', href: '#/painel/chamados' },
    { ic: 'comunidade', rot: 'Comunidade', sub: [{ rot: 'Moderação', href: '#/painel/moderacao' }, { rot: 'Gamificação e temporadas', href: '#/painel/gamificacao' }, { rot: 'Pontos e loja de trocas', href: '#/painel/pontos' }] },
    { ic: 'comercial', rot: 'Comercial', sub: [{ rot: 'Patrocínio, lojas e fidelidade', href: '#/painel/parceiros' }, { rot: 'Espaços de patrocínio', href: '#/painel/anuncios' }, { rot: 'Acessos ao site', href: '#/painel/acessos' }, { rot: 'Testes grátis', href: '#/painel/testes' }, { rot: 'Interessados (donos de campo)', href: '#/painel/interessados' }, { rot: 'Métricas da plataforma', href: '#/painel/metricas' }, { rot: 'Marketing e rastreio', href: '#/painel/marketing' }] },
    { ic: 'comercial', rot: 'Lojas', sub: [{ rot: 'Vitrine, pacotes e lojas', href: '#/painel/vitrine' }] },
    { ic: 'historico', rot: 'Histórico de ações', href: '#/painel/historico' },
    { ic: 'seguranca', rot: 'Segurança da conta', href: '#/painel/seguranca' },
  ] });
  if (typeof menuSuporte === 'function' && (ehAdmin() || ehSuporte())) menus.push({ id: 'suporte', rot: 'Suporte', itens: menuSuporte() });
  // Na área do Admin o menu tem só as duas abas: ADMIN e SUPORTE
  return AREA === 'admin' && menus.some((x) => x.id === 'admin' || x.id === 'suporte') ? menus.filter((x) => x.id === 'admin' || x.id === 'suporte') : menus;
}

function renderLateral() {
  if (!$('#lateral')) {
    document.body.insertAdjacentHTML('afterbegin', '<aside id="lateral" aria-label="Menu"></aside><div id="lateral-fundo"></div><div id="lateral-borda" aria-hidden="true"></div>');
    $('.topo').insertAdjacentHTML('afterbegin', `<button type="button" id="abrir-menu" aria-label="Abrir ou fechar o menu" aria-controls="lateral">${ic('menu')}</button>`);
    const largo = () => window.matchMedia('(min-width: 960px)').matches;
    // Regra do menu: nasce fechado em toda página. Clique no botão fixa aberto; passar o mouse na borda esquerda só espia
    // (fecha ao tirar o mouse); trocar de página sempre fecha.
    const b = document.body.classList;
    const fechar = () => { b.remove('menu-fixo', 'menu-aberto', 'menu-espiar'); $('#abrir-menu').setAttribute('aria-expanded', 'false'); };
    const espia = () => largo() && window.matchMedia('(hover: hover)').matches;
    $('#abrir-menu').setAttribute('aria-expanded', 'false');
    $('#abrir-menu').addEventListener('click', () => { b.remove('menu-espiar'); const aberto = b.toggle(largo() ? 'menu-fixo' : 'menu-aberto'); $('#abrir-menu').setAttribute('aria-expanded', String(aberto)); });
    $('#lateral-fundo').addEventListener('click', fechar);
    $('#lateral-borda').addEventListener('mouseenter', () => { if (espia() && !b.contains('menu-fixo')) b.add('menu-espiar'); });
    $('#lateral').addEventListener('mouseleave', () => b.remove('menu-espiar'));
    document.addEventListener('mousemove', (ev) => { if (b.contains('menu-espiar') && ev.clientX > 264) b.remove('menu-espiar'); });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fechar(); });
    window.addEventListener('hashchange', fechar);
  }
  const menus = typeof MODO_APP !== 'undefined' && MODO_APP ? menusDoApp(menusLaterais()) : menusLaterais();
  if (typeof ajustarLateralAdmin === 'function') ajustarLateralAdmin();
  if (!abaLateral || !menus.some((m) => m.id === abaLateral)) abaLateral = AREA === 'site' && /^#\/minha-loja/.test(hashAtual()) && menus.some((m) => m.id === 'lojista') ? 'lojista' : menus.some((m) => m.id === AREA) ? AREA : AREA === 'admin' && menus.some((m) => m.id === 'suporte') ? 'suporte' : 'site';
  const atual = menus.find((m) => m.id === abaLateral);
  const h = hashAtual() || '#/';
  const ativo = (href) => (atual.id === AREA || (atual.id === 'lojista' && AREA === 'site') || (atual.id === 'suporte' && AREA === 'admin')) && (h === href || (href !== '#/' && h.startsWith(href + '/')));
  const item = (i, n) => {
    if (i.titulo) return `<p class="lt-titulo">${i.titulo}</p>`;
    if (!i.sub) return `<a class="lt-item${ativo(i.href) ? ' ativo' : ''}" href="${elo(atual.id, i.href)}"${ativo(i.href) ? ' aria-current="page"' : ''}>${ic(i.ic)}<span>${i.rot}</span></a>`;
    const chave = atual.id + n, aberto = abertosLateral.has(chave) || i.sub.some((s) => ativo(s.href));
    return `<button type="button" class="lt-item lt-grupo${aberto ? ' aberto' : ''}" data-grupo="${chave}" aria-expanded="${aberto}">${ic(i.ic)}<span>${i.rot}</span>${ic('seta')}</button>
      <div class="lt-sub"${aberto ? '' : ' hidden'}>${i.sub.map((s) => `<a class="${ativo(s.href) ? 'ativo' : ''}" href="${elo(atual.id, s.href)}"${ativo(s.href) ? ' aria-current="page"' : ''}>${s.rot}</a>`).join('')}</div>`;
  };
  $('#lateral').innerHTML = `${menus.length > 1 ? `<div class="lt-abas" role="tablist">${menus.map((m) => `<button type="button" role="tab" aria-selected="${m.id === abaLateral}" class="${m.id === abaLateral ? 'ativa' : ''}" data-aba="${m.id}">${m.rot}</button>`).join('')}</div>` : ''}
    <nav>${atual.itens.map(item).join('')}</nav>
    ${user ? `<p class="lt-quem">${esc((perfil?.nome || user.email || '').trim())}</p>` : '<a class="btn" href="' + elo('site', '#/cadastro') + '">Criar perfil</a>'}
    ${AREA === 'site' ? `<a class="btn lt-planos" href="${elo('site', '#/planos')}">Nossos Planos</a>` : ''}
    ${AREA === 'site' ? '<a class="lt-restrita" href="equipe/" title="Comando, Equipe e Lojista">Área restrita</a>' : ''}`;
  $$('[data-aba]', $('#lateral')).forEach((b) => b.addEventListener('click', () => { abaLateral = b.dataset.aba; renderLateral(); }));
  $$('[data-grupo]', $('#lateral')).forEach((b) => b.addEventListener('click', () => { if (abertosLateral.has(b.dataset.grupo)) abertosLateral.delete(b.dataset.grupo); else abertosLateral.add(b.dataset.grupo); const sub = b.nextElementSibling; const abrir = sub.hidden; sub.hidden = !abrir; b.classList.toggle('aberto', abrir); b.setAttribute('aria-expanded', abrir); }));
  $$('#lateral a').forEach((a) => a.addEventListener('click', () => document.body.classList.remove('menu-fixo', 'menu-aberto', 'menu-espiar')));
}

// Barra superior: só o essencial. O resto fica no menu lateral.
function renderNav() {
  const h = hashAtual() || '#/';
  const link = (href, txt, extra = '') => `<a href="${href}" class="${extra}${AREA === 'site' && h === href ? ' ativo' : ''}"${AREA === 'site' && h === href ? ' aria-current="page"' : ''}>${txt}</a>`;
  let html = '';
  if (!user) html = AREA === 'site' ? link('#/', 'Início', 'so-largo') + link('#/campos', 'Campos') + link('#/eventos', 'Jogos') + link('#/lojas', 'Lojas', 'so-largo') + '<a class="nav-login" href="#/entrar">Login</a><a class="btn mini nav-cadastro" href="#/cadastro">Cadastre-se</a>' : `<a href="../">Ver site</a>`;
  else html = '<span id="nuvem" class="nuvem"></span>' + link(elo('site', '#/'), 'Início', 'so-largo') + link(elo('site', '#/lojas'), 'Lojas', 'so-largo') + link(elo('site', '#/avisos'), 'Avisos') + link('#/senha', 'Senha') + '<button type="button" id="sair">Sair</button>';
  $('#nav').innerHTML = html;
  atualizarNuvem();
  $('#sair')?.addEventListener('click', async () => { navigator.serviceWorker?.controller?.postMessage('limpar'); Object.keys(localStorage).filter((k) => k.startsWith('cdb-cache:mapas:')).forEach((k) => localStorage.removeItem(k)); await sb.auth.signOut(); await carregarSessao(); ir('#/'); });
  if (user && AREA === 'site') contarAvisos().catch(() => {});
  document.body.classList.toggle('sem-lateral', AREA !== 'site' && !user);
  if (AREA === 'site' || user) renderLateral();
  if (typeof renderApp === 'function') renderApp();
}

/* ---------------- Página inicial: o que é o Airsoft Base Brasil ---------------- */

// Ícones de modalidade e de classe (kit oficial, traço 2 na grade 24). A cor vem do texto ao redor.
const ICONES_JOGO = {
  assalto: 'M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6z M8 13l4-4 4 4m-7 3 3-3 3 3', cqb: 'M4 4h16v16h-7m-9 0h5V9h7v6h4 M4 20v-7',
  engenheiro: 'M14 6a4 4 0 0 0-5 5l-5 5a2 2 0 0 0 3 3l5-5a4 4 0 0 0 5-5l-3 3-2-2z M17 4h3v3', mata: 'M12 3 7 10h3l-4 5h4v5h4v-5h4l-4-5h3z',
  medico: 'M12 21S4 16 4 10a4 4 0 0 1 8-2 4 4 0 0 1 8 2c0 6-8 11-8 11Z M12 10v6m-3-3h6', milsim: 'M5 18V5m0 1 7-2 7 2v9l-7-2-7 2m3 5h10 M12 4v9',
  sar: 'M12 20s-5-5-5-9a5 5 0 0 1 10 0c0 4-5 9-5 9Z M3 8V4h4m10 0h4v4m-9 2v3m-1.5-1.5h3', sniper: 'M3 8V4h4m10 0h4v4m0 8v4h-4m-10 0H3v-4 M12 8v8m-4-4h8',
  suporte: 'M4 9h16v10H4z M8 9V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v3 M4 13h16m-9 0v2h2v-2',
};
const APELIDOS_JOGO = { 'pre-sar': 'sar', atirador: 'sniper', 'atirador-designado': 'sniper', fuzileiro: 'assalto', socorrista: 'medico', paramedico: 'medico', apoio: 'suporte' };
function icJogo(nome) {
  const k = String(nome || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const d = ICONES_JOGO[APELIDOS_JOGO[k] || k];
  return d ? `<svg class="ic-jogo" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>` : '';
}

// Linha de evento: bloco de data, modalidade, campo e cidade, vagas e preço (peça única da agenda)
function linhaEvento(e) {
  const d = new Date(e.data_inicio), esgotado = e.vagas_restantes <= 0;
  const mes = d.toLocaleDateString(LOCAL.idioma, { month: 'short' }).replace('.', '');
  const local = localTxt(e.campo_cidade, e.campo_uf);
  return `<a class="linha-evento" href="${urlJogo(e)}">
    <span class="data-bloco"><b>${String(d.getDate()).padStart(2, '0')}</b><span>${esc(mes)}</span></span>
    <span class="linha-evento-info"><b>${esc(e.titulo)}</b>
      <span class="com-ic">${icJogo(e.modalidade)}${esc(e.modalidade)} · ${esc(e.campo_nome)}${local ? ' · ' + esc(local) : ''}</span>
      <span class="${esgotado ? 'esgotado' : ''}">${esgotado ? 'Esgotado' : `${e.vagas_restantes} de ${e.vagas} vagas`}</span></span>
    <span class="preco">${brl(precoDe(e))}</span></a>`;
}

// Foto do hero: banco de imagens com uso comercial livre (Licença Unsplash); autor e origem registrados em docs/creditos-de-imagens.md
const FOTO_HERO = { base: 'https://images.unsplash.com/photo-1541513982013-5dc4f56697f9', autor: 'Specna Arms', pagina: 'https://unsplash.com/photos/Um9WPLvWV_M' };
// Fotos leves: formato moderno (AVIF/WebP) escolhido pelo próprio banco de imagens, qualidade 60 e largura na medida da tela
const fotoBanco = (base, w) => `${base}?auto=format&fit=crop&q=60&w=${w}`;
const fotoHero = (w) => fotoBanco(FOTO_HERO.base, w);
const FOTOS_CAPA = {
  eventos: { base: 'https://images.unsplash.com/photo-1689251713606-fbbee3225ae6', autor: 'Taiwangun', pagina: 'https://unsplash.com/photos/y_9LlasV5K0', pos: '50% 30%' },
  operadores: { base: 'https://images.unsplash.com/photo-1687349150004-9aceffe89a42', pos: '50% 24%' },
  unidades: { base: 'https://images.unsplash.com/photo-1661339050715-007ee06d4dc7', pos: '80% 35%' },
  lojas: { base: 'https://images.unsplash.com/photo-1539164497212-44b208124bbe', pos: '60% 45%' },
  ingressos: { base: 'https://images.unsplash.com/photo-1677506345287-22efe7c1e510', pos: '50% 28%' },
  central: { base: 'https://images.unsplash.com/photo-1769430534992-0c5f4a6c3fa3', pos: '50% 50%' },
  beneficios: { base: 'https://images.unsplash.com/photo-1776687774155-eb2745fa530b', pos: '50% 55%' },
  avisos: { base: 'https://images.unsplash.com/photo-1690966481120-b7a406e149a0', pos: '50% 46%' },
  painelAdmin: { base: 'https://images.unsplash.com/flagged/photo-1560177776-55a762c5c000', pos: '50% 22%' },
  painelEquipe: { base: 'https://images.unsplash.com/photo-1615133878310-b053dda98b04', pos: '50% 55%' },
  hall: { base: 'https://images.unsplash.com/photo-1695812230481-219d762e7eb8', pos: '70% 35%' },
  campos: { base: 'https://images.unsplash.com/photo-1569242840838-2a6bdd402fe4', autor: 'Specna Arms', pagina: 'https://unsplash.com/photos/we11d4bX-UE', pos: '30% 45%', espelhar: true },
};
// Telas de acesso: foto de fundo por área (site, admin, equipe) com o formulário por cima
const FOTOS_ACESSO = {
  site: { base: 'https://images.unsplash.com/photo-1716191751554-5f1d628b0fac', rotulo: 'Área do operador' },
  cadastro: { base: 'https://images.unsplash.com/photo-1687349150004-9aceffe89a42', rotulo: 'Novo operador' },
  admin: { base: 'https://images.unsplash.com/flagged/photo-1560177776-55a762c5c000', rotulo: 'Chefe' },
  equipe: { base: 'https://images.unsplash.com/photo-1615133878310-b053dda98b04', rotulo: 'Comando e equipe' },
};
function vestirAcesso() {
  const noCadastro = AREA === 'site' && /^#\/cadastro/.test(hashAtual());
  const caixa = app.querySelector('.caixa.estreita'), f = noCadastro ? FOTOS_ACESSO.cadastro : FOTOS_ACESSO[AREA];
  if (!caixa || !f || app.querySelector('.acesso')) return;
  const tela = document.createElement('div');
  tela.className = `acesso acesso-${AREA}${noCadastro ? ' acesso-cadastro' : ''}`;
  tela.innerHTML = `<img src="${fotoBanco(f.base, 1280)}" srcset="${fotoBanco(f.base, 720)} 720w, ${fotoBanco(f.base, 1280)} 1280w" sizes="100vw" alt="" decoding="async" fetchpriority="high"><div class="acesso-form"><p class="rotulo">// ${f.rotulo}</p></div>`;
  caixa.replaceWith(tela);
  tela.querySelector('.acesso-form').appendChild(caixa);
  if (typeof vestirApp === 'function') vestirApp(tela);
}

// Cabeçalho das páginas de campo e de evento: usa a foto cadastrada (quando existe) como fundo
function cabecaDetalhe({ foto, voltar, etiqueta, titulo, linhas = [], data, acoes = '' }) {
  const d = data ? new Date(data) : null;
  const mes = d ? d.toLocaleDateString(LOCAL.idioma, { month: 'short' }).replace('.', '') : '';
  return `<section class="cabeca-detalhe${foto ? ' com-foto' : ''}">
    ${foto ? `<img src="${esc(foto)}" alt="">` : ''}
    <div class="cabeca-detalhe-texto">
      ${voltar ? `<a class="voltar" href="${voltar.href}">← ${esc(voltar.texto)}</a>` : ''}
      <div class="cabeca-detalhe-linha">
        ${d ? `<span class="data-bloco grande"><b>${String(d.getDate()).padStart(2, '0')}</b><span>${esc(mes)}</span></span>` : ''}
        <div>${etiqueta ? `<p class="rotulo com-ic">${icJogo(etiqueta) || '// '}${esc(etiqueta)}</p>` : ''}<h1>${esc(titulo)}</h1>${linhas.filter(Boolean).map((l) => `<p>${l}</p>`).join('')}</div>
      </div>
      ${acoes ? `<div class="acoes">${acoes}</div>` : ''}
    </div></section>`;
}

// Faixa de abertura das páginas de descoberta: foto, rótulo, título e apoio
function capaPagina(chave, rotulo, titulo, apoio) {
  const f = FOTOS_CAPA[chave];
  return `<section class="capa-pagina">
    <img src="${fotoBanco(f.base, 1200)}" srcset="${fotoBanco(f.base, 640)} 640w, ${fotoBanco(f.base, 1200)} 1200w" sizes="(min-width: 1160px) 1120px, 100vw" alt="" decoding="async" fetchpriority="high" ${f.espelhar ? 'class="espelhada" ' : ''}style="object-position:${f.pos}">
    <div class="capa-pagina-texto"><p class="rotulo">// ${rotulo}</p><h1>${titulo}</h1><p>${apoio}</p></div></section>`;
}

async function inicio() {
  if (typeof MODO_APP !== 'undefined' && MODO_APP && user) return inicioApp();
  // Abre na hora com o que ficou guardado da última visita e atualiza por trás; na primeira visita espera a rede
  const buscar = () => Promise.all([carregarPrecos(),
    q(sb.from('vitrine_eventos').select('*').eq('status', 'publicado').gte('data_inicio', new Date().toISOString()).order('data_inicio').limit(3)),
    q(sb.from('campos').select('id, slug, nome, cidade, uf, modalidades, banner_path').eq('ativo', true).order('nome')),
    sb.from('vitrine_eventos').select('id', { count: 'exact', head: true }).eq('status', 'publicado').gte('data_inicio', new Date().toISOString()).then((r) => r.count || 0, () => 0),
  ]).then(([, evs, cs, abertos]) => { const d = { evs, cs, abertos, precos: PRECOS }; guardarCache('inicio', d); return d; });
  const guardado = lerCache('inicio');
  const fresco = buscar();
  let dados = guardado && Array.isArray(guardado.evs) && Array.isArray(guardado.cs) ? guardado : null;
  if (dados) {
    const hashAqui = hashAtual();
    fresco.then((d) => { if (JSON.stringify(d) !== JSON.stringify(dados) && hashAtual() === hashAqui && $('#app .inicio')) rotear(); }).catch(() => {});
    dados = { ...dados, evs: dados.evs.filter((e) => new Date(e.data_inicio) >= new Date()) };
  } else dados = await fresco;
  const eventos = dados.evs, listaCampos = dados.cs, abertos = Math.max(dados.abertos || 0, eventos.length);
  // Onde tem airsoft: cidades com campo ativo (link para a página da cidade)
  const cidades = [...new Map(listaCampos.filter((c) => c.cidade && c.uf).map((c) => { const nome = String(c.cidade).replace(/\s*-\s*[A-Z]{2}$/, '');
    return [linkCidade(c.cidade, c.uf), { nome, uf: c.uf, href: linkCidade(c.cidade, c.uf) }]; })).values()].sort((a, b) => a.nome.localeCompare(b.nome));
  const estados = new Set(listaCampos.map((c) => c.uf).filter(Boolean));
  // A agenda mostra 3 espaços: com menos jogos, o que sobra vira atalho (não fica uma faixa esticada)
  const vagasAgenda = eventos.length && eventos.length < 3 ? `<a class="linha-evento linha-evento-mais" href="#/eventos"><span class="linha-evento-info"><b>Mais jogos sendo marcados</b><span>Veja a agenda completa e os campos perto de você</span></span><span class="seta-mais" aria-hidden="true">→</span></a>` : '';
  const numero = (n, rot) => `<div class="inicio-numero"><b>${n}</b><span>${rot}</span></div>`;
  const passo = (n, icone, titulo, texto) => `<li class="passo"><span class="passo-n">${n}</span><span class="recurso-ic">${ic(icone)}</span><div><h3>${titulo}</h3><p>${texto}</p></div></li>`;
  const destaque = [...listaCampos].sort((a, b) => (b.banner_path ? 1 : 0) - (a.banner_path ? 1 : 0)).slice(0, 3);
  const rotulo = (t) => `<p class="rotulo">// ${t}</p>`;
  const recurso = (icone, titulo, texto) => `<div class="recurso"><span class="recurso-ic">${ic(icone)}</span><h3>${titulo}</h3><p>${texto}</p></div>`;
  app.innerHTML = `<div class="inicio">
    <section class="hero-cine com-foto">
      <img class="hero-foto" id="hero-foto" src="${fotoHero(1280)}" srcset="${fotoHero(720)} 720w, ${fotoHero(1280)} 1280w, ${fotoHero(1920)} 1920w" sizes="100vw" alt="" fetchpriority="high" decoding="async">
      <div class="hero-cine-texto">
        ${rotulo('Airsoft esportivo · Brasil')}
        <h1>Sua próxima missão <em>começa aqui.</em></h1>
        <p>Encontre campos de airsoft, descubra os próximos jogos e garanta sua vaga.</p>
        <div class="acoes"><a class="btn acao" href="#/eventos">Ver próximos jogos</a><a class="btn acao sec" href="#/campos">Explorar campos</a></div>
        ${user ? '' : '<a class="hero-cadastro" href="#/cadastro">É operador e ainda não tem conta? <b>Cadastre-se grátis →</b></a>'}
      </div>
    </section>
    <section class="faixa agenda-hero" aria-labelledby="t-agenda">
      <div class="agenda-caixa">
        <div class="linha"><div>${rotulo('Agenda')}<h2 id="t-agenda">Próximos jogos</h2></div>${eventos.length ? '<a class="seta" href="#/eventos">Ver agenda completa →</a>' : ''}</div>
        ${eventos.length ? `<div class="agenda-grade">${eventos.map(linhaEvento).join('')}${vagasAgenda}</div>`
          : `<p class="vazio">Nenhum jogo aberto na agenda agora. Conheça os campos e acompanhe o calendário de cada um.</p><div class="acoes"><a class="btn acao" href="#/campos">Explorar campos</a></div>`}
        <div class="inicio-numeros">${numero(abertos, abertos === 1 ? 'jogo aberto' : 'jogos abertos')}${numero(listaCampos.length, listaCampos.length === 1 ? 'campo no site' : 'campos no site')}${numero(cidades.length, cidades.length === 1 ? 'cidade' : 'cidades')}${numero(estados.size, estados.size === 1 ? 'estado' : 'estados')}</div>
      </div>
    </section>
    ${destaque.length ? `<section class="faixa" aria-labelledby="t-campos">
      <div class="linha"><div>${rotulo('Onde jogar')}<h2 id="t-campos">Campos em destaque</h2></div><a class="seta" href="#/campos">Ver todos os campos →</a></div>
      <div class="campos-grade">${destaque.map(cartaoCampo).join('')}</div>
      ${cidades.length ? `<div class="inicio-cidades"><span class="vazio">Airsoft em:</span>${cidades.map((c) => `<a class="chip" href="${c.href}">${esc(c.nome)} · ${esc(c.uf)}</a>`).join('')}</div>` : ''}
    </section>` : ''}
    <section class="faixa" aria-labelledby="t-como">
      <div>${rotulo('Como funciona')}<h2 id="t-como">Da reserva ao campo em 3 passos</h2></div>
      <ol class="passos">
        ${passo(1, 'evento', 'Escolha o jogo', 'Veja data, modalidade, regras e vagas de cada campo.')}
        ${passo(2, 'financeiro', 'Pague pelo site', 'Pix na hora. Dá para reservar para você e para o seu grupo.')}
        ${passo(3, 'ingresso', 'Entre com o QR Code', 'O ingresso fica no celular e chega no seu e-mail. A portaria lê e libera.')}
      </ol>
    </section>
    <section class="faixa" aria-labelledby="t-jogador">
      <div>${rotulo('Para o jogador')}<h2 id="t-jogador">Do ingresso à carreira</h2></div>
      <div class="recursos-grade">
        ${recurso('ingresso', 'Ingresso no celular', 'Reserve sozinho ou com o grupo e entre com o QR Code na portaria.')}
        ${recurso('operador', 'Central do Operador', 'Nickname, skin, patente e histórico. O perfil nasce privado.')}
        ${recurso('unidade', 'Unidades e squads', 'Monte a equipe, organize os squads e convide por nickname ou link.')}
        ${recurso('evento', 'Resultados oficiais', 'Súmula publicada pelo campo e relatório pós-operação.')}
        ${recurso('hall', 'Pontos, patentes e Hall', 'Presença e resultado viram pontos, patente e conquistas.')}
        ${recurso('beneficio', 'Benefícios', 'Fidelidade com benefício garantido para quem cumpre a meta. Sem sorteio.')}
      </div>
    </section>
    <section class="faixa" aria-labelledby="t-faq">
      <div>${rotulo('Dúvidas')}<h2 id="t-faq">Perguntas frequentes sobre airsoft</h2></div>
      <div class="faq">${PERGUNTAS_AIRSOFT.map(([p, r]) => `<details><summary>${p}</summary><p>${r}</p></details>`).join('')}</div>
    </section>
    <section class="faixa">
      ${chamadaPlanos()}
      <div id="patrocinio-home"></div>
    </section></div>`;
  faixaParceiros('home', null, '#patrocinio-home').catch(() => {});
  // Foto do topo entra suave quando termina de carregar (antes "pulava" na tela)
  const foto = $('#hero-foto');
  if (foto) { const pronta = () => foto.classList.add('carregada'); if (foto.complete && foto.naturalWidth) pronta(); else { foto.addEventListener('load', pronta, { once: true }); foto.addEventListener('error', () => foto.remove(), { once: true }); } }
}

// Atalho do menu: abre a unidade do jogador; se ele não tem uma, mostra como entrar ou criar
async function minhaUnidade() {
  if (!exigirLogin()) return;
  const [id, convites] = await Promise.all([q(sb.rpc('minha_equipe')), q(sb.rpc('meus_convites'))]);
  if (id) return unidade(id);
  app.innerHTML = `${capaPagina('unidades', 'Equipes e squads', 'Minha unidade', 'Sua equipe, seus squads e os convites recebidos.')}<div class="caixa"><p>Você ainda não faz parte de uma unidade.</p>
    ${convites.length ? `<p><span class="chip ok">${convites.length} ${convites.length === 1 ? 'convite pendente' : 'convites pendentes'}</span> Os convites aparecem no topo da busca de unidades.</p>` : ''}
    <div class="acoes"><a class="btn" href="#/unidade/nova">Criar unidade</a><a class="btn sec" href="#/unidades">${convites.length ? 'Ver convites e buscar unidades' : 'Buscar unidades'}</a></div></div>`;
}

/* ---------------- Movimento: revela os blocos ao entrarem na tela ---------------- */
(() => {
  // Desligado: o conteúdo aparecia só ao rolar (ficava área vazia e texto meio transparente). Tudo aparece direto.
  if (true) return;
  document.documentElement.classList.add('anima');
  const SEL = '.faixa, .caixa, .cartao, .campo-cartao, .linha-evento, .capa-pagina, .cabeca-detalhe, .stat, .medalha, .recurso, .tabela-box';
  const ver = new IntersectionObserver((itens) => itens.forEach((i) => { if (i.isIntersecting) { i.target.classList.add('visivel'); ver.unobserve(i.target); } }), { rootMargin: '0px 0px 12% 0px' });
  const registrar = () => { let n = 0; document.querySelectorAll(SEL).forEach((e) => { if (!e.closest('.inicio')) return; if (e.dataset.rev || e.dataset.semRev || !e.offsetHeight) { if (!e.offsetHeight) e.dataset.semRev = '1'; return; } e.dataset.rev = '1'; e.style.setProperty('--atraso', `${Math.min(n++, 8) * 45}ms`); ver.observe(e); }); };
  new MutationObserver(registrar).observe(document.getElementById('app'), { childList: true, subtree: true });
  registrar();
})();
