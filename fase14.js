// Etapa 4: vitrine de produtos das lojas parceiras (pacotes, login da loja, catálogo automático, vistas, cliques e cupom).

let ehLojista = false;
const UTM = (link, loja) => { try { const u = new URL(link); u.searchParams.set('utm_source', 'airsoftbasebrasil'); u.searchParams.set('utm_medium', 'vitrine'); u.searchParams.set('utm_campaign', String(loja || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)); return u.toString(); } catch { return link; } };
const imgProduto = (p) => (p.imagem_path ? urlMidia(p.imagem_path) : p.imagem_url || '');
const precoProduto = (p) => (p.preco_promo_centavos != null && p.preco_centavos != null
  ? `<span class="preco-de">${brl(p.preco_centavos)}</span> <b class="preco">${brl(p.preco_promo_centavos)}</b>`
  : p.preco_centavos != null ? `<b class="preco">${brl(p.preco_centavos)}</b>` : '<span class="vazio">Preço no site da loja</span>');

/* ---------------- Vitrine pública ---------------- */

async function vitrineProdutos(alvo) {
  const box = $(alvo); if (!box) return;
  const itens = await q(sb.rpc('vitrine_produtos')).catch(() => []);
  if (!itens.length) { box.innerHTML = '<p class="vazio">Nenhum produto na vitrine ainda. As lojas parceiras estão chegando.</p>'; return; }
  const cats = [...new Set(itens.map((p) => p.categoria).filter(Boolean))].sort();
  const lojasV = [...new Map(itens.map((p) => [p.parceiro_id, p.loja_nome])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  box.innerHTML = `<div class="caixa busca vitrine-filtros"><div class="campos-form">
      <label>Buscar produto<input type="search" id="vt-busca" placeholder="Ex.: BB 0,25, máscara, M4"></label>
      <label>Loja<select id="vt-loja"><option value="">Todas as lojas (${lojasV.length})</option>${lojasV.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</select></label>
      <label>Categoria<select id="vt-cat"><option value="">Todas</option>${opcoes(cats)}</select></label></div>
      ${lojasV.length > 1 ? `<div class="acoes chips-lojas">${lojasV.map(([id, n]) => `<button class="chip" type="button" data-loja-chip="${id}">${esc(n)}</button>`).join('')}</div>` : ''}
      <p class="vazio" id="vt-cont"></p></div>
    <div id="vt-grade" class="grade produtos"></div>
    <p class="vazio">A compra é feita no site de cada loja. Os preços e o estoque são informados pela loja.</p>`;
  $$('[data-loja-chip]', box).forEach((c) => c.addEventListener('click', () => { const s = $('#vt-loja'); s.value = s.value === c.dataset.lojaChip ? '' : c.dataset.lojaChip; desenhar(); }));
  const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const vistos = new Set(JSON.parse(sessionStorage.getItem('vt-vistos') || '[]'));
  const desenhar = () => {
    const t = sem($('#vt-busca').value.trim()), cat = $('#vt-cat')?.value, loja = $('#vt-loja')?.value;
    const ver = itens.filter((p) => (!t || sem(p.nome + ' ' + (p.categoria || '') + ' ' + p.loja_nome).includes(t)) && (!cat || p.categoria === cat) && (!loja || p.parceiro_id === loja));
    $('#vt-cont').textContent = `${ver.length} ${ver.length === 1 ? 'produto' : 'produtos'}${loja ? ' de ' + (lojasV.find(([id]) => id === loja)?.[1] || '') : ''}`;
    $$('[data-loja-chip]').forEach((c) => c.classList.toggle('ok', c.dataset.lojaChip === loja));
    $('#vt-grade').innerHTML = ver.map((p) => `<article class="cartao produto${p.destaque ? ' destaque' : ''}">
        <div class="produto-img">${imgProduto(p) ? `<img src="${esc(imgProduto(p))}" alt="${esc(p.nome)}" loading="lazy" referrerpolicy="no-referrer">` : '<span class="produto-sem-img">Sem foto</span>'}
          ${p.destaque ? '<span class="chip">Destaque</span>' : ''}</div>
        <h3>${esc(p.nome)}</h3>
        <div class="produto-preco">${precoProduto(p)}${p.disponivel ? '' : ' <span class="chip cinza">Indisponível</span>'}</div>
        <p class="produto-loja">Vendido por <b>${esc(p.loja_nome)}</b>${p.loja_cidade ? ` · ${esc(localTxt(p.loja_cidade, p.loja_uf))}` : ''}</p>
        ${p.cupom ? `<p class="produto-cupom">Cupom <b>${esc(p.cupom)}</b> ao comprar na loja</p>` : ''}
        <a class="btn mini" href="${esc(UTM(p.link, p.loja_nome))}" target="_blank" rel="sponsored noopener" data-produto="${p.id}">Comprar na loja</a></article>`).join('')
      || '<p class="vazio">Nenhum produto encontrado.</p>';
    $$('.produto-img img', $('#vt-grade')).forEach((img) => img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('span'), { className: 'produto-sem-img', textContent: 'Sem foto' })); }, { once: true }));
    $$('[data-produto]', $('#vt-grade')).forEach((a) => a.addEventListener('click', () => {
      const p = itens.find((x) => x.id === a.dataset.produto);
      // Código único do clique: vai no link e volta no pedido da loja, para a venda ser atribuída sozinha
      const clique = crypto.randomUUID();
      try { const u = new URL(a.href); u.searchParams.set('abb_clique', clique); a.href = u.toString(); } catch { /* link sem URL válida */ }
      sb.rpc('registrar_clique', { p_clique: clique, p_produto: p.id }).then(() => {}, () => {});
      sb.rpc('registrar_produto', { p_produtos: [p.id], p_tipo: 'clique' }).then(() => {}, () => {});
      rastrear('clique_loja', { id: p.id, nome: p.nome, centavos: p.preco_promo_centavos ?? p.preco_centavos });
    }));
    const novos = ver.slice(0, 60).map((p) => p.id).filter((id) => !vistos.has(id));
    if (novos.length) {
      novos.forEach((id) => vistos.add(id)); sessionStorage.setItem('vt-vistos', JSON.stringify([...vistos].slice(-500)));
      sb.rpc('registrar_produto', { p_produtos: novos, p_tipo: 'vista' }).then(() => {}, () => {});
      novos.slice(0, 5).forEach((id) => { const p = itens.find((x) => x.id === id); rastrear('ver_produto', { id, nome: p.nome, centavos: p.preco_promo_centavos ?? p.preco_centavos }); });
    }
  };
  let espera; $('#vt-busca').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(desenhar, 250); });
  $('#vt-cat')?.addEventListener('change', desenhar); $('#vt-loja')?.addEventListener('change', desenhar);
  desenhar();
}

