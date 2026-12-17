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
  lupa: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  filtro: '<path d="M4 6.5h16M7 12h10M10 17.5h4"/>',
});

// Tela de acesso no app: logo grande no alto, login no meio e Área Restrita embaixo
function vestirApp(tela) {
  if (!MODO_APP || tela.classList.contains('acesso-app')) return;
  tela.classList.add('acesso-app');
  const form = tela.querySelector('.acesso-form'), caixa = tela.querySelector('.caixa.estreita');
  form.insertAdjacentHTML('afterbegin', `<img class="app-logo" src="${RAIZ}assets/logo-360.webp" alt="Airsoft Base Brasil" width="168" height="168">`);
  const cad = [...caixa.querySelectorAll('p')].find((p) => p.querySelector('a[href="#/cadastro"], a[href="/cadastro"]'));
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

// O app é o resumo do site: só o que se usa no dia a dia. Configurações ficam no site completo.
function menusDoApp(menus) {
  // O que fica no menu do app (o resto continua no site completo). null = a aba inteira.
  const fica = {
    site: ['#/', '#/eventos', '#/campos', '#/ingressos', '#/alugueis', '#/lojas', '#/hall'],
    lojista: ['#/minha-loja', '#/lojas'],
    equipe: ['#/', '#/painel/chamados', '#/painel/seguranca'],
    admin: ['#/', '#/painel/comandos', '#/painel/equipes-campos', '#/painel/campos', '#/painel/jogos', '#/painel/lojistas', '#/painel/plataforma', '#/painel/seguranca'],
    suporte: null,
  };
  // Grupos com submenu que ficam no app: campos e próximos jogos da equipe; cadastro e acessos do Admin
  const gruposFicam = { site: ['Aluguéis'], equipe: ['Meu campo', 'Campos', 'Próximos jogos'], admin: ['Cadastro e acessos'] };
  const extra = {
    site: user && !ehAdmin() ? [{ ic: 'operador', rot: 'Minha carreira', href: '#/operador' }, { ic: 'sino', rot: 'Avisos', href: '#/avisos' }, { ic: 'usuarios', rot: 'Meus dependentes', href: '#/dependentes' }] : [],
  };
  return menus.map((m) => {
    if (fica[m.id] === null) return m;
    const lista = m.itens.filter((i) => i.titulo || (i.sub ? (gruposFicam[m.id] || []).includes(i.rot) : (fica[m.id] || []).includes(i.href)));
    // Títulos de grupo sem nenhum item embaixo saem
    const itens = lista.filter((i, k) => !i.titulo || (lista[k + 1] && !lista[k + 1].titulo));
    return { ...m, itens: [...itens, ...(extra[m.id] || [])] };
  });
}

// Moldura do app: barra do topo com título, menu lateral com perfil e barra de atalhos embaixo
const ATALHOS_APP = {
  site: [['inicio', 'Início', '#/'], ['evento', 'Jogos', '#/eventos'], ['ingresso', 'Ingressos', '#/ingressos'], ['operador', 'Central', '#/operador']],
  siteAdmin: [['inicio', 'Início', '#/'], ['evento', 'Jogos', '#/eventos'], ['campo', 'Campos', '#/campos'], ['painel', 'Admin', 'admin/#/']],
  equipe: [['painel', 'Painel', '#/'], ['comunidade', 'Suporte', '#/painel/chamados'], ['operador', 'Jogador', '../#/']],
  admin: [['painel', 'Painel', '#/'], ['usuarios', 'Usuários', '#/painel/usuarios'], ['org', 'Comandos', '#/painel/comandos'], ['comunidade', 'Suporte', '#/painel/suporte']],
  suporte: [['painel', 'Início', '#/'], ['comunidade', 'Chamados', '#/painel/chamados', 'chamados'], ['usuarios', 'Menores', '#/painel/menores', 'menores'], ['moderacao', 'Moderação', '#/painel/moderacao', 'moderacao']],
};
const atalhosDoApp = () => {
  if (AREA === 'admin' && typeof ehSuporte === 'function' && ehSuporte()) return ATALHOS_APP.suporte.filter((a) => !a[3] || podeSup(a[3]));
  if (AREA === 'site' && user && ehAdmin()) return ATALHOS_APP.siteAdmin;
  if (AREA === 'site' && ehLojista) return [...ATALHOS_APP.site.slice(0, 3), ['comercial', 'Minha loja', '#/minha-loja']];
  return ATALHOS_APP[AREA] || ATALHOS_APP.site;
};
function tituloApp() {
  const el = $('#app-titulo'); if (!el) return;
  let t = document.title.replace(/^TESTE · /, '');
  const padrao = AREA === 'site' ? 'Início' : AREA === 'admin' ? (typeof ehSuporte === 'function' && ehSuporte() ? 'Suporte' : 'Admin Master') : 'Painel';
  t = t === TITULO_BASE || !t.endsWith(' · Airsoft Base Brasil') ? padrao : t.replace(' · Airsoft Base Brasil', '');
  if (t === 'Equipe' || t === 'Admin Master') t = padrao;
  // Telas sem título próprio na aba: usa o título da página (Meus ingressos, Jogos, Avisos…)
  const h1 = $('main h1')?.textContent.trim();
  const inicio = /^#?\/?$/.test(hashAtual().replace(/^#/, '')) || hashAtual() === '#/';
  if (t === padrao && h1 && !inicio && h1.length < 40) t = h1.charAt(0).toUpperCase() + h1.slice(1).toLowerCase();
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
    let espera = 0; new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(tituloApp, 150); }).observe(app, { childList: true });
  }
  tituloApp();
  $('#nav').innerHTML = `<span id="nuvem" class="nuvem"></span><a class="app-sino" href="${elo('site', '#/avisos')}" aria-label="Avisos">${ic('sino')}<i id="app-sino-n" hidden></i></a>`;
  atualizarNuvem(); contarSino().catch(() => {});
  // Barra de atalhos
  if (!$('#app-barra')) {
    document.body.insertAdjacentHTML('beforeend', '<nav id="app-barra" aria-label="Atalhos"></nav>');
  }
  const h = hashAtual() || '#/';
  const atalhos = atalhosDoApp();
  $('#app-barra').innerHTML = atalhos.map(([i, r, href]) => {
    const ativo = !href.startsWith('../') && !href.startsWith('admin/') && (h === href || (href !== '#/' && (h.startsWith(href + '/') || h.startsWith(href + '?'))));
    return `<a href="${href}" class="${ativo ? 'ativo' : ''}"${ativo ? ' aria-current="page"' : ''}>${ic(i)}<span>${r}</span></a>`;
  }).join('') + `<button type="button" id="app-mais">${ic('menu')}<span>Menu</span></button>`;
  $('#app-mais').addEventListener('click', () => $('#abrir-menu')?.click());
  // Menu lateral: quem está logado no alto, Sair embaixo
  const lat = $('#lateral');
  if (lat && !lat.querySelector('.app-perfil')) {
    const nome = (perfil?.nome || user.email || '').trim();
    lat.querySelector('.lt-quem')?.remove();
    lat.insertAdjacentHTML('afterbegin', `<div class="app-perfil"><i>${esc((nome[0] || '?').toUpperCase())}</i><span><b>${esc(nome.split(' ')[0] || 'Operador')}${perfil?.codigo ? `<small class="cod">#${perfil.codigo}</small>` : ''}</b><small>${esc(user.email || '')}</small></span></div>`);
    lat.insertAdjacentHTML('beforeend', `<a class="lt-item" href="${elo('site', '#/app')}">${ic('baixar')}<span>Compartilhar o app</span></a>
      <a class="lt-item" href="${RAIZ}?app=0#/" target="_blank" rel="noopener">${ic('painel')}<span>Site completo e configurações</span></a>
      <button type="button" class="lt-item app-sair">${ic('sair')}<span>Sair da conta</span></button>`);
    lat.querySelector('.app-sair').addEventListener('click', sairApp);
  }
}
async function sairApp() {
  await desligarPushDoAparelho();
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
    <div id="em-jogo"></div><div id="app-push"></div>
    ${prox ? `<a class="app-prox" href="#/ingressos"><span class="rotulo">// Seu próximo jogo</span><b>${esc(prox.evento.titulo)}</b>
      <span>${dataBR(prox.evento.data_inicio)} · ${esc(prox.evento.campo?.nome || '')}</span>
      <span class="app-prox-pe">${chipStatus(prox.status)}<em>${prox.status === 'pago' ? 'Abrir QR Code →' : 'Pagar agora →'}</em></span></a>` : ''}
    <div class="app-atalhos">${atalho('evento', 'Jogos', '#/eventos')}${atalho('campo', 'Campos', '#/campos')}${atalho('ingresso', 'Ingressos', '#/ingressos')}
      ${atalho('operador', 'Carreira', '#/operador')}${atalho('comercial', 'Lojas', '#/lojas')}${atalho('hall', 'Hall', '#/hall')}</div>
    <div class="linha"><h2>Próximos jogos</h2>${eventos.length ? '<a class="seta" href="#/eventos">Ver todos →</a>' : ''}</div>
    ${eventos.length ? `<div class="agenda-grade">${eventos.map(linhaEvento).join('')}</div>` : '<p class="vazio">Nenhum jogo aberto agora. Veja os campos e acompanhe a agenda.</p>'}
  </div>`;
  if (typeof cartaoPush === 'function') cartaoPush($('#app-push'));
  if (typeof cartaoEmJogo === 'function') cartaoEmJogo($('#em-jogo')).catch(() => {});
  if (typeof escolhaDeTimePendente === 'function') escolhaDeTimePendente().catch(() => {});
}

// Área de download: APP para iOS (guia para pôr na tela de início) e APP para Android (arquivo direto)
const APK_APP = 'assets/airsoft-base-brasil-1.apk';
async function baixarApp() {
  tituloPagina('Baixar o app');
  const ua = navigator.userAgent, ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const apk = await fetch(RAIZ + APK_APP, { method: 'HEAD' }).then((r) => r.ok && !/text\/html/.test(r.headers.get('content-type') || '')).catch(() => false);
  const endereco = location.origin + '/app';
  const apple = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 3.5c-1 .1-2.2.8-2.8 1.6-.6.7-1.100 1.800-.9 2.800 1.100.1 2.200-.6 2.800-1.400.7-.8 1-1.900.9-3z"/><path d="M16.6 12.6c0-2 1.600-3 1.700-3-1-1.400-2.400-1.600-2.900-1.600-1.200-.1-2.400.7-3 .7s-1.600-.7-2.600-.7C8.400 8 7 8.800 6.300 10.100c-1.500 2.600-.4 6.400 1 8.500.7 1 1.500 2.100 2.600 2.100 1 0 1.400-.7 2.700-.7s1.600.7 2.700.7c1.100 0 1.800-1 2.500-2 .8-1.100 1.100-2.200 1.100-2.300 0 0-2.200-.8-2.300-3.800z"/></svg>';
  const robo = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 16.500v-6a6.500 6.500 0 0 1 13 0v6z"/><path d="M7 4.500 8.500 6.800M17 4.500l-1.500 2.300M9.500 11.200h.01M14.500 11.200h.01M8 16.500v3M16 16.500v3"/></svg>';
  app.innerHTML = `<div class="app-baixar-pagina">
    <div class="app-baixar-topo"><img src="${RAIZ}assets/logo-360.webp" alt="Airsoft Base Brasil" width="120" height="120">
      <div><p class="rotulo">// Aplicativo oficial</p><h1>Baixe o app</h1>
      <p class="sub">Ingresso com QR Code, agenda dos jogos, avisos de vaga e a sua carreira de operador. Grátis e com os mesmos dados do site.</p></div></div>
    ${MODO_APP ? '<div class="caixa"><span class="chip ok">Instalado</span> Você já está usando o app. Mande o link abaixo para os amigos.</div>' : ''}
    <div class="app-lojas">
      <div class="caixa app-loja${ios ? ' sugerido' : ''}"><span class="app-loja-ic">${apple}</span><b>APP para iOS</b><small>iPhone e iPad</small>
        <button type="button" class="btn" id="ba-apple">Baixar o app</button><small class="vazio">Abre o guia de 2 toques no Safari</small></div>
      <div class="caixa app-loja${!ios ? ' sugerido' : ''}"><span class="app-loja-ic">${robo}</span><b>APP para Android</b><small>Samsung, Motorola, Xiaomi e outros</small>
        ${apk ? `<a class="btn" href="${RAIZ + APK_APP}" download="Airsoft Base Brasil.apk" id="ba-android">Baixar o app</a>` : '<button type="button" class="btn" id="ba-android">Baixar o app</button>'}
        <small class="vazio">${apk ? 'Na primeira vez, toque em "Permitir" para instalar' : 'Instala direto pelo Chrome'}</small></div>
    </div>
    <div class="caixa app-baixar app-compartilhar"><div class="app-qr" data-qr-app="${esc(endereco)}"></div>
      <div><h2>Está no computador?</h2><p class="vazio">Aponte a câmera do celular para o código, ou mande o link para a galera.</p>
      <div class="acoes"><button type="button" class="btn sec mini" id="ba-copiar">Copiar link</button><a class="btn sec mini" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Baixe o app da Airsoft Base Brasil: ' + endereco)}">Enviar no WhatsApp</a></div></div></div>
  </div>`;
  $$('[data-qr-app]').forEach((el) => { const qr = qrcode(0, 'M'); qr.addData(el.dataset.qrApp); qr.make(); el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); });
  $('#ba-copiar').addEventListener('click', () => navigator.clipboard?.writeText(endereco).then(() => aviso('Link copiado.')).catch(() => aviso(endereco)));
  $('#ba-apple').addEventListener('click', guiaApple);
  if (!apk) $('#ba-android').addEventListener('click', async () => {
    if (convitePwa) { convitePwa.prompt(); const r = await convitePwa.userChoice.catch(() => null); convitePwa = null; if (r?.outcome === 'accepted') aviso('App instalado. Procure o ícone junto com os outros apps.'); return; }
    abrirModal('<h2>Instalar no Android</h2><ol class="app-passos"><li><b>1</b><span><strong>Abra esta página no Chrome</strong></span></li><li><b>2</b><span><strong>Toque no menu ⋮</strong> no canto de cima</span></li><li><b>3</b><span><strong>Toque em "Instalar aplicativo"</strong> e confirme</span></li></ol>');
  });
}
// Guia na tela do iPhone: seta para o Compartilhar do Safari e os toques seguintes
function guiaApple() {
  const ipad = /ipad/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const safari = /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios|opios/i.test(navigator.userAgent);
  document.body.insertAdjacentHTML('beforeend', `<div class="guia-apple${ipad ? ' ipad' : ''}" role="dialog" aria-label="Instalar no iPhone"><div class="guia-caixa">
    <button type="button" class="popup-fechar" aria-label="Fechar">×</button>
    <img src="${RAIZ}assets/logo-360.webp" alt="" width="56" height="56"><h2>Instalar no iPhone</h2>
    ${safari ? '' : '<p class="guia-alerta">Abra este endereço no <b>Safari</b> para instalar.</p>'}
    <ol class="app-passos"><li><b>1</b><span><strong>Toque em Compartilhar</strong> (o quadrado com a seta para cima${ipad ? ', no alto' : ', na barra de baixo'})</span></li>
      <li><b>2</b><span><strong>Toque em "Adicionar à Tela de Início"</strong> (role a lista para baixo, se precisar)</span></li>
      <li><b>3</b><span><strong>Toque em Adicionar</strong>. O ícone aparece junto com os seus apps.</span></li></ol></div>
    <div class="guia-seta" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v16M6 13l6 6 6-6"/></svg></div></div>`);
  const g = $('.guia-apple'); const fechar = () => g.remove();
  g.querySelector('.popup-fechar').addEventListener('click', fechar);
  g.addEventListener('click', (ev) => { if (ev.target === g) fechar(); });
}

