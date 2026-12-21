/* Fase 23: formatos de jogo (Forfun, Torneio, Rei da Colina, Liga).
   O Comando escolhe o formato no jogo; o placar, o ao vivo e a transmissão (9 telas por formato) seguem o formato.
   Carreira, XP e pontos de troca não mudam. */

const FORMATOS = {
  forfun: { nome: 'Forfun (jogo aberto)', curto: 'Forfun', txt: 'Qualquer jogador participa, sem equipe fixa. Placar por time na partida: baixas e objetivos.' },
  torneio: { nome: 'Torneio (chaveamento)', curto: 'Torneio', txt: 'Equipes em chave sorteada: oitavas, quartas, semi e final. Quem vence avança até sobrar o campeão. Os perdedores das semifinais disputam o 3º lugar.' },
  rei: { nome: 'Rei da Colina', curto: 'Rei da Colina', txt: 'Uma equipe fica na arena e enfrenta os desafiantes da fila. Quem vence continua; quem perde vai para o fim da fila.' },
  liga: { nome: 'Liga (pontos corridos)', curto: 'Liga', txt: 'Todos contra todos. Vitória, empate, derrota e objetivos somam pontos na tabela.' },
};
const TELAS_FORMATO = {
  forfun: ['Placar dos times', 'Mapa ao vivo', 'Times e operadores', 'Linha do tempo', 'Objetivos', 'Destaques', 'Cronômetro', 'Campo', 'Resumo final', 'Visão geral'],
  torneio: ['Chave completa', 'Confronto atual', 'Próximos confrontos', 'Mapa ao vivo', 'Caminho das equipes', 'Estatísticas do confronto', 'Destaques', 'Cronômetro', 'Pódio e campeão', 'Visão geral'],
  rei: ['Rei atual', 'Rei x desafiante', 'Fila de desafiantes', 'Mapa ao vivo', 'Recordes de sequência', 'Histórico de duelos', 'Destaques', 'Cronômetro', 'Campeão do dia', 'Visão geral'],
  liga: ['Classificação', 'Partida atual', 'Rodada atual', 'Próxima rodada', 'Mapa ao vivo', 'Ranking de operadores', 'Estatísticas por equipe', 'Cronômetro', 'Campeão', 'Visão geral'],
};
const NOME_FASE = { '16avos': '16 avos', oitavas: 'Oitavas', quartas: 'Quartas', semi: 'Semifinal', final: 'Final', terceiro: 'Disputa do 3º lugar', rodada: 'Rodada', duelo: 'Duelo' };
// Relógio do confronto (duelo): tempo definido pelo Comando em formato_config.tempo_min
const segConf = (c) => (c?.relogio_em ? Math.max(0, Math.floor(((c.pausado_em ? new Date(c.pausado_em) : new Date()) - new Date(c.relogio_em)) / 1000) - (c.segundos_pausados || 0)) : 0);
const tempoConf = (f) => Number(f?.config?.tempo_min) || 0;
const restaConf = (f, c) => tempoConf(f) * 60 - segConf(c);
let FM_TICK = null, FM_APITOU = {}, FM_AUDIO = null;
// O celular só libera som depois de um toque: o primeiro botão do relógio já deixa o apito pronto
function liberarSom() { try { FM_AUDIO = FM_AUDIO || new (window.AudioContext || window.webkitAudioContext)(); FM_AUDIO.resume?.(); } catch { /* sem som */ } }
function apito() {
  try { navigator.vibrate?.([400, 150, 400, 150, 600]); } catch { /* sem vibração */ }
  try { const ctx = FM_AUDIO || new (window.AudioContext || window.webkitAudioContext)(); [0, 0.45, 0.9].forEach((t) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = 880; g.gain.value = 0.18; o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.3); }); } catch { /* sem som */ }
}
const cfgLiga = (c = {}) => ({ v: Number(c.v ?? 3), e: Number(c.e ?? 1), d: Number(c.d ?? 0), obj: Number(c.obj ?? 1) });

/* ---------------- Cálculos ---------------- */
function calcFormato(f) {
  const eq = Object.fromEntries((f.equipes || []).map((x) => [x.id, x]));
  const nome = (id) => eq[id]?.nome || 'A definir';
  const cor = (id) => eq[id]?.cor || 'var(--borda-forte)';
  const cs = f.confrontos || [];
  const atual = cs.find((c) => c.status === 'ao_vivo') || cs.find((c) => c.status === 'agendado' && c.equipe_a && c.equipe_b) || [...cs].reverse().find((c) => c.status === 'encerrado') || null;
  const proximos = cs.filter((c) => c.status === 'agendado' && c.id !== atual?.id);
  // Liga: tabela
  const pts = cfgLiga(f.config);
  const tab = Object.fromEntries((f.equipes || []).map((x) => [x.id, { id: x.id, j: 0, v: 0, e: 0, d: 0, pf: 0, pc: 0, obj: 0, pts: 0 }]));
  cs.filter((c) => c.status === 'encerrado' && c.equipe_a && c.equipe_b).forEach((c) => {
    const A = tab[c.equipe_a], B = tab[c.equipe_b]; if (!A || !B) return;
    A.j++; B.j++; A.pf += c.placar_a; A.pc += c.placar_b; B.pf += c.placar_b; B.pc += c.placar_a; A.obj += c.objetivos_a; B.obj += c.objetivos_b;
    if (c.vencedor === c.equipe_a) { A.v++; B.d++; } else if (c.vencedor === c.equipe_b) { B.v++; A.d++; } else { A.e++; B.e++; }
  });
  Object.values(tab).forEach((t) => { t.pts = t.v * pts.v + t.e * pts.e + t.d * pts.d + t.obj * pts.obj; t.saldo = t.pf - t.pc; });
  const tabela = Object.values(tab).sort((a, b) => b.pts - a.pts || b.v - a.v || b.saldo - a.saldo || b.obj - a.obj || nome(a.id).localeCompare(nome(b.id)));
  // Rei da Colina: sequência
  let rei = null, seq = 0; const recorde = {}, vitorias = {};
  cs.filter((c) => c.fase === 'duelo' && c.status === 'encerrado').sort((a, b) => a.rodada - b.rodada).forEach((c) => {
    if (!c.vencedor) { rei = null; seq = 0; return; } // empate: as duas saem e fica sem rei até alguém vencer
    seq = c.vencedor === rei ? seq + 1 : 1; rei = c.vencedor;
    recorde[rei] = Math.max(recorde[rei] || 0, seq); vitorias[rei] = (vitorias[rei] || 0) + 1;
  });
  const reiAtual = (f.equipes || []).find((x) => x.fila_pos === 0)?.id || rei;
  const fila = (f.equipes || []).filter((x) => x.fila_pos != null && x.fila_pos > 0).sort((a, b) => a.fila_pos - b.fila_pos);
  // Torneio: pódio
  const final = cs.find((c) => c.fase === 'final');
  const campeao = final?.vencedor || null, vice = final?.vencedor ? (final.vencedor === final.equipe_a ? final.equipe_b : final.equipe_a) : null;
  // 3º lugar: quem vence a disputa do 3º; sem essa disputa (3 equipes ou chave antiga), os perdedores das semifinais
  const disputa3 = cs.find((c) => c.fase === 'terceiro');
  const terceiros = disputa3 ? (disputa3.vencedor ? [disputa3.vencedor] : []) : cs.filter((c) => c.fase === 'semi' && c.vencedor).map((c) => (c.vencedor === c.equipe_a ? c.equipe_b : c.equipe_a));
  return { eq, nome, cor, cs, atual, proximos, tabela, pts, rei: reiAtual, seq: reiAtual === rei ? seq : 0, recorde, vitorias, fila, campeao, vice, terceiros };
}
function rankingOperadores(registros = []) {
  const r = {};
  registros.forEach((x) => {
    if (!x.operador || !['baixa', 'objetivo'].includes(x.acao_chave)) return;
    const k = (x.numero ? '#' + x.numero + ' ' : '') + x.operador;
    r[k] = r[k] || { nome: k, time: x.faccao, baixas: 0, objetivos: 0 };
    if (x.acao_chave === 'baixa') r[k].baixas++; else r[k].objetivos++;
  });
  return Object.values(r).sort((a, b) => b.baixas + b.objetivos * 2 - (a.baixas + a.objetivos * 2));
}

