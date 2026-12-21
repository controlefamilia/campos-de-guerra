/* Fase 9: área do Chefe (Admin Master). Contratos da plataforma com campos, lojas e patrocinadores, cortesia, cobranças e chamados de suporte. */

const TIPO_CONTRATO = { campo: 'Campo', loja: 'Loja', patrocinador: 'Patrocinador' };
const PERIODO_CONTRATO = { mensal: ['Mensal', 1], trimestral: ['Trimestral', 3], semestral: ['Semestral', 6], anual: ['Anual', 12], unico: ['Pagamento único', 0] };
// hojeISO() vem de financeiro.js
const somarMeses = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };
const emCortesia = (c) => !!c.cortesia_ate && c.cortesia_ate >= hojeISO();

async function plataforma() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Esta área é só do Admin Master.');
  const [contratos, cobrancas, listaCampos, parceiros, faturasLoja] = await Promise.all([
    q(sb.from('plataforma_contratos').select('*').order('created_at', { ascending: false })),
    q(sb.from('plataforma_cobrancas').select('*').eq('cancelada', false).order('vencimento', { ascending: false }).limit(500)),
    q(sb.from('campos').select('id, nome').order('nome')),
    q(sb.from('parceiros').select('id, nome, tipo').order('nome')),
    q(sb.from('loja_faturas').select('mes, total_centavos, pago_em, vencimento, cancelada').eq('cancelada', false)).catch(() => []),
  ]);
  const hoje = hojeISO(), mes = hoje.slice(0, 7);
  const ativos = contratos.filter((c) => c.status === 'ativo');
  const pagantes = ativos.filter((c) => !emCortesia(c) && PERIODO_CONTRATO[c.periodicidade][1]);
  const mensal = pagantes.reduce((t, c) => t + Math.round(c.valor_centavos / PERIODO_CONTRATO[c.periodicidade][1]), 0);
  const porTipo = (t) => pagantes.filter((c) => c.tipo === t).reduce((s, c) => s + Math.round(c.valor_centavos / PERIODO_CONTRATO[c.periodicidade][1]), 0);
  const recebidoMes = cobrancas.filter((x) => x.pago_em && x.pago_em.slice(0, 7) === mes).reduce((t, x) => t + x.valor_centavos, 0);
  const aReceber = cobrancas.filter((x) => !x.pago_em).reduce((t, x) => t + x.valor_centavos, 0);
  const atrasadas = cobrancas.filter((x) => !x.pago_em && x.vencimento < hoje).length;
  const cortesias = ativos.filter(emCortesia);
  const stat = (v, r) => `<div class="stat"><b>${v}</b><span>${r}</span></div>`;
  const situacao = (c) => (c.status !== 'ativo' ? `<span class="chip cinza">${c.status === 'suspenso' ? 'Suspenso' : 'Encerrado'}</span>` : emCortesia(c) ? `<span class="chip ok">Cortesia até ${diaBR(c.cortesia_ate)}</span>` : '<span class="chip">Ativo</span>');

  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Receita da plataforma</h1>
    <p class="sub">Quanto os campos, as lojas e os patrocinadores pagam para estar no Airsoft Base Brasil. Só o Admin Master vê esta tela; ela não tem relação com o financeiro de cada campo.</p>
    <div class="stats">${stat(brl(mensal), 'Receita mensal recorrente')}${stat(brl(porTipo('campo')), 'Campos, por mês')}${stat(brl(porTipo('loja')), 'Lojas, por mês')}${stat(brl(porTipo('patrocinador')), 'Patrocinadores, por mês')}
      ${stat(brl(recebidoMes), 'Recebido neste mês')}${stat(brl(aReceber), `A receber${atrasadas ? ` (${atrasadas} em atraso)` : ''}`)}${stat(cortesias.length, 'Cortesias ativas')}</div>
    <div class="caixa busca"><h2>Novo contrato</h2>
      <form id="pc-novo"><div class="campos-form">
        <label>Tipo<select id="pc-tipo">${Object.entries(TIPO_CONTRATO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label id="pc-campo-l">Campo<select id="pc-campo"><option value="">Escolha o campo</option>${listaCampos.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>
        <label id="pc-parc-l" hidden>Loja ou patrocinador<select id="pc-parc"><option value="">Escolha o parceiro</option>${parceiros.map((p) => `<option value="${p.id}" data-tipo="${p.tipo}">${esc(p.nome)}</option>`).join('')}</select></label>
        <label>Valor (R$)<input type="number" id="pc-valor" min="0" step="0.01" required value="0"></label>
        <label>Cobrança<select id="pc-per">${Object.entries(PERIODO_CONTRATO).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></label>
        <label>Início<input type="date" id="pc-inicio" required value="${hoje}"></label>
        <label>Cortesia (sem cobrança)<select id="pc-cort"><option value="">Sem cortesia</option><option value="1">1 mês</option><option value="3">3 meses</option><option value="6">6 meses</option><option value="12">1 ano</option><option value="data">Até uma data</option></select></label>
        <label id="pc-cort-data-l" hidden>Cortesia até<input type="date" id="pc-cort-data"></label></div>
        <label>Observação interna (opcional)<input id="pc-obs" maxlength="1000"></label>
        <button class="btn" type="submit">Criar contrato</button></form></div>
    <div class="caixa"><div class="linha"><h2>Contratos</h2><span class="vazio">${contratos.length} ${contratos.length === 1 ? 'contrato' : 'contratos'}</span></div>
      ${contratos.length ? `<div class="tabela-box"><table><thead><tr><th>Quem</th><th>Tipo</th><th>Valor</th><th>Situação</th><th>Último pagamento</th><th>Ações</th></tr></thead><tbody>${contratos.map((c) => {
        const pagas = cobrancas.filter((x) => x.contrato_id === c.id && x.pago_em).sort((a, b) => b.pago_em.localeCompare(a.pago_em));
        return `<tr><td><b>${esc(c.nome)}</b><br><span class="vazio">desde ${diaBR(c.inicio)}${c.observacao ? ' · ' + esc(c.observacao) : ''}</span></td><td>${TIPO_CONTRATO[c.tipo]}</td>
          <td>${brl(c.valor_centavos)}<br><span class="vazio">${PERIODO_CONTRATO[c.periodicidade][0]}</span></td><td>${situacao(c)}</td>
          <td>${pagas.length ? `${diaBR(pagas[0].pago_em)}<br><span class="vazio">${brl(pagas[0].valor_centavos)}</span>` : '<span class="vazio">Nenhum</span>'}</td>
          <td><div class="acoes"><button class="btn sec mini" type="button" data-pc-abrir="${c.id}">Gerenciar</button></div></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum contrato cadastrado. Crie o primeiro acima.</p>'}
      <div id="pc-editor"></div></div>`;

  const trocarTipo = () => { const campo = $('#pc-tipo').value === 'campo'; $('#pc-campo-l').hidden = !campo; $('#pc-parc-l').hidden = campo; };
  $('#pc-tipo').addEventListener('change', trocarTipo); trocarTipo();
  $('#pc-cort').addEventListener('change', () => { $('#pc-cort-data-l').hidden = $('#pc-cort').value !== 'data'; });
  const cortesiaDe = (sel, data, base) => (sel === 'data' ? (data || null) : sel ? somarMeses(base, +sel) : null);
  $('#pc-novo').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const tipo = $('#pc-tipo').value, campo = $('#pc-campo'), parc = $('#pc-parc');
    const alvo = tipo === 'campo' ? campo : parc;
    if (!alvo.value) return aviso(tipo === 'campo' ? 'Escolha o campo.' : 'Escolha o parceiro. Cadastre-o antes em Patrocínio, lojas e fidelidade.', true);
    const cort = cortesiaDe($('#pc-cort').value, $('#pc-cort-data').value, $('#pc-inicio').value);
    if ($('#pc-cort').value === 'data' && !cort) return aviso('Informe até quando vai a cortesia.', true);
    try {
      await q(sb.from('plataforma_contratos').insert({ tipo, campo_id: tipo === 'campo' ? alvo.value : null, parceiro_id: tipo === 'campo' ? null : alvo.value, nome: alvo.selectedOptions[0].textContent,
        valor_centavos: Math.round(parseFloat($('#pc-valor').value || '0') * 100), periodicidade: $('#pc-per').value, inicio: $('#pc-inicio').value, cortesia_ate: cort, observacao: $('#pc-obs').value.trim() || null }));
      aviso('Contrato criado.'); plataforma();
    } catch (e) { falha(e); }
  });

  $$('[data-pc-abrir]').forEach((b) => b.addEventListener('click', () => {
    const c = contratos.find((x) => x.id === b.dataset.pcAbrir), lista = cobrancas.filter((x) => x.contrato_id === c.id);
    $('#pc-editor').innerHTML = `<div class="caixa destaque"><h3>${esc(c.nome)} · ${TIPO_CONTRATO[c.tipo]}</h3>
      <div class="duas">
        <form id="pg-form"><p class="rotulo">// Registrar pagamento</p><div class="campos-form">
          <label>Mês de referência<input type="month" id="pg-mes" required value="${mes}"></label>
          <label>Valor (R$)<input type="number" id="pg-valor" min="0" step="0.01" required value="${(c.valor_centavos / 100).toFixed(2)}"></label>
          <label>Forma<select id="pg-forma"><option value="pix">Pix</option><option value="transferencia">Transferência</option><option value="boleto">Boleto</option><option value="cartao">Cartão</option><option value="dinheiro">Dinheiro</option><option value="outro">Outro</option></select></label>
          <label>Situação<select id="pg-sit"><option value="pago">Recebido</option><option value="aberto">Em aberto (a receber)</option></select></label></div>
          <button class="btn" type="submit">Lançar</button></form>
        <form id="ct-form"><p class="rotulo">// Ajustar contrato</p><div class="campos-form">
          <label>Valor (R$)<input type="number" id="ct-valor" min="0" step="0.01" required value="${(c.valor_centavos / 100).toFixed(2)}"></label>
          <label>Cobrança<select id="ct-per">${Object.entries(PERIODO_CONTRATO).map(([k, v]) => `<option value="${k}"${k === c.periodicidade ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></label>
          <label>Cortesia até (vazio = sem cortesia)<input type="date" id="ct-cort" value="${c.cortesia_ate || ''}"></label>
          <label>Situação<select id="ct-status">${[['ativo', 'Ativo'], ['suspenso', 'Suspenso'], ['encerrado', 'Encerrado']].map(([k, v]) => `<option value="${k}"${k === c.status ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>
          <div class="acoes"><button class="btn sec mini" type="button" data-cort="1">Cortesia +1 mês</button><button class="btn sec mini" type="button" data-cort="6">+6 meses</button><button class="btn sec mini" type="button" data-cort="12">+1 ano</button></div>
          <button class="btn sec" type="submit">Salvar ajustes</button></form></div>
      <h3>Histórico de cobranças</h3>${lista.length ? `<div class="tabela-box"><table><thead><tr><th>Referência</th><th>Vencimento</th><th>Valor</th><th>Situação</th><th></th></tr></thead><tbody>${lista.map((x) => `<tr><td>${x.competencia.slice(5, 7)}/${x.competencia.slice(0, 4)}</td><td>${diaBR(x.vencimento)}</td><td>${brl(x.valor_centavos)}</td>
        <td>${x.pago_em ? `<span class="chip ok">Recebido em ${diaBR(x.pago_em)}</span>` : x.vencimento < hoje ? '<span class="chip vermelho">Em atraso</span>' : '<span class="chip alerta">A receber</span>'}</td>
        <td>${x.pago_em ? '' : `<div class="acoes"><button class="btn mini" type="button" data-pg-asaas="${x.id}">Cobrar pelo Asaas</button><button class="btn sec mini" type="button" data-pg-receber="${x.id}">Marcar recebido</button></div>`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhuma cobrança lançada para este contrato.</p>'}</div>`;
    $('#pc-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $$('[data-cort]').forEach((x) => x.addEventListener('click', () => { const base = c.cortesia_ate && c.cortesia_ate > hoje ? c.cortesia_ate : hoje; $('#ct-cort').value = somarMeses(base, +x.dataset.cort); }));
    $('#pg-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const comp = $('#pg-mes').value + '-01', pago = $('#pg-sit').value === 'pago';
      try { await q(sb.from('plataforma_cobrancas').insert({ contrato_id: c.id, competencia: comp, vencimento: pago ? hoje : somarMeses(comp, 0).slice(0, 8) + '10', valor_centavos: Math.round(parseFloat($('#pg-valor').value || '0') * 100), pago_em: pago ? new Date().toISOString() : null, forma: pago ? $('#pg-forma').value : null }));
        aviso('Lançado.'); plataforma(); } catch (e) { aviso(/duplicate|unique/i.test(e.message || '') ? 'Já existe uma cobrança deste contrato para esse mês.' : (e.message || 'Não foi possível lançar.'), true); }
    });
    $('#ct-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try { await q(sb.from('plataforma_contratos').update({ valor_centavos: Math.round(parseFloat($('#ct-valor').value || '0') * 100), periodicidade: $('#ct-per').value, cortesia_ate: $('#ct-cort').value || null, status: $('#ct-status').value, fim: $('#ct-status').value === 'encerrado' ? hoje : null, updated_at: new Date().toISOString() }).eq('id', c.id));
        aviso('Contrato atualizado.'); plataforma(); } catch (e) { falha(e); }
    });
    $$('[data-pg-asaas]').forEach((x) => x.addEventListener('click', () => { const cob = lista.find((y) => y.id === x.dataset.pgAsaas);
      cobrarAsaasDe('plataforma', { ...cob, categoria: c.tipo === 'patrocinador' ? 'patrocinio' : c.tipo === 'loja' ? 'loja' : 'mensalidade', rotulo: c.tipo === 'patrocinador' ? 'Patrocínio' : 'Mensalidade' }, c.nome); }));
    $$('[data-pg-receber]').forEach((x) => x.addEventListener('click', async () => {
      try { await q(sb.from('plataforma_cobrancas').update({ pago_em: new Date().toISOString(), forma: 'pix' }).eq('id', x.dataset.pgReceber)); aviso('Marcado como recebido.'); plataforma(); } catch (e) { falha(e); }
    }));
  }));
}

/* ---------------- Chamados de suporte: qualquer login abre; o Admin Master responde ---------------- */
const CAT_CHAMADO = { problema: 'Problema', melhoria: 'Sugestão de melhoria', financeiro: 'Financeiro', duvida: 'Dúvida', outro: 'Outro' };
const STATUS_CHAMADO = { aberto: ['Aberto', 'alerta'], em_andamento: ['Em andamento', ''], resolvido: ['Resolvido', 'ok'], fechado: ['Fechado', 'cinza'] };
const PRIO_CHAMADO = { baixa: 'Baixa', media: 'Média', alta: 'Alta' };

async function chamados() {
  if (!exigirLogin()) return;
  const admin = podeSup('chamados');
  const lista = await q(sb.from('chamados').select('*, autor:profiles!chamados_aberto_por_fkey(nome, email), campo:campos(nome)').order('created_at', { ascending: false }).limit(200));
  const abertos = lista.filter((c) => c.status === 'aberto' || c.status === 'em_andamento').length;
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>${admin ? 'Chamados de suporte' : 'Suporte'}</h1>
    <p class="sub">${admin ? `Problemas, dúvidas e sugestões enviados por Comandos, colaboradores e jogadores. ${abertos} em aberto.` : 'Fale com a equipe do Airsoft Base Brasil: relate um problema, tire uma dúvida ou sugira uma melhoria.'}</p>
    ${admin ? '' : `<div class="caixa busca"><h2>Abrir chamado</h2><form id="ch-novo"><div class="campos-form">
      <label>Assunto<select id="ch-cat">${Object.entries(CAT_CHAMADO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Urgência<select id="ch-prio">${Object.entries(PRIO_CHAMADO).map(([k, v]) => `<option value="${k}"${k === 'media' ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>
      <label>Título<input id="ch-titulo" required minlength="3" maxlength="120" placeholder="Ex.: não consigo confirmar um pagamento"></label>
      <label>Descreva o que aconteceu<textarea id="ch-desc" required minlength="3" maxlength="4000"></textarea></label>
      <button class="btn" type="submit">Enviar chamado</button></form></div>`}
    <div class="caixa"><h2>${admin ? 'Todos os chamados' : 'Meus chamados'}</h2>
      ${lista.length ? lista.map((c) => `<div class="item-linha chamado"><div>
          <div class="acoes"><span class="chip ${STATUS_CHAMADO[c.status][1]}">${STATUS_CHAMADO[c.status][0]}</span><span class="chip cinza">${CAT_CHAMADO[c.categoria]}</span>${c.prioridade === 'alta' ? '<span class="chip vermelho">Urgente</span>' : ''}</div>
          <b>${esc(c.titulo)}</b><p class="regras">${esc(c.descricao)}</p>
          <p class="vazio">${admin ? `${esc(c.autor?.nome || '')} · ${esc(c.autor?.email || '')} · ` : ''}${dataBR(c.created_at)}</p>
          ${c.resposta ? `<div class="pix"><b>Resposta da plataforma</b><span>${esc(c.resposta)}</span><span class="vazio">${c.respondido_em ? dataBR(c.respondido_em) : ''}</span></div>` : ''}
          ${admin ? `<form class="campos-form" data-ch-resp="${c.id}"><label>Resposta<textarea maxlength="4000">${esc(c.resposta || '')}</textarea></label>
            <label>Situação<select>${Object.entries(STATUS_CHAMADO).map(([k, v]) => `<option value="${k}"${k === c.status ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></label><button class="btn sec" type="submit">Salvar</button></form>` : ''}</div></div>`).join('')
        : `<p class="vazio">${admin ? 'Nenhum chamado recebido.' : 'Você ainda não abriu nenhum chamado.'}</p>`}</div>`;
  $('#ch-novo')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await q(sb.from('chamados').insert({ categoria: $('#ch-cat').value, prioridade: $('#ch-prio').value, titulo: $('#ch-titulo').value.trim(), descricao: $('#ch-desc').value.trim() }));
      aviso('Chamado enviado. A resposta aparece aqui.'); chamados(); } catch (e) { falha(e); }
  });
  $$('[data-ch-resp]').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const resp = $('textarea', f).value.trim();
    try { await q(sb.from('chamados').update({ resposta: resp || null, status: $('select', f).value, respondido_em: resp ? new Date().toISOString() : null, respondido_por: resp ? user.id : null, updated_at: new Date().toISOString() }).eq('id', f.dataset.chResp));
      aviso('Chamado atualizado.'); chamados(); } catch (e) { falha(e); }
  }));
}

/* ---------------- Espaços de patrocínio durante a navegação ---------------- */
const POSICOES_ANUNCIO = { home_meio: 'Home, entre a agenda e os campos', eventos_topo: 'Jogos, abaixo da capa', campos_topo: 'Campos, abaixo da capa', evento_pagina: 'Página do jogo, abaixo da compra',
  hall_topo: 'Hall dos Operadores, abaixo da capa', central_topo: 'Central do Operador, abaixo da capa', rodape: 'Rodapé de todas as páginas do site', popup: 'Pop-up depois de um tempo navegando' };
const POPUP_SEGUNDOS = 45;

// Admin Master: define qual parceiro aparece em cada espaço. A imagem é o banner já cadastrado no parceiro.
async function anuncios() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Esta área é só do Admin Master.');
  const [lista, parceiros] = await Promise.all([q(sb.from('anuncios').select('*, parceiro:parceiros(nome, banner_path, logo_path, ativo)').order('created_at', { ascending: false })), q(sb.from('parceiros').select('id, nome, tipo, banner_path, ativo').order('nome'))]);
  const hoje = hojeISO();
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Espaços de patrocínio</h1>
    <p class="sub">Onde os patrocinadores aparecem enquanto as pessoas navegam. Cada espaço só é exibido quando há um parceiro ativo nele; sem parceiro, o site não mostra nada no lugar.</p>
    <div class="caixa"><h2>Os espaços do site</h2><div class="tabela-box"><table><thead><tr><th>Espaço</th><th>Em uso por</th></tr></thead><tbody>${Object.entries(POSICOES_ANUNCIO).map(([k, v]) => { const u = lista.filter((a) => a.posicao === k && a.ativo && a.inicio <= hoje && (!a.fim || a.fim >= hoje));
      return `<tr><td><b>${v}</b></td><td>${u.length ? u.map((a) => esc(a.parceiro?.nome || '')).join(', ') : '<span class="vazio">Livre</span>'}</td></tr>`; }).join('')}</tbody></table></div></div>
    <div class="caixa busca"><h2>Colocar um parceiro em um espaço</h2>
      ${parceiros.length ? `<form id="an-novo"><div class="campos-form">
        <label>Parceiro<select id="an-parc">${parceiros.map((p) => `<option value="${p.id}">${esc(p.nome)}${p.banner_path ? '' : ' (sem banner)'}${p.ativo ? '' : ' (desligado)'}</option>`).join('')}</select></label>
        <label>Espaço<select id="an-pos">${Object.entries(POSICOES_ANUNCIO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label>Chamada (opcional)<input id="an-titulo" maxlength="80" placeholder="Ex.: 10% para operadores do Airsoft Base Brasil"></label>
        <label>De<input type="date" id="an-ini" required value="${hoje}"></label><label>Até (vazio = sem data para sair)<input type="date" id="an-fim"></label>
        <label>Peso no rodízio (1 a 10)<input type="number" id="an-peso" min="1" max="10" value="1"></label></div>
        <button class="btn" type="submit">Ativar neste espaço</button></form>` : '<p class="vazio">Cadastre primeiro o parceiro em Patrocínio, lojas e fidelidade.</p>'}</div>
    <div class="caixa"><h2>Veiculações</h2>${lista.length ? `<div class="tabela-box"><table><thead><tr><th>Parceiro</th><th>Espaço</th><th>Período</th><th>Situação</th><th></th></tr></thead><tbody>${lista.map((a) => `<tr><td><b>${esc(a.parceiro?.nome || '')}</b>${a.titulo ? `<br><span class="vazio">${esc(a.titulo)}</span>` : ''}</td><td>${POSICOES_ANUNCIO[a.posicao]}</td>
      <td>${diaBR(a.inicio)}${a.fim ? ' a ' + diaBR(a.fim) : ' em diante'}</td><td>${!a.ativo ? '<span class="chip cinza">Desligado</span>' : a.fim && a.fim < hoje ? '<span class="chip cinza">Encerrado</span>' : a.inicio > hoje ? '<span class="chip alerta">Agendado</span>' : !a.parceiro?.ativo ? '<span class="chip alerta">Parceiro desligado</span>' : !(a.parceiro?.banner_path || a.parceiro?.logo_path) ? '<span class="chip alerta">Sem imagem</span>' : '<span class="chip ok">No ar</span>'}</td>
      <td><button class="btn sec mini" type="button" data-an-alternar="${a.id}" data-ativo="${a.ativo}">${a.ativo ? 'Desligar' : 'Religar'}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhuma veiculação criada.</p>'}</div>`;
  $('#an-novo')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await q(sb.from('anuncios').insert({ parceiro_id: $('#an-parc').value, posicao: $('#an-pos').value, titulo: $('#an-titulo').value.trim() || null, inicio: $('#an-ini').value, fim: $('#an-fim').value || null, peso: +$('#an-peso').value || 1 }));
      aviso('Veiculação criada.'); anuncios(); } catch (e) { falha(e); }
  });
  $$('[data-an-alternar]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('anuncios').update({ ativo: b.dataset.ativo !== 'true' }).eq('id', b.dataset.anAlternar)); anuncios(); } catch (e) { falha(e); }
  }));
}

// Site: encaixa o patrocinado da página atual, se houver. Sem parceiro no espaço, nada é exibido.
(() => {
  if (document.body.dataset.area && document.body.dataset.area !== 'site') return;
  let cache = null, quando = 0, fila = null, popupArmado = false;
  const carregar = async () => { if (!cache || Date.now() - quando > 5 * 60 * 1000) { const r = await sb.rpc('anuncios_ativos'); cache = r.error ? [] : (r.data || []); quando = Date.now(); } return cache; };
  const sortear = (lista) => { const total = lista.reduce((t, a) => t + a.peso, 0); let x = Math.random() * total; return lista.find((a) => (x -= a.peso) < 0) || lista[0]; };
  const registrar = (a, clique) => { sb.rpc('registrar_parceiro', { p_ids: [a.parceiro_id], p_local: 'anuncio:' + a.posicao, p_clique: clique }).then(() => {}, () => {}); };
  const cartao = (a, classe) => { const img = a.banner_path || a.logo_path; return `<a class="vaga-anuncio ${classe}${a.banner_path ? '' : ' so-logo'}" href="${esc(a.site_url)}" target="_blank" rel="sponsored noopener" data-anuncio="${a.id}">
    <span class="chip cinza">Patrocinado</span><img src="${esc(urlMidia(img))}" alt="${esc(a.nome)}" loading="lazy"><span class="vaga-texto"><b>${esc(a.titulo || a.nome)}</b><span>${esc(a.nome)} · abrir o site</span></span></a>`; };
  const rotaAtual = () => (hashAtual().slice(1) || '/');
  const POSICAO_DA_ROTA = [[/^\/?$/, 'home_meio'], [/^\/eventos$/, 'eventos_topo'], [/^\/campos$/, 'campos_topo'], [/^\/evento\//, 'evento_pagina'], [/^\/hall$/, 'hall_topo'], [/^\/operador$/, 'central_topo']];
  const SEM_ANUNCIO = /^\/(entrar|cadastro|recuperar|senha|ingressos|termos|uso|privacidade|cancelamento)/;
  const encaixar = async () => {
    const app = document.getElementById('app'); if (!app || app.querySelector('.carregando') || app.dataset.vagas === hashAtual()) return;
    const rota = rotaAtual(); if (SEM_ANUNCIO.test(rota)) return;
    const todos = await carregar(); if (!todos.length || rotaAtual() !== rota) return;
    app.dataset.vagas = hashAtual();
    const por = (pos) => todos.filter((a) => a.posicao === pos);
    const pos = (POSICAO_DA_ROTA.find(([re]) => re.test(rota)) || [])[1];
    const postos = [];
    if (pos && por(pos).length) {
      const a = sortear(por(pos)), html = cartao(a, 'faixa-vaga');
      const ancora = pos === 'home_meio' ? app.querySelector('.inicio .agenda-hero') : pos === 'evento_pagina' ? app.querySelector('.duas') : app.querySelector('.capa-pagina');
      if (ancora) { ancora.insertAdjacentHTML('afterend', pos === 'home_meio' ? `<section class="faixa">${html}</section>` : html); postos.push(a); }
    }
    if (por('rodape').length) { const a = sortear(por('rodape')); (app.querySelector('.inicio') ? app.querySelector('.inicio > .faixa:last-child') : app).insertAdjacentHTML('beforeend', cartao(a, 'faixa-vaga rodape-vaga')); postos.push(a); }
    postos.forEach((a) => registrar(a, false));
    app.querySelectorAll('[data-anuncio]').forEach((el) => el.addEventListener('click', () => { const a = todos.find((x) => x.id === el.dataset.anuncio); if (a) registrar(a, true); }));
    if (!popupArmado && por('popup').length) { popupArmado = true; setTimeout(() => abrirPopup(sortear(por('popup'))), POPUP_SEGUNDOS * 1000); }
  };
  const abrirPopup = (a) => {
    let visto = false; try { visto = sessionStorage.getItem('cb-popup') === '1'; } catch { /* sem armazenamento: mostra uma vez nesta página */ }
    if (visto || SEM_ANUNCIO.test(rotaAtual()) || document.querySelector('.popup-anuncio')) return;
    try { sessionStorage.setItem('cb-popup', '1'); } catch { /* segue */ }
    document.body.insertAdjacentHTML('beforeend', `<div class="popup-anuncio" role="dialog" aria-modal="true" aria-label="Patrocinado: ${esc(a.nome)}"><div class="popup-caixa"><button type="button" class="popup-fechar" aria-label="Fechar">×</button>${cartao(a, 'no-popup')}</div></div>`);
    const p = document.querySelector('.popup-anuncio'), fechar = () => p.remove();
    registrar(a, false);
    p.querySelector('.popup-fechar').addEventListener('click', fechar); p.querySelector('.popup-fechar').focus();
    p.addEventListener('click', (ev) => { if (ev.target === p) fechar(); });
    p.querySelector('[data-anuncio]').addEventListener('click', () => { registrar(a, true); fechar(); });
    document.addEventListener('keydown', function esc1(ev) { if (ev.key === 'Escape') { fechar(); document.removeEventListener('keydown', esc1); } });
  };
  const agendar = () => { clearTimeout(fila); fila = setTimeout(() => encaixar().catch(() => {}), 350); };
  // Liga já (a tela inicial pode abrir na hora, com dados guardados, antes do DOMContentLoaded) e confere uma vez
  const ligar = () => { const app = document.getElementById('app'); if (!app || app.dataset.vigiaAnuncio) return; app.dataset.vigiaAnuncio = '1'; new MutationObserver(agendar).observe(app, { childList: true }); agendar(); };
  ligar(); document.addEventListener('DOMContentLoaded', ligar);
  window.addEventListener('hashchange', () => { const app = document.getElementById('app'); if (app) delete app.dataset.vagas; });
})();

/* ---------------- Convite para baixar o aplicativo: só no celular, depois de 2 minutos navegando, até 5 vezes por aparelho ---------------- */
(() => {
  if (document.body.dataset.area && document.body.dataset.area !== 'site') return;
  const CHAVE = 'cb-convite-app', MAXIMO = 5, INTERVALO_H = 3, ESPERA_MS = 2 * 60 * 1000;
  // Telas em que o convite atrapalha (pagamento, cadastro, a própria página de download)
  const FORA = /^\/(app|pagar|assinar|entrar|cadastro|recuperar|evento\/[^/]+\/comprar)/;
  let inicio = Date.now();
  try { inicio = Number(sessionStorage.getItem('cb-convite-inicio')) || Date.now(); sessionStorage.setItem('cb-convite-inicio', String(inicio)); } catch { /* conta só esta página */ }
  // Foto provisória: troque FOTO_CONVITE_APP pela foto do operador com o telefone na mão quando ela chegar.
  const FOTO_CONVITE_APP = 'https://images.unsplash.com/photo-1716191751554-5f1d628b0fac?auto=format&fit=crop&q=70&w=800';
  const instalado = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const noCelular = () => window.matchMedia('(max-width: 760px)').matches;
  const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE) || '{}'); } catch { return {}; } };
  const gravar = (v) => { try { localStorage.setItem(CHAVE, JSON.stringify(v)); } catch { /* sem armazenamento: aparece só nesta visita */ } };
  let mostradoNestaVisita = false;
  const tentar = () => {
    const rota = hashAtual().slice(1) || '/';
    if (typeof MODO_APP !== 'undefined' && MODO_APP) return;
    if (mostradoNestaVisita || Date.now() - inicio < ESPERA_MS || FORA.test(rota) || !noCelular() || instalado()) return;
    if (document.querySelector('.convite-app, .modal, .guia-apple, .popup, dialog[open]')) return;
    const e = ler();
    if ((e.n || 0) >= MAXIMO || e.instalou || (e.ultimo && Date.now() - e.ultimo < INTERVALO_H * 3600 * 1000)) return;
    mostradoNestaVisita = true; gravar({ ...e, n: (e.n || 0) + 1, ultimo: Date.now() });
    document.body.insertAdjacentHTML('beforeend', `<div class="convite-app" role="dialog" aria-modal="true" aria-label="Baixe nosso aplicativo"><div class="convite-caixa">
      <button type="button" class="popup-fechar" aria-label="Fechar">×</button>
      <img src="${FOTO_CONVITE_APP}" alt="">
      <div class="convite-texto"><p class="rotulo">// No seu bolso</p><h2>Airsoft Base Brasil no celular</h2>
        <p>Ingresso com QR Code, agenda dos jogos e sua carreira de operador, direto da tela inicial.</p>
        <a class="btn grande convite-botao" id="convite-baixar" href="#/app">Baixe nosso aplicativo</a></div></div></div>`);
    const caixa = document.querySelector('.convite-app'), fechar = () => caixa.remove();
    caixa.querySelector('.popup-fechar').addEventListener('click', fechar);
    caixa.addEventListener('click', (ev) => { if (ev.target === caixa) fechar(); });
    document.getElementById('convite-baixar').addEventListener('click', fechar); // leva para a página de download
  };
  window.addEventListener('appinstalled', () => gravar({ ...ler(), instalou: true }));
  // Confere a cada 15 s e a cada troca de tela; só aparece quando já passaram 2 minutos de navegação
  setInterval(tentar, 15000);
  window.addEventListener('hashchange', () => setTimeout(tentar, 1200));
})();

/* ---------------- Loja de pontos (dentro de Benefícios, só para operador cadastrado) ---------------- */
const milhar = (n) => Number(n || 0).toLocaleString('pt-BR');
const STATUS_RESGATE = { solicitado: ['Solicitada', 'alerta'], separado: ['Separada para entrega', ''], entregue: ['Entregue', 'ok'] };
const rotStatusResgate = (s) => STATUS_RESGATE[s] || ['Registrada', 'cinza'];
const MOTIVO_PONTOS = { jogo: 'Jogo', destaque: 'Destaque da partida', bonus: 'Bônus', resgate: 'Troca', devolucao: 'Devolução de troca', ajuste: 'Ajuste', xp_antigo: 'XP de antes (só patente)', competicao: 'Competição', compra: 'Compra pelo site' };

async function lojaDePontos() {
  const alvo = $('#loja-pontos'); if (!alvo || !user) return;
  const [res, premios, resgates, extrato, regras] = await Promise.all([
    q(sb.rpc('meus_pontos_resumo')), q(sb.from('premios').select('*, parceiro:parceiros(nome)').eq('ativo', true).order('destaque', { ascending: false }).order('pontos')),
    q(sb.from('resgates_pontos').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(30)),
    q(sb.from('pontos_extrato').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(40)),
    q(sb.from('pontos_regras').select('*').eq('id', 1).maybeSingle()),
  ]);
  if (!$('#loja-pontos')) return;
  const saldo = res?.saldo || 0;
  const proximo = premios.filter((p) => p.estoque > 0 && p.pontos > saldo).sort((a, b) => a.pontos - b.pontos)[0];
  const cats = [...new Set(premios.map((p) => p.categoria).filter(Boolean))].sort();
  const cartao = (p) => { const falta = p.pontos - saldo, pode = falta <= 0 && p.estoque > 0, pct = Math.max(0, Math.min(100, Math.round((saldo / p.pontos) * 100)));
    return `<article class="premio${p.destaque ? ' destaque' : ''}" data-cat="${esc(p.categoria || '')}">
      <div class="premio-topo">${ic('beneficio')}${p.destaque ? '<span class="chip">Destaque</span>' : ''}${p.estoque <= 0 ? '<span class="chip cinza">Esgotado</span>' : p.estoque <= 3 ? `<span class="chip alerta">Restam ${p.estoque}</span>` : ''}</div>
      <h3>${esc(p.nome)}</h3>${p.patrocinado_por || p.parceiro?.nome ? `<p class="vazio">Oferecido por ${esc(p.patrocinado_por || p.parceiro.nome)}</p>` : ''}${p.descricao ? `<p class="premio-desc">${esc(p.descricao)}</p>` : ''}
      <b class="premio-pontos">${milhar(p.pontos)} <span>pontos</span></b>
      <div class="barra-xp" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Quanto você já tem para este produto"><i style="width:${pct}%"></i></div>
      ${pode ? `<button class="btn" type="button" data-trocar="${p.id}" data-nome="${esc(p.nome)}" data-pontos="${p.pontos}">Trocar pontos</button>` : `<p class="vazio">${p.estoque <= 0 ? 'Sem estoque no momento.' : `Faltam ${milhar(falta)} pontos.`}</p>`}</article>`; };
  alvo.innerHTML = `<section class="caixa saldo-pontos"><div><p class="rotulo">// Seu saldo</p><b class="saldo-numero">${milhar(saldo)}</b><span class="saldo-rotulo">pontos para trocar</span></div>
      <div class="saldo-lado"><p>${proximo ? `Faltam <b>${milhar(proximo.pontos - saldo)}</b> pontos para <b>${esc(proximo.nome)}</b>.` : premios.length ? 'Você já pode trocar por qualquer produto disponível.' : ''}</p>
        <p class="vazio">Acumulado na carreira: <b>${milhar(res?.acumulado || 0)}</b> pontos de jogo (define a patente; trocar não diminui, e compras pelo site contam só para o saldo).${res?.a_liberar ? ` A liberar: <b>${milhar(res.a_liberar)}</b> pontos a partir de ${dataBR(res.proxima_liberacao)} (prazo de contestação do jogo).` : ''}</p>
        </div></section>
    <div class="linha"><div><p class="rotulo">// Catálogo</p><h2>Troque seus pontos</h2></div>${cats.length > 1 ? `<label class="inline">Categoria <select id="lp-cat"><option value="">Todas</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>` : ''}</div>
    ${premios.length ? `<div class="premios-grade">${premios.map(cartao).join('')}</div>` : '<div class="caixa"><p class="vazio">Nenhum produto no catálogo ainda. Continue jogando: os pontos ficam guardados.</p></div>'}
    <div class="duas"><div class="caixa"><h2>Minhas trocas</h2>${resgates.length ? resgates.map((r) => `<div class="item-linha"><div><b>${esc(r.premio_nome)}</b><p class="vazio">${milhar(r.pontos)} pontos · ${dataBR(r.created_at)}${r.troca_tamanho ? ' · troca de tamanho: ' + esc(r.troca_tamanho) : ''}${r.observacao ? ' · ' + esc(r.observacao) : ''}</p></div><span class="chip ${rotStatusResgate(r.status)[1]}">${rotStatusResgate(r.status)[0]}</span></div>`).join('') : '<p class="vazio">Você ainda não trocou pontos.</p>'}</div>
      <div class="caixa"><h2>Extrato de pontos</h2>${extrato.length ? extrato.map((x) => `<div class="item-linha"><div><b>${MOTIVO_PONTOS[x.motivo]}</b><p class="vazio">${esc(x.descricao || '')} · ${dataBR(x.created_at)}</p></div><span class="${x.pontos > 0 ? 'valor-pos' : 'valor-neg'}">${x.pontos > 0 ? '+' : ''}${milhar(x.pontos)}</span></div>`).join('') : '<p class="vazio">Seus pontos aparecem aqui depois do primeiro jogo com resultado publicado.</p>'}</div></div>`;
  $('#lp-cat')?.addEventListener('change', () => $$('.premio').forEach((el) => { el.hidden = !!$('#lp-cat').value && el.dataset.cat !== $('#lp-cat').value; }));
  $$('[data-trocar]').forEach((b) => b.addEventListener('click', async () => {
    if (!b.dataset.certeza) { b.dataset.certeza = '1'; b.textContent = `Confirmar: usar ${milhar(b.dataset.pontos)} pontos (sem devolução)`; return; }
    b.disabled = true;
    try { await q(sb.rpc('resgatar_premio', { p_premio: b.dataset.trocar })); aviso(`Troca pedida: ${b.dataset.nome}. Acompanhe em Minhas trocas.`); lojaDePontos(); } catch (e) { falha(e); b.disabled = false; }
  }));
}

// Admin Master: regras de pontuação, catálogo, trocas e lançamentos manuais
async function pontosAdmin() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Esta área é só do Admin Master.');
  const [regras, premios, resgates, parceiros, circ, evs, orc] = await Promise.all([
    q(sb.from('pontos_regras').select('*').eq('id', 1).maybeSingle()), q(sb.from('premios').select('*, parceiro:parceiros(nome)').order('created_at', { ascending: false })),
    q(sb.from('resgates_pontos').select('*, pessoa:profiles!resgates_pontos_user_id_fkey(nome, nickname, email, telefone)').order('created_at', { ascending: false }).limit(100)),
    q(sb.from('parceiros').select('id, nome').order('nome')), q(sb.from('pontos_extrato').select('pontos')),
    q(sb.from('eventos').select('id, titulo, data_inicio').in('resultado_status', ['publicado', 'retificado']).order('data_inicio', { ascending: false }).limit(40)),
    q(sb.rpc('admin_orcamento_premios')).catch(() => null),
  ]);
  // Orçamento dos prêmios: cada jogador presente gera R$ 0,15 e cada campo ativo R$ 15 por mês para o fundo
  const o = orc || {}, presCampo = o.presencas_campo_mes || (o.presencas_campo_mes_real >= 30 ? o.presencas_campo_mes_real : 150); // com poucos dados reais, usa 150 por campo
  const pmj = o.pontos_medios_jogo || o.pontos_medios_jogo_real || o.pontos_estimados_jogo || 300;
  const porJogo = (o.orcamento_jogador_centavos ?? 15) / 100 + (o.orcamento_campo_centavos ?? 1500) / 100 / presCampo; // R$ que cada presença gera
  const jogosDo = (reais) => (porJogo > 0 ? reais / porJogo : 0);
  const pontosDo = (reais) => Math.max(1, Math.ceil(jogosDo(reais) * pmj / 100) * 100);
  const reaisCurto = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const emCirculacao = circ.reduce((t, x) => t + x.pontos, 0), ppr = porJogo > 0 ? pmj / porJogo : 0; // pontos que valem R$ 1 no orçamento (0 = orçamento zerado)
  const estoqueValor = premios.filter((p) => p.ativo).reduce((t, p) => t + p.valor_centavos * p.estoque, 0), pendentes = resgates.filter((r) => r.status === 'solicitado' || r.status === 'separado').length;
  const REGRAS = [['presenca', 'Presença no jogo'], ['vitoria', 'Cada partida vencida'], ['vitorias_max', 'Máximo de vitórias que contam por jogo'], ['ponto_jogo', 'Cada ponto de jogo positivo'], ['pontos_jogo_max', 'Máximo de pontos de jogo que contam'],
    ['fair_play', 'Fair play (sem infração)'], ['destaque', 'Destaque da partida'], ['campeao', 'Campeão (Rei, Liga ou Torneio)'], ['vice', 'Vice-campeão'], ['terceiro', '3º lugar'], ['pontos_por_real', 'Por real pago no site (ingresso ou aluguel)'],
    ['min_jogadores', 'Mínimo de jogadores para valer além da presença'], ['dias_carencia', 'Dias até os pontos liberarem']];
  const stat = (v, r) => `<div class="stat"><b>${v}</b><span>${r}</span></div>`;
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Pontos e loja de trocas</h1>
    <p class="sub">Os operadores juntam pontos jogando e trocam por produtos. Não há dinheiro nem sorteio: toda troca é garantida enquanto houver estoque.</p>
    <div class="stats">${stat(milhar(emCirculacao), 'Pontos em circulação')}${ppr ? stat(brl(Math.round((emCirculacao / ppr) * 100)), 'Equivalem em produtos') : stat('Patrocínio', 'Prêmios vêm de patrocinadores')}${stat(brl(estoqueValor), 'Valor do estoque no catálogo')}${stat(pendentes, 'Trocas aguardando entrega')}</div>
    ${ppr && emCirculacao / ppr * 100 > estoqueValor && emCirculacao > 0 ? '<p><span class="chip alerta">Atenção</span> Os pontos em circulação valem mais do que o estoque do catálogo. Reforce o estoque ou reveja as regras.</p>' : ''}
    <div class="caixa pr-orc"><h2>Orçamento e calculadora de prêmios</h2>
      ${porJogo <= 0 ? '<p><span class="chip ok">Por patrocínio</span> O orçamento está zerado: os primeiros prêmios vêm de patrocinadores. Cadastre o produto com o nome do patrocinador e valor R$ 0,00. Para voltar a reservar dinheiro, ajuste o orçamento abaixo.</p>' : ''}
      ${porJogo <= 0 ? '' : `<p class="vazio">O fundo dos prêmios recebe ${reaisCurto((o.orcamento_jogador_centavos ?? 15) / 100)} por jogador presente (QR Code lido na portaria) e ${brl(o.orcamento_campo_centavos ?? 1500)} por campo ativo a cada mês. Com isso, cada presença gera <b>${reaisCurto(porJogo)}</b> para o fundo, e um jogador ganha em média <b>${milhar(pmj)} pontos</b> por jogo.</p>`}
      <div class="stats ac-stats">${stat(brl(o.fundo_mes_centavos || 0), 'Fundo deste mês')}${stat(brl(o.fundo_total_centavos || 0), `Fundo desde ${o.inicio_fundo ? diaBR(o.inicio_fundo) : '—'}`)}${stat(brl(o.gasto_trocas_centavos || 0), 'Já usado em trocas')}${stat(brl((o.fundo_total_centavos || 0) - (o.gasto_trocas_centavos || 0)), 'Disponível para prêmios')}</div>
      <div class="pr-calc"><label>Valor do produto (R$)<input type="number" id="pc-valor" min="0" step="0.01" placeholder="Ex.: 25,00" inputmode="decimal"></label>
        <div id="pc-saida" class="pr-saida"><p class="vazio">Digite o valor do produto para ver quantos jogos ele custa e os pontos sem prejuízo.</p></div></div>
      <details class="pr-ajustes"><summary>Ajustar o orçamento e as médias</summary><form id="po-form"><div class="campos-form">
        <label>Por jogador presente (R$)<input type="number" id="po-jog" min="0" step="0.01" value="${((o.orcamento_jogador_centavos ?? 15) / 100).toFixed(2)}" required></label>
        <label>Por campo ativo, por mês (R$)<input type="number" id="po-campo" min="0" step="0.01" value="${((o.orcamento_campo_centavos ?? 1500) / 100).toFixed(2)}" required></label>
        <label>Pontos médios por jogo<input type="number" id="po-pmj" min="1" step="1" value="${o.pontos_medios_jogo || ''}" placeholder="Real: ${milhar(o.pontos_medios_jogo_real || o.pontos_estimados_jogo || 0)}"></label>
        <label>Jogadores presentes por campo, por mês<input type="number" id="po-pres" min="1" step="1" value="${o.presencas_campo_mes || ''}" placeholder="Real: ${o.presencas_campo_mes_real || 0}${(o.presencas_campo_mes_real || 0) < 30 ? ' · poucos dados, usa 150' : ''}"></label>
        <label>Fundo começa em<input type="date" id="po-ini" value="${o.inicio_fundo || ''}" required></label></div>
        <p class="vazio">Deixe as médias em branco para usar os números reais dos últimos 90 dias.</p>
        <button class="btn sec mini" type="submit">Salvar orçamento</button></form></details></div>
    <div class="caixa"><h2>Regras de pontuação</h2><form id="pr-form"><div class="campos-form">${REGRAS.map(([k, r]) => `<label>${r}<input type="number" min="${k === 'pontos_por_real' ? 1 : 0}" data-regra="${k}" value="${regras[k]}" required></label>`).join('')}</div>
      <button class="btn sec" type="submit">Salvar regras</button></form></div>
    <div class="caixa busca"><h2>Novo produto</h2><form id="pm-form"><div class="campos-form">
      <label>Nome do produto<input id="pm-nome" required maxlength="100" placeholder="Ex.: Magazine mid-cap 120 BBs"></label>
      <label>Categoria<input id="pm-cat" maxlength="40" placeholder="Ex.: Réplicas, Magazines, Coletes"></label>
      <label>Oferecido por<select id="pm-parc"><option value="">Airsoft Base Brasil</option>${parceiros.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></label>
      <label>Patrocinado por (opcional)<input id="pm-patro" maxlength="80" placeholder="Nome do patrocinador"><small class="vazio">Prêmio patrocinado não sai do fundo: o valor pode ficar R$ 0,00.</small></label>
      <label>Valor do produto (R$)<input type="number" id="pm-valor" min="0" step="0.01" required value="0"></label>
      <label>Custo em pontos<input type="number" id="pm-pontos" min="1" required value="100"><small id="pm-dica" class="vazio"></small></label>
      <label>Estoque<input type="number" id="pm-estoque" min="0" required value="1"></label></div>
      <label>Descrição (opcional)<input id="pm-desc" maxlength="600"></label>
      <label class="inline"><input type="checkbox" id="pm-dest"> Mostrar como destaque</label>
      <button class="btn" type="submit">Adicionar ao catálogo</button></form></div>
    <div class="caixa"><div class="linha"><h2>Catálogo</h2><span class="vazio">${premios.length} ${premios.length === 1 ? 'produto' : 'produtos'}</span></div>
      ${premios.length ? `<div class="tabela-box"><table><thead><tr><th>Produto</th><th>Valor</th><th>Pontos</th><th>Jogos</th><th>Estoque</th><th>Situação</th><th></th></tr></thead><tbody>${premios.map((p) => `<tr><td><b>${esc(p.nome)}</b><br><span class="vazio">${esc(p.categoria || 'Sem categoria')} · ${esc(p.patrocinado_por || p.parceiro?.nome || 'Airsoft Base Brasil')}</span></td><td>${p.patrocinado_por ? `<span class="chip ok">Patrocinado</span><br><span class="vazio">${esc(p.patrocinado_por)}</span>` : brl(p.valor_centavos)}</td><td>${milhar(p.pontos)}${!p.patrocinado_por && porJogo > 0 && p.pontos < pontosDo(p.valor_centavos / 100) ? '<br><span class="chip alerta">Abaixo do custo</span>' : ''}</td><td>${milhar(Math.round(p.pontos / pmj))}</td>
        <td><input type="number" min="0" value="${p.estoque}" data-pm-estoque="${p.id}" aria-label="Estoque de ${esc(p.nome)}" style="width:86px"></td><td>${p.ativo ? '<span class="chip ok">No catálogo</span>' : '<span class="chip cinza">Fora do catálogo</span>'}</td>
        <td><button class="btn sec mini" type="button" data-pm-alternar="${p.id}" data-ativo="${p.ativo}">${p.ativo ? 'Tirar' : 'Recolocar'}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum produto cadastrado.</p>'}</div>
    <div class="caixa"><h2>Trocas pedidas</h2>${resgates.length ? `<div class="tabela-box"><table><thead><tr><th>Operador</th><th>Produto</th><th>Pontos</th><th>Pedido em</th><th>Situação</th></tr></thead><tbody>${resgates.map((r) => `<tr><td><b>${esc(r.pessoa?.nickname || r.pessoa?.nome || '')}</b><br><span class="vazio">${esc(r.pessoa?.email || '')}${r.pessoa?.telefone ? ' · ' + esc(r.pessoa.telefone) : ''}</span></td><td>${esc(r.premio_nome)}</td><td>${milhar(r.pontos)}</td><td>${dataBR(r.created_at)}</td>
        <td><select data-rg-status="${r.id}" aria-label="Situação da troca">${Object.entries(STATUS_RESGATE).map(([k, v]) => `<option value="${k}"${k === r.status ? ' selected' : ''}>${v[0]}</option>`).join('')}</select>
          ${r.troca_tamanho ? `<br><span class="vazio">Troca de tamanho: ${esc(r.troca_tamanho)}</span>` : ''}<br><button class="btn sec mini" type="button" data-rg-tamanho="${r.id}">Troca de tamanho</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhuma troca pedida ainda.</p>'}</div>
    <div class="duas"><div class="caixa"><h2>Lançar bônus ou ajuste</h2><form id="pl-form" class="campos-form">
        <label>Nickname do operador<input id="pl-nick" required maxlength="20"></label><label>Pontos (negativo para retirar)<input type="number" id="pl-pontos" required></label>
        <label>Motivo<input id="pl-desc" required maxlength="200" placeholder="Ex.: 1º lugar em XP no trimestre"></label><button class="btn sec" type="submit">Lançar</button></form></div>
      <div class="caixa"><h2>Apurar um jogo de novo</h2>${evs.length ? `<form id="pa-form" class="campos-form"><label>Jogo com resultado publicado<select id="pa-ev">${evs.map((e) => `<option value="${e.id}">${esc(e.titulo)} · ${dataBR(e.data_inicio)}</option>`).join('')}</select></label><button class="btn sec" type="submit">Apurar pontos</button></form>` : '<p class="vazio">Nenhum jogo com resultado publicado.</p>'}</div></div>`;
  $('#pm-valor').addEventListener('input', () => { const v = parseFloat($('#pm-valor').value || '0'); if (porJogo > 0 && !$('#pm-patro').value.trim()) $('#pm-pontos').value = pontosDo(v); $('#pm-dica').textContent = v > 0 && porJogo > 0 ? `Sugestão sem prejuízo: ${milhar(pontosDo(v))} pontos, cerca de ${milhar(Math.round(jogosDo(v)))} jogos.` : ''; });
  $('#pm-pontos').addEventListener('input', () => { const pts = +$('#pm-pontos').value || 0; if (porJogo <= 0 || $('#pm-patro').value.trim()) $('#pm-dica').textContent = pts > 0 ? `Cerca de ${milhar(Math.max(1, Math.round(pts / pmj)))} jogos para um jogador juntar.` : ''; });
  $('#pc-valor').addEventListener('input', () => {
    const v = parseFloat($('#pc-valor').value || '0');
    if (porJogo <= 0) { $('#pc-saida').innerHTML = '<p class="vazio">O orçamento dos prêmios está zerado (prêmios por patrocínio). Defina os pontos de cada produto à mão; um jogador ganha em média ' + milhar(pmj) + ' pontos por jogo.</p>'; return; }
    $('#pc-saida').innerHTML = v > 0 ? `<p><b>${milhar(pontosDo(v))} pontos</b><span>Pontos para não dar prejuízo</span></p><p><b>${milhar(Math.round(jogosDo(v)))} jogos</b><span>Quantos jogos um jogador precisa jogar</span></p><p><b>${milhar(Math.floor(((o.fundo_total_centavos || 0) - (o.gasto_trocas_centavos || 0)) / 100 / v))} unidades</b><span>Quantas o fundo disponível paga hoje</span></p>`
      : '<p class="vazio">Digite o valor do produto para ver quantos jogos ele custa e os pontos sem prejuízo.</p>';
  });
  $('#po-form').addEventListener('submit', async (ev) => { ev.preventDefault();
    try { await q(sb.from('pontos_regras').update({ orcamento_jogador_centavos: Math.round(parseFloat($('#po-jog').value || '0') * 100), orcamento_campo_centavos: Math.round(parseFloat($('#po-campo').value || '0') * 100),
      pontos_medios_jogo: +$('#po-pmj').value || null, presencas_campo_mes: +$('#po-pres').value || null, inicio_fundo: $('#po-ini').value, updated_at: new Date().toISOString() }).eq('id', 1)); aviso('Orçamento salvo.'); pontosAdmin(); } catch (e) { falha(e); } });
  $('#pr-form').addEventListener('submit', async (ev) => { ev.preventDefault();
    try { await q(sb.from('pontos_regras').update({ ...Object.fromEntries($$('[data-regra]').map((i) => [i.dataset.regra, +i.value])), updated_at: new Date().toISOString() }).eq('id', 1)); aviso('Regras salvas.'); pontosAdmin(); } catch (e) { falha(e); } });
  $('#pm-form').addEventListener('submit', async (ev) => { ev.preventDefault();
    try { await q(sb.from('premios').insert({ nome: $('#pm-nome').value.trim(), categoria: $('#pm-cat').value.trim() || null, parceiro_id: $('#pm-parc').value || null, valor_centavos: Math.round(parseFloat($('#pm-valor').value || '0') * 100), patrocinado_por: $('#pm-patro').value.trim() || null, pontos: +$('#pm-pontos').value, estoque: +$('#pm-estoque').value, descricao: $('#pm-desc').value.trim() || null, destaque: $('#pm-dest').checked }));
      aviso('Produto adicionado.'); pontosAdmin(); } catch (e) { falha(e); } });
  $$('[data-pm-estoque]').forEach((i) => i.addEventListener('change', async () => { try { await q(sb.from('premios').update({ estoque: Math.max(0, +i.value || 0) }).eq('id', i.dataset.pmEstoque)); aviso('Estoque atualizado.'); } catch (e) { falha(e); } }));
  $$('[data-pm-alternar]').forEach((b) => b.addEventListener('click', async () => { try { await q(sb.from('premios').update({ ativo: b.dataset.ativo !== 'true' }).eq('id', b.dataset.pmAlternar)); pontosAdmin(); } catch (e) { falha(e); } }));
  $$('[data-rg-status]').forEach((s) => s.addEventListener('change', async () => { try { await q(sb.rpc('resgate_atualizar', { p_resgate: s.dataset.rgStatus, p_status: s.value })); aviso('Troca atualizada.'); pontosAdmin(); } catch (e) { falha(e); pontosAdmin(); } }));
  $$('[data-rg-tamanho]').forEach((b) => b.addEventListener('click', () => {
    if (b.nextElementSibling?.classList.contains('rg-tam')) return;
    b.insertAdjacentHTML('afterend', '<form class="rg-tam campos-form"><label>Novo tamanho<input maxlength="120" required placeholder="Ex.: G"></label><button class="btn sec mini" type="submit">Registrar</button></form>');
    b.nextElementSibling.addEventListener('submit', async (ev) => { ev.preventDefault();
      try { await q(sb.rpc('resgate_troca_tamanho', { p_resgate: b.dataset.rgTamanho, p_tamanho: $('input', ev.target).value })); aviso('Troca de tamanho registrada.'); pontosAdmin(); } catch (e) { falha(e); } });
  }));
  $('#pl-form').addEventListener('submit', async (ev) => { ev.preventDefault();
    try { await q(sb.rpc('pontos_lancar', { p_nickname: $('#pl-nick').value, p_pontos: +$('#pl-pontos').value, p_descricao: $('#pl-desc').value })); aviso('Pontos lançados.'); pontosAdmin(); } catch (e) { falha(e); } });
  $('#pa-form')?.addEventListener('submit', async (ev) => { ev.preventDefault();
    try { const n = await q(sb.rpc('pontos_apurar_evento', { p_evento: $('#pa-ev').value })); aviso(n ? `${n} lançamentos novos.` : 'Nada novo: os pontos deste jogo já estavam creditados.'); pontosAdmin(); } catch (e) { falha(e); } });
}

/* ---------------- Backup em zip (Admin Master) ---------------- */

async function backupPagina() {
  if (!ehAdmin()) return negado('Apenas o Admin Master baixa o backup.');
  const ultimos = await q(sb.from('auditoria').select('quando').eq('acao', 'baixou o backup').order('quando', { ascending: false }).limit(1)).catch(() => []);
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Backup</h1>
    <div class="caixa"><h2>Baixar cópia completa</h2>
      <p>O arquivo .zip é montado neste navegador e vai direto para o seu computador. Leva os dados de todas as tabelas, a lista de fotos e comprovantes guardados e as alterações do banco para recriar a estrutura.</p>
      ${ultimos?.[0] ? `<p class="vazio">Último backup baixado em ${dataBR(ultimos[0].quando)}.</p>` : ''}
      <button class="btn" type="button" id="bk-baixar">Baixar backup (.zip)</button>
      <p id="bk-status" aria-live="polite"></p></div>`;
  $('#bk-baixar').addEventListener('click', async (ev) => {
    const botao = ev.target, status = $('#bk-status');
    botao.disabled = true;
    try {
      if (!window.JSZip) await carregarScript(RAIZ + 'vendor/jszip.min.js?v=1');
      const zip = new JSZip(), agora = new Date();
      status.textContent = 'Lendo a lista de tabelas…';
      const tabelas = await q(sb.rpc('backup_tabelas'));
      const contagem = {};
      for (const [n, t] of tabelas.entries()) {
        status.textContent = `Copiando dados: ${n + 1} de ${tabelas.length} (${t})…`;
        const linhas = await q(sb.rpc('backup_tabela', { p_tabela: t }));
        contagem[t] = linhas.length;
        zip.file(`dados/${t}.json`, JSON.stringify(linhas, null, 1));
      }
      status.textContent = 'Copiando a lista de arquivos e a estrutura do banco…';
      const arquivos = await q(sb.rpc('backup_arquivos'));
      const cel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      zip.file('arquivos-guardados.csv', '﻿' + [['Pasta', 'Caminho', 'Bytes', 'Criado em'], ...arquivos.map((a) => [a.bucket, a.caminho, a.bytes, a.criado_em])].map((l) => l.map(cel).join(';')).join('\r\n'));
      const migracoes = await q(sb.rpc('backup_migracoes'));
      migracoes.forEach((m, i) => zip.file(`estrutura-do-banco/${String(i + 1).padStart(3, '0')}_${m.versao}_${m.nome}.sql`, m.sql + '\n'));
      const total = Object.values(contagem).reduce((s, n) => s + n, 0);
      zip.file('resumo.json', JSON.stringify({ gerado_em: agora.toISOString(), gerado_por: user.email, tabelas: tabelas.length, linhas: total, arquivos_guardados: arquivos.length, alteracoes_do_banco: migracoes.length, linhas_por_tabela: contagem }, null, 2));
      zip.file('LEIA-ME.txt', [
        'Backup do Airsoft Base Brasil',
        'Gerado em: ' + agora.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
        '',
        'dados/                  uma tabela por arquivo, em JSON (todas as linhas)',
        'estrutura-do-banco/     alterações do banco, na ordem em que foram aplicadas',
        'arquivos-guardados.csv  lista de fotos e comprovantes guardados (os arquivos em si não vão no zip)',
        'resumo.json             contagem de linhas por tabela',
        '',
        'As senhas de acesso não fazem parte deste backup.',
        'Guarde este arquivo em local seguro: ele contém dados pessoais de jogadores e o financeiro dos campos.',
      ].join('\r\n'));
      status.textContent = 'Compactando…';
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const dia = agora.toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 16).replace(' ', '_').replace(':', 'h');
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `airsoft-base-brasil-backup-${dia}.zip`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      status.textContent = `Backup pronto: ${tabelas.length} tabelas, ${total} linhas, ${(blob.size / 1024).toFixed(0)} KB.`;
    } catch (err) { status.textContent = ''; falha(err); }
    botao.disabled = false;
  });
}
