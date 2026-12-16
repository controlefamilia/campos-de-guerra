/* ---------------- Pessoas: número de identificação (NOME#12345) e busca com foto ----------------
   ---------------- Loja de aluguel de equipamentos do campo ---------------- */

const nomeId = (p) => `${esc(p?.usuario || p?.nickname || (p?.nome || 'Operador').split(' ')[0])}<small class="cod">#${p?.codigo ?? '-----'}</small>`;
const fotoPessoa = (p, cls = '') => p?.avatar_path
  ? `<img class="pessoa-foto ${cls}" src="${esc(urlMidia(p.avatar_path))}" alt="" loading="lazy">`
  : `<span class="pessoa-foto ${cls}" aria-hidden="true">${esc(((p?.nome || p?.usuario || '?').trim()[0] || '?').toUpperCase())}</span>`;
const linhaPessoa = (p) => `${fotoPessoa(p)}<span class="pessoa-txt"><b>${nomeId(p)}</b><span>${esc(p.nome || '')}${p.cidade ? ' · ' + esc(p.cidade) + (p.uf ? '/' + esc(p.uf) : '') : ''}</span></span>`;

/* Campo de busca de pessoas (nome, usuário, email ou #número), lista com foto como no Instagram.
   el: elemento onde o campo é desenhado. Devolve { valor(), limpar() } e chama aoEscolher(pessoa). */
function campoPessoa(el, { rotulo = 'Operador', dica = 'Nome, usuário, email ou #número', aoEscolher, obrigatorio = true } = {}) {
  let escolhido = null, timer = null, seq = 0;
  el.innerHTML = `<div class="pessoa-campo"><label>${esc(rotulo)}<span class="pessoa-busca">${ic('lupa')}<input type="search" autocomplete="off" placeholder="${esc(dica)}"${obrigatorio ? ' required' : ''}></span></label>
    <div class="pessoa-lista" role="listbox" hidden></div><div class="pessoa-escolhida" hidden></div></div>`;
  const inp = $('input', el), lista = $('.pessoa-lista', el), esc_ = $('.pessoa-escolhida', el);
  const mostrar = (p) => {
    escolhido = p;
    esc_.innerHTML = p ? `<div class="pessoa-item fixo">${linhaPessoa(p)}<button type="button" class="btn sec mini" data-trocar>Trocar</button></div>` : '';
    esc_.hidden = !p; inp.closest('label').hidden = !!p; lista.hidden = true;
    inp.required = obrigatorio && !p;
    $('[data-trocar]', esc_)?.addEventListener('click', () => { mostrar(null); inp.value = ''; inp.focus(); aoEscolher?.(null); });
    if (p) aoEscolher?.(p);
  };
  const buscar = async () => {
    const t = inp.value.trim(), meu = ++seq;
    if (t.length < 2) { lista.hidden = true; return; }
    lista.hidden = false; lista.innerHTML = '<p class="vazio">Buscando…</p>';
    try {
      const r = await q(sb.rpc('buscar_pessoas', { p_termo: t, p_limite: 8 }));
      if (meu !== seq) return;
      lista.innerHTML = r.length ? r.map((p, i) => `<button type="button" class="pessoa-item" role="option" data-i="${i}">${linhaPessoa(p)}</button>`).join('')
        : '<p class="vazio">Ninguém encontrado. A pessoa precisa ter cadastro no site.</p>';
      $$('[data-i]', lista).forEach((b) => b.addEventListener('click', () => mostrar(r[+b.dataset.i])));
    } catch (err) { lista.innerHTML = `<p class="vazio">${esc(err.message)}</p>`; }
  };
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(buscar, 250); });
  inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); clearTimeout(timer); buscar(); } });
  return { valor: () => escolhido, limpar: () => { mostrar(null); inp.value = ''; }, escolher: mostrar };
}

/* ---------------- Loja de aluguel ---------------- */
const FORMAS_ALUGUEL = [['pix', 'Pix'], ['dinheiro', 'Dinheiro']];
let CARRINHO = {}, COMBOS_LJ = {}, OPERADOR_LJ = null, PAGO_LJ = true;

