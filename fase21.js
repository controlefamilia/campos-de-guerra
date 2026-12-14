/* ---------------- Times do jogo ----------------
   Escolha online: o Comando cadastra os times (nome, vagas, cor) e o jogador escolhe num popup depois de pagar.
   Escolha no campo: a equipe do jogo cria os times e põe neles quem passou pela portaria. */

const MODOS_TIME = [['nenhuma', 'Sem escolha de time'], ['online', 'Escolha de time online'], ['campo', 'Escolha de time no campo']];
const PALETA_NOVO_TIME = ['#E5484D', '#3E8ED0', '#46A758', '#F5C542', '#A970FF', '#F76B15', '#E93D82', '#12A594'];

async function timesDoJogoPainel(e) {
  const alvo = $('#times-jogo'); if (!alvo) return;
  const [times, ings] = await Promise.all([
    q(sb.rpc('times_do_jogo', { p_evento: e.id })),
    q(sb.from('ingressos').select('id, participante_nome, jogo_faccao, jogo_numero, checkin_em, checkout_em, status, cliente:profiles!ingressos_cliente_id_fkey(nome, usuario, codigo, avatar_path)')
      .eq('evento_id', e.id).in('status', ['pago', 'utilizado']).order('jogo_numero', { ascending: true, nullsFirst: false })),
  ]);
  const modo = e.escolha_time || 'nenhuma';
  const pessoa = (i) => ({ ...(i.cliente || {}), nome: i.participante_nome || i.cliente?.nome || 'Operador' });
  const semTime = ings.filter((i) => !i.jogo_faccao || !times.some((t) => t.nome === i.jogo_faccao));
  const podeEntrar = (i) => modo !== 'campo' || (i.checkin_em && !i.checkout_em);
  const membro = (i) => `<div class="tm-membro">${fotoPessoa(pessoa(i), 'mini')}<span class="pessoa-txt"><b>${i.jogo_numero ? '#' + i.jogo_numero + ' · ' : ''}${esc(pessoa(i).nome)}</b>
      <span>${i.cliente?.codigo ? nomeId(i.cliente) : ''}${modo === 'campo' && !i.checkin_em ? ' · sem entrada na portaria' : ''}</span></span>
      <button type="button" class="btn sec mini" data-tm-tirar="${i.id}" aria-label="Tirar do time">Tirar</button></div>`;
  alvo.innerHTML = `<div class="jg-tipos tm-modos" role="tablist">${MODOS_TIME.map(([k, r]) => `<button type="button" data-tm-modo="${k}" class="${k === modo ? 'ativa' : ''}">${r}</button>`).join('')}</div>
    <p class="sub">${modo === 'online' ? 'Depois que o pagamento é confirmado, o jogador escolhe o time numa janela no site e no app. Times completos ficam bloqueados.'
      : modo === 'campo' ? 'A equipe do jogo cria os times e põe em cada um quem já passou pela portaria.'
      : 'Os times são definidos na portaria ou no jogo ao vivo, como antes.'}</p>
    ${modo === 'nenhuma' ? '' : `
    <div class="tm-grade">${times.map((t) => {
      const ms = ings.filter((i) => i.jogo_faccao === t.nome), cheio = t.vagas && ms.length >= t.vagas;
      const livres = ings.filter((i) => i.jogo_faccao !== t.nome && podeEntrar(i));
      return `<article class="tm-time" style="--cor:${esc(t.cor)}">
        <div class="tm-topo"><input type="color" value="${esc(t.cor)}" data-tm-cor="${t.id}" aria-label="Cor do time">
          <input class="tm-nome" value="${esc(t.nome)}" maxlength="40" data-tm-nome="${t.id}" aria-label="Nome do time">
          <span class="chip ${cheio ? 'vermelho' : 'ok'}">${ms.length}${t.vagas ? '/' + t.vagas : ''}</span></div>
        <div class="tm-linha"><label>Vagas<input type="number" min="1" max="500" value="${t.vagas || ''}" placeholder="Livre" data-tm-vagas="${t.id}"></label>
          <button type="button" class="btn mini" data-tm-salvar="${t.id}">Salvar</button><button type="button" class="btn sec mini perigo" data-tm-apagar="${t.id}">Apagar</button></div>
        <div class="tm-membros">${ms.length ? ms.map(membro).join('') : '<p class="vazio">Ninguém neste time ainda.</p>'}</div>
        ${livres.length && !cheio ? `<div class="tm-linha"><select data-tm-pessoa="${t.id}" aria-label="Quem vai para este time"><option value="">Pôr alguém neste time…</option>
          ${livres.map((i) => `<option value="${i.id}">${i.jogo_numero ? '#' + i.jogo_numero + ' · ' : ''}${esc(pessoa(i).nome)}${i.jogo_faccao ? ' (' + esc(i.jogo_faccao) + ')' : ''}</option>`).join('')}</select>
          <button type="button" class="btn mini" data-tm-por="${t.id}" data-nome="${esc(t.nome)}">Pôr no time</button></div>` : ''}
      </article>`;
    }).join('')}
      <form class="tm-time tm-novo" id="tm-novo"><h3>Novo time</h3>
        <div class="tm-topo"><input type="color" id="tm-cor" value="${PALETA_NOVO_TIME[times.length % PALETA_NOVO_TIME.length]}" aria-label="Cor do time">
          <input class="tm-nome" id="tm-nome" required maxlength="40" placeholder="Nome do time" value="${times.length ? '' : 'Alfa'}"></div>
        <label>Quantidade de pessoas<input type="number" id="tm-vagas" min="1" max="500" placeholder="Sem limite"></label>
        <button class="btn" type="submit">Criar time</button></form></div>
    ${semTime.length ? `<div class="tm-sem"><h3>Sem time (${semTime.length})</h3><p class="vazio">${semTime.map((i) => esc(pessoa(i).nome) + (modo === 'campo' && !i.checkin_em ? ' (sem entrada)' : '')).join(' · ')}</p></div>` : ''}`}`;

  const recarregar = () => timesDoJogoPainel({ ...e }).catch(falha);
  $$('[data-tm-modo]', alvo).forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.tmModo === modo) return;
    try {
      await q(sb.from('eventos').update({ escolha_time: b.dataset.tmModo }).eq('id', e.id));
      e.escolha_time = b.dataset.tmModo;
      if (b.dataset.tmModo !== 'nenhuma' && !times.length) {
        const base = (await q(sb.from('modalidade_regras').select('faccoes').eq('modalidade', e.modalidade).maybeSingle()).catch(() => null))?.faccoes || ['Alfa', 'Bravo'];
        await q(sb.from('jogo_times').insert(base.slice(0, 6).map((nome, k) => ({ evento_id: e.id, nome, cor: PALETA_NOVO_TIME[k % PALETA_NOVO_TIME.length], ordem: k + 1 }))));
      }
      aviso(b.dataset.tmModo === 'online' ? 'Escolha de time online ligada. Confira os times e as vagas.' : b.dataset.tmModo === 'campo' ? 'Escolha de time no campo ligada.' : 'Escolha de time desligada.');
      recarregar();
    } catch (err) { falha(err); }
  }));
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
    try { await q(sb.from('jogo_times').delete().eq('id', t.id)); aviso('Time apagado. Quem estava nele ficou sem time.'); recarregar(); } catch (err) { falha(err); }
  }));
  $$('[data-tm-por]', alvo).forEach((b) => b.addEventListener('click', async () => {
    const ing = $(`[data-tm-pessoa="${b.dataset.tmPor}"]`).value;
    if (!ing) return aviso('Escolha quem vai para este time.', true);
    try { await q(sb.rpc('definir_time', { p_ingresso: ing, p_faccao: b.dataset.nome })); recarregar(); } catch (err) { falha(err); }
  }));
  $$('[data-tm-tirar]', alvo).forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.rpc('definir_time', { p_ingresso: b.dataset.tmTirar, p_faccao: '' })); recarregar(); } catch (err) { falha(err); }
  }));
}

