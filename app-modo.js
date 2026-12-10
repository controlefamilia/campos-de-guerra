/* Modo aplicativo: o mesmo sistema (mesmo banco, mesmas telas), vestido de app.
   Liga sozinho quando o site é aberto pelo ícone instalado (Android, iPhone ou computador)
   ou pelo endereço com ?app=1 (para testar no navegador; ?app=0 desliga). */
const MODO_APP = (() => {
  try {
    const p = new URLSearchParams(location.search);
    if (p.has('app')) sessionStorage.setItem('modo-app', p.get('app') === '0' ? '0' : '1');
    const s = sessionStorage.getItem('modo-app');
    if (s) return s === '1';
  } catch { /* sem armazenamento: decide só pelo modo de abertura */ }
  return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches
    || navigator.standalone === true || document.referrer.startsWith('android-app://');
})();
if (MODO_APP) document.body.classList.add('modo-app');

Object.assign(ICONES, {
  sino: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  sair: '<path d="M14 4.5h4.5v15H14"/><path d="M10 8l-4 4 4 4M6 12h9.5"/>',
  baixar: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M5 19.5h14"/>',
  mais: '<circle cx="5.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18.5" cy="12" r="1.4"/>',
});

// Tela de acesso no app: logo grande no alto, login no meio e Área Restrita embaixo
function vestirApp(tela) {
  if (!MODO_APP || tela.classList.contains('acesso-app')) return;
  tela.classList.add('acesso-app');
  const form = tela.querySelector('.acesso-form'), caixa = tela.querySelector('.caixa.estreita');
  form.insertAdjacentHTML('afterbegin', `<img class="app-logo" src="${RAIZ}assets/logo-360.webp" alt="Airsoft Base Brasil" width="168" height="168">`);
  const cad = [...caixa.querySelectorAll('p')].find((p) => p.querySelector('a[href="#/cadastro"]'));
  if (cad) cad.outerHTML = '<div class="app-ou"><span>ou</span></div><a class="btn sec" href="#/cadastro">Criar conta de operador</a>';
  const rodape = AREA === 'site'
    ? `<a class="app-restrita" href="equipe/#/entrar">${ic('seguranca')}<span>Área Restrita<small>Comando · Equipe · Lojista · Admin</small></span></a>`
    : `<a class="app-restrita" href="../#/entrar">${ic('operador')}<span>Login do operador<small>Voltar para a área do jogador</small></span></a>`;
  form.insertAdjacentHTML('beforeend', rodape);
}

// No app, quem não entrou vê o login (fora as telas públicas que chegam por link)
const LIVRES_APP = /^\/(entrar|cadastro|recuperar|termos|uso|privacidade|cancelamento|app|evento\/|campo\/|pagar\/|convite\/)/;
function portaApp(caminho) {
  if (!MODO_APP || AREA !== 'site' || user || LIVRES_APP.test(caminho)) return false;
  if (caminho !== '/') sessionStorage.setItem('voltar', '#' + caminho);
  entrar();
  return true;
}