async function lojaAluguel(campoId) {
  if (!exigirLogin()) return;
  const perms = await q(sb.rpc('minhas_permissoes', { p_campo: campoId })).catch(() => []);
  if (!perms.includes('estoque.gerenciar') && !ehAdmin()) return negado('A loja de aluguel deste campo não está liberada para o seu login.');
  const desde = new Date(Date.now() - 2 * 86400e3).toISOString();
  const [campo, itens, fora, jogos, locs, combos] = await Promise.all([
    q(sb.from('campos').select('id, nome').eq('id', campoId).maybeSingle()),
    q(sb.from('equipamentos').select('*').eq('campo_id', campoId).order('nome')),
    q(sb.from('emprestimos').select('equipamento_id, quantidade').eq('campo_id', campoId).is('devolvido_em', null)),
    q(sb.from('eventos').select('id, titulo, data_inicio').eq('campo_id', campoId).gte('data_inicio', desde).order('data_inicio').limit(20)),
    q(sb.from('locacoes').select('*, cliente:profiles!locacoes_cliente_id_fkey(id, nome, usuario, codigo, avatar_path), evento:eventos(titulo, data_inicio), itens:emprestimos(id, quantidade, valor_centavos, devolvido_em, equipamento:equipamentos(nome, consumivel))')
      .eq('campo_id', campoId).order('created_at', { ascending: false }).limit(200)),
    q(sb.from('equipamento_combos').select('*, itens:equipamento_combo_itens(quantidade, equipamento_id)').eq('campo_id', campoId).order('nome')).catch(() => []),
  ]);
  if (!campo) return negado('Campo não encontrado.');
  const emUso = (id) => fora.filter((m) => m.equipamento_id === id).reduce((s, m) => s + m.quantidade, 0);
  const livres = (it) => Math.max(it.quantidade_total - emUso(it.id), 0);
  const ativos = itens.filter((i) => i.ativo);
  const eqPor = (id) => itens.find((i) => i.id === id);
  // Quanto de cada equipamento os combos do carrinho já seguram (menos o combo "fora")
  const usoCombos = (eqId, fora = null) => Object.entries(COMBOS_LJ).reduce((s, [cid, n]) => {
    if (cid === fora) return s; const c = combos.find((x) => x.id === cid); const ci = c?.itens.find((x) => x.equipamento_id === eqId);
    return s + (ci ? ci.quantidade * n : 0); }, 0);
  const livresItem = (it) => Math.max(livres(it) - usoCombos(it.id), 0);
  const comboOk = (c) => c.ativo && c.itens.length >= 2 && c.itens.every((ci) => eqPor(ci.equipamento_id)?.ativo);
  const livresCombo = (c) => !comboOk(c) ? 0 : Math.min(...c.itens.map((ci) => { const it = eqPor(ci.equipamento_id);
    return Math.floor(Math.max(livres(it) - (CARRINHO[it.id] || 0) - usoCombos(it.id, c.id), 0) / ci.quantidade); }));
  const valorSeparado = (c) => c.itens.reduce((s, ci) => s + (eqPor(ci.equipamento_id)?.aluguel_centavos || 0) * ci.quantidade, 0);
  const nomeCombo = (n) => /^combo\b/i.test(n || '') ? esc(n) : `Combo ${esc(n)}`;
  const itensDoCombo = (c) => c.itens.map((ci) => `${ci.quantidade}× ${esc(eqPor(ci.equipamento_id)?.nome || '?')}`).join(' · ');
  Object.keys(COMBOS_LJ).forEach((k) => { const c = combos.find((x) => x.id === k); if (!c || !comboOk(c)) delete COMBOS_LJ[k]; });
  Object.keys(CARRINHO).forEach((k) => { const it = ativos.find((i) => i.id === k); if (!it) delete CARRINHO[k]; else CARRINHO[k] = Math.min(CARRINHO[k], livres(it)); if (!CARRINHO[k]) delete CARRINHO[k]; });
  const aReceber = locs.filter((l) => !l.pago && l.total_centavos > 0);
  const mesIni = new Date(); mesIni.setDate(1); mesIni.setHours(0, 0, 0, 0);
  const recebidoMes = locs.filter((l) => l.pago && new Date(l.pago_em) >= mesIni).reduce((s, l) => s + l.total_centavos, 0);
  const comOperador = fora.reduce((s, m) => s + m.quantidade, 0);

  app.innerHTML = `<a class="voltar" href="#/painel/campo/${campoId}">← ${esc(campo.nome)}</a>
    <h1>Loja de aluguel</h1><p class="sub">Equipamentos do campo: monte o aluguel, escolha o operador responsável e receba na hora ou depois.</p>
    <div class="stats loja-stats">
      <div class="stat"><b>${comOperador}</b><span>itens com operadores</span></div>
      <div class="stat"><b>${aReceber.length}</b><span>aluguéis a receber</span></div>
      <div class="stat"><b>${brl(aReceber.reduce((s, l) => s + l.total_centavos, 0))}</b><span>falta receber</span></div>
      <div class="stat"><b>${brl(recebidoMes)}</b><span>recebido no mês</span></div></div>
    <div class="loja">
      <section class="loja-vitrine"><div class="linha"><h2>Combos</h2><button type="button" class="btn sec mini" id="lj-combo-bt">+ Novo combo</button></div>
        <div id="lj-combo-form"></div>
        ${combos.length ? `<div class="loja-grade">${combos.map((c) => {
          const l = livresCombo(c), n = COMBOS_LJ[c.id] || 0, sep = valorSeparado(c);
          return `<article class="loja-item combo${c.ativo ? '' : ' desligado'}${n ? ' no-carrinho' : ''}">
            ${c.foto_path ? `<img class="loja-foto" src="${esc(urlMidia(c.foto_path))}" alt="" loading="lazy">` : ''}
            <div class="loja-topo"><h3>${esc(c.nome)}</h3><b class="loja-preco">${c.preco_centavos ? brl(c.preco_centavos) : 'Grátis'}</b></div>
            <p class="loja-desc">${itensDoCombo(c)}</p>${c.descricao ? `<p class="loja-desc">${esc(c.descricao)}</p>` : ''}
            <div class="loja-estoque"><span class="chip ${l ? 'ok' : 'vermelho'}">${l} disponíve${l === 1 ? 'l' : 'is'}</span>${sep > c.preco_centavos ? `<span>Separado ${brl(sep)} · economia ${brl(sep - c.preco_centavos)}</span>` : ''}</div>
            ${comboOk(c) ? `<div class="loja-qtd"><button type="button" class="btn sec mini" data-cmenos="${c.id}" ${n ? '' : 'disabled'} aria-label="Tirar um">−</button><span>${n}</span>
              <button type="button" class="btn sec mini" data-cmais="${c.id}" ${l ? '' : 'disabled'} aria-label="Pôr mais um">+</button></div>` : `<p class="vazio">${c.ativo ? 'Algum item do combo está desligado da loja.' : 'Desligado da loja.'}</p>`}
            <div class="acoes"><button class="btn sec mini" type="button" data-cedit="${c.id}">Editar</button>
              <label class="btn sec mini lj-foto-bt">${c.foto_path ? 'Trocar foto' : 'Pôr foto'}<input type="file" accept="image/jpeg,image/png,image/webp" data-foto-tab="equipamento_combos" data-foto-id="${c.id}" data-foto-antiga="${esc(c.foto_path || '')}" hidden></label>
              <button class="btn sec mini" type="button" data-cativo="${c.id}" data-para="${c.ativo ? '0' : '1'}">${c.ativo ? 'Desligar' : 'Religar'}</button></div></article>`;
        }).join('')}</div>` : '<p class="vazio">Nenhum combo ainda. Junte réplica, munição, capacete, luva e roupa num pacote com preço fechado.</p>'}
        <div class="linha"><h2>Equipamentos</h2><button type="button" class="btn sec mini" id="lj-novo-bt">+ Novo equipamento</button></div>
        <form id="lj-novo" class="caixa" hidden><div class="campos-form">
          <label>Nome<input id="lj-nome" required maxlength="80" placeholder="Ex.: Máscara de proteção"></label>
          <label>Quantidade em estoque<input type="number" id="lj-qtd" min="0" step="1" required value="1"></label>
          <label>Preço do aluguel por unidade (R$)<input type="number" id="lj-preco" min="0" step="0.01" value="0"></label>
          <label class="check largo"><input type="checkbox" id="lj-consumivel"> Consumível (munição, BBs, gás): sai do estoque e não precisa devolver</label>
          <label class="largo">Descrição<textarea id="lj-desc" rows="2" maxlength="400" placeholder="Ex.: máscara com lente antiembaçante, tamanho único"></textarea></label>
          <label class="largo">Foto (opcional)<input type="file" id="lj-foto" accept="image/jpeg,image/png,image/webp"></label></div>
          <div class="acoes"><button class="btn" type="submit">Adicionar</button><button class="btn sec" type="button" id="lj-novo-x">Cancelar</button></div></form>
        ${itens.length ? `<div class="loja-grade">${itens.map((it) => {
          const l = livres(it), u = emUso(it.id), n = CARRINHO[it.id] || 0;
          return `<article class="loja-item${it.ativo ? '' : ' desligado'}${n ? ' no-carrinho' : ''}">
            ${it.foto_path ? `<img class="loja-foto" src="${esc(urlMidia(it.foto_path))}" alt="" loading="lazy">` : ''}
            <div class="loja-topo"><h3>${esc(it.nome)}</h3><b class="loja-preco">${it.aluguel_centavos ? brl(it.aluguel_centavos) : 'Grátis'}</b></div>
            <p class="loja-desc">${esc(it.descricao || 'Sem descrição.')}</p>
            <div class="loja-estoque"><span class="chip ${l ? 'ok' : 'vermelho'}">${l} disponíve${l === 1 ? 'l' : 'is'}</span>${it.consumivel ? '<span class="chip">Consumível</span><span>não volta</span>' : `<span>${u} alugado${u === 1 ? '' : 's'} · ${it.quantidade_total} no total</span>`}</div>
            ${it.ativo ? `<div class="loja-qtd"><button type="button" class="btn sec mini" data-menos="${it.id}" ${n ? '' : 'disabled'} aria-label="Tirar um">−</button><span>${n}</span>
              <button type="button" class="btn sec mini" data-mais="${it.id}" ${n < livresItem(it) ? '' : 'disabled'} aria-label="Pôr mais um">+</button></div>` : '<p class="vazio">Desligado da loja.</p>'}
            <details class="loja-editar"><summary>Editar</summary><div class="campos-form">
              <label>Nome<input data-ed-nome="${it.id}" maxlength="80" value="${esc(it.nome)}"></label>
              <label>Estoque<input type="number" min="0" step="1" data-ed-qtd="${it.id}" value="${it.quantidade_total}"></label>
              <label>Preço (R$)<input type="number" min="0" step="0.01" data-ed-preco="${it.id}" value="${(it.aluguel_centavos / 100).toFixed(2)}"></label>
              <label class="largo">Descrição<textarea rows="2" maxlength="400" data-ed-desc="${it.id}">${esc(it.descricao || '')}</textarea></label>
              <label class="check largo"><input type="checkbox" data-ed-cons="${it.id}"${it.consumivel ? ' checked' : ''}> Consumível: sai do estoque e não precisa devolver</label></div>
              <div class="acoes"><button class="btn mini" type="button" data-ed-salvar="${it.id}">Salvar</button>
              <label class="btn sec mini lj-foto-bt">${it.foto_path ? 'Trocar foto' : 'Pôr foto'}<input type="file" accept="image/jpeg,image/png,image/webp" data-foto-tab="equipamentos" data-foto-id="${it.id}" data-foto-antiga="${esc(it.foto_path || '')}" hidden></label>
              ${it.foto_path ? `<button class="btn sec mini" type="button" data-foto-tirar="equipamentos" data-foto-id="${it.id}" data-foto-antiga="${esc(it.foto_path)}">Tirar foto</button>` : ''}
              <button class="btn sec mini" type="button" data-ed-ativo="${it.id}" data-para="${it.ativo ? '0' : '1'}">${it.ativo ? 'Desligar' : 'Religar'}</button></div></details></article>`;
        }).join('')}</div>` : '<p class="vazio">Nenhum equipamento ainda. Adicione máscaras, réplicas, coletes, rádios…</p>'}
      </section>
      <aside class="loja-carrinho caixa" id="lj-carrinho"></aside>
    </div><button type="button" class="lj-flutua" id="lj-flutua" hidden></button>
    <div class="caixa"><div class="linha"><h2>Aluguéis</h2><div class="jg-tipos lj-filtros" role="tablist">
      <button type="button" data-filtro="abertos" class="ativa">Com o operador</button><button type="button" data-filtro="receber">A receber</button><button type="button" data-filtro="todos">Todos</button></div></div>
      <div id="lj-lista"></div></div>`;

  // carrinho
  const desenharCarrinho = () => {
    const linhas = Object.entries(CARRINHO).map(([k, n]) => ({ it: ativos.find((i) => i.id === k), n })).filter((x) => x.it);
    const linhasC = Object.entries(COMBOS_LJ).map(([k, n]) => ({ c: combos.find((x) => x.id === k), n })).filter((x) => x.c);
    const sub = linhas.reduce((s, x) => s + x.it.aluguel_centavos * x.n, 0) + linhasC.reduce((s, x) => s + x.c.preco_centavos * x.n, 0);
    const box = $('#lj-carrinho');
    const descAntes = $('#lj-desc-v')?.value || '0', jogoAntes = $('#lj-jogo')?.value ?? '', formaAntes = $('#lj-forma')?.value || 'pix', obsAntes = $('#lj-obs')?.value || '';
    box.innerHTML = `<h2>Aluguel</h2>
      <div id="lj-operador"></div>
      <label>Jogo<select id="lj-jogo"><option value="">Sem jogo (para jogar em outro lugar)</option>${jogos.map((j) => `<option value="${j.id}">${esc(j.titulo)} · ${dataBR(j.data_inicio)}</option>`).join('')}</select></label>
      <div class="lj-linhas">${linhas.length || linhasC.length ? linhasC.map((x) => `<div class="lj-linha"><span>${x.n}× ${nomeCombo(x.c.nome)}</span><b>${brl(x.c.preco_centavos * x.n)}</b></div>`).join('') + linhas.map((x) => `<div class="lj-linha"><span>${x.n}× ${esc(x.it.nome)}</span><b>${brl(x.it.aluguel_centavos * x.n)}</b></div>`).join('') : '<p class="vazio">Use o + nos combos ou nos equipamentos para montar o aluguel.</p>'}</div>
      <div class="lj-linha"><span>Subtotal</span><b>${brl(sub)}</b></div>
      <label class="lj-desconto">Desconto (R$)<input type="number" id="lj-desc-v" min="0" step="0.01" value="${esc(descAntes)}"></label>
      <div class="lj-linha lj-total"><span>Total</span><b id="lj-total">${brl(sub)}</b></div>
      <div class="jg-tipos lj-pag" role="tablist"><button type="button" data-pago="1" class="${PAGO_LJ ? 'ativa' : ''}">Receber agora</button><button type="button" data-pago="0" class="${PAGO_LJ ? '' : 'ativa'}">Receber depois</button></div>
      ${PAGO_LJ ? `<label>Forma de pagamento<select id="lj-forma">${FORMAS_ALUGUEL.map(([v, r]) => `<option value="${v}"${v === formaAntes ? ' selected' : ''}>${r}</option>`).join('')}</select></label>` : '<p class="vazio">Fica como "a receber" no nome do operador até você marcar como pago.</p>'}
      <label>Observação (opcional)<input id="lj-obs" maxlength="300" value="${esc(obsAntes)}" placeholder="Ex.: devolver no fim do dia"></label>
      <button type="button" class="btn" id="lj-alugar" ${linhas.length || linhasC.length ? '' : 'disabled'}>${PAGO_LJ ? 'Alugar e receber' : 'Alugar para receber depois'}</button>`;
    $('#lj-jogo').value = jogoAntes;
    const fl = $('#lj-flutua'), n = linhas.reduce((s_, x) => s_ + x.n, 0) + linhasC.reduce((s_, x) => s_ + x.n, 0);
    fl.hidden = !n; fl.innerHTML = `${ic('comercial')}<span>${n} ${n === 1 ? 'item' : 'itens'} · ${brl(sub)}</span><b>Fechar aluguel</b>`;
    fl.onclick = () => box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const cp = campoPessoa($('#lj-operador'), { rotulo: 'Operador responsável', aoEscolher: (p) => { OPERADOR_LJ = p; } });
    if (OPERADOR_LJ) cp.escolher(OPERADOR_LJ);
    const total = () => Math.max(sub - Math.round(parseFloat(($('#lj-desc-v').value || '0').replace(',', '.')) * 100 || 0), 0);
    $('#lj-desc-v').addEventListener('input', () => { $('#lj-total').textContent = brl(total()); });
    $('#lj-total').textContent = brl(total());
    $$('[data-pago]', box).forEach((b) => b.addEventListener('click', () => { PAGO_LJ = b.dataset.pago === '1'; desenharCarrinho(); }));
    $('#lj-alugar').addEventListener('click', async () => {
      if (!OPERADOR_LJ) return aviso('Escolha o operador responsável (precisa ter cadastro no site).', true);
      const desconto = Math.round(parseFloat(($('#lj-desc-v').value || '0').replace(',', '.')) * 100) || 0;
      if (desconto > sub) return aviso('O desconto não pode passar do subtotal.', true);
      const bt = $('#lj-alugar'); bt.disabled = true; bt.classList.add('salvando');
      try {
        await q(sb.rpc('alugar_equipamentos', { p_campo: campoId, p_cliente: OPERADOR_LJ.id, p_itens: linhas.map((x) => ({ equipamento: x.it.id, quantidade: x.n })), p_combos: linhasC.map((x) => ({ combo: x.c.id, quantidade: x.n })),
          p_evento: $('#lj-jogo').value || null, p_desconto_centavos: desconto, p_pago: PAGO_LJ, p_forma: PAGO_LJ ? $('#lj-forma').value : null, p_obs: $('#lj-obs').value }));
        const quem = OPERADOR_LJ.nome; CARRINHO = {}; COMBOS_LJ = {}; OPERADOR_LJ = null;
        aviso(`Aluguel registrado no nome de ${quem}.`);
        lojaAluguel(campoId);
      } catch (err) { bt.disabled = false; bt.classList.remove('salvando'); falha(err); }
    });
  };
  desenharCarrinho();
  const recarregar = () => lojaAluguel(campoId);
  const mudar = (k, d) => {
    const it = ativos.find((i) => i.id === k), n = Math.min(Math.max((CARRINHO[k] || 0) + d, 0), livresItem(it));
    if (n) CARRINHO[k] = n; else delete CARRINHO[k];
    atualizarCartoes(); desenharCarrinho();
  };
  const mudarCombo = (k, d) => {
    const c = combos.find((x) => x.id === k), atual = COMBOS_LJ[k] || 0, n = Math.max(d > 0 && !livresCombo(c) ? atual : atual + d, 0);
    if (n) COMBOS_LJ[k] = n; else delete COMBOS_LJ[k];
    atualizarCartoes(); desenharCarrinho();
  };
  // Atualiza contadores e botões de todos os cartões (combo e item dividem o mesmo estoque)
  const atualizarCartoes = () => {
    ativos.forEach((it) => { const b = $(`[data-mais="${it.id}"]`); if (!b) return; const card = b.closest('.loja-item'), n = CARRINHO[it.id] || 0;
      $('.loja-qtd span', card).textContent = n; card.classList.toggle('no-carrinho', !!n); $(`[data-menos="${it.id}"]`).disabled = !n; b.disabled = n >= livresItem(it); });
    combos.forEach((c) => { const b = $(`[data-cmais="${c.id}"]`); if (!b) return; const card = b.closest('.loja-item'), n = COMBOS_LJ[c.id] || 0;
      $('.loja-qtd span', card).textContent = n; card.classList.toggle('no-carrinho', !!n); $(`[data-cmenos="${c.id}"]`).disabled = !n; b.disabled = !livresCombo(c);
      const ch = $('.loja-estoque .chip', card), l = livresCombo(c); ch.textContent = `${l} disponíve${l === 1 ? 'l' : 'is'}`; ch.className = `chip ${l ? 'ok' : 'vermelho'}`; });
  };
  $$('[data-cmais]').forEach((b) => b.addEventListener('click', () => mudarCombo(b.dataset.cmais, 1)));
  $$('[data-cmenos]').forEach((b) => b.addEventListener('click', () => mudarCombo(b.dataset.cmenos, -1)));
  // Montar ou editar combo
  const formCombo = (c = null) => {
    const q_ = (id) => c?.itens.find((x) => x.equipamento_id === id)?.quantidade || 0;
    const caixa = $('#lj-combo-form');
    caixa.innerHTML = `<form class="caixa lj-combo-form" id="lj-cf"><h3>${c ? 'Editar combo' : 'Novo combo'}</h3><div class="campos-form">
      <label>Nome do combo<input id="cf-nome" required maxlength="80" value="${esc(c?.nome || '')}" placeholder="Ex.: Combo Operador Completo"></label>
      <label>Preço do combo (R$)<input type="number" id="cf-preco" min="0" step="0.01" required value="${c ? (c.preco_centavos / 100).toFixed(2) : ''}"></label>
      <label class="largo">Descrição (opcional)<input id="cf-desc" maxlength="400" value="${esc(c?.descricao || '')}" placeholder="Ex.: tudo o que precisa para jogar o dia todo"></label></div>
      <p class="rotulo">// O que vem no combo</p>
      ${itens.length ? `<div class="lj-cf-itens">${itens.map((it) => `<label class="lj-cf-item${it.ativo ? '' : ' desligado'}"><span>${esc(it.nome)} <small>${brl(it.aluguel_centavos)}${it.consumivel ? ' · consumível' : ''}</small></span>
        <input type="number" min="0" max="999" step="1" data-cf-qtd="${it.id}" data-cf-preco="${it.aluguel_centavos}" value="${q_(it.id)}"></label>`).join('')}</div>` : '<p class="vazio">Cadastre os equipamentos primeiro.</p>'}
      <p class="vazio" id="cf-resumo"></p>
      <div class="acoes"><button class="btn" type="submit">${c ? 'Salvar combo' : 'Criar combo'}</button><button class="btn sec" type="button" id="cf-x">Cancelar</button></div></form>`;
    const resumo = () => { const sel = $$('[data-cf-qtd]', caixa).filter((x) => +x.value > 0);
      const sep = sel.reduce((s, x) => s + (+x.value) * (+x.dataset.cfPreco), 0), preco = Math.round(parseFloat($('#cf-preco').value || '0') * 100) || 0;
      $('#cf-resumo').textContent = `${sel.length} ${sel.length === 1 ? 'equipamento' : 'equipamentos'} · separado ${brl(sep)}${preco && sep > preco ? ` · economia de ${brl(sep - preco)} para o operador` : ''}`; };
    caixa.addEventListener('input', resumo); resumo();
    $('#cf-x').addEventListener('click', () => { caixa.innerHTML = ''; });
    $('#lj-cf').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const sel = $$('[data-cf-qtd]', caixa).filter((x) => +x.value > 0).map((x) => ({ equipamento: x.dataset.cfQtd, quantidade: parseInt(x.value, 10) }));
      if (sel.length < 2) return aviso('Um combo precisa de pelo menos 2 equipamentos.', true);
      try {
        await q(sb.rpc('salvar_combo', { p_campo: campoId, p_combo: c?.id || null, p_nome: $('#cf-nome').value, p_descricao: $('#cf-desc').value,
          p_preco_centavos: Math.round(parseFloat($('#cf-preco').value || '0') * 100) || 0, p_itens: sel }));
        aviso(c ? 'Combo salvo.' : 'Combo criado.'); recarregar();
      } catch (err) { falha(err); }
    });
    caixa.scrollIntoView({ behavior: 'smooth', block: 'start' }); $('#cf-nome').focus();
  };
  $('#lj-combo-bt').addEventListener('click', () => formCombo());
  $$('[data-cedit]').forEach((b) => b.addEventListener('click', () => formCombo(combos.find((x) => x.id === b.dataset.cedit))));
  $$('[data-cativo]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('equipamento_combos').update({ ativo: b.dataset.para === '1' }).eq('id', b.dataset.cativo)); delete COMBOS_LJ[b.dataset.cativo]; recarregar(); } catch (err) { falha(err); }
  }));
  $$('[data-mais]').forEach((b) => b.addEventListener('click', () => mudar(b.dataset.mais, 1)));
  $$('[data-menos]').forEach((b) => b.addEventListener('click', () => mudar(b.dataset.menos, -1)));
  $('#lj-novo-bt').addEventListener('click', () => { $('#lj-novo').hidden = false; $('#lj-nome').focus(); });
  $('#lj-novo-x').addEventListener('click', () => { $('#lj-novo').hidden = true; });
  $('#lj-novo').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { const novo = await q(sb.from('equipamentos').insert({ campo_id: campoId, nome: $('#lj-nome').value.trim(), descricao: $('#lj-desc').value.trim() || null, quantidade_total: parseInt($('#lj-qtd').value, 10) || 0, aluguel_centavos: reais('#lj-preco'), consumivel: $('#lj-consumivel').checked }).select('id').single());
      const arq = $('#lj-foto').files[0]; if (arq && novo?.id) { const cam = await enviarMidia(`aluguel/${campoId}`, arq, 1200); await q(sb.from('equipamentos').update({ foto_path: cam }).eq('id', novo.id)); }
      aviso('Equipamento adicionado.'); recarregar(); }
    catch (err) { falha(err); }
  });
  $$('[data-ed-salvar]').forEach((b) => b.addEventListener('click', async () => {
    const k = b.dataset.edSalvar;
    try {
      await q(sb.from('equipamentos').update({ nome: $(`[data-ed-nome="${k}"]`).value.trim(), descricao: $(`[data-ed-desc="${k}"]`).value.trim() || null,
        quantidade_total: parseInt($(`[data-ed-qtd="${k}"]`).value, 10) || 0, aluguel_centavos: Math.round(parseFloat($(`[data-ed-preco="${k}"]`).value || '0') * 100),
        consumivel: $(`[data-ed-cons="${k}"]`).checked }).eq('id', k));
      aviso('Equipamento salvo.'); recarregar();
    } catch (err) { falha(err); }
  }));
  $$('[data-foto-tab]').forEach((inp) => inp.addEventListener('change', async () => {
    const arq = inp.files[0]; if (!arq) return;
    const bt = inp.closest('label'); bt.classList.add('carregando');
    try {
      const cam = await enviarMidia(`aluguel/${campoId}`, arq, 1200);
      await q(sb.from(inp.dataset.fotoTab).update({ foto_path: cam }).eq('id', inp.dataset.fotoId));
      apagarMidia(inp.dataset.fotoAntiga || null); aviso('Foto salva.'); recarregar();
    } catch (err) { bt.classList.remove('carregando'); falha(err); }
  }));
  $$('[data-foto-tirar]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from(b.dataset.fotoTirar).update({ foto_path: null }).eq('id', b.dataset.fotoId)); apagarMidia(b.dataset.fotoAntiga); aviso('Foto removida.'); recarregar(); } catch (err) { falha(err); }
  }));
  $$('[data-ed-ativo]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('equipamentos').update({ ativo: b.dataset.para === '1' }).eq('id', b.dataset.edAtivo)); recarregar(); } catch (err) { falha(err); }
  }));

  // lista de aluguéis
  let filtro = 'abertos';
  const desenharLista = () => {
    const l = locs.filter((x) => filtro === 'todos' || (filtro === 'abertos' ? !x.devolvido_em : !x.pago && x.total_centavos > 0));
    if (!$('#lj-lista')) return;
    $('#lj-lista').innerHTML = l.length ? `<div class="lj-alugueis">${l.map((x) => `<article class="lj-aluguel">
      <div class="pessoa-item fixo">${linhaPessoa(x.cliente || {})}</div>
      <div class="lj-al-info"><span>${x.evento ? esc(x.evento.titulo) : 'Sem jogo'} · ${dataBR(x.created_at)}</span>
        ${(x.combos || []).length ? `<span><b>${x.combos.map((c) => `${c.quantidade}× ${nomeCombo(c.nome)}`).join(', ')}</b></span>` : ''}
        <span>${(x.itens || []).map((i) => `${i.quantidade}× ${esc(i.equipamento?.nome || '')}${i.equipamento?.consumivel ? ' <em>(consumível)</em>' : i.devolvido_em ? ' <em>(devolvido)</em>' : ''}`).join(', ')}</span>
        ${x.desconto_centavos ? `<span>Subtotal ${brl(x.subtotal_centavos)} · desconto ${brl(x.desconto_centavos)}</span>` : ''}${x.observacao ? `<span>${esc(x.observacao)}</span>` : ''}</div>
      <div class="lj-al-valor"><b>${brl(x.total_centavos)}</b>
        <span class="chip ${x.pago || !x.total_centavos ? 'ok' : 'alerta'}">${x.pago ? 'Pago · ' + (x.forma_pagamento === 'pix' ? 'Pix' : 'Dinheiro') : x.total_centavos ? 'A receber' : 'Sem cobrança'}</span>
        <span class="chip ${x.devolvido_em ? 'cinza' : 'ok'}">${x.devolvido_em ? 'Devolvido' : 'Com o operador'}</span></div>
      <div class="acoes lj-al-acoes">${!x.pago && x.total_centavos ? `<select data-rec-forma="${x.id}" aria-label="Forma de pagamento">${FORMAS_ALUGUEL.map(([v, r]) => `<option value="${v}">${r}</option>`).join('')}</select>
        <button class="btn mini" type="button" data-receber="${x.id}">Marcar como pago</button>` : ''}
        ${x.devolvido_em ? '' : `<button class="btn sec mini" type="button" data-devolver="${x.id}">Devolução de tudo</button>`}</div></article>`).join('')}</div>`
      : `<p class="vazio">${filtro === 'abertos' ? 'Nenhum equipamento com operadores agora.' : filtro === 'receber' ? 'Nada a receber. Tudo pago.' : 'Nenhum aluguel ainda.'}</p>`;
    $$('[data-receber]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { await q(sb.rpc('receber_locacao', { p_locacao: b.dataset.receber, p_forma: $(`[data-rec-forma="${b.dataset.receber}"]`).value })); aviso('Pagamento registrado.'); recarregar(); } catch (err) { b.disabled = false; falha(err); }
    }));
    $$('[data-devolver]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { await q(sb.rpc('devolver_locacao', { p_locacao: b.dataset.devolver })); aviso('Devolução registrada.'); recarregar(); } catch (err) { b.disabled = false; falha(err); }
    }));
  };
  $$('[data-filtro]').forEach((b) => b.addEventListener('click', () => { filtro = b.dataset.filtro; $$('[data-filtro]').forEach((x) => x.classList.toggle('ativa', x === b)); desenharLista(); }));
  desenharLista();
}