/* ---------------- Peças de tela ---------------- */
const tvConfronto = (k, c, grande = false) => (c ? `<div class="tf-conf ${grande ? 'grande' : ''} ${c.status}">
  <div class="tf-lado" style="--cor:${k.cor(c.equipe_a)}"><b>${esc(k.nome(c.equipe_a))}</b>${c.vencedor === c.equipe_a ? '<em>vence</em>' : ''}</div>
  <div class="tf-placar"><span>${c.placar_a}</span><i>×</i><span>${c.placar_b}</span><small>${c.status === 'ao_vivo' ? 'AO VIVO' : c.status === 'encerrado' ? 'Encerrado' : 'A jogar'}${c.objetivos_a || c.objetivos_b ? ` · obj ${c.objetivos_a}×${c.objetivos_b}` : ''}</small></div>
  <div class="tf-lado" style="--cor:${k.cor(c.equipe_b)}"><b>${esc(k.nome(c.equipe_b))}</b>${c.vencedor === c.equipe_b ? '<em>vence</em>' : ''}</div></div>` : '<p class="vazio">Nenhum confronto montado ainda.</p>');
const tvLista = (k, lista, vazio) => (lista.length ? `<div class="tf-lista">${lista.map((c) => `<div class="tf-linha"><span class="tf-fase">${NOME_FASE[c.fase] || ''} ${c.fase === 'rodada' || c.fase === 'duelo' ? c.rodada : ''}</span>
  <b style="--cor:${k.cor(c.equipe_a)}">${esc(k.nome(c.equipe_a))}</b><span class="tf-mini">${c.status === 'agendado' ? 'x' : `${c.placar_a} × ${c.placar_b}`}</span><b style="--cor:${k.cor(c.equipe_b)}">${esc(k.nome(c.equipe_b))}</b></div>`).join('')}</div>` : `<p class="vazio">${vazio}</p>`);
function tvChave(k) {
  const fases = [...new Set(k.cs.filter((c) => c.fase !== 'rodada' && c.fase !== 'duelo').sort((a, b) => a.rodada - b.rodada).map((c) => c.rodada))];
  if (!fases.length) return '<p class="vazio">A chave aparece quando o Comando sortear a disputa.</p>';
  return `<div class="tf-chave">${fases.map((r) => { const jogos = k.cs.filter((c) => c.rodada === r && c.fase !== 'rodada' && c.fase !== 'duelo').sort((a, b) => a.ordem - b.ordem);
    return `<div class="tf-col"><h3>${NOME_FASE[jogos[0].fase]}</h3>${jogos.map((c) => `<div class="tf-jogo ${c.status}">
      ${['a', 'b'].map((l) => { const id = c['equipe_' + l]; return `<div class="${c.vencedor && c.vencedor === id ? 'ganhou' : c.vencedor ? 'perdeu' : ''}" style="--cor:${k.cor(id)}"><span>${esc(id ? k.nome(id) : c.status === 'encerrado' ? '—' : 'A definir')}</span><b>${c.status === 'agendado' ? '' : c['placar_' + l]}</b></div>`; }).join('')}</div>`).join('')}</div>`; }).join('')}</div>`;
}
function tvTabela(k) {
  if (!k.tabela.length) return '<p class="vazio">Cadastre as equipes para montar a tabela.</p>';
  return `<table class="tf-tab"><thead><tr><th>#</th><th>Equipe</th><th>P</th><th>J</th><th>V</th><th>E</th><th>D</th><th>Obj</th><th>Saldo</th></tr></thead><tbody>
    ${k.tabela.map((t, i) => `<tr><td>${i + 1}</td><td><i style="--cor:${k.cor(t.id)}"></i>${esc(k.nome(t.id))}</td><td><b>${t.pts}</b></td><td>${t.j}</td><td>${t.v}</td><td>${t.e}</td><td>${t.d}</td><td>${t.obj}</td><td>${t.saldo > 0 ? '+' : ''}${t.saldo}</td></tr>`).join('')}</tbody></table>`;
}
function tvRanking(regs) {
  const r = rankingOperadores(regs).slice(0, 10);
  return r.length ? `<ol class="tf-rank">${r.map((o) => `<li style="--cor:${o.time ? corDoTime(o.time) : 'var(--borda-forte)'}"><b>${esc(o.nome)}</b><span>${o.baixas} ${o.baixas === 1 ? 'baixa' : 'baixas'} · ${o.objetivos} obj.</span></li>`).join('')}</ol>`
    : '<p class="vazio">Os destaques aparecem conforme a arbitragem lança baixas e objetivos.</p>';
}
const tvCampeao = (k, id, sub) => (id ? `<div class="tf-campeao" style="--cor:${k.cor(id)}"><span class="tf-trofeu">🏆</span><p class="rotulo">// ${sub}</p><h2>${esc(k.nome(id))}</h2></div>` : '<p class="vazio">Ainda sem campeão definido.</p>');

