/* Fase 6: patrocinadores e lojas parceiras, fidelidade com benefício garantido e avisos dentro do site. */

const TIPOS_AVISO = { pagamento: 'Pagamento', ingresso: 'Ingresso', vaga: 'Lista de espera', convite: 'Convite', resultado: 'Resultado', patente: 'Patente', conquista: 'Conquista', beneficio: 'Benefício', evento: 'Novo evento', sistema: 'Aviso' };
const AVISOS_OPCIONAIS = { evento: 'Novos eventos nos meus campos favoritos', conquista: 'Conquistas', patente: 'Mudança de patente', beneficio: 'Benefícios de fidelidade' };
const hostDe = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// Contagem agregada: quantas vezes o parceiro apareceu e quantos cliques recebeu, sem registrar quem foi
const medirParceiros = (ids, local, clique = false) => { if (ids.length) sb.rpc('registrar_parceiro', { p_ids: ids, p_local: local, p_clique: clique }).then(() => {}, () => {}); };
const ligarCliquesParceiros = (raiz, local) => $$('[data-parceiro]', raiz).forEach((a) => a.addEventListener('click', () => medirParceiros([a.dataset.parceiro], local, true)));

// Faixa de patrocinadores: logo clicável que leva ao site do patrocinador, sempre marcada como patrocínio
async function faixaParceiros(local, temporadaId = null, seletor = null) {
  const lista = await q(sb.rpc('parceiros_ativos', { p_tipo: 'patrocinador', p_temporada: temporadaId }));
  const alvo = seletor ? $(seletor) : null;
  if (seletor && !alvo) return;
  const html = lista.length ? `<div class="caixa patrocinio"><span class="chip cinza">Patrocinado</span><h2>${temporadaId ? 'Patrocinadores da temporada' : 'Patrocinadores'}</h2>
    <div class="faixa-logos">${lista.map((p) => `<a href="${esc(p.site_url)}" target="_blank" rel="sponsored noopener" data-parceiro="${p.id}" title="${esc(p.nome)}: abrir o site">
      ${p.logo_path ? `<img src="${esc(urlMidia(p.logo_path))}" alt="${esc(p.nome)}" loading="lazy">` : `<b>${esc(p.nome)}</b>`}<span>${esc(hostDe(p.site_url))}</span></a>`).join('')}</div></div>` : '';
  if (local === 'home' && !/^(#\/?)?$/.test(location.hash)) return;
  if (alvo) alvo.innerHTML = html; else if (html) app.insertAdjacentHTML('beforeend', `<div data-faixa="${local}">${html}</div>`);
  if (!lista.length) return;
  medirParceiros(lista.map((p) => p.id), local);
  ligarCliquesParceiros(alvo || $(`[data-faixa="${local}"]`), local);
}

async function lojas() {
  const lista = await q(sb.rpc('parceiros_ativos', { p_tipo: 'loja', p_temporada: null }));
  const ufs = [...new Set(lista.map((l) => l.uf).filter(Boolean))].sort(), cats = [...new Set(lista.map((l) => l.categoria).filter(Boolean))].sort();
  app.innerHTML = `${capaPagina('lojas', 'Parceiros', 'Lojas parceiras', 'Lojas e marcas de airsoft que apoiam o Airsoft Base Brasil. Este é um espaço de divulgação: a compra é feita direto no site de cada loja.')}
    ${lista.length > 3 ? `<div class="caixa"><div class="campos-form"><label>Estado<select id="lj-uf"><option value="">Todos</option>${opcoes(ufs)}</select></label><label>Categoria<select id="lj-cat"><option value="">Todas</option>${opcoes(cats)}</select></label></div></div>` : ''}
    <div id="vitrine"></div>
    <div><p class="rotulo">// Parceiros</p><h2>Lojas parceiras</h2></div>
    <div id="lj-lista" class="grade lojas"></div>
    <div class="caixa"><h2>Quer divulgar sua loja aqui?</h2><p>O espaço de divulgação é contratado com a plataforma.${ORG.contato ? ' Fale com ' + esc(ORG.contato) + '.' : ' O contato comercial será publicado aqui em breve.'}</p></div>`;
  const desenhar = () => {
    const uf = $('#lj-uf')?.value, cat = $('#lj-cat')?.value;
    const ver = lista.filter((l) => (!uf || l.uf === uf) && (!cat || l.categoria === cat));
    $('#lj-lista').innerHTML = ver.map((l) => `<article class="cartao loja">${l.banner_path ? `<img class="capa" src="${esc(urlMidia(l.banner_path))}" alt="" loading="lazy">` : ''}
      <div class="loja-topo">${l.logo_path ? `<img class="logo-loja" src="${esc(urlMidia(l.logo_path))}" alt="Logo de ${esc(l.nome)}" loading="lazy">` : ''}<div><h3>${esc(l.nome)}</h3>
        <div class="meta">${l.categoria ? `<span>${esc(l.categoria)}</span>` : ''}${l.cidade || l.uf ? `<span>${esc(localTxt(l.cidade, l.uf))}</span>` : ''}</div></div></div>
      ${l.descricao ? `<p>${esc(l.descricao)}</p>` : ''}
      <a class="btn" href="${esc(l.site_url)}" target="_blank" rel="sponsored noopener" data-parceiro="${l.id}">Acessar site</a><span class="vazio">${esc(hostDe(l.site_url))} · parceiro divulgado</span></article>`).join('')
      || '<p class="vazio">Nenhuma loja parceira cadastrada ainda.</p>';
    ligarCliquesParceiros($('#lj-lista'), 'lojas');
  };
  desenhar();
  $('#lj-uf')?.addEventListener('change', desenhar); $('#lj-cat')?.addEventListener('change', desenhar);
  medirParceiros(lista.map((l) => l.id), 'lojas');
  vitrineProdutos('#vitrine').catch(() => {});
}

/* ---------------- Fidelidade ---------------- */

const cartaoCampanha = (c) => { const pct = c.progresso == null ? 0 : Math.min(100, Math.round((c.progresso / c.meta) * 100)), atingiu = c.progresso != null && c.progresso >= c.meta;
  return `<div class="caixa"><div class="linha"><h2>${esc(c.nome)}</h2><span class="chip ${c.status === 'ativa' ? 'ok' : 'cinza'}">${c.status === 'ativa' ? 'Em andamento' : 'Encerrada'}</span></div>
    <div class="meta"><span>${c.campo ? esc(c.campo) : 'Todos os campos'}</span><span>${diaBR(c.inicio)} a ${diaBR(c.fim)}</span>${c.parceiro ? `<span>Apoio: ${esc(c.parceiro)}</span>` : ''}${c.restam != null ? `<span>${c.restam} benefícios disponíveis</span>` : ''}</div>
    <p><b>Meta:</b> ${c.meta} ${c.meta === 1 ? 'jogo' : 'jogos'} com presença registrada na portaria. <b>Benefício garantido:</b> ${esc(c.beneficio)}.</p>
    ${c.regras ? `<details><summary>Regras e condições</summary><p class="regras">${esc(c.regras)}</p></details>` : ''}
    ${c.progresso == null ? '<a class="btn sec mini" href="#/entrar">Entrar para acompanhar meu progresso</a>' : `<div class="barra-xp" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso na campanha"><i style="width:${pct}%"></i></div>
      <p class="vazio">${c.progresso} de ${c.meta}. Conta um jogo por evento, com a sua presença; ingressos comprados para outras pessoas não somam.</p>
      ${c.resgate ? `<p><span class="chip ${c.resgate.status === 'entregue' ? 'ok' : c.resgate.status === 'cancelado' ? 'vermelho' : 'alerta'}">${c.resgate.status === 'entregue' ? 'Benefício entregue' : c.resgate.status === 'cancelado' ? 'Pedido cancelado' : 'Benefício pedido'}</span> Código: <code>${esc(c.resgate.codigo)}</code>. Mostre este código na portaria do campo.</p>`
        : atingiu && c.status === 'ativa' ? `<button class="btn" type="button" data-resgatar="${c.id}">Pedir meu benefício</button>` : ''}`}</div>`; };

async function beneficios() {
  if (!exigirLogin()) return;
  const lista = await q(sb.rpc('campanhas_ativas', { p_campo: null }));
  app.innerHTML = `${capaPagina('beneficios', 'Só para operadores', 'Benefícios e pontos', 'Junte pontos a cada jogo e troque por produtos. As campanhas de fidelidade dos campos ficam logo abaixo.')}
    <div id="loja-pontos"><p class="carregando">Carregando seus pontos…</p></div>
    <div><p class="rotulo">// Fidelidade dos campos</p><h2>Campanhas por presença</h2></div>
    ${lista.map(cartaoCampanha).join('') || '<div class="caixa"><p class="vazio">Nenhuma campanha em andamento.</p></div>'}`;
  lojaDePontos().catch((e) => { const a = $('#loja-pontos'); if (a) a.innerHTML = '<div class="caixa"><p class="vazio">Não foi possível carregar a loja de pontos agora.</p></div>'; });
  $$('[data-resgatar]').forEach((b) => b.addEventListener('click', async () => { try { const cod = await q(sb.rpc('resgatar_beneficio', { p_campanha: b.dataset.resgatar })); aviso('Benefício pedido. Código ' + cod + '.'); rotear(); } catch (err) { falha(err); } }));
}
async function campanhasDoCampo(id) {
  const lista = (await q(sb.rpc('campanhas_ativas', { p_campo: id }))).filter((c) => c.status === 'ativa');
  if (lista.length && location.hash.includes(id)) app.insertAdjacentHTML('beforeend', `<h2>Fidelidade neste campo</h2>${lista.map(cartaoCampanha).join('')}<a class="btn sec mini" href="#/beneficios">Ver todos os benefícios</a>`);
}

// Painel: campanhas de um campo (gerente com a permissão) ou da plataforma (Admin Master, campoId nulo)
async function campanhasPainel(seletor, campoId) {
  const alvo = $(seletor); if (!alvo) return;
  let cons = sb.from('campanhas').select('*').order('created_at', { ascending: false });
  cons = campoId ? cons.eq('campo_id', campoId) : cons.is('campo_id', null);
  const lista = await q(cons);
  const resg = Object.fromEntries(await Promise.all(lista.map(async (c) => [c.id, await q(sb.rpc('resgates_da_campanha', { p_campanha: c.id }))])));
  alvo.innerHTML = `<div class="caixa"><h2>Fidelidade${campoId ? '' : ' da plataforma'}</h2><p class="sub">Benefício garantido a quem cumpre a meta de presenças no período. Sorteios, roletas e vale-brindes estão bloqueados: no Brasil eles dependem de autorização prévia e só entram com parecer jurídico.</p>
    ${lista.map((c) => `<div class="item-linha"><div><b>${esc(c.nome)}</b> <span class="chip ${c.status === 'ativa' ? 'ok' : c.status === 'rascunho' ? 'alerta' : 'cinza'}">${c.status}</span>
      <p class="vazio">${c.meta_jogos} jogos entre ${diaBR(c.inicio)} e ${diaBR(c.fim)} · ${esc(c.beneficio)}${c.estoque != null ? ' · estoque ' + c.estoque : ''}</p>
      ${resg[c.id].length ? resg[c.id].map((r) => `<p>${esc(r.nickname || r.nome || '')} <code>${esc(r.codigo)}</code> <span class="chip ${r.status === 'entregue' ? 'ok' : r.status === 'cancelado' ? 'cinza' : 'alerta'}">${r.status}</span>
        ${r.status === 'solicitado' ? `<button class="btn mini" type="button" data-entregar="${r.id}" data-ok="1">Marcar como entregue</button><button class="btn sec mini" type="button" data-entregar="${r.id}" data-ok="0">Cancelar pedido</button>` : ''}</p>`).join('') : '<p class="vazio">Nenhum benefício pedido.</p>'}</div>
      <div class="acoes">${c.status === 'rascunho' ? `<button class="btn mini" type="button" data-cp-st="${c.id}" data-para="ativa">Publicar</button>` : ''}${c.status === 'ativa' ? `<button class="btn sec mini" type="button" data-cp-st="${c.id}" data-para="encerrada">Encerrar</button>` : ''}</div></div>`).join('') || '<p class="vazio">Nenhuma campanha.</p>'}
    <form data-nova-campanha><h3>Nova campanha</h3><div class="campos-form">
      <label>Nome (ex.: Operação 90 Dias)<input data-k="nome" required minlength="3" maxlength="80"></label><label>Meta de jogos com presença<input type="number" data-k="meta_jogos" min="1" max="200" value="10" required></label>
      <label>Início<input type="date" data-k="inicio" required></label><label>Fim<input type="date" data-k="fim" required></label>
      <label>Benefício garantido (ex.: patch, ingresso, desconto)<input data-k="beneficio" required minlength="3" maxlength="200"></label><label>Quantidade disponível (vazio = sem limite)<input type="number" data-k="estoque" min="0"></label></div>
      <label>Regras e condições (prazo de retirada, o que não vale)<textarea data-k="regras" maxlength="2000"></textarea></label>
      <p class="vazio">Não use como benefício réplicas, munição ou qualquer item com restrição legal sem antes validar com um advogado.</p>
      <button class="btn sec" type="submit">Criar como rascunho</button></form></div>`;
  const de = () => campanhasPainel(seletor, campoId);
  $('[data-nova-campanha]', alvo).addEventListener('submit', async (ev) => {
    ev.preventDefault(); const v = Object.fromEntries($$('[data-k]', ev.target).map((i) => [i.dataset.k, i.value.trim()]));
    try { await q(sb.from('campanhas').insert({ campo_id: campoId, nome: v.nome, meta_jogos: parseInt(v.meta_jogos, 10), inicio: v.inicio, fim: v.fim, beneficio: v.beneficio, estoque: v.estoque === '' ? null : parseInt(v.estoque, 10), regras: v.regras || null })); aviso('Campanha criada como rascunho.'); de(); } catch (err) { falha(err); }
  });
  $$('[data-cp-st]', alvo).forEach((b) => b.addEventListener('click', async () => { try { await q(sb.from('campanhas').update({ status: b.dataset.para }).eq('id', b.dataset.cpSt)); de(); } catch (err) { falha(err); } }));
  $$('[data-entregar]', alvo).forEach((b) => b.addEventListener('click', async () => { try { await q(sb.rpc('entregar_beneficio', { p_resgate: b.dataset.entregar, p_entregue: b.dataset.ok === '1' })); de(); } catch (err) { falha(err); } }));
}

/* ---------------- Avisos ---------------- */

async function contarAvisos() {
  const elo = $('#nav a[href="#/avisos"]'); if (!elo || !user) return;
  const { count } = await sb.from('notificacoes').select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('lida_em', null);
  if (count && $('#nav a[href="#/avisos"]')) $('#nav a[href="#/avisos"]').innerHTML = `Avisos <span class="chip alerta">${count > 99 ? '99+' : count}</span>`;
}
async function avisos() {
  if (!exigirLogin()) return;
  const [lista, p] = await Promise.all([q(sb.from('notificacoes').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(60)), q(sb.from('profiles').select('avisos_desligados').eq('id', user.id).single())]);
  app.innerHTML = `${capaPagina('avisos', 'Central de avisos', 'Avisos', 'Vagas liberadas, resultados publicados, convites e recados dos campos.')}<div class="linha"><span></span>${lista.some((n) => !n.lida_em) ? '<button class="btn sec mini" type="button" id="av-ler">Marcar todos como lidos</button>' : ''}</div>
    <div class="caixa">${lista.length ? lista.map((n) => `<div class="item-linha${n.lida_em ? '' : ' nao-lido'}"><div><span class="chip ${n.lida_em ? 'cinza' : 'ok'}">${TIPOS_AVISO[n.tipo] || 'Aviso'}</span> <b>${esc(n.titulo)}</b>
      ${n.texto ? `<p>${esc(n.texto)}</p>` : ''}<p class="vazio">${dataBR(n.created_at)}</p></div><div class="acoes">${n.link ? `<a class="btn sec mini" href="${esc(n.link)}" data-abrir="${n.id}">Abrir</a>` : ''}</div></div>`).join('') : '<p class="vazio">Nenhum aviso por enquanto.</p>'}</div>
    <div class="caixa"><h2>O que você quer receber</h2>
      <form id="av-pref">${Object.entries(AVISOS_OPCIONAIS).map(([k, v]) => `<label class="inline"><input type="checkbox" data-av="${k}"${p.avisos_desligados.includes(k) ? '' : ' checked'}> ${v}</label>`).join('')}
        <p class="vazio">Pagamento, ingresso, vaga na lista de espera, convite e resultado são avisos necessários e não podem ser desligados. Hoje os avisos aparecem só aqui dentro do site; e-mail e notificação no celular ainda não estão ligados.</p>
        <button class="btn sec" type="submit">Salvar preferências</button></form></div>`;
  $('#av-ler')?.addEventListener('click', async () => { try { await q(sb.rpc('marcar_avisos_lidos', { p_id: null })); rotear(); } catch (err) { falha(err); } });
  $$('[data-abrir]').forEach((a) => a.addEventListener('click', () => { sb.rpc('marcar_avisos_lidos', { p_id: a.dataset.abrir }).then(() => {}, () => {}); }));
  $('#av-pref').addEventListener('submit', async (ev) => { ev.preventDefault(); try { await q(sb.rpc('salvar_preferencias_avisos', { p_desligados: $$('[data-av]').filter((c) => !c.checked).map((c) => c.dataset.av) })); aviso('Preferências salvas.'); } catch (err) { falha(err); } });
}

/* ---------------- Admin Master: patrocinadores, lojas e métricas ---------------- */

async function parceirosAdmin() {
  if (!ehAdmin()) return negado('Apenas o Admin Master gerencia patrocinadores e lojas parceiras.');
  const desde = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const [lista, met, temporadas] = await Promise.all([q(sb.from('parceiros').select('*').order('tipo').order('ordem').order('nome')), q(sb.from('parceiro_metricas').select('*').gte('dia', desde)), q(sb.from('temporadas').select('id, nome').neq('status', 'encerrada'))]);
  const soma = (id, k) => met.filter((m) => m.parceiro_id === id).reduce((s, m) => s + m[k], 0);
  const hoje = new Date().toISOString().slice(0, 10);
  const situacao = (p) => (!p.ativo ? ['Desligado', 'cinza'] : p.contrato_fim && p.contrato_fim < hoje ? ['Contrato vencido', 'vermelho'] : p.contrato_inicio && p.contrato_inicio > hoje ? ['Agendado', 'alerta'] : ['No ar', 'ok']);
  const form = (p = {}) => `<form class="parceiro-form" data-parceiro-form="${p.id || ''}"><div class="campos-form">
      <label>Nome<input data-k="nome" required minlength="2" maxlength="80" value="${esc(p.nome || '')}"></label>
      <label>Tipo<select data-k="tipo"><option value="loja"${p.tipo === 'loja' ? ' selected' : ''}>Loja parceira (aba Lojas)</option><option value="patrocinador"${p.tipo === 'patrocinador' ? ' selected' : ''}>Patrocinador (faixa de logos)</option></select></label>
      <label>Site (começando com https://)<input data-k="site_url" type="url" required pattern="https://.+" maxlength="300" value="${esc(p.site_url || '')}"></label>
      <label>Categoria (ex.: loja, fabricante, serviço)<input data-k="categoria" maxlength="60" value="${esc(p.categoria || '')}"></label>
      <label>Cidade<input data-k="cidade" maxlength="80" value="${esc(p.cidade || '')}"></label><label>UF<select data-k="uf"><option value="">—</option>${opcoes(UFS, p.uf)}</select></label>
      <label>Cota contratada (ex.: Ouro, Prata)<input data-k="cota" maxlength="40" value="${esc(p.cota || '')}"></label><label>Ordem de exibição<input data-k="ordem" type="number" step="1" value="${p.ordem ?? 0}"></label>
      <label>Início do contrato<input data-k="contrato_inicio" type="date" value="${p.contrato_inicio || ''}"></label><label>Fim do contrato<input data-k="contrato_fim" type="date" value="${p.contrato_fim || ''}"></label>
      <label>Temporada patrocinada (opcional)<select data-k="temporada_id"><option value="">Nenhuma</option>${temporadas.map((t) => `<option value="${t.id}"${t.id === p.temporada_id ? ' selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label></div>
      <label>Descrição pública (até 600 caracteres)<textarea data-k="descricao" maxlength="600">${esc(p.descricao || '')}</textarea></label>
      <label>Anotações internas (contrato, valor, contato; não aparecem no site)<textarea data-k="notas_internas" maxlength="2000">${esc(p.notas_internas || '')}</textarea></label>
      <label class="inline"><input type="checkbox" data-k="destaque"${p.destaque ? ' checked' : ''}> Destaque (aparece primeiro)</label>
      <label class="inline"><input type="checkbox" data-k="ativo"${p.ativo === false ? '' : ' checked'}> No ar</label>
      <button class="btn${p.id ? ' sec' : ''}" type="submit">${p.id ? 'Salvar' : 'Cadastrar parceiro'}</button></form>`;
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Patrocínio, lojas e fidelidade</h1>
    <div class="caixa"><h2>Espaços de divulgação</h2><p class="sub">Dois espaços vendáveis: a <b>faixa de patrocinadores</b> (home, Hall e temporadas) e a <b>aba Lojas parceiras</b> (logo, banner, descrição e botão para o site). Tudo aparece marcado como patrocínio, e patrocinador não altera ranking nem resultado. O relatório abaixo mostra só totais: nenhum dado de jogador vai para o parceiro.</p>
      <div class="tabela-box"><table><thead><tr><th>Parceiro</th><th>Tipo</th><th>Situação</th><th>Cota</th><th>Vistas (30 dias)</th><th>Cliques (30 dias)</th><th>Taxa de clique</th></tr></thead><tbody>
      ${lista.map((p) => { const i = soma(p.id, 'impressoes'), c = soma(p.id, 'cliques'), s = situacao(p); return `<tr><td><b>${esc(p.nome)}</b><br><span class="vazio">${esc(hostDe(p.site_url))}</span></td><td>${p.tipo === 'loja' ? 'Loja' : 'Patrocinador'}</td><td><span class="chip ${s[1]}">${s[0]}</span>${p.contrato_fim ? '<br><span class="vazio">até ' + diaBR(p.contrato_fim) + '</span>' : ''}</td><td>${esc(p.cota || '—')}</td><td>${i}</td><td>${c}</td><td>${i ? (c / i * 100).toFixed(1).replace('.', ',') + '%' : '—'}</td></tr>`; }).join('') || '<tr><td colspan="7" class="vazio">Nenhum parceiro cadastrado. Nenhum patrocinador é exibido até você cadastrar um.</td></tr>'}</tbody></table></div>
      <button class="btn sec mini" type="button" id="pc-csv">Exportar relatório (CSV)</button></div>
    <div class="caixa"><h2>Novo parceiro</h2>${form()}</div>
    ${lista.map((p) => `<div class="caixa"><details><summary><b>${esc(p.nome)}</b> · editar dados e imagens</summary>${form(p)}
      <div class="campos-form"><label>Logo (quadrada)<input type="file" data-pc-img="logo_path" data-id="${p.id}" data-atual="${esc(p.logo_path || '')}" accept="image/jpeg,image/png,image/webp"></label>
        <label>Banner (3:1)<input type="file" data-pc-img="banner_path" data-id="${p.id}" data-atual="${esc(p.banner_path || '')}" accept="image/jpeg,image/png,image/webp"></label></div>
      <div class="galeria">${p.logo_path ? `<figure><img src="${esc(urlMidia(p.logo_path))}" alt="Logo atual"><figcaption>Logo</figcaption></figure>` : ''}${p.banner_path ? `<figure><img src="${esc(urlMidia(p.banner_path))}" alt="Banner atual"><figcaption>Banner</figcaption></figure>` : ''}</div></details></div>`).join('')}
    <div id="fidelidade-plataforma"></div>`;
  $$('[data-parceiro-form]').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries($$('[data-k]', f).map((i) => [i.dataset.k, i.type === 'checkbox' ? i.checked : i.value.trim() === '' ? null : i.value.trim()]));
    d.ordem = parseInt(d.ordem || '0', 10);
    try { if (f.dataset.parceiroForm) await q(sb.from('parceiros').update(d).eq('id', f.dataset.parceiroForm)); else await q(sb.from('parceiros').insert(d)); aviso('Parceiro salvo.'); rotear(); } catch (err) { falha(err.message?.includes('site_url') ? new Error('O site precisa começar com https://') : err); }
  }));
  $$('[data-pc-img]').forEach((inp) => inp.addEventListener('change', async () => {
    const arq = inp.files[0]; if (!arq) return; aviso('Enviando imagem…');
    try { const logo = inp.dataset.pcImg === 'logo_path'; const p = await enviarMidia('parceiros/' + inp.dataset.id, arq, logo ? 600 : 1800, logo ? 'image/png' : 'image/jpeg'); await q(sb.from('parceiros').update({ [inp.dataset.pcImg]: p }).eq('id', inp.dataset.id)); apagarMidia(inp.dataset.atual); aviso('Imagem salva.'); rotear(); } catch (err) { falha(err); }
  }));
  $('#pc-csv').addEventListener('click', () => baixarCsv('parceiros-30-dias.csv', [['Parceiro', 'Tipo', 'Cota', 'Dia', 'Local', 'Vistas', 'Cliques'], ...met.map((m) => { const p = lista.find((x) => x.id === m.parceiro_id); return [p?.nome || '', p?.tipo || '', p?.cota || '', diaBR(m.dia), m.local, m.impressoes, m.cliques]; })]));
  campanhasPainel('#fidelidade-plataforma', null).catch(falha);
}