// Operador: o que está no nome dele
async function meusAlugueis() {
  if (!exigirLogin()) return;
  const locs = await q(sb.from('locacoes').select('*, campo:campos(nome), evento:eventos(titulo), itens:emprestimos(quantidade, devolvido_em, equipamento:equipamentos(nome))')
    .eq('cliente_id', user.id).order('created_at', { ascending: false }).limit(100));
  const abertos = locs.filter((l) => !l.devolvido_em), deve = locs.filter((l) => !l.pago && l.total_centavos > 0);
  app.innerHTML = `${capaPagina('ingressos', 'Sua responsabilidade', 'Meus aluguéis', 'Equipamentos alugados no seu nome nos campos.')}
    <div class="stats"><div class="stat"><b>${abertos.length}</b><span>com você agora</span></div><div class="stat"><b>${brl(deve.reduce((s, l) => s + l.total_centavos, 0))}</b><span>a pagar</span></div></div>
    ${locs.length ? `<div class="lj-alugueis">${locs.map((x) => `<article class="lj-aluguel caixa">
      <div class="lj-al-info"><b>${esc(x.campo?.nome || '')}</b><span>${x.evento ? esc(x.evento.titulo) : 'Sem jogo'} · ${dataBR(x.created_at)}</span>
        <span>${(x.itens || []).map((i) => `${i.quantidade}× ${esc(i.equipamento?.nome || '')}`).join(', ')}</span></div>
      <div class="lj-al-valor"><b>${brl(x.total_centavos)}</b><span class="chip ${x.pago || !x.total_centavos ? 'ok' : 'alerta'}">${x.pago ? 'Pago' : x.total_centavos ? 'A pagar' : 'Sem cobrança'}</span>
        <span class="chip ${x.devolvido_em ? 'cinza' : 'ok'}">${x.devolvido_em ? 'Devolvido' : 'Com você'}</span></div></article>`).join('')}</div>`
      : '<p class="vazio">Nenhum equipamento alugado no seu nome.</p>'}`;
}

