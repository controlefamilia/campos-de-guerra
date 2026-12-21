/* ---------------- Times do jogo ----------------
   Escolha online: o Comando cadastra os times (nome, vagas, cor) e o jogador escolhe num popup depois de pagar.
   Escolha no campo: a equipe do jogo cria os times e põe neles quem passou pela portaria. */

const MODOS_TIME = [['automatico', 'Automática'], ['online', 'Jogador escolhe'], ['campo', 'Equipe monta no campo']];
const modoTime = (v) => (v === 'online' || v === 'automatico' ? v : 'campo');
const PALETA_NOVO_TIME = ['#E5484D', '#3E8ED0', '#46A758', '#F5C542', '#A970FF', '#F76B15', '#E93D82', '#12A594'];

/* Times do jogo
   Online: o Comando cadastra os times (nome, vagas, cor) e o jogador escolhe numa janela depois de pagar.
   No campo: depois que a pessoa entra pela portaria, a arbitragem (ou quem responde pelo jogo) põe cada uma num time.
   O número do operador e a cor do time saem nessa hora e já valem para o mapa ao vivo. */
async function timesDoJogoPainel(e) {
  const alvo = $('#times-jogo'); if (!alvo) return;
  const podeModo = e.podeModo !== false;
  const [times, ops, membros, podeMover] = await Promise.all([
    q(sb.rpc('times_do_jogo', { p_evento: e.id })),
    q(sb.rpc('operadores_do_jogo', { p_evento: e.id })).catch(() => []),
    q(sb.rpc('membros_dos_times', { p_evento: e.id })).catch(() => []),
    q(sb.rpc('pode_realocar', { p_evento: e.id })).catch(() => false), // trocar ou tirar de time: Comando e equipe do Comando
  ]);
  const reservados = (time) => membros.filter((m) => m.time_nome === time && !m.pago);
  const modo = modoTime(e.escolha_time);
  const dentro = (o) => o.checkin_em && !o.checkout_em;
  const semTime = ops.filter((o) => !o.jogo_faccao || !times.some((t) => t.nome === o.jogo_faccao));
  const aguardando = semTime.filter(dentro), foraAinda = semTime.filter((o) => !dentro(o));
  const nomeOp = (o) => `${o.jogo_numero ? '#' + o.jogo_numero + ' · ' : ''}${esc(o.nome || 'Operador')}`;
  const pelaEquipe = new Set(membros.filter((m) => m.pela_equipe).map((m) => m.ingresso_id));
  const moverSel = (id, atual) => !podeMover ? '' : `<select class="tm-mover" data-tm-mover="${id}" aria-label="Mover para outro time"><option value="">Mover</option>${times.filter((t) => t.nome !== atual).map((t) => {
      const cheio = t.vagas && t.ocupadas >= t.vagas; return `<option value="${esc(t.nome)}"${cheio ? ' disabled' : ''}>${esc(t.nome)}${cheio ? ' (completo)' : ''}</option>`; }).join('')}<option value="__tirar">Tirar do time</option></select>`;
  const reservado = (m, t) => `<div class="tm-membro tm-reserva"><span class="pessoa-txt"><b>${esc(m.nome)}${m.codigo ? ' #' + m.codigo : ''}</b><span>reservado, aguardando pagamento${m.pela_equipe ? ' · colocado pelo campo' : ''}</span></span>${moverSel(m.ingresso_id, t)}</div>`;
  const membro = (o) => `<div class="tm-membro">${fotoPessoa({ avatar_path: o.avatar_path, nome: o.nome }, 'mini')}<span class="pessoa-txt"><b>${nomeOp(o)}</b>
      <span>${o.codigo ? '#' + o.codigo : ''}${!o.checkin_em ? ' · ainda não entrou' : o.checkout_em ? ' · saiu do campo' : ''}${pelaEquipe.has(o.id) ? ' · colocado pelo campo' : ''}</span></span>
      ${moverSel(o.id, o.jogo_faccao)}</div>`;
  const botoesTime = (o) => times.map((t) => { const cheio = t.vagas && t.ocupadas >= t.vagas;
    return `<button type="button" class="tm-por" style="--cor:${esc(t.cor)}" data-tm-por="${o.id}" data-nome="${esc(t.nome)}" ${cheio ? 'disabled title="Time completo"' : ''}>${esc(t.nome)}</button>`; }).join('');
  alvo.innerHTML = `${podeModo ? `<div class="jg-tipos tm-modos" role="tablist">${MODOS_TIME.map(([k, r]) => `<button type="button" data-tm-modo="${k}" class="${k === modo ? 'ativa' : ''}">${r}</button>`).join('')}</div>` : ''}
    <p class="sub">${modo === 'automatico' ? 'Na reserva, o sistema coloca cada jogador no time com menos gente, respeitando as vagas. O Comando e a equipe podem trocar com "Mover" e montar os times depois da portaria.'
      : modo === 'online' ? 'O jogador escolhe o time logo ao reservar, no site e no app: reservado aparece em amarelo e, quando o pagamento é confirmado, fica no time de vez. Cancelado sai do time. Times completos ficam bloqueados. Para equilibrar o jogo, use "Mover" na linha de cada pessoa: quem é realocado recebe um aviso e não troca mais de time sozinho. Só o Comando e a equipe do campo trocam jogadores de time.'
      : 'Depois que a pessoa entra pela portaria, ela aparece em "Esperando time". Toque no time de cada uma: o número e a cor saem na hora e já valem para o mapa ao vivo. Para trocar alguém de time, use "Mover" na linha da pessoa.'}</p>
    ${times.length ? `<div class="tm-espera"><h3>Esperando time (${aguardando.length})</h3>
      ${aguardando.length ? aguardando.map((o) => `<div class="tm-linha-op">${fotoPessoa({ avatar_path: o.avatar_path, nome: o.nome }, 'mini')}<span class="pessoa-txt"><b>${nomeOp(o)}</b><span>${o.codigo ? '#' + o.codigo : ''}</span></span>
        <div class="tm-botoes">${botoesTime(o)}</div></div>`).join('') : '<p class="vazio">Ninguém esperando. Quem passar pela portaria aparece aqui.</p>'}
      ${foraAinda.length ? `<p class="vazio">Ainda não entraram (${foraAinda.length}): ${foraAinda.slice(0, 40).map((o) => esc(o.nome || 'Operador')).join(' · ')}${foraAinda.length > 40 ? '…' : ''}</p>` : ''}</div>` : ''}
    <div class="tm-grade">${times.map((t) => {
      const ms = ops.filter((o) => o.jogo_faccao === t.nome), rs = reservados(t.nome), cheio = t.vagas && ms.length + rs.length >= t.vagas;
      return `<article class="tm-time" style="--cor:${esc(t.cor)}">
        <div class="tm-topo"><input type="color" value="${esc(t.cor)}" data-tm-cor="${t.id}" aria-label="Cor do time">
          <input class="tm-nome" value="${esc(t.nome)}" maxlength="40" data-tm-nome="${t.id}" aria-label="Nome do time">
          <span class="chip ${cheio ? 'vermelho' : 'ok'}">${ms.length + rs.length}${t.vagas ? '/' + t.vagas : ''}</span></div>
        <div class="tm-linha"><label>Vagas<input type="number" min="1" max="500" value="${t.vagas || ''}" placeholder="Livre" data-tm-vagas="${t.id}"></label>
          <button type="button" class="btn mini" data-tm-salvar="${t.id}">Salvar</button><button type="button" class="btn sec mini perigo" data-tm-apagar="${t.id}">Apagar</button></div>
        <div class="tm-membros">${ms.length ? ms.map(membro).join('') : ''}${rs.map((m) => reservado(m, t.nome)).join('')}${!ms.length && !rs.length ? '<p class="vazio">Ninguém neste time ainda.</p>' : ''}</div>
      </article>`;
    }).join('')}
      <form class="tm-time tm-novo" id="tm-novo"><h3>Novo time</h3>
        <div class="tm-topo"><input type="color" id="tm-cor" value="${PALETA_NOVO_TIME[times.length % PALETA_NOVO_TIME.length]}" aria-label="Cor do time">
          <input class="tm-nome" id="tm-nome" required maxlength="40" placeholder="Nome do time" value="${times.length ? '' : 'Alfa'}"></div>
        <label>Quantidade de pessoas<input type="number" id="tm-vagas" min="1" max="500" placeholder="Sem limite"></label>
        <button class="btn" type="submit">Criar time</button></form></div>`;

  const recarregar = () => timesDoJogoPainel({ ...e }).catch(falha);
  $$('[data-tm-modo]', alvo).forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.tmModo === modo) return;
    try {
      await q(sb.from('eventos').update({ escolha_time: b.dataset.tmModo }).eq('id', e.id));
      e.escolha_time = b.dataset.tmModo;
      aviso(b.dataset.tmModo === 'automatico' ? 'Times automáticos: cada reserva entra no time com menos gente.' : b.dataset.tmModo === 'online' ? 'O jogador escolhe o time na compra. Confira os times e as vagas.' : 'Escolha de time no campo: a arbitragem monta os times depois da entrada.');
      recarregar();
    } catch (err) { falha(err); }
  }));
  // Sem times ainda: cria os da modalidade para começar
  if (!times.length && (e.criarPadrao !== false)) {
    try {
      const base = (await q(sb.from('modalidade_regras').select('faccoes').eq('modalidade', e.modalidade).maybeSingle()).catch(() => null))?.faccoes || ['Alfa', 'Bravo'];
      await q(sb.from('jogo_times').insert(base.slice(0, 6).map((nome, k) => ({ evento_id: e.id, nome, cor: PALETA_NOVO_TIME[k % PALETA_NOVO_TIME.length], ordem: k + 1 }))));
      return timesDoJogoPainel({ ...e, criarPadrao: false });
    } catch { /* sem permissão para criar: fica o formulário */ }
  }
  $('#tm-novo')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await q(sb.from('jogo_times').insert({ evento_id: e.id, nome: $('#tm-nome').value.trim(), cor: $('#tm-cor').value, vagas: parseInt($('#tm-vagas').value, 10) || null, ordem: times.length + 1 }));
      aviso('Time criado.'); recarregar();
    } catch (err) { falha(/duplicate|unique/i.test(err.message) ? new Error('Já existe um time com esse nome neste jogo.') : err); }
  });
  $$('[data-tm-salvar]', alvo).forEach((b) => b.addEventListener('click', async () => {
    const k = b.dataset.tmSalvar;
    try {
      await q(sb.from('jogo_times').update({ nome: $(`[data-tm-nome="${k}"]`).value.trim(), cor: $(`[data-tm-cor="${k}"]`).value, vagas: parseInt($(`[data-tm-vagas="${k}"]`).value, 10) || null }).eq('id', k));
      aviso('Time salvo.'); recarregar();
    } catch (err) { falha(err); }
  }));
  $$('[data-tm-cor]', alvo).forEach((i) => i.addEventListener('input', () => { i.closest('.tm-time').style.setProperty('--cor', i.value); }));
  $$('[data-tm-apagar]', alvo).forEach((b) => b.addEventListener('click', async () => {
    const t = times.find((x) => x.id === b.dataset.tmApagar);
    if (b.dataset.certeza !== '1') { b.dataset.certeza = '1'; b.textContent = `Apagar ${t.nome}?`; return; }
    try { await q(sb.from('jogo_times').delete().eq('id', t.id)); aviso('Time apagado. Quem estava nele voltou para "Esperando time".'); recarregar(); } catch (err) { falha(err); }
  }));
  $$('[data-tm-por]', alvo).forEach((b) => b.addEventListener('click', async () => {
    $$(`[data-tm-por="${b.dataset.tmPor}"]`, alvo).forEach((x) => { x.disabled = true; }); b.classList.add('salvando');
    try {
      const r = await q(sb.rpc('definir_time', { p_ingresso: b.dataset.tmPor, p_faccao: b.dataset.nome }));
      aviso(`Operador #${r.jogo_numero} no time ${r.jogo_faccao}.`); recarregar();
    } catch (err) { falha(err); recarregar(); }
  }));
  // Realocar: a pessoa vai para o time escolhido (ou sai do time); depois disso não troca mais sozinha e recebe um aviso
  $$('[data-tm-mover]', alvo).forEach((sel) => sel.addEventListener('change', async () => {
    if (!sel.value) return;
    const tirar = sel.value === '__tirar'; sel.disabled = true;
    try {
      const r = await q(sb.rpc('definir_time', { p_ingresso: sel.dataset.tmMover, p_faccao: tirar ? '' : sel.value }));
      aviso(tirar ? 'Pessoa tirada do time.' : `Realocado para o time ${r.jogo_faccao}${r.jogo_numero ? ' · #' + r.jogo_numero : ''}.`); recarregar();
    } catch (err) { falha(err); recarregar(); }
  }));
}

