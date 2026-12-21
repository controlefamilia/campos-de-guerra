/* Fase 8: jogo ao vivo. Partidas com cronômetro, placar por facção e registros em tempo real (pontos, ocorrências com foto, notas). */

const relogio = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? String(h).padStart(2, '0') + ':' : '') + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0'); };
const segundosDaPartida = (p) => (p.iniciada_em ? Math.max(0, Math.floor((new Date(p.encerrada_em || p.pausada_em || Date.now()) - new Date(p.iniciada_em)) / 1000) - (p.segundos_pausados || 0)) : 0);
const STATUS_PARTIDA = { preparada: ['Preparada', 'cinza'], em_andamento: ['Em andamento', 'ok'], pausada: ['Pausada', 'alerta'], encerrada: ['Encerrada', 'cinza'] };
let jogoTimer = null, jogoSinc = null;
// Modos em que a baixa vale ponto no placar (o árbitro pode ligar ou desligar em cada partida)
const MODOS_COM_BAIXA = ['CQB', 'Speedsoft', 'Skirmish'];
const INFRACOES = ['Não assumiu a baixa (hit não declarado)', 'Tiro às cegas (blind fire)', 'Disparo abaixo da distância mínima', 'Réplica acima do limite de FPS',
  'Tirou a proteção dos olhos em jogo', 'Saiu da área de jogo', 'Desrespeito à arbitragem', 'Conduta antidesportiva ou ofensa', 'Equipamento ou munição proibidos', 'Outra infração'];
const CHAVES_LANCAMENTO = ['objetivo', 'missao', 'penalidade']; // viram lançamentos com time e operador
const ROT_LANC = { baixa: 'Baixa', rendicao: 'Rendição', objetivo: 'Objetivo cumprido', falha: 'Falha de objetivo ou missão', infracao: 'Infração' };
function pararJogo() { clearInterval(jogoTimer); clearInterval(jogoSinc); jogoTimer = jogoSinc = null; }
window.addEventListener('hashchange', pararJogo);

