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
  [/\/qr$/, 'Portaria', 'ingresso'], [/\/jogo$/, 'Jogo ao vivo', 'evento'], [/\/resultados$/, 'Súmulas e resultados', 'hall'], [/\/financeiro$/, 'Financeiro', 'financeiro'], [/\/transmissao$/, 'Transmissão ao vivo (telão)', 'painel'], [/\/aluguel$/, 'Loja de aluguel', 'comercial'],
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
      if (!document.body.classList.contains('com-secoes') || (rotear.carregando && Date.now() - rotear.carregando < 15000)) return;
      clearTimeout(agendado);
      agendado = setTimeout(() => {
        if ((rotear.carregando && Date.now() - rotear.carregando < 15000) || !/^(painelCampo|painelEvento)$/.test(ROTA_FN)) return;
        const solto = [...app.querySelectorAll(':scope > .caixa, :scope > .sec-grupo > .caixa')].some((cx) => !cx.dataset.secao && !cx.closest('[data-secao]') && cx.querySelector(':scope > h2, :scope > .linha > h2, :scope > .linha > div > h2'));
        if (solto) organizarSecoes(hashAtual().slice(1).replace(/\/s\/[a-z0-9-]+$/, ''));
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
    history.pushState(null, '', AREA === 'site' ? href.replace(/^#/, '') : href); rotear.ultima = hashAtual(); SECAO_ATUAL = parte.slug;
    $$('[data-secao]', app).forEach((el) => { el.hidden = el.dataset.secao !== parte.slug; });
    m.ativa = parte.slug; desenharSecoes(m); window.scrollTo(0, 0);
  }));
  // Celular: botão no alto da página que abre o 2º menu
  const atual = m.ativaLink ? (m.links.find((l) => l.href === m.ativaLink)?.rot || LINKS_SECAO.find(([re]) => re.test(m.ativaLink))?.[1] || '') : (m.partes.find((p) => p.slug === ativa)?.rot || '');
  $('#secoes-barra')?.remove();
  app.insertAdjacentHTML('afterbegin', `<button type="button" id="secoes-barra">${ic('menu')}<span><small>${esc(m.titulo || m.tipo)}</small><b>${esc(atual || 'Escolher parte')}</b></span><i>▾</i></button>`);
  $('#secoes-barra').addEventListener('click', () => document.body.classList.add('secoes-aberto'));
}
function fecharSecoes(semAnimar) { document.body.classList.remove('secoes-aberto'); if (semAnimar) { /* troca de página */ } }

// Salvar sem a tela pular: bolinha girando no botão até o aviso de salvo (ou de erro) aparecer
document.addEventListener('submit', (ev) => {
  const bt = ev.submitter || ev.target.querySelector('button[type=submit], button:not([type])');
  if (!bt || bt.classList.contains('salvando')) return;
  // buscas e leituras não têm aviso de salvo: sem bolinha
  if (ev.target.matches('#pt-busca, #manual, #bo, #bu, [role=search]') || ev.target.querySelector('input[type=search]') || /buscar|pesquisar|validar|filtrar/i.test(bt.textContent)) return;
  bt.classList.add('salvando'); bt.setAttribute('aria-busy', 'true');
  setTimeout(() => { bt.classList.remove('salvando'); bt.removeAttribute('aria-busy'); }, 8000);
}, true);
(() => {
  const alvo = document.getElementById('aviso');
  if (!alvo) return;
  new MutationObserver(() => { if (alvo.textContent.trim()) $$('.salvando').forEach((b) => { b.classList.remove('salvando'); b.removeAttribute('aria-busy'); }); }).observe(alvo, { childList: true, subtree: true });
})();

/* ---------------- Advertências e exclusões do campo ----------------
   1ª e 2ª advertência: o jogador fica sem comprar ingresso neste campo pelos dias que o Comando escolher.
   3ª advertência: exclusão do campo pelo tempo que o Comando definir (ou até ele retirar).
   Só o Comando retira a exclusão; depois de cada exclusão a contagem de advertências recomeça. */
