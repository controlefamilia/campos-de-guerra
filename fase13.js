// Etapa 3: marketing. Códigos das ferramentas definidos pelo Admin Master; as ferramentas só ligam com o aceite de cookies.

const MKT_FERRAMENTAS = [
  { k: 'meta_pixel', rot: 'Pixel da Meta (Facebook e Instagram)', ex: '123456789012345', ajuda: 'Gerenciador de Eventos da Meta → Fontes de dados → ID do pixel (só números).' },
  { k: 'ga4', rot: 'Google Analytics 4', ex: 'G-ABC123XYZ9', ajuda: 'Analytics → Administrador → Fluxos de dados → ID da métrica (começa com G-).' },
  { k: 'gtm', rot: 'Google Tag Manager', ex: 'GTM-ABC1234', ajuda: 'Tag Manager → ID do contêiner (começa com GTM-). Use só se você já organiza suas tags lá.' },
  { k: 'google_ads', rot: 'Google Ads', ex: 'AW-123456789', ajuda: 'Google Ads → Metas → Conversões → Tag → ID da conversão (começa com AW-).' },
  { k: 'google_ads_rotulo_compra', rot: 'Google Ads: rótulo da conversão de compra', ex: 'AbC1dEfGhIjK', ajuda: 'O rótulo que vem depois da barra em send_to (AW-123/rotulo). Opcional.' },
  { k: 'tiktok_pixel', rot: 'Pixel do TikTok', ex: 'C1ABCD2EFGH3IJ4KLMN5', ajuda: 'TikTok Ads → Ferramentas → Eventos → código do pixel.' },
];
const MKT = { config: null, ligado: false };

/* ---------------- Consentimento ---------------- */

function consentimento() { try { return localStorage.getItem('cb_consent') || ''; } catch { return ''; } }
function salvarConsentimento(v) { try { localStorage.setItem('cb_consent', v); localStorage.setItem('cb_aviso_cookies', '1'); } catch { /* sem armazenamento */ } }
const temMarketing = (c) => !!c && MKT_FERRAMENTAS.some((f) => f.k !== 'google_ads_rotulo_compra' && c[f.k]);

async function carregarMarketing() {
  if (AREA !== 'site') return;
  try {
    MKT.config = await q(sb.from('config_marketing').select('*').eq('id', 1).maybeSingle());
    guardarCache('marketing', MKT.config);
  } catch { MKT.config = lerCache('marketing'); }
  if (!temMarketing(MKT.config)) return;
  const escolha = consentimento();
  if (escolha === 'tudo') ligarFerramentas();
  else if (!escolha) avisoConsentimento();
}

function avisoConsentimento() {
  $('.cookies')?.remove();
  const barra = document.createElement('div');
  barra.className = 'cookies'; barra.setAttribute('role', 'region'); barra.setAttribute('aria-label', 'Escolha de cookies');
  barra.innerHTML = `<p>Usamos armazenamento essencial para manter o seu login. Com a sua permissão, também usamos ferramentas de medição e anúncios (Meta, Google e TikTok) para entender o uso do site e mostrar jogos de airsoft para quem se interessa. <a href="#/privacidade">Saiba mais</a></p>
    <div class="acoes"><button class="btn sec mini" type="button" data-cons="essencial">Só os essenciais</button><button class="btn mini" type="button" data-cons="tudo">Aceitar todos</button></div>`;
  $$('[data-cons]', barra).forEach((b) => b.addEventListener('click', () => {
    salvarConsentimento(b.dataset.cons); barra.remove();
    if (b.dataset.cons === 'tudo') ligarFerramentas();
  }));
  document.body.appendChild(barra);
}

/* ---------------- Ferramentas ---------------- */