/* ---------------- Avisos no celular (Web Push) com som de ferrolho ---------------- */
const pushSuportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const somFerrolho = () => { try { const a = new Audio(RAIZ + 'assets/ferrolho.mp3'); a.volume = 0.9; a.play().catch(() => {}); navigator.vibrate?.([60, 40, 60, 40, 140]); } catch { /* sem som neste aparelho */ } };
function b64ParaBytes(b) { const p = '='.repeat((4 - (b.length % 4)) % 4); const s = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); }
async function gravarInscricao(sub) {
  const j = sub.toJSON();
  await q(sb.from('push_inscricoes').upsert({ user_id: user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, aparelho: navigator.userAgent.slice(0, 160) }, { onConflict: 'endpoint' }));
}
async function ativarPush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { aviso('Os avisos ficaram bloqueados. Para liberar: configurações do celular > Notificações > Airsoft Base Brasil.', true); return false; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { data, error } = await sb.functions.invoke('push', { body: { acao: 'chave' } });
    if (error || !data?.chave) throw new Error('Não foi possível ligar os avisos agora. Tente de novo.');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ParaBytes(data.chave) });
  }
  await gravarInscricao(sub);
  somFerrolho();
  sb.functions.invoke('push', { body: { acao: 'testar' } }).catch(() => {});
  return true;
}
async function desligarPushDoAparelho() {
  try {
    if (!pushSuportado() || !user) return;
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) return;
    await sb.from('push_inscricoes').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  } catch { /* segue saindo da conta */ }
}
// Quadro "Ativar avisos no celular" (início do app e central de avisos)
async function cartaoPush(el) {
  if (!el || !user) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!pushSuportado()) {
    if (ios && !MODO_APP) el.innerHTML = `<div class="caixa app-push"><span class="app-push-ic">${ic('sino')}</span><div><b>Avisos no iPhone</b><p>Instale o app na tela de início para receber vaga liberada e lembrete do jogo.</p></div><a class="btn mini" href="#/app">Baixar o app</a></div>`;
    return;
  }
  const sub = Notification.permission === 'granted' ? await navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).catch(() => null) : null;
  if (sub) { gravarInscricao(sub).catch(() => {}); el.innerHTML = ''; return; }
  if (Notification.permission === 'denied') {
    el.innerHTML = `<div class="caixa app-push"><span class="app-push-ic">${ic('sino')}</span><div><b>Avisos bloqueados</b><p>Libere em: configurações do celular > Notificações > Airsoft Base Brasil.</p></div></div>`;
    return;
  }
  el.innerHTML = `<div class="caixa app-push"><span class="app-push-ic">${ic('sino')}</span><div><b>Ative os avisos no celular</b><p>Vaga liberada, jogo de amanhã e pagamento confirmado, com som de ferrolho.</p></div><button type="button" class="btn mini" id="push-ativar">Ativar</button></div>`;
  const bt = $('#push-ativar', el);
  bt.addEventListener('click', async () => {
    bt.disabled = true;
    try { if (await ativarPush()) { el.innerHTML = `<div class="caixa app-push ok"><span class="app-push-ic">${ic('sino')}</span><div><b>Avisos ligados</b><p>Em instantes chega um aviso de teste neste aparelho.</p></div></div>`; } else bt.disabled = false; }
    catch (e) { falha(e); bt.disabled = false; }
  });
}
// App aberto: o aviso chega com som de ferrolho e aparece na tela
navigator.serviceWorker?.addEventListener('message', (ev) => {
  if (ev.data?.tipo !== 'push') return;
  somFerrolho(); aviso(ev.data.titulo || 'Novo aviso');
  if (typeof contarSino === 'function') contarSino().catch(() => {});
  if (typeof contarAvisos === 'function') contarAvisos().catch(() => {});
});