/* Jogador: janela para escolher o time depois que o ingresso é liberado */
let TIME_ADIADO = (() => { try { return JSON.parse(sessionStorage.getItem('time-depois') || '[]'); } catch { return []; } })();
async function escolhaDeTimePendente(forcarIngresso) {
  if (!user || typeof abrirModal !== 'function') return;
  const ings = await q(sb.from('ingressos').select('id, jogo_faccao, participante_nome, evento:eventos!inner(id, titulo, data_inicio, escolha_time)')
    .eq('cliente_id', user.id).in('status', ['pago', 'utilizado']).eq('evento.escolha_time', 'online').gt('evento.data_inicio', new Date().toISOString())
    .order('created_at')).catch(() => []);
  const i = forcarIngresso ? ings.find((x) => x.id === forcarIngresso) : ings.find((x) => !x.jogo_faccao && !TIME_ADIADO.includes(x.id));
  if (!i) return;
  const times = await q(sb.rpc('times_do_jogo', { p_evento: i.evento.id })).catch(() => []);
  if (!times.length) return;
  const m = abrirModal(`<p class="rotulo">// Escolha seu time</p><h2>${esc(i.evento.titulo)}</h2>
    <p class="sub">${dataBR(i.evento.data_inicio)}${i.participante_nome ? ' · ingresso de ' + esc(i.participante_nome) : ''}. Toque no time em que você vai jogar.</p>
    <div class="tm-escolha">${times.map((t) => {
      const cheio = t.vagas && t.ocupadas >= t.vagas, meu = i.jogo_faccao === t.nome;
      return `<button type="button" class="tm-opcao${meu ? ' meu' : ''}" style="--cor:${esc(t.cor)}" data-escolher="${t.id}" ${cheio && !meu ? 'disabled' : ''}>
        <i></i><b>${esc(t.nome)}</b><span>${meu ? 'Seu time' : cheio ? 'Completo' : t.vagas ? `${t.vagas - t.ocupadas} ${t.vagas - t.ocupadas === 1 ? 'vaga livre' : 'vagas livres'} · ${t.ocupadas}/${t.vagas}` : `${t.ocupadas} no time`}</span></button>`;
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
      if (location.hash.startsWith('#/ingressos')) rotear();
    } catch (err) { fecharModal(); falha(err); }
  }));
}

// Meus ingressos: jogos com escolha online mostram o time e o botão para escolher ou trocar
async function meusTimes(el) {
  if (!el || !user) return;
  const ings = await q(sb.from('ingressos').select('id, jogo_faccao, jogo_numero, participante_nome, evento:eventos!inner(id, titulo, data_inicio, escolha_time)')
    .eq('cliente_id', user.id).in('status', ['pago', 'utilizado']).eq('evento.escolha_time', 'online').gt('evento.data_inicio', new Date().toISOString()).order('created_at')).catch(() => []);
  if (!ings.length) { el.innerHTML = ''; return; }
  const cores = {};
  await Promise.all([...new Set(ings.map((i) => i.evento.id))].map(async (ev) => { (await q(sb.rpc('times_do_jogo', { p_evento: ev })).catch(() => [])).forEach((t) => { cores[ev + t.nome] = t.cor; }); }));
  el.innerHTML = `<div class="caixa tm-meus"><h2>Seu time</h2>${ings.map((i) => `<div class="tm-meu" style="--cor:${esc(cores[i.evento.id + i.jogo_faccao] || 'var(--borda-forte)')}">
    <i></i><span class="pessoa-txt"><b>${i.jogo_faccao ? esc(i.jogo_faccao) + (i.jogo_numero ? ' · #' + i.jogo_numero : '') : 'Time não escolhido'}</b><span>${esc(i.evento.titulo)} · ${dataBR(i.evento.data_inicio)}</span></span>
    <button type="button" class="btn ${i.jogo_faccao ? 'sec ' : ''}mini" data-meu-time="${i.id}">${i.jogo_faccao ? 'Trocar' : 'Escolher time'}</button></div>`).join('')}</div>`;
  $$('[data-meu-time]', el).forEach((b) => b.addEventListener('click', () => escolhaDeTimePendente(b.dataset.meuTime)));
}
// Ao abrir o site logado, pergunta o time se houver ingresso liberado sem time
setTimeout(() => { if (typeof AREA !== 'undefined' && AREA === 'site' && user) escolhaDeTimePendente().catch(() => {}); }, 2500);