/* ---------------- Relatório (loja e Admin Master) ---------------- */

async function relatorioLoja(parceiroId, dias = 30) {
  const desde = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
  const [prods, mets, vendas] = await Promise.all([
    q(sb.from('produtos').select('id, nome, ativo').eq('parceiro_id', parceiroId).eq('oculto', false)),
    q(sb.from('produto_metricas').select('produto_id, vistas, cliques, produto:produtos!inner(parceiro_id)').eq('produto.parceiro_id', parceiroId).gte('dia', desde)),
    q(sb.from('vendas_rastreadas_mes').select('*').eq('parceiro_id', parceiroId).order('mes', { ascending: false }).limit(12)).catch(() => []),
  ]);
  const por = new Map();
  for (const m of mets) { const r = por.get(m.produto_id) || { vistas: 0, cliques: 0 }; r.vistas += m.vistas; r.cliques += m.cliques; por.set(m.produto_id, r); }
  const linhas = prods.map((p) => ({ ...p, ...(por.get(p.id) || { vistas: 0, cliques: 0 }) })).filter((l) => l.ativo || l.vistas || l.cliques).sort((a, b) => b.cliques - a.cliques || b.vistas - a.vistas);
  const tv = linhas.reduce((s, l) => s + l.vistas, 0), tc = linhas.reduce((s, l) => s + l.cliques, 0);
  return { linhas, vendas, tv, tc, dias };
}
const taxa = (c, v) => (v ? (100 * c / v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—');
const htmlRelatorio = (r) => `<div class="stats"><div class="stat"><b>${r.tv}</b><span>Vistas na vitrine (${r.dias} dias)</span></div>
    <div class="stat"><b>${r.tc}</b><span>Cliques para a loja</span></div><div class="stat"><b>${taxa(r.tc, r.tv)}</b><span>Cliques por vista</span></div>
    <div class="stat"><b>${brl(r.vendas.reduce((s, v) => s + Number(v.valor_centavos), 0))}</b><span>Vendas vindas da plataforma (12 meses)</span></div>
    <div class="stat"><b>${brl(r.vendas.reduce((s, v) => s + Number(v.comissao_centavos), 0))}</b><span>Comissão da plataforma</span></div></div>
  ${r.linhas.length ? `<div class="tabela-box"><table><thead><tr><th>Produto</th><th>Vistas</th><th>Cliques</th><th>Cliques por vista</th></tr></thead><tbody>
    ${r.linhas.map((l) => `<tr><td>${esc(l.nome)}${l.ativo ? '' : ' <span class="chip cinza">fora da vitrine</span>'}</td><td>${l.vistas}</td><td>${l.cliques}</td><td>${taxa(l.cliques, l.vistas)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Ainda sem vistas nem cliques.</p>'}`;
const mesLoja = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const ROT_PLAT = { nuvemshop: 'Nuvemshop', shopify: 'Shopify', mercadolivre: 'Mercado Livre', shopee: 'Shopee' };

/* ---------------- Minha loja (login da loja) ---------------- */
// Só lojas com loja online conectada participam. Os produtos vêm sozinhos da loja online;
// aqui o lojista apenas escolhe quais aparecem na vitrine, até o limite do pacote.

async function minhaLoja(idEscolhido) {
  if (!exigirLogin()) return;
  const lojasU = await q(sb.rpc('minhas_lojas'));
  if (!lojasU.length) return negado('Este login não está ligado a nenhuma loja parceira. Fale com a plataforma.');
  const l = lojasU.find((x) => x.id === idEscolhido) || lojasU[0];
  const [produtosL, ints, rel] = await Promise.all([
    q(sb.from('produtos').select('*').eq('parceiro_id', l.id).eq('oculto', false).order('ativo', { ascending: false }).order('nome')),
    q(sb.from('lojas_integracoes').select('plataforma, status').eq('parceiro_id', l.id)).catch(() => []),
    relatorioLoja(l.id),
  ]);
  const conectadas = new Set(ints.filter((i) => i.status === 'ativa').map((i) => i.plataforma));
  const vigente = l.plano && l.ativo && (!l.plano_ate || l.plano_ate >= new Date().toISOString().slice(0, 10));
  const limite = vigente ? l.limite_produtos : 0, limDest = vigente ? (l.destaques || 0) : 0;
  const aviso0 = new URLSearchParams((location.hash.split('?')[1] || ''));
  if (aviso0.get('integracao')) { aviso(aviso0.get('msg') || '', aviso0.get('integracao') !== 'ok'); history.replaceState(null, '', location.pathname + '#/minha-loja' + (idEscolhido ? '/' + idEscolhido : '')); }
  const contar = () => ({ na: produtosL.filter((p) => p.ativo).length, dest: produtosL.filter((p) => p.ativo && p.destaque).length });
  app.innerHTML = `${lojasU.length > 1 ? `<div class="acoes">${lojasU.map((x) => `<a class="chip${x.id === l.id ? ' ok' : ''}" href="#/minha-loja/${x.id}">${esc(x.nome)}</a>`).join('')}</div>` : ''}
    <h1>${esc(l.nome)}</h1>
    <div class="caixa"><div class="linha"><h2>Pacote</h2>${vigente ? `<span class="chip ok">${esc(l.plano_nome)}</span>` : '<span class="chip vermelho">Sem pacote ativo</span>'}</div>
      ${vigente ? `<p>Você pode mostrar até <b>${limite} produtos</b> na vitrine${limDest ? ` e colocar <b>${limDest}</b> em destaque (aparecem primeiro)` : ''}${l.plano_ate ? ` · válido até ${diaBR(l.plano_ate)}` : ''}.</p>` : '<p>Os seus produtos não aparecem na vitrine. Fale com a plataforma para ativar ou renovar o pacote.</p>'}
      ${l.cupom ? `<p>Cupom da plataforma: <b>${esc(l.cupom)}</b>. Ele aparece embaixo dos seus produtos. Pedidos pagos com ele, ou que vieram de um clique na vitrine, são reconhecidos sozinhos.</p>` : ''}</div>
    <div class="caixa" id="integracoes-loja"><h2>Sua loja online</h2><p class="vazio">Carregando…</p></div>
    <div class="caixa" id="escolha-box"><div class="linha"><h2>Escolha os produtos da vitrine</h2><span class="chip" id="esc-cont"></span></div>
      ${!conectadas.size ? '<p>Conecte a sua loja online acima. Os produtos dela aparecem aqui sozinhos, e você só escolhe quais vão para a vitrine.</p>'
        : !produtosL.length ? '<p class="vazio">Nenhum produto publicado na sua loja online ainda. Assim que publicar, ele aparece aqui.</p>'
        : `<p>Os produtos vêm da sua loja online com nome, foto, preço e estoque. Para mudar algum dado, altere na sua loja que a vitrine atualiza sozinha. Aqui você só marca quais aparecem${limDest ? ' e quais ficam em destaque' : ''}.</p>
      <div class="campos-form busca"><label>Buscar<input type="search" id="esc-busca" placeholder="Nome do produto"></label>
        <label>Mostrar<select id="esc-filtro"><option value="">Todos</option><option value="sim">Na vitrine</option><option value="nao">Fora da vitrine</option></select></label></div>
      <div class="tabela-box"><table class="cartoes-celular"><thead><tr><th></th><th>Produto</th><th>Preço</th><th>Na vitrine</th>${limDest ? '<th>Destaque</th>' : ''}<th></th></tr></thead><tbody id="esc-lista"></tbody></table></div>`}</div>
    <div class="caixa"><h2>Relatório dos últimos 30 dias</h2>${htmlRelatorio(rel)}</div>
    <div class="caixa" id="cobrancas-loja"><h2>Suas cobranças</h2><p class="vazio">Carregando…</p></div>`;

  const desenhar = () => {
    const corpo = $('#esc-lista'); if (!corpo) return;
    const { na, dest } = contar();
    $('#esc-cont').textContent = `${na} de ${limite} na vitrine${limDest ? ` · ${dest} de ${limDest} em destaque` : ''}`;
    $('#esc-cont').className = 'chip' + (na >= limite ? ' alerta' : ' ok');
    const t = $('#esc-busca').value.trim().toLowerCase(), f = $('#esc-filtro').value;
    const ver = produtosL.filter((p) => (!t || p.nome.toLowerCase().includes(t)) && (!f || (f === 'sim') === !!p.ativo));
    corpo.innerHTML = ver.map((p) => {
      const conectado = conectadas.has(p.origem), cheio = !p.ativo && na >= limite;
      return `<tr><td>${p.imagem_url ? `<img class="mini-foto" src="${esc(p.imagem_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</td>
        <td data-rot="Produto">${esc(p.nome)}<br><small class="vazio">${ROT_PLAT[p.origem] || p.origem}${p.disponivel ? '' : ' · sem estoque'}${conectado ? '' : ' · loja desconectada'}</small></td>
        <td data-rot="Preço">${precoProduto(p)}</td>
        <td data-rot="Na vitrine"><label class="inline"><input type="checkbox" data-ativo="${p.id}"${p.ativo ? ' checked' : ''}${(cheio || !conectado || !vigente) && !p.ativo ? ' disabled' : ''}> ${p.ativo ? 'Sim' : cheio ? 'Limite atingido' : 'Não'}</label></td>
        ${limDest ? `<td data-rot="Destaque"><label class="inline"><input type="checkbox" data-dest="${p.id}"${p.destaque ? ' checked' : ''}${p.ativo && (p.destaque || dest < limDest) ? '' : ' disabled'}> ${p.destaque ? 'Sim' : 'Não'}</label></td>` : ''}
        <td><a class="btn sec mini" href="${esc(p.link)}" target="_blank" rel="noopener">Ver na loja</a></td></tr>`;
    }).join('') || '<tr><td colspan="6" class="vazio">Nenhum produto com esse filtro.</td></tr>';
    $$('[data-ativo]', corpo).forEach((c) => c.addEventListener('change', async () => {
      const p = produtosL.find((x) => x.id === c.dataset.ativo); c.disabled = true;
      try {
        const mud = c.checked ? { ativo: true } : { ativo: false, destaque: false };
        await q(sb.from('produtos').update(mud).eq('id', p.id)); Object.assign(p, mud);
      } catch (err) { falha(err); }
      desenhar();
    }));
    $$('[data-dest]', corpo).forEach((c) => c.addEventListener('change', async () => {
      const p = produtosL.find((x) => x.id === c.dataset.dest); c.disabled = true;
      try { await q(sb.from('produtos').update({ destaque: c.checked }).eq('id', p.id)); p.destaque = c.checked; } catch (err) { falha(err); }
      desenhar();
    }));
  };
  if ($('#esc-lista')) {
    let espera; $('#esc-busca').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(desenhar, 200); });
    $('#esc-filtro').addEventListener('change', desenhar);
    desenhar();
  } else if (vigente) { $('#esc-cont').textContent = `0 de ${limite} na vitrine`; }
  blocoIntegracoes(l.id).catch(() => {});
  blocoCobrancasLoja(l.id).catch(() => {});
}

/* ---------------- Admin Master: vitrine e pacotes ---------------- */

async function vitrineAdmin() {
  if (!ehAdmin()) return negado('Só o Admin Master gerencia a vitrine.');
  const [planos, lojasA, vinc, prods, mets, rastreadas, integs] = await Promise.all([
    q(sb.from('loja_planos').select('*').order('ordem')),
    q(sb.from('parceiros').select('id, nome, ativo, plano, plano_ate, cupom').eq('tipo', 'loja').order('nome')),
    q(sb.from('parceiro_usuarios').select('parceiro_id, user_id, user:profiles!parceiro_usuarios_user_id_fkey(nome, email)')),
    q(sb.from('produtos').select('id, parceiro_id, ativo')),
    q(sb.from('produto_metricas').select('produto_id, vistas, cliques').gte('dia', new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10))),
    q(sb.from('vendas_rastreadas_mes').select('*')).catch(() => []),
    q(sb.from('lojas_integracoes').select('parceiro_id, plataforma, status')).catch(() => []),
  ]);
  const dono = new Map(prods.map((p) => [p.id, p.parceiro_id]));
  const soma = (pid, k) => mets.filter((m) => dono.get(m.produto_id) === pid).reduce((s, m) => s + m[k], 0);
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Vitrine de lojas</h1>
    ${VITRINE_LIGADA ? '' : '<p><span class="chip alerta">EM BREVE</span> A vitrine está desligada no site: os visitantes veem a página "Em breve". Esta tela já pode ser usada para preparar pacotes e lojas.</p>'}
    <p class="sub">Pacotes, lojas na vitrine, logins das lojas e resultado dos últimos 30 dias. Cadastre a loja primeiro em Comercial → Patrocínio, lojas e fidelidade, com o tipo "loja".</p>
    <div class="caixa"><h2>Pacotes</h2><form id="planos-form"><div class="tabela-box"><table><thead><tr><th>Pacote</th><th>Produtos</th><th>Destaques</th><th>Mensalidade (R$)</th><th>Comissão sobre vendas (%)</th></tr></thead><tbody>
      ${planos.map((p) => `<tr><td>${esc(p.nome)}</td><td>${p.limite_produtos}</td><td>${p.destaques || '—'}</td><td><input type="number" min="0" step="0.01" data-preco="${p.codigo}" value="${(p.preco_centavos / 100).toFixed(2)}"></td><td><input type="number" min="0" max="100" step="0.1" data-com="${p.codigo}" value="${Number(p.comissao_pct || 0)}"></td></tr>`).join('')}
    </tbody></table></div><button class="btn sec" type="submit">Salvar pacotes</button></form>
    <p class="vazio">Cada loja paga a mensalidade do pacote mais a % sobre as vendas que vieram da plataforma (cupom). Cada mês guarda a % do pacote daquele mês. O valor é a referência comercial. A cobrança de cada loja continua em Financeiro → Receita da plataforma, no contrato da loja.</p></div>
    <div class="caixa"><h2>Lojas</h2>${lojasA.length ? lojasA.map((l) => {
      const us = vinc.filter((v) => v.parceiro_id === l.id), ativosL = prods.filter((p) => p.parceiro_id === l.id && p.ativo).length;
      const vd = rastreadas.filter((m) => m.parceiro_id === l.id), conect = integs.filter((i) => i.parceiro_id === l.id && i.status === 'ativa');
      return `<details class="loja-admin"><summary><b>${esc(l.nome)}</b> · ${l.plano ? esc(planos.find((p) => p.codigo === l.plano)?.nome || l.plano) : 'sem pacote'} · ${ativosL} na vitrine · ${soma(l.id, 'cliques')} cliques em 30 dias${l.ativo ? '' : ' · <span class="chip cinza">inativa</span>'}</summary>
        <form class="campos-form" data-loja="${l.id}">
          <label>Pacote<select name="plano"><option value="">Sem pacote (fora da vitrine)</option>${planos.map((p) => `<option value="${p.codigo}"${p.codigo === l.plano ? ' selected' : ''}>${esc(p.nome)} · ${p.limite_produtos} produtos${p.destaques ? ' + ' + p.destaques + ' destaques' : ''}</option>`).join('')}</select></label>
          <label>Válido até (opcional)<input type="date" name="plano_ate" value="${l.plano_ate || ''}"></label>
          <label>Cupom da plataforma<input name="cupom" maxlength="30" value="${esc(l.cupom || '')}" placeholder="Ex.: BASE10" autocapitalize="characters"></label>
          <button class="btn sec" type="submit">Salvar</button></form>
        <div class="stats"><div class="stat"><b>${soma(l.id, 'vistas')}</b><span>Vistas (30 dias)</span></div><div class="stat"><b>${soma(l.id, 'cliques')}</b><span>Cliques (30 dias)</span></div>
          <div class="stat"><b>${brl(vd.reduce((a, m) => a + Number(m.valor_centavos), 0))}</b><span>Vendas vindas da plataforma</span></div>
          <div class="stat"><b>${brl(vd.reduce((a, m) => a + Number(m.comissao_centavos), 0))}</b><span>Comissão das vendas</span></div></div>
        <p>${conect.length ? `Loja online: <b>${conect.map((i) => ROT_PLAT[i.plataforma] || i.plataforma).join(', ')}</b> conectada.` : '<span class="chip alerta">Sem loja online conectada</span> A loja não aparece na vitrine até conectar a loja online em "Minha loja".'}</p>
        <h3>Logins da loja</h3>${us.length ? `<ul class="lista-guia">${us.map((u) => `<li>${esc(u.user?.nome || '')} · ${esc(u.user?.email || '')} <button class="btn sec mini" type="button" data-desvincular="${l.id}|${u.user_id}">Remover acesso</button></li>`).join('')}</ul>` : '<p class="vazio">Nenhum login ligado a esta loja.</p>'}
        <form class="campos-form" data-vincular="${l.id}"><label>E-mail de uma conta já cadastrada no site<input type="email" name="email" required></label><button class="btn sec" type="submit">Dar acesso à loja</button></form>
      </details>`;
    }).join('') : '<p class="vazio">Nenhuma loja cadastrada. Cadastre em Comercial → Patrocínio, lojas e fidelidade.</p>'}</div>`;
  $('#planos-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { for (const i of $$('[data-preco]')) { const pct = Number($(`[data-com="${i.dataset.preco}"]`).value || 0); if (!(pct >= 0 && pct <= 100)) throw new Error('A comissão precisa ficar entre 0% e 100%.'); await q(sb.from('loja_planos').update({ preco_centavos: Math.round(Number(i.value || 0) * 100), comissao_pct: pct }).eq('codigo', i.dataset.preco)); } aviso('Pacotes salvos.'); rotear(); } catch (err) { falha(err); }
  });
  $$('form[data-loja]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cupom = f.cupom.value.trim().toUpperCase() || null;
    try {
      if (cupom && !/^[A-Z0-9_-]{3,30}$/.test(cupom)) throw new Error('Cupom: de 3 a 30 letras, números, hífen ou sublinhado, sem espaço.');
      await q(sb.from('parceiros').update({ plano: f.plano.value || null, plano_ate: f.plano_ate.value || null, cupom }).eq('id', f.dataset.loja));
      aviso('Loja salva.'); rotear();
    } catch (err) { falha(err); }
  }));
  $$('form[data-vincular]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const [u] = await q(sb.rpc('buscar_usuario_por_email', { p_email: f.email.value }));
      if (!u) throw new Error('Nenhuma conta com este e-mail. A pessoa precisa criar a conta no site primeiro.');
      await q(sb.from('parceiro_usuarios').insert({ parceiro_id: f.dataset.vincular, user_id: u.id }));
      aviso('Acesso liberado para ' + (u.nome || u.email) + '. Ela verá "Minha loja" no menu.'); rotear();
    } catch (err) { falha(/duplicate/i.test(err.message || '') ? new Error('Esta conta já tem acesso a esta loja.') : err); }
  }));
  $$('[data-desvincular]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: remover acesso'; return; }
    const [pid, uid] = b.dataset.desvincular.split('|');
    try { await q(sb.from('parceiro_usuarios').delete().eq('parceiro_id', pid).eq('user_id', uid)); aviso('Acesso removido.'); rotear(); } catch (err) { falha(err); }
  }));
}

