/* Fase 4: súmulas, validação, publicação, contestação, resultado público, relatório pós-operação e comparação por período. */

const ST_RESULTADO = { nao_iniciado: ['Sem resultado', 'cinza'], rascunho: ['Rascunho', 'alerta'], em_validacao: ['Em validação', 'alerta'], publicado: ['Publicado', 'ok'], retificado: ['Retificado', 'ok'] };
const APURACAO = { casual: 'Casual (sem apuração oficial)', classificado: 'Classificado (vale para estatísticas oficiais)', parcial: 'Apuração parcial' };
const COBERTURA = { nenhuma: 'Sem apuração individual', coletiva: 'Só resultado coletivo (vitória, derrota, objetivos)', individual: 'Individual (eliminações por jogador)' };
const RES = { vitoria: 'Vitória', derrota: 'Derrota', empate: 'Empate', sem_resultado: 'Sem resultado' };
const COLS_NUM = [['eliminacoes', 'Elim.', 'Eliminações efetuadas'], ['sofridas', 'Sofr.', 'Eliminações sofridas'], ['objetivos', 'Obj.', 'Objetivos'], ['reanimacoes', 'Rean.', 'Reanimações simuladas'], ['acoes_especialista', 'Esp.', 'Ações de especialista'], ['penalidades', 'Pen.', 'Penalidades']];
const nd = (v) => (v == null ? ND : esc(String(v)));
const chipRes = (s) => `<span class="chip ${ST_RESULTADO[s][1]}">${ST_RESULTADO[s][0]}</span>`;
function kdTexto(s) {
  if (!s || !s.partidas_kd) return null;
  if (!s.sofridas_kd) return `sem eliminações sofridas (${s.eliminacoes_kd} efetuadas em ${s.partidas_kd} de ${s.partidas} partidas)`;
  return `${Number(s.kd).toFixed(2).replace('.', ',')} (${s.eliminacoes_kd}/${s.sofridas_kd}, cobertura ${s.partidas_kd} de ${s.partidas} partidas)`;
}

/* ---------------- Painel: súmulas e publicação ---------------- */