async function jogoAoVivo(id) {
  if (!exigirLogin()) return;
  pararJogo();
  const [e, perms] = await comCache('jogo-base:' + id, async () => {
    const ev = await q(sb.from('eventos').select('id, titulo, modalidade, data_inicio, limites_fps, escolha_time, campo:campos(id, nome, limites_fps)').eq('id', id).maybeSingle());
    return [ev, ev?.campo ? await q(sb.rpc('minhas_permissoes', { p_campo: ev.campo.id })) : []];
  });
  const conduz = perms.includes('jogo.conduzir'), registra = conduz || perms.includes('jogo.registrar');
  if (!e || !registra) return negado('O jogo ao vivo não está liberado para o seu login neste jogo.');
  let regra = (await comCache('jogo-regra:' + e.modalidade, () => q(sb.from('modalidade_regras').select('*').eq('modalidade', e.modalidade).maybeSingle()))) || { duracao_min: 60, faccoes: ['Alfa', 'Bravo'], acoes: [{ chave: 'ponto', rotulo: 'Ponto', pontos: 1 }] };
  const timesDoEvento = await q(sb.from('jogo_times').select('nome').eq('evento_id', id).order('ordem')).catch(() => []);
  if (timesDoEvento.length) regra = { ...regra, faccoes: timesDoEvento.map((t) => t.nome) };
  let partidas = [], atual = null, registros = [], destaques = [], presentes = [];
  const TIPO_DESTAQUE = { jogo: 'Destaque do jogo', objetivo: 'Destaque em objetivos', fair_play: 'Destaque de fair play' };

  app.innerHTML = `<a class="voltar" href="#/painel/evento/${id}">← ${esc(e.titulo)}</a>
    <span class="chip">${esc(e.modalidade)}</span><h1>Jogo ao vivo</h1>
    <div class="meta">${esc(e.campo.nome)} · ${dataBR(e.data_inicio)}</div>
    ${(() => { const lim = e.limites_fps || e.campo.limites_fps || {}; const t = CLASSES_FPS.filter((k) => lim[k.k]).map((k) => `${k.rot} ${numBR(lim[k.k])}${lim[k.k + '_m'] ? ' (' + lim[k.k + '_m'] + ' m)' : ''}`).join(' · ');
      return `<p class="vazio">Limites de FPS ${e.limites_fps ? 'deste jogo' : '(padrão do campo)'}: ${t ? esc(t) + ' FPS com BB 0,20 g' : 'não informados'}</p>`; })()}
    ${conduz ? '<details class="caixa jg-times-caixa"><summary><h2>Montar os times</h2><span class="vazio">Quem já entrou pela portaria: toque no time de cada um</span></summary><div id="times-jogo"><p class="carregando">Carregando…</p></div></details>' : ''}
    <div id="jg-partidas"></div><div class="jg-grade"><div class="caixa" id="jg-ao-vivo"></div><div id="jg-painel"></div></div><div id="formato-ao-vivo"></div><div id="jg-mapa"></div>`;
  if (conduz && typeof formatoAoVivo === 'function') formatoAoVivo(id).catch(() => {});
  blocoMapaMissao('#jg-mapa', id).catch(() => {});
  if (typeof mapaAoVivoNoJogo === 'function') mapaAoVivoNoJogo(id).catch(() => {});
  if (conduz && typeof timesDoJogoPainel === 'function') {
    const caixaTimes = $('.jg-times-caixa');
    const abrirTimes = () => timesDoJogoPainel({ id, modalidade: e.modalidade, escolha_time: e.escolha_time, podeModo: false }).catch(falha);
    caixaTimes?.addEventListener('toggle', () => { if (caixaTimes.open) abrirTimes(); });
    if (e.escolha_time !== 'online') { caixaTimes.open = true; }
  }

  // Aplica por cima dos dados o que este aparelho fez sem internet e ainda não enviou
  const segundosEm = (p, quando) => (p.iniciada_em ? Math.max(0, Math.floor((Math.min(new Date(p.encerrada_em || p.pausada_em || quando), new Date(quando)) - new Date(p.iniciada_em)) / 1000) - (p.segundos_pausados || 0)) : 0);
  const aplicarFilaJogo = () => {
    for (const op of lerFila().filter((o) => o.args?.evento === id && (o.tipo === 'jogo_controle' || o.tipo === 'jogo_registro' || o.tipo === 'jogo_lancar'))) {
      const p = partidas.find((x) => x.id === op.args.partida); if (!p) continue;
      const q2 = op.quando;
      if (op.tipo === 'jogo_controle') {
        const a2 = op.args.acao; let tipo = null;
        if (a2 === 'iniciar' && p.status === 'preparada') { Object.assign(p, { status: 'em_andamento', iniciada_em: q2 }); tipo = 'inicio'; }
        else if (a2 === 'pausar' && p.status === 'em_andamento') { Object.assign(p, { status: 'pausada', pausada_em: q2 }); tipo = 'pausa'; }
        else if (a2 === 'retomar' && p.status === 'pausada') { Object.assign(p, { status: 'em_andamento', segundos_pausados: (p.segundos_pausados || 0) + Math.max(0, Math.floor((new Date(q2) - new Date(p.pausada_em)) / 1000)), pausada_em: null }); tipo = 'retomada'; }
        else if (a2 === 'encerrar' && (p.status === 'em_andamento' || p.status === 'pausada')) { Object.assign(p, { status: 'encerrada', encerrada_em: p.pausada_em || q2, pausada_em: null }); tipo = 'fim'; }
        if (tipo && atual?.id === p.id) registros.unshift({ id: op.id, tipo, segundo: segundosEm(p, q2), em: q2, pendente: true, autor: { nome: perfil?.nome } });
      } else if (op.tipo === 'jogo_lancar' && atual?.id === p.id) {
        const a3 = op.args, obj = (p.objetivos || [])[a3.objetivo];
        registros.unshift({ id: op.id, tipo: a3.tipo === 'infracao' ? 'ocorrencia' : 'ponto', acao_chave: a3.tipo, acao_rotulo: ROT_LANC[a3.tipo] || 'Infração',
          faccao: a3.faccao || null, ingresso_id: a3.ingresso || null, alvo_ingresso_id: a3.alvo || null, objetivo: obj?.nome, infracao: a3.infracao,
          pontos: a3.tipo === 'baixa' || a3.tipo === 'rendicao' ? (p.pontos_baixa || 1) : a3.tipo === 'objetivo' ? (obj?.pontos || 0) : a3.tipo === 'falha' ? -Math.abs(p.pontos_falha ?? 1) : -Math.abs(a3.penalidade || 0), gravidade: a3.tipo === 'infracao' ? (a3.gravidade || 'media') : null,
          segundo: segundosEm(p, q2), em: q2, pendente: true, registrado_por: user.id, autor: { nome: perfil?.nome } });
      } else if (atual?.id === p.id) {
        const ac = (p.acoes || []).find((x) => x.chave === op.args.acao_chave);
        registros.unshift({ id: op.id, tipo: op.args.tipo, faccao: op.args.faccao || null, acao_rotulo: ac?.rotulo, pontos: op.args.tipo === 'ponto' ? (ac?.pontos || 0) : 0, descricao: op.args.descricao, gravidade: op.args.tipo === 'ocorrencia' ? (op.args.gravidade || 'leve') : null,
          foto_local: op.args.foto_local || null, segundo: segundosEm(p, q2), em: q2, pendente: true, registrado_por: user.id, autor: { nome: perfil?.nome } });
      }
    }
    registros.sort((x, y) => String(y.em).localeCompare(String(x.em)));
  };
  const escolher = () => {
    if (atual) atual = partidas.find((p) => p.id === atual.id) || null;
    if (!atual) atual = partidas.find((p) => p.status === 'em_andamento' || p.status === 'pausada') || partidas[partidas.length - 1] || null;
  };
  const carregar = async () => {
    const cache = lerCache('jogo:' + id) || { partidas: [], regs: {}, dest: {}, presentes: [] };
    if (OFF.online) {
      try {
        partidas = await q(sb.from('partidas').select('*').eq('evento_id', id).order('ordem'));
        escolher();
        registros = atual ? await q(sb.from('partida_registros').select('*, autor:profiles!partida_registros_registrado_por_fkey(nome)').eq('partida_id', atual.id).order('em', { ascending: false }).limit(200)) : [];
        destaques = atual ? await q(sb.from('partida_destaques').select('id, tipo, motivo, ingresso_id').eq('partida_id', atual.id).eq('anulado', false)) : [];
        try { presentes = (await q(sb.rpc('operadores_do_jogo', { p_evento: id }))).filter((o) => o.checkin_em).map((o) => ({ ...o, participante_nome: o.nome })).sort((a, b) => String(a.participante_nome).localeCompare(String(b.participante_nome))); } catch { /* sem acesso à lista: lança sem operador */ }
        cache.partidas = partidas; if (atual) { cache.regs[atual.id] = registros; cache.dest[atual.id] = destaques; } cache.presentes = presentes;
        guardarCache('jogo:' + id, cache);
        partidas = JSON.parse(JSON.stringify(partidas)); escolher(); registros = [...registros];
        aplicarFilaJogo(); return;
      } catch (err) { if (!ehFalhaDeRede(err)) throw err; marcarOffline(); }
    }
    if (!cache.partidas.length) throw new Error('Sem conexão e sem dados deste jogo guardados neste aparelho. Abra o jogo ao vivo uma vez com internet para ele funcionar offline.');
    partidas = JSON.parse(JSON.stringify(cache.partidas)); escolher();
    registros = [...(cache.regs[atual?.id] || [])]; destaques = cache.dest[atual?.id] || []; presentes = cache.presentes || [];
    aplicarFilaJogo();
  };
  const fotoUrl = async (path) => (await sb.storage.from('jogo').createSignedUrl(path, 600)).data?.signedUrl;

  const desenharLista = () => {
    if (!$('#jg-partidas')) return; // saiu da tela antes de terminar de carregar
    $('#jg-partidas').innerHTML = `<div class="caixa"><div class="linha"><h2>Partidas</h2><span class="vazio">${partidas.length} ${partidas.length === 1 ? 'partida' : 'partidas'}</span></div>
      ${partidas.length ? `<div class="jg-abas" role="tablist">${partidas.map((p) => `<button type="button" role="tab" aria-selected="${atual?.id === p.id}" class="${atual?.id === p.id ? 'ativa' : ''}" data-partida="${p.id}">${esc(p.nome)} <span class="chip ${STATUS_PARTIDA[p.status][1]}">${STATUS_PARTIDA[p.status][0]}</span></button>`).join('')}</div>` : '<p class="vazio">Nenhuma partida criada. Crie a primeira para liberar o cronômetro.</p>'}
      ${conduz ? `<details${partidas.length ? '' : ' open'}><summary>Nova partida</summary><form id="jg-nova" class="campos-form">
        <label>Nome da partida<input id="jn-nome" required maxlength="80" value="Partida ${partidas.length + 1}"></label>
        <label>Como a partida termina<select id="jn-crit"><option value="tempo">Por tempo (placar por pontos)</option><option value="objetivo">Por objetivo (vence quem cumprir mais vezes)</option></select></label>
        <label><span id="jn-dur-rot">Duração prevista (minutos)</span><input type="number" id="jn-dur" min="1" max="2880" required value="${regra.duracao_min}"></label>
        <label>Facções (separe por vírgula)<input id="jn-fac" required value="${esc(regra.faccoes.join(', '))}"></label>
        <label>Objetivos da partida (um por linha; os pontos depois do sinal de igual)<textarea id="jn-obj" rows="3" placeholder="Ex.: Resgatar o refém = 100">${esc((regra.acoes || []).filter((a) => a.chave === 'objetivo' || a.chave === 'missao').map((a) => `${a.rotulo} = ${a.pontos}`).join('\n'))}</textarea></label>
        <label class="inline"><input type="checkbox" id="jn-baixas"${MODOS_COM_BAIXA.includes(e.modalidade) ? ' checked' : ''}> Contar baixas no placar</label>
        <label>Pontos por baixa ou rendição<input type="number" id="jn-pb" min="0" max="1000" step="1" value="1"></label>
        <label>Quem leva a baixa perde<input type="number" id="jn-pm" min="0" max="1000" step="1" value="1"></label>
        <label>Falha de objetivo ou missão tira<input type="number" id="jn-pf" min="0" max="1000" step="1" value="1"></label>
        <button class="btn" type="submit">Criar partida</button></form>
        </details>` : ''}</div>`;
    $$('[data-partida]').forEach((b) => b.addEventListener('click', async () => { atual = partidas.find((p) => p.id === b.dataset.partida); await carregar(); desenhar(); }));
    // Por objetivo: a rodada vai até um time cumprir o objetivo; cada objetivo vale 1 e o placar é quantas vezes cada time cumpriu
    $('#jn-crit')?.addEventListener('change', (ev) => {
      const obj = ev.target.value === 'objetivo';
      $('#jn-dur-rot').textContent = obj ? 'Tempo máximo do jogo (minutos)' : 'Duração prevista (minutos)';
      if (obj) { $('#jn-baixas').checked = false; $('#jn-pf').value = 0; $('#jn-pm').value = 0; $('#jn-obj').value = 'Cumprir o objetivo = 1'; }
    });
    $('#jg-nova')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const faccoes = $('#jn-fac').value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6);
      if (faccoes.length < 1) return aviso('Informe ao menos uma facção.', true);
      try {
        const pontosObj = (regra.acoes || []).find((a) => a.chave === 'objetivo')?.pontos || 1;
        const objetivos = $('#jn-obj').value.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 30).map((l) => {
          const [nome, pts] = l.split('='); const n = parseInt(String(pts || '').trim(), 10);
          return { nome: nome.trim().slice(0, 120), pontos: Number.isFinite(n) ? n : pontosObj };
        }).filter((o) => o.nome);
        const [nova] = await q(sb.from('partidas').insert({ evento_id: id, nome: $('#jn-nome').value.trim(), ordem: partidas.length + 1, modalidade: e.modalidade, duracao_min: +$('#jn-dur').value, faccoes, criterio: $('#jn-crit').value,
          acoes: objetivos.length ? (regra.acoes || []).filter((a) => !CHAVES_LANCAMENTO.includes(a.chave)) : regra.acoes, objetivos,
          conta_baixas: $('#jn-baixas').checked, pontos_baixa: Math.max(0, parseInt($('#jn-pb').value, 10) || 0),
          pontos_morte: Math.max(0, parseInt($('#jn-pm').value, 10) || 0), pontos_falha: Math.max(0, parseInt($('#jn-pf').value, 10) || 0) }).select());
        atual = nova; await carregar(); desenhar(); aviso('Partida criada.');
      } catch (err) { falha(err); }
    });
  };

  const placar = () => Object.fromEntries((atual.faccoes || []).map((f) => [f, registros.filter((r) => (r.tipo === 'ponto' || r.tipo === 'ocorrencia') && !r.anulado && r.faccao === f).reduce((t, r) => t + (r.pontos || 0), 0)]));
  const objetivosDe = (f) => registros.filter((r) => r.acao_chave === 'objetivo' && !r.anulado && r.faccao === f).length;
  const baixasDe = (f) => registros.filter((r) => (r.acao_chave === 'baixa' || r.acao_chave === 'rendicao') && !r.anulado && r.faccao === f).length;
  // Pontos de cada jogador: lançamentos com autor vão para ele; os do time sem autor são divididos por igual entre quem está no time
  const porJogador = () => {
    const tot = new Map(), soma = (ing, v) => tot.set(ing, (tot.get(ing) || 0) + v);
    for (const r of registros) {
      if (r.anulado || !(r.tipo === 'ponto' || r.tipo === 'ocorrencia') || !r.pontos) continue;
      if (r.ingresso_id) { soma(r.ingresso_id, r.pontos); continue; }
      const time = presentes.filter((o) => o.jogo_faccao && o.jogo_faccao === r.faccao);
      time.forEach((o) => soma(o.id, r.pontos / time.length));
    }
    return presentes.filter((o) => tot.has(o.id) || (atual.faccoes || []).includes(o.jogo_faccao)).map((o) => ({ ...o, pts: Math.round((tot.get(o.id) || 0) * 10) / 10 })).sort((a, b) => b.pts - a.pts);
  };
  const nomeOp = (ing) => { const o = presentes.find((x) => x.id === ing); return o ? `${o.jogo_numero ? '#' + o.jogo_numero + ' ' : ''}${o.participante_nome || 'Operador'}` : ''; };
  const textoLanc = (r) => r.acao_chave === 'morte' ? `${esc(r.acao_rotulo || 'Baixa sofrida')}${r.ingresso_id ? ': ' + esc(nomeOp(r.ingresso_id)) : ''}`
    : r.acao_chave === 'rendicao' ? `Rendição${r.ingresso_id ? ' por ' + esc(nomeOp(r.ingresso_id)) : ''}${r.alvo_ingresso_id ? ' de ' + esc(nomeOp(r.alvo_ingresso_id)) : ''}`
    : r.acao_chave === 'falha' ? `Falha${r.objetivo ? ': ' + esc(r.objetivo) : ' de objetivo ou missão'}${r.ingresso_id ? ' · ' + esc(nomeOp(r.ingresso_id)) : ''}`
    : r.acao_chave === 'baixa' ? `${r.descricao === 'Granada' ? 'Baixa por granada' : 'Baixa'}${r.ingresso_id ? ' por ' + esc(nomeOp(r.ingresso_id)) : ''}${r.alvo_ingresso_id ? ' em ' + esc(nomeOp(r.alvo_ingresso_id)) : ''}`
    : r.acao_chave === 'objetivo' && r.objetivo ? `Objetivo cumprido: ${esc(r.objetivo)}${r.ingresso_id ? ' · ' + esc(nomeOp(r.ingresso_id)) : ''}`
    : r.acao_chave === 'infracao' ? `Infração: ${esc(r.infracao || '')}${r.ingresso_id ? ' · ' + esc(nomeOp(r.ingresso_id)) : ''}` : null;
  const ROT_TIPO = { inicio: 'Início da partida', pausa: 'Jogo pausado', retomada: 'Jogo retomado', fim: 'Fim da partida', ponto: 'Pontuação', ocorrencia: 'Ocorrência', nota: 'Anotação' };

  const desenharPainel = () => {
    const alvo = $('#jg-painel'); if (!alvo) return;
    if (!atual) { alvo.innerHTML = ''; return; }
    const p = atual, pl = placar(), st = STATUS_PARTIDA[p.status];
    const botoes = !conduz ? '' : p.status === 'preparada' ? '<button class="btn grande jg-iniciar" type="button" data-ctl="iniciar">Iniciar o jogo</button>'
      : p.status === 'em_andamento' ? '<button class="btn sec" type="button" data-ctl="pausar">Pausar</button><button class="btn sec perigo" type="button" data-ctl="encerrar">Encerrar partida</button>'
      : p.status === 'pausada' ? '<button class="btn" type="button" data-ctl="retomar">Retomar</button><button class="btn sec perigo" type="button" data-ctl="encerrar">Encerrar partida</button>' : '';
    alvo.innerHTML = `<div class="caixa jg-cronometro ${p.status}">
        <div class="linha"><p class="rotulo">// ${esc(p.nome)}</p><span class="chip ${st[1]}">${st[0]}</span></div>
        <div class="jg-tempo" id="jg-tempo" role="timer" aria-live="off">${relogio(segundosDaPartida(p))}</div>
        <p class="vazio" id="jg-resta"></p>
        <div class="acoes jg-controles">${botoes}</div></div>
      <div class="jg-placar">${(p.faccoes || []).map((f) => `<div class="caixa jg-faccao"><h3>${esc(f)}</h3><b class="jg-pontos">${pl[f]}</b>
        ${p.criterio === 'objetivo' ? `<span class="jg-baixas">${objetivosDe(f)} ${objetivosDe(f) === 1 ? 'objetivo cumprido' : 'objetivos cumpridos'}</span>` : ''}
        ${p.conta_baixas ? `<span class="jg-baixas">${baixasDe(f)} ${baixasDe(f) === 1 ? 'baixa' : 'baixas'}</span>` : ''}
        ${conduz && (p.status === 'em_andamento' || p.status === 'pausada') ? `<div class="acoes">${(p.acoes || []).filter((a) => !(p.objetivos || []).length || !CHAVES_LANCAMENTO.includes(a.chave)).map((a) => `<button class="btn sec mini" type="button" data-ponto="${esc(a.chave)}" data-faccao="${esc(f)}">${esc(a.rotulo)} ${a.pontos > 0 ? '+' : ''}${a.pontos}</button>`).join('')}</div>` : ''}</div>`).join('')}</div>
      ${(() => { const lista = porJogador(); return lista.length ? `<details class="caixa jg-jogadores"><summary><h2>Pontos por jogador</h2><span class="vazio">o time é a soma dos jogadores</span></summary>
        <div class="tabela-box"><table class="manter-tabela"><thead><tr><th>Jogador</th><th>Time</th><th>Pontos</th></tr></thead><tbody>${lista.map((o) => `<tr><td>${o.jogo_numero ? '#' + o.jogo_numero + ' ' : ''}${esc(o.participante_nome || 'Operador')}</td><td>${esc(o.jogo_faccao || '—')}</td><td><b>${String(o.pts).replace('.', ',')}</b></td></tr>`).join('')}</tbody></table></div>
        <p class="vazio">Lançamento do time sem jogador identificado é dividido por igual entre quem está no time.</p></details>` : ''; })()}
      ${p.status === 'encerrada' && conduz ? '<div class="caixa"><div class="linha"><h2>Súmula da partida</h2><button class="btn mini" type="button" id="jg-sumula">Gerar súmula pelos lançamentos</button></div><p class="vazio">Monta a súmula desta partida com baixas, baixas sofridas, objetivos, penalidades e o resultado de cada jogador. Depois é só conferir em Resultados.</p></div>' : ''}
      ${painelLancar(p)}
      <div class="caixa"><h2>Registrar agora</h2>
        <form id="jg-reg"><div class="campos-form">
          <label>Tipo<select id="jr-tipo"><option value="ocorrencia">Ocorrência</option><option value="nota">Anotação do jogo</option></select></label>
          <label id="jr-grav-l">Gravidade<select id="jr-grav"><option value="leve">Leve</option><option value="media">Média</option><option value="grave">Grave</option></select></label>
          <label>Facção envolvida (opcional)<select id="jr-fac"><option value="">Nenhuma</option>${(p.faccoes || []).map((f) => `<option>${esc(f)}</option>`).join('')}</select></label></div>
          <label>O que aconteceu<textarea id="jr-desc" maxlength="1000" placeholder="Ex.: jogador sem óculos na zona de jogo; objetivo B tomado às 14h10"></textarea></label>
          <div class="jg-foto-opcoes"><span class="rotulo-campo">Foto (opcional)</span>
            <div class="acoes"><label class="btn sec" for="jr-camera">Tirar foto agora</label><label class="btn sec" for="jr-galeria">Escolher da galeria</label><button class="btn sec mini" type="button" id="jr-sem-foto" hidden>Remover foto</button></div>
            <input type="file" id="jr-camera" accept="image/*" capture="environment" class="so-leitor"><input type="file" id="jr-galeria" accept="image/jpeg,image/png,image/webp" class="so-leitor">
            <p class="vazio" id="jr-foto-nome">Nenhuma foto anexada.</p></div>
          <button class="btn" type="submit">Registrar</button></form></div>
      ${conduz || destaques.length ? `<div class="caixa"><h2>Destaques da partida</h2>
        ${destaques.length ? `<div class="grade">${destaques.map((d) => `<div class="medalha epica">${typeof medalhaIcone === 'function' ? medalhaIcone('epica') : ''}<b>${esc(presentes.find((x) => x.id === d.ingresso_id)?.participante_nome || 'Participante')}</b><span>${TIPO_DESTAQUE[d.tipo]}</span>${d.motivo ? `<span class="vazio">${esc(d.motivo)}</span>` : ''}
          ${conduz ? `<button class="btn sec mini" type="button" data-tirar-destaque="${d.id}">Retirar</button>` : ''}</div>`).join('')}</div>` : '<p class="vazio">Nenhum destaque indicado ainda.</p>'}
        ${conduz ? (presentes.length ? `<form id="jg-destaque" class="campos-form">
          <label>Jogador (com entrada registrada na portaria)<select id="jd-ing" required>${presentes.map((x) => `<option value="${x.id}">${esc(x.participante_nome || 'Sem nome')}</option>`).join('')}</select></label>
          <label>Reconhecimento<select id="jd-tipo">${Object.entries(TIPO_DESTAQUE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
          <label>Motivo (opcional)<input id="jd-motivo" maxlength="200" placeholder="Ex.: segurou o objetivo sozinho por 10 minutos"></label>
          <button class="btn sec" type="submit">Indicar destaque</button></form>` : '<p class="vazio">Os jogadores aparecem aqui depois que a portaria registrar a entrada deles.</p>') : ''}</div>` : ''}
      <div class="caixa"><div class="linha"><h2>Linha do tempo</h2><span class="vazio">${registros.length} ${registros.length === 1 ? 'registro' : 'registros'}</span></div>
        ${registros.length ? `<div class="jg-linha-tempo">${registros.map((r) => `<div class="jg-reg ${r.tipo}${r.anulado ? ' anulado' : ''}">
          <span class="jg-min">${relogio(r.segundo)}</span>
          <div><b>${textoLanc(r) ? textoLanc(r) + (r.pontos ? ` (${r.pontos > 0 ? '+' : ''}${r.pontos})` : '') : `${ROT_TIPO[r.tipo]}${r.tipo === 'ponto' ? `: ${esc(r.acao_rotulo || '')} (${r.pontos > 0 ? '+' : ''}${r.pontos})` : ''}`}${r.faccao ? ' · ' + esc(r.faccao) : ''}</b>
            ${r.gravidade ? ` <span class="chip ${r.gravidade === 'grave' ? 'vermelho' : r.gravidade === 'media' ? 'alerta' : 'cinza'}">${r.gravidade === 'media' ? 'média' : r.gravidade}</span>` : ''}${r.anulado ? ' <span class="chip cinza">Anulado</span>' : ''}
            ${r.descricao ? `<p>${esc(r.descricao)}</p>` : ''}
            ${r.foto_path ? `<button class="btn sec mini" type="button" data-foto="${esc(r.foto_path)}">Ver foto</button>` : ''}${r.foto_local ? `<img class="jg-foto" src="${esc(r.foto_local)}" alt="Foto do registro">` : ''}${r.pendente ? ' <span class="chip pendente-envio">Não enviado</span>' : ''}
            <p class="vazio">${esc(r.autor?.nome || 'Equipe')} · ${dataBR(r.em)}</p></div>
          ${!r.pendente && !r.anulado && ['ponto', 'ocorrencia', 'nota'].includes(r.tipo) && (conduz || r.registrado_por === user.id) ? `<button class="btn sec mini" type="button" data-anular="${r.id}">Anular</button>` : ''}</div>`).join('')}</div>` : '<p class="vazio">Nada registrado ainda nesta partida.</p>'}</div>`;
    let fotoEscolhida = null;
    const marcarFoto = (arq) => { fotoEscolhida = arq || null; $('#jr-foto-nome').textContent = arq ? `Foto anexada: ${arq.name || 'câmera'} (${Math.max(1, Math.round(arq.size / 1024))} KB)` : 'Nenhuma foto anexada.'; $('#jr-sem-foto').hidden = !arq; };
    ['#jr-camera', '#jr-galeria'].forEach((s) => $(s).addEventListener('change', (ev) => marcarFoto(ev.target.files[0])));
    $('#jr-sem-foto').addEventListener('click', () => { $('#jr-camera').value = ''; $('#jr-galeria').value = ''; marcarFoto(null); });
    $('#jr-tipo').addEventListener('change', () => { $('#jr-grav-l').hidden = $('#jr-tipo').value !== 'ocorrencia'; });
    $$('[data-ctl]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.ctl === 'encerrar' && !b.dataset.certeza) { b.dataset.certeza = '1'; b.textContent = 'Toque de novo para encerrar'; return; }
      b.disabled = true;
      try { await acaoOuFila(() => q(sb.rpc('partida_controle', { p_partida: p.id, p_acao: b.dataset.ctl })), 'jogo_controle', { evento: id, partida: p.id, acao: b.dataset.ctl }, `Cronômetro (${b.dataset.ctl}) · ${p.nome}`); await carregar(); desenhar(); } catch (err) { falha(err); b.disabled = false; }
    }));
    $$('[data-ponto]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { await acaoOuFila(() => q(sb.rpc('partida_registrar', { p_partida: p.id, p_tipo: 'ponto', p_faccao: b.dataset.faccao, p_acao_chave: b.dataset.ponto })), 'jogo_registro', { evento: id, partida: p.id, tipo: 'ponto', faccao: b.dataset.faccao, acao_chave: b.dataset.ponto }, `Ponto ${b.dataset.faccao} · ${p.nome}`); await carregar(); desenharPainel(); } catch (err) { falha(err); b.disabled = false; }
    }));
    $$('[data-anular]').forEach((b) => b.addEventListener('click', async () => {
      if (!b.dataset.certeza) { b.dataset.certeza = '1'; b.textContent = 'Confirmar'; return; }
      try { await q(sb.rpc('partida_anular', { p_registro: b.dataset.anular })); await carregar(); desenharPainel(); } catch (err) { falha(err); }
    }));
    $$('[data-foto]').forEach((b) => b.addEventListener('click', async () => {
      const url = await fotoUrl(b.dataset.foto);
      if (!url) return aviso('Não foi possível abrir a foto.', true);
      b.outerHTML = `<a href="${esc(url)}" target="_blank" rel="noopener"><img class="jg-foto" src="${esc(url)}" alt="Foto do registro"></a>`;
    }));
    $('#jg-destaque')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try { await q(sb.from('partida_destaques').insert({ partida_id: p.id, evento_id: id, ingresso_id: $('#jd-ing').value, tipo: $('#jd-tipo').value, motivo: $('#jd-motivo').value.trim() || null }));
        aviso('Destaque indicado.'); await carregar(); desenharPainel(); } catch (err) { aviso(/duplicate|unique/i.test(err.message || '') ? 'Este jogador já tem esse destaque nesta partida.' : (err.message || 'Não foi possível indicar.'), true); }
    });
    $$('[data-tirar-destaque]').forEach((b) => b.addEventListener('click', async () => {
      try { await q(sb.from('partida_destaques').update({ anulado: true }).eq('id', b.dataset.tirarDestaque)); await carregar(); desenharPainel(); } catch (err) { falha(err); }
    }));
    $('#jg-reg').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const botao = $('button[type=submit]', ev.target); botao.disabled = true;
      const reg = { evento: id, partida: p.id, tipo: $('#jr-tipo').value, faccao: $('#jr-fac').value || null, descricao: $('#jr-desc').value, gravidade: $('#jr-grav').value };
      const guardarOffline = async () => {
        if (fotoEscolhida) { const blob = await prepararImagem(fotoEscolhida, 1024, 'image/jpeg'); reg.foto_local = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(blob); }); }
        enfileirar('jogo_registro', reg, `${reg.tipo === 'nota' ? 'Anotação' : 'Ocorrência'} · ${p.nome}`);
        aviso('Guardado neste aparelho. Será enviado quando a conexão voltar.'); await carregar(); desenharPainel();
      };
      if (!OFF.online) { try { await guardarOffline(); } catch (err) { falha(err); botao.disabled = false; } return; }
      try {
        let foto = null; const arq = fotoEscolhida;
        if (arq) {
          const blob = await prepararImagem(arq, 1600, 'image/jpeg');
          foto = `${id}/${p.id}-${Date.now()}.jpg`;
          const up = await sb.storage.from('jogo').upload(foto, blob, { contentType: 'image/jpeg' });
          if (up.error) throw up.error;
        }
        await q(sb.rpc('partida_registrar', { p_partida: p.id, p_tipo: $('#jr-tipo').value, p_faccao: $('#jr-fac').value || null, p_descricao: $('#jr-desc').value, p_gravidade: $('#jr-grav').value, p_foto: foto }));
        aviso('Registrado.'); await carregar(); desenharPainel();
      } catch (err) {
        if (ehFalhaDeRede(err)) { marcarOffline(); try { await guardarOffline(); } catch (e2) { falha(e2); botao.disabled = false; } return; }
        falha(err); botao.disabled = false;
      }
    });
    $('#jg-sumula')?.addEventListener('click', async (ev) => {
      ev.currentTarget.disabled = true;
      try { await q(sb.rpc('sumula_dos_lances', { p_partida: p.id })); aviso('Súmula da partida gerada. Confira em Resultados do evento.'); } catch (err) { falha(err); }
      ev.currentTarget.disabled = false;
    });
    ligarLancar(p);
    tique();
  };
  const tique = () => {
    const t = $('#jg-tempo'); if (!t || !atual) return;
    const s = segundosDaPartida(atual), total = atual.duracao_min * 60, resta = total - s;
    t.textContent = relogio(s);
    const r = $('#jg-resta');
    const rodada = registros.filter((x) => x.acao_chave === 'objetivo' && !x.anulado).length + 1;
    if (r && atual.criterio === 'objetivo') { r.textContent = atual.status === 'encerrada' ? 'Partida por objetivo encerrada: vence quem cumpriu o objetivo mais vezes.' : `Rodada ${rodada} · a rodada vai até um time cumprir o objetivo. Vence quem cumprir mais vezes${atual.duracao_min ? ` (tempo máximo ${atual.duracao_min} min)` : ''}.`; t.classList.toggle('estourado', resta < 0 && atual.status !== 'encerrada'); return; }
    if (r) r.textContent = atual.status === 'preparada' ? `Duração prevista: ${atual.duracao_min} min.` : resta >= 0 ? `Faltam ${relogio(resta)} do tempo previsto (${atual.duracao_min} min).` : `Tempo previsto estourado em ${relogio(-resta)}.`;
    t.classList.toggle('estourado', resta < 0 && atual.status !== 'encerrada');
  };
  // Lançar: baixa, objetivo cumprido ou infração, com time e operador
  let tipoLanc = null;
  function painelLancar(p) {
    if (p.status === 'preparada' && !registra) return '';
    const rodando = p.status === 'em_andamento' || p.status === 'pausada';
    const tipos = [...(rodando && conduz && p.conta_baixas ? [['baixa', 'Baixa']] : []), ...(rodando && conduz && (p.objetivos || []).length ? [['objetivo', 'Objetivo cumprido'], ['falha', 'Falha']] : rodando && conduz ? [['falha', 'Falha']] : []), ['infracao', 'Infração']];
    if (!tipos.find((t) => t[0] === tipoLanc)) tipoLanc = tipos[0][0];
    const pen = Math.abs((regra.acoes || []).find((a) => a.chave === 'penalidade')?.pontos || 0);
    const ops = (fac) => presentes.filter((o) => !fac || !o.jogo_faccao || o.jogo_faccao === fac).sort((a, b) => (a.jogo_numero || 999) - (b.jogo_numero || 999))
      .map((o) => `<option value="${o.id}">${o.jogo_numero ? '#' + o.jogo_numero + ' · ' : ''}${esc(o.participante_nome || 'Operador')}${o.jogo_faccao ? ' (' + esc(o.jogo_faccao) + ')' : ''}</option>`).join('');
    return `<div class="caixa jg-lancar"><h2>Lançar</h2>
      <div class="jg-tipos" role="tablist">${tipos.map(([k, r]) => `<button type="button" role="tab" class="${k === tipoLanc ? 'ativa' : ''}" aria-selected="${k === tipoLanc}" data-tipo-lanc="${k}">${r}</button>`).join('')}</div>
      <form id="jg-lanc"><div class="campos-form">
        ${tipoLanc === 'baixa' ? '<label>Como foi<select id="jl-como"><option value="tiro">Tiro</option><option value="granada">Granada</option><option value="rendicao">Rendição (verbal ou barrel tag)</option></select></label>' : ''}
        ${tipoLanc === 'falha' ? `<label>Objetivo ou missão (opcional)<select id="jl-obj"><option value="">Missão geral</option>${(p.objetivos || []).map((o, i) => `<option value="${i}">${esc(o.nome)}</option>`).join('')}</select></label>` : ''}
        ${tipoLanc === 'objetivo' ? `<label>Objetivo cumprido<select id="jl-obj" required>${(p.objetivos || []).map((o, i) => `<option value="${i}">${esc(o.nome)} (${o.pontos > 0 ? '+' : ''}${o.pontos})</option>`).join('')}</select></label>` : ''}
        ${tipoLanc === 'infracao' ? `<label>Infração<select id="jl-inf" required>${INFRACOES.map((x) => `<option>${esc(x)}</option>`).join('')}</select></label>` : ''}
        <label>Time${tipoLanc === 'infracao' ? ' (de quem cometeu)' : ''}<select id="jl-fac"${tipoLanc === 'infracao' ? '' : ' required'}>${tipoLanc === 'infracao' ? '<option value="">Sem time</option>' : ''}${(p.faccoes || []).map((f) => `<option>${esc(f)}</option>`).join('')}</select></label>
        <label>${tipoLanc === 'baixa' ? 'Quem fez a baixa' : tipoLanc === 'objetivo' ? 'Quem cumpriu' : tipoLanc === 'falha' ? 'Quem falhou (opcional)' : 'Quem cometeu'}<select id="jl-op"><option value="">Não identificado</option>${ops(tipoLanc === 'infracao' ? '' : (p.faccoes || [])[0])}</select></label>
        ${tipoLanc === 'baixa' ? `<label>Quem levou a baixa (opcional)<select id="jl-alvo"><option value="">Não identificado</option>${ops('')}</select></label>` : ''}
        ${tipoLanc === 'infracao' ? `<label>Pontos a descontar do time<input type="number" id="jl-pen" min="0" max="1000" step="1" value="${pen}"></label>
          <label>Gravidade<select id="jl-grav"><option value="leve">Leve</option><option value="media" selected>Média</option><option value="grave">Grave</option></select></label>
          <label>Detalhes (opcional)<input id="jl-desc" maxlength="300" placeholder="Ex.: atirou de dentro da área segura"></label>` : ''}
      </div>
      ${tipoLanc === 'baixa' ? `<p class="vazio">Quem fez ganha ${p.pontos_baixa ?? 1} ${(p.pontos_baixa ?? 1) === 1 ? 'ponto' : 'pontos'}${p.pontos_morte ? ` e quem levou perde ${p.pontos_morte}` : ''}. Granada e rendição contam como baixa. A baixa só conta ponto: quem leva continua no jogo e volta pelo médico ou pela base.</p>` : ''}
      ${tipoLanc === 'falha' ? `<p class="vazio">Tira ${p.pontos_falha ?? 1} ${(p.pontos_falha ?? 1) === 1 ? 'ponto' : 'pontos'} do time (e do jogador, se identificado).</p>` : ''}
      ${!presentes.length ? '<p class="vazio">Os operadores aparecem aqui depois da entrada na portaria.</p>' : ''}
      <button class="btn" type="submit">${tipoLanc === 'baixa' ? 'Lançar baixa' : tipoLanc === 'objetivo' ? 'Lançar objetivo cumprido' : tipoLanc === 'falha' ? 'Lançar falha' : 'Lançar infração'}</button></form></div>`;
  }
  function ligarLancar(p) {
    const f = $('#jg-lanc'); if (!f) return;
    $$('[data-tipo-lanc]').forEach((b) => b.addEventListener('click', () => { tipoLanc = b.dataset.tipoLanc; desenharPainel(); }));
    const ops = (fac) => presentes.filter((o) => !fac || !o.jogo_faccao || o.jogo_faccao === fac).sort((a, b) => (a.jogo_numero || 999) - (b.jogo_numero || 999))
      .map((o) => `<option value="${o.id}">${o.jogo_numero ? '#' + o.jogo_numero + ' · ' : ''}${esc(o.participante_nome || 'Operador')}${o.jogo_faccao ? ' (' + esc(o.jogo_faccao) + ')' : ''}</option>`).join('');
    $('#jl-fac').addEventListener('change', () => { const v = $('#jl-op').value; $('#jl-op').innerHTML = '<option value="">Não identificado</option>' + ops($('#jl-fac').value); $('#jl-op').value = v; });
    $('#jl-op').addEventListener('change', () => { const o = presentes.find((x) => x.id === $('#jl-op').value); if (o?.jogo_faccao && [...$('#jl-fac').options].some((x) => x.value === o.jogo_faccao)) $('#jl-fac').value = o.jogo_faccao; });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const bt = $('button[type=submit]', f); bt.disabled = true;
      const como = $('#jl-como')?.value || 'tiro', tipoEnvio = tipoLanc === 'baixa' && como === 'rendicao' ? 'rendicao' : tipoLanc;
      const a = { evento: id, partida: p.id, tipo: tipoEnvio, faccao: $('#jl-fac').value || null, ingresso: $('#jl-op').value || null, alvo: $('#jl-alvo')?.value || null,
        objetivo: (tipoLanc === 'objetivo' || tipoLanc === 'falha') && $('#jl-obj').value !== '' ? +$('#jl-obj').value : null, infracao: $('#jl-inf')?.value || null, penalidade: +($('#jl-pen')?.value || 0), gravidade: $('#jl-grav')?.value || null,
        descricao: tipoLanc === 'baixa' && como === 'granada' ? 'Granada' : ($('#jl-desc')?.value || null) };
      try {
        const r = await acaoOuFila(() => q(sb.rpc('partida_lancar', { p_partida: p.id, p_tipo: a.tipo, p_faccao: a.faccao, p_ingresso: a.ingresso, p_alvo: a.alvo, p_objetivo: a.objetivo,
          p_infracao: a.infracao, p_penalidade: a.penalidade, p_descricao: a.descricao, p_gravidade: a.gravidade })), 'jogo_lancar', a, `${ROT_LANC[a.tipo]} · ${p.nome}`);
        aviso(r.offline ? 'Guardado neste aparelho. Será enviado quando a conexão voltar.' : `${ROT_LANC[a.tipo]} lançad${a.tipo === 'objetivo' ? 'o' : 'a'}.`);
        await carregar(); desenharPainel();
      } catch (err) { falha(err); bt.disabled = false; }
    });
  }
  const desenhar = () => { desenharLista(); desenharPainel(); };

  try { await carregar(); } catch (err) { return falha(err); }
  desenhar();
  jogoTimer = setInterval(tique, 1000);
  // Sincroniza com o que os outros colaboradores registraram, sem atrapalhar quem está digitando
  jogoSinc = setInterval(async () => {
    if (!$('#jg-painel')) return pararJogo();
    if (document.hidden || document.activeElement?.closest('#jg-reg, #jg-nova, #jg-destaque, #jg-lanc')) return;
    try { const antes = JSON.stringify([partidas.map((x) => x.status), registros.length, registros.filter((x) => x.anulado).length]); await carregar();
      if (antes !== JSON.stringify([partidas.map((x) => x.status), registros.length, registros.filter((x) => x.anulado).length])) desenhar(); } catch { /* tenta de novo no próximo ciclo */ }
  }, 6000);
}

