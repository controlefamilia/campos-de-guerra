/* ---------------- Painel do Comando e da Equipe organizado em menus ----------------
   1º nível (menu lateral): Painel, Campos (lista dos campos), Jogos (próximos jogos), Suporte, Segurança.
   2º nível (segundo menu, ao lado): as partes do campo ou do jogo aberto. A tela mostra só a parte escolhida.
   Cada pessoa só vê as partes que as permissões dela liberam (as partes sem permissão nem chegam a ser montadas). */

let SECAO_ATUAL = null;      // parte escolhida no 2º menu (vem do endereço: .../s/<parte>)
let MENU_PAINEL = null;      // { campos: [{id, nome}], jogos: [{id, titulo, data_inicio, campo}] } para o 1º menu
const slugSecao = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

// Endereço sem a parte escolhida: /painel/campo/<id>/s/dados -> /painel/campo/<id>
function separarSecao(caminho) {
  const m = caminho.match(/^(.*)\/s\/([a-z0-9-]+)$/);
  SECAO_ATUAL = m ? m[2] : null;
  return m ? m[1] : caminho;
}

// Listas do 1º menu (campos e próximos jogos de quem é da equipe); carrega uma vez por sessão
async function carregarMenuPainel(forcar) {
  if (!user || AREA === 'site' || (MENU_PAINEL && !forcar)) return MENU_PAINEL;
  try {
    const campos = ehAdmin()
      ? await q(sb.from('campos').select('id, nome').order('nome'))
      : [...new Map((await q(sb.from('permissoes').select('campo:campos(id, nome)').eq('user_id', user.id))).filter((r) => r.campo).map((r) => [r.campo.id, r.campo])).values()].sort((a, b) => a.nome.localeCompare(b.nome));
    const desde = new Date(Date.now() - 2 * 86400000).toISOString();
    const ids = campos.map((c) => c.id);
    const [doCampo, escalas] = await Promise.all([
      ids.length ? q(sb.from('eventos').select('id, titulo, data_inicio, campo:campos(nome)').in('campo_id', ids.slice(0, 200)).gte('data_inicio', desde).neq('status', 'cancelado').order('data_inicio').limit(12)) : [],
      q(sb.from('evento_colaboradores').select('evento:eventos(id, titulo, data_inicio, campo:campos(nome))').eq('user_id', user.id)).catch(() => []),
    ]);
    const jogos = new Map(doCampo.map((e) => [e.id, e]));
    escalas.map((x) => x.evento).filter((e) => e && e.data_inicio >= desde).forEach((e) => jogos.set(e.id, e));
    MENU_PAINEL = { campos, jogos: [...jogos.values()].sort((a, b) => a.data_inicio.localeCompare(b.data_inicio)).slice(0, 12) };
  } catch { MENU_PAINEL = { campos: [], jogos: [] }; }
  return MENU_PAINEL;
}
function itensMenuPainel() {
  if (!MENU_PAINEL) return [];
  const dia = (d) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const itens = [];
  if (MENU_PAINEL.campos.length) itens.push({ ic: 'campo', rot: MENU_PAINEL.campos.length === 1 ? 'Meu campo' : 'Campos', sub: MENU_PAINEL.campos.slice(0, 40).map((c) => ({ rot: c.nome, href: '#/painel/campo/' + c.id })) });
  if (MENU_PAINEL.jogos.length) itens.push({ ic: 'evento', rot: 'Próximos jogos', sub: MENU_PAINEL.jogos.map((e) => ({ rot: `${dia(e.data_inicio)} · ${e.titulo}`, href: '#/painel/evento/' + e.id })) });
  return itens;
}