// Moldura do app: barra do topo com título, menu lateral com perfil e barra de atalhos embaixo
const ATALHOS_APP = {
  site: [['inicio', 'Início', '#/'], ['evento', 'Jogos', '#/eventos'], ['ingresso', 'Ingressos', '#/ingressos'], ['operador', 'Central', '#/operador']],
  equipe: [['painel', 'Painel', '#/'], ['comunidade', 'Suporte', '#/painel/chamados'], ['operador', 'Jogador', '../#/']],
  admin: [['painel', 'Painel', '#/'], ['usuarios', 'Usuários', '#/painel/usuarios'], ['financeiro', 'Recebimentos', '#/painel/recebimentos'], ['operador', 'Jogador', '../#/']],
};
function tituloApp() {
  const el = $('#app-titulo'); if (!el) return;
  let t = document.title.replace(/^TESTE · /, '');
  const padrao = AREA === 'site' ? 'Início' : AREA === 'admin' ? 'Admin Master' : 'Painel';
  t = t === TITULO_BASE || !t.endsWith(' · Airsoft Base Brasil') ? padrao : t.replace(' · Airsoft Base Brasil', '');
  if (t === 'Equipe' || t === 'Admin Master') t = padrao;
  el.textContent = t;
}
async function contarSino() {
  const n = $('#app-sino-n'); if (!n || !user) return;
  const { count } = await sb.from('notificacoes').select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('lida_em', null);
  n.hidden = !count; n.textContent = count > 99 ? '99+' : String(count || '');
}
function renderApp() {
  if (!MODO_APP) return;
  document.body.classList.toggle('app-fora', !user);
  if (!user) return;
  if (!$('#app-titulo')) {
    $('.topo .marca')?.insertAdjacentHTML('afterend', '<b id="app-titulo"></b>');
    const t = document.querySelector('title');
    if (t) new MutationObserver(tituloApp).observe(t, { childList: true });
  }
  tituloApp();
  $('#nav').innerHTML = `<span id="nuvem" class="nuvem"></span><a class="app-sino" href="${elo('site', '#/avisos')}" aria-label="Avisos">${ic('sino')}<i id="app-sino-n" hidden></i></a>`;
  atualizarNuvem(); contarSino().catch(() => {});
  // Barra de atalhos
  if (!$('#app-barra')) {
    document.body.insertAdjacentHTML('beforeend', '<nav id="app-barra" aria-label="Atalhos"></nav>');
  }
  const h = location.hash || '#/';
  const atalhos = ATALHOS_APP[AREA] || ATALHOS_APP.site;
  $('#app-barra').innerHTML = atalhos.map(([i, r, href]) => {
    const ativo = !href.startsWith('../') && (h === href || (href !== '#/' && h.startsWith(href + '/')));
    return `<a href="${href}" class="${ativo ? 'ativo' : ''}"${ativo ? ' aria-current="page"' : ''}>${ic(i)}<span>${r}</span></a>`;
  }).join('') + `<button type="button" id="app-mais">${ic('menu')}<span>Menu</span></button>`;
  $('#app-mais').addEventListener('click', () => $('#abrir-menu')?.click());
  // Menu lateral: quem está logado no alto, Sair embaixo
  const lat = $('#lateral');
  if (lat && !lat.querySelector('.app-perfil')) {
    const nome = (perfil?.nome || user.email || '').trim();
    lat.querySelector('.lt-quem')?.remove();
    lat.insertAdjacentHTML('afterbegin', `<div class="app-perfil"><i>${esc((nome[0] || '?').toUpperCase())}</i><span><b>${esc(nome.split(' ')[0] || 'Operador')}</b><small>${esc(user.email || '')}</small></span></div>`);
    lat.insertAdjacentHTML('beforeend', `<a class="lt-item" href="${elo('site', '#/app')}">${ic('baixar')}<span>Compartilhar o app</span></a>
      <a class="lt-item" href="${elo('site', '#/senha')}">${ic('seguranca')}<span>Trocar senha</span></a>
      <button type="button" class="lt-item app-sair">${ic('sair')}<span>Sair da conta</span></button>`);
    lat.querySelector('.app-sair').addEventListener('click', sairApp);
  }
}
async function sairApp() {
  navigator.serviceWorker?.controller?.postMessage('limpar');
  Object.keys(localStorage).filter((k) => k.startsWith('cdb-cache:mapas:')).forEach((k) => localStorage.removeItem(k));
  await sb.auth.signOut();
  location.href = (AREA === 'site' ? '' : '../') + '#/entrar';
  if (AREA === 'site') { await carregarSessao(); rotear(); }
}

// Início do app: direto ao que o operador usa
async function inicioApp() {
  tituloPagina('Início');
  await carregarPrecos();
  const agora = new Date().toISOString();
  const [eventos, meus] = await Promise.all([
    q(sb.from('vitrine_eventos').select('*').eq('status', 'publicado').gte('data_inicio', agora).order('data_inicio').limit(5)),
    q(sb.from('ingressos').select('id, status, evento:eventos!inner(id, titulo, data_inicio, campo:campos(nome))').or(`cliente_id.eq.${user.id},comprador_id.eq.${user.id}`)
      .in('status', ['pago', 'aguardando_pagamento']).gte('evento.data_inicio', agora).limit(20)).catch(() => []),
  ]);
  const prox = meus.sort((a, b) => new Date(a.evento.data_inicio) - new Date(b.evento.data_inicio))[0];
  const nome = (perfil?.nome || '').trim().split(' ')[0] || 'operador';
  const atalho = (i, r, href) => `<a href="${href}">${ic(i)}<span>${r}</span></a>`;
  app.innerHTML = `<div class="app-inicio">
    <div class="app-ola"><p class="rotulo">// Bem-vindo de volta</p><h1>Olá, ${esc(nome)}</h1></div>
    <div id="app-push"></div>
    ${prox ? `<a class="app-prox" href="#/ingressos"><span class="rotulo">// Seu próximo jogo</span><b>${esc(prox.evento.titulo)}</b>
      <span>${dataBR(prox.evento.data_inicio)} · ${esc(prox.evento.campo?.nome || '')}</span>
      <span class="app-prox-pe">${chipStatus(prox.status)}<em>${prox.status === 'pago' ? 'Abrir QR Code →' : 'Pagar agora →'}</em></span></a>` : ''}
    <div class="app-atalhos">${atalho('evento', 'Jogos', '#/eventos')}${atalho('campo', 'Campos', '#/campos')}${atalho('ingresso', 'Ingressos', '#/ingressos')}
      ${atalho('operador', 'Carreira', '#/operador')}${atalho('comercial', 'Lojas', '#/lojas')}${atalho('hall', 'Hall', '#/hall')}</div>
    <div class="linha"><h2>Próximos jogos</h2>${eventos.length ? '<a class="seta" href="#/eventos">Ver todos →</a>' : ''}</div>
    ${eventos.length ? `<div class="agenda-grade">${eventos.map(linhaEvento).join('')}</div>` : '<p class="vazio">Nenhum jogo aberto agora. Veja os campos e acompanhe a agenda.</p>'}
  </div>`;
  if (typeof cartaoPush === 'function') cartaoPush($('#app-push'));
}

