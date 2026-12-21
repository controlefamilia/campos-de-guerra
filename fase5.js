/* Fase 5: XP, patentes, conquistas, temporadas, Hall dos Operadores e painel de gamificação do Admin Master. */

const TIPOS_HALL = { xp: ['Pontos de carreira', 'Pontos'], pontos: ['Pontos da temporada', 'Pontos'], objetivos: ['Objetivos', 'Objetivos'],
  especialistas: ['Especialistas (reanimações e ações)', 'Ações'], presenca: ['Presença', 'Jogos'], equipes: ['Unidades', 'Média'] };
const RARIDADE = { comum: 'Comum', rara: 'Rara', epica: 'Épica', lendaria: 'Lendária' };
const PESOS_XP = [['presenca', 'Participação confirmada'], ['vitoria', 'Vitória'], ['eliminacao', 'Eliminação verificada'], ['objetivo', 'Objetivo confirmado'], ['reanimacao', 'Reanimação simulada'], ['especialista', 'Ação de especialista'], ['fair_play', 'Fair play']];
const LIMITES_XP = [['eliminacoes', 'Eliminações que contam por partida'], ['objetivos', 'Objetivos por partida'], ['reanimacoes', 'Reanimações por partida'], ['especialista', 'Ações de especialista por partida']];
const num = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

// Insígnia própria da plataforma, desenhada pela ordem da patente: divisas até 5, depois barras e estrelas
let ORDEM_PATENTE = null;
async function insignia(nome) {
  if (!ORDEM_PATENTE) ORDEM_PATENTE = Object.fromEntries((await q(sb.from('patentes').select('ordem, nome'))).map((p) => [p.nome, p.ordem]));
  // Arte oficial das 14 patentes (aço, bronze, prata e ouro envelhecido); acima disso, cai no escudo desenhado
  const ord = ORDEM_PATENTE[nome] || 1;
  if (ord >= 1 && ord <= 14) return `<img class="insignia arte" src="${RAIZ}assets/patentes/${String(ord).padStart(2, '0')}.png" alt="Insígnia de ${esc(nome)}" width="64" height="64" loading="lazy">`;
  const o = ord, nivel = Math.min(2, Math.floor((o - 1) / 5)), n = ((o - 1) % 5) + 1;
  // Escudo próprio da plataforma. Nível 0: divisas. Nível 1: divisas com arco e barras. Nível 2: estrelas com louros.
  const divisa = (y) => `<path d="M14 ${y} L24 ${y - 6} L34 ${y}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  const estrela = (x, y, s) => `<polygon points="0,-5 1.5,-1.6 5,-1.6 2.2,0.8 3.2,4.4 0,2.2 -3.2,4.4 -2.2,0.8 -5,-1.6 -1.5,-1.6" transform="translate(${x},${y}) scale(${s})" fill="currentColor"/>`;
  let marcas = '';
  if (nivel === 0) marcas = Array.from({ length: n }, (_, i) => divisa(40 - i * 5.6)).join('');
  else if (nivel === 1) marcas = `${divisa(30)}${divisa(24.4)}${divisa(18.8)}<path d="M14 33.5 Q24 40 34 33.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`
    + Array.from({ length: n }, (_, i) => `<rect x="${24 - (n * 4.4 - 1.4) / 2 + i * 4.4}" y="41.5" width="3" height="6" rx="1" fill="currentColor"/>`).join('');
  else marcas = `<path d="M11 34 Q9 24 15 15 M37 34 Q39 24 33 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity=".8"/>
    <path d="M11.5 30l-3-1.500M12 25l-3.200-.6M13.500 20l-3-.2M36.500 30l3-1.500M36 25l3.200-.6M34.500 20l3-.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>`
    + Array.from({ length: n }, (_, i) => estrela(24 + (i - (n - 1) / 2) * (n > 3 ? 6.4 : 8), n > 3 && i % 2 ? 31 : 26, n > 3 ? 0.72 : 0.95)).join('')
    + '<path d="M17 41h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';
  return `<svg class="insignia n${nivel}" viewBox="0 0 48 56" role="img" aria-label="Insígnia de ${esc(nome)}">
    <path class="insignia-fundo" d="M24 2 44 9v21c0 12-8.500 19.500-20 24C12.500 49.500 4 42 4 30V9z" fill="currentColor" opacity=".1"/>
    <path d="M24 2 44 9v21c0 12-8.500 19.500-20 24C12.500 49.500 4 42 4 30V9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M24 6.500 40 12v18c0 9.500-6.500 15.500-16 19.500C14.500 45.500 8 39.500 8 30V12z" fill="none" stroke="currentColor" stroke-width=".8" opacity=".45"/>${marcas}</svg>`;
}
// Medalha das conquistas: o formato muda com a raridade (disco, hexágono, escudo, estrela com asas)
const MEDALHAS_ARTE = ['primeira-missao', 'veterano', 'explorador-de-campos', 'operador-noturno', 'especialista-em-objetivos', 'espirito-esportivo'];
const slugMedalha = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function medalhaIcone(raridade, nome) {
  const slug = slugMedalha(nome);
  if (MEDALHAS_ARTE.includes(slug)) return `<img class="medalha-icone arte" src="${RAIZ}assets/medalhas/${slug}.png" alt="" width="72" height="72" loading="lazy">`;
  const corpo = { comum: '<circle cx="24" cy="30" r="13"/><circle cx="24" cy="30" r="8.500" opacity=".5"/>',
    rara: '<path d="M24 16l12 7v14l-12 7-12-7V23z"/><path d="M24 23l6 3.500v7l-6 3.500-6-3.500v-7z" opacity=".5"/>',
    epica: '<path d="M24 16l13 4.500v10c0 7-5.500 11.500-13 14.500-7.500-3-13-7.500-13-14.500v-10z"/><path d="M24 23.500l1.900 4h4.300l-3.400 2.900 1.200 4.400-4-2.500-4 2.500 1.200-4.400-3.400-2.900h4.300z" fill="currentColor" stroke="none"/>',
    lendaria: '<path d="M24 15l3.600 7.600 8.400 1-6.200 5.700 1.700 8.300-7.500-4.200-7.500 4.200 1.700-8.300-6.200-5.700 8.400-1z"/><path d="M10 27c-4 0-6.500 2-7.500 5 3 .5 5.500 0 7.500-1.500M38 27c4 0 6.500 2 7.500 5-3 .5-5.500 0-7.500-1.500" opacity=".7"/><circle cx="24" cy="29" r="2.400" fill="currentColor" stroke="none"/>' }[raridade] || '<circle cx="24" cy="30" r="13"/>';
  return `<svg class="medalha-icone" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M17 3l5 11M31 3l-5 11M21 3h6" opacity=".7"/>${corpo}</svg>`;
}