// Monta o 2º menu a partir das partes da página (cada quadro com título vira uma parte)
const LINKS_SECAO = [ // botões grandes que viram itens do 2º menu
  [/\/qr$/, 'Portaria', 'ingresso'], [/\/jogo$/, 'Jogo ao vivo', 'evento'], [/\/resultados$/, 'Súmulas e resultados', 'hall'], [/\/financeiro$/, 'Financeiro', 'financeiro'],
];
function organizarSecoes(caminho) {
  fecharSecoes(true);
  const campo = caminho.match(/^\/painel\/campo\/([0-9a-f-]{36})(\/financeiro)?$/);
  const jogo = caminho.match(/^\/painel\/evento\/([0-9a-f-]{36})(\/(qr|jogo|resultados|financeiro))?$/);
  if (AREA === 'site' || (!campo && !jogo)) { document.body.classList.remove('com-secoes'); $('#secoes')?.remove(); $('#secoes-barra')?.remove(); return; }
  const chave = campo ? 'campo:' + campo[1] : 'jogo:' + jogo[1];
  const sub = (campo && campo[2]) || (jogo && jogo[2]); // página própria (financeiro, portaria, ao vivo, súmulas)
  const base = campo ? '#/painel/campo/' + campo[1] : '#/painel/evento/' + jogo[1];
  let menu;
  if (!sub) {
    // Separa o cabeçalho (voltar, título, avisos) das partes da página
    const filhos = [...app.children], partes = [], resumo = [], links = [];
    let noCabecalho = true;
    const titulo = $('h1', app)?.textContent.trim() || '';
    filhos.forEach((el) => {
      if (el.id === 'secoes-barra') return;
      const href = el.matches('a.btn') && el.getAttribute('href');
      const lk = href && LINKS_SECAO.find(([re]) => re.test(href));
      // Botões grandes (Portaria, Jogo ao vivo, Súmulas, Financeiro) viram itens do menu; ficam guardados escondidos
      if (lk) { links.push({ rot: lk[1], ic: lk[2], href }); el.hidden = true; el.classList.add('sec-link'); return; }
      // Bloco que só agrupa quadros que chegam depois (estoque, fidelidade, mapa da missão)
      const grupo = el.tagName === 'DIV' && !el.matches('.caixa, .stats, .grade, .acoes, .linha, .sec-cabeca') && (el.id || !el.className || el.classList.contains('sec-grupo'));
      if (grupo) { el.classList.add('sec-grupo'); if (!el.querySelector(':scope > .caixa')) return; }
      if (el.classList.contains('sec-cabeca') || (noCabecalho && el.matches('.voltar, h1, span.chip, .meta, p') && !el.matches('.vazio'))) { el.classList.add('sec-cabeca'); return; }
      noCabecalho = false;
      // Quadros com título viram partes
      const caixas = el.matches('.caixa') ? [el] : (grupo ? [...el.children].filter((x) => x.matches('.caixa')) : []);
      const comTitulo = caixas.filter((cx) => cx.querySelector(':scope > h2, :scope > .linha > h2, :scope > .linha > div > h2'));
      if (comTitulo.length && comTitulo.length === caixas.length) {
        comTitulo.forEach((cx) => { const h = cx.querySelector(':scope > h2, :scope > .linha > h2, :scope > .linha > div > h2'); partes.push({ slug: slugSecao(h.textContent), rot: h.textContent.trim(), els: [cx] }); });
      } else if (el.matches('.carregando')) { /* nada */ } else resumo.push(el);
    });
    const temResumo = resumo.some((el) => el.textContent.trim() || el.querySelector('img, canvas, iframe, .stat'));
    if (temResumo) partes.unshift({ slug: 'geral', rot: campo ? 'Visão geral' : 'Visão geral do jogo', els: resumo });
    else resumo.forEach((el) => el.classList.add('sec-cabeca'));
    // Partes com o mesmo nome ganham número
    const vistos = {}; partes.forEach((p) => { vistos[p.slug] = (vistos[p.slug] || 0) + 1; if (vistos[p.slug] > 1) p.slug += '-' + vistos[p.slug]; });
    const ativa = partes.find((p) => p.slug === SECAO_ATUAL) || partes[0];
    partes.forEach((p) => p.els.forEach((el) => { el.dataset.secao = p.slug; el.hidden = p !== ativa; }));
    const voltar = $('.voltar', app);
    menu = { chave, titulo, tipo: campo ? 'Campo' : 'Jogo', base, voltar: voltar ? { rot: voltar.textContent.replace(/^←\s*/, ''), href: voltar.getAttribute('href') } : null,
      partes: partes.map((p) => ({ slug: p.slug, rot: p.rot })), links };
    try { sessionStorage.setItem('secoes:' + chave, JSON.stringify(menu)); } catch { /* sem cache, só o menu desta tela */ }
    menu.ativa = ativa?.slug;
  } else {
    try { menu = JSON.parse(sessionStorage.getItem('secoes:' + chave) || 'null'); } catch { menu = null; }
    if (!menu) menu = { chave, titulo: '', tipo: campo ? 'Campo' : 'Jogo', base, voltar: null, partes: [], links: [] };
    menu.ativaLink = '#' + caminho;
  }
  desenharSecoes(menu);
  // Quadros que chegam depois (equipe, estoque, fidelidade) entram no menu quando aparecem
  if (!sub && !organizarSecoes.observando) {
    organizarSecoes.observando = true;
    let agendado = 0;
    new MutationObserver(() => {
      if (!document.body.classList.contains('com-secoes')) return;
      clearTimeout(agendado);
      agendado = setTimeout(() => {
        const solto = [...app.querySelectorAll(':scope > .caixa, :scope > .sec-grupo > .caixa')].some((cx) => !cx.dataset.secao && !cx.closest('[data-secao]') && cx.querySelector(':scope > h2, :scope > .linha > h2, :scope > .linha > div > h2'));
        if (solto) organizarSecoes(location.hash.slice(1).replace(/\/s\/[a-z0-9-]+$/, ''));
      }, 120);
    }).observe(app, { childList: true, subtree: true });
  }
}
function desenharSecoes(m) {
  document.body.classList.add('com-secoes');
  if (!$('#secoes')) {
    document.body.insertAdjacentHTML('beforeend', '<aside id="secoes" aria-label="Partes desta página"></aside><div id="secoes-fundo"></div>');
    $('#secoes-fundo').addEventListener('click', () => fecharSecoes());
  }
  const ativa = m.ativaLink ? null : m.ativa;
  const item = (href, rot, icone, ligado) => `<a class="sec-item${ligado ? ' ativo' : ''}" href="${href}"${ligado ? ' aria-current="page"' : ''}>${icone ? ic(icone) : '<i class="sec-ponto"></i>'}<span>${esc(rot)}</span></a>`;
  $('#secoes').innerHTML = `<div class="sec-topo">
      ${m.voltar ? `<a class="sec-voltar" href="${esc(m.voltar.href)}">← ${esc(m.voltar.rot)}</a>` : ''}
      <p class="rotulo">// ${m.tipo}</p><b class="sec-nome">${esc(m.titulo || '')}</b>
      <button type="button" class="sec-fechar" aria-label="Fechar">×</button></div>
    <nav class="sec-lista">
      ${m.partes.map((p) => item(m.base + (p === m.partes[0] ? '' : '/s/' + p.slug), p.rot, null, p.slug === ativa)).join('')}
      ${m.links.length ? `<p class="sec-div">Abrir</p>${m.links.map((l) => item(l.href, l.rot, l.ic, m.ativaLink === l.href)).join('')}` : ''}
      ${m.ativaLink && !m.partes.length ? item(m.base, 'Voltar ao ' + m.tipo.toLowerCase(), null, false) : ''}
    </nav>`;
  $('#secoes .sec-fechar').addEventListener('click', () => fecharSecoes());
  $$('#secoes a').forEach((a) => a.addEventListener('click', (ev) => {
    fecharSecoes();
    // Trocar de parte na mesma página é na hora: só mostra a parte escolhida, sem recarregar
    const href = a.getAttribute('href');
    const parte = m.partes.find((p) => href === m.base + (p === m.partes[0] ? '' : '/s/' + p.slug));
    if (!parte || m.ativaLink || ev.metaKey || ev.ctrlKey) return;
    ev.preventDefault();
    history.pushState(null, '', href); rotear.ultima = location.hash; SECAO_ATUAL = parte.slug;
    $$('[data-secao]', app).forEach((el) => { el.hidden = el.dataset.secao !== parte.slug; });
    m.ativa = parte.slug; desenharSecoes(m); window.scrollTo(0, 0);
  }));
  // Celular: botão no alto da página que abre o 2º menu
  const atual = m.ativaLink ? (m.links.find((l) => l.href === m.ativaLink)?.rot || '') : (m.partes.find((p) => p.slug === ativa)?.rot || '');
  $('#secoes-barra')?.remove();
  app.insertAdjacentHTML('afterbegin', `<button type="button" id="secoes-barra">${ic('menu')}<span><small>${esc(m.titulo || m.tipo)}</small><b>${esc(atual || 'Escolher parte')}</b></span><i>▾</i></button>`);
  $('#secoes-barra').addEventListener('click', () => document.body.classList.add('secoes-aberto'));
}
function fecharSecoes(semAnimar) { document.body.classList.remove('secoes-aberto'); if (semAnimar) { /* troca de página */ } }

// Salvar sem a tela pular: bolinha girando no botão até o aviso de salvo (ou de erro) aparecer
document.addEventListener('submit', (ev) => {
  const bt = ev.submitter || ev.target.querySelector('button[type=submit], button:not([type])');
  if (!bt || bt.classList.contains('salvando')) return;
  bt.classList.add('salvando'); bt.setAttribute('aria-busy', 'true');
  setTimeout(() => { bt.classList.remove('salvando'); bt.removeAttribute('aria-busy'); }, 15000);
}, true);
(() => {
  const alvo = document.getElementById('aviso');
  if (!alvo) return;
  new MutationObserver(() => { if (alvo.textContent.trim()) $$('.salvando').forEach((b) => { b.classList.remove('salvando'); b.removeAttribute('aria-busy'); }); }).observe(alvo, { childList: true, subtree: true });
})();
