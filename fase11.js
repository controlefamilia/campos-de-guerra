/* Fase 11: modo offline. Regra: sem internet ou com o servidor fora do ar, a operação do dia do jogo continua.
   Tudo que for feito fica guardado neste navegador e é enviado quando a conexão volta, com confirmação. */

const OFF = { online: navigator.onLine, aceito: false, enviando: false, modal: null };
const CHAVE_FILA = 'cdb-fila-offline';
const lerFila = () => { try { return JSON.parse(localStorage.getItem(CHAVE_FILA) || '[]'); } catch { return []; } };
const filaMinha = () => lerFila().filter((o) => !user || !o.user_id || o.user_id === user.id);
function gravarFila(f) {
  try { localStorage.setItem(CHAVE_FILA, JSON.stringify(f)); }
  catch { throw new Error('A memória deste navegador encheu. Volte para a internet e envie os dados guardados antes de continuar.'); }
  atualizarNuvem();
}
function ehFalhaDeRede(err) {
  const m = String(err?.message || err || '');
  return !navigator.onLine || /Failed to fetch|NetworkError|Load failed|fetch failed|Network request failed|network error|timeout|timed out|ERR_|Servidor fora do ar/i.test(m)
    || /^(502|503|504|520|521|522|523|524)$/.test(String(err?.status || err?.code || ''));
}
function enfileirar(tipo, args, descricao) {
  const item = { id: crypto.randomUUID(), tipo, args, quando: new Date().toISOString(), descricao: descricao || tipo, user_id: user?.id || null };
  gravarFila([...lerFila(), item]);
  return item;
}
// Faz online quando dá; sem conexão (ou se a conexão cair na hora), guarda para enviar depois
async function acaoOuFila(online, tipo, args, descricao) {
  if (OFF.online) {
    try { return { offline: false, dado: await online() }; }
    catch (err) { if (!ehFalhaDeRede(err)) throw err; marcarOffline(); }
  }
  enfileirar(tipo, args, descricao);
  return { offline: true };
}

/* ---------- Dados guardados para consulta sem internet ---------- */
function guardarCache(chave, valor) { try { localStorage.setItem('cdb-cache:' + chave, JSON.stringify({ em: Date.now(), valor })); } catch { /* sem espaço: segue sem guardar */ } }
function lerCache(chave) { try { const c = JSON.parse(localStorage.getItem('cdb-cache:' + chave)); return c ? c.valor : null; } catch { return null; } }
async function comCache(chave, buscar) {
  if (OFF.online) {
    try { const v = await buscar(); guardarCache(chave, v); return v; }
    catch (err) { if (!ehFalhaDeRede(err)) throw err; marcarOffline(); }
  }
  const c = lerCache(chave);
  if (c === null) throw new Error('Sem conexão com o servidor e sem dados desta tela guardados neste aparelho. Abra a tela uma vez com internet para ela funcionar offline.');
  return c;
}

/* ---------- Conexão: internet e servidor ---------- */
async function servidorResponde() {
  if (!navigator.onLine) return false;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 7000);
    const r = await fetch(SUPABASE_URL + '/auth/v1/health', { headers: { apikey: SUPABASE_KEY }, signal: ctl.signal, cache: 'no-store' });
    clearTimeout(t);
    return r.status < 500;
  } catch { return false; }
}
async function verificarConexao() {
  const ok = await servidorResponde();
  if (ok && !OFF.online) voltouOnline();
  else if (!ok && OFF.online) marcarOffline();
  else if (ok && filaMinha().length && user && !OFF.enviando && !OFF.modal) modalEnviar();
}
function marcarOffline() {
  if (!OFF.online) return;
  OFF.online = false; atualizarNuvem();
  if (user && !OFF.enviando) modalOffline();
}
function voltouOnline() {
  OFF.online = true; atualizarNuvem();
  if (!user) return;
  if (filaMinha().length) modalEnviar();
  else { fecharModal(); if (OFF.aceito) aviso('Conexão com o servidor restabelecida.'); OFF.aceito = false; }
}
window.addEventListener('online', () => verificarConexao());
window.addEventListener('offline', () => marcarOffline());
setInterval(() => { if (!document.hidden) verificarConexao(); }, 15000);
window.addEventListener('beforeunload', (ev) => { if (user && (filaMinha().length || !OFF.online)) { ev.preventDefault(); ev.returnValue = ''; } });