/* Celular: toda tabela vira cartões (nenhuma coluna cortada para o lado), no site e nos apps */
let agendouCartoes = false;
function tabelasEmCartoes() {
  agendouCartoes = false;
  document.querySelectorAll('main table:not(.cartoes-celular):not(.sumula):not(.manter-tabela)').forEach((t) => {
    const rot = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    if (!rot.length) return;
    t.classList.add('cartoes-celular');
    t.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => { if (!td.dataset.rot && rot[i]) td.dataset.rot = rot[i]; }));
  });
  // linhas novas em tabelas já convertidas
  document.querySelectorAll('main table.cartoes-celular').forEach((t) => {
    const rot = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    t.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => { if (!td.dataset.rot && rot[i]) td.dataset.rot = rot[i]; }));
  });
}
new MutationObserver(() => { if (!agendouCartoes) { agendouCartoes = true; requestAnimationFrame(tabelasEmCartoes); } })
  .observe(document.querySelector('main') || document.body, { childList: true, subtree: true });

/* iPhone: data vazia mostra "dd/mm/aaaa" (o Safari deixa o campo em branco) */
if (window.CSS && CSS.supports('-webkit-touch-callout', 'none') && !/Chrome\//.test(navigator.userAgent)) {
  document.documentElement.classList.add('ios');
  const marcarDatas = () => document.querySelectorAll('input[type=date]').forEach((i) => i.classList.toggle('vazio', !i.value));
  new MutationObserver(marcarDatas).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('input', (ev) => { if (ev.target.type === 'date') ev.target.classList.toggle('vazio', !ev.target.value); }, true);
  document.addEventListener('change', (ev) => { if (ev.target.type === 'date') ev.target.classList.toggle('vazio', !ev.target.value); }, true);
  marcarDatas();
}