// Atalho no painel: jogos em que o login atua (conduz ou registra)
async function atalhosDeJogo() {
  const alvo = $('#atalhos-jogo'); if (!alvo) return;
  const perms = await q(sb.from('permissoes').select('campo_id, chave').eq('user_id', user.id).in('chave', ['jogo.conduzir', 'jogo.registrar']));
  const campos = [...new Set(perms.map((p) => p.campo_id))];
  if (!campos.length || !$('#atalhos-jogo')) return;
  const desde = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
  const evs = await q(sb.from('eventos').select('id, titulo, modalidade, data_inicio, campo:campos(nome)').in('campo_id', campos).in('status', ['publicado', 'rascunho']).gte('data_inicio', desde).order('data_inicio').limit(8));
  if (!$('#atalhos-jogo')) return;
  alvo.innerHTML = `<div class="linha"><div><p class="rotulo">// Jogo ao vivo</p><h2>Próximos jogos da sua equipe</h2></div></div>
    ${evs.length ? `<div class="agenda-lista">${evs.map((e) => `<a class="linha-evento" href="#/painel/evento/${e.id}/jogo"><span class="data-bloco"><b>${String(new Date(e.data_inicio).getDate()).padStart(2, '0')}</b><span>${esc(new Date(e.data_inicio).toLocaleDateString(LOCAL.idioma, { month: 'short' }).replace('.', ''))}</span></span>
      <span class="linha-evento-info"><b>${esc(e.titulo)}</b><span>${esc(e.modalidade)} · ${esc(e.campo?.nome || '')}</span><span>Abrir cronômetro e registros</span></span></a>`).join('')}</div>` : '<p class="vazio">Nenhum jogo marcado nos seus campos.</p>'}`;
}
