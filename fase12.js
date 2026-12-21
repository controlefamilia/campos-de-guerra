// Etapa 1: guia do iniciante, calculadora de FPS e joules, limites de FPS do campo e mapa da missão.

/* ---------------- FPS e joules ---------------- */

// Classes com limite próprio. Os limites do campo são medidos com BB de 0,20 g, como no cronógrafo da portaria.
// Referência das regras usadas no Brasil (ROAS e manuais de SAR/MilSim): FPS com BB 0,20 g e distância mínima de disparo em metros.
const CLASSES_FPS = [
  { k: 'pistola', rot: 'Pistola', ref: 350, dist: 0 },
  { k: 'cqb', rot: 'CQB / indoor', ref: 350, dist: 0 },
  { k: 'aeg', rot: 'Fuzil (AEG)', ref: 400, dist: 5 },
  { k: 'suporte', rot: 'Suporte', ref: 400, dist: 15 },
  { k: 'dmr', rot: 'DMR (só semi)', ref: 450, dist: 15 },
  { k: 'sniper', rot: 'Sniper (ferrolho)', ref: 550, dist: 30 },
];
const PESOS_BB = [0.12, 0.15, 0.20, 0.23, 0.25, 0.28, 0.30, 0.32, 0.36, 0.40, 0.43, 0.45, 0.48, 0.50];
const PES_POR_METRO = 3.28084;
const joules = (fps, g) => 0.5 * (g / 1000) * (fps / PES_POR_METRO) ** 2;
const fpsDe = (j, g) => Math.sqrt((2 * j) / (g / 1000)) * PES_POR_METRO;
const numBR = (v, casas = 0) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const pesoTxt = (g) => numBR(g, 2) + ' g';

/* ---------------- Calculadora ---------------- */