/* ---------------- Transmissão: 9 telas por formato ---------------- */
let TF = null;
async function transmissaoFormato(id) {
  if (!exigirLogin()) return;
  if (typeof pararTransmissao === 'function') pararTransmissao();
  let d, f;
  try { [d, f] = await Promise.all([q(sb.rpc('transmissao_dados', { p_evento: id })), q(sb.rpc('formato_dados', { p_evento: id }))]); }
  catch (err) { return negado(err.message || 'A transmissão não está liberada para o seu login.'); }
  document.body.classList.add('tela-transmissao');
  const formato = f?.formato || 'forfun', nomes = TELAS_FORMATO[formato];
  const telao = innerWidth >= 900;
  TF = { id, d, f, tela: telao ? (f?.tv_tela || 1) : 1, seguir: telao, mapas: [] };
  app.innerHTML = `<div class="tvf">
    <header class="tv-topo"><img src="${RAIZ}assets/logo-96.webp" alt="" width="44" height="44"><div><p class="rotulo">// ${esc(FORMATOS[formato].curto)} · ${esc(d.evento?.campo || '')}</p><h1>${esc(d.evento?.titulo || 'Jogo')}</h1></div>
      <span class="tv-ao-vivo"><i></i>AO VIVO</span>
      <div class="tv-botoes"><button type="button" class="btn sec mini" id="tv-cheia">Tela cheia</button><a class="btn sec mini" href="#/painel/evento/${id}">Sair</a></div></header>
    <nav class="tvf-teclas" aria-label="Telas">${nomes.map((n, i) => `<button type="button" data-tela="${i + 1}"><kbd>F${i + 1}</kbd><span>${n}</span></button>`).join('')}
      ${f?.pode ? `<label class="tvf-seguir"><input type="checkbox" id="tvf-seguir"${telao ? ' checked' : ''}> Seguir o controle</label>` : ''}</nav>
    <div class="tvf-trilho" id="tvf-trilho">${nomes.map((n, i) => `<section class="tvf-tela" data-n="${i + 1}"><h2 class="tvf-titulo">${n}</h2><div class="tvf-conteudo" id="tvf-${i + 1}"></div></section>`).join('')}</div>
    <div class="tvf-pontos">${nomes.map((_, i) => `<i data-ponto="${i + 1}"></i>`).join('')}</div>
    <footer class="tv-rodape" id="tv-rodape"></footer></div>`;
  $('#tv-cheia').addEventListener('click', () => { const el = document.documentElement; (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.())?.catch?.(() => {}); });
  $('#tvf-seguir')?.addEventListener('change', (ev) => { TF.seguir = ev.target.checked; });
  $$('[data-tela]').forEach((b) => b.addEventListener('click', () => irTela(Number(b.dataset.tela), true)));
  // Celular: passar o dedo troca de tela (o trilho rola de lado); o ponto aceso acompanha
  const trilho = $('#tvf-trilho');
  let espera = 0;
  trilho.addEventListener('scroll', () => { clearTimeout(espera); espera = setTimeout(() => {
    if (document.body.classList.contains('tvf-telao')) return;
    const n = Math.round(trilho.scrollLeft / trilho.clientWidth) + 1; if (n !== TF.tela) { TF.tela = n; TF.mexeu = Date.now(); marcarTela(); }
  }, 80); });
  const modo = () => document.body.classList.toggle('tvf-telao', innerWidth >= 900);
  modo(); window.addEventListener('resize', modo);
  desenharTelas(true);
  irTela(TF.tela, false);
  transRelogio = setInterval(() => desenharTelas(false, true), 1000);
  transTimer = setInterval(async () => {
    if (!$('#tvf-trilho')) return pararTransmissao();
    try {
      [TF.d, TF.f] = await Promise.all([q(sb.rpc('transmissao_dados', { p_evento: id })), q(sb.rpc('formato_dados', { p_evento: id }))]);
      if (TF.seguir && TF.f.tv_tela && TF.f.tv_tela !== TF.tela && Date.now() - (TF.mexeu || 0) > 4000) irTela(TF.f.tv_tela, false);
      desenharTelas(false);
    } catch { /* tenta de novo */ }
  }, 3000);
}
// F1–F10 (ou 1–9 e 0) trocam a tela no telão
window.addEventListener('keydown', (ev) => {
  if (!$('#tvf-trilho') || ev.target.closest?.('input, textarea, select')) return;
  const m = /^F(10|[1-9])$/.exec(ev.key) || /^([0-9])$/.exec(ev.key);
  const total = $$('.tvf-tela').length;
  if (!m) { if (ev.key === 'ArrowRight') irTela(Math.min(total, TF.tela + 1), true); if (ev.key === 'ArrowLeft') irTela(Math.max(1, TF.tela - 1), true); return; }
  ev.preventDefault(); irTela(m[1] === '0' ? 10 : Number(m[1]), true);
});
function marcarTela() {
  $$('[data-tela]').forEach((b) => b.classList.toggle('ativa', Number(b.dataset.tela) === TF.tela));
  $$('[data-ponto]').forEach((b) => b.classList.toggle('ativa', Number(b.dataset.ponto) === TF.tela));
  $$('.tvf-tela').forEach((s) => s.classList.toggle('ativa', Number(s.dataset.n) === TF.tela));
  const rod = $('#tv-rodape span'); const nomeTela = TELAS_FORMATO[TF.f?.formato || 'forfun']?.[TF.tela - 1];
  if (rod && nomeTela) rod.textContent = rod.textContent.replace(/Tela \d+: .*$/, `Tela ${TF.tela}: ${nomeTela}`);
}
function irTela(n, meu) {
  if (!TF || !$('#tvf-trilho')) return;
  TF.tela = n; marcarTela();
  const s = $(`.tvf-tela[data-n="${n}"]`);
  if (!document.body.classList.contains('tvf-telao')) $('#tvf-trilho').scrollTo({ left: (n - 1) * $('#tvf-trilho').clientWidth, behavior: meu ? 'smooth' : 'auto' });
  if (s?.querySelector('.tf-mapa')) setTimeout(() => { window.dispatchEvent(new Event('resize')); TF.mapas.forEach((m) => (m?.reajustar ? m.reajustar() : m?.mapa?.invalidateSize?.())); }, 80);
  if (meu) TF.mexeu = Date.now();
  if (meu && TF.f?.pode && TF.seguir) sb.rpc('formato_tela', { p_evento: TF.id, p_tela: n }).then(() => {}, () => {});
}
function desenharTelas(primeira, soRelogio) {
  if (!TF || !$('#tvf-trilho')) return;
  const { d, f } = TF, formato = f?.formato || 'forfun', k = calcFormato(f || {});
  CORES_DO_JOGO = Object.fromEntries((d.times || []).map((t) => [t.nome, t.cor]));
  const p = partidaDaVez(d.partidas);
  const cAtual = formato !== 'forfun' && tempoConf(f) ? k.atual : null;
  const tempo = () => { if (cAtual) return relogio(Math.max(restaConf(f, cAtual), 0)); if (!p) return '--:--'; const s = segundosDaPartida(p), resta = p.duracao_min * 60 - s;
    return relogio(p.status === 'em_andamento' || p.status === 'pausada' ? Math.max(resta, 0) : p.status === 'encerrada' ? 0 : p.duracao_min * 60); };
  const relogioHtml = `<div class="tf-relogio"><div class="tv-tempo">${tempo()}</div><p class="vazio">${cAtual ? `${NOME_FASE[cAtual.fase] || ''} ${cAtual.rodada} · ${esc(k.nome(cAtual.equipe_a))} × ${esc(k.nome(cAtual.equipe_b))} · ${!cAtual.relogio_em ? 'Aguardando início' : cAtual.pausado_em ? 'Pausado' : restaConf(f, cAtual) <= 0 ? 'Tempo esgotado' : 'Em andamento'}` : p ? esc(p.nome) + ' · ' + ({ preparada: 'Aguardando início', em_andamento: 'Em andamento', pausada: 'Pausado', encerrada: 'Encerrado' }[p.status] || '') : 'Nenhuma partida criada ainda'}</p></div>`;
  $$('.tf-relogio-vivo').forEach((el) => { el.innerHTML = relogioHtml; });
  if (soRelogio) return;
  const regs = d.registros.filter((r) => !p || r.partida_id === p.id);
  const times = p?.faccoes || (d.times || []).map((t) => t.nome);
  const pontos = (fc) => regs.filter((r) => (r.tipo === 'ponto' || r.tipo === 'ocorrencia') && r.faccao === fc).reduce((t, r) => t + (r.pontos || 0), 0);
  const baixas = (fc) => regs.filter((r) => r.acao_chave === 'baixa' && r.faccao === fc).length;
  const feed = (lista) => (lista.length ? lista.slice(0, 16).map((r) => `<div class="tv-ev" style="--cor:${r.faccao ? corDoTime(r.faccao, times) : 'var(--borda-forte)'}"><span class="tv-ev-min">${relogio(r.segundo)}</span>
    <span class="tv-ev-txt">${r.acao_chave === 'baixa' ? `Baixa${r.operador ? ' de ' + esc((r.numero ? '#' + r.numero + ' ' : '') + r.operador) : ''}${r.alvo ? ' em ' + esc(r.alvo) : ''}` : r.acao_chave === 'objetivo' ? 'Objetivo: ' + esc(r.objetivo || 'cumprido') : r.acao_chave === 'infracao' ? 'Infração: ' + esc(r.infracao || '') : esc(r.acao_rotulo || r.descricao || r.tipo)}${r.faccao ? ` <em>${esc(r.faccao)}</em>` : ''}</span></div>`).join('') : '<p class="vazio">Os acontecimentos aparecem aqui em tempo real.</p>');
  const placarTimes = `<div class="tf-times">${times.map((fc) => `<div class="tv-time" style="--cor:${corDoTime(fc, times)}"><b>${esc(fc)}</b><span class="tv-pts">${pontos(fc)}</span>${p?.criterio === 'objetivo' ? `<span class="tv-bx">${regs.filter((r) => r.acao_chave === 'objetivo' && r.faccao === fc).length} obj.</span>` : `<span class="tv-bx">${baixas(fc)} ${baixas(fc) === 1 ? 'baixa' : 'baixas'}</span>`}<span class="tv-ops">${d.operadores.filter((o) => o.faccao === fc).length} em campo</span></div>`).join('') || '<p class="vazio">Os times aparecem quando a partida começar.</p>'}</div>`;
  const mapa = '<div class="tf-mapa" data-mapa></div>';
  const geral = `<div class="tf-geral"><div class="tf-geral-mapa"><div class="tf-mapa" data-mapa></div></div><div class="tf-geral-lado"><div class="tf-relogio-vivo"></div>${placarTimesMini()}<div class="tv-feed"><p class="rotulo">// Objetivos</p>${feed(d.registros.filter((r) => r.acao_chave === 'objetivo')).replace(/<p class="vazio">[^<]*<\/p>/, '<p class="vazio">Nenhum objetivo cumprido ainda.</p>')}</div></div></div>`;
  const relogioVivo = '<div class="tf-relogio-vivo"></div>';
  function placarTimesMini() {
    if (formato !== 'forfun') { const c = k.atual; if (!c) return '<p class="vazio">Nenhum confronto em campo agora.</p>';
      const lado = (id, pts) => `<div class="tv-time" style="--cor:${k.cor(id)}"><b>${esc(k.nome(id))}</b><span class="tv-pts">${pts}</span><span class="tv-ops">${d.operadores.filter((op) => op.faccao === k.nome(id)).length} em campo</span></div>`;
      return `<p class="rotulo">// Em campo · ${NOME_FASE[c.fase] || ''} ${c.fase === 'rodada' || c.fase === 'duelo' ? c.rodada : ''}</p><div class="tf-times mini">${lado(c.equipe_a, c.placar_a)}${lado(c.equipe_b, c.placar_b)}</div>`; }
    return `<div class="tf-times mini">${times.map((fc) => `<div class="tv-time" style="--cor:${corDoTime(fc, times)}"><b>${esc(fc)}</b><span class="tv-pts">${pontos(fc)}</span><span class="tv-ops">${d.operadores.filter((o) => o.faccao === fc).length} em campo · ${baixas(fc)} baixas</span></div>`).join('') || '<p class="vazio">Sem times em campo.</p>'}</div>`; }
  const timesOps = `<div class="tf-grade-times">${(d.times || []).map((t) => `<div class="tf-colt" style="--cor:${t.cor}"><h3>${esc(t.nome)}</h3>${d.operadores.filter((o) => o.faccao === t.nome).map((o) => `<span>${o.numero ? '#' + o.numero + ' ' : ''}${esc(o.nome || 'Operador')}</span>`).join('') || '<span class="vazio">—</span>'}</div>`).join('') || '<p class="vazio">Sem times ainda.</p>'}</div>`;
  const campoTela = `<div class="tf-campo"><img src="${RAIZ}assets/logo-360.webp" alt="" width="160" height="160"><h2>${esc(d.evento?.campo || '')}</h2><p>${esc(d.evento?.titulo || '')}</p><p class="vazio">Transmissão Airsoft Base Brasil · airsoftbasebrasil.com.br</p></div>`;
  const mvp = rankingOperadores(d.registros)[0];
  const resumo = `${placarTimes}${mvp ? `<div class="tf-campeao"><span class="tf-trofeu">⭐</span><p class="rotulo">// MVP</p><h2>${esc(mvp.nome)}</h2><p>${mvp.baixas} baixas · ${mvp.objetivos} objetivos</p></div>` : ''}`;
  const objetivos = feed(d.registros.filter((r) => r.acao_chave === 'objetivo'));
  const caminho = `<div class="tf-grade-times">${(f.equipes || []).map((x) => `<div class="tf-colt" style="--cor:${x.cor}"><h3>${esc(x.nome)}</h3>${k.cs.filter((c) => c.equipe_a === x.id || c.equipe_b === x.id).map((c) => `<span>${NOME_FASE[c.fase] || ''}: ${c.status === 'agendado' ? 'a jogar' : `${c.equipe_a === x.id ? c.placar_a : c.placar_b} × ${c.equipe_a === x.id ? c.placar_b : c.placar_a}`} ${c.vencedor === x.id ? '✓' : c.vencedor ? '✕' : ''}</span>`).join('') || '<span class="vazio">—</span>'}</div>`).join('')}</div>`;
  const estatConf = `${tvConfronto(k, k.atual, true)}<div class="tv-feed">${feed(regs)}</div>`;
  const reiTela = k.rei ? `<div class="tf-campeao" style="--cor:${k.cor(k.rei)}"><span class="tf-trofeu">👑</span><p class="rotulo">// Rei da Colina</p><h2>${esc(k.nome(k.rei))}</h2><p>${k.seq} ${k.seq === 1 ? 'vitória seguida' : 'vitórias seguidas'}</p></div>` : '<p class="vazio">O rei aparece quando o Comando montar a disputa.</p>';
  const recordes = Object.entries(k.recorde).sort((a, b) => b[1] - a[1]);
  const recTela = recordes.length ? `<ol class="tf-rank">${recordes.map(([idx, n]) => `<li style="--cor:${k.cor(idx)}"><b>${esc(k.nome(idx))}</b><span>${n} seguidas · ${k.vitorias[idx] || 0} vitórias no dia</span></li>`).join('')}</ol>` : '<p class="vazio">Os recordes aparecem depois do primeiro duelo.</p>';
  const campeaoDia = recordes.length ? tvCampeao(k, [...recordes].sort((a, b) => b[1] - a[1] || (k.vitorias[b[0]] || 0) - (k.vitorias[a[0]] || 0))[0][0], 'Maior sequência do dia') : '<p class="vazio">Ainda sem campeão do dia.</p>';
  const rodadaAtual = k.atual?.fase === 'rodada' ? k.atual.rodada : 1;
  const porRodada = (r) => k.cs.filter((c) => c.fase === 'rodada' && c.rodada === r);
  const estatEquipes = k.tabela.length ? `<table class="tf-tab"><thead><tr><th>Equipe</th><th>Jogos</th><th>Vitórias</th><th>Marcados</th><th>Sofridos</th><th>Objetivos</th></tr></thead><tbody>${k.tabela.map((t) => `<tr><td><i style="--cor:${k.cor(t.id)}"></i>${esc(k.nome(t.id))}</td><td>${t.j}</td><td>${t.v}</td><td>${t.pf}</td><td>${t.pc}</td><td>${t.obj}</td></tr>`).join('')}</tbody></table>` : '<p class="vazio">Sem equipes.</p>';
  const podio = k.campeao ? `<div class="tf-podio"><div class="p2"><b>${esc(k.nome(k.vice))}</b><span>2º</span></div><div class="p1" style="--cor:${k.cor(k.campeao)}"><span class="tf-trofeu">🏆</span><b>${esc(k.nome(k.campeao))}</b><span>Campeão</span></div><div class="p3"><b>${k.terceiros.map((x) => esc(k.nome(x))).join(' e ') || '—'}</b><span>3º</span></div></div>` : '<p class="vazio">O pódio aparece quando a final acabar.</p>';
  const T = {
    forfun: [placarTimes, mapa, timesOps, `<div class="tv-feed">${feed(regs)}</div>`, `<div class="tv-feed">${objetivos}</div>`, tvRanking(d.registros), relogioVivo, campoTela, resumo, geral],
    torneio: [tvChave(k), tvConfronto(k, k.atual, true), tvLista(k, k.proximos.filter((c) => c.equipe_a || c.equipe_b), 'Sem próximos confrontos.'), mapa, caminho, estatConf, tvRanking(d.registros), relogioVivo, podio, geral],
    rei: [reiTela, tvConfronto(k, k.atual, true), k.fila.length ? `<ol class="tf-rank">${k.fila.map((x) => `<li style="--cor:${x.cor}"><b>${esc(x.nome)}</b><span>${x.fila_pos}º na fila</span></li>`).join('')}</ol>` : '<p class="vazio">Fila vazia.</p>',
      mapa, recTela, tvLista(k, k.cs.filter((c) => c.status === 'encerrado').reverse(), 'Nenhum duelo encerrado ainda.'), tvRanking(d.registros), relogioVivo, campeaoDia, geral],
    liga: [tvTabela(k), tvConfronto(k, k.atual, true), tvLista(k, porRodada(rodadaAtual), 'Sem jogos nesta rodada.'), tvLista(k, porRodada(rodadaAtual + 1), 'Esta é a última rodada.'), mapa, tvRanking(d.registros), estatEquipes, relogioVivo, tvCampeao(k, k.tabela[0]?.j ? k.tabela[0].id : null, 'Líder da liga'), geral],
  }[formato];
  T.forEach((html, i) => {
    const el = $(`#tvf-${i + 1}`); if (!el) return;
    if (html === mapa) { if (primeira) el.innerHTML = mapa; return; }
    if (html === geral && !primeira) { const lado = el.querySelector('.tf-geral-lado'), novo = document.createElement('div'); novo.innerHTML = geral; if (lado) lado.innerHTML = novo.querySelector('.tf-geral-lado').innerHTML; return; }
    el.innerHTML = html;
  });
  if (primeira) $$('[data-mapa]').forEach((el) => mapaOperadores(el, { lat: d.evento?.lat, lng: d.evento?.lng }).then((m) => { TF.mapas.push(m); m?.atualizar(d.operadores, times); }).catch(() => { el.innerHTML = '<p class="vazio">Não foi possível carregar o mapa.</p>'; }));
  else TF.mapas.forEach((m) => m?.atualizar(d.operadores, times));
  desenharTelas(false, true);
  const comPos = d.operadores.filter((o) => o.lat != null).length;
  $('#tv-rodape').innerHTML = `<span>${d.operadores.length} operadores em campo · ${comPos} no mapa · Tela ${TF.tela}: ${TELAS_FORMATO[formato][TF.tela - 1]}</span><span>Airsoft Base Brasil</span>`;
}

