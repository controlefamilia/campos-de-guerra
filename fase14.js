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
  if (!itens.length) { box.innerHTML = ''; return; }
  const cats = [...new Set(itens.map((p) => p.categoria).filter(Boolean))].sort();
  const lojasV = [...new Map(itens.map((p) => [p.parceiro_id, p.loja_nome])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  box.innerHTML = `<div class="linha"><div><p class="rotulo">// Vitrine</p><h2>Produtos das lojas parceiras</h2></div></div>
    <div class="caixa busca campos-form"><label>Buscar produto<input type="search" id="vt-busca" placeholder="Ex.: BB 0,25, máscara, M4"></label>
      ${cats.length > 1 ? `<label>Categoria<select id="vt-cat"><option value="">Todas</option>${opcoes(cats)}</select></label>` : ''}
      ${lojasV.length > 1 ? `<label>Loja<select id="vt-loja"><option value="">Todas</option>${lojasV.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</select></label>` : ''}</div>
    <div id="vt-grade" class="grade produtos"></div>
    <p class="vazio">A compra é feita no site de cada loja. Os preços e o estoque são informados pela loja.</p>`;
  const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const vistos = new Set(JSON.parse(sessionStorage.getItem('vt-vistos') || '[]'));
  const desenhar = () => {
    const t = sem($('#vt-busca').value.trim()), cat = $('#vt-cat')?.value, loja = $('#vt-loja')?.value;
    const ver = itens.filter((p) => (!t || sem(p.nome + ' ' + (p.categoria || '') + ' ' + p.loja_nome).includes(t)) && (!cat || p.categoria === cat) && (!loja || p.parceiro_id === loja));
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
    q(sb.from('produtos').select('id, nome, ativo').eq('parceiro_id', parceiroId)),
    q(sb.from('produto_metricas').select('produto_id, vistas, cliques, produto:produtos!inner(parceiro_id)').eq('produto.parceiro_id', parceiroId).gte('dia', desde)),
    q(sb.from('loja_vendas_cupom').select('*').eq('parceiro_id', parceiroId).order('mes', { ascending: false })),
  ]);
  const por = new Map();
  for (const m of mets) { const r = por.get(m.produto_id) || { vistas: 0, cliques: 0 }; r.vistas += m.vistas; r.cliques += m.cliques; por.set(m.produto_id, r); }
  const linhas = prods.map((p) => ({ ...p, ...(por.get(p.id) || { vistas: 0, cliques: 0 }) })).sort((a, b) => b.cliques - a.cliques || b.vistas - a.vistas);
  const tv = linhas.reduce((s, l) => s + l.vistas, 0), tc = linhas.reduce((s, l) => s + l.cliques, 0);
  return { linhas, vendas, tv, tc, dias };
}
const comissaoDe = (vs) => vs.reduce((t, v) => t + Math.round(v.valor_centavos * (Number(v.comissao_pct) || 0) / 100), 0);
const taxa = (c, v) => (v ? (100 * c / v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—');
const htmlRelatorio = (r) => `<div class="stats"><div class="stat"><b>${r.tv}</b><span>Vistas na vitrine (${r.dias} dias)</span></div>
    <div class="stat"><b>${r.tc}</b><span>Cliques para a loja</span></div><div class="stat"><b>${taxa(r.tc, r.tv)}</b><span>Cliques por vista</span></div>
    <div class="stat"><b>${brl(r.vendas.reduce((s, v) => s + v.valor_centavos, 0))}</b><span>Vendas com o cupom (total informado)</span></div>
    <div class="stat"><b>${brl(comissaoDe(r.vendas))}</b><span>Comissão da plataforma sobre essas vendas</span></div></div>
  ${r.linhas.length ? `<div class="tabela-box"><table><thead><tr><th>Produto</th><th>Vistas</th><th>Cliques</th><th>Cliques por vista</th></tr></thead><tbody>
    ${r.linhas.map((l) => `<tr><td>${esc(l.nome)}${l.ativo ? '' : ' <span class="chip cinza">fora da vitrine</span>'}</td><td>${l.vistas}</td><td>${l.cliques}</td><td>${taxa(l.cliques, l.vistas)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum produto ainda.</p>'}`;
const mesLoja = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

/* ---------------- Minha loja (login da loja) ---------------- */

async function minhaLoja(idEscolhido) {
  if (!exigirLogin()) return;
  const lojasU = await q(sb.rpc('minhas_lojas'));
  if (!lojasU.length) return negado('Este login não está ligado a nenhuma loja parceira. Fale com a plataforma.');
  const l = lojasU.find((x) => x.id === idEscolhido) || lojasU[0];
  const produtosL = await q(sb.from('produtos').select('*').eq('parceiro_id', l.id).order('origem').order('ordem').order('created_at'));
  const ativos = produtosL.filter((p) => p.ativo).length, dest = produtosL.filter((p) => p.ativo && p.destaque).length;
  const vigente = l.plano && l.ativo && (!l.plano_ate || l.plano_ate >= new Date().toISOString().slice(0, 10));
  const rel = await relatorioLoja(l.id);
  const aviso0 = new URLSearchParams((location.hash.split('?')[1] || ''));
  if (aviso0.get('integracao')) { aviso(aviso0.get('msg') || '', aviso0.get('integracao') !== 'ok'); history.replaceState(null, '', location.pathname + '#/minha-loja' + (idEscolhido ? '/' + idEscolhido : '')); }
  app.innerHTML = `${lojasU.length > 1 ? `<div class="acoes">${lojasU.map((x) => `<a class="chip${x.id === l.id ? ' ok' : ''}" href="#/minha-loja/${x.id}">${esc(x.nome)}</a>`).join('')}</div>` : ''}
    <h1>${esc(l.nome)}</h1>
    <div class="caixa"><div class="linha"><h2>Pacote</h2>${vigente ? `<span class="chip ok">${esc(l.plano_nome)}</span>` : '<span class="chip vermelho">Sem pacote ativo</span>'}</div>
      ${vigente ? `<p><b>${ativos} de ${l.limite_produtos}</b> produtos na vitrine${l.destaques ? ` · <b>${dest} de ${l.destaques}</b> em destaque (aparecem primeiro)` : ''}${l.plano_ate ? ` · válido até ${diaBR(l.plano_ate)}` : ''}.</p>` : '<p>Os seus produtos não aparecem na vitrine. Fale com a plataforma para ativar ou renovar o pacote.</p>'}
      ${l.cupom ? `<p>Cupom da plataforma: <b>${esc(l.cupom)}</b>. Ele aparece embaixo dos seus produtos; informe abaixo as vendas feitas com ele.</p>` : ''}</div>
    <div class="caixa" id="integracoes-loja"><h2>Integração automática com a sua loja</h2><p class="vazio">Carregando…</p></div>
    <div class="caixa"><h2>Catálogo automático</h2>
      <p>Cole o endereço do catálogo de produtos da sua loja (o mesmo usado no Google Shopping, em XML). A Nuvemshop, a Tray, a Loja Integrada, a Shopify e o WooCommerce geram esse endereço. O site lê o catálogo todo dia de manhã e atualiza preço e estoque.</p>
      <form id="cat-form" class="campos-form"><label>Endereço do catálogo<input type="url" id="cat-url" value="${esc(l.catalogo_url || '')}" placeholder="https://sualoja.com.br/feed/google.xml"></label>
        <div class="acoes"><button class="btn sec" type="submit">Salvar endereço</button>${l.catalogo_url ? '<button class="btn" type="button" id="cat-agora">Atualizar agora</button>' : ''}</div></form>
      <p id="cat-status" class="vazio">${esc(l.catalogo_status || '')}${l.catalogo_atualizado_em ? ` · última leitura em ${dataBR(l.catalogo_atualizado_em)}` : ''}</p>
      <p class="vazio">Produtos do catálogo entram na vitrine na ordem do arquivo, até o limite do pacote, depois dos produtos cadastrados à mão.</p></div>
    <div class="caixa"><div class="linha"><h2>Produtos</h2><button class="btn mini" type="button" id="prod-novo">Cadastrar produto à mão</button></div>
      <div id="prod-form-box"></div>
      ${produtosL.length ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Produto</th><th>Origem</th><th>Preço</th><th>Na vitrine</th>${l.destaques ? '<th>Destaque</th>' : ''}<th></th></tr></thead><tbody>
        ${produtosL.map((p) => `<tr><td data-rot="Produto">${esc(p.nome)}${p.disponivel ? '' : ' <span class="chip cinza">indisponível</span>'}</td><td data-rot="Origem">${p.origem === 'catalogo' ? 'Catálogo' : 'À mão'}</td>
          <td data-rot="Preço">${precoProduto(p)}</td>
          <td data-rot="Na vitrine"><label class="inline"><input type="checkbox" data-ativo="${p.id}"${p.ativo ? ' checked' : ''}> ${p.ativo ? 'Sim' : 'Não'}</label></td>
          ${l.destaques ? `<td data-rot="Destaque"><label class="inline"><input type="checkbox" data-dest="${p.id}"${p.destaque ? ' checked' : ''}${p.ativo ? '' : ' disabled'}> ${p.destaque ? 'Sim' : 'Não'}</label></td>` : ''}
          <td>${p.origem === 'manual' ? `<button class="btn sec mini" type="button" data-editar="${p.id}">Editar</button> <button class="btn sec mini" type="button" data-apagar="${p.id}">Excluir</button>` : `<a class="btn sec mini" href="${esc(p.link)}" target="_blank" rel="noopener">Ver</a>`}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="vazio">Nenhum produto ainda. Cadastre à mão ou use o catálogo automático.</p>'}</div>
    <div class="caixa"><h2>Relatório dos últimos 30 dias</h2>${htmlRelatorio(rel)}</div>
    <div class="caixa"><h2>Vendas com o cupom</h2>
      <p>Informe, mês a mês, quantos pedidos e quanto foi vendido com o cupom ${l.cupom ? `<b>${esc(l.cupom)}</b>` : 'da plataforma'}. Os números aparecem para a plataforma no relatório.</p>
      <form id="cupom-form" class="campos-form"><label>Mês<input type="month" id="cp-mes" required value="${new Date().toISOString().slice(0, 7)}"></label>
        <label>Pedidos<input type="number" id="cp-pedidos" min="0" step="1" required></label><label>Valor vendido (R$)<input type="number" id="cp-valor" min="0" step="0.01" required></label>
        <button class="btn sec" type="submit">Salvar mês</button></form>
      ${rel.vendas.length ? `<div class="tabela-box"><table><thead><tr><th>Mês</th><th>Pedidos</th><th>Valor</th><th>Comissão</th></tr></thead><tbody>${rel.vendas.map((v) => `<tr><td>${mesLoja(v.mes)}</td><td>${v.pedidos}</td><td>${brl(v.valor_centavos)}</td><td>${brl(comissaoDe([v]))} (${Number(v.comissao_pct || 0).toLocaleString('pt-BR')}%)</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;

  const formProduto = (p = {}) => {
    $('#prod-form-box').innerHTML = `<form id="prod-form" class="caixa campos-form"><h3>${p.id ? 'Editar produto' : 'Novo produto'}</h3>
      <label>Nome<input id="pf-nome" required maxlength="160" value="${esc(p.nome || '')}"></label>
      <label>Link do produto na sua loja<input type="url" id="pf-link" required placeholder="https://..." value="${esc(p.link || '')}"></label>
      <label>Preço (R$)<input type="number" id="pf-preco" min="0" step="0.01" value="${p.preco_centavos != null ? (p.preco_centavos / 100).toFixed(2) : ''}"></label>
      <label>Preço promocional (R$, opcional)<input type="number" id="pf-promo" min="0" step="0.01" value="${p.preco_promo_centavos != null ? (p.preco_promo_centavos / 100).toFixed(2) : ''}"></label>
      <label>Categoria<input id="pf-cat" maxlength="60" value="${esc(p.categoria || '')}" placeholder="Ex.: Réplicas, Proteção, BBs"></label>
      <label>Foto do produto<input type="file" id="pf-foto" accept="image/*"></label>
      <label>Descrição (opcional)<textarea id="pf-desc" maxlength="2000">${esc(p.descricao || '')}</textarea></label>
      <label class="inline"><input type="checkbox" id="pf-disp"${p.disponivel === false ? '' : ' checked'}> Disponível para compra</label>
      <div class="acoes"><button class="btn" type="submit">Salvar produto</button><button class="btn sec" type="button" id="pf-cancelar">Cancelar</button></div></form>`;
    $('#pf-cancelar').addEventListener('click', () => { $('#prod-form-box').innerHTML = ''; });
    $('#prod-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const reais = (v) => (v === '' ? null : Math.round(Number(v) * 100));
      try {
        const link = $('#pf-link').value.trim();
        if (!/^https:\/\//.test(link)) throw new Error('O link precisa começar com https://');
        let imagem_path = p.imagem_path || null;
        const arq = $('#pf-foto').files[0];
        if (arq) {
          const blob = await prepararImagem(arq, 1200, 'image/jpeg');
          const caminho = `lojas/${l.id}/${crypto.randomUUID()}.jpg`;
          const { error } = await sb.storage.from('midia').upload(caminho, blob, { contentType: 'image/jpeg' });
          if (error) throw error;
          if (imagem_path) sb.storage.from('midia').remove([imagem_path]).catch(() => {});
          imagem_path = caminho;
        }
        const dados = { nome: $('#pf-nome').value.trim(), link, preco_centavos: reais($('#pf-preco').value), preco_promo_centavos: reais($('#pf-promo').value),
          categoria: $('#pf-cat').value.trim() || null, descricao: $('#pf-desc').value.trim() || null, disponivel: $('#pf-disp').checked, imagem_path };
        if (dados.preco_promo_centavos != null && dados.preco_centavos != null && dados.preco_promo_centavos >= dados.preco_centavos) throw new Error('O preço promocional precisa ser menor que o preço normal.');
        if (p.id) await q(sb.from('produtos').update(dados).eq('id', p.id));
        else await q(sb.from('produtos').insert({ ...dados, parceiro_id: l.id, origem: 'manual' }));
        aviso('Produto salvo.'); minhaLoja(l.id);
      } catch (err) { falha(err); }
    });
    $('#pf-nome').focus();
  };
  $('#prod-novo').addEventListener('click', () => formProduto());
  $$('[data-editar]').forEach((b) => b.addEventListener('click', () => formProduto(produtosL.find((p) => p.id === b.dataset.editar))));
  $$('[data-apagar]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar exclusão'; return; }
    const p = produtosL.find((x) => x.id === b.dataset.apagar);
    try { await q(sb.from('produtos').delete().eq('id', p.id)); if (p.imagem_path) sb.storage.from('midia').remove([p.imagem_path]).catch(() => {}); aviso('Produto excluído.'); minhaLoja(l.id); } catch (err) { falha(err); }
  }));
  $$('[data-ativo]').forEach((c) => c.addEventListener('change', async () => {
    const p = produtosL.find((x) => x.id === c.dataset.ativo);
    try { await q(sb.from('produtos').update({ ativo: c.checked, ...(p.origem === 'catalogo' ? { oculto: !c.checked } : {}) }).eq('id', p.id)); minhaLoja(l.id); } catch (err) { c.checked = !c.checked; falha(err); }
  }));
  $$('[data-dest]').forEach((c) => c.addEventListener('change', async () => {
    try { await q(sb.from('produtos').update({ destaque: c.checked }).eq('id', c.dataset.dest)); minhaLoja(l.id); } catch (err) { c.checked = !c.checked; falha(err); }
  }));
  blocoIntegracoes(l.id).catch(() => {});
  $('#cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await q(sb.rpc('loja_definir_catalogo', { p_parceiro: l.id, p_url: $('#cat-url').value })); aviso('Endereço do catálogo salvo.'); minhaLoja(l.id); } catch (err) { falha(err); }
  });
  $('#cat-agora')?.addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true; $('#cat-status').textContent = 'Buscando o catálogo…';
    try {
      await q(sb.rpc('catalogo_atualizar', { p_parceiro: l.id }));
      let r = 'aguardando';
      for (let i = 0; i < 20 && r === 'aguardando'; i++) { await new Promise((ok) => setTimeout(ok, 2500)); r = await q(sb.rpc('catalogo_resultado', { p_parceiro: l.id })); }
      aviso(r === 'aguardando' ? 'O catálogo está demorando. O resultado aparece aqui em alguns minutos.' : r); minhaLoja(l.id);
    } catch (err) { b.disabled = false; falha(err); }
  });
  $('#cupom-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const mes = $('#cp-mes').value + '-01';
      await q(sb.from('loja_vendas_cupom').upsert({ parceiro_id: l.id, mes, pedidos: parseInt($('#cp-pedidos').value, 10), valor_centavos: Math.round(Number($('#cp-valor').value) * 100) }, { onConflict: 'parceiro_id,mes' }));
      aviso('Vendas do mês salvas.'); minhaLoja(l.id);
    } catch (err) { falha(err); }
  });
}