async function calculadoraPagina(consulta) {
  tituloPagina('Calculadora de FPS e joules para airsoft');
  const p = new URLSearchParams(consulta || '');
  const campos = (await q(sb.from('campos').select('id, nome, cidade, uf, limites_fps, bbs_aceitas').eq('ativo', true).order('nome')))
    .filter((c) => c.limites_fps && Object.keys(c.limites_fps).length);
  // Vindo de um evento, a calculadora usa as regras daquele jogo (próprias ou o padrão do campo)
  if (p.get('evento')) {
    const ev = await q(sb.from('vitrine_eventos').select('id, titulo, campo_nome, limites_fps, campo_id').eq('id', p.get('evento')).maybeSingle()).catch(() => null);
    const evBbs = ev ? (await q(sb.from('eventos').select('bbs_aceitas').eq('id', ev.id).maybeSingle()).catch(() => null))?.bbs_aceitas : null;
    if (ev) ev.bbs_aceitas = evBbs?.length ? evBbs : campos.find((c) => c.id === ev.campo_id)?.bbs_aceitas || null;
    if (ev && Object.keys(ev.limites_fps || {}).length) { campos.unshift({ id: 'ev-' + ev.id, nome: `Jogo: ${ev.titulo}`, cidade: ev.campo_nome, limites_fps: ev.limites_fps }); p.set('campo', 'ev-' + ev.id); }
  }
  const pesoIni = Number(p.get('peso')) || 0.25;
  app.innerHTML = `${capaPagina('central', 'Ferramenta', 'Calculadora de FPS', 'Converta FPS em joules, compare pesos de BB e veja se a sua réplica passa no limite do campo ou do jogo.')}
    <div class="duas calc">
      <form class="caixa campos-form" id="calc">
        <div class="grupo-radio"><b>O que você sabe?</b>
          <label class="inline"><input type="radio" name="modo" value="fps"${p.get('j') ? '' : ' checked'}> A velocidade em FPS</label>
          <label class="inline"><input type="radio" name="modo" value="j"${p.get('j') ? ' checked' : ''}> A energia em joules</label></div>
        <label id="cx-fps">Velocidade medida (FPS)<input type="number" id="calc-fps" min="50" max="1000" step="1" inputmode="numeric" value="${esc(p.get('fps') || '')}" placeholder="Ex.: 380"></label>
        <label id="cx-j" hidden>Energia (joules)<input type="number" id="calc-j" min="0.1" max="10" step="0.01" inputmode="decimal" value="${esc(p.get('j') || '')}" placeholder="Ex.: 1,30"></label>
        <label>Peso da BB usada na medição<select id="calc-peso">${PESOS_BB.map((g) => `<option value="${g}"${g === pesoIni ? ' selected' : ''}>${pesoTxt(g)}</option>`).join('')}<option value="outro"${PESOS_BB.includes(pesoIni) ? '' : ' selected'}>Outro peso</option></select></label>
        <label id="cx-outro"${PESOS_BB.includes(pesoIni) ? ' hidden' : ''}>Outro peso (gramas)<input type="number" id="calc-outro" min="0.1" max="1" step="0.01" inputmode="decimal" value="${PESOS_BB.includes(pesoIni) ? '' : pesoIni}"></label>
        <label>Campo ou jogo (opcional)<select id="calc-campo"><option value="">Sem campo</option>${campos.map((c) => `<option value="${c.id}"${c.id === p.get('campo') ? ' selected' : ''}>${esc(c.nome)}${c.cidade ? ' · ' + esc(localTxt(c.cidade, c.uf)) : ''}</option>`).join('')}</select></label>
        <label id="cx-classe">Classe da réplica<select id="calc-classe">${CLASSES_FPS.map((c) => `<option value="${c.k}"${c.k === (p.get('classe') || 'aeg') ? ' selected' : ''}>${c.rot}</option>`).join('')}</select></label>
        ${campos.length ? '' : '<p class="vazio">Nenhum campo cadastrou os limites de FPS ainda. A calculadora mostra a faixa de referência de cada classe.</p>'}
      </form>
      <div class="caixa" id="calc-res" aria-live="polite"></div>
    </div>
    <div class="caixa"><h2>A mesma réplica com outra BB</h2><p class="vazio">A energia da réplica muda pouco com o peso da BB. A velocidade muda bastante. Use esta tabela para não ser pego de surpresa no cronógrafo.</p><div id="calc-tabela"></div></div>
    <div class="caixa"><h2>Como a conta é feita</h2>
      <p>Energia (joules) = ½ × massa da BB (kg) × velocidade² (m/s). Um pé por segundo equivale a 0,3048 m/s.</p>
      <p>Os campos costumam medir com BB de 0,20 g. Por isso o resultado mostra também quanto a sua réplica daria com 0,20 g. Réplicas a gás e HPA podem ganhar energia com BB mais pesada: na dúvida, meça com a BB que você vai usar no jogo.</p>
      <p>O limite que vale é o do jogo: cada jogo usa o padrão do campo ou regras próprias. Confira na página do jogo ou na portaria.</p></div>`;

  const peso = () => ($('#calc-peso').value === 'outro' ? Number(String($('#calc-outro').value).replace(',', '.')) : Number($('#calc-peso').value));
  const desenhar = () => {
    const modo = $('[name="modo"]:checked').value;
    $('#cx-fps').hidden = modo !== 'fps'; $('#cx-j').hidden = modo !== 'j';
    $('#cx-outro').hidden = $('#calc-peso').value !== 'outro';
    const g = peso();
    const fps = modo === 'fps' ? Number($('#calc-fps').value) : (Number(String($('#calc-j').value).replace(',', '.')) > 0 && g > 0 ? fpsDe(Number(String($('#calc-j').value).replace(',', '.')), g) : 0);
    if (!(fps > 0) || !(g > 0)) {
      $('#calc-res').innerHTML = '<h2>Resultado</h2><p class="vazio">Preencha a velocidade (ou a energia) e o peso da BB.</p>';
      $('#calc-tabela').innerHTML = ''; return;
    }
    const j = joules(fps, g), eq20 = fpsDe(j, 0.20);
    const classe = CLASSES_FPS.find((c) => c.k === $('#calc-classe').value);
    const campo = campos.find((c) => c.id === $('#calc-campo').value);
    const limite = campo ? Number(campo.limites_fps[classe.k]) || null : null;
    let veredito = '';
    if (campo && !limite) veredito = `<p><span class="chip cinza">Sem limite informado</span> O ${esc(campo.nome)} não informou o limite para ${classe.rot}. Confirme com o campo.</p>`;
    else if (limite) {
      const jLim = joules(limite, 0.20), folga = jLim - j;
      veredito = folga >= 0
        ? `<p class="veredito ok"><b>Passa no limite</b> de ${esc(campo.nome)} para ${classe.rot}: ${numBR(limite)} FPS com 0,20 g (${numBR(jLim, 2)} J). Folga de ${numBR(folga, 2)} J.</p>`
        : `<p class="veredito acima"><b>Acima do limite</b> de ${esc(campo.nome)} para ${classe.rot}: ${numBR(limite)} FPS com 0,20 g (${numBR(jLim, 2)} J). Passou ${numBR(-folga, 2)} J. Ajuste a réplica antes do jogo.</p>`;
    } else veredito = `<p class="vazio">Referência comum para ${classe.rot}: até ${numBR(classe.ref)} FPS com 0,20 g (${numBR(joules(classe.ref, 0.20), 2)} J). Cada campo define o próprio limite.</p>`;
    if (campo && (campo.bbs_aceitas || []).length) veredito += campo.bbs_aceitas.map(Number).some((x) => Math.abs(x - g) < 0.001)
      ? `<p class="vazio">BB de ${pesoTxt(g)} é aceita em ${esc(campo.nome)}.</p>`
      : `<p class="veredito acima"><b>BB de ${pesoTxt(g)} não é aceita</b> em ${esc(campo.nome)}. Aceitas: ${txtBbs(campo.bbs_aceitas)}.</p>`;
    $('#calc-res').innerHTML = `<h2>Resultado</h2>
      <div class="stats"><div class="stat"><b>${numBR(j, 2)} J</b><span>Energia</span></div>
        <div class="stat"><b>${numBR(fps)} FPS</b><span>Com ${pesoTxt(g)} · ${numBR(fps / PES_POR_METRO, 1)} m/s</span></div>
        <div class="stat"><b>${numBR(eq20)} FPS</b><span>Equivalente com 0,20 g</span></div></div>
      ${veredito}
      <div class="acoes"><button class="btn sec mini" type="button" id="calc-copiar">Copiar link do resultado</button><a class="btn sec mini" id="calc-whats" target="_blank" rel="noopener">Mandar no WhatsApp</a></div>`;
    const params = new URLSearchParams({ ...(modo === 'fps' ? { fps: Math.round(fps) } : { j: numBR(j, 2).replace(',', '.') }), peso: g, classe: classe.k, ...(campo ? { campo: campo.id } : {}) });
    const link = `${location.origin}${location.pathname}#/calculadora?${params}`;
    const texto = `Minha réplica: ${numBR(fps)} FPS com BB de ${pesoTxt(g)} = ${numBR(j, 2)} J (${numBR(eq20)} FPS com 0,20 g).${limite ? ` Limite do ${campo.nome} para ${classe.rot}: ${numBR(limite)} FPS.` : ''} ${link}`;
    $('#calc-whats').href = 'https://wa.me/?text=' + encodeURIComponent(texto);
    $('#calc-copiar').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); aviso('Link copiado.'); } catch { aviso('Não foi possível copiar. Copie o endereço da barra do navegador.', true); } });
    history.replaceState(null, '', '#/calculadora?' + params);
    $('#calc-tabela').innerHTML = `<div class="tabela-box"><table class="tab-calc"><thead><tr><th>BB</th><th>FPS</th><th>m/s</th>${limite ? '<th>No limite?</th>' : ''}</tr></thead><tbody>
      ${PESOS_BB.map((b) => { const f = fpsDe(j, b); return `<tr${Math.abs(b - g) < 0.001 ? ' class="destaque"' : ''}><td>${pesoTxt(b)}</td><td>${numBR(f)}</td><td>${numBR(f / PES_POR_METRO, 1)}</td>${limite ? `<td>${j <= joules(limite, 0.20) ? 'Sim' : 'Não'}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>`;
  };
  $('#calc').addEventListener('submit', (ev) => ev.preventDefault());
  $('#calc').addEventListener('input', desenhar);
  $('#calc').addEventListener('change', desenhar);
  desenhar();
}

/* ---------------- Limites de FPS do campo (painel e página pública) ---------------- */

const gradeLimites = (pre, lim) => `<div class="campos-form lim-grade">${CLASSES_FPS.map((k) => `<div class="lim-par"><label>${k.rot} (FPS)<input type="number" min="100" max="800" step="1" inputmode="numeric" id="${pre}-lim-${k.k}" value="${lim?.[k.k] ?? ''}" placeholder="Ex.: ${k.ref}"></label>
  <label>Distância mínima (m)<input type="number" min="0" max="100" step="1" inputmode="numeric" id="${pre}-lim-${k.k}-m" value="${lim?.[k.k + '_m'] ?? ''}" placeholder="Ex.: ${k.dist}"></label></div>`).join('')}</div>`;