// Nomes de quem está no time: pago em branco, reservado (aguardando pagamento) em amarelo
function nomesDoTime(membros, time) {
  const ms = (membros || []).filter((m) => m.time_nome === time);
  if (!ms.length) return '';
  return `<span class="tm-nomes">${ms.map((m) => `<em class="${m.pago ? 'tm-pago' : 'tm-reservado'}${m.meu ? ' tm-eu' : ''}" title="${m.pago ? 'Pago' : 'Reservado, aguardando pagamento'}">${esc(m.nome)}${m.codigo ? '#' + m.codigo : ''}</em>`).join('')}</span>`;
}
// Quadro dos times na página do jogo (escolha online)
async function quadroDeTimes(evento, el) {
  if (!el || !user) return;
  const [times, membros] = await Promise.all([q(sb.rpc('times_do_jogo', { p_evento: evento })).catch(() => []), q(sb.rpc('membros_dos_times', { p_evento: evento })).catch(() => [])]);
  if (!times.length) return;
  el.innerHTML = `<div class="caixa"><h2>Times</h2><p class="vazio">Nome em branco: pago. Em amarelo: reservado, aguardando pagamento.</p>
    <div class="tm-quadro">${times.map((t) => `<div class="tm-q" style="--cor:${esc(t.cor)}"><div class="tm-q-topo"><i></i><b>${esc(t.nome)}</b><span>${t.ocupadas}${t.vagas ? '/' + t.vagas : ''}</span></div>${nomesDoTime(membros, t.nome) || '<span class="vazio">Ninguém ainda.</span>'}</div>`).join('')}</div></div>`;
}

