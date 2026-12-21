/* ---------------- Transmissão ao vivo (telão) e mapa com os operadores ----------------
   - Transmissão: tela feita para TV (HDMI) com tempo, placar, baixas, objetivos, infrações e o mapa de satélite.
     Só abre quem tem "Abrir a transmissão ao vivo" (função Transmissor) ou quem conduz o jogo.
   - Localização: depois da entrada na portaria, o operador liga a localização no app; ela só aparece na transmissão
     e no jogo ao vivo da arbitragem, e é apagada horas depois do jogo. */

const CORES_TIME = { alfa: '#E5484D', bravo: '#3E8ED0', charlie: '#46A758', delta: '#F5C542', echo: '#A970FF', foxtrot: '#F76B15' };
const PALETA_TIMES = ['#E5484D', '#3E8ED0', '#46A758', '#F5C542', '#A970FF', '#F76B15'];
let CORES_DO_JOGO = {};
const corDoTime = (nome, lista = []) => CORES_DO_JOGO[nome] || CORES_TIME[String(nome || '').toLowerCase()] || PALETA_TIMES[Math.max(0, lista.indexOf(nome)) % PALETA_TIMES.length] || '#9AA39A';

// Biblioteca de mapas (carrega só quando precisa)
let leafletPronto = null;
function carregarLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletPronto) return leafletPronto;
  leafletPronto = new Promise((ok, erro) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = RAIZ + 'vendor/leaflet/leaflet.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = RAIZ + 'vendor/leaflet/leaflet.js'; js.onload = () => ok(window.L); js.onerror = () => erro(new Error('Não foi possível carregar o mapa.'));
    document.head.appendChild(js);
  });
  return leafletPronto;
}
// Mapa de satélite com os operadores (número na bolinha, cor do time)
async function mapaOperadores(el, centro) {
  const L = await carregarLeaflet();
  const mapa = L.map(el, { zoomControl: true, attributionControl: true }).setView(centro?.lat ? [centro.lat, centro.lng] : [-15.78, -47.93], centro?.lat ? 17 : 4);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, attribution: 'Imagens © Esri' }).addTo(mapa);
  const camada = L.layerGroup().addTo(mapa);
  let ajustado = false, ultimo = null;
  return {
    mapa,
    // Mapa criado numa tela escondida (tamanho zero): enquadra os operadores quando a tela aparece
    reajustar() { mapa.invalidateSize(); if (!ajustado && ultimo) this.atualizar(...ultimo); },
    atualizar(ops, times) {
      ultimo = [ops, times];
      camada.clearLayers();
      const com = ops.filter((o) => o.lat != null && o.lng != null);
      com.forEach((o) => {
        const cor = corDoTime(o.faccao, times);
        L.marker([o.lat, o.lng], { icon: L.divIcon({ className: 'op-marca', html: `<span style="background:${cor}">${o.numero || '?'}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }) })
          .bindTooltip(`${o.numero ? '#' + o.numero + ' ' : ''}${esc(o.nome || 'Operador')}${o.faccao ? ' · ' + esc(o.faccao) : ''}`, { direction: 'top', offset: [0, -14] }).addTo(camada);
      });
      if (!ajustado && com.length && el.clientWidth > 0 && el.clientHeight > 0) { mapa.fitBounds(L.latLngBounds(com.map((o) => [o.lat, o.lng])).pad(0.35), { maxZoom: 18 }); ajustado = true; }
    },
  };
}

// A partida que está rolando (a iniciada por último); sem nenhuma rolando, a mais recente
function partidaDaVez(lista = []) {
  const quando = (p) => new Date(p.iniciada_em || p.created_at || 0).getTime();
  const rodando = lista.filter((p) => p.status === 'em_andamento' || p.status === 'pausada').sort((a, b) => quando(b) - quando(a));
  return rodando[0] || [...lista].sort((a, b) => quando(b) - quando(a))[0] || null;
}

let transTimer = null, transRelogio = null;
function pararTransmissao() { clearInterval(transTimer); clearInterval(transRelogio); transTimer = transRelogio = null; document.body.classList.remove('tela-transmissao'); }
window.addEventListener('hashchange', pararTransmissao);

async function transmissaoPagina(id) {
  if (!exigirLogin()) return;
  pararTransmissao();
  let d;
  try { d = await q(sb.rpc('transmissao_dados', { p_evento: id })); } catch (err) { return negado(err.message || 'A transmissão não está liberada para o seu login.'); }
  document.body.classList.add('tela-transmissao');
  app.innerHTML = `<div class="tv">
    <header class="tv-topo"><img src="${RAIZ}assets/logo-96.webp" alt="" width="44" height="44"><div><p class="rotulo">// Ao vivo · ${esc(d.evento?.campo || '')}</p><h1>${esc(d.evento?.titulo || 'Jogo')}</h1></div>
      <span class="tv-ao-vivo"><i></i>AO VIVO</span>
      <div class="tv-botoes"><button type="button" class="btn sec mini" id="tv-cheia">Tela cheia</button><a class="btn sec mini" href="#/painel/evento/${id}">Sair</a></div></header>
    <div class="tv-corpo"><div class="tv-mapa" id="tv-mapa"></div>
      <aside class="tv-lado"><div class="tv-partida" id="tv-partida"></div><div class="tv-placar" id="tv-placar"></div>
        <div class="tv-feed"><p class="rotulo">// Acontecimentos</p><div id="tv-feed"></div></div></aside></div>
    <footer class="tv-rodape" id="tv-rodape"></footer></div>`;
  $('#tv-cheia').addEventListener('click', () => { const el = document.documentElement; (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.())?.catch?.(() => {}); });
  const mapa = await mapaOperadores($('#tv-mapa'), { lat: d.evento?.lat, lng: d.evento?.lng }).catch(() => null);
  if (!mapa && $('#tv-mapa')) $('#tv-mapa').innerHTML = '<p class="vazio">Não foi possível carregar o mapa.</p>';
  let base = d;
  const partidaAtual = () => partidaDaVez(base.partidas);
  const tique = () => {
    const p = partidaAtual(), el = $('#tv-tempo'); if (!el || !p) return;
    const s = segundosDaPartida(p);
    const resta = p.duracao_min * 60 - s;
    el.textContent = relogio(p.status === 'em_andamento' || p.status === 'pausada' ? Math.max(resta, 0) : p.status === 'encerrada' ? 0 : p.duracao_min * 60);
    el.classList.toggle('estourado', resta < 0 && p.status === 'em_andamento');
  };
  const desenhar = () => {
    if (!$('#tv-feed')) return;
    CORES_DO_JOGO = Object.fromEntries((base.times || []).map((t) => [t.nome, t.cor]));
    const p = partidaAtual(), times = p?.faccoes || [];
    const regs = base.registros.filter((r) => !p || r.partida_id === p.id);
    const pontos = (f) => regs.filter((r) => (r.tipo === 'ponto' || r.tipo === 'ocorrencia') && r.faccao === f).reduce((t, r) => t + (r.pontos || 0), 0);
    const baixas = (f) => regs.filter((r) => (r.acao_chave === 'baixa' || r.acao_chave === 'rendicao') && r.faccao === f).length;
    const status = { preparada: 'Aguardando início', em_andamento: 'Em andamento', pausada: 'Pausado', encerrada: 'Encerrado' }[p?.status] || 'Aguardando';
    $('#tv-partida').innerHTML = p ? `<p class="rotulo">// ${esc(p.nome)} · ${status}</p><div class="tv-tempo" id="tv-tempo">--:--</div><p class="vazio">${p.criterio === 'objetivo' ? `Rodada ${regs.filter((r) => r.acao_chave === 'objetivo').length + 1} · vence quem cumprir o objetivo mais vezes` : `Tempo restante · ${p.duracao_min} min`}</p>` : '<p class="vazio">Nenhuma partida criada ainda.</p>';
    $('#tv-placar').innerHTML = times.map((f) => `<div class="tv-time" style="--cor:${corDoTime(f, times)}"><b>${esc(f)}</b><span class="tv-pts">${pontos(f)}</span>
      ${p?.criterio === 'objetivo' ? `<span class="tv-bx">${regs.filter((r) => r.acao_chave === 'objetivo' && r.faccao === f).length} obj.</span>` : ''}
      ${p?.conta_baixas ? `<span class="tv-bx">${baixas(f)} ${baixas(f) === 1 ? 'baixa' : 'baixas'}</span>` : ''}<span class="tv-ops">${base.operadores.filter((o) => o.faccao === f).length} em campo</span></div>`).join('')
      + (() => { const tot = new Map(); regs.filter((r) => r.operador && r.pontos && (r.tipo === 'ponto' || r.tipo === 'ocorrencia')).forEach((r) => { const k = (r.numero ? '#' + r.numero + ' ' : '') + r.operador; tot.set(k, (tot.get(k) || 0) + r.pontos); });
        const top = [...tot].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
        return top.length ? `<div class="tv-top"><p class="rotulo">// Destaques em pontos</p>${top.map(([k, v]) => `<div><span>${esc(k)}</span><b>${v}</b></div>`).join('')}</div>` : ''; })();
    const icone = (r) => r.acao_chave === 'baixa' || r.acao_chave === 'rendicao' ? '✕' : r.acao_chave === 'morte' ? '↓' : r.acao_chave === 'falha' ? '✗' : r.acao_chave === 'objetivo' ? '★' : r.acao_chave === 'infracao' ? '!' : r.tipo === 'inicio' || r.tipo === 'retomada' ? '▶' : r.tipo === 'pausa' ? '❚❚' : r.tipo === 'fim' ? '■' : '•';
    const texto = (r) => r.acao_chave === 'rendicao' ? `Rendição${r.operador ? ' por ' + esc((r.numero ? '#' + r.numero + ' ' : '') + r.operador) : ''}${r.alvo ? ' de ' + esc(r.alvo) : ''}`
      : r.acao_chave === 'morte' ? `${esc(r.acao_rotulo || 'Baixa sofrida')}${r.operador ? ': ' + esc(r.operador) : ''}`
      : r.acao_chave === 'falha' ? `Falha${r.objetivo ? ': ' + esc(r.objetivo) : ' de missão'}`
      : r.acao_chave === 'baixa' ? `${r.descricao === 'Granada' ? 'Granada' : 'Baixa'}${r.operador ? ' de ' + esc((r.numero ? '#' + r.numero + ' ' : '') + r.operador) : ''}${r.alvo ? ' em ' + esc(r.alvo) : ''}`
      : r.acao_chave === 'objetivo' ? `Objetivo: ${esc(r.objetivo || 'cumprido')}${r.operador ? ' · ' + esc(r.operador) : ''}`
      : r.acao_chave === 'infracao' ? `Infração: ${esc(r.infracao || '')}${r.operador ? ' · ' + esc(r.operador) : ''}`
      : r.tipo === 'inicio' ? 'Início da partida' : r.tipo === 'pausa' ? 'Jogo pausado' : r.tipo === 'retomada' ? 'Jogo retomado' : r.tipo === 'fim' ? 'Fim da partida'
      : r.tipo === 'ponto' ? esc(r.acao_rotulo || 'Ponto') : r.tipo === 'ocorrencia' ? 'Ocorrência' + (r.descricao ? ': ' + esc(r.descricao.slice(0, 60)) : '') : esc(r.descricao || 'Anotação');
    $('#tv-feed').innerHTML = regs.length ? regs.slice(0, 14).map((r) => `<div class="tv-ev ${r.acao_chave || r.tipo}" style="--cor:${r.faccao ? corDoTime(r.faccao, times) : 'var(--borda-forte)'}">
      <span class="tv-ev-ic">${icone(r)}</span><span class="tv-ev-min">${relogio(r.segundo)}</span><span class="tv-ev-txt">${texto(r)}${r.faccao ? ` <em>${esc(r.faccao)}</em>` : ''}</span>
      ${r.pontos ? `<span class="tv-ev-pts">${r.pontos > 0 ? '+' : ''}${r.pontos}</span>` : ''}</div>`).join('') : '<p class="vazio">Os acontecimentos aparecem aqui em tempo real.</p>';
    const comPos = base.operadores.filter((o) => o.lat != null).length;
    $('#tv-rodape').innerHTML = `<span>${base.operadores.length} operadores em campo · ${comPos} no mapa</span><span>Airsoft Base Brasil · airsoftbasebrasil.com.br</span>`;
    mapa?.atualizar(base.operadores, times);
    tique();
  };
  desenhar();
  transRelogio = setInterval(tique, 1000);
  transTimer = setInterval(async () => {
    if (!$('#tv-feed')) return pararTransmissao();
    try { base = await q(sb.rpc('transmissao_dados', { p_evento: id })); desenhar(); } catch { /* tenta de novo */ }
  }, 3000);
}

// Jogo ao vivo da arbitragem: mapa ao vivo com os operadores, ao lado do cronômetro
async function mapaAoVivoNoJogo(id) {
  const alvo = $('#jg-ao-vivo'); if (!alvo) return;
  let d;
  try { d = await q(sb.rpc('transmissao_dados', { p_evento: id })); } catch { alvo.remove(); return; }
  alvo.innerHTML = `<div class="linha"><h2>Mapa ao vivo</h2><a class="btn sec mini" href="#/painel/evento/${id}/transmissao">Abrir no telão</a></div>
    <div class="jg-mapa-vivo" id="jg-mapa-vivo"></div><p class="vazio" id="jg-mapa-txt"></p>`;
  const m = await mapaOperadores($('#jg-mapa-vivo'), { lat: d.evento?.lat, lng: d.evento?.lng }).catch(() => null);
  const pinta = () => {
    CORES_DO_JOGO = Object.fromEntries((d.times || []).map((t) => [t.nome, t.cor]));
    const times = partidaDaVez(d.partidas)?.faccoes || [];
    m?.atualizar(d.operadores, times);
    const n = d.operadores.filter((o) => o.lat != null).length;
    if ($('#jg-mapa-txt')) $('#jg-mapa-txt').textContent = `${d.operadores.length} operadores em campo · ${n} com localização ligada.`;
  };
  pinta();
  const t = setInterval(async () => {
    if (!$('#jg-mapa-vivo')) return clearInterval(t);
    try { d = await q(sb.rpc('transmissao_dados', { p_evento: id })); pinta(); } catch { /* próximo ciclo */ }
  }, 5000);
}

/* ---------------- Localização do operador durante o jogo ---------------- */
let GPS = { watch: null, ingresso: null, ultimo: 0, trava: null, estado: '', msg: '' };
async function pararLocalizacao(avisar) {
  if (GPS.watch != null) navigator.geolocation.clearWatch(GPS.watch);
  try { await GPS.trava?.release(); } catch { /* sem trava de tela */ }
  const ing = GPS.ingresso; GPS = { watch: null, ingresso: null, ultimo: 0, trava: null, estado: '', msg: '' };
  if (ing) { try { await q(sb.rpc('parar_posicao', { p_ingresso: ing })); } catch { /* sai mesmo assim */ } }
  if (avisar) aviso('Localização desligada.');
}
async function ligarLocalizacao(ingressoId, aoMudar) {
  if (!('geolocation' in navigator)) return aviso('Este aparelho não informa a localização.', true);
  await pararLocalizacao();
  GPS.ingresso = ingressoId; GPS.estado = 'ligando'; GPS.msg = '';
  const avisar = (estado, msg) => { GPS.estado = estado; GPS.msg = msg || ''; aoMudar?.(estado, msg); };
  try { GPS.trava = await navigator.wakeLock?.request('screen'); } catch { /* segue sem manter a tela acesa */ }
  GPS.watch = navigator.geolocation.watchPosition(async (pos) => {
    if (Date.now() - GPS.ultimo < 5000) return; // no máximo uma posição a cada 5 segundos
    GPS.ultimo = Date.now();
    try { await q(sb.rpc('enviar_posicao', { p_ingresso: ingressoId, p_lat: pos.coords.latitude, p_lng: pos.coords.longitude, p_precisao: pos.coords.accuracy })); avisar('ok'); }
    catch (err) { GPS.ultimo = 0; avisar('erro', err.message); }
  }, (err) => { avisar('erro', err.code === 1 ? 'Localização bloqueada. Libere a localização para este site ou app nas configurações do celular e toque em Ligar de novo.' : 'Sem sinal de GPS agora. Vá para um lugar aberto; o envio continua sozinho.'); }, { enableHighAccuracy: true, maximumAge: 4000, timeout: 20000 });
  avisar('ligando');
}
// Quadro "Você está em jogo" (Meus ingressos e início do app)
async function cartaoEmJogo(el) {
  if (!el || !user) return;
  const desde = new Date(Date.now() - 16 * 3600e3).toISOString();
  const ings = await q(sb.from('ingressos').select('id, jogo_faccao, jogo_numero, checkin_em, checkout_em, evento:eventos!inner(id, titulo, data_inicio, campo:campos(nome))')
    .eq('cliente_id', user.id).not('checkin_em', 'is', null).is('checkout_em', null).gte('checkin_em', desde).order('checkin_em', { ascending: false }).limit(1)).catch(() => []);
  const i = ings[0];
  if (!i) { el.innerHTML = ''; return; }
  const ligado = GPS.ingresso === i.id;
  el.innerHTML = `<div class="caixa em-jogo"><div class="em-jogo-num" style="--cor:${corDoTime(i.jogo_faccao)}">${i.jogo_numero ? '#' + i.jogo_numero : '•'}</div>
    <div><p class="rotulo">// Você está em jogo</p><b>${esc(i.evento.titulo)}</b><span class="vazio">${i.jogo_faccao ? 'Time ' + esc(i.jogo_faccao) + ' · ' : ''}${esc(i.evento.campo?.nome || '')}</span>
    <p class="vazio${ligado && GPS.estado === 'erro' ? ' gps-erro' : ''}" id="gps-txt">${!ligado ? 'Ligue a localização para aparecer no mapa ao vivo do jogo. Só a arbitragem e o telão veem.'
      : GPS.estado === 'ok' ? 'Localização ligada: a arbitragem e o telão veem você no mapa. Deixe o app aberto durante o jogo.' : GPS.estado === 'erro' ? esc(GPS.msg) : 'Procurando o GPS…'}</p></div>
    <button type="button" class="btn${ligado ? ' sec' : ''}" id="gps-bt">${ligado ? 'Desligar localização' : 'Ligar localização'}</button></div>`;
  const txt = (estado, msg) => { const t = $('#gps-txt'); if (!t) return; t.classList.toggle('gps-erro', estado === 'erro'); t.textContent = estado === 'ok' ? 'Localização ligada: a arbitragem e o telão veem você no mapa. Deixe o app aberto durante o jogo.' : estado === 'ligando' ? 'Procurando o GPS…' : msg || ''; };
  $('#gps-bt').addEventListener('click', async () => {
    if (GPS.ingresso === i.id) { await pararLocalizacao(true); cartaoEmJogo(el); return; }
    await ligarLocalizacao(i.id, txt); await cartaoEmJogo(el);
  });
}