/* ---------------- Em breve: a vitrine fica desligada no site até ser liberada ---------------- */

// Ligada no ambiente de teste; no site oficial continua "Em breve" até o lançamento.
const VITRINE_LIGADA = /(^|\.)teste\./.test(location.hostname) || location.hostname === 'localhost';
async function lojasEmBreve() {
  app.innerHTML = `${capaPagina('lojas', 'Lojas', 'Vitrine de lojas', 'Os produtos das lojas de airsoft num só lugar, com o nome da loja embaixo de cada um.')}
    <div class="caixa em-breve"><span class="chip alerta">EM BREVE</span>
      <h2>O que vem por aí</h2>
      <ul class="lista-guia">
        <li><b>Produtos das lojas parceiras</b>: réplicas, BBs, proteção e equipamentos, com foto, preço e o nome da loja que vende.</li>
        <li><b>Compra direto na loja</b>: você escolhe aqui e finaliza no site da loja, com segurança.</li>
        <li><b>Cupons exclusivos</b> para quem joga pela plataforma.</li>
        <li><b>Busca e filtros</b> por categoria e por loja, e os destaques da semana.</li>
      </ul>
      <h3>Tem uma loja de airsoft?</h3>
      <p>As lojas vão poder colocar os produtos na vitrine em pacotes (Básico, Premium, Pro e Master), conectando a própria loja online (Nuvemshop, Shopify e outras): os produtos entram sozinhos e a loja escolhe quais mostrar. Só participam lojas com loja online. ${ORG.contato ? 'Para entrar na lista de espera, fale com ' + esc(ORG.contato) + '.' : 'O contato para as lojas será divulgado aqui no lançamento.'}</p>
      <div class="acoes"><a class="btn sec" href="#/eventos">Ver próximos jogos</a><a class="btn sec" href="#/guia">Guia do iniciante</a></div></div>`;
}