/* ---------------- Admin Master: vitrine e pacotes ---------------- */

async function vitrineAdmin() {
  if (!ehAdmin()) return negado('Só o Admin Master gerencia a vitrine.');
  const [planos, lojasA, vinc, prods, mets, vendas, rastreadas, integs] = await Promise.all([
    q(sb.from('loja_planos').select('*').order('ordem')),
    q(sb.from('parceiros').select('id, nome, ativo, plano, plano_ate, cupom, catalogo_url, catalogo_status').eq('tipo', 'loja').order('nome')),
    q(sb.from('parceiro_usuarios').select('parceiro_id, user_id, user:profiles!parceiro_usuarios_user_id_fkey(nome, email)')),
    q(sb.from('produtos').select('id, parceiro_id, ativo')),
    q(sb.from('produto_metricas').select('produto_id, vistas, cliques').gte('dia', new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10))),
    q(sb.from('loja_vendas_cupom').select('parceiro_id, valor_centavos, pedidos, comissao_pct')),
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
      const vd = vendas.filter((v) => v.parceiro_id === l.id);
      return `<details class="loja-admin"><summary><b>${esc(l.nome)}</b> · ${l.plano ? esc(planos.find((p) => p.codigo === l.plano)?.nome || l.plano) : 'sem pacote'} · ${ativosL} na vitrine · ${soma(l.id, 'cliques')} cliques em 30 dias${l.ativo ? '' : ' · <span class="chip cinza">inativa</span>'}</summary>
        <form class="campos-form" data-loja="${l.id}">
          <label>Pacote<select name="plano"><option value="">Sem pacote (fora da vitrine)</option>${planos.map((p) => `<option value="${p.codigo}"${p.codigo === l.plano ? ' selected' : ''}>${esc(p.nome)} · ${p.limite_produtos} produtos${p.destaques ? ' + ' + p.destaques + ' destaques' : ''}</option>`).join('')}</select></label>
          <label>Válido até (opcional)<input type="date" name="plano_ate" value="${l.plano_ate || ''}"></label>
          <label>Cupom da plataforma<input name="cupom" maxlength="30" value="${esc(l.cupom || '')}" placeholder="Ex.: BASE10" autocapitalize="characters"></label>
          <button class="btn sec" type="submit">Salvar</button></form>
        <p class="vazio">Catálogo: ${l.catalogo_url ? esc(l.catalogo_status || 'endereço cadastrado') : 'não cadastrado'}.</p>
        <div class="stats"><div class="stat"><b>${soma(l.id, 'vistas')}</b><span>Vistas (30 dias)</span></div><div class="stat"><b>${soma(l.id, 'cliques')}</b><span>Cliques (30 dias)</span></div>
          <div class="stat"><b>${brl(vd.reduce((s, v) => s + v.valor_centavos, 0))}</b><span>Vendas com cupom (informadas)</span></div>
          <div class="stat"><b>${brl(comissaoDe(vd))}</b><span>Comissão sobre as vendas</span></div>
          <div class="stat"><b>${brl(rastreadas.filter((m) => m.parceiro_id === l.id).reduce((a, m) => a + Number(m.valor_centavos), 0))}</b><span>Vendas rastreadas automaticamente</span></div>
          <div class="stat"><b>${brl(rastreadas.filter((m) => m.parceiro_id === l.id).reduce((a, m) => a + Number(m.comissao_centavos), 0))}</b><span>Comissão das vendas rastreadas</span></div></div>
        <p class="vazio">Integração: ${integs.filter((i) => i.parceiro_id === l.id).map((i) => `${esc(i.plataforma)} (${esc(i.status)})`).join(', ') || 'nenhuma conectada'}.</p>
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

const VITRINE_LIGADA = false;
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
      <p>As lojas vão poder colocar os produtos na vitrine em pacotes (Básico, Premium, Pro e Master), cadastrando à mão ou ligando o catálogo da própria loja. ${ORG.contato ? 'Para entrar na lista de espera, fale com ' + esc(ORG.contato) + '.' : 'O contato para as lojas será divulgado aqui no lançamento.'}</p>
      <div class="acoes"><a class="btn sec" href="#/eventos">Ver próximos eventos</a><a class="btn sec" href="#/guia">Guia do iniciante</a></div></div>`;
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