function carregarScript(src) {
  const s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s);
}
function ligarFerramentas() {
  const c = MKT.config; if (MKT.ligado || !temMarketing(c)) return;
  MKT.ligado = true;
  window.dataLayer = window.dataLayer || [];
  if (c.ga4 || c.google_ads) {
    window.gtag = function () { window.dataLayer.push(arguments); };
    gtag('js', new Date());
    if (c.ga4) gtag('config', c.ga4, { send_page_view: false });
    if (c.google_ads) gtag('config', c.google_ads);
    carregarScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(c.ga4 || c.google_ads));
  }
  if (c.gtm) {
    window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    carregarScript('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(c.gtm));
  }
  if (c.meta_pixel) {
    const f = window.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
    if (!window._fbq) window._fbq = f;
    f.push = f; f.loaded = true; f.version = '2.0'; f.queue = [];
    fbq('init', c.meta_pixel);
    carregarScript('https://connect.facebook.net/en_US/fbevents.js');
  }
  if (c.tiktok_pixel) {
    // Mesmo preparo do código oficial do TikTok, sem script embutido na página
    window.TiktokAnalyticsObject = 'ttq';
    const t = window.ttq = window.ttq || [];
    t.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
    t.setAndDefer = (o, m) => { o[m] = function () { o.push([m].concat(Array.prototype.slice.call(arguments, 0))); }; };
    t.methods.forEach((m) => t.setAndDefer(t, m));
    t.instance = (id) => { const e = t._i[id] || []; t.methods.forEach((m) => t.setAndDefer(e, m)); return e; };
    const url = 'https://analytics.tiktok.com/i18n/pixel/events.js', id = c.tiktok_pixel;
    t._i = t._i || {}; t._i[id] = []; t._i[id]._u = url; t._t = t._t || {}; t._t[id] = Date.now(); t._o = t._o || {}; t._o[id] = {};
    carregarScript(url + '?sdkid=' + encodeURIComponent(id) + '&lib=ttq');
  }
  rastrearPagina();
}

/* ---------------- Eventos medidos ---------------- */

// nome: pagina | ver_evento | iniciar_compra | reservar | cadastro | ver_produto | clique_loja
const MKT_NOMES = {
  interessado: { ga: 'generate_lead', meta: 'Lead', tt: 'SubmitForm' },
  ver_evento: { ga: 'view_item', meta: 'ViewContent', tt: 'ViewContent' },
  iniciar_compra: { ga: 'begin_checkout', meta: 'InitiateCheckout', tt: 'InitiateCheckout' },
  reservar: { ga: 'purchase', meta: 'Purchase', tt: 'CompletePayment' },
  cadastro: { ga: 'sign_up', meta: 'CompleteRegistration', tt: 'CompleteRegistration' },
  ver_produto: { ga: 'view_item', meta: 'ViewContent', tt: 'ViewContent' },
  clique_loja: { ga: 'select_item', meta: 'Lead', tt: 'ClickButton' },
};
function rastrear(nome, d = {}) {
  if (!MKT.ligado) return;
  const c = MKT.config, n = MKT_NOMES[nome]; if (!n) return;
  const valor = d.centavos != null ? Math.round(d.centavos) / 100 : undefined;
  const item = d.id ? [{ item_id: d.id, item_name: d.nome, price: valor, quantity: d.qtd || 1 }] : undefined;
  try {
    if (window.gtag && c.ga4) gtag('event', n.ga, { currency: 'BRL', value: valor, items: item, transaction_id: d.transacao });
    if (window.gtag && c.google_ads && c.google_ads_rotulo_compra && nome === 'reservar') gtag('event', 'conversion', { send_to: `${c.google_ads}/${c.google_ads_rotulo_compra}`, value: valor, currency: 'BRL', transaction_id: d.transacao });
    if (window.dataLayer && c.gtm) window.dataLayer.push({ event: 'abb_' + nome, valor, moeda: 'BRL', item_id: d.id, item_nome: d.nome });
    if (window.fbq) fbq('track', n.meta, { value: valor, currency: 'BRL', content_ids: d.id ? [d.id] : undefined, content_name: d.nome, content_type: 'product' });
    if (window.ttq && window.ttq.track) ttq.track(n.tt, { value: valor, currency: 'BRL', content_id: d.id, content_name: d.nome });
  } catch { /* medição nunca pode travar o site */ }
}
let ultimaPagina = '';
function rastrearPagina() {
  if (!MKT.ligado) return;
  const caminho = AREA === 'site' ? hashAtual().slice(1).split('?')[0] : location.pathname + (hashAtual() || '#/').split('?')[0];
  if (caminho === ultimaPagina) return; ultimaPagina = caminho;
  const c = MKT.config;
  try {
    if (window.gtag && c.ga4) gtag('event', 'page_view', { page_location: location.origin + caminho, page_title: document.title });
    if (window.fbq) fbq('track', 'PageView');
    if (window.ttq && window.ttq.page) ttq.page();
  } catch { /* segue */ }
}
window.addEventListener('hashchange', () => setTimeout(rastrearPagina, 300));