/* ---------------- Integração automática (Nuvemshop, Shopify, …) ---------------- */
const PLATAFORMAS_LOJA = [
  { k: 'nuvemshop', rot: 'Nuvemshop', pronta: true },
  { k: 'shopify', rot: 'Shopify', pronta: true, pedeLoja: true },
  { k: 'mercadolivre', rot: 'Mercado Livre', pronta: false },
  { k: 'shopee', rot: 'Shopee', pronta: false },
];
async function chamarIntegracoes(corpo) {
  const { data: s } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/integracoes`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.session?.access_token}`, apikey: SUPABASE_KEY }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || 'Não foi possível falar com o servidor.');
  return j;
}
async function blocoIntegracoes(parceiroId) {
  const box = $('#integracoes-loja'); if (!box) return;
  const [ints, meses] = await Promise.all([
    q(sb.from('lojas_integracoes').select('*').eq('parceiro_id', parceiroId)).catch(() => []),
    q(sb.from('vendas_rastreadas_mes').select('*').eq('parceiro_id', parceiroId).order('mes', { ascending: false }).limit(12)).catch(() => []),
  ]);
  const de = (k) => ints.find((i) => i.plataforma === k);
  const st = { ativa: '<span class="chip ok">Conectada</span>', pendente: '<span class="chip alerta">Aguardando autorização</span>', erro: '<span class="chip vermelho">Com erro</span>', desligada: '<span class="chip cinza">Desligada</span>' };
  box.innerHTML = `<h2>Integração automática com a sua loja</h2>
    <p>Conecte a sua loja uma vez: os produtos entram na vitrine sozinhos e ficam com preço e estoque atualizados. Quem compra paga direto para você, na sua loja. As vendas que saíram da Airsoft Base Brasil são reconhecidas automaticamente.</p>
    <div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Plataforma</th><th>Situação</th><th>Produtos</th><th>Última atualização</th><th></th></tr></thead><tbody>
    ${PLATAFORMAS_LOJA.map((p) => { const i = de(p.k); return `<tr><td data-rot="Plataforma"><b>${p.rot}</b></td>
      <td data-rot="Situação">${p.pronta ? (i ? st[i.status] : '<span class="chip cinza">Não conectada</span>') : '<span class="chip alerta">EM BREVE</span>'}${i?.ultimo_erro ? `<br><small class="vazio">${esc(i.ultimo_erro)}</small>` : ''}</td>
      <td data-rot="Produtos">${i?.produtos_importados ?? '—'}</td><td data-rot="Atualização">${i?.ultima_sinc ? dataBR(i.ultima_sinc) : '—'}</td>
      <td>${!p.pronta ? '' : i?.status === 'ativa' ? `<button class="btn sec mini" type="button" data-sinc="${p.k}">Atualizar agora</button> <button class="btn sec mini" type="button" data-desligar="${p.k}">Desligar</button>`
        : `${p.pedeLoja ? `<input class="mini" data-loja-de="${p.k}" placeholder="sualoja.myshopify.com" autocapitalize="none">` : ''}<button class="btn mini" type="button" data-conectar="${p.k}">Conectar</button>`}</td></tr>`; }).join('')}
    </tbody></table></div>
    <h3>Vendas reconhecidas automaticamente</h3>
    ${meses.length ? `<div class="tabela-box"><table><thead><tr><th>Mês</th><th>Pedidos</th><th>Valor</th><th>Comissão</th><th>Cancelados</th></tr></thead><tbody>
      ${meses.map((m) => `<tr><td>${mesLoja(m.mes)}</td><td>${m.pedidos}</td><td>${brl(m.valor_centavos)}</td><td>${brl(m.comissao_centavos)}</td><td>${m.cancelados}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="vazio">Ainda não há vendas reconhecidas. Elas aparecem aqui assim que um pedido vindo da vitrine for pago na sua loja.</p>'}`;
  $$('[data-conectar]', box).forEach((b) => b.addEventListener('click', async () => {
    const k = b.dataset.conectar, loja = $(`[data-loja-de="${k}"]`, box)?.value.trim().toLowerCase();
    b.disabled = true;
    try { const r = await chamarIntegracoes({ acao: 'conectar', parceiro: parceiroId, plataforma: k, loja }); location.href = r.url; }
    catch (e) { b.disabled = false; falha(e); }
  }));
  $$('[data-sinc]', box).forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; b.textContent = 'Atualizando…';
    try { const r = await chamarIntegracoes({ acao: 'sincronizar', parceiro: parceiroId, plataforma: b.dataset.sinc }); aviso(`${r.produtos} produtos atualizados.`); rotear(); }
    catch (e) { b.disabled = false; b.textContent = 'Atualizar agora'; falha(e); }
  }));
  $$('[data-desligar]', box).forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: desligar'; return; }
    try { await q(sb.rpc('desligar_integracao', { p_parceiro: parceiroId, p_plataforma: b.dataset.desligar })); aviso('Integração desligada.'); rotear(); } catch (e) { falha(e); }
  }));
}