/* ---------- Nuvem ao lado do nome ---------- */
function atualizarNuvem() {
  const el = document.getElementById('nuvem');
  if (!el) return;
  const n = filaMinha().length;
  el.className = 'nuvem ' + (OFF.online ? 'on' : 'off');
  el.title = OFF.online ? 'Online: conectado ao servidor' : 'Offline: sem conexão com o servidor. O que você fizer fica guardado neste aparelho.';
  el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10.5a4.5 4.5 0 0 0 .6-8.96A6 6 0 0 0 6.4 10.1 4 4 0 0 0 7 18z"/>${OFF.online ? '' : '<path d="M4 4l16 16" class="corte"/>'}</svg>
    <span class="nuvem-nome">${esc((perfil?.nome || '').split(' ')[0] || 'Conta')}${perfil?.codigo ? `<small class="cod">#${perfil.codigo}</small>` : ''}</span>${n ? `<span class="nuvem-fila" title="Registros guardados neste aparelho">${n}</span>` : ''}
    <span class="so-leitor">${OFF.online ? 'Sistema online' : 'Sistema offline'}</span>`;
}

/* ---------- Avisos (pop-ups) ---------- */
function abrirModal(html) {
  fecharModal();
  const m = document.createElement('div');
  m.className = 'modal-rede'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
  m.innerHTML = `<div class="modal-rede-caixa">${html}</div>`;
  document.body.appendChild(m); OFF.modal = m;
  m.querySelector('button')?.focus();
  return m;
}
function fecharModal() { OFF.modal?.remove(); OFF.modal = null; }

function modalOffline() {
  const n = filaMinha().length;
  const m = abrirModal(`<div class="modal-rede-icone off"></div><h2>Sistema offline</h2>
    <p>Sem conexão com o servidor. Você pode continuar trabalhando: portaria e jogo ao vivo seguem funcionando, e tudo fica guardado neste aparelho${n ? ` (${n} ${n > 1 ? 'registros já guardados' : 'registro já guardado'})` : ''}.</p>
    <p><b>Não feche esta janela do navegador</b> até os dados serem enviados ao servidor.</p>
    <button class="btn grande" type="button" id="md-continuar">Continuar trabalhando offline</button>`);
  m.querySelector('#md-continuar').addEventListener('click', () => { OFF.aceito = true; fecharModal(); });
}

function modalEnviar() {
  const n = filaMinha().length;
  const m = abrirModal(`<div class="modal-rede-icone on"></div><h2>Servidor de volta</h2>
    <p>A conexão voltou. ${n} ${n > 1 ? 'registros feitos' : 'registro feito'} sem internet ${n > 1 ? 'estão guardados' : 'está guardado'} neste aparelho.</p>
    <button class="btn grande" type="button" id="md-enviar">Enviar dados offline ao servidor</button>`);
  m.querySelector('#md-enviar').addEventListener('click', enviarFila);
}

const dataUrlParaBlob = async (u) => (await fetch(u)).blob();

async function enviarFila() {
  if (OFF.enviando) return;
  OFF.enviando = true;
  const itens = filaMinha(), total = itens.length, alertas = [], erros = [];
  const caixa = OFF.modal?.querySelector('.modal-rede-caixa');
  if (caixa) caixa.innerHTML = `<h2>Enviando dados offline</h2><p id="md-txt">Preparando…</p>
    <div class="barra-envio" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="0"><span id="md-barra"></span></div>
    <p class="vazio">Não feche esta janela até terminar.</p>`;
  let feitos = 0, parou = false;
  for (const item of itens) {
    if ($('#md-txt')) $('#md-txt').textContent = `Enviando ${feitos + 1} de ${total}: ${item.descricao}`;
    try {
      const args = { ...item.args };
      if (args.foto_local) { // foto tirada sem internet: sobe agora
        const caminho = `${args.evento}/${args.partida}-${Date.now()}.jpg`;
        const up = await sb.storage.from('jogo').upload(caminho, await dataUrlParaBlob(args.foto_local), { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        args.foto = caminho; delete args.foto_local;
      }
      const r = await q(sb.rpc('offline_aplicar', { p_id: item.id, p_tipo: item.tipo, p_args: args, p_quando: item.quando }));
      if (r?.alerta) alertas.push(r.alerta);
      if (r && r.ok === false) erros.push(`${item.descricao}: ${r.erro}`);
      gravarFila(lerFila().filter((o) => o.id !== item.id));
      feitos++;
      const b = $('#md-barra'); if (b) { b.style.width = Math.round((feitos / total) * 100) + '%'; b.parentElement.setAttribute('aria-valuenow', feitos); }
    } catch (err) {
      if (ehFalhaDeRede(err)) { parou = true; break; }
      erros.push(`${item.descricao}: ${err.message || 'erro ao enviar'}`);
      gravarFila(lerFila().filter((o) => o.id !== item.id)); feitos++;
    }
  }
  OFF.enviando = false;
  if (parou) { OFF.online = true; marcarOffline(); return; }
  const lista = (titulo, xs) => (xs.length ? `<h3>${titulo}</h3><ul class="md-lista">${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  const m = abrirModal(`<div class="modal-rede-icone on"></div><h2>Dados enviados</h2>
    <div class="barra-envio"><span style="width:100%"></span></div>
    <p>${feitos} de ${total} ${total > 1 ? 'registros enviados' : 'registro enviado'} ao servidor.</p>
    ${lista('Para conferir', alertas)}${lista('Não aplicados', erros)}
    <button class="btn grande" type="button" id="md-liberar">Voltar a usar o sistema</button>`);
  m.querySelector('#md-liberar').addEventListener('click', () => { fecharModal(); OFF.aceito = false; rotear(); });
}

// Primeira verificação ao abrir: se a página já abriu sem conexão, avisa do mesmo jeito
setTimeout(async () => {
  const ok = await servidorResponde();
  if (!ok) { OFF.online = false; atualizarNuvem(); if (user && !OFF.modal) modalOffline(); }
  else if (!OFF.online) voltouOnline();
  else if (user && filaMinha().length && !OFF.modal) modalEnviar();
}, 1500);