// Bloco de carreira: XP, patente, barra para a próxima e conquistas. Sem nickname = o próprio jogador.
async function carreiraBloco(seletor, nickname) {
  const alvo = $(seletor); if (!alvo) return;
  const c = await q(sb.rpc('carreira', { p_nickname: nickname }));
  if (!c || !$(seletor)) return;
  const piso = c.piso || 0, teto = c.proxima?.xp_minimo, pct = teto ? Math.min(100, Math.round(((c.xp - piso) / (teto - piso)) * 100)) : 100;
  const selo = await insignia(c.patente || 'Recruta');
  if (!$(seletor)) return;
  alvo.innerHTML = `<div class="caixa"><div class="linha"><h2 class="com-insignia">${selo} ${esc(c.patente || 'Recruta')}</h2><span class="preco">${num(c.xp)} pontos</span></div>
    <div class="barra-xp" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso para a próxima patente"><i style="width:${pct}%"></i></div>
    <p class="vazio">${c.proxima ? `Faltam ${num(teto - c.xp)} pontos para ${esc(c.proxima.nome)}.` : 'Patente máxima alcançada.'} Patente é simbólica: não dá autoridade nem vantagem em jogo.</p>
    <h3>Conquistas</h3>${c.conquistas.length ? `<div class="grade">${c.conquistas.map((m) => `<div class="medalha ${m.raridade}">${medalhaIcone(m.raridade, m.nome)}<b>${esc(m.nome)}</b><span>${esc(m.descricao)}</span><span class="vazio">${RARIDADE[m.raridade]} · ${diaBR(m.em)}</span></div>`).join('')}</div>` : '<p class="vazio">Nenhuma conquista ainda.</p>'}
    ${c.extrato ? `<details><summary>Extrato de pontos</summary>${c.extrato.length ? `<div class="tabela-box"><table><thead><tr><th>Data</th><th>Jogo</th><th>Motivo</th><th>Pontos</th></tr></thead><tbody>
      ${c.extrato.map((l) => `<tr><td>${dataBR(l.em)}</td><td>${esc(l.evento || '')}</td><td>${esc(l.motivo || '')}${l.libera_em && new Date(l.libera_em) > new Date() ? ` <span class="chip alerta">libera em ${diaBR(l.libera_em)}</span>` : ''}</td><td>${l.xp > 0 ? '+' : ''}${num(l.xp)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Sem lançamentos.</p>'}
      <p class="vazio">A patente sobe só com pontos de jogo: presença registrada na portaria, resultado publicado, objetivos, fair play, destaque e campeonato. Compras pelo site contam só para o saldo de trocas. Os pontos liberam depois do prazo de contestação. Correções entram como ajuste, nunca apagando o histórico.</p></details>` : ''}</div>`;
}

async function hallPage() {
  const [temporadas, camposHall] = await Promise.all([q(sb.from('temporadas').select('*').neq('status', 'planejada').order('inicio', { ascending: false })), q(sb.from('campos').select('id, nome').eq('ativo', true).order('nome'))]);
  const ano = new Date().getFullYear();
  app.innerHTML = `${capaPagina('hall', 'Rankings oficiais', 'Hall dos Operadores', 'Rankings oficiais: só contam jogos com apuração e só aparecem operadores com perfil público.')}
    <div class="caixa"><div class="campos-form">
      <label>Ranking<select id="hl-tipo">${Object.entries(TIPOS_HALL).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label>
      <label>Período<select id="hl-periodo"><option value="">Carreira</option><option value="ano:${ano}">${ano}</option><option value="ano:${ano - 1}">${ano - 1}</option>${temporadas.map((t) => `<option value="t:${t.id}">${esc(t.nome)}${t.status === 'encerrada' ? ' (encerrada)' : ''}</option>`).join('')}</select></label>
      <label>Estado<select id="hl-uf"><option value="">Brasil</option>${opcoes(UFS)}</select></label>
      <label>Campo<select id="hl-campo"><option value="">Todos</option>${camposHall.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>
      <label>Modalidade<select id="hl-mod"><option value="">Todas</option>${opcoes(MODALIDADES)}</select></label></div>
      <div id="hl-nota"></div><div class="tabela-box"><table><thead id="hl-cab"></thead><tbody id="hl-linhas"></tbody></table></div>
      <p class="vazio" id="hl-rodape"></p></div><div id="hl-patro"></div>`;
  const desenhar = async () => {
    let tipo = $('#hl-tipo').value; const per = $('#hl-periodo').value, t = per.startsWith('t:') ? temporadas.find((x) => x.id === per.slice(2)) : null, anoSel = per.startsWith('ano:') ? +per.slice(4) : null;
    const nota = $('#hl-nota');
    faixaParceiros('hall', t?.id || null, '#hl-patro').catch(() => {});
    if (tipo === 'pontos' && !t) { nota.innerHTML = '<p class="vazio">Pontos competitivos valem dentro de uma temporada. Escolha uma temporada no período.</p>'; $('#hl-cab').innerHTML = ''; $('#hl-linhas').innerHTML = ''; $('#hl-rodape').textContent = temporadas.length ? '' : 'Ainda não há temporada aberta.'; return; }
    nota.innerHTML = t ? `${t.banner_path ? `<img class="capa-campo" src="${esc(urlMidia(t.banner_path))}" alt="">` : ''}<p><b>${esc(t.nome)}</b> · ${diaBR(t.inicio)} a ${diaBR(t.fim)} · mínimo de ${t.min_partidas} partidas válidas${t.modalidades?.length ? ' · ' + esc(t.modalidades.join(', ')) : ''}</p>${t.regulamento ? `<details><summary>Regulamento</summary><p class="regras">${esc(t.regulamento)}</p></details>` : ''}` : '';
    if (tipo === 'equipes') {
      const l = await q(sb.rpc('hall_rapido', { p_tipo: 'equipes', p_temporada: t?.id || null, p_ano: anoSel, p_uf: null, p_campo: null, p_modalidade: null }));
      $('#hl-cab').innerHTML = '<tr><th>Pos.</th><th>Unidade</th><th>Média por participação</th><th>Pontos totais</th><th>Participações</th><th>Operadores</th></tr>';
      $('#hl-linhas').innerHTML = l.map((e) => `<tr><td>${e.pos}</td><td><a href="/unidade/${e.id}">${brasaoHtml(e)} ${esc(e.nome)} <span class="vazio">[${esc(e.sigla)}]</span></a></td><td><b>${num(e.media)}</b></td><td>${num(e.pontos)}</td><td>${e.participacoes}</td><td>${e.operadores}</td></tr>`).join('') || '<tr><td colspan="6" class="vazio">Nenhuma unidade com a amostra mínima.</td></tr>';
      $('#hl-rodape').textContent = 'A ordem é pela média de pontos por participação, para o tamanho da unidade não decidir sozinho. Vale a escalação do dia de cada jogo. Mínimo de 5 participações. Desempate: pontos totais e nome.';
      return;
    }
    const l = await q(sb.rpc('hall_rapido', { p_tipo: tipo, p_temporada: t?.id || null, p_ano: anoSel, p_uf: $('#hl-uf').value || null, p_campo: $('#hl-campo').value || null, p_modalidade: $('#hl-mod').value || null }));
    $('#hl-cab').innerHTML = `<tr><th>Pos.</th><th>Operador</th><th>Patente</th><th>${TIPOS_HALL[tipo][1]}</th><th>${tipo === 'presenca' || tipo === 'xp' ? 'Jogos' : 'Partidas válidas'}</th></tr>`;
    $('#hl-linhas').innerHTML = l.map((o) => `<tr><td>${o.pos}</td><td><a href="/operador/${encodeURIComponent(o.nickname)}">${avatarHtml(o)} ${esc(o.nickname)}</a>${o.equipe ? ` <span class="vazio">[${esc(o.equipe)}]</span>` : ''}</td><td>${esc(o.patente || '')}</td>
      <td><b>${num(o.valor)}</b></td><td>${tipo === 'presenca' || tipo === 'xp' ? o.jogos : tipo === 'kd' ? `${o.partidas_kd} de ${o.partidas}` : o.partidas}</td></tr>`).join('') || '<tr><td colspan="5" class="vazio">Ninguém neste ranking ainda.</td></tr>';
    $('#hl-rodape').textContent = (tipo === 'kd' ? `K/D exige ao menos ${t ? t.min_partidas : 5} partidas com eliminações efetuadas e sofridas apuradas. ` : tipo === 'xp' ? 'XP é de carreira e não reinicia com a temporada; os filtros de período e modalidade não se aplicam a ele. ' : '')
      + 'Desempate: valor, depois partidas válidas, depois nickname. Atualizado a cada resultado publicado; fora isso, a lista é renovada a cada 10 minutos.';
  };
  ['#hl-tipo', '#hl-periodo', '#hl-uf', '#hl-campo', '#hl-mod'].forEach((s) => $(s).addEventListener('change', () => desenhar().catch(falha)));
  await desenhar();
}

/* ---------------- Admin Master: gamificação ---------------- */

async function gamificacao() {
  if (!ehAdmin()) return negado('Apenas o Admin Master configura a gamificação.');
  const [regras, patentes, temporadas, anomalias] = await Promise.all([
    q(sb.from('regras_xp').select('*').order('versao', { ascending: false })), q(sb.from('patentes').select('*').order('ordem')),
    q(sb.from('temporadas').select('*').order('inicio', { ascending: false })), q(sb.rpc('anomalias_resultados')),
  ]);
  const r = regras.find((x) => x.ativa) || regras[0];
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Gamificação</h1>
    <div class="caixa"><h2>Pontos do site</h2><p class="vazio">Desde a conta única, XP e pontos da loja são a mesma conta: os pontos de jogo definem a patente, e o saldo (pontos de jogo e compras pelo site) vale para trocas. As regras de quanto cada coisa vale ficam em <a href="#/painel/pontos">Pontos e loja de trocas</a>.</p></div>
    <details class="caixa"><summary><h2>Regras antigas de XP</h2><span class="vazio">só histórico</span></summary><h3>Regras de XP <span class="vazio">versão ${r.versao}</span></h3>
      <p class="sub">Os valores do documento são propostas: ajuste como quiser. Salvar cria uma nova versão; a anterior fica guardada. XP nunca vem de compra ou de dinheiro.</p>
      <form id="gm-xp"><div class="campos-form">${PESOS_XP.map(([k, rot]) => `<label>${rot} (XP)<input type="number" min="0" max="9999" step="1" data-peso="${k}" value="${r.pesos[k] ?? 0}" required></label>`).join('')}
        ${LIMITES_XP.map(([k, rot]) => `<label>${rot}<input type="number" min="0" max="999" step="1" data-lim="${k}" value="${r.limites[k] ?? 0}" required></label>`).join('')}
        <label>Teto de XP por jogo<input type="number" min="1" max="100000" step="1" id="gm-teto" value="${r.limite_por_evento}" required></label></div>
        <p class="vazio">Objetivo e ação de especialista são colunas separadas na súmula: oriente quem lança a não anotar o mesmo feito nas duas. Fair play não pontua para quem teve penalidade.</p>
        <div class="acoes"><button class="btn" type="submit">Salvar como nova versão</button><button class="btn sec" type="button" id="gm-recalc">Recalcular o XP de todos os jogos com a regra em vigor</button></div></form></details>
    <div class="caixa"><h2>Patentes</h2><div class="tabela-box"><table><thead><tr><th>Ordem</th><th>Nome</th><th>Pontos mínimos</th><th></th></tr></thead><tbody>
      ${patentes.map((p) => `<tr><td>${p.ordem}</td><td><input data-pt-nome="${p.ordem}" value="${esc(p.nome)}" maxlength="40" aria-label="Nome da patente ${p.ordem}"></td><td><input type="number" min="0" step="1" data-pt-xp="${p.ordem}" value="${p.xp_minimo}" aria-label="XP mínimo da patente ${p.ordem}"></td><td><button class="btn sec mini" type="button" data-pt-salvar="${p.ordem}">Salvar</button></td></tr>`).join('')}</tbody></table></div></div>
    <div class="caixa"><h2>Temporadas</h2>${temporadas.length ? temporadas.map((t) => `<div class="item-linha"><div><b>${esc(t.nome)}</b> <span class="chip ${t.status === 'ativa' ? 'ok' : t.status === 'encerrada' ? 'cinza' : 'alerta'}">${t.status}</span>
        <p class="vazio">${diaBR(t.inicio)} a ${diaBR(t.fim)} · mínimo ${t.min_partidas} partidas · vitória ${t.pontos.vitoria}, empate ${t.pontos.empate}, objetivo ${t.pontos.objetivo} (até ${t.pontos.limite_objetivos} por partida), fair play ${t.pontos.fair_play}</p></div>
        <div class="acoes">${t.status === 'planejada' ? `<button class="btn mini" type="button" data-tp-ativar="${t.id}">Abrir temporada</button>` : ''}${t.status !== 'encerrada' ? `<button class="btn sec mini" type="button" data-tp-encerrar="${t.id}">Encerrar e arquivar ranking</button>` : ''}
          <label class="btn sec mini">${t.banner_path ? 'Trocar banner' : 'Enviar banner'}<input type="file" hidden data-tp-banner="${t.id}" data-atual="${esc(t.banner_path || '')}" accept="image/jpeg,image/png,image/webp"></label></div></div>`).join('') : '<p class="vazio">Nenhuma temporada.</p>'}
      <form id="gm-tp"><h3>Nova temporada</h3><div class="campos-form">
        <label>Nome<input id="tp-nome" required minlength="3" maxlength="60"></label><label>Início<input type="date" id="tp-ini" required></label><label>Fim<input type="date" id="tp-fim" required></label>
        <label>Mínimo de partidas válidas<input type="number" id="tp-min" min="1" max="100" value="5" required></label>
        <label>Pontos por vitória<input type="number" id="tp-v" min="0" max="100" value="3" required></label><label>Por empate<input type="number" id="tp-e" min="0" max="100" value="1" required></label>
        <label>Por objetivo<input type="number" id="tp-o" min="0" max="100" value="1" required></label><label>Objetivos que contam por partida<input type="number" id="tp-lo" min="0" max="100" value="5" required></label>
        <label>Por fair play<input type="number" id="tp-f" min="0" max="100" value="1" required></label></div>
        <label>Modalidades que valem (vazio = todas)<select id="tp-mods" multiple size="4">${opcoes(MODALIDADES)}</select></label>
        <label>Regulamento público (critérios, desempates, premiação)<textarea id="tp-reg" maxlength="4000"></textarea></label>
        <button class="btn" type="submit">Criar temporada</button></form>
      <p class="vazio">Pontos de temporada usam só vitória, empate, objetivos e fair play de jogos com apuração. Eliminações ficam fora de propósito, para não premiar agressividade acima de objetivo e segurança. A pontuação reinicia a cada temporada; XP e patente não.</p></div>
    <div class="caixa"><h2>Resultados para revisar</h2><p class="sub">Sinais automáticos. Não são acusação: só apontam o que merece uma conferida.</p>
      ${anomalias.length ? anomalias.map((a) => `<div class="item-linha"><div><b>${esc(a.tipo)}</b><p class="vazio">${esc(a.evento)} · ${esc(a.detalhe || '')} · ${a.quando ? dataBR(a.quando) : ''}</p></div><div class="acoes"><a class="btn sec mini" href="#/painel/evento/${a.evento_id}/resultados">Abrir súmulas</a></div></div>`).join('') : '<p class="vazio">Nada para revisar.</p>'}</div>
    <div class="caixa"><h2>Revogar conquista</h2><form id="gm-rev" class="campos-form"><label>Nickname<input id="rv-nick" required maxlength="20"></label>
      <label>Conquista<select id="rv-chave">${(await q(sb.from('conquistas').select('chave, nome').order('ordem'))).map((c) => `<option value="${c.chave}">${esc(c.nome)}</option>`).join('')}</select></label>
      <label>Motivo (fraude comprovada, erro de lançamento)<input id="rv-motivo" required maxlength="200"></label><button class="btn sec" type="submit">Revogar</button></form></div>`;
  const acao = (fn, msg) => async (ev) => { ev?.preventDefault?.(); try { const x = await fn(ev); aviso(typeof msg === 'function' ? msg(x) : msg); rotear(); } catch (err) { falha(err); } };
  $('#gm-xp').addEventListener('submit', acao(() => q(sb.rpc('nova_regra_xp', { p_pesos: Object.fromEntries($$('[data-peso]').map((i) => [i.dataset.peso, parseInt(i.value, 10)])), p_limites: Object.fromEntries($$('[data-lim]').map((i) => [i.dataset.lim, parseInt(i.value, 10)])), p_limite_evento: parseInt($('#gm-teto').value, 10) })), (v) => `Regra de XP versão ${v} em vigor. Ela vale para os próximos lançamentos; use o recálculo para aplicar ao que já foi lançado.`));
  $('#gm-recalc').addEventListener('click', (ev) => { if (doisToques(ev.target, 'Confirmar recálculo geral')) acao(() => q(sb.rpc('recalcular_xp_tudo')), (n) => `Recálculo feito: ${n} ajustes lançados.`)(); });
  $$('[data-pt-salvar]').forEach((b) => b.addEventListener('click', acao(() => q(sb.rpc('salvar_patente', { p_ordem: +b.dataset.ptSalvar, p_nome: $(`[data-pt-nome="${b.dataset.ptSalvar}"]`).value, p_xp: parseInt($(`[data-pt-xp="${b.dataset.ptSalvar}"]`).value, 10) })), 'Patente salva.')));
  $('#gm-tp').addEventListener('submit', acao(() => q(sb.rpc('salvar_temporada', { p: { nome: $('#tp-nome').value, inicio: $('#tp-ini').value, fim: $('#tp-fim').value, min_partidas: parseInt($('#tp-min').value, 10), regulamento: $('#tp-reg').value,
    modalidades: [...$('#tp-mods').selectedOptions].map((o) => o.value), pontos: { vitoria: +$('#tp-v').value, empate: +$('#tp-e').value, objetivo: +$('#tp-o').value, fair_play: +$('#tp-f').value, limite_objetivos: +$('#tp-lo').value } } })), 'Temporada criada como planejada.'));
  $$('[data-tp-ativar]').forEach((b) => b.addEventListener('click', acao(async () => { const t = temporadas.find((x) => x.id === b.dataset.tpAtivar); return q(sb.rpc('salvar_temporada', { p: { ...t, status: 'ativa' } })); }, 'Temporada aberta.')));
  $$('[data-tp-encerrar]').forEach((b) => b.addEventListener('click', () => { if (doisToques(b, 'Confirmar: encerrar de vez')) acao(() => q(sb.rpc('encerrar_temporada', { p_temporada: b.dataset.tpEncerrar })), (n) => `Temporada encerrada. ${n} posições arquivadas.`)(); }));
  $$('[data-tp-banner]').forEach((inp) => inp.addEventListener('change', async () => {
    const arq = inp.files[0]; if (!arq) return; aviso('Enviando banner…');
    try { const p = await enviarMidia('temporadas/' + inp.dataset.tpBanner, arq, 1800); await q(sb.rpc('definir_banner_temporada', { p_temporada: inp.dataset.tpBanner, p_path: p })); apagarMidia(inp.dataset.atual); aviso('Banner salvo.'); rotear(); } catch (err) { falha(err); }
  }));
  $('#gm-rev').addEventListener('submit', acao(() => q(sb.rpc('revogar_conquista', { p_nickname: $('#rv-nick').value, p_chave: $('#rv-chave').value, p_motivo: $('#rv-motivo').value, p_revogar: true })), 'Conquista revogada.'));
}