/* Jogador: janela para escolher o time (já na reserva, antes do pagamento ser confirmado) */
let TIME_ADIADO = (() => { try { return JSON.parse(sessionStorage.getItem('time-depois') || '[]'); } catch { return []; } })();
async function escolhaDeTimePendente(forcarIngresso) {
  if (!user || typeof abrirModal !== 'function') return;
  const ings = await q(sb.from('ingressos').select('id, status, jogo_faccao, time_pela_equipe, participante_nome, evento:eventos!inner(id, titulo, data_inicio, escolha_time)')
    .eq('cliente_id', user.id).in('status', ['aguardando_pagamento', 'pago', 'utilizado']).eq('evento.escolha_time', 'online').gt('evento.data_inicio', new Date().toISOString())
    .order('created_at')).catch(() => []);
  const i = forcarIngresso ? ings.find((x) => x.id === forcarIngresso) : ings.find((x) => !x.jogo_faccao && !TIME_ADIADO.includes(x.id));
  if (!i) return;
  if (i.time_pela_equipe && i.jogo_faccao) { aviso(`A equipe do campo colocou você no time ${i.jogo_faccao}. Para trocar, fale com o campo.`); return; }
  const [times, membros] = await Promise.all([q(sb.rpc('times_do_jogo', { p_evento: i.evento.id })).catch(() => []), q(sb.rpc('membros_dos_times', { p_evento: i.evento.id })).catch(() => [])]);
  if (!times.length) return;
  const m = abrirModal(`<p class="rotulo">// Escolha seu time</p><h2>${esc(i.evento.titulo)}</h2>
    <p class="sub">${dataBR(i.evento.data_inicio)}${i.participante_nome ? ' · ingresso de ' + esc(i.participante_nome) : ''}. Toque no time em que você vai jogar.${i.status === 'aguardando_pagamento' ? ' Sua vaga fica reservada no time (nome em amarelo) e confirma quando o pagamento for aprovado.' : ''}</p>
    <div class="tm-escolha">${times.map((t) => {
      const cheio = t.vagas && t.ocupadas >= t.vagas, meu = i.jogo_faccao === t.nome;
      return `<button type="button" class="tm-opcao${meu ? ' meu' : ''}" style="--cor:${esc(t.cor)}" data-escolher="${t.id}" ${cheio && !meu ? 'disabled' : ''}>
        <i></i><b>${esc(t.nome)}</b><span>${meu ? 'Seu time' : cheio ? 'Completo' : t.vagas ? `${t.vagas - t.ocupadas} ${t.vagas - t.ocupadas === 1 ? 'vaga livre' : 'vagas livres'} · ${t.ocupadas}/${t.vagas}` : `${t.ocupadas} no time`}</span>
        ${nomesDoTime(membros, t.nome)}</button>`;
    }).join('')}</div>
    <div class="acoes"><button type="button" class="btn sec" data-depois>Escolher depois</button></div>`);
  $('[data-depois]', m).addEventListener('click', () => {
    TIME_ADIADO.push(i.id); try { sessionStorage.setItem('time-depois', JSON.stringify(TIME_ADIADO)); } catch { /* sem armazenamento */ }
    fecharModal();
  });
  $$('[data-escolher]', m).forEach((b) => b.addEventListener('click', async () => {
    $$('[data-escolher]', m).forEach((x) => { x.disabled = true; }); b.classList.add('salvando');
    try {
      const r = await q(sb.rpc('escolher_time', { p_ingresso: i.id, p_time: b.dataset.escolher }));
      fecharModal(); aviso(`Pronto! Você está no time ${r.jogo_faccao}${r.jogo_numero ? ', operador #' + r.jogo_numero : ''}.`);
      if (hashAtual().startsWith('#/ingressos')) rotear();
    } catch (err) { fecharModal(); falha(err); }
  }));
}

