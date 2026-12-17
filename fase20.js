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
const FORMAS_ALUGUEL = [['pix', 'Pix'], ['dinheiro', 'Dinheiro'], ['credito', 'Crédito'], ['debito', 'Débito']];
const nomeForma = (f) => ({ pix: 'Pix', dinheiro: 'Dinheiro', credito: 'Crédito', debito: 'Débito' }[f] || 'Dinheiro');
let CARRINHO = {}, COMBOS_LJ = {}, OPERADOR_LJ = null, PAGO_LJ = true, RESERVA_LJ = false, ABA_LJ = 'alugar', FILTRO_LJ = 'abertos', FICHA_LJ = null;

async function lojaAluguel(campoId) {
  if (!exigirLogin()) return;
  const perms = await q(sb.rpc('minhas_permissoes', { p_campo: campoId })).catch(() => []);
  if (!perms.includes('estoque.gerenciar') && !ehAdmin()) return negado('A loja de aluguel deste campo não está liberada para o seu login.');
  const ehComandoLj = perms.includes('equipe.gerenciar') || ehAdmin();
  const desde = new Date(Date.now() - 2 * 86400e3).toISOString();
  const [campo, itens, fora, jogos, locs, combos] = await Promise.all([
    q(sb.from('campos').select('id, nome, aluguel_pelo_site, aluguel_prazo_dias').eq('id', campoId).maybeSingle()),
    q(sb.from('equipamentos').select('*').eq('campo_id', campoId).order('nome')),
    q(sb.from('emprestimos').select('equipamento_id, quantidade').eq('campo_id', campoId).is('devolvido_em', null)),
    q(sb.from('eventos').select('id, titulo, data_inicio').eq('campo_id', campoId).gte('data_inicio', desde).order('data_inicio').limit(20)),
    q(sb.from('locacoes').select('*, cliente:profiles!locacoes_cliente_id_fkey(id, nome, usuario, codigo, avatar_path), evento:eventos(titulo, data_inicio), itens:emprestimos(id, equipamento_id, quantidade, valor_centavos, devolvido_em, equipamento:equipamentos(nome, consumivel))')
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
  const aReceber = locs.filter((l) => !l.pago && l.total_centavos > 0 && l.status !== 'cancelado');
  const nReservas = locs.filter((l) => l.status === 'reservado').length;
  const mesIni = new Date(); mesIni.setDate(1); mesIni.setHours(0, 0, 0, 0);
  const recebidoMes = locs.filter((l) => l.pago && new Date(l.pago_em) >= mesIni).reduce((s, l) => s + l.total_centavos, 0);
  const comOperador = fora.reduce((s, m) => s + m.quantidade, 0);

  app.innerHTML = `<a class="voltar" href="#/painel/campo/${campoId}">← ${esc(campo.nome)}</a>
    <h1>Loja de aluguel</h1>
    <div class="jg-tipos lj-abas" role="tablist">
      <button type="button" role="tab" data-lj-aba="alugar">Alugar</button>
      <button type="button" role="tab" data-lj-aba="locacoes">Locações${comOperador ? ` <small>${comOperador}</small>` : ''}${nReservas ? ` <small class="lj-aba-res" title="Reservas para retirar">${nReservas}</small>` : ''}</button>
      <button type="button" role="tab" data-lj-aba="estoque">Estoque</button></div>
    <div id="lj-pagina" data-aba="${ABA_LJ}">
    <div class="stats loja-stats">
      <div class="stat"><b>${comOperador}</b><span>itens com operadores</span></div>
      <div class="stat"><b>${aReceber.length}</b><span>aluguéis a receber</span></div>
      <div class="stat"><b>${brl(aReceber.reduce((s, l) => s + l.total_centavos, 0))}</b><span>falta receber</span></div>
      <div class="stat"><b>${brl(recebidoMes)}</b><span>recebido no mês</span></div></div>
    <div class="loja">
      <section class="loja-vitrine"><div class="linha"><h2>Combos</h2><button type="button" class="btn sec mini lj-so-estoque" id="lj-combo-bt">+ Novo combo</button></div>
        <div id="lj-combo-form"></div>
        ${combos.length ? `<div class="loja-grade">${combos.map((c) => {
          const l = livresCombo(c), n = COMBOS_LJ[c.id] || 0, sep = valorSeparado(c);
          return `<article class="loja-item combo${c.ativo ? '' : ' desligado'}${n ? ' no-carrinho' : ''}">
            ${c.foto_path ? `<img class="loja-foto" src="${esc(urlMidia(c.foto_path))}" alt="" loading="lazy">` : ''}
            <div class="loja-topo"><h3>${esc(c.nome)}</h3><b class="loja-preco">${c.preco_centavos ? brl(c.preco_centavos) : 'Grátis'}</b></div>
            <p class="loja-desc">${itensDoCombo(c)}</p>${c.descricao ? `<p class="loja-desc">${esc(c.descricao)}</p>` : ''}
            <div class="loja-estoque"><span class="chip ${l ? 'ok' : 'vermelho'}">${l} disponíve${l === 1 ? 'l' : 'is'}</span>${sep > c.preco_centavos ? `<span>Separado ${brl(sep)} · economia ${brl(sep - c.preco_centavos)}</span>` : ''}</div>
            ${comboOk(c) ? `<div class="loja-qtd lj-so-alugar"><button type="button" class="btn sec mini" data-cmenos="${c.id}" ${n ? '' : 'disabled'} aria-label="Tirar um">−</button><span>${n}</span>
              <button type="button" class="btn sec mini" data-cmais="${c.id}" ${l ? '' : 'disabled'} aria-label="Pôr mais um">+</button></div>` : `<p class="vazio">${c.ativo ? 'Algum item do combo está desligado da loja.' : 'Desligado da loja.'}</p>`}
            <div class="acoes lj-so-estoque"><button class="btn sec mini" type="button" data-cedit="${c.id}">Editar</button>
              <label class="btn sec mini lj-foto-bt">${c.foto_path ? 'Trocar foto' : 'Pôr foto'}<input type="file" accept="image/jpeg,image/png,image/webp" data-foto-tab="equipamento_combos" data-foto-id="${c.id}" data-foto-antiga="${esc(c.foto_path || '')}" hidden></label>
              <button class="btn sec mini" type="button" data-cativo="${c.id}" data-para="${c.ativo ? '0' : '1'}">${c.ativo ? 'Desligar' : 'Religar'}</button></div></article>`;
        }).join('')}</div>` : '<p class="vazio">Nenhum combo ainda. Junte réplica, munição, capacete, luva e roupa num pacote com preço fechado.</p>'}
        <div class="lj-prazo lj-so-estoque"><span><b>Prazo de devolução</b><small>${ehComandoLj ? 'Regra do campo para todo aluguel, no site ou na loja. Só o Comando muda.' : 'Regra definida pelo Comando do campo para todo aluguel.'}</small></span>
          ${ehComandoLj ? '' : `<b class="lj-prazo-fixo">${campo.aluguel_prazo_dias == null ? 'Sem prazo' : Number(campo.aluguel_prazo_dias) === 0 ? 'No mesmo dia' : `${campo.aluguel_prazo_dias} ${Number(campo.aluguel_prazo_dias) === 1 ? 'dia' : 'dias'}`}</b>`}
          <select${ehComandoLj ? '' : ' hidden'} id="lj-prazo" aria-label="Prazo de devolução">${PRAZOS_ALUGUEL.map(([v, r]) => `<option value="${v}"${String(campo.aluguel_prazo_dias ?? '') === v ? ' selected' : ''}>${r}</option>`).join('')}${campo.aluguel_prazo_dias != null && !PRAZOS_ALUGUEL.some(([v]) => v === String(campo.aluguel_prazo_dias)) ? `<option value="${campo.aluguel_prazo_dias}" selected>${campo.aluguel_prazo_dias} dias</option>` : ''}</select></div>
        <label class="inline lj-site-toggle lj-so-estoque"><input type="checkbox" id="lj-pelo-site"${campo.aluguel_pelo_site ? ' checked' : ''}> <span><b>Operadores alugam pelo site.</b> O que estiver ativo aparece na página do campo; o operador reserva, o estoque fica separado e a equipe libera na retirada.</span></label>
        <div class="linha"><h2>Equipamentos</h2><button type="button" class="btn sec mini lj-so-estoque" id="lj-novo-bt">+ Novo equipamento</button></div>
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
            ${it.ativo ? `<div class="loja-qtd lj-so-alugar"><button type="button" class="btn sec mini" data-menos="${it.id}" ${n ? '' : 'disabled'} aria-label="Tirar um">−</button><span>${n}</span>
              <button type="button" class="btn sec mini" data-mais="${it.id}" ${n < livresItem(it) ? '' : 'disabled'} aria-label="Pôr mais um">+</button></div>` : '<p class="vazio">Desligado da loja.</p>'}
            <details class="loja-editar lj-so-estoque"><summary>Editar</summary><div class="campos-form">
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
      <aside class="loja-carrinho caixa lj-so-alugar" id="lj-carrinho"></aside>
    </div><button type="button" class="lj-flutua lj-so-alugar" id="lj-flutua" hidden></button>
    <section class="lj-locacoes"><div class="lj-loc-topo">
      <span class="pessoa-busca">${ic('lupa')}<input id="lj-busca" type="search" autocomplete="off" placeholder="Buscar cliente: nome, usuário ou #número"></span>
      <div class="jg-tipos lj-filtros" role="tablist"><button type="button" data-filtro="reservas">Reservas</button><button type="button" data-filtro="abertos">Com o operador</button><button type="button" data-filtro="receber">A receber</button><button type="button" data-filtro="devolvidos">Devolvidos</button><button type="button" data-filtro="todos">Todos</button></div></div>
      <div id="lj-lista"></div></section></div>`;
  const abaLj = (a) => { ABA_LJ = a; $('#lj-pagina').dataset.aba = a; $$('[data-lj-aba]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.ljAba === a))); };
  $$('[data-lj-aba]').forEach((b) => b.addEventListener('click', () => abaLj(b.dataset.ljAba)));
  abaLj(ABA_LJ);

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
      ${campo.aluguel_prazo_dias != null ? `<p class="lj-prazo-nota">${RESERVA_LJ ? `Na retirada, a devolução fica para ${Number(campo.aluguel_prazo_dias) === 0 ? 'o mesmo dia' : `${campo.aluguel_prazo_dias} ${Number(campo.aluguel_prazo_dias) === 1 ? 'dia' : 'dias'} depois`}.` : `Devolução até <b>${prazoAte(campo.aluguel_prazo_dias).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</b>`}</p>` : ''}
      <label class="inline lj-so-reserva"><input type="checkbox" id="lj-reserva"${RESERVA_LJ ? ' checked' : ''}> <span><b>Só reservar.</b> O cliente retira depois; o estoque fica separado e você toca em "Equipamento liberado" na retirada.</span></label>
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
    $('#lj-reserva', box).addEventListener('change', (e) => { RESERVA_LJ = e.target.checked; desenharCarrinho(); });
    $('#lj-alugar').addEventListener('click', async () => {
      if (!OPERADOR_LJ) return aviso('Escolha o operador responsável (precisa ter cadastro no site).', true);
      const desconto = Math.round(parseFloat(($('#lj-desc-v').value || '0').replace(',', '.')) * 100) || 0;
      if (desconto > sub) return aviso('O desconto não pode passar do subtotal.', true);
      const bt = $('#lj-alugar'); bt.disabled = true; bt.classList.add('salvando');
      try {
        const novaLoc = await q(sb.rpc('alugar_equipamentos', { p_campo: campoId, p_cliente: OPERADOR_LJ.id, p_itens: linhas.map((x) => ({ equipamento: x.it.id, quantidade: x.n })), p_combos: linhasC.map((x) => ({ combo: x.c.id, quantidade: x.n })),
          p_evento: $('#lj-jogo').value || null, p_desconto_centavos: desconto, p_pago: PAGO_LJ, p_forma: PAGO_LJ ? $('#lj-forma').value : null, p_obs: $('#lj-obs').value }));
        if (RESERVA_LJ && novaLoc?.id) await q(sb.rpc('marcar_como_reserva', { p_locacao: novaLoc.id }));
        const quem = OPERADOR_LJ.nome, reservou = RESERVA_LJ; CARRINHO = {}; COMBOS_LJ = {}; OPERADOR_LJ = null; RESERVA_LJ = false;
        aviso(reservou ? `Reserva separada no nome de ${quem}. Na retirada, toque em "Equipamento liberado".` : `Aluguel registrado no nome de ${quem}.`);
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
        <input type="number" min="0" max="999" step="1" data-cf-qtd="${it.id}" data-cf-preco="${it.aluguel_centavos}" value="${q_(it.id)}"></label>`).join('')}</div>` : '<p class="vazio">Nenhum equipamento ainda: cadastre logo abaixo.</p>'}
      <button type="button" class="btn sec mini lj-cf-novo-bt" id="cf-novo-bt">+ Cadastrar equipamento novo</button>
      <div class="lj-cf-novo" id="cf-novo" hidden><div class="campos-form">
        <label>Nome do equipamento<input id="cfn-nome" maxlength="80" placeholder="Ex.: Luva tática"></label>
        <label>Estoque<input type="number" id="cfn-qtd" min="0" step="1" value="1"></label>
        <label>Preço avulso (R$)<input type="number" id="cfn-preco" min="0" step="0.01" value="0"></label>
        <label class="check largo"><input type="checkbox" id="cfn-cons"> Consumível (munição, BBs, gás)</label></div>
        <div class="acoes"><button type="button" class="btn mini" id="cfn-salvar">Cadastrar e pôr no combo</button><button type="button" class="btn sec mini" id="cfn-x">Cancelar</button></div></div>
      <p class="vazio" id="cf-resumo"></p>
      <div class="acoes"><button class="btn" type="submit">${c ? 'Salvar combo' : 'Criar combo'}</button><button class="btn sec" type="button" id="cf-x">Cancelar</button></div></form>`;
    const resumo = () => { const sel = $$('[data-cf-qtd]', caixa).filter((x) => +x.value > 0);
      const sep = sel.reduce((s, x) => s + (+x.value) * (+x.dataset.cfPreco), 0), preco = Math.round(parseFloat($('#cf-preco').value || '0') * 100) || 0;
      $('#cf-resumo').textContent = `${sel.length} ${sel.length === 1 ? 'equipamento' : 'equipamentos'} · separado ${brl(sep)}${preco && sep > preco ? ` · economia de ${brl(sep - preco)} para o operador` : ''}`; };
    caixa.addEventListener('input', resumo); resumo();
    $('#cf-x').addEventListener('click', () => { caixa.innerHTML = ''; });
    $('#cf-novo-bt').addEventListener('click', () => { $('#cf-novo').hidden = false; $('#cf-novo-bt').hidden = true; $('#cfn-nome').focus(); });
    $('#cfn-x').addEventListener('click', () => { $('#cf-novo').hidden = true; $('#cf-novo-bt').hidden = false; });
    $('#cfn-salvar').addEventListener('click', async (ev) => {
      const nome = $('#cfn-nome').value.trim(); if (!nome) return aviso('Digite o nome do equipamento.', true);
      const b = ev.currentTarget; b.disabled = true;
      try {
        const novo = await q(sb.from('equipamentos').insert({ campo_id: campoId, nome, quantidade_total: parseInt($('#cfn-qtd').value, 10) || 0,
          aluguel_centavos: Math.round(parseFloat($('#cfn-preco').value || '0') * 100) || 0, consumivel: $('#cfn-cons').checked }).select('*').single());
        const antes = { nome: $('#cf-nome').value, preco: $('#cf-preco').value, desc: $('#cf-desc').value, qtd: Object.fromEntries($$('[data-cf-qtd]', caixa).map((x) => [x.dataset.cfQtd, x.value])) };
        itens.push(novo); itens.sort((a, b_) => a.nome.localeCompare(b_.nome)); antes.qtd[novo.id] = '1';
        formCombo(c);
        $('#cf-nome').value = antes.nome; $('#cf-preco').value = antes.preco; $('#cf-desc').value = antes.desc;
        $$('[data-cf-qtd]', $('#lj-combo-form')).forEach((x) => { if (antes.qtd[x.dataset.cfQtd] != null) x.value = antes.qtd[x.dataset.cfQtd]; });
        $('#lj-combo-form').dispatchEvent(new Event('input'));
        aviso(`${nome} cadastrado e colocado no combo.`);
      } catch (err) { b.disabled = false; falha(err); }
    });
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

  $('#lj-prazo')?.addEventListener('change', async (ev) => {
    const v = ev.target.value === '' ? null : Number(ev.target.value);
    try { await q(sb.rpc('definir_prazo_devolucao', { p_campo: campoId, p_dias: v })); campo.aluguel_prazo_dias = v; aviso(v === null ? 'Aluguéis sem prazo de devolução.' : `Prazo salvo: ${textoPrazo(v)}.`); desenharCarrinho(); }
    catch (err) { ev.target.value = campo.aluguel_prazo_dias ?? ''; falha(err); }
  });
  $('#lj-pelo-site')?.addEventListener('change', async (ev) => {
    try { await q(sb.rpc('definir_aluguel_pelo_site', { p_campo: campoId, p_ligado: ev.target.checked })); aviso(ev.target.checked ? 'Aluguel pelo site ligado.' : 'Aluguel pelo site desligado.'); }
    catch (err) { ev.target.checked = !ev.target.checked; falha(err); }
  });

  // Locações: clientes agrupados e a ficha de locação de cada um
  const devolvivel = (i) => !i.equipamento?.consumivel;
  const fora_ = (x) => x.status === 'reservado' || x.status === 'cancelado' ? [] : (x.itens || []).filter((i) => devolvivel(i) && !i.devolvido_em);
  const reservada = (x) => x.status === 'reservado';
  const pdData = (d) => { const z = new Date(d); z.setMinutes(z.getMinutes() - z.getTimezoneOffset()); return z.toISOString().slice(0, 16); };
  const horaBR = (d) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const grupos = () => {
    const m = new Map();
    locs.forEach((x) => { const k = x.cliente?.id || x.cliente_id || 'sem'; if (!m.has(k)) m.set(k, { id: k, cliente: x.cliente || {}, locs: [] }); m.get(k).locs.push(x); });
    return [...m.values()].map((g) => ({ ...g,
      fora: g.locs.reduce((s_, x) => s_ + fora_(x).reduce((a, i) => a + i.quantidade, 0), 0),
      deve: g.locs.filter((x) => !x.pago && x.total_centavos > 0 && x.status !== 'cancelado').reduce((s_, x) => s_ + x.total_centavos, 0),
      reservas: g.locs.filter(reservada).length,
      atrasos: g.locs.filter((x) => fora_(x).length && x.devolucao_prevista && new Date(x.devolucao_prevista) < new Date()).length,
      ultima: g.locs[0]?.created_at }));
  };
  const desenharLista = () => {
    if (!$('#lj-lista')) return;
    $$('[data-filtro]').forEach((b) => b.classList.toggle('ativa', b.dataset.filtro === FILTRO_LJ));
    const t = ($('#lj-busca')?.value || '').trim();
    const l = grupos().filter((g) => (FILTRO_LJ === 'todos' || (FILTRO_LJ === 'reservas' ? g.reservas > 0 : FILTRO_LJ === 'abertos' ? g.fora > 0 : FILTRO_LJ === 'receber' ? g.deve > 0 : g.fora === 0 && !g.reservas))
      && (!t || casaBusca(`${g.cliente.nome || ''} ${g.cliente.usuario || ''} ${g.cliente.codigo || ''}`, t)))
      .sort((a, b) => (b.reservas - a.reservas) || (b.fora - a.fora) || (new Date(b.ultima) - new Date(a.ultima)));
    $('#lj-lista').innerHTML = l.length ? `<div class="lj-clientes">${l.map((g) => `<button type="button" class="lj-cliente" data-ficha="${g.id}">
        ${fotoPessoa(g.cliente)}<span class="pessoa-txt"><b>${nomeId(g.cliente)}</b><span>${esc(g.cliente.nome || '')} · ${g.locs.length} locaç${g.locs.length === 1 ? 'ão' : 'ões'} · última ${dataBR(g.ultima)}</span></span>
        <span class="lj-cli-chips">${g.reservas ? `<span class="chip alerta">${g.reservas} reserva${g.reservas > 1 ? 's' : ''} p/ retirar</span>` : ''}${g.atrasos ? '<span class="chip alerta">Devolução atrasada</span>' : ''}${g.fora ? `<span class="chip ok">${g.fora} com ele</span>` : g.reservas ? '' : '<span class="chip cinza">Tudo devolvido</span>'}${g.deve ? `<span class="chip alerta">Deve ${brl(g.deve)}</span>` : ''}</span>
        <span class="lj-cli-abrir">Abrir ficha</span></button>`).join('')}</div>`
      : `<p class="vazio">${t ? 'Nenhum cliente encontrado.' : FILTRO_LJ === 'reservas' ? 'Nenhuma reserva feita pelo site esperando retirada.' : FILTRO_LJ === 'abertos' ? 'Nenhum equipamento com operadores agora.' : FILTRO_LJ === 'receber' ? 'Nada a receber. Tudo pago.' : FILTRO_LJ === 'devolvidos' ? 'Nenhuma devolução ainda.' : 'Nenhum aluguel ainda.'}</p>`;
    $$('[data-ficha]', $('#lj-lista')).forEach((b) => b.addEventListener('click', () => abrirFicha(b.dataset.ficha)));
  };
  const abrirFicha = (id) => {
    const g = grupos().find((x) => x.id === id); if (!g) { FICHA_LJ = null; return; }
    FICHA_LJ = id;
    const peso = (x) => reservada(x) ? 2 : fora_(x).length ? 1 : 0;
    const ordem = [...g.locs].sort((a, b) => peso(b) - peso(a) || new Date(b.created_at) - new Date(a.created_at));
    const m = abrirModal(`<div class="lj-ficha"><div class="lj-ficha-topo">${fotoPessoa(g.cliente, 'grande')}<div><p class="rotulo">// Ficha de locação</p><h2>${nomeId(g.cliente)}</h2><span class="vazio">${esc(g.cliente.nome || '')}</span></div>
        <button type="button" class="btn sec mini lj-ficha-x" data-ficha-x aria-label="Fechar">✕</button></div>
      <div class="lj-ficha-resumo">${g.reservas ? `<span class="chip alerta">${g.reservas} reserva${g.reservas > 1 ? 's' : ''} p/ retirar</span>` : ''}<span class="chip ${g.fora ? 'ok' : 'cinza'}">${g.fora ? `${g.fora} ${g.fora === 1 ? 'item' : 'itens'} com ele` : 'Tudo devolvido'}</span>${g.deve ? `<span class="chip alerta">Deve ${brl(g.deve)}</span>` : '<span class="chip cinza">Nada a pagar</span>'}</div>
      ${g.fora ? `<button type="button" class="btn lj-dev-tudo" data-dev-cliente>Devolver tudo (${g.fora})</button>` : ''}
      ${ordem.map((x) => {
        const abertos = fora_(x), res = reservada(x), canc = x.status === 'cancelado';
        const atrasado = !res && !canc && abertos.length && x.devolucao_prevista && new Date(x.devolucao_prevista) < new Date();
        return `<article class="lj-loc${abertos.length || res ? '' : ' fechada'}${res ? ' reserva' : ''}"><div class="lj-loc-cab"><b>${x.evento ? esc(x.evento.titulo) : 'Sem jogo'}</b><span>${horaBR(x.created_at)}</span><b class="lj-loc-valor">${brl(x.total_centavos)}</b></div>
          ${x.origem === 'operador' || res || canc || x.devolucao_prevista ? `<p class="lj-loc-status">${x.origem === 'operador' ? '<span class="chip">Pedido pelo site</span>' : ''}${res ? '<span class="chip alerta">Reservado · aguardando retirada</span>' : ''}${canc ? '<span class="chip cinza">Reserva cancelada</span>' : ''}${x.devolucao_prevista && !canc ? `<span class="chip ${atrasado ? 'alerta' : 'cinza'}">${atrasado ? 'Atrasado · devolver até ' : 'Devolver até '}${horaBR(x.devolucao_prevista)}</span>` : ''}${res && !x.pago && x.expira_em ? `<span class="chip cinza">Aguardando pagamento online até ${horaBR(x.expira_em)}</span>` : ''}</p>` : ''}
          ${(x.combos || []).length ? `<p class="lj-loc-combos">${x.combos.map((c) => `${c.quantidade}× ${nomeCombo(c.nome)}`).join(' · ')}</p>` : ''}
          <ul class="lj-loc-itens">${(x.itens || []).map((i) => {
            const foto = eqPor(i.equipamento_id)?.foto_path;
            return `<li class="${i.devolvido_em || !devolvivel(i) ? 'ok' : ''}">${foto ? `<img src="${esc(urlMidia(foto))}" alt="" loading="lazy">` : '<span class="lj-loc-sem"></span>'}
              <span class="lj-loc-nome"><b>${i.quantidade}× ${esc(i.equipamento?.nome || '')}</b><small>${canc ? 'Reserva cancelada' : res ? (devolvivel(i) ? 'Separado para retirada' : 'Consumível · separado') : !devolvivel(i) ? 'Consumível · não volta' : i.devolvido_em ? 'Devolvido · ' + horaBR(i.devolvido_em) : 'Com o operador'}</small></span>
              ${res ? '' : !canc && devolvivel(i) && !i.devolvido_em ? `<button type="button" class="btn sec mini" data-dev-item="${i.id}">Devolver</button>` : `<span class="lj-loc-ok">✓</span>`}</li>`; }).join('')}</ul>
          ${x.desconto_centavos ? `<p class="vazio">Subtotal ${brl(x.subtotal_centavos)} · desconto ${brl(x.desconto_centavos)}</p>` : ''}${x.observacao ? `<p class="vazio">${esc(x.observacao)}</p>` : ''}
          ${res ? `<div class="lj-liberar" data-lib-box="${x.id}" hidden>${campo.aluguel_prazo_dias != null ? `<p class="lj-lib-prazo">Devolução até <b>${horaBR(prazoAte(campo.aluguel_prazo_dias).toISOString())}</b><small>Prazo do campo</small></p>` : `<label>Devolução prevista<input type="datetime-local" data-lib-data="${x.id}" value="${pdData(campo.aluguel_prazo_dias != null ? prazoAte(campo.aluguel_prazo_dias) : x.evento?.data_inicio && new Date(x.evento.data_inicio) > new Date() ? new Date(new Date(x.evento.data_inicio).setHours(18, 0, 0, 0)) : new Date(new Date(Date.now() + 3 * 3600e3).setMinutes(0, 0, 0)))}"></label>`}
            ${x.pago ? '' : `<label>Pagamento<select data-lib-forma="${x.id}"><option value="">Ainda não pago</option>${FORMAS_ALUGUEL.map(([v, r]) => `<option value="${v}">Recebido agora · ${r}</option>`).join('')}</select></label>`}
            <div class="acoes"><button type="button" class="btn sec mini" data-lib-volta="${x.id}">Voltar</button><button type="button" class="btn mini" data-lib-ok="${x.id}">Confirmar liberação</button></div></div>
          <div class="lj-loc-pe lj-loc-res" data-lib-pe="${x.id}">${x.pago ? `<span class="chip ok">Pago · ${nomeForma(x.forma_pagamento)}</span>` : '<span class="chip alerta">A pagar</span>'}
            <button type="button" class="btn sec mini" data-cancelar-res="${x.id}">Cancelar reserva</button><button type="button" class="btn mini" data-liberar="${x.id}">Equipamento liberado</button></div>` : canc ? '' : `
          <div class="lj-loc-pe">${x.pago ? `<span class="chip ok">Pago · ${nomeForma(x.forma_pagamento)}</span>` : x.total_centavos ? `<select data-rec-forma="${x.id}" aria-label="Forma de pagamento">${FORMAS_ALUGUEL.map(([v, r]) => `<option value="${v}">${r}</option>`).join('')}</select><button class="btn mini" type="button" data-receber="${x.id}">Marcar como pago</button>` : '<span class="chip cinza">Sem cobrança</span>'}
            ${abertos.length > 1 ? `<button class="btn sec mini" type="button" data-devolver="${x.id}">Devolver esta locação</button>` : ''}</div>`}</article>`;
      }).join('')}</div>`);
    m.classList.add('lj-ficha-modal');
    m.addEventListener('click', (ev) => { if (ev.target === m) { FICHA_LJ = null; fecharModal(); } });
    $('[data-ficha-x]', m).addEventListener('click', () => { FICHA_LJ = null; fecharModal(); });
    const depois = async (fn, msg, b) => { b.disabled = true; try { await fn(); aviso(msg); fecharModal(); recarregar(); } catch (err) { b.disabled = false; falha(err); } };
    $$('[data-dev-item]', m).forEach((b) => b.addEventListener('click', () => depois(() => q(sb.rpc('devolver_equipamento', { p_emprestimo: b.dataset.devItem })), 'Item devolvido.', b)));
    $$('[data-devolver]', m).forEach((b) => b.addEventListener('click', () => depois(() => q(sb.rpc('devolver_locacao', { p_locacao: b.dataset.devolver })), 'Locação devolvida.', b)));
    $('[data-dev-cliente]', m)?.addEventListener('click', (ev) => depois(async () => { for (const x of g.locs.filter((y) => fora_(y).length)) await q(sb.rpc('devolver_locacao', { p_locacao: x.id })); }, 'Tudo devolvido.', ev.currentTarget));
    $$('[data-receber]', m).forEach((b) => b.addEventListener('click', () => depois(() => q(sb.rpc('receber_locacao', { p_locacao: b.dataset.receber, p_forma: $(`[data-rec-forma="${b.dataset.receber}"]`, m).value })), 'Pagamento registrado.', b)));
    const caixaLib = (id, abrir) => { $(`[data-lib-box="${id}"]`, m).hidden = !abrir; $(`[data-lib-pe="${id}"]`, m).hidden = abrir; };
    $$('[data-liberar]', m).forEach((b) => b.addEventListener('click', () => caixaLib(b.dataset.liberar, true)));
    $$('[data-lib-volta]', m).forEach((b) => b.addEventListener('click', () => caixaLib(b.dataset.libVolta, false)));
    $$('[data-lib-ok]', m).forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.libOk, campoData = $(`[data-lib-data="${id}"]`, m), v = campoData?.value;
      if (campoData && !v) return aviso('Marque a data da devolução.', true);
      depois(() => q(sb.rpc('liberar_locacao', { p_locacao: id, p_devolucao: v ? new Date(v).toISOString() : null, p_forma: $(`[data-lib-forma="${id}"]`, m)?.value || null })), 'Equipamento liberado. O operador foi avisado da data de devolução.', b);
    }));
    $$('[data-cancelar-res]', m).forEach((b) => b.addEventListener('click', (ev) => {
      if (!doisToques(ev.currentTarget, 'Toque de novo para cancelar')) return;
      depois(() => q(sb.rpc('cancelar_reserva', { p_locacao: b.dataset.cancelarRes })), 'Reserva cancelada. O estoque voltou.', b);
    }));
  };
  $$('[data-filtro]').forEach((b) => b.addEventListener('click', () => { FILTRO_LJ = b.dataset.filtro; desenharLista(); }));
  $('#lj-busca').addEventListener('input', desenharLista);
  desenharLista();
  if (FICHA_LJ) abrirFicha(FICHA_LJ);
}

// Operador: o que está no nome dele
async function meusAlugueis() {
  if (!exigirLogin()) return;
  const locs = await q(sb.from('locacoes').select('*, campo:campos(nome, pix_automatico), evento:eventos(titulo), itens:emprestimos(quantidade, devolvido_em, equipamento:equipamentos(nome, consumivel))')
    .eq('cliente_id', user.id).order('created_at', { ascending: false }).limit(100));
  const ativos = locs.filter((l) => l.status !== 'cancelado');
  const reservas = ativos.filter((l) => l.status === 'reservado');
  const comVoce = ativos.filter((l) => l.status === 'liberado' && !l.devolvido_em);
  const deve = ativos.filter((l) => !l.pago && l.total_centavos > 0);
  const situacao = (x) => x.status === 'cancelado' ? ['cinza', 'Cancelado'] : x.status === 'reservado' && !x.pago && x.origem === 'operador' ? ['alerta', 'Aguardando pagamento'] : x.status === 'reservado' ? ['alerta', 'Reservado · retirar na loja'] : x.devolvido_em ? ['cinza', 'Devolvido'] : ['ok', 'Com você'];
  const quando = (d) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  app.innerHTML = `${capaPagina('ingressos', 'Sua responsabilidade', 'Meus aluguéis', 'Equipamentos alugados no seu nome nos campos.')}
    <div class="stats"><div class="stat"><b>${reservas.length}</b><span>reservas p/ retirar</span></div><div class="stat"><b>${comVoce.length}</b><span>com você agora</span></div><div class="stat"><b>${brl(deve.reduce((s, l) => s + l.total_centavos, 0))}</b><span>a pagar</span></div></div>
    ${locs.length ? `<div class="lj-alugueis">${locs.map((x) => { const [cor, txt] = situacao(x);
      const atrasado = x.status === 'liberado' && !x.devolvido_em && x.devolucao_prevista && new Date(x.devolucao_prevista) < new Date();
      const aguarda = x.status === 'reservado' && !x.pago && x.origem === 'operador';
      const pagarOnline = aguarda && x.total_centavos >= 500 && x.campo?.pix_automatico && !(x.expira_em && new Date(x.expira_em) < new Date());
      return `<article class="lj-aluguel caixa">
      <div class="lj-al-info"><b>${esc(x.campo?.nome || '')}</b><span>${x.evento ? esc(x.evento.titulo) : 'Sem jogo'} · ${dataBR(x.created_at)}</span>
        <span>${(x.itens || []).map((i) => `${i.quantidade}× ${esc(i.equipamento?.nome || '')}`).join(', ')}</span>
        ${x.devolucao_prevista && x.status === 'liberado' && !x.devolvido_em ? `<span class="${atrasado ? 'lj-al-atraso' : ''}">${atrasado ? 'Atrasado: devolver até ' : 'Devolver até '}${quando(x.devolucao_prevista)}</span>` : ''}
        ${x.status === 'reservado' ? `<span>${x.pago ? 'Pago. Retire na loja do campo.' : aguarda ? `Pague até ${x.expira_em ? quando(x.expira_em) : 'logo'} para garantir a reserva.` : 'Reservado pela loja do campo. Retire lá.'}</span>` : ''}</div>
      <div class="lj-al-valor"><b>${brl(x.total_centavos)}</b><span class="chip ${x.status === 'cancelado' ? 'cinza' : x.pago || !x.total_centavos ? 'ok' : 'alerta'}">${x.status === 'cancelado' ? 'Sem cobrança' : x.pago ? 'Pago' : x.total_centavos ? 'A pagar' : 'Sem cobrança'}</span>
        <span class="chip ${cor}">${txt}</span>
        ${pagarOnline ? `<button type="button" class="btn mini" data-al-pagar="${x.id}" data-centavos="${x.total_centavos}">Pagar online</button>` : ''}
        ${aguarda ? `<button type="button" class="btn sec mini" data-al-cancelar="${x.id}">Cancelar reserva</button>` : ''}</div></article>`; }).join('')}</div>`
      : '<p class="vazio">Nenhum equipamento alugado no seu nome. Na página de cada campo que aluga pelo site, você reserva o que precisa.</p>'}`;
  $$('[data-al-pagar]').forEach((b) => b.addEventListener('click', () => pagarAluguelOnline(b.dataset.alPagar, Number(b.dataset.centavos))));
  $$('[data-al-cancelar]').forEach((b) => b.addEventListener('click', async (ev) => {
    if (!doisToques(ev.currentTarget, 'Toque de novo para cancelar')) return;
    b.disabled = true;
    try { await q(sb.rpc('cancelar_reserva', { p_locacao: b.dataset.alCancelar })); aviso('Reserva cancelada.'); meusAlugueis(); } catch (err) { b.disabled = false; falha(err); }
  }));
}

// Prazo de devolução do campo: 0 = mesmo dia; N = fim do dia da retirada + N dias (23h59)
const prazoAte = (dias, base = new Date()) => { if (dias === null || dias === undefined || dias === '') return null; const d = new Date(base); d.setDate(d.getDate() + Number(dias)); d.setHours(23, 59, 0, 0); return d; };
const textoPrazo = (dias) => dias === null || dias === undefined ? '' : Number(dias) === 0 ? 'devolver no mesmo dia' : `devolver em até ${dias} ${Number(dias) === 1 ? 'dia' : 'dias'}`;
const PRAZOS_ALUGUEL = [['', 'Sem prazo'], ['0', 'No mesmo dia'], ['1', '1 dia'], ['2', '2 dias'], ['3', '3 dias'], ['5', '5 dias'], ['7', '7 dias'], ['10', '10 dias'], ['15', '15 dias'], ['30', '30 dias']];

/* ---------------- Menu Aluguéis > Alugar equipamento ----------------
   1) lista os campos que alugam pelo site; 2) o operador escolhe o campo e cai na página de aluguel dele. */
async function alugarEscolherCampo() {
  tituloPagina('Alugar equipamento de airsoft');
  const lista = await q(sb.rpc('campos_aluguel_site'));
  app.innerHTML = `${capaPagina('campos', 'Aluguéis', 'Alugar equipamento', 'Escolha o campo onde você vai jogar para ver o que ele aluga.')}
    ${lista.length > 6 ? `<div class="caixa busca busca-compacta"><label class="al-busca">Buscar campo ou cidade<input id="al-busca" type="search" placeholder="Nome do campo ou cidade" autocomplete="off"></label></div>` : ''}
    <div id="al-campos"></div>
    <div class="acoes"><a class="btn sec mini" href="#/alugueis">Ver meus aluguéis</a></div>`;
  const desenhar = (t = '') => {
    const r = lista.filter((c) => !t || casaBusca(`${c.nome} ${c.cidade || ''} ${c.uf || ''}`, t));
    $('#al-campos').innerHTML = r.length ? `<div class="campos-grade">${r.map((c) => `<a class="campo-cartao" href="#/alugar/${c.id}">
      <img src="${esc(c.banner_path ? urlMidia(c.banner_path) : fotoPadraoCampo(c.id))}" alt="" loading="lazy"${c.banner_path ? '' : ' class="foto-banco"'}>
      <span class="campo-cartao-texto"><b>${esc(c.nome)}</b><span>${esc(localTxt(c.cidade, c.uf))} · ${c.itens} ${c.itens === 1 ? 'equipamento' : 'equipamentos'}${c.online ? '' : ' · só na loja'}</span></span></a>`).join('')}</div>`
      : `<p class="vazio">${lista.length ? 'Nenhum campo encontrado com esse nome.' : 'Nenhum campo aluga equipamento pelo site ainda.'}</p>`;
  };
  $('#al-busca')?.addEventListener('input', (e) => desenhar(e.target.value.trim()));
  desenhar();
}

async function alugarNoCampo(id) {
  const c = await q(sb.from('campos').select('id, nome, cidade, uf, banner_path, slug').eq('id', id).maybeSingle());
  if (!c) return negado('Campo não encontrado.');
  tituloPagina(`Alugar equipamento · ${c.nome}`);
  const futuros = (await q(sb.from('vitrine_eventos').select('id, titulo, data_inicio').eq('campo_id', id).eq('status', 'publicado').gt('data_inicio', new Date().toISOString()).order('data_inicio').limit(30)));
  app.innerHTML = `<div class="al-cab"><a class="al-voltar" href="#/alugar">‹ Escolher outro campo</a>
      <div class="al-cab-campo"><img src="${esc(c.banner_path ? urlMidia(c.banner_path) : fotoPadraoCampo(c.id))}" alt=""><span><b>${esc(c.nome)}</b><em>${esc(localTxt(c.cidade, c.uf))}</em></span>
      <a class="btn sec mini" href="${urlCampo(c)}">Ver o campo</a></div></div>
    <div class="caixa al-op" id="aluguel-campo"><p class="vazio">Carregando os equipamentos…</p></div>`;
  await aluguelNoCampo(c, futuros, true);
  if ($('#aluguel-campo')?.hidden) { $('#aluguel-campo').hidden = false; $('#aluguel-campo').innerHTML = '<p class="vazio">Este campo não está alugando pelo site agora. Fale com a loja do campo.</p><div class="acoes"><a class="btn sec mini" href="#/alugar">Escolher outro campo</a></div>'; }
}

// Na página do campo: só um atalho para a página de aluguel
async function chamadaAluguelCampo(c) {
  const box = $('#aluguel-campo');
  if (!box) return;
  const lista = await q(sb.rpc('campos_aluguel_site'));
  const meu = lista.find((x) => x.id === c.id);
  if (!meu) return;
  box.hidden = false;
  box.innerHTML = `<div class="al-chamada"><span><b>Alugar equipamento neste campo</b><small>${meu.itens} ${meu.itens === 1 ? 'equipamento disponível' : 'equipamentos disponíveis'}${meu.online ? ' · reserve pagando online' : ' · aluguel na loja'}</small></span><a class="btn mini" href="#/alugar/${c.id}">Alugar</a></div>`;
}

/* ---------------- Operador aluga pelo site, na página do campo ----------------
   Reserva separa o estoque na hora. A equipe toca em "Equipamento liberado" na retirada e marca a devolução.
   Pagamento online (Asaas do campo: Pix, débito, crédito) ou na loja (Pix, débito, crédito, dinheiro). */
let CARR_OP = {};
async function aluguelNoCampo(c, futuros = [], pagina = false) {
  const box = $('#aluguel-campo');
  if (!box) return;
  let v = null;
  try { v = await q(sb.rpc('vitrine_aluguel', { p_campo: c.id })); } catch { return; }
  if (!v || (!(v.itens || []).length && !(v.combos || []).length)) { box.hidden = true; return; }
  if (CARR_OP._campo !== c.id) CARR_OP = { _campo: c.id };
  const itens = v.itens || [], combos = v.combos || [];
  const chave = (t, id) => `${t}:${id}`;
  const maxDe = (t, x) => Math.max(x.disponivel || 0, 0);
  const preco = (t, x) => t === 'c' ? x.preco_centavos : x.aluguel_centavos;
  const total = () => [...combos.map((x) => ['c', x]), ...itens.map((x) => ['e', x])].reduce((s, [t, x]) => s + preco(t, x) * (CARR_OP[chave(t, x.id)] || 0), 0);
  const qtdTotal = () => Object.entries(CARR_OP).filter(([k]) => k !== '_campo').reduce((s, [, n]) => s + n, 0);
  const cartao = (t, x) => { const k = chave(t, x.id), n = CARR_OP[k] || 0, max = maxDe(t, x);
    return `<article class="al-op-item${max ? '' : ' esgotado'}${n ? ' sel' : ''}">
      ${x.foto_path ? `<img src="${esc(urlMidia(x.foto_path))}" alt="" loading="lazy">` : '<span class="al-op-sem" aria-hidden="true"></span>'}
      <div class="al-op-txt"><b>${t === 'c' && !/^combo\b/i.test(x.nome) ? 'Combo ' : ''}${esc(x.nome)}</b>
        <small>${t === 'c' ? (x.itens || []).map((i) => `${i.quantidade}× ${esc(i.nome)}`).join(' · ') : x.consumivel ? 'Consumível' : esc(x.descricao || '')}</small>
        <span class="al-op-preco">${brl(preco(t, x))}<em>${max ? `${max} disponíve${max === 1 ? 'l' : 'is'}` : 'Esgotado'}</em></span></div>
      ${v.online ? `<div class="al-op-qtd"><button type="button" data-op-menos="${k}" aria-label="Menos"${n ? '' : ' disabled'}>−</button><b>${n}</b><button type="button" data-op-mais="${k}" data-max="${max}" aria-label="Mais"${n < max ? '' : ' disabled'}>+</button></div>` : ''}</article>`; };
  const desenhar = () => {
    const tot = total(), n = qtdTotal();
    box.hidden = false;
    box.innerHTML = `${pagina ? `<p class="vazio al-op-sub">${v.online ? 'Escolha o que vai alugar. Você reserva pagando online e retira na loja do campo.' : ''}</p>` : `<div class="linha"><h2>Alugar equipamentos</h2><span class="vazio">${v.online ? 'Reserve pagando online e retire na loja do campo' : 'Aluguel na loja do campo'}</span></div>`}
      ${v.online ? '' : '<p class="vazio">Este campo ainda não recebe pagamento online. Para alugar ou reservar, fale com a loja do campo.</p>'}
      ${combos.length ? `<p class="rotulo">// Combos</p><div class="al-op-grade">${combos.map((x) => cartao('c', x)).join('')}</div>` : ''}
      ${itens.length ? `<p class="rotulo">// Equipamentos</p><div class="al-op-grade">${itens.map((x) => cartao('e', x)).join('')}</div>` : ''}
      <div class="al-op-fecha"${n ? '' : ' hidden'}>
        <label>Para qual jogo?<select id="al-op-jogo"><option value="">Sem jogo (uso livre)</option>${futuros.map((e) => `<option value="${e.id}"${CARR_OP._jogo === e.id ? ' selected' : ''}>${esc(e.titulo)} · ${dataBR(e.data_inicio)}</option>`).join('')}</select></label>
        <p class="al-op-pag"><b>Pagamento antecipado online</b> · Pix, débito ou crédito. A taxa do Asaas entra no total.${v.prazo_dias != null ? `<br><b>Prazo do campo</b> · ${textoPrazo(v.prazo_dias)}, contando da retirada.` : ''}</p>
        <div class="al-op-total"><span>${n} ${n === 1 ? 'item' : 'itens'}</span><b>${brl(tot)}</b></div>
        ${user ? `<button type="button" class="btn" id="al-op-reservar">Reservar e pagar</button>` : `<a class="btn" href="#/entrar">Entrar para alugar</a>`}
        <p class="vazio">O equipamento fica separado por 30 minutos enquanto você paga. Pago, a reserva está garantida: a equipe libera na retirada e marca a data de devolução. Você responde por ele até devolver.</p></div>`;
    $$('[data-op-mais]', box).forEach((b) => b.addEventListener('click', () => { const k = b.dataset.opMais; CARR_OP[k] = Math.min((CARR_OP[k] || 0) + 1, +b.dataset.max); desenhar(); }));
    $$('[data-op-menos]', box).forEach((b) => b.addEventListener('click', () => { const k = b.dataset.opMenos; CARR_OP[k] = Math.max((CARR_OP[k] || 0) - 1, 0); if (!CARR_OP[k]) delete CARR_OP[k]; desenhar(); }));
    $('#al-op-jogo', box)?.addEventListener('change', (e) => { CARR_OP._jogo = e.target.value; });
    $('#al-op-reservar', box)?.addEventListener('click', async (ev) => {
      const b = ev.currentTarget;
      const pega = (t) => Object.entries(CARR_OP).filter(([k, n]) => k.startsWith(t + ':') && n > 0).map(([k, n]) => ({ [t === 'c' ? 'combo' : 'equipamento']: k.slice(2), quantidade: n }));
      b.disabled = true; b.textContent = 'Reservando…';
      try {
        const loc = await q(sb.rpc('reservar_aluguel', { p_campo: c.id, p_itens: pega('e'), p_combos: pega('c'), p_evento: $('#al-op-jogo', box).value || null, p_pagamento: 'online' }));
        CARR_OP = { _campo: c.id };
        aluguelNoCampo(c, futuros, pagina); pagarAluguelOnline(loc.id, loc.total_centavos, true);
      } catch (err) { b.disabled = false; b.textContent = 'Reservar e pagar'; falha(err); aluguelNoCampo(c, futuros, pagina); }
    });
  };
  desenhar();
}

// Pagamento online do aluguel: escolhe a forma, paga no Asaas do campo e a tela confirma sozinha
let alPagTimer = null;
function pagarAluguelOnline(locId, centavos, recemCriado = false) {
  clearTimeout(alPagTimer);
  const m = abrirModal(`<h2>Pagar aluguel · ${brl(centavos)}</h2><p class="vazio">Escolha a forma. O valor vai direto para a conta do campo, com a Taxa Administrativa do Site.</p>
    <div class="pag-opcoes">${Object.entries(TAXAS_ONLINE).map(([k, t]) => { const c = comTaxa(centavos, k);
      return `<button type="button" class="pag-opcao" data-al-metodo="${k}"><b>${t.nome}</b><span>${brl(c.total)}</span><small>taxa ${brl(c.taxa)}</small></button>`; }).join('')}</div>
    <p class="vazio">A reserva só vale com o pagamento. Sem pagar em 30 minutos, ela cai e o equipamento volta para o estoque.</p>
    <div id="alp-corpo"></div><div class="acoes"><button type="button" class="btn sec" data-alp-fechar>${recemCriado ? 'Pagar depois' : 'Fechar'}</button></div>`);
  const corpo = $('#alp-corpo', m);
  $('[data-alp-fechar]', m).addEventListener('click', () => { clearTimeout(alPagTimer); fecharModal(); if (recemCriado) location.hash = '#/alugueis'; });
  const esperar = () => {
    const conferir = async () => {
      if (!document.body.contains(corpo)) return;
      try { const r = await chamarAsaasCampo({ acao: 'consultar_locacao', locacao_id: locId }); if (r.status === 'pago') { pronto(); return; } } catch { /* tenta de novo */ }
      alPagTimer = setTimeout(conferir, 5000);
    };
    alPagTimer = setTimeout(conferir, 5000);
  };
  const pronto = () => { clearTimeout(alPagTimer); fecharModal(); aviso('Pagamento confirmado! Retire o equipamento na loja do campo.'); if (location.hash === '#/alugueis') meusAlugueis(); else location.hash = '#/alugueis'; };
  const mostrar = (r, metodo) => {
    if (r.status === 'pago') return pronto();
    const t = TAXAS_ONLINE[metodo], teste = r.teste ? '<p class="ck-alerta">Ambiente de teste do Asaas: nenhum valor real é cobrado.</p>' : '';
    if (metodo !== 'pix') {
      corpo.innerHTML = r.pagina ? `${teste}<p class="ck-passo">Pague com <b>${t.nome.toLowerCase()}</b> na página segura do Asaas.${metodo === 'debito' ? ' Lá, escolha <b>Cartão de débito</b>.' : ''}</p>
        <a class="btn" href="${esc(r.pagina)}" target="_blank" rel="noopener">Pagar ${brl(r.valor_centavos)} no cartão</a>
        <p class="ck-espera"><span class="ck-pulso" aria-hidden="true"></span>Depois de pagar, volte aqui: esta tela confirma sozinha.</p>` : '<p>O pagamento com cartão não pôde ser aberto agora. Tente de novo.</p>';
      if (r.pagina) esperar(); return;
    }
    if (!r.pix) { corpo.innerHTML = '<p>O Pix não pôde ser gerado agora. Tente de novo.</p>'; return; }
    corpo.innerHTML = `${teste}<p class="ck-passo">Abra o app do banco, escolha <b>Pix</b> e leia o QR Code.</p>
      <div class="ck-qr"><img src="data:image/png;base64,${r.pix.imagem}" alt="QR Code Pix de ${brl(r.valor_centavos)}" width="200" height="200"></div>
      <label class="ck-copia">Pix copia e cola<span><input readonly value="${esc(r.pix.copiaecola)}" id="alp-copia"><button class="btn" type="button" id="alp-copiar">Copiar</button></span></label>
      <p class="ck-espera"><span class="ck-pulso" aria-hidden="true"></span>Aguardando o pagamento… esta tela confirma sozinha.</p>`;
    $('#alp-copiar', m).addEventListener('click', async (e) => { try { await navigator.clipboard.writeText(r.pix.copiaecola); e.currentTarget.textContent = 'Copiado!'; } catch { $('#alp-copia', m).select(); } });
    esperar();
  };
  const gerar = async (metodo, cpf) => {
    clearTimeout(alPagTimer);
    $$('[data-al-metodo]', m).forEach((b) => b.classList.toggle('sel', b.dataset.alMetodo === metodo));
    corpo.innerHTML = '<p class="vazio">Preparando o pagamento…</p>';
    try { const r = await chamarAsaasCampo({ acao: 'pagar_locacao', locacao_id: locId, metodo, cpf: cpf || CPF_PAGANTE || undefined }); if (cpf) CPF_PAGANTE = cpf; mostrar(r, metodo); }
    catch (e) {
      if (!/CPF/i.test(e.message)) { corpo.innerHTML = `<p>${esc(e.message)}</p>`; return; }
      corpo.innerHTML = `<form id="alp-cpf"><label>CPF de quem paga (o Asaas pede)<input id="alp-doc" required inputmode="numeric" maxlength="18" placeholder="Só números" autocomplete="off"></label>
        <div class="acoes"><button class="btn" type="submit">Continuar</button></div></form>`;
      $('#alp-cpf', m).addEventListener('submit', (ev) => { ev.preventDefault(); gerar(metodo, $('#alp-doc', m).value); });
    }
  };
  $$('[data-al-metodo]', m).forEach((b) => b.addEventListener('click', () => gerar(b.dataset.alMetodo)));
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