// Página para baixar o app: Android instala com um toque; iPhone ganha o passo a passo
async function baixarApp() {
  tituloPagina('Baixar o app');
  const ua = navigator.userAgent, ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /android/i.test(ua);
  const apk = await fetch('assets/airsoft-base-brasil.apk', { method: 'HEAD' }).then((r) => r.ok && !/text\/html/.test(r.headers.get('content-type') || '')).catch(() => false);
  const endereco = location.origin + '/#/app';
  const passo = (n, t, d) => `<li><b>${n}</b><span><strong>${t}</strong>${d}</span></li>`;
  const blocoAndroid = `<div class="caixa app-baixar"><p class="rotulo">// Android</p><h2>Instale com um toque</h2>
      <div class="acoes"><button type="button" class="btn" id="ba-instalar"${convitePwa ? '' : ' hidden'}>${ic('baixar')} Instalar o app</button>
      ${apk ? `<a class="btn sec" href="assets/airsoft-base-brasil.apk" download>${ic('baixar')} Baixar arquivo APK</a>` : ''}</div>
      <ol class="app-passos">${passo(1, 'Abra este endereço no Chrome', '')}${passo(2, 'Toque em "Instalar o app"', ' ou, no menu ⋮ do Chrome, em "Instalar aplicativo".')}${passo(3, 'Pronto', ' O ícone aparece junto com os outros apps do celular.')}</ol></div>`;
  const blocoIos = `<div class="caixa app-baixar"><p class="rotulo">// iPhone</p><h2>Coloque na tela de início</h2>
      <ol class="app-passos">${passo(1, 'Abra este endereço no Safari', '')}${passo(2, 'Toque em Compartilhar', ' (o quadrado com a seta para cima, na barra de baixo).')}
        ${passo(3, 'Toque em "Adicionar à Tela de Início"', ' e depois em Adicionar.')}${passo(4, 'Pronto', ' O app abre em tela cheia, pelo ícone, como qualquer outro.')}</ol></div>`;
  app.innerHTML = `<div class="app-baixar-pagina">
    <div class="app-baixar-topo"><img src="assets/logo-360.webp" alt="Airsoft Base Brasil" width="120" height="120">
      <div><p class="rotulo">// Aplicativo oficial</p><h1>Airsoft Base Brasil no celular</h1>
      <p class="sub">Ingresso com QR Code, agenda dos jogos, avisos de vaga e a sua carreira de operador. Grátis, sem loja e sem ocupar espaço.</p></div></div>
    ${MODO_APP ? '<div class="caixa"><span class="chip ok">Instalado</span> Você já está usando o app. Mande o link abaixo para os amigos.</div>' : ''}
    ${ios ? blocoIos + blocoAndroid : blocoAndroid + blocoIos}
    <div class="caixa app-baixar app-compartilhar"><div class="app-qr" data-qr-app="${esc(endereco)}"></div>
      <div><h2>Mande para a galera</h2><p class="vazio">Aponte a câmera do celular para o código ou envie o link.</p>
      <div class="acoes"><button type="button" class="btn sec mini" id="ba-copiar">Copiar link</button><a class="btn sec mini" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Baixe o app da Airsoft Base Brasil: ' + endereco)}">Enviar no WhatsApp</a></div></div></div>
  </div>`;
  $$('[data-qr-app]').forEach((el) => { const qr = qrcode(0, 'M'); qr.addData(el.dataset.qrApp); qr.make(); el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); });
  $('#ba-copiar').addEventListener('click', () => navigator.clipboard?.writeText(endereco).then(() => aviso('Link copiado.')).catch(() => aviso(endereco)));
  $('#ba-instalar')?.addEventListener('click', async () => { if (!convitePwa) return; convitePwa.prompt(); const r = await convitePwa.userChoice.catch(() => null); convitePwa = null; if (r?.outcome === 'accepted') aviso('App instalado. Procure o ícone na tela do celular.'); });
  if (android && !convitePwa) window.addEventListener('beforeinstallprompt', () => { const b = $('#ba-instalar'); if (b) b.hidden = false; }, { once: true });
}