/* Campos de "email da pessoa" (equipe, colaboradores, Comando, sanções, financeiro) viram busca com foto:
   digita nome, usuário, email ou #número, toca na pessoa e o campo recebe o email dela. */
const CAMPOS_EMAIL_PESSOA = '#ag-email, #ac-email, #eq-email, #p-email, #sc-email, form[data-vincular] input[name=email]';
function buscaPessoaNoCampo(inp) {
  if (inp.dataset.buscaPessoa) return;
  inp.dataset.buscaPessoa = '1';
  inp.type = 'search'; inp.autocomplete = 'off'; inp.placeholder = 'Nome, usuário, email ou #número';
  const lab = inp.closest('label');
  if (lab) { const tx = [...lab.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()); if (tx) {
    let t = tx.textContent.replace(/\s*\(já cadastrad[ao] no site\)/i, '').trim();
    t = /^ou o e-?mail d[aeo] /i.test(t) ? t.replace(/^ou o e-?mail d[aeo] /i, 'Ou busque o ') : t.replace(/^e-?mail (d[aeo]|de uma) /i, '');
    tx.textContent = t.charAt(0).toUpperCase() + t.slice(1) + ' (nome, usuário, email ou #número)';
  } }
  const lista = document.createElement('div'); lista.className = 'pessoa-lista flutuante'; lista.hidden = true;
  const escolhida = document.createElement('div'); escolhida.className = 'pessoa-escolhida'; escolhida.hidden = true;
  (lab || inp).after(lista); lista.after(escolhida);
  let timer = null, seq = 0;
  const limpar = () => { escolhida.hidden = true; escolhida.innerHTML = ''; delete inp.dataset.pessoaId; };
  const buscar = async () => {
    const t = inp.value.trim(), meu = ++seq;
    if (t.length < 2 || (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) && inp.dataset.pessoaId)) { lista.hidden = true; return; }
    lista.hidden = false; lista.innerHTML = '<p class="vazio">Buscando…</p>';
    try {
      const r = await q(sb.rpc('buscar_pessoas', { p_termo: t, p_limite: 8 }));
      if (meu !== seq) return;
      lista.innerHTML = r.length ? r.map((p, i) => `<button type="button" class="pessoa-item" data-i="${i}">${linhaPessoa(p)}</button>`).join('') : '<p class="vazio">Ninguém encontrado. A pessoa precisa ter cadastro no site.</p>';
      $$('[data-i]', lista).forEach((b) => b.addEventListener('click', () => {
        const p = r[+b.dataset.i];
        if (!p.email) return aviso('Não foi possível usar esta pessoa aqui.', true);
        inp.value = p.email; inp.dataset.pessoaId = p.id; lista.hidden = true;
        escolhida.hidden = false; escolhida.innerHTML = `<div class="pessoa-item fixo">${linhaPessoa(p)}</div>`;
        inp.dispatchEvent(new Event('change'));
      }));
    } catch (err) { lista.innerHTML = `<p class="vazio">${esc(err.message)}</p>`; }
  };
  inp.addEventListener('input', () => { limpar(); clearTimeout(timer); timer = setTimeout(buscar, 250); });
  inp.addEventListener('blur', () => setTimeout(() => { lista.hidden = true; }, 200));
  inp.addEventListener('focus', () => { if (inp.value.trim().length >= 2 && !inp.dataset.pessoaId) buscar(); });
}
new MutationObserver(() => { document.querySelectorAll(CAMPOS_EMAIL_PESSOA).forEach(buscaPessoaNoCampo); })
  .observe(document.getElementById('app') || document.body, { childList: true, subtree: true });

