/* Fase 9: área do Chefe (Admin Master). Contratos da plataforma com campos, lojas e patrocinadores, cortesia, cobranças e chamados de suporte. */

const TIPO_CONTRATO = { campo: 'Campo', loja: 'Loja', patrocinador: 'Patrocinador' };
const PERIODO_CONTRATO = { mensal: ['Mensal', 1], trimestral: ['Trimestral', 3], semestral: ['Semestral', 6], anual: ['Anual', 12], unico: ['Pagamento único', 0] };
const hojeISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const somarMeses = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };
const emCortesia = (c) => !!c.cortesia_ate && c.cortesia_ate >= hojeISO();

async function plataforma() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Esta área é só do Admin Master.');
  const [contratos, cobrancas, listaCampos, parceiros] = await Promise.all([
    q(sb.from('plataforma_contratos').select('*').order('created_at', { ascending: false })),
    q(sb.from('plataforma_cobrancas').select('*').eq('cancelada', false).order('vencimento', { ascending: false }).limit(500)),
    q(sb.from('campos').select('id, nome').order('nome')),
    q(sb.from('parceiros').select('id, nome, tipo').order('nome')),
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
    <p class="sub">Quanto os campos, as lojas e os patrocinadores pagam para estar no Campo de Batalha. Só o Admin Master vê esta tela; ela não tem relação com o financeiro de cada campo.</p>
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
        <button class="btn" type="submit">Criar contrato</button></form>
      <p class="vazio">Durante a cortesia o contrato fica ativo e não entra na receita. Quando ela termina, volta a contar sozinho.</p></div>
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
        <td>${x.pago_em ? '' : `<button class="btn sec mini" type="button" data-pg-receber="${x.id}">Marcar recebido</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhuma cobrança lançada para este contrato.</p>'}</div>`;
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
  const admin = ehAdmin();
  const lista = await q(sb.from('chamados').select('*, autor:profiles!chamados_aberto_por_fkey(nome, email), campo:campos(nome)').order('created_at', { ascending: false }).limit(200));
  const abertos = lista.filter((c) => c.status === 'aberto' || c.status === 'em_andamento').length;
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>${admin ? 'Chamados de suporte' : 'Suporte'}</h1>
    <p class="sub">${admin ? `Problemas, dúvidas e sugestões enviados por Comandos, colaboradores e jogadores. ${abertos} em aberto.` : 'Fale com a equipe do Campo de Batalha: relate um problema, tire uma dúvida ou sugira uma melhoria.'}</p>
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