/* ---------------- Admin Master: tela de marketing ---------------- */

async function marketingAdmin() {
  if (!ehAdmin()) return negado('Só o Admin Master configura o marketing.');
  const c = await q(sb.from('config_marketing').select('*').eq('id', 1).maybeSingle()) || {};
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Marketing e rastreio</h1>
    <p class="sub">Cole aqui os códigos das ferramentas. Elas passam a funcionar no site para quem aceitar os cookies; quem escolher "só os essenciais" não é medido.</p>
    <form class="caixa" id="mkt-form">
      ${MKT_FERRAMENTAS.map((f) => `<label>${f.rot}<input id="mkt-${f.k}" value="${esc(c[f.k] || '')}" placeholder="Ex.: ${f.ex}" autocapitalize="off" spellcheck="false"></label><p class="vazio">${f.ajuda}</p>`).join('')}
      <button class="btn" type="submit">Salvar códigos</button>
      ${c.atualizado_em ? `<p class="vazio">Última alteração: ${dataBR(c.atualizado_em)}.</p>` : ''}
    </form>
    <div class="caixa"><h2>O que é medido</h2>
      <div class="tabela-box"><table><thead><tr><th>No site</th><th>Google (GA4)</th><th>Meta</th><th>TikTok</th></tr></thead><tbody>
        <tr><td>Página aberta</td><td>page_view</td><td>PageView</td><td>page</td></tr>
        <tr><td>Jogo visto</td><td>view_item</td><td>ViewContent</td><td>ViewContent</td></tr>
        <tr><td>Começou a reservar</td><td>begin_checkout</td><td>InitiateCheckout</td><td>InitiateCheckout</td></tr>
        <tr><td>Vaga reservada (valor do ingresso)</td><td>purchase</td><td>Purchase</td><td>CompletePayment</td></tr>
        <tr><td>Conta criada</td><td>sign_up</td><td>CompleteRegistration</td><td>CompleteRegistration</td></tr>
        <tr><td>Produto de loja visto</td><td>view_item</td><td>ViewContent</td><td>ViewContent</td></tr>
        <tr><td>Clique para a loja</td><td>select_item</td><td>Lead</td><td>ClickButton</td></tr>
      </tbody></table></div>
      <p class="vazio">A reserva é medida quando a vaga é reservada. O pagamento por Pix é confirmado depois pela equipe, então o valor medido é o da reserva.</p>
      <p class="vazio">Com o Google Tag Manager, os mesmos eventos chegam ao contêiner com o nome abb_ (por exemplo, abb_reservar). Tags com código próprio dentro do Tag Manager podem ser bloqueadas pela segurança do site; prefira os códigos diretos acima.</p></div>`;
  $('#mkt-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const dados = {};
    for (const f of MKT_FERRAMENTAS) {
      let v = $('#mkt-' + f.k).value.trim();
      if (f.k === 'ga4' || f.k === 'gtm' || f.k === 'google_ads' || f.k === 'tiktok_pixel') v = v.toUpperCase();
      dados[f.k] = v || null;
    }
    try { await q(sb.from('config_marketing').update(dados).eq('id', 1)); aviso('Códigos salvos. Eles valem para quem abrir o site a partir de agora.'); rotear(); }
    catch (err) { falha(/check/i.test(err.message || '') ? new Error('Algum código está em formato inválido. Confira os exemplos de cada campo.') : err); }
  });
}

/* ---------------- Registro próprio de acessos (painel Acessos do Admin) ---------------- */
// Anônimo: código aleatório da aba (some ao fechar), sem IP e sem nome. O "visitante" fixo só existe com o aceite de cookies.
const ACESSO = { origem: null, onde: null };
function codigoAleatorio() { const a = new Uint8Array(12); crypto.getRandomValues(a); return [...a].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20); }
function lerSessao(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function gravarSessao(k, v) { try { sessionStorage.setItem(k, v); } catch { /* sem armazenamento */ } }
function origemDaVisita() {
  if (ACESSO.origem) return ACESSO.origem;
  const salva = lerSessao('cb_origem');
  if (salva) { try { return (ACESSO.origem = JSON.parse(salva)); } catch { /* refaz abaixo */ } }
  const p = new URLSearchParams(location.search);
  let ref = ''; try { ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; } catch { /* sem referência */ }
  if (ref && (ref === location.hostname.replace(/^www\./, '') || /airsoftbasebrasil\.com\.br$/.test(ref))) ref = '';
  const nomes = [[/instagram/, 'instagram'], [/facebook|fb\.|fbclid/, 'facebook'], [/whatsapp|wa\.me/, 'whatsapp'], [/google\./, 'google'], [/bing\./, 'bing'], [/youtube|youtu\.be/, 'youtube'], [/tiktok/, 'tiktok'], [/t\.co$|twitter|x\.com/, 'x']];
  const nome = (t) => (nomes.find(([re]) => re.test(t)) || [])[1];
  const fonte = (p.get('utm_source') || '').toLowerCase().slice(0, 80);
  let origem = fonte ? (nome(fonte) || fonte) : ref ? (nome(ref) || ref) : p.get('fbclid') ? 'facebook' : p.get('gclid') ? 'google anúncio' : '';
  if (!origem && typeof MODO_APP !== 'undefined' && MODO_APP) origem = 'aplicativo';
  ACESSO.origem = { origem: origem || 'direto', utm_source: fonte, utm_medium: (p.get('utm_medium') || '').slice(0, 80), utm_campaign: (p.get('utm_campaign') || '').slice(0, 120), referencia: ref };
  gravarSessao('cb_origem', JSON.stringify(ACESSO.origem));
  // Primeira origem conhecida do aparelho (só com aceite de cookies): vai para a ficha quando a pessoa cria a conta
  if (consentimento() === 'tudo') { try { if (!localStorage.getItem('cb_origem1')) localStorage.setItem('cb_origem1', JSON.stringify(ACESSO.origem)); } catch { /* sem armazenamento */ } }
  return ACESSO.origem;
}
async function ondeEsta() {
  if (ACESSO.onde) return ACESSO.onde;
  const salvo = lerSessao('cb_onde');
  if (salvo) { try { return (ACESSO.onde = JSON.parse(salvo)); } catch { /* busca de novo */ } }
  try { const r = await fetch('/api/onde', { cache: 'no-store', signal: AbortSignal.timeout(2500) }); ACESSO.onde = r.ok && /json/.test(r.headers.get('content-type') || '') ? await r.json() : {}; }
  catch { ACESSO.onde = {}; }
  gravarSessao('cb_onde', JSON.stringify(ACESSO.onde));
  return ACESSO.onde;
}
async function registrarAcesso(caminho) {
  try {
    if (AREA === 'admin' || (typeof ehAdmin === 'function' && ehAdmin()) || !navigator.onLine) return;
    let sessao = lerSessao('cb_sessao'); if (!sessao) { sessao = codigoAleatorio(); gravarSessao('cb_sessao', sessao); }
    let visitante = null;
    if (consentimento() === 'tudo') { try { visitante = localStorage.getItem('cb_visitante'); if (!visitante) { visitante = codigoAleatorio(); localStorage.setItem('cb_visitante', visitante); } } catch { /* sem armazenamento */ } }
    const larg = Math.min(screen.width || innerWidth, innerWidth);
    const dispositivo = /iPad|Tablet/i.test(navigator.userAgent) || (/Android/i.test(navigator.userAgent) && !/Mobile/i.test(navigator.userAgent)) ? 'tablet' : /Mobi|iPhone|Android/i.test(navigator.userAgent) || larg < 700 ? 'celular' : 'computador';
    // Endereço sem códigos e sem parâmetros: /campo/<código> vira /campo/:id
    const pagina = String(caminho || '/').split('?')[0].replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id').slice(0, 200) || '/';
    const o = origemDaVisita(), onde = await ondeEsta();
    await sb.rpc('registrar_acesso', { p: { sessao, visitante, area: AREA, pagina, rota: ROTA_FN || null, ...o, dispositivo, app: typeof MODO_APP !== 'undefined' ? !!MODO_APP : false, cidade: onde.cidade || null, uf: onde.uf || null, pais: onde.pais || null } });
  } catch { /* nunca atrapalha a navegação */ }
}