/* ---------------- Admin Master: financeiro das lojas (pacote + comissão) ---------------- */
const FORMAS_PG = { pix: 'Pix', transferencia: 'Transferência', boleto: 'Boleto', cartao: 'Cartão', dinheiro: 'Dinheiro', outro: 'Outro' };
const situacaoFatura = (f, hoje) => (f.cancelada ? '<span class="chip cinza">Cancelada</span>' : f.pago_em ? `<span class="chip ok">Recebida em ${diaBR(f.pago_em)}</span>`
  : f.vencimento < hoje ? '<span class="chip vermelho">Em atraso</span>' : '<span class="chip alerta">A receber</span>');

async function lojasFinanceiro() {
  if (!ehAdmin()) return negado('Só o Admin Master vê o financeiro das lojas.');
  const hoje = hojeISO(), mesAtual = hoje.slice(0, 7);
  const mesSel = sessionStorage.getItem('lf-mes') || mesAtual;
  const [faturas, lojasA, planos] = await Promise.all([
    q(sb.from('loja_faturas').select('*').order('mes', { ascending: false }).limit(1000)),
    q(sb.from('parceiros').select('id, nome, plano, ativo').eq('tipo', 'loja').order('nome')),
    q(sb.from('loja_planos').select('codigo, nome')),
  ]);
  const nomeLoja = (id) => lojasA.find((l) => l.id === id)?.nome || '—', nomePlano = (c) => planos.find((p) => p.codigo === c)?.nome || 'Sem pacote';
  const doMes = faturas.filter((f) => f.mes.slice(0, 7) === mesSel && !f.cancelada);
  const soma = (l, k) => l.reduce((s, f) => s + Number(f[k]), 0);
  const abertas = faturas.filter((f) => !f.pago_em && !f.cancelada);
  const stat = (v, r) => `<div class="stat"><b>${v}</b><span>${r}</span></div>`;
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Financeiro das lojas</h1>
    <p class="sub">A mensalidade do pacote é cobrada sozinha pela assinatura (Pix Automático, cartão recorrente ou boleto). Aqui fica só a <b>comissão</b> sobre as vendas que vieram da plataforma: um boleto separado, e só para a loja que vendeu no mês.</p>
    <div class="caixa busca"><div class="campos-form"><label>Mês<input type="month" id="lf-mes" value="${mesSel}"></label></div>
      <div class="acoes"><button class="btn" type="button" id="lf-gerar">1. Calcular comissões de ${mesSel.slice(5)}/${mesSel.slice(0, 4)}</button> <button class="btn" type="button" id="lf-boletos">2. Enviar boletos das comissões</button></div>
      <p class="vazio">Comissão já paga não muda. O boleto vai por e-mail e WhatsApp pelo Asaas, só da comissão. Loja sem venda no mês não recebe nada.</p></div>
    <div class="stats">${stat(brl(soma(doMes, 'vendas_centavos')), 'Vendas vindas da plataforma')}
      ${stat(brl(soma(doMes, 'comissao_centavos')), 'Comissão do mês')}${stat(brl(soma(doMes, 'total_centavos')), 'Total do mês')}
      ${stat(brl(soma(doMes.filter((f) => f.pago_em), 'total_centavos')), 'Recebido do mês')}${stat(brl(soma(abertas, 'total_centavos')), `A receber (todos os meses)${abertas.filter((f) => f.vencimento < hoje).length ? ` · ${abertas.filter((f) => f.vencimento < hoje).length} em atraso` : ''}`)}</div>
    <div class="caixa"><h2>Comissões de ${mesSel.slice(5)}/${mesSel.slice(0, 4)}</h2>
      ${doMes.length ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Loja</th><th>Pacote</th><th>Vendas</th><th>Comissão</th><th>Total</th><th>Vencimento</th><th>Situação</th><th></th></tr></thead><tbody>
        ${doMes.map((f) => `<tr><td data-rot="Loja"><b>${esc(nomeLoja(f.parceiro_id))}</b></td><td data-rot="Pacote">${esc(nomePlano(f.plano))}</td>
          <td data-rot="Vendas">${brl(f.vendas_centavos)}<br><small class="vazio">${f.pedidos} ${f.pedidos === 1 ? 'pedido' : 'pedidos'}</small></td><td data-rot="Comissão">${brl(f.comissao_centavos)}</td><td data-rot="Total"><b>${brl(f.total_centavos)}</b></td>
          <td data-rot="Vencimento">${diaBR(f.vencimento)}</td><td data-rot="Situação">${situacaoFatura(f, hoje)}</td>
          <td>${f.pago_em ? `<button class="btn sec mini" type="button" data-lf-desfazer="${f.id}">Desfazer</button>` : `<button class="btn mini" type="button" data-lf-asaas="${f.id}">Cobrar pelo Asaas</button> <select class="mini" data-lf-forma="${f.id}">${Object.entries(FORMAS_PG).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select> <button class="btn mini" type="button" data-lf-receber="${f.id}">Recebido</button> <button class="btn sec mini" type="button" data-lf-cancelar="${f.id}">Cancelar</button>`}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="vazio">Nenhuma cobrança neste mês. Clique em "Gerar / atualizar cobranças".</p>'}</div>
    <div class="caixa"><h2>Em aberto de outros meses</h2>
      ${abertas.filter((f) => f.mes.slice(0, 7) !== mesSel).length ? `<div class="tabela-box"><table><thead><tr><th>Mês</th><th>Loja</th><th>Total</th><th>Vencimento</th><th>Situação</th></tr></thead><tbody>
        ${abertas.filter((f) => f.mes.slice(0, 7) !== mesSel).map((f) => `<tr><td>${f.mes.slice(5, 7)}/${f.mes.slice(0, 4)}</td><td>${esc(nomeLoja(f.parceiro_id))}</td><td>${brl(f.total_centavos)}</td><td>${diaBR(f.vencimento)}</td><td>${situacaoFatura(f, hoje)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nada em aberto.</p>'}</div>`;
  $$('[data-lf-asaas]').forEach((b) => b.addEventListener('click', () => { const f = faturas.find((x) => x.id === b.dataset.lfAsaas); cobrarAsaasDe('loja', f, nomeLoja(f.parceiro_id)); }));
  $('#lf-mes').addEventListener('change', () => { sessionStorage.setItem('lf-mes', $('#lf-mes').value || mesAtual); lojasFinanceiro(); });
  $('#lf-boletos').addEventListener('click', async (e) => {
    const bt = e.currentTarget; bt.disabled = true; bt.textContent = 'Enviando…';
    try {
      const r = await chamarAsaas({ acao: 'boletos_comissao', mes: mesSel });
      const partes = [`${r.enviados} ${r.enviados === 1 ? 'boleto enviado' : 'boletos enviados'}`];
      if (r.ja_tinham) partes.push(`${r.ja_tinham} já tinham boleto`);
      if (r.sem_pagador.length) partes.push(`sem dados de pagador: ${r.sem_pagador.join(', ')}`);
      if (r.erros.length) partes.push(`não enviados: ${r.erros.join('; ')}`);
      aviso(partes.join(' · ') + '.', r.erros.length > 0); lojasFinanceiro();
    } catch (err) { bt.disabled = false; bt.textContent = '2. Enviar boletos das comissões'; falha(err); }
  });
  $('#lf-gerar').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { const n = await q(sb.rpc('lojas_gerar_faturas', { p_mes: mesSel + '-01' })); aviso(`${n} ${n === 1 ? 'cobrança gerada ou atualizada' : 'cobranças geradas ou atualizadas'}.`); lojasFinanceiro(); } catch (err) { e.currentTarget.disabled = false; falha(err); }
  });
  $$('[data-lf-receber]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('loja_faturas').update({ pago_em: new Date().toISOString(), forma: $(`[data-lf-forma="${b.dataset.lfReceber}"]`).value }).eq('id', b.dataset.lfReceber)); aviso('Marcado como recebido.'); lojasFinanceiro(); } catch (err) { falha(err); }
  }));
  $$('[data-lf-desfazer]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: desfazer'; return; }
    try { await q(sb.from('loja_faturas').update({ pago_em: null, forma: null }).eq('id', b.dataset.lfDesfazer)); aviso('Recebimento desfeito.'); lojasFinanceiro(); } catch (err) { falha(err); }
  }));
  $$('[data-lf-cancelar]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: cancelar'; return; }
    try { await q(sb.from('loja_faturas').update({ cancelada: true }).eq('id', b.dataset.lfCancelar)); aviso('Cobrança cancelada.'); lojasFinanceiro(); } catch (err) { falha(err); }
  }));
}