/* ---------------- Comando: escolher o formato e montar a disputa ---------------- */
// Rei da Colina: quem entra depois de quem perde
const modoRei = (f) => { const m = f.config?.proximo === 'manual' ? 'manual' : 'auto';
  return `<div class="fm-modo"><b>Quem entra depois de quem perde</b>
    <label class="inline"><input type="radio" name="fm-proximo" value="auto"${m === 'auto' ? ' checked' : ''}> Escolha automática <small>(o próximo da fila)</small></label>
    <label class="inline"><input type="radio" name="fm-proximo" value="manual"${m === 'manual' ? ' checked' : ''}> Escolha manual <small>(o Comando escolhe na hora)</small></label></div>`; };
function ligarModoRei(alvo, id, f, recarregar) {
  $$('input[name=fm-proximo]', alvo).forEach((r) => r.addEventListener('change', async () => {
    try {
      await q(sb.rpc('formato_salvar', { p_evento: id, p_formato: f.formato, p_config: { ...(f.config || {}), proximo: r.value } }));
      // Mudou para automático com um duelo esperando desafiante: já chama o próximo da fila
      const espera = (f.confrontos || []).find((c) => c.fase === 'duelo' && c.status === 'agendado' && !c.equipe_b);
      if (r.value === 'auto' && espera) await q(sb.rpc('formato_desafiante', { p_conf: espera.id, p_equipe: null }));
      aviso(r.value === 'auto' ? 'Escolha automática: entra o próximo da fila.' : 'Escolha manual: você escolhe quem entra.'); recarregar();
    } catch (e) { falha(e); }
  }));
}