async function sancoesDoCampo(campoId, perms) {
  const alvo = $('#sancoes-campo'); if (!alvo) return;
  const dono = perms.includes('equipe.gerenciar') || ehAdmin();
  const [lista, jogadores] = await Promise.all([
    q(sb.from('campo_sancoes').select('*, jogador:profiles!campo_sancoes_user_id_fkey(nome, email, codigo)').eq('campo_id', campoId).order('created_at', { ascending: false }).limit(300)),
    q(sb.from('ingressos').select('cliente_id, participante_nome, cliente:profiles!ingressos_cliente_id_fkey(nome, codigo), evento:eventos!inner(campo_id)').eq('evento.campo_id', campoId).not('cliente_id', 'is', null).order('created_at', { ascending: false }).limit(600)).catch(() => []),
  ]);
  const unicos = [...new Map(jogadores.map((j) => [j.cliente_id, (j.cliente?.nome || j.participante_nome || 'Operador') + (j.cliente?.codigo ? ' #' + j.cliente.codigo : '')])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const agora = new Date();
  const vigente = (s) => !s.retirada_em && (s.tipo === 'expulsao' ? !s.bloqueado_ate || new Date(s.bloqueado_ate) > agora : true);
  // advertências que contam: depois da última exclusão
  const advDe = (uid) => {
    const ult = lista.filter((s) => s.user_id === uid && s.tipo === 'expulsao').map((s) => s.created_at).sort().pop() || '';
    return lista.filter((s) => s.user_id === uid && s.tipo === 'advertencia' && !s.retirada_em && s.created_at > ult).length;
  };
  const ativas = lista.filter(vigente), hist = lista.filter((s) => !vigente(s));
  const dataCurta = (d) => new Date(d).toLocaleDateString('pt-BR');
  const situacao = (s) => s.tipo === 'expulsao'
    ? (s.retirada_em ? '<span class="chip cinza">Exclusão retirada</span>' : !s.bloqueado_ate ? '<span class="chip vermelho">Excluído · até o Comando liberar</span>'
      : new Date(s.bloqueado_ate) > agora ? `<span class="chip vermelho">Excluído · até ${dataCurta(s.bloqueado_ate)}</span>` : '<span class="chip cinza">Exclusão cumprida</span>')
    : s.retirada_em ? '<span class="chip cinza">Advertência retirada</span>'
      : s.bloqueado_ate && new Date(s.bloqueado_ate) > agora ? `<span class="chip alerta">Advertência · até ${dataCurta(s.bloqueado_ate)}</span>` : '<span class="chip cinza">Advertência · prazo cumprido</span>';
  const linha = (s, ativa) => `<tr><td><b>${esc(s.jogador?.nome || 'Jogador')}</b>${s.jogador?.codigo ? `<small class="cod">#${s.jogador.codigo}</small>` : ''}<br><span class="vazio">${esc(s.jogador?.email || '')}</span></td>
    <td>${situacao(s)}${s.automatica ? ' <span class="chip">3ª advertência</span>' : ''}</td>
    <td>${s.tipo === 'advertencia' && ativa ? `${advDe(s.user_id)} de 3` : '—'}</td><td>${esc(s.motivo || '')}<br><span class="vazio">${dataBR(s.created_at)}</span></td>
    <td>${!ativa ? '' : s.tipo === 'expulsao' && !dono ? '<span class="vazio">Só o Comando retira</span>'
      : `<button class="btn sec mini" type="button" data-retirar-sancao="${s.id}">${s.tipo === 'expulsao' ? 'Retirar exclusão' : 'Retirar advertência'}</button>`}</td></tr>`;
  const tabela = (l, ativa) => `<div class="tabela-box"><table><thead><tr><th>Jogador</th><th>Situação</th><th>Advertências</th><th>Motivo</th><th></th></tr></thead><tbody>${l.map((s) => linha(s, ativa)).join('')}</tbody></table></div>`;
  alvo.innerHTML = `<p class="vazio">1ª e 2ª advertência: o jogador fica sem comprar ingresso neste campo pelos dias que você escolher. Na 3ª advertência ele é excluído do campo pelo tempo que você definir, ou até você retirar. Só o Comando retira uma exclusão.</p>
    <form id="sc-form"><div class="campos-form">
      <label>Jogador<select id="sc-jogador"><option value="">Escolha quem já jogou aqui…</option>${unicos.map(([uid, nome]) => `<option value="${uid}">${esc(nome || 'Operador')}</option>`).join('')}</select></label>
      <label>Ou o e-mail do jogador<input type="email" id="sc-email" placeholder="email@exemplo.com"></label>
      <label>Tipo<select id="sc-tipo"><option value="advertencia">Advertência</option><option value="expulsao">Exclusão direta do campo</option></select></label>
      <label id="sc-dias-l">Dias sem poder comprar ingresso aqui<input type="number" id="sc-dias" min="0" max="3650" step="1" value="30"></label>
      <label id="sc-excl-l" hidden>Tempo de exclusão<select id="sc-excl"><option value="prazo">Por um número de dias</option><option value="indef">Até eu retirar</option></select></label>
      <label id="sc-excl-dias-l" hidden>Dias de exclusão<input type="number" id="sc-excl-dias" min="1" max="3650" step="1" value="90"></label></div>
      <p class="vazio" id="sc-conta"></p>
      <label>Motivo<input id="sc-motivo" maxlength="500" required placeholder="Ex.: não assumiu baixas e discutiu com a arbitragem"></label>
      <button class="btn" type="submit" id="sc-bt">Aplicar</button></form>
    <h3>Ativas</h3>
    ${ativas.length ? tabela(ativas, true) : '<p class="vazio">Nenhuma advertência ou exclusão ativa.</p>'}
    ${hist.length ? `<details><summary>Histórico (${hist.length})</summary>${tabela(hist, false)}</details>` : ''}`;
  const uidAtual = () => $('#sc-jogador').value || $('#sc-email').dataset.pessoaId || '';
  const ajustar = () => {
    const uid = uidAtual(), n = uid ? advDe(uid) : 0, tipo = $('#sc-tipo').value;
    const exclui = tipo === 'expulsao' || (tipo === 'advertencia' && n >= 2);
    $('#sc-dias-l').hidden = exclui;
    $('#sc-excl-l').hidden = !exclui; $('#sc-excl-dias-l').hidden = !exclui || $('#sc-excl').value !== 'prazo';
    $('#sc-conta').innerHTML = !uid ? '' : tipo === 'advertencia'
      ? (n >= 2 ? `<b>Esta será a 3ª advertência:</b> o jogador será excluído do campo. Defina o tempo de exclusão.` : `Este jogador tem ${n} de 3 advertências. Esta será a ${n + 1}ª.`)
      : `Este jogador tem ${n} de 3 advertências.`;
    $('#sc-bt').textContent = exclui ? 'Aplicar e excluir do campo' : 'Aplicar advertência';
  };
  ['#sc-jogador', '#sc-tipo', '#sc-excl', '#sc-email'].forEach((sel) => $(sel).addEventListener('change', ajustar));
  $('#sc-email').addEventListener('input', ajustar);
  ajustar();
  $('#sc-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      let uid = uidAtual();
      if (!uid && $('#sc-email').value.trim()) { const [u] = await q(sb.rpc('buscar_usuario_por_email', { p_email: $('#sc-email').value.trim() })); uid = u?.id; }
      if (!uid) return aviso('Escolha o jogador na lista ou busque pelo nome, e-mail ou #número.', true);
      const exclVisivel = !$('#sc-excl-l').hidden;
      const diasExcl = exclVisivel && $('#sc-excl').value === 'prazo' ? Math.max(1, parseInt($('#sc-excl-dias').value, 10) || 0) : null;
      const r = await q(sb.rpc('aplicar_sancao', { p_campo: campoId, p_user: uid, p_tipo: $('#sc-tipo').value, p_dias: +$('#sc-dias').value || 0,
        p_motivo: $('#sc-motivo').value, p_dias_exclusao: diasExcl }));
      const ate = r?.ate ? ' até ' + new Date(r.ate).toLocaleDateString('pt-BR') : ' até você retirar';
      aviso(r?.expulso ? ($('#sc-tipo').value === 'advertencia' ? `3ª advertência: jogador excluído do campo${ate}.` : `Exclusão aplicada${ate}.`) : `Advertência aplicada (${r?.advertencias || 1} de 3).`);
      sancoesDoCampo(campoId, perms);
    } catch (e) { falha(e); }
  });
  $$('[data-retirar-sancao]', alvo).forEach((b) => b.addEventListener('click', async () => {
    if (!b.dataset.certeza) { b.dataset.certeza = '1'; b.textContent = 'Confirmar'; return; }
    try { await q(sb.rpc('retirar_sancao', { p_id: b.dataset.retirarSancao })); aviso('Retirada.'); sancoesDoCampo(campoId, perms); } catch (e) { falha(e); }
  }));
}

/* ---------------- Cronagem do jogo ----------------
   Cada réplica cronada fica registrada no jogo: operador, classe, FPS, peso da BB, energia e se passou no limite. */
async function cronagemDoJogo(e) {
  const alvo = $('#cronagem-jogo'); if (!alvo) return;
  const [lista, inscritos] = await Promise.all([
    q(sb.from('cronagens').select('*').eq('evento_id', e.id).order('em', { ascending: false })),
    q(sb.rpc('operadores_do_jogo', { p_evento: e.id })).then((l) => l.map((o) => ({ ...o, participante_nome: o.nome }))).catch(() => []),
  ]);
  inscritos.forEach((i) => { i.participante_nome = (i.jogo_numero ? '#' + i.jogo_numero + ' · ' : '') + (i.participante_nome || 'Operador'); });
  inscritos.sort((a, b) => a.participante_nome.localeCompare(b.participante_nome));
  const lim = e.limites_fps || e.campo?.limites_fps || {};
  const bbs = (e.bbs_aceitas?.length ? e.bbs_aceitas : e.campo?.bbs_aceitas?.length ? e.campo.bbs_aceitas : PESOS_BB).map(Number);
  const cronados = new Set(lista.filter((c) => c.aprovado && c.ingresso_id).map((c) => c.ingresso_id));
  const faltam = inscritos.filter((i) => !cronados.has(i.id));
  alvo.innerHTML = `<div class="stats"><div class="stat"><b>${inscritos.length - faltam.length} / ${inscritos.length}</b><span>Operadores com réplica aprovada</span></div>
      <div class="stat"><b>${lista.length}</b><span>Medições registradas</span></div><div class="stat"><b>${lista.filter((c) => !c.aprovado).length}</b><span>Reprovadas</span></div></div>
    ${faltam.length && inscritos.length ? `<p class="vazio">Faltam cronar: ${faltam.slice(0, 30).map((i) => esc(i.participante_nome || 'Sem nome')).join(', ')}${faltam.length > 30 ? '…' : ''}</p>` : inscritos.length ? '<p><span class="chip ok">Todas as réplicas cronadas</span></p>' : ''}
    <form id="cr-form"><div class="campos-form">
      <label>Operador<select id="cr-op" required><option value="">Escolha…</option>${inscritos.map((i) => `<option value="${i.id}">${esc(i.participante_nome || 'Sem nome')}${cronados.has(i.id) ? ' ✓' : ''}</option>`).join('')}</select></label>
      <label>Classe da réplica<select id="cr-classe">${CLASSES_FPS.map((k) => `<option value="${k.k}"${k.k === 'aeg' ? ' selected' : ''}>${k.rot}${lim[k.k] ? ' · até ' + numBR(lim[k.k]) + ' FPS' : ''}</option>`).join('')}</select></label>
      <label>Réplica (opcional)<input id="cr-rep" maxlength="120" placeholder="Ex.: M4 elétrica"></label>
      <label>FPS medido<input type="number" id="cr-fps" min="50" max="1000" step="1" inputmode="numeric" required placeholder="Ex.: 380"></label>
      <label>BB usada<select id="cr-bb">${bbs.map((g) => `<option value="${g}"${g === 0.2 ? ' selected' : ''}>${pesoTxt(g)}</option>`).join('')}</select></label></div>
      <p class="pix" id="cr-res">Preencha o FPS para ver a energia e se passa no limite.</p>
      <button class="btn" type="submit">Registrar cronagem</button></form>
    ${lista.length ? `<div class="tabela-box"><table><thead><tr><th>Operador</th><th>Réplica</th><th>Medição</th><th>Resultado</th><th></th></tr></thead><tbody>${lista.map((c) => `<tr>
      <td><b>${esc(c.operador)}</b><br><span class="vazio">${new Date(c.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span></td>
      <td>${esc(CLASSES_FPS.find((k) => k.k === c.classe)?.rot || c.classe)}${c.replica ? '<br><span class="vazio">' + esc(c.replica) + '</span>' : ''}</td>
      <td>${numBR(c.fps)} FPS · ${pesoTxt(Number(c.bb))}<br><span class="vazio">${numBR(Number(c.joules), 2)} J</span></td>
      <td>${c.aprovado ? '<span class="chip ok">Aprovada</span>' : '<span class="chip vermelho">Acima do limite</span>'}</td>
      <td><button class="btn sec mini" type="button" data-apagar-cron="${c.id}">Apagar</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhuma réplica cronada ainda.</p>'}`;
  const calc = () => {
    const fps = Number($('#cr-fps').value), g = Number($('#cr-bb').value), k = $('#cr-classe').value, limite = Number(lim[k]) || null;
    if (!(fps > 0)) { $('#cr-res').textContent = 'Preencha o FPS para ver a energia e se passa no limite.'; return null; }
    const j = joules(fps, g), jLim = limite ? joules(limite, 0.20) : null, ok = jLim == null || j <= jLim + 1e-9;
    $('#cr-res').innerHTML = `<b>${numBR(j, 2)} J</b> (equivale a ${numBR(fpsDe(j, 0.20))} FPS com 0,20 g). ${jLim == null ? 'Sem limite informado para esta classe.' : ok ? `<span class="chip ok">Passa</span> Limite ${numBR(limite)} FPS com 0,20 g (${numBR(jLim, 2)} J).` : `<span class="chip vermelho">Acima do limite</span> Limite ${numBR(limite)} FPS com 0,20 g (${numBR(jLim, 2)} J).`}`;
    return { fps, g, k, j, limite, ok };
  };
  ['#cr-fps', '#cr-bb', '#cr-classe'].forEach((s) => $(s).addEventListener('input', calc));
  $('#cr-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const r = calc(); if (!r) return;
    const op = inscritos.find((i) => i.id === $('#cr-op').value);
    try {
      await q(sb.from('cronagens').insert({ evento_id: e.id, ingresso_id: op?.id || null, operador: op?.participante_nome || 'Operador', classe: r.k, replica: $('#cr-rep').value.trim() || null,
        fps: Math.round(r.fps), bb: r.g, joules: Math.round(r.j * 1000) / 1000, limite_fps: r.limite, aprovado: r.ok }));
      aviso(r.ok ? 'Cronagem registrada: aprovada.' : 'Cronagem registrada: acima do limite.', !r.ok);
      cronagemDoJogo(e);
    } catch (err) { falha(err); }
  });
  $$('[data-apagar-cron]', alvo).forEach((b) => b.addEventListener('click', async () => {
    if (!b.dataset.certeza) { b.dataset.certeza = '1'; b.textContent = 'Confirmar'; return; }
    try { await q(sb.from('cronagens').delete().eq('id', b.dataset.apagarCron)); cronagemDoJogo(e); } catch (err) { falha(err); }
  }));
}