// Minha loja: cobranças da loja (só leitura)
async function blocoCobrancasLoja(parceiroId) {
  const box = $('#cobrancas-loja'); if (!box) return;
  const fs = await q(sb.from('loja_faturas').select('*').eq('parceiro_id', parceiroId).eq('cancelada', false).order('mes', { ascending: false }).limit(12)).catch(() => []);
  const hoje = hojeISO();
  box.innerHTML = `<h2>Comissões sobre vendas</h2><p class="vazio">A mensalidade do pacote é cobrada à parte, pela forma que você escolheu na assinatura. Aqui aparece só a comissão das vendas que vieram da plataforma, com boleto próprio. Mês sem venda não tem cobrança.</p>
    ${fs.length ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Mês</th><th>Vendas</th><th>Comissão</th><th>Vencimento</th><th>Situação</th></tr></thead><tbody>
    ${fs.map((f) => `<tr><td data-rot="Mês">${mesLoja(f.mes)}</td><td data-rot="Vendas">${brl(f.vendas_centavos)}</td><td data-rot="Comissão"><b>${brl(f.comissao_centavos)}</b></td>
      <td data-rot="Vencimento">${diaBR(f.vencimento)}</td><td data-rot="Situação">${situacaoFatura(f, hoje)}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="vazio">Nenhuma comissão até agora.</p>'}`;
}