async function formatoPainel(id) {
  const alvo = $('#formato-jogo'); if (!alvo) return;
  const [f, planoFm] = await Promise.all([q(sb.rpc('formato_dados', { p_evento: id })), typeof planoDoEvento === 'function' ? planoDoEvento(id) : 'capitao']);
  const k = calcFormato(f), cfg = cfgLiga(f.config);
  const livre = (c) => c === 'forfun' || ehAdmin() || temRecurso(planoFm, c);
  const recarregar = () => formatoPainel(id).catch(falha);
  const noSorteio = new Set(k.cs.flatMap((c) => [c.equipe_a, c.equipe_b]).filter(Boolean));
  const foraDoSorteio = f.formato === 'rei' || !k.cs.length ? [] : (f.equipes || []).filter((x) => !noSorteio.has(x.id));
  const ordemSorteada = () => f.formato === 'rei'
    ? `<ol class="fm-ordem">${k.rei ? `<li style="--cor:${k.cor(k.rei)}"><b>${esc(k.nome(k.rei))}</b><span>Rei da Colina</span></li>` : ''}${k.fila.map((x) => `<li style="--cor:${x.cor}"><b>${esc(x.nome)}</b><span>${x.fila_pos}º na fila</span></li>`).join('')}</ol>`
    : f.formato === 'torneio' ? `<div class="fm-ordem-lista">${tvLista(k, k.cs.filter((c) => c.equipe_a || c.equipe_b).slice(0, 16), '')}</div>`
    : `<div class="fm-ordem-lista">${tvLista(k, k.cs.filter((c) => c.rodada === 1), '')}</div>`;
  alvo.innerHTML = `<div class="fm-tipos">${Object.entries(FORMATOS).map(([c, x]) => `<label class="adm-papel${livre(c) ? '' : ' travado'}"><input type="radio" name="fm-tipo" value="${c}"${f.formato === c ? ' checked' : ''}${livre(c) || f.formato === c ? '' : ' disabled'}><span><b>${x.nome}</b><small>${x.txt}</small>${livre(c) ? '' : `<small class="trava-tag">Plano ${NOME_PLANO[RECURSO_PLANO[c][0]]} · <a href="${RAIZ}#/planos" target="_blank" rel="noopener">ver planos</a></small>`}</span></label>`).join('')}</div>
    ${f.formato === 'liga' ? `<div class="campos-form fm-pontos"><label>Vitória<input type="number" id="fm-v" value="${cfg.v}" min="0" max="20"></label><label>Empate<input type="number" id="fm-e" value="${cfg.e}" min="0" max="20"></label><label>Derrota<input type="number" id="fm-d" value="${cfg.d}" min="0" max="20"></label><label>Objetivo cumprido<input type="number" id="fm-o" value="${cfg.obj}" min="0" max="20"></label><button class="btn sec mini" type="button" id="fm-salvar-pts">Salvar pontos</button></div>` : ''}
    ${f.formato === 'forfun' ? `<p class="vazio">No Forfun o placar é por time, direto no Jogo ao vivo (baixas, objetivos e pontos).</p>
      <div class="acoes"><button class="btn" type="button" id="fm-sortear-times">Sortear os times</button></div>
      <p class="vazio">Coloca nos times do jogo quem ainda não escolheu, equilibrando a quantidade e respeitando as vagas. Quem já escolheu continua no time dele.</p>` : `
    <h3>Equipes (${(f.equipes || []).length})</h3>
    <div class="fm-equipes">${(f.equipes || []).map((x) => `<span class="fm-eq" style="--cor:${x.cor}"><i></i>${esc(x.nome)}${x.unidade_id ? ' <small>unidade</small>' : x.time_nome ? ' <small>time</small>' : ''}<button type="button" data-fm-tirar="${x.id}" aria-label="Tirar">×</button></span>`).join('') || '<span class="vazio">Nenhuma equipe ainda.</span>'}</div>
    <div class="acoes"><button class="btn sec mini" type="button" id="fm-times">Trazer os times do jogo</button></div>
    <form class="campos-form fm-add" id="fm-unidade"><label>Unidade cadastrada<input id="fm-un-busca" placeholder="Nome ou sigla da unidade" autocomplete="off"></label><button class="btn sec mini" type="submit">Buscar</button></form><div id="fm-un-res"></div>
    <form class="campos-form fm-add" id="fm-avulsa"><label>Equipe avulsa<input id="fm-av-nome" maxlength="40" placeholder="Nome da equipe"></label><label>Cor<input type="color" id="fm-av-cor" value="#3f7fd6"></label><button class="btn sec mini" type="submit">Adicionar</button></form>
    <div class="acoes"><button class="btn" type="button" id="fm-gerar">${k.cs.length ? 'Sortear de novo' : f.formato === 'torneio' ? 'Sortear a chave' : f.formato === 'liga' ? 'Montar as rodadas' : 'Sortear o rei e a fila'}</button>
      <a class="btn sec" href="#/painel/evento/${id}/jogo">Lançar placares no Jogo ao vivo</a></div>
    ${(f.equipes || []).length < 2 ? '<p class="vazio">Cadastre pelo menos 2 equipes e depois sorteie. O jogo só começa depois do sorteio.</p>' : !k.cs.length ? '<p class="vazio">Equipes prontas? Toque em sortear antes de começar o jogo. Dá para sortear de novo enquanto nenhum confronto tiver começado.</p>' : ''}
    ${foraDoSorteio.length ? `<p class="fm-alerta">${foraDoSorteio.length} ${foraDoSorteio.length === 1 ? 'equipe entrou' : 'equipes entraram'} depois do sorteio (${foraDoSorteio.map((x) => esc(x.nome)).join(', ')}). Sorteie de novo para incluir.</p>` : ''}
    ${k.cs.length ? `<h3>Ordem sorteada</h3>${ordemSorteada()}<p class="vazio">${k.cs.length} ${k.cs.length === 1 ? 'confronto montado' : 'confrontos montados'}. ${k.cs.filter((c) => c.status === 'encerrado').length} encerrados.</p>` : ''}
    ${f.formato === 'rei' ? modoRei(f) : ''}`}
    <p class="vazio">Transmissão: F1 a F10 (ou 1 a 9 e 0) trocam a tela no telão; a F10 é a visão geral (mapa, cronômetro, objetivos e times em campo). No celular é só passar o dedo para o lado.</p>`;
  $$('input[name=fm-tipo]', alvo).forEach((r) => r.addEventListener('change', async () => {
    // Já tem disputa sorteada: trocar o formato apaga. Pede um segundo toque para confirmar.
    if (k.cs.length && alvo.dataset.trocar !== r.value) {
      alvo.dataset.trocar = r.value; $(`input[name=fm-tipo][value="${f.formato}"]`, alvo).checked = true;
      return aviso(`Trocar para ${FORMATOS[r.value].nome} apaga a disputa sorteada e os placares. Toque de novo em ${FORMATOS[r.value].nome} para confirmar.`, true);
    }
    delete alvo.dataset.trocar;
    try { await q(sb.rpc('formato_salvar', { p_evento: id, p_formato: r.value, p_config: f.config || {} })); aviso(`Formato: ${FORMATOS[r.value].nome}.`); recarregar(); } catch (e) { falha(e); }
  }));
  $('#fm-salvar-pts')?.addEventListener('click', async () => {
    try { await q(sb.rpc('formato_salvar', { p_evento: id, p_formato: f.formato, p_config: { ...f.config, v: +$('#fm-v').value, e: +$('#fm-e').value, d: +$('#fm-d').value, obj: +$('#fm-o').value } })); aviso('Pontos da liga salvos.'); recarregar(); } catch (e) { falha(e); }
  });
  $('#fm-times')?.addEventListener('click', async () => { try { const n = await q(sb.rpc('formato_importar_times', { p_evento: id })); aviso(n ? `${n} ${n === 1 ? 'time trazido' : 'times trazidos'}.` : 'Os times do jogo já estão na lista (ou o jogo não tem times).'); recarregar(); } catch (e) { falha(e); } });
  $$('[data-fm-tirar]', alvo).forEach((b) => b.addEventListener('click', async () => { try { await q(sb.rpc('formato_equipe_remover', { p_equipe: b.dataset.fmTirar })); recarregar(); } catch (e) { falha(e); } }));
  $('#fm-avulsa')?.addEventListener('submit', async (ev) => { ev.preventDefault(); const n = $('#fm-av-nome').value.trim(); if (!n) return;
    try { await q(sb.rpc('formato_equipe', { p_evento: id, p_nome: n, p_cor: $('#fm-av-cor').value, p_unidade: null, p_time: null })); recarregar(); } catch (e) { falha(e); } });
  $('#fm-unidade')?.addEventListener('submit', async (ev) => { ev.preventDefault();
    try {
      const l = await q(sb.rpc('buscar_equipes', { p_termo: $('#fm-un-busca').value.trim(), p_uf: null, p_recrutando: false }));
      $('#fm-un-res').innerHTML = l.length ? `<div class="fm-equipes">${l.slice(0, 12).map((u) => `<button type="button" class="fm-eq" data-fm-un="${u.id}" data-nome="${esc(u.nome)}"><i></i>${esc(u.nome)} <small>${esc(u.sigla || '')}</small> +</button>`).join('')}</div>` : '<p class="vazio">Nenhuma unidade encontrada.</p>';
      $$('[data-fm-un]').forEach((b) => b.addEventListener('click', async () => { try { await q(sb.rpc('formato_equipe', { p_evento: id, p_nome: b.dataset.nome, p_cor: '#B5A181', p_unidade: b.dataset.fmUn, p_time: null })); recarregar(); } catch (e) { falha(e); } }));
    } catch (e) { falha(e); }
  });
  $('#fm-sortear-times')?.addEventListener('click', async () => {
    try {
      const r = await q(sb.rpc('formato_sortear_times', { p_evento: id }));
      aviso(`${r.sorteados ? `${r.sorteados} ${r.sorteados === 1 ? 'operador sorteado' : 'operadores sorteados'} nos times.` : 'Ninguém para sortear.'}${r.sem_vaga ? ` ${r.sem_vaga} ${r.sem_vaga === 1 ? 'ficou' : 'ficaram'} sem time: os times estão cheios. Aumente as vagas dos times e sorteie de novo.` : ''}`, !!r.sem_vaga); recarregar();
    } catch (e) { falha(e); }
  });
  ligarModoRei(alvo, id, f, recarregar);
  $('#fm-gerar')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (k.cs.length && b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: apagar placares e sortear de novo'; return; }
    try { await q(sb.rpc('formato_gerar', { p_evento: id })); aviso('Disputa montada.'); recarregar(); } catch (e) { falha(e); }
  });
}