// Meus ingressos: jogos com escolha online mostram o time e o botão para escolher ou trocar
async function meusTimes(el) {
  if (!el || !user) return;
  const ings = await q(sb.from('ingressos').select('id, status, jogo_faccao, jogo_numero, time_pela_equipe, participante_nome, evento:eventos!inner(id, titulo, data_inicio, escolha_time)')
    .eq('cliente_id', user.id).in('status', ['aguardando_pagamento', 'pago', 'utilizado']).eq('evento.escolha_time', 'online').gt('evento.data_inicio', new Date().toISOString()).order('created_at')).catch(() => []);
  if (!ings.length) { el.innerHTML = ''; return; }
  const cores = {};
  await Promise.all([...new Set(ings.map((i) => i.evento.id))].map(async (ev) => { (await q(sb.rpc('times_do_jogo', { p_evento: ev })).catch(() => [])).forEach((t) => { cores[ev + t.nome] = t.cor; }); }));
  el.innerHTML = `<div class="caixa tm-meus"><h2>Seu time</h2>${ings.map((i) => `<div class="tm-meu" style="--cor:${esc(cores[i.evento.id + i.jogo_faccao] || 'var(--borda-forte)')}">
    <i></i><span class="pessoa-txt"><b>${i.jogo_faccao ? esc(i.jogo_faccao) + (i.jogo_numero ? ' · #' + i.jogo_numero : '') : 'Time não escolhido'}</b><span>${esc(i.evento.titulo)} · ${dataBR(i.evento.data_inicio)}${i.status === 'aguardando_pagamento' && i.jogo_faccao ? ' · <em class="tm-reservado">reservado, aguardando pagamento</em>' : ''}</span></span>
    ${i.time_pela_equipe && i.jogo_faccao ? '<span class="chip">Definido pelo campo</span>' : `<button type="button" class="btn ${i.jogo_faccao ? 'sec ' : ''}mini" data-meu-time="${i.id}">${i.jogo_faccao ? 'Trocar' : 'Escolher time'}</button>`}</div>`).join('')}</div>`;
  $$('[data-meu-time]', el).forEach((b) => b.addEventListener('click', () => escolhaDeTimePendente(b.dataset.meuTime)));
}
// Ao abrir o site logado, pergunta o time se houver ingresso liberado sem time
setTimeout(() => { if (typeof AREA !== 'undefined' && AREA === 'site' && user) escolhaDeTimePendente().catch(() => {}); }, 2500);