function lerGradeLimites(pre) {
  const lim = {};
  for (const k of CLASSES_FPS) {
    const v = $(`#${pre}-lim-${k.k}`)?.value;
    if (v === '' || v == null) continue;
    const n = Math.round(Number(v));
    if (!(n >= 100 && n <= 800)) throw new Error(`O limite de ${k.rot} precisa ficar entre 100 e 800 FPS.`);
    lim[k.k] = n;
    const d = $(`#${pre}-lim-${k.k}-m`)?.value;
    if (d !== '' && d != null) {
      const m = Math.round(Number(d));
      if (!(m >= 0 && m <= 100)) throw new Error(`A distância mínima de ${k.rot} precisa ficar entre 0 e 100 metros.`);
      lim[k.k + '_m'] = m;
    }
  }
  return lim;
}
// CAMPO: só o padrão. Cada jogo pode usar o padrão ou ter regras próprias.
const formLimitesCampo = (c) => `<fieldset class="limites-fps"><legend>Padrão do campo: limites de FPS (BB de 0,20 g)</legend>
  ${gradeLimites('c', c.limites_fps)}
  <p class="vazio">Vale para todos os jogos deste campo, a não ser que o jogo tenha regras próprias. Deixe em branco a classe que o campo não aceita.</p></fieldset>
  <label class="inline"><input type="checkbox" id="c-iniciante"${c.aceita_iniciante ? ' checked' : ''}> Padrão do campo: os jogos recebem quem nunca jogou (cada jogo pode mudar)</label>
  <label class="inline"><input type="checkbox" id="c-aluga"${c.aluga_equipamento ? ' checked' : ''}> O campo aluga equipamento para jogar</label>
  ${marcarBbs('c', c.bbs_aceitas, 'Padrão do campo: BBs aceitas')}
  <fieldset class="limites-fps"><legend>Classes que podem jogar neste campo</legend>
    <div class="marcar-lista" id="c-classes" data-sel="${esc(JSON.stringify(c.classes_aceitas || []))}"><p class="vazio">Carregando classes…</p></div>
    <p class="vazio">Nenhuma marcada = todas as classes são aceitas.</p></fieldset>`;
// BBs aceitas: várias ao mesmo tempo
const marcarBbs = (pre, sel, titulo, nota = 'Nenhuma marcada = o campo não restringe o peso da BB.') => `<fieldset class="limites-fps"><legend>${titulo}</legend>
  <div class="marcar-lista bbs">${PESOS_BB.map((g) => `<label class="marcar"><input type="checkbox" data-${pre}-bb="${g}"${(sel || []).map(Number).includes(g) ? ' checked' : ''}><span>${pesoTxt(g)}</span></label>`).join('')}</div>
  <p class="vazio">${nota}</p></fieldset>`;