/* ---------------- Jogo ao vivo: placar dos confrontos ---------------- */
async function formatoAoVivo(id) {
  const alvo = $('#formato-ao-vivo'); if (!alvo) return;
  const f = await q(sb.rpc('formato_dados', { p_evento: id })).catch(() => null);
  if (!f || f.formato === 'forfun' || !f.pode) { alvo.innerHTML = ''; return; }
  const k = calcFormato(f);
  const recarregar = () => formatoAoVivo(id).catch(falha);
  const abertos = k.cs.filter((c) => c.status !== 'encerrado' && c.equipe_a && c.equipe_b);
  const c = k.cs.find((x) => x.status === 'ao_vivo') || abertos[0];
  const espera = f.formato === 'rei' ? k.cs.find((x) => x.fase === 'duelo' && x.status === 'agendado' && !x.equipe_b) : null;
  const perdeu = espera ? (() => { const ant = k.cs.find((x) => x.fase === 'duelo' && x.rodada === espera.rodada - 1); return ant ? (ant.vencedor === ant.equipe_a ? ant.equipe_b : ant.equipe_a) : null; })() : null;
  const ultimo = [...k.cs].filter((x) => x.status === 'encerrado' && x.equipe_b).sort((a, b) => new Date(b.encerrado_em) - new Date(a.encerrado_em))[0];
  const ctrl = (lado) => `<div class="fm-ctrl" style="--cor:${k.cor(c['equipe_' + lado])}"><b>${esc(k.nome(c['equipe_' + lado]))}</b>
    <div class="fm-num"><button type="button" class="btn sec mini" data-mais="placar_${lado}" data-d="-1">−</button><span>${c['placar_' + lado]}</span><button type="button" class="btn mini" data-mais="placar_${lado}" data-d="1">+</button></div>
    <div class="fm-num obj"><small>Objetivos</small><button type="button" class="btn sec mini" data-mais="objetivos_${lado}" data-d="-1">−</button><span>${c['objetivos_' + lado]}</span><button type="button" class="btn sec mini" data-mais="objetivos_${lado}" data-d="1">+</button></div></div>`;
  alvo.innerHTML = `<div class="caixa"><div class="linha"><h2>${esc(FORMATOS[f.formato].curto)}: placar</h2><a class="btn sec mini" href="#/painel/evento/${id}/transmissao">Abrir transmissão</a></div>
    ${f.formato === 'rei' ? modoRei(f) : ''}
    ${espera ? `<div class="fm-escolha"><p><b>${esc(k.nome(perdeu))}</b> perdeu e sai do campo. Quem entra contra <b>${esc(k.nome(espera.equipe_a))}</b>?</p>
      <div class="fm-equipes">${k.fila.filter((x) => x.id !== espera.equipe_a).map((x) => `<button type="button" class="fm-eq" style="--cor:${x.cor}" data-fm-entra="${x.id}"><i></i>${esc(x.nome)} <small>${x.fila_pos}º</small></button>`).join('')}</div>
      <button class="btn sec mini" type="button" data-fm-entra="">Próximo da fila</button></div>` : ''}
    ${!k.cs.length ? `<p class="vazio">A disputa ainda não foi sorteada. ${(f.equipes || []).length >= 2 ? `${(f.equipes || []).length} equipes cadastradas.` : 'Cadastre pelo menos 2 equipes em "Formato do jogo".'}</p>${(f.equipes || []).length >= 2 ? `<button class="btn" type="button" id="fm-sortear-vivo">${f.formato === 'torneio' ? 'Sortear a chave' : f.formato === 'liga' ? 'Montar as rodadas' : 'Sortear o rei e a fila'}</button>` : ''}`
      : c ? `<p class="rotulo">// ${NOME_FASE[c.fase] || ''} ${c.fase === 'rodada' || c.fase === 'duelo' ? c.rodada : ''} · ${c.status === 'ao_vivo' ? 'ao vivo' : 'próximo'}</p>
        <div class="fm-placar">${ctrl('a')}<i>×</i>${ctrl('b')}</div>
        <div class="fm-relogio"><span class="fm-tempo" id="fm-tempo">--:--</span><small id="fm-tempo-txt"></small>
          <div class="fm-rel-bts">${!c.relogio_em ? `<button type="button" class="btn mini" data-rel="iniciar">Iniciar tempo</button>` : c.pausado_em ? `<button type="button" class="btn mini" data-rel="retomar">Retomar</button>` : `<button type="button" class="btn sec mini" data-rel="pausar">Pausar</button>`}${c.relogio_em ? `<button type="button" class="btn sec mini" data-rel="zerar">Zerar</button>` : ''}</div>
          <label class="fm-tempo-cfg">Tempo de cada ${f.formato === 'rei' ? 'duelo' : 'confronto'}<select id="fm-tempo-min">${[['', 'Sem limite'], ...[1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30].map((m) => [String(m), m + ' min'])].map(([v, r]) => `<option value="${v}"${String(f.config?.tempo_min ?? '') === v ? ' selected' : ''}>${r}</option>`).join('')}</select></label></div>
        <div class="acoes"><button class="btn" type="button" id="fm-encerrar">Encerrar e definir vencedor</button>${ultimo ? `<button class="btn sec mini" type="button" id="fm-reabrir">Reabrir o último encerrado</button>` : ''}</div>`
      : espera ? '' : `<p class="vazio">Todos os confrontos foram encerrados.</p>${ultimo ? '<button class="btn sec mini" type="button" id="fm-reabrir">Reabrir o último encerrado</button>' : ''}`}
    ${abertos.length > 1 ? `<details><summary>Próximos (${abertos.length - 1})</summary>${tvLista(k, abertos.filter((x) => x.id !== c?.id), '')}</details>` : ''}</div>`;
  $$('[data-mais]', alvo).forEach((b) => b.addEventListener('click', async () => {
    const v = { placar_a: c.placar_a, placar_b: c.placar_b, objetivos_a: c.objetivos_a, objetivos_b: c.objetivos_b };
    v[b.dataset.mais] = Math.max(0, v[b.dataset.mais] + Number(b.dataset.d));
    try { await q(sb.rpc('formato_placar', { p_conf: c.id, p_a: v.placar_a, p_b: v.placar_b, p_obj_a: v.objetivos_a, p_obj_b: v.objetivos_b })); recarregar(); } catch (e) { falha(e); }
  }));
  ligarModoRei(alvo, id, f, recarregar);
  $$('[data-fm-entra]', alvo).forEach((b) => b.addEventListener('click', async () => {
    try { const r = await q(sb.rpc('formato_desafiante', { p_conf: espera.id, p_equipe: b.dataset.fmEntra || null })); aviso(`${k.nome(r.equipe_b)} entra no campo.`); recarregar(); } catch (e) { falha(e); }
  }));
  $('#fm-sortear-vivo')?.addEventListener('click', async () => { try { await q(sb.rpc('formato_gerar', { p_evento: id })); aviso('Disputa sorteada.'); recarregar(); } catch (e) { falha(e); } });
  const empatado = c && c.placar_a === c.placar_b && c.objetivos_a === c.objetivos_b;
  $('#fm-encerrar')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = empatado && f.formato === 'rei' ? `Confirmar empate ${c.placar_a} × ${c.placar_b}: as duas saem` : `Confirmar: ${c.placar_a} × ${c.placar_b}`; return; }
    try { const r = await q(sb.rpc('formato_encerrar', { p_conf: c.id })); aviso(r.vencedor ? `Vitória de ${k.nome(r.vencedor)}.` : f.formato === 'rei' ? 'Empate: ninguém pontua. As duas equipes saem e entram as próximas da fila.' : 'Empate registrado.'); recarregar(); } catch (e) { falha(e); }
  });
  // Relógio do duelo
  clearInterval(FM_TICK);
  if (c && $('#fm-tempo', alvo)) {
    const lim = tempoConf(f);
    const tic = () => {
      const el = $('#fm-tempo', alvo); if (!el) { clearInterval(FM_TICK); return; }
      const resta = restaConf(f, c), corre = c.relogio_em && !c.pausado_em;
      el.textContent = lim ? relogio(Math.max(resta, 0)) : relogio(segConf(c));
      el.classList.toggle('esgotado', !!(lim && c.relogio_em && resta <= 0));
      el.classList.toggle('alerta', !!(lim && corre && resta > 0 && resta <= 30));
      $('#fm-tempo-txt', alvo).textContent = !c.relogio_em ? (lim ? 'Toque em Iniciar quando o duelo começar' : 'Sem limite de tempo: o relógio só conta') : c.pausado_em ? 'Pausado' : lim && resta <= 0 ? 'Tempo esgotado' : lim ? 'Tempo restante' : 'Tempo de jogo';
      if (lim && corre && resta <= 0 && !FM_APITOU[c.id + c.relogio_em]) { FM_APITOU[c.id + c.relogio_em] = true; apito(); }
    };
    tic(); FM_TICK = setInterval(tic, 500);
  }
  $$('[data-rel]', alvo).forEach((b) => b.addEventListener('click', async () => {
    liberarSom(); b.disabled = true;
    try { await q(sb.rpc('formato_relogio', { p_conf: c.id, p_acao: b.dataset.rel })); recarregar(); } catch (e) { b.disabled = false; falha(e); }
  }));
  $('#fm-tempo-min', alvo)?.addEventListener('change', async (ev) => {
    liberarSom();
    const v = ev.target.value === '' ? null : Number(ev.target.value), cfg = { ...(f.config || {}) };
    if (v) cfg.tempo_min = v; else delete cfg.tempo_min;
    try { await q(sb.rpc('formato_salvar', { p_evento: id, p_formato: f.formato, p_config: cfg })); aviso(v ? `Tempo de cada ${f.formato === 'rei' ? 'duelo' : 'confronto'}: ${v} min.` : 'Sem limite de tempo.'); recarregar(); } catch (e) { falha(e); }
  });
  $('#fm-reabrir')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: reabrir'; return; }
    try { await q(sb.rpc('formato_reabrir', { p_conf: ultimo.id })); aviso('Confronto reaberto.'); recarregar(); } catch (e) { falha(e); }
  });
}

/* ---------------- Página pública do jogo: formato e disputa ---------------- */
async function formatoPublico(id, el) {
  if (!el) return;
  const f = await q(sb.rpc('formato_dados', { p_evento: id })).catch(() => null);
  if (!f || f.formato === 'forfun') return;
  const k = calcFormato(f);
  el.innerHTML = `<div class="caixa"><div class="linha"><h2>${esc(FORMATOS[f.formato].nome)}</h2><span class="chip">${(f.equipes || []).length} equipes</span></div><p class="vazio">${FORMATOS[f.formato].txt}</p>
    ${!k.cs.length ? '<p class="vazio">A disputa é montada pelo Comando antes do jogo.</p>' : f.formato === 'torneio' ? tvChave(k) : f.formato === 'liga' ? tvTabela(k)
      : `${k.rei ? `<p>Rei atual: <b>${esc(k.nome(k.rei))}</b> · ${k.seq} seguidas</p>` : ''}${tvLista(k, k.cs.slice(-6).reverse(), '')}`}</div>`;
}