/* ---------------- Busca de pessoas em todo quadrado de pesquisa ----------------
   Sem diferença de acento e maiúscula, palavras em qualquer ordem: "lu" acha Lucas e Maria Luiza. */
const normBusca = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function casaBusca(texto, termo) {
  const a = normBusca(texto);
  return normBusca(termo).replace(/^[#@]/, '').split(/[^a-z0-9@._-]+/).filter(Boolean).every((w) => a.includes(w));
}
/* Lista com foto embaixo do campo a partir da 2ª letra; tocar na pessoa chama aoEscolher(pessoa). */
function sugestoesPessoa(inp, { aoEscolher, limite = 8, minimo = 2, vazio = 'Ninguém encontrado. A pessoa precisa ter cadastro no site.', fonte } = {}) {
  if (!inp || inp.dataset.sugestoes) return;
  inp.dataset.sugestoes = '1'; inp.autocomplete = 'off';
  const lista = document.createElement('div'); lista.className = 'pessoa-lista flutuante'; lista.hidden = true; lista.setAttribute('role', 'listbox');
  (inp.closest('label') || inp).after(lista);
  let timer = null, seq = 0;
  const buscar = async () => {
    const t = inp.value.trim(), meu = ++seq;
    if (t.length < minimo) { lista.hidden = true; return; }
    lista.hidden = false; lista.innerHTML = '<p class="vazio">Buscando…</p>';
    try {
      const r = fonte ? await fonte(t) : await q(sb.rpc('buscar_pessoas', { p_termo: t, p_limite: limite }));
      if (meu !== seq) return;
      lista.innerHTML = r.length ? r.map((p, i) => `<button type="button" class="pessoa-item" role="option" data-i="${i}">${linhaPessoa(p)}</button>`).join('') : `<p class="vazio">${esc(vazio)}</p>`;
      $$('[data-i]', lista).forEach((b) => b.addEventListener('mousedown', (ev) => { ev.preventDefault(); lista.hidden = true; aoEscolher?.(r[+b.dataset.i]); }));
    } catch (err) { if (meu === seq) lista.innerHTML = `<p class="vazio">${esc(err.message)}</p>`; }
  };
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(buscar, 220); });
  inp.addEventListener('focus', () => { if (inp.value.trim().length >= minimo) buscar(); });
  inp.addEventListener('blur', () => setTimeout(() => { lista.hidden = true; }, 180));
  return { fechar: () => { lista.hidden = true; } };
}