const lerBbs = (pre) => { const v = $$(`[data-${pre}-bb]`).filter((x) => x.checked).map((x) => Number(x.dataset[pre + 'Bb'])); return v.length ? v : null; };
const txtBbs = (bbs) => (bbs || []).length ? bbs.map((g) => pesoTxt(Number(g))).join(' · ') : '';
let CLASSES_AIRSOFT = null;
const NOMES_CLASSES = { assalto: 'Assalto', fuzileiro: 'Fuzileiro / Rifleman', suporte: 'Suporte', medico: 'Médico', engenheiro: 'Engenheiro', dmr: 'DMR / Atirador designado', sniper: 'Sniper', reconhecimento: 'Reconhecimento', comunicacoes: 'Comunicações', logistica: 'Logística' };
const txtClasses = (ks) => (ks || []).map((k) => NOMES_CLASSES[k] || k).join(' · ');
async function ligarClassesCampo() {
  const alvo = $('#c-classes'); if (!alvo) return;
  CLASSES_AIRSOFT = CLASSES_AIRSOFT || await q(sb.from('classes_jogo').select('chave, nome').eq('ativo', true).order('ordem')).catch(() => []);
  const sel = JSON.parse(alvo.dataset.sel || '[]');
  alvo.innerHTML = CLASSES_AIRSOFT.map((k) => `<label class="marcar"><input type="checkbox" data-c-classe="${esc(k.chave)}"${sel.includes(k.chave) ? ' checked' : ''}><span>${esc(k.nome)}</span></label>`).join('');
}
function lerLimitesCampo() {
  const classes = $$('[data-c-classe]').filter((x) => x.checked).map((x) => x.dataset.cClasse);
  return { limites_fps: lerGradeLimites('c'), aceita_iniciante: !!$('#c-iniciante')?.checked, aluga_equipamento: !!$('#c-aluga')?.checked, bbs_aceitas: lerBbs('c'),
    ...($('#c-classes [data-c-classe]') ? { classes_aceitas: classes.length ? classes : null } : {}) };
}
// JOGO: usar o padrão do campo (nulo) ou regras próprias deste jogo
const formLimitesJogo = (e, campo) => {
  const proprio = e.limites_fps != null, padrao = campo?.limites_fps || {};
  const txtPadrao = CLASSES_FPS.filter((k) => padrao[k.k]).map((k) => `${k.rot} ${numBR(padrao[k.k])}`).join(' · ') || 'o campo ainda não informou';
  const ini = e.aceita_iniciante == null ? '' : e.aceita_iniciante ? 'sim' : 'nao';
  return `<fieldset class="limites-fps"><legend>Regras deste jogo: limites de FPS (BB de 0,20 g)</legend>
    <label class="inline"><input type="radio" name="e-lim-modo" value="padrao"${proprio ? '' : ' checked'}> Usar o padrão do campo (${esc(txtPadrao)})</label>
    <label class="inline"><input type="radio" name="e-lim-modo" value="proprio"${proprio ? ' checked' : ''}> Regras próprias deste jogo</label>
    <div id="e-lim-grade"${proprio ? '' : ' hidden'}>${gradeLimites('e', proprio ? e.limites_fps : padrao)}<p class="vazio">Deixe em branco a classe que não entra neste jogo.</p></div>
    <label>Iniciantes neste jogo<select id="e-iniciante">
      <option value=""${ini === '' ? ' selected' : ''}>Usar o padrão do campo (${campo?.aceita_iniciante ? 'recebe iniciantes' : 'não indicado para iniciantes'})</option>
      <option value="sim"${ini === 'sim' ? ' selected' : ''}>Sim, este jogo recebe quem nunca jogou</option>
      <option value="nao"${ini === 'nao' ? ' selected' : ''}>Não, este jogo não é para iniciantes</option></select></label></fieldset>
    ${marcarBbs('e', e.bbs_aceitas, 'BBs aceitas neste jogo', `Nenhuma marcada = usa o padrão do campo${txtBbs(campo?.bbs_aceitas) ? ' (' + txtBbs(campo.bbs_aceitas) + ')' : ''}.`)}`;
};
function ligarLimitesJogo() {
  $$('[name="e-lim-modo"]').forEach((r) => r.addEventListener('change', () => { $('#e-lim-grade').hidden = $('[name="e-lim-modo"]:checked').value !== 'proprio'; }));
}
function lerLimitesJogo() {
  const proprio = $('[name="e-lim-modo"]:checked')?.value === 'proprio', v = $('#e-iniciante')?.value;
  return { limites_fps: proprio ? lerGradeLimites('e') : null, aceita_iniciante: v === 'sim' ? true : v === 'nao' ? false : null, bbs_aceitas: lerBbs('e') };
}
function blocoLimitesCampo(c, { titulo = 'Limites de FPS (padrão do campo)', nota = 'Cada jogo pode ter regras próprias: confira na página do jogo.', link = `#/calculadora?campo=${c.id}` } = {}) {
  const lim = c.limites_fps || {};
  const tem = CLASSES_FPS.filter((k) => lim[k.k]);
  return `<div class="caixa"><div class="linha"><h2>${titulo}</h2><a class="btn sec mini" href="${link}">Testar minha réplica</a></div>${nota ? `<p class="vazio">${nota}</p>` : ''}
    ${tem.length ? `<div class="tabela-box"><table><thead><tr><th>Classe</th><th>Limite (BB 0,20 g)</th><th>Energia</th><th>Distância mínima</th></tr></thead><tbody>
      ${tem.map((k) => `<tr><td>${k.rot}</td><td>${numBR(lim[k.k])} FPS</td><td>${numBR(joules(lim[k.k], 0.20), 2)} J</td><td>${lim[k.k + '_m'] != null ? (lim[k.k + '_m'] ? lim[k.k + '_m'] + ' m' : 'livre') : '—'}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="vazio">O campo ainda não informou os limites. Confirme na portaria antes de jogar.</p>'}
    ${txtBbs(c.bbs_aceitas) ? `<p><b>BBs aceitas:</b> ${txtBbs(c.bbs_aceitas)}</p>` : ''}
    ${(c.classes_aceitas || []).length ? `<p><b>Classes aceitas:</b> ${esc(txtClasses(c.classes_aceitas))}</p>` : ''}</div>`;
}
const chipsCampo = (c) => `${c.aceita_iniciante ? '<span class="chip ok">Recebe iniciantes</span>' : ''}${c.aluga_equipamento ? '<span class="chip ok">Aluga equipamento</span>' : ''}`;

/* ---------------- Guia do iniciante ---------------- */

async function guiaPagina() {
  tituloPagina('Como começar no airsoft · Guia do iniciante');
  await carregarPrecos();
  const [lista, eventos] = await Promise.all([
    q(sb.from('campos').select('*').eq('ativo', true).or('aceita_iniciante.eq.true,aluga_equipamento.eq.true').order('nome')),
    q(sb.from('vitrine_eventos').select('*').eq('status', 'publicado').gt('data_inicio', new Date().toISOString()).order('data_inicio').limit(40)),
  ]);
  const idsIni = new Set(lista.filter((c) => c.aceita_iniciante).map((c) => c.id));
  const proximos = eventos.filter((e) => idsIni.has(e.campo_id)).slice(0, 6);
  const secao = (id, titulo, corpo) => `<section class="caixa guia-secao" id="${id}"><h2>${titulo}</h2>${corpo}</section>`;
  const itens = (l) => `<ul class="lista-guia">${l.map((t) => `<li>${t}</li>`).join('')}</ul>`;
  const indice = [['o-que-e', 'O que é airsoft'], ['primeiro-dia', 'O primeiro dia'], ['onde-jogar', 'Onde jogar pela primeira vez'], ['vestir', 'O que vestir e levar'], ['alugar', 'Alugar ou comprar'], ['dia-de-jogo', 'Como é o dia de jogo'], ['regras', 'Regras e segurança'], ['menores', 'Menores de idade'], ['equipe', 'Achar uma equipe']];
  app.innerHTML = `${capaPagina('operadores', 'Primeiro jogo', 'Guia do iniciante', 'Tudo o que você precisa saber antes do seu primeiro jogo de airsoft, do que vestir até como funciona a portaria.')}
    <nav class="caixa guia-indice" aria-label="Neste guia"><b>Neste guia</b><div class="acoes">${indice.map(([a, t]) => `<a class="chip" href="#/guia" data-ir="${a}">${t}</a>`).join('')}<a class="chip" href="#/calculadora">Calculadora de FPS</a></div></nav>
    ${secao('o-que-e', 'O que é airsoft', `<p>Airsoft é um esporte de simulação em equipe. Os jogadores usam réplicas de armas que disparam bolinhas plásticas de 6 mm (as BBs) e cumprem objetivos: dominar uma área, resgatar uma carga, defender uma base.</p>
      <p>Não existe juiz olhando cada disparo. Quem é atingido levanta a mão, avisa em voz alta e sai para a área de retorno. A honestidade de cada jogador é o que faz o jogo funcionar.</p>`)}
    ${secao('primeiro-dia', 'O primeiro dia', `<p>Para estrear, você não precisa comprar nada. Escolha um campo que recebe iniciantes e aluga equipamento, compre o ingresso pelo site e chegue cedo.</p>
      ${itens(['O preço do ingresso aparece na página de cada jogo. O aluguel do equipamento é cobrado à parte pelo campo: confira na página do campo ou no WhatsApp dele.', 'Depois do pagamento confirmado, o seu ingresso com QR Code fica em Meus ingressos. É ele que você mostra na portaria.', 'Pergunte ao campo antes: se o aluguel inclui óculos ou máscara, quantas BBs vêm junto e se precisa reservar.'])}`)}
    ${secao('onde-jogar', 'Onde jogar pela primeira vez', `${lista.length ? `<div class="campos-grade">${lista.map(cartaoCampoGuia).join('')}</div>` : '<p class="vazio">Nenhum campo marcou ainda que recebe iniciantes ou aluga equipamento. Veja todos os campos e pergunte direto ao campo.</p>'}
      <div class="acoes"><a class="btn sec" href="#/campos">Ver todos os campos</a></div>
      ${proximos.length ? `<h3>Próximos jogos em campos que recebem iniciantes</h3><div class="agenda-lista">${proximos.map(linhaEvento).join('')}</div>` : ''}`)}
    ${secao('vestir', 'O que vestir e levar', `${itens(['<b>Proteção para os olhos</b>: obrigatória o tempo todo dentro do jogo. Óculos comum não serve: tem que ser próprio para airsoft. Se não tiver, alugue.', 'Calça comprida e camisa de manga longa, de cor escura ou terrosa. Tecido grosso protege mais dos disparos e da vegetação.', 'Calçado fechado e firme, de preferência bota ou tênis de trilha.', 'Luvas e algo para proteger o rosto e os dentes (máscara, balaclava ou protetor bucal) deixam o jogo bem mais confortável.', 'Água, lanche, protetor solar, repelente e uma muda de roupa para depois.', 'Documento com foto e o QR Code do ingresso no celular.'])}`)}
    ${secao('alugar', 'Alugar ou comprar', `<p>Alugue nas primeiras vezes. Assim você descobre de qual estilo de jogo gosta (CQB em ambiente fechado, jogo de mata, MilSim de longa duração) antes de gastar com réplica e equipamento.</p>
      <p>Quando for comprar, prefira lojas conhecidas e pergunte qual é o FPS da réplica. Ela precisa caber no limite dos campos onde você vai jogar: use a <a href="#/calculadora">calculadora de FPS</a> para conferir.</p>
      <div class="acoes"><a class="btn sec" href="#/lojas">Ver lojas parceiras</a></div>`)}
    ${secao('dia-de-jogo', 'Como é o dia de jogo', `<ol class="lista-guia">
      <li><b>Portaria</b>: mostre o QR Code do ingresso. Se pagar em dinheiro, é ali também.</li>
      <li><b>Cronógrafo</b>: o campo mede a velocidade de cada réplica para garantir que está dentro do limite.</li>
      <li><b>Briefing</b>: o organizador explica as regras do dia, a área segura, os objetivos e o mapa da missão.</li>
      <li><b>Partidas</b>: o jogo é dividido em rodadas, com pausa para água e recarga entre elas.</li>
      <li><b>Encerramento</b>: o resultado e os destaques do dia aparecem depois no site, na página do jogo.</li></ol>`)}
    ${secao('regras', 'Regras e segurança', `${itens(['Proteção dos olhos nunca sai do rosto fora da área segura.', 'Na área segura, a réplica fica descarregada, com o carregador fora e travada. Ninguém dispara ali.', 'Foi atingido? Levante a mão, grite "fora" (ou o que o campo combinar) e vá para a área de retorno.', 'Respeite a distância mínima de disparo que o campo definir e as ordens dos organizadores e árbitros.', 'Calor e esforço pedem água o tempo todo. Se passar mal, avise alguém da organização.', 'Transporte a réplica sempre em case ou bolsa fechada, nunca à mostra na rua.'])}`)}
    ${secao('menores', 'Menores de idade', `<p>Menores de 18 anos só jogam com a autorização de um responsável. No site, o pai, a mãe ou o responsável legal cadastra o menor na conta dele, envia a foto do documento e libera o login. A organização confere os documentos e a portaria confere de novo no dia.</p>
      ${user ? '<div class="acoes"><a class="btn sec" href="#/dependentes">Cadastrar um dependente</a></div>' : ''}`)}
    ${secao('equipe', 'Achar uma equipe', `<p>Jogar sempre no mesmo campo é o jeito mais fácil de conhecer gente. No site você pode procurar unidades (equipes) e operadores da sua cidade e pedir para entrar.</p>
      <div class="acoes"><a class="btn sec" href="#/unidades">Buscar unidades</a><a class="btn sec" href="#/operadores">Buscar operadores</a></div>`)}
    <div class="caixa"><h2>Pronto para estrear?</h2><div class="acoes"><a class="btn" href="#/eventos">Ver próximos jogos</a>${user ? '' : '<a class="btn sec" href="#/cadastro">Criar meu cadastro</a>'}</div></div>`;
  $$('[data-ir]').forEach((a) => a.addEventListener('click', (ev) => { ev.preventDefault(); document.getElementById(a.dataset.ir)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
}
const cartaoCampoGuia = (c) => `<a class="cartao compacto" href="${urlCampo(c)}"><h3>${esc(c.nome)}</h3>
  <div class="meta"><span>${esc(localTxt(c.cidade, c.uf))}</span></div><div class="acoes">${chipsCampo(c)}</div></a>`;

/* ---------------- Mapa da missão ---------------- */

// A imagem fica guardada no aparelho (Cache Storage) para abrir sem internet no dia do jogo.
const CACHE_MAPAS = 'cdb-mapas';
async function imagemDoMapa(path) {
  if (!path) return null;
  const chave = '/__mapa/' + path;
  try {
    const c = await caches.open(CACHE_MAPAS);
    let r = await c.match(chave);
    if (!r && OFF.online) {
      const { data, error } = await sb.storage.from('mapas').download(path);
      if (!error && data) { await c.put(chave, new Response(data, { headers: { 'content-type': data.type || 'image/jpeg' } })); r = await c.match(chave); }
    }
    return r ? URL.createObjectURL(await r.blob()) : null;
  } catch { return null; }
}
async function enviarMapa(eventoId, arquivo) {
  const blob = await prepararImagem(arquivo, 2400, 'image/jpeg');
  const caminho = `${eventoId}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from('mapas').upload(caminho, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return caminho;
}

// Marcações desenhadas sobre a imagem. Coordenadas de 0 a 1, para valerem em qualquer tamanho de tela.
const MARCAS = {
  base_a: { rot: 'Base Alfa', cor: '#d9534f', letra: 'A' }, base_b: { rot: 'Base Bravo', cor: '#4a90d9', letra: 'B' },
  objetivo: { rot: 'Objetivo', cor: '#e8c547', letra: 'O' }, seguro: { rot: 'Área segura', cor: '#5cb85c', letra: 'S' },
  retorno: { rot: 'Retorno', cor: '#eeeeee', letra: 'R' }, perigo: { rot: 'Perigo', cor: '#f0883e', letra: '!' }, ponto: { rot: 'Ponto', cor: '#b5a181', letra: '•' },
};
const TRACOS = { a: { rot: 'Rota Alfa', cor: '#d9534f' }, b: { rot: 'Rota Bravo', cor: '#4a90d9' }, neutra: { rot: 'Rota', cor: '#e0d6c4' },
  seguro: { rot: 'Zona segura', cor: '#5cb85c' }, perigo: { rot: 'Zona de perigo', cor: '#f0883e' }, objetivo: { rot: 'Zona do objetivo', cor: '#e8c547' } };
const FERRAMENTAS_MAPA = [
  ...Object.entries(MARCAS).map(([k, m]) => ({ k: 'marca:' + k, rot: m.rot, cor: m.cor })),
  { k: 'rota:a', rot: 'Rota Alfa', cor: TRACOS.a.cor }, { k: 'rota:b', rot: 'Rota Bravo', cor: TRACOS.b.cor }, { k: 'rota:neutra', rot: 'Rota', cor: TRACOS.neutra.cor },
  { k: 'area:seguro', rot: 'Zona segura', cor: TRACOS.seguro.cor }, { k: 'area:perigo', rot: 'Zona de perigo', cor: TRACOS.perigo.cor }, { k: 'area:objetivo', rot: 'Zona do objetivo', cor: TRACOS.objetivo.cor },
  { k: 'apagar', rot: 'Apagar marcação', cor: '#999' },
];
const escSvg = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function desenharMarcacoes(svg, lista, rascunho = null) {
  const W = 1000, H = Number(svg.dataset.h) || 700, e = W / 1000;
  const px = ([x, y]) => `${(x * W).toFixed(1)},${(y * H).toFixed(1)}`;
  const partes = (lista || []).map((m, i) => {
    if (m.t === 'marca') {
      const c = MARCAS[m.tipo] || MARCAS.ponto, x = m.x * W, y = m.y * H;
      return `<g data-i="${i}" class="mk"><circle cx="${x}" cy="${y}" r="${17 * e}" fill="${c.cor}" stroke="#111" stroke-width="${3 * e}"/>
        <text x="${x}" y="${y + 6 * e}" text-anchor="middle" font-size="${18 * e}" font-weight="700" fill="#111">${escSvg(c.letra)}</text>
        ${m.rotulo ? `<text x="${x + 24 * e}" y="${y + 6 * e}" font-size="${18 * e}" font-weight="700" fill="#fff" stroke="#111" stroke-width="${4 * e}" paint-order="stroke">${escSvg(m.rotulo)}</text>` : ''}</g>`;
    }
    const c = TRACOS[m.tipo] || TRACOS.neutra, pts = (m.pts || []).map(px).join(' ');
    if (m.t === 'area') return `<g data-i="${i}" class="mk"><polygon points="${pts}" fill="${c.cor}" fill-opacity=".28" stroke="${c.cor}" stroke-width="${4 * e}"/>${m.rotulo ? `<text x="${m.pts[0][0] * W}" y="${m.pts[0][1] * H - 8 * e}" font-size="${17 * e}" font-weight="700" fill="#fff" stroke="#111" stroke-width="${4 * e}" paint-order="stroke">${escSvg(m.rotulo)}</text>` : ''}</g>`;
    const [ux, uy] = m.pts[m.pts.length - 1], [vx, vy] = m.pts[m.pts.length - 2];
    const ang = Math.atan2((uy - vy) * H, (ux - vx) * W), s = 16 * e, ax = ux * W, ay = uy * H;
    const seta = `${ax},${ay} ${ax - s * Math.cos(ang - 0.45)},${ay - s * Math.sin(ang - 0.45)} ${ax - s * Math.cos(ang + 0.45)},${ay - s * Math.sin(ang + 0.45)}`;
    return `<g data-i="${i}" class="mk"><polyline points="${pts}" fill="none" stroke="#111" stroke-width="${9 * e}" stroke-linejoin="round" stroke-linecap="round" opacity=".55"/>
      <polyline points="${pts}" fill="none" stroke="${c.cor}" stroke-width="${5 * e}" stroke-dasharray="${14 * e} ${8 * e}" stroke-linejoin="round" stroke-linecap="round"/><polygon points="${seta}" fill="${c.cor}" stroke="#111" stroke-width="${2 * e}"/>
      ${m.rotulo ? `<text x="${m.pts[0][0] * W + 8 * e}" y="${m.pts[0][1] * H - 8 * e}" font-size="${17 * e}" font-weight="700" fill="#fff" stroke="#111" stroke-width="${4 * e}" paint-order="stroke">${escSvg(m.rotulo)}</text>` : ''}</g>`;
  });
  if (rascunho && rascunho.pts.length) partes.push(`<polyline points="${rascunho.pts.map(px).join(' ')}" fill="none" stroke="#fff" stroke-width="${4 * e}" stroke-dasharray="${6 * e} ${6 * e}"/>${rascunho.pts.map(([x, y]) => `<circle cx="${x * W}" cy="${y * H}" r="${6 * e}" fill="#fff"/>`).join('')}`);
  svg.innerHTML = partes.join('');
}
const legendaMarcacoes = (lista) => {
  const usados = [...new Set((lista || []).map((m) => (m.t === 'marca' ? 'marca:' + m.tipo : m.t + ':' + m.tipo)))];
  if (!usados.length) return '';
  return `<div class="mapa-legenda">${usados.map((u) => { const [t, k] = u.split(':'); const c = t === 'marca' ? MARCAS[k] : TRACOS[k]; const rot = t === 'marca' ? c.rot : (t === 'rota' ? c.rot : c.rot);
    return `<span><i style="background:${c.cor}">${t === 'marca' ? escSvg(c.letra) : ''}</i>${escSvg(rot)}</span>`; }).join('')}</div>`;
};

// Bloco do mapa: alvo = seletor do container; mostra o mapa do evento e os das partidas, e deixa editar quem pode
async function blocoMapaMissao(alvo, eventoId, { titulo = 'Mapa da missão' } = {}) {
  const box = $(alvo); if (!box) return;
  const dados = await comCache('mapas:' + eventoId, async () => {
    const [ver, editar] = await Promise.all([q(sb.rpc('pode_ver_mapa', { p_evento: eventoId })), q(sb.rpc('pode_editar_mapa', { p_evento: eventoId }))]);
    if (!ver && !editar) return { ver, editar };
    const [ev, partidas, extras] = await Promise.all([
      q(sb.from('eventos').select('mapa_path').eq('id', eventoId).maybeSingle()),
      q(sb.from('partidas').select('id, nome, ordem, mapa_path').eq('evento_id', eventoId).order('ordem')).catch(() => []),
      q(sb.from('mapas_missao').select('partida_id, marcacoes, legenda').eq('evento_id', eventoId)).catch(() => []),
    ]);
    const daChave = (pid) => extras.find((x) => (x.partida_id || null) === pid) || {};
    const e = ev || {}; e.mapa_legenda = daChave(null).legenda || null; e.mapa_marcacoes = daChave(null).marcacoes || [];
    partidas.forEach((p) => { p.mapa_marcacoes = daChave(p.id).marcacoes || []; });
    return { ev: e, partidas, ver, editar };
  }).catch(() => null);
  if (!dados || (!dados.ver && !dados.editar)) { box.innerHTML = ''; return; }
  const { ev, partidas, editar } = dados;
  const comMapa = partidas.filter((p) => p.mapa_path);
  if (!ev.mapa_path && !comMapa.length && !editar) { box.innerHTML = ''; return; }
  const mapas = [...(ev.mapa_path ? [{ k: 'ev', partida: null, path: ev.mapa_path, rot: 'Mapa do jogo', marc: ev.mapa_marcacoes || [] }] : []),
    ...comMapa.map((p) => ({ k: p.id, partida: p.id, path: p.mapa_path, rot: 'Partida ' + (p.nome || p.ordem), marc: p.mapa_marcacoes || [] }))];
  const figura = (m) => `<figure class="mapa-missao" data-fig="${m.k}"><div class="mapa-quadro"><img data-mapa="${m.k}" alt="${esc(m.rot)}" draggable="false"><div class="mapa-marca-dagua" aria-hidden="true"></div><svg class="mapa-svg" data-svg="${m.k}" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true"></svg></div>
    <figcaption>${esc(m.rot)}</figcaption><div data-leg="${m.k}">${legendaMarcacoes(m.marc)}</div>
    <div class="acoes"><button class="btn sec mini" type="button" data-tela-cheia="${m.k}">Tela cheia</button>${editar ? `<button class="btn sec mini" type="button" data-marcar="${m.k}">Marcar no mapa</button>` : ''}</div>
    <div data-editor="${m.k}"></div></figure>`;
  box.innerHTML = `<div class="caixa"><h2>${titulo}</h2>
    ${ev.mapa_path ? '' : '<p class="vazio">O mapa do jogo ainda não foi enviado.</p>'}
    ${mapas.map((m, i) => (i === 0 && ev.mapa_path ? figura(m) + (ev.mapa_legenda ? `<p class="regras">${esc(ev.mapa_legenda)}</p>` : '') : figura(m))).join('')}
    <p class="vazio">O mapa fica guardado neste aparelho e abre mesmo sem internet no campo.</p>
    ${editar ? `<details class="mapa-editar"><summary>Enviar ou trocar mapa</summary>
      <form id="mapa-form" class="campos-form">
        <label>Para<select id="mapa-alvo"><option value="">Jogo (todas as partidas)</option>${partidas.map((p) => `<option value="${p.id}">Partida ${esc(p.nome || String(p.ordem))}</option>`).join('')}</select></label>
        <label>Imagem do mapa (JPG, PNG ou WebP)<input type="file" id="mapa-arquivo" accept="image/*"></label>
        <label id="mapa-leg-cx">Legenda (opcional)<textarea id="mapa-legenda" maxlength="500" placeholder="Ex.: base Alfa ao norte, objetivo B no galpão, área segura no estacionamento">${esc(ev.mapa_legenda || '')}</textarea></label>
        <p class="vazio">Trocar a imagem apaga as marcações feitas na imagem anterior.</p>
        <div class="acoes"><button class="btn" type="submit">Salvar mapa</button><button class="btn sec" type="button" id="mapa-tirar">Tirar o mapa</button></div>
      </form></details>` : ''}</div>`;

  for (const m of mapas) {
    imagemDoMapa(m.path).then((url) => {
      const img = box.querySelector(`[data-mapa="${m.k}"]`), svg = box.querySelector(`[data-svg="${m.k}"]`); if (!img) return;
      if (!url) { img.closest('figure').insertAdjacentHTML('afterbegin', '<p class="vazio">Sem internet e sem cópia do mapa neste aparelho.</p>'); return; }
      img.addEventListener('load', () => {
        const h = Math.round(1000 * img.naturalHeight / Math.max(1, img.naturalWidth));
        svg.dataset.h = h; svg.setAttribute('viewBox', `0 0 1000 ${h}`); desenharMarcacoes(svg, m.marc);
      }, { once: true });
      img.src = url;

    });
  }
  // Marca d'água com o nome de quem está vendo: desestimula print e cópia do mapa
  const quem = [perfil?.nome || user?.user_metadata?.nome, user?.email].filter(Boolean).join(' · ') || 'Uso exclusivo';
  const texto = escSvg(`${quem} · uso exclusivo do jogo`);
  const svgDagua = `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="230"><text x="0" y="140" transform="rotate(-24 230 115)" font-family="sans-serif" font-size="17" font-weight="700" fill="#fff" fill-opacity=".22" stroke="#000" stroke-opacity=".18" stroke-width=".6">${texto}</text></svg>`;
  $$('.mapa-marca-dagua', box).forEach((d) => { d.style.backgroundImage = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDagua)}")`; });
  $$('.mapa-quadro', box).forEach((q2) => q2.addEventListener('contextmenu', (e) => e.preventDefault()));
  $$('[data-tela-cheia]', box).forEach((b) => b.addEventListener('click', () => {
    const quadro = b.closest('figure').querySelector('.mapa-quadro');
    (quadro.requestFullscreen || quadro.webkitRequestFullscreen || (() => {})).call(quadro);
  }));
  if (!editar) return;

  // Editor de marcações
  $$('[data-marcar]', box).forEach((botao) => botao.addEventListener('click', () => {
    const m = mapas.find((x) => x.k === botao.dataset.marcar), svg = box.querySelector(`[data-svg="${m.k}"]`), ed = box.querySelector(`[data-editor="${m.k}"]`);
    if (!svg.dataset.h) return aviso('Espere a imagem do mapa carregar.', true);
    if (!OFF.online) return aviso('Para marcar o mapa é preciso internet.', true);
    botao.hidden = true;
    let lista = JSON.parse(JSON.stringify(m.marc || [])), ferramenta = 'marca:base_a', rascunho = null;
    const historico = [];
    ed.innerHTML = `<div class="mapa-ferramentas">${FERRAMENTAS_MAPA.map((f) => `<button type="button" class="btn sec mini${f.k === ferramenta ? ' ativo' : ''}" data-ferr="${f.k}"><i style="background:${f.cor}"></i>${f.rot}</button>`).join('')}</div>
      <div class="campos-form"><label>Texto da próxima marcação (opcional)<input id="mk-rotulo-${m.k}" maxlength="40" placeholder="Ex.: Objetivo 1, Bunker, Ponte"></label></div>
      <p class="vazio" data-dica>Toque no mapa para colocar a marcação.</p>
      <div class="acoes"><button class="btn sec mini" type="button" data-terminar hidden>Terminar traçado</button><button class="btn sec mini" type="button" data-desfazer>Desfazer</button>
        <button class="btn" type="button" data-salvar>Salvar marcações</button><button class="btn sec" type="button" data-cancelar>Cancelar</button></div>`;
    svg.classList.add('editando');
    const dica = () => {
      const [t] = ferramenta.split(':');
      $('[data-dica]', ed).textContent = t === 'marca' ? 'Toque no mapa para colocar a marcação.' : t === 'apagar' ? 'Toque numa marcação para apagar.' : `Toque nos pontos do ${t === 'rota' ? 'caminho' : 'contorno da área'}, na ordem, e depois em "Terminar traçado".`;
      $('[data-terminar]', ed).hidden = !(t === 'rota' || t === 'area');
    };
    const redesenhar = () => desenharMarcacoes(svg, lista, rascunho);
    const guardar = () => historico.push(JSON.stringify(lista));
    const terminar = () => {
      if (!rascunho) return;
      const min = rascunho.t === 'area' ? 3 : 2;
      if (rascunho.pts.length >= min) { guardar(); lista.push({ t: rascunho.t, tipo: rascunho.tipo, pts: rascunho.pts, ...(rascunho.rotulo ? { rotulo: rascunho.rotulo } : {}) }); }
      else if (rascunho.pts.length) aviso(rascunho.t === 'area' ? 'Uma área precisa de pelo menos 3 pontos.' : 'Uma rota precisa de pelo menos 2 pontos.', true);
      rascunho = null; redesenhar();
    };
    $$('[data-ferr]', ed).forEach((b) => b.addEventListener('click', () => {
      terminar(); ferramenta = b.dataset.ferr; $$('[data-ferr]', ed).forEach((x) => x.classList.toggle('ativo', x === b)); dica();
    }));
    const ponto = (ev) => { const r = svg.getBoundingClientRect(); return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))].map((v) => Math.round(v * 10000) / 10000); };
    const aoTocar = (ev) => {
      const [t, tipo] = ferramenta.split(':');
      if (t === 'apagar') {
        const g = ev.target.closest('[data-i]'); if (!g) return;
        guardar(); lista.splice(Number(g.dataset.i), 1); redesenhar(); return;
      }
      const rotulo = $(`#mk-rotulo-${m.k}`).value.trim().slice(0, 40);
      const [x, y] = ponto(ev);
      if (t === 'marca') {
        if (lista.length >= 150) return aviso('Limite de 150 marcações por mapa.', true);
        guardar(); lista.push({ t, tipo, x, y, ...(rotulo ? { rotulo } : {}) }); $(`#mk-rotulo-${m.k}`).value = ''; redesenhar(); return;
      }
      if (!rascunho) rascunho = { t, tipo, pts: [], rotulo };
      if (rascunho.pts.length >= 80) return aviso('Limite de 80 pontos por traçado.', true);
      rascunho.pts.push([x, y]); redesenhar();
    };
    svg.addEventListener('click', aoTocar);
    $('[data-terminar]', ed).addEventListener('click', () => { terminar(); $(`#mk-rotulo-${m.k}`).value = ''; });
    $('[data-desfazer]', ed).addEventListener('click', () => { if (rascunho && rascunho.pts.length) { rascunho.pts.pop(); if (!rascunho.pts.length) rascunho = null; } else if (historico.length) lista = JSON.parse(historico.pop()); redesenhar(); });
    const fechar = () => { svg.removeEventListener('click', aoTocar); svg.classList.remove('editando'); ed.innerHTML = ''; botao.hidden = false; desenharMarcacoes(svg, m.marc); };
    $('[data-cancelar]', ed).addEventListener('click', fechar);
    $('[data-salvar]', ed).addEventListener('click', async (e2) => {
      terminar();
      const b = e2.currentTarget; b.disabled = true;
      try {
        await q(sb.rpc('definir_marcacoes', { p_evento: eventoId, p_partida: m.partida, p_marcacoes: lista }));
        m.marc = lista; localStorage.removeItem('cdb-cache:mapas:' + eventoId);
        aviso('Marcações salvas.'); fechar(); box.querySelector(`[data-leg="${m.k}"]`).innerHTML = legendaMarcacoes(lista);
      } catch (err) { b.disabled = false; falha(err); }
    });
    dica();
  }));

  const legCx = () => { $('#mapa-leg-cx').hidden = !!$('#mapa-alvo').value; };
  $('#mapa-alvo').addEventListener('change', legCx); legCx();
  const salvar = async (path) => {
    const partida = $('#mapa-alvo').value || null;
    const antigo = partida ? partidas.find((p) => p.id === partida)?.mapa_path : ev.mapa_path;
    await q(sb.rpc('definir_mapa', { p_evento: eventoId, p_partida: partida, p_path: path, p_legenda: partida ? null : $('#mapa-legenda').value }));
    if (antigo && antigo !== path) { sb.storage.from('mapas').remove([antigo]).catch(() => {}); caches.open(CACHE_MAPAS).then((c) => c.delete('/__mapa/' + antigo)).catch(() => {}); }
    localStorage.removeItem('cdb-cache:mapas:' + eventoId);
  };
  $('#mapa-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!OFF.online) return aviso('Para enviar o mapa é preciso internet.', true);
    const arq = $('#mapa-arquivo').files[0];
    const partida = $('#mapa-alvo').value;
    try {
      if (!arq && partida) throw new Error('Escolha a imagem do mapa.');
      const path = arq ? await enviarMapa(eventoId, arq) : ev.mapa_path;
      if (!path) throw new Error('Escolha a imagem do mapa.');
      await salvar(path); aviso('Mapa salvo.'); blocoMapaMissao(alvo, eventoId, { titulo });
    } catch (err) { falha(err); }
  });
  $('#mapa-tirar').addEventListener('click', async (ev2) => {
    if (!OFF.online) return aviso('Para tirar o mapa é preciso internet.', true);
    const b = ev2.currentTarget;
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: tirar o mapa'; return; }
    try { await salvar(null); aviso('Mapa retirado.'); blocoMapaMissao(alvo, eventoId, { titulo }); } catch (err) { falha(err); }
  });
}