async function resultadosEvento(id) {
  if (!exigirLogin()) return;
  const [lancar, publicar] = await Promise.all([q(sb.rpc('pode_resultado', { p_evento: id, p_publicar: false })), q(sb.rpc('pode_resultado', { p_evento: id, p_publicar: true }))]);
  if (!lancar) return negado('Os resultados deste evento não estão liberados para o seu login.');
  const [e, sumulas, contest, fotos, perms] = await Promise.all([
    q(sb.from('eventos').select('*').eq('id', id).single()), q(sb.rpc('sumulas_do_evento', { p_evento: id })), publicar ? q(sb.rpc('contestacoes_do_evento', { p_evento: id })) : [],
    q(sb.from('evento_fotos').select('*').eq('evento_id', id).order('created_at')), q(sb.from('eventos').select('campo_id').eq('id', id).single()).then((x) => q(sb.rpc('minhas_permissoes', { p_campo: x.campo_id }))),
  ]);
  const podeFotos = perms.includes('eventos.gerenciar');
  const travado = e.resultado_status === 'em_validacao';
  const fp = (v) => `<select data-c="fair_play" aria-label="Fair play"${travado ? ' disabled' : ''}><option value="">N/D</option><option value="true"${v === true ? ' selected' : ''}>Sim</option><option value="false"${v === false ? ' selected' : ''}>Não</option></select>`;
  const tabela = (s) => `<div class="caixa" data-sumula="${s.id}"><div class="linha"><h2>${esc(s.nome)}</h2>${travado ? '' : `<button class="btn sec mini" type="button" data-sm-del="${s.id}">Excluir súmula</button>`}</div>
    <div class="tabela-box"><table class="sumula"><thead><tr><th>Participante</th><th>Facção / lado</th><th>Resultado</th>${COLS_NUM.map((c) => `<th title="${c[2]}">${c[1]}</th>`).join('')}<th>Fair play</th></tr></thead><tbody>
      ${s.linhas.map((l) => `<tr data-ing="${l.ingresso_id}" data-nome="${esc((l.nome || '').toLowerCase())}"><td>${esc(l.nome || '')}${l.nickname ? `<br><span class="vazio">${esc(l.nickname)}</span>` : ''}</td>
        <td><input data-c="faccao" maxlength="40" value="${esc(l.faccao || '')}"${travado ? ' disabled' : ''}></td>
        <td><select data-c="resultado"${travado ? ' disabled' : ''}><option value="">N/D</option>${Object.entries(RES).map(([k, v]) => `<option value="${k}"${k === l.resultado ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
        ${COLS_NUM.map((c) => `<td><input data-c="${c[0]}" type="number" min="0" max="999" step="1" aria-label="${c[2]}" value="${l[c[0]] ?? ''}"${travado ? ' disabled' : ''}></td>`).join('')}<td>${fp(l.fair_play)}</td></tr>`).join('')}</tbody></table></div>
    ${travado ? '' : `<div class="acoes"><button class="btn" type="button" data-sm-salvar="${s.id}">Salvar súmula</button></div>
      <details><summary>Importar de planilha (CSV)</summary><p class="vazio">Uma linha por participante: nome;facção;resultado;eliminações;sofridas;objetivos. Resultado: vitoria, derrota, empate ou vazio. O nome precisa ser igual ao da lista acima. Campo vazio fica como N/D.</p>
        <textarea data-csv placeholder="Fulano de Tal;Azul;vitoria;12;4;2"></textarea><button class="btn sec mini" type="button" data-csv-ver="${s.id}">Conferir antes de aplicar</button><div data-csv-previa></div></details>`}</div>`;
  app.innerHTML = `<a class="voltar" href="#/painel/evento/${id}">← ${esc(e.titulo)}</a><h1>Súmulas e resultados</h1>
    <p>${chipRes(e.resultado_status)} ${e.resultado_versao ? `Versão ${e.resultado_versao}, publicada em ${dataBR(e.resultado_publicado_em)}.` : 'Nada publicado ainda.'} ${e.resultado_versao ? `<a href="../#/resultado/${id}" target="_blank" rel="noopener">Ver página pública</a>` : ''}</p>
    <div class="caixa"><h2>Regras de apuração</h2><p class="sub">Aparecem na página do evento antes da inscrição. Estatística que não foi anotada fica como N/D: nunca vira zero, e ninguém entra por autodeclaração.</p>
      <form id="rs-regras"><div class="campos-form">
        <label>Tipo de evento<select id="rs-apuracao">${Object.entries(APURACAO).map(([k, v]) => `<option value="${k}"${k === e.apuracao ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Cobertura da apuração<select id="rs-cobertura">${Object.entries(COBERTURA).map(([k, v]) => `<option value="${k}"${k === e.cobertura ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Prazo de contestação (dias)<input type="number" id="rs-prazo" min="0" max="60" value="${e.prazo_contestacao_dias}"></label></div>
        <label>Como os resultados são apurados (quem anota, critérios, penalidades)<textarea id="rs-texto" maxlength="2000">${esc(e.regras_apuracao || '')}</textarea></label>
        <button class="btn sec" type="submit">Salvar regras</button></form></div>
    ${sumulas.map(tabela).join('') || '<div class="caixa"><p class="vazio">Nenhuma súmula. Só entra na súmula quem teve a entrada registrada na portaria.</p></div>'}
    ${travado ? '' : `<div class="caixa"><h2>Nova súmula</h2><p class="sub">Lance o evento inteiro em uma súmula ou uma súmula por rodada. Nunca os dois, para nada contar em dobro.</p>
      <div class="acoes">${sumulas.length ? '' : '<button class="btn sec" type="button" data-nova="evento">Súmula única do evento</button>'}${sumulas.some((s) => s.escopo === 'evento') ? '' : '<button class="btn sec" type="button" data-nova="rodada">Adicionar rodada</button>'}</div></div>`}
    <div class="caixa"><h2>Validação e publicação</h2>
      <p class="sub">Quem lança envia para validação; quem tem permissão de publicar confere e publica. Depois de publicado, qualquer correção vira uma nova versão (retificação) e a anterior fica guardada.</p>
      <div class="acoes">${travado ? `<button class="btn sec" type="button" id="rs-devolver">Devolver para rascunho</button>${publicar ? '<button class="btn" type="button" id="rs-publicar">Conferi: publicar resultado</button>' : '<span class="vazio">Aguardando quem tem permissão de publicar.</span>'}`
        : sumulas.length ? '<button class="btn" type="button" id="rs-enviar">Enviar para validação</button>' : ''}</div>
      ${travado && publicar && e.resultado_enviado_por === user.id ? '<p class="vazio">Foi você quem enviou. Sempre que der, peça para outra pessoa autorizada conferir antes de publicar.</p>' : ''}</div>
    ${podeFotos ? `<div class="caixa"><h2>Álbum do evento</h2><p class="sub">Aparece na página do resultado e no relatório dos jogadores. Envie só fotos que o campo tem direito de usar e, se aparecerem pessoas, com autorização delas. Até 40 fotos.</p>
      ${fotos.length ? `<div class="galeria">${fotos.map((f) => `<figure><img src="${esc(urlMidia(f.path))}" alt="${esc(f.legenda || 'Foto do evento')}" loading="lazy"><figcaption>${esc(f.legenda || '')} <button class="btn sec mini" type="button" data-foto-del="${f.id}" data-path="${esc(f.path)}">Remover</button></figcaption></figure>`).join('')}</div>` : '<p class="vazio">Nenhuma foto.</p>'}
      <div class="campos-form"><label>Legenda (opcional)<input id="ft-legenda" maxlength="140"></label><label>Adicionar foto<input type="file" id="ft-arquivo" accept="image/jpeg,image/png,image/webp"></label></div></div>` : ''}
    ${publicar ? `<div class="caixa"><h2>Contestações</h2>${contest.length ? contest.map((c) => `<div class="item-linha"><div><span class="chip ${c.status === 'aberta' ? 'alerta' : 'cinza'}">${c.status}</span> <b>${esc(c.quem || '')}</b> <span class="vazio">${dataBR(c.created_at)} · versão ${c.versao}</span>
        <p class="regras">${esc(c.texto)}</p>${c.resposta ? `<p class="vazio">Resposta: ${esc(c.resposta)}</p>` : ''}
        ${c.status === 'aberta' ? `<form class="campos-form" data-ct="${c.id}"><label>Resposta<input required maxlength="500"></label><button class="btn mini" type="submit" data-ok="1">Aceitar</button><button class="btn sec mini" type="submit" data-ok="0">Rejeitar</button></form>` : ''}</div></div>`).join('')
        : '<p class="vazio">Nenhuma contestação.</p>'}<p class="vazio">Aceitar a contestação não muda os números sozinha: corrija a súmula e publique a retificação.</p></div>` : ''}`;
  const acao = (fn, msg) => async (ev) => { ev?.preventDefault?.(); try { await fn(ev); if (msg) aviso(msg); rotear(); } catch (err) { falha(err); } };
  $('#ft-arquivo')?.addEventListener('change', async (ev) => {
    const arq = ev.target.files[0]; if (!arq) return; aviso('Enviando foto…');
    try { const p = await enviarMidia('eventos/' + id, arq, 1600); await q(sb.from('evento_fotos').insert({ evento_id: id, path: p, legenda: $('#ft-legenda').value.trim() || null })); aviso('Foto adicionada.'); rotear(); } catch (err) { falha(err); }
  });
  $$('[data-foto-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!doisToques(b, 'Confirmar')) return;
    try { await q(sb.from('evento_fotos').delete().eq('id', b.dataset.fotoDel)); apagarMidia(b.dataset.path); aviso('Foto removida.'); rotear(); } catch (err) { falha(err); }
  }));
  $('#rs-regras').addEventListener('submit', acao(() => q(sb.from('eventos').update({ apuracao: $('#rs-apuracao').value, cobertura: $('#rs-cobertura').value, prazo_contestacao_dias: parseInt($('#rs-prazo').value, 10), regras_apuracao: $('#rs-texto').value.trim() || null }).eq('id', id)), 'Regras salvas.'));
  $$('[data-nova]').forEach((b) => b.addEventListener('click', acao(() => q(sb.rpc('abrir_sumula', { p_evento: id, p_escopo: b.dataset.nova, p_nome: null })), 'Súmula criada com os presentes.')));
  $$('[data-sm-del]').forEach((b) => b.addEventListener('click', () => { if (doisToques(b, 'Confirmar exclusão')) acao(() => q(sb.rpc('excluir_sumula', { p_sumula: b.dataset.smDel })), 'Súmula excluída.')(); }));
  const linhasDe = (caixa) => $$('tbody tr', caixa).map((tr) => Object.fromEntries([['ingresso_id', tr.dataset.ing], ...$$('[data-c]', tr).map((c) => [c.dataset.c, c.value])]));
  $$('[data-sm-salvar]').forEach((b) => b.addEventListener('click', acao(() => q(sb.rpc('salvar_sumula', { p_sumula: b.dataset.smSalvar, p_linhas: linhasDe(b.closest('[data-sumula]')) })), 'Súmula salva.')));
  $$('[data-csv-ver]').forEach((b) => b.addEventListener('click', () => {
    linhasVistas.clear();
    const caixa = b.closest('[data-sumula]'), previa = $('[data-csv-previa]', caixa);
    const campos = ['faccao', 'resultado', 'eliminacoes', 'sofridas', 'objetivos'];
    const linhas = $('[data-csv]', caixa).value.split(/\r?\n/).map((t) => t.trim()).filter(Boolean).map((t, n) => {
      const p = t.split(/[;\t]/).map((x) => x.trim()); const tr = $$('tbody tr', caixa).filter((r) => r.dataset.nome === (p[0] || '').toLowerCase());
      let erro = '';
      if (!tr.length) erro = 'Nome não está na lista de presentes'; else if (tr.length > 1) erro = 'Mais de um participante com este nome: lance à mão';
      else if (p[2] && !RES[p[2].toLowerCase()]) erro = 'Resultado inválido'; else if ([p[3], p[4], p[5]].some((v) => v && !/^\d{1,3}$/.test(v))) erro = 'Número inválido';
      else if (linhasVistas.has(p[0].toLowerCase())) erro = 'Nome repetido no arquivo';
      if (!erro) linhasVistas.add(p[0].toLowerCase());
      return { n: n + 1, p, tr: tr[0], erro };
    });
    const boas = linhas.filter((l) => !l.erro);
    previa.innerHTML = `<p><b>${boas.length}</b> linhas prontas e <b>${linhas.length - boas.length}</b> com erro.</p>
      <div class="tabela-box"><table><thead><tr><th>Linha</th><th>Nome</th><th>Situação</th></tr></thead><tbody>${linhas.map((l) => `<tr><td>${l.n}</td><td>${esc(l.p[0] || '')}</td><td>${l.erro ? `<span class="chip vermelho">${l.erro}</span>` : '<span class="chip ok">OK</span>'}</td></tr>`).join('')}</tbody></table></div>
      ${boas.length ? '<button class="btn sec mini" type="button" data-csv-aplicar>Aplicar as linhas prontas na súmula</button><p class="vazio">Depois de aplicar, confira e toque em Salvar súmula.</p>' : ''}`;
    $('[data-csv-aplicar]', previa)?.addEventListener('click', () => { boas.forEach((l) => campos.forEach((c, i) => { const el = $(`[data-c="${c}"]`, l.tr); el.value = c === 'resultado' ? (l.p[i + 1] || '').toLowerCase() : (l.p[i + 1] || ''); })); aviso('Linhas aplicadas. Confira e salve.'); });
  }));
  const linhasVistas = new Set();
  $('#rs-enviar')?.addEventListener('click', acao(() => q(sb.rpc('enviar_resultado', { p_evento: id, p_enviar: true })), 'Enviado para validação.'));
  $('#rs-devolver')?.addEventListener('click', acao(() => q(sb.rpc('enviar_resultado', { p_evento: id, p_enviar: false })), 'Devolvido para rascunho.'));
  $('#rs-publicar')?.addEventListener('click', (ev) => { if (doisToques(ev.target, 'Confirmar publicação')) acao(async () => { const v = await q(sb.rpc('publicar_resultado', { p_evento: id })); aviso(`Resultado publicado (versão ${v}).`); })(); });
  $$('[data-ct]').forEach((f) => f.addEventListener('submit', (ev) => acao(() => q(sb.rpc('responder_contestacao', { p_id: f.dataset.ct, p_aceitar: ev.submitter?.dataset.ok === '1', p_resposta: $('input', f).value })), 'Contestação respondida.')(ev)));
}

/* ---------------- Página pública do resultado ---------------- */

async function resultadoPublico(id) {
  const r = await q(sb.rpc('resultado_do_evento', { p_evento: id }));
  if (!r) { app.innerHTML = `<div class="caixa"><h2>Resultado não disponível</h2><p>Este evento ainda não tem resultado publicado.</p><a class="btn sec" href="#/evento/${id}">Ver evento</a></div>`; return; }
  const rodadas = [...new Set(r.linhas.map((l) => l.rodada))];
  const fotos = await q(sb.from('evento_fotos').select('path, legenda').eq('evento_id', id).order('created_at'));
  // Agregados por lado e por unidade: só soma o que foi apurado; sem apuração fica N/D
  const agregar = (chave) => { const m = new Map(); r.linhas.forEach((l) => { const k = l[chave]; if (!k) return; const g = m.get(k) || { nome: k, ops: 0, vit: 0, part: 0, elim: null, obj: null }; g.part++; if (l.resultado === 'vitoria') g.vit++;
    if (l.eliminacoes != null) g.elim = (g.elim || 0) + l.eliminacoes; if (l.objetivos != null) g.obj = (g.obj || 0) + l.objetivos; m.set(k, g); }); return [...m.values()].sort((a, b) => b.vit - a.vit || (b.obj || 0) - (a.obj || 0)); };
  const tabelaAg = (titulo, rot, linhas) => (linhas.length ? `<div class="caixa"><h2>${titulo}</h2><div class="tabela-box"><table><thead><tr><th>${rot}</th><th>Participações</th><th>Vitórias individuais</th><th>Objetivos</th><th>Eliminações</th></tr></thead><tbody>
    ${linhas.map((g) => `<tr><td><b>${esc(g.nome)}</b></td><td>${g.part}</td><td>${g.vit}</td><td>${nd(g.obj)}</td><td>${nd(g.elim)}</td></tr>`).join('')}</tbody></table></div></div>` : '');
  const temNum = (c) => r.linhas.some((l) => l[c] != null);
  const cols = COLS_NUM.filter((c) => temNum(c[0]));
  app.innerHTML = `<a class="voltar" href="#/evento/${id}">← ${esc(r.titulo)}</a>${r.banner_path ? `<img class="capa-campo" src="${esc(urlMidia(r.banner_path))}" alt="">` : ''}
    <span class="chip ok">${r.status === 'retificado' ? 'Resultado retificado' : 'Resultado oficial'}</span><h1>${esc(r.titulo)}</h1>
    <div class="meta"><span><a href="#/campo/${r.campo_id}">${esc(r.campo)}</a></span><span>${dataBR(r.data_inicio)}</span><span>${esc(r.modalidade)}</span><span>Versão ${r.versao}, publicada em ${dataBR(r.publicado_em)}</span></div>
    <div class="caixa"><p><b>${APURACAO[r.apuracao]}</b> · ${COBERTURA[r.cobertura]}</p>${r.regras_apuracao ? `<p class="regras">${esc(r.regras_apuracao)}</p>` : ''}
      <p class="vazio">N/D significa que o dado não foi apurado; não é zero. Quem não tem perfil público aparece sem identificação.</p>
      ${r.participei ? `<a class="btn" href="#/aar/${id}">Abrir meu relatório pós-operação</a>` : ''}</div>
    ${rodadas.map((nome) => `<div class="caixa"><h2>${esc(nome)}</h2><div class="tabela-box"><table><thead><tr><th>Operador</th><th>Facção / lado</th><th>Resultado</th>${cols.map((c) => `<th title="${c[2]}">${c[1]}</th>`).join('')}</tr></thead><tbody>
      ${r.linhas.filter((l) => l.rodada === nome).map((l) => `<tr${l.eu ? ' class="eu-linha"' : ''}><td>${l.nickname ? `<a href="#/operador/${encodeURIComponent(l.nickname)}">${avatarHtml(l)} ${esc(l.nickname)}</a>` : '<span class="vazio">Operador reservado</span>'}${l.equipe ? ` <span class="vazio">[${esc(l.equipe)}]</span>` : ''}${l.eu ? ' <span class="chip">você</span>' : ''}</td>
        <td>${esc(l.faccao || '—')}</td><td>${l.resultado ? RES[l.resultado] : ND}</td>${cols.map((c) => `<td>${nd(l[c[0]])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`).join('')}
    ${tabelaAg('Por facção / lado', 'Lado', agregar('faccao'))}${tabelaAg('Por unidade', 'Unidade', agregar('equipe'))}
    ${fotos.length ? `<div class="caixa"><h2>Álbum do evento</h2><div class="galeria">${fotos.map((f) => `<figure><img src="${esc(urlMidia(f.path))}" alt="${esc(f.legenda || 'Foto do evento')}" loading="lazy">${f.legenda ? `<figcaption>${esc(f.legenda)}</figcaption>` : ''}</figure>`).join('')}</div></div>` : ''}`;
}

/* ---------------- Relatório pós-operação (AAR) ---------------- */

async function aar(id) {
  if (!exigirLogin()) return;
  const [r, m] = await Promise.all([q(sb.rpc('resultado_do_evento', { p_evento: id })), q(sb.rpc('meu_aar', { p_evento: id }))]);
  if (!m?.presente) return negado('O relatório pós-operação é de quem teve a presença registrada neste evento.');
  if (!r) { app.innerHTML = `<div class="caixa"><span class="chip alerta">Missão encerrada</span><h2>Aguardando resultado</h2><p>Sua presença está registrada. O relatório aparece aqui quando a organização publicar o resultado oficial.</p><a class="btn sec" href="#/operador">Voltar à Central do Operador</a></div>`; return; }
  const x = m.escalacao, L = m.linhas;
  const somaDe = (c) => (L.some((l) => l[c] != null) ? L.reduce((s, l) => s + (l[c] ?? 0), 0) : null);
  const pares = L.filter((l) => l.eliminacoes != null && l.sofridas != null);
  const kd = !pares.length ? null : (() => { const e = pares.reduce((s, l) => s + l.eliminacoes, 0), d = pares.reduce((s, l) => s + l.sofridas, 0); return d ? `${(e / d).toFixed(2).replace('.', ',')} (${e}/${d})` : `sem eliminações sofridas (${e} efetuadas)`; })();
  const prazo = new Date(new Date(r.publicado_em).getTime() + r.prazo_contestacao_dias * 864e5);
  const aberta = m.contestacoes.find((c) => c.status === 'aberta');
  app.innerHTML = `<a class="voltar" href="#/operador">← Central do Operador</a>${r.banner_path ? `<img class="capa-campo" src="${esc(urlMidia(r.banner_path))}" alt="">` : ''}
    <span class="chip ok">Missão concluída</span><h1>${esc(r.titulo)}</h1>
    <div class="meta"><span>${esc(r.campo)}</span><span>${dataBR(r.data_inicio)}</span><span>${esc(r.modalidade)}</span></div>
    <div class="caixa"><h2>Sua escalação</h2><p>${x?.equipe_nome ? `<b>${esc(x.equipe_nome)}</b> [${esc(x.equipe_sigla)}]${x.squad_nome ? ' · Squad ' + esc(x.squad_nome) : ''} · ${CARGOS[x.cargo] || ''}` : 'Sem unidade neste evento'}${x?.classe ? ' · ' + esc(x.classe) : ''}</p>
      <p class="vazio">É o registro do dia do evento: mudar de unidade depois não altera este relatório.</p></div>
    <div class="caixa"><h2>Seu desempenho</h2>${L.length ? `<div class="stats">
        <div class="stat"><b>${L.filter((l) => l.resultado === 'vitoria').length}–${L.filter((l) => l.resultado === 'derrota').length}–${L.filter((l) => l.resultado === 'empate').length}</b><span>Vitórias–derrotas–empates</span></div>
        <div class="stat"><b>${nd(somaDe('eliminacoes'))}</b><span>Eliminações verificadas</span></div><div class="stat"><b>${kd ? esc(kd) : ND}</b><span>K/D</span></div>
        <div class="stat"><b>${nd(somaDe('objetivos'))}</b><span>Objetivos</span></div><div class="stat"><b>${nd(somaDe('reanimacoes'))}</b><span>Reanimações simuladas</span></div><div class="stat"><b id="aar-xp">${ND}</b><span>XP ganho neste evento</span></div></div>
      <div class="tabela-box"><table><thead><tr><th>Partida</th><th>Facção / lado</th><th>Resultado</th>${COLS_NUM.map((c) => `<th title="${c[2]}">${c[1]}</th>`).join('')}<th>Fair play</th></tr></thead><tbody>
        ${L.map((l) => `<tr><td>${esc(l.sumula_nome)}</td><td>${esc(l.faccao || '—')}</td><td>${l.resultado ? RES[l.resultado] : ND}</td>${COLS_NUM.map((c) => `<td>${nd(l[c[0]])}</td>`).join('')}<td>${l.fair_play == null ? ND : l.fair_play ? 'Sim' : 'Não'}</td></tr>`).join('')}</tbody></table></div>
      <p class="vazio">K/D é a soma das eliminações efetuadas dividida pela soma das sofridas, só nas partidas em que os dois números foram apurados. O XP deste evento soma presença e resultado, conforme a regra em vigor.</p>`
      : '<p class="vazio">Sua presença está registrada, mas você não aparece na súmula publicada.</p>'}
      <div class="acoes">${L.length ? '<button class="btn" type="button" id="aar-compartilhar">Compartilhar meu resultado</button>' : ''}<a class="btn sec" href="#/resultado/${id}">Ver resultado completo e álbum</a><a class="btn sec" href="#/campo/${r.campo_id}">Avaliar o campo</a></div></div>
    <div class="caixa"><h2>Contestação</h2>${m.contestacoes.map((c) => `<p><span class="chip ${c.status === 'aberta' ? 'alerta' : 'cinza'}">${c.status}</span> ${esc(c.texto)}${c.resposta ? `<br><span class="vazio">Resposta: ${esc(c.resposta)}</span>` : ''}</p>`).join('')}
      ${aberta ? '' : new Date() <= prazo ? `<form id="aar-ct"><label>Algo está errado? Explique o que e em qual partida (prazo até ${dataBR(prazo.toISOString())})<textarea id="aar-texto" required minlength="10" maxlength="1000"></textarea></label><button class="btn sec" type="submit">Enviar contestação</button></form>` : '<p class="vazio">O prazo de contestação deste resultado terminou.</p>'}</div>`;
  q(sb.from('xp_ledger').select('xp').eq('evento_id', id).eq('user_id', user.id)).then((l) => { if ($('#aar-xp') && l.length) $('#aar-xp').textContent = l.reduce((s, x) => s + x.xp, 0) + ' XP'; }).catch(() => {});
  $('#aar-compartilhar')?.addEventListener('click', async () => {
    const link = new URL(RAIZ || '.', document.baseURI).href + '#/resultado/' + id;
    const texto = `Missão concluída: ${r.titulo}, no campo ${r.campo}. ${L.filter((l) => l.resultado === 'vitoria').length} vitórias em ${L.length} ${L.length === 1 ? 'partida' : 'partidas'}${somaDe('objetivos') != null ? `, ${somaDe('objetivos')} objetivos` : ''}${kd ? `, K/D ${kd}` : ''}.`;
    try { if (navigator.share) await navigator.share({ title: 'Campo de Batalha', text: texto, url: link }); else { await navigator.clipboard.writeText(texto + ' ' + link); aviso('Texto e link copiados.'); } } catch (err) { if (err?.name !== 'AbortError') aviso('Não foi possível compartilhar.', true); }
  });
  $('#aar-ct')?.addEventListener('submit', async (ev) => { ev.preventDefault(); try { await q(sb.rpc('contestar_resultado', { p_evento: id, p_texto: $('#aar-texto').value })); aviso('Contestação enviada para a organização.'); rotear(); } catch (err) { falha(err); } });
}

// Central do Operador: missões encerradas, aguardando resultado ou com relatório
async function missoesDoOperador() {
  const alvo = $('#op-missoes'); if (!alvo) return;
  const lista = await q(sb.rpc('minhas_missoes'));
  alvo.innerHTML = `<div class="caixa"><h2>Missões e relatórios</h2>${lista.length ? lista.slice(0, 12).map((m) => { const pub = m.status === 'publicado' || m.status === 'retificado';
    return `<div class="item-linha"><div><b>${esc(m.titulo)}</b> <span class="chip ${pub ? 'ok' : 'alerta'}">${pub ? 'Missão concluída' : 'Aguardando resultado'}</span><p class="vazio">${esc(m.campo)} · ${dataBR(m.data_inicio)}</p></div>
      <div class="acoes">${pub ? `<a class="btn mini" href="#/aar/${m.id}">Relatório pós-operação</a>` : ''}</div></div>`; }).join('') : '<p class="vazio">Seus relatórios aparecem aqui depois da primeira presença registrada.</p>'}</div>`;
}

// Página do evento: como o resultado é apurado e link para o resultado publicado
async function blocoResultado(id) {
  const e = await q(sb.from('eventos').select('apuracao, cobertura, regras_apuracao, resultado_status').eq('id', id).maybeSingle());
  if (!e || location.hash.slice(1) !== '/evento/' + id && window.ROTA_INICIAL !== '/evento/' + id) return;
  const pub = e.resultado_status === 'publicado' || e.resultado_status === 'retificado';
  app.insertAdjacentHTML('beforeend', `<div class="caixa"><h2>Apuração e resultados</h2><p><b>${APURACAO[e.apuracao]}</b> · ${COBERTURA[e.cobertura]}</p>${e.regras_apuracao ? `<p class="regras">${esc(e.regras_apuracao)}</p>` : ''}
    ${pub ? `<a class="btn" href="#/resultado/${id}">Ver resultado oficial</a>` : ''}</div>`);
}

/* ---------------- Comparação por período ---------------- */

async function comparar(a, b) {
  const [x, y] = await Promise.all([a, b].map((n) => q(sb.rpc('perfil_publico', { p_nickname: decodeURIComponent(n) }))));
  if (!x || !y) { app.innerHTML = '<div class="caixa"><h2>Comparação indisponível</h2><p>Um dos perfis não existe ou é privado.</p><a class="btn sec" href="#/operadores">Buscar operadores</a></div>'; return; }
  const ano = new Date().getFullYear();
  app.innerHTML = `<a class="voltar" href="#/operador/${encodeURIComponent(y.nickname)}">← ${esc(y.nickname)}</a><h1>Comparação</h1>
    <div class="caixa"><div class="campos-form"><label>Período<select id="cp-periodo"><option value="carreira">Carreira</option><option value="ano">Este ano</option><option value="trimestre">Últimos 3 meses</option><option value="mes">Últimos 30 dias</option><option value="datas">Entre datas</option></select></label>
      <label>De<input type="date" id="cp-de" disabled></label><label>Até<input type="date" id="cp-ate" disabled></label>
      <label>Modalidade<select id="cp-mod"><option value="">Todas</option>${opcoes(MODALIDADES)}</select></label></div>
      <div class="tabela-box"><table><thead><tr><th></th><th>${avatarHtml(x)} ${esc(x.nickname)}</th><th>${avatarHtml(y)} ${esc(y.nickname)}</th></tr></thead><tbody id="cp-linhas"></tbody></table></div>
      <p class="vazio">Os dois lados usam o mesmo período e a mesma modalidade. N/D significa que o dado não existe ou que o operador preferiu não mostrar; não é zero. K/D não mede habilidade sozinho: objetivos, vitórias e fair play contam tanto quanto.</p></div>`;
  const iso = (d) => d.toISOString().slice(0, 10);
  const desenhar = async () => {
    const p = $('#cp-periodo').value, hoje = new Date(); let de = null, ate = null;
    $('#cp-de').disabled = $('#cp-ate').disabled = p !== 'datas';
    if (p === 'ano') de = `${ano}-01-01`; else if (p === 'trimestre') de = iso(new Date(hoje - 90 * 864e5)); else if (p === 'mes') de = iso(new Date(hoje - 30 * 864e5));
    else if (p === 'datas') { de = $('#cp-de').value || null; ate = $('#cp-ate').value || null; }
    const [sx, sy] = await Promise.all([x, y].map((o) => q(sb.rpc('estatisticas_publicas', { p_nickname: o.nickname, p_de: de, p_ate: ate, p_modalidade: $('#cp-mod').value || null }))));
    const lx = linhasEstat(sx), ly = linhasEstat(sy);
    $('#cp-linhas').innerHTML = lx.map(([r, v], i) => `<tr><td>${r}</td><td>${nd(v)}</td><td>${nd(ly[i][1])}</td></tr>`).join('');
  };
  ['#cp-periodo', '#cp-de', '#cp-ate', '#cp-mod'].forEach((s) => $(s).addEventListener('change', () => desenhar().catch(falha)));
  await desenhar();
}
