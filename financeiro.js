/* Financeiro em três níveis: geral (Admin Master), por campo e por evento.
   Os três níveis leem os mesmos dados: lançamentos (manuais e recorrentes) e a receita de ingressos,
   que é sempre calculada a partir dos ingressos e nunca gravada como lançamento. Por isso não há valor em dobro. */

const COR_REC = '#33874B', COR_DESP = '#CC9038', COR_LUCRO = '#DCCDAE';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const hojeISO = () => paraInput(new Date()).slice(0, 10);
const mesBR = (m) => MESES[+m.slice(5, 7) - 1] + '/' + m.slice(2, 4);
const brlCurto = (c) => { const v = Math.abs(c) / 100, s = c < 0 ? '-' : ''; return s + (v >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : 'R$ ' + v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })); };
const ORIGENS = { automatico: 'Automático', recorrente: 'Recorrente', manual: 'Manual' };

// Junta ingressos (agregados) e lançamentos em uma lista única de movimentações
function movimentos(lancs, ings) {
  const hoje = hojeISO();
  const forma = (i) => ({ pix: 'Pix', dinheiro: 'Dinheiro', credito: 'Crédito', debito: 'Débito' }[i.forma] || 'Dinheiro');
  const m = ings.map((i) => (i.situacao === 'estornado' ? {
    origem: 'automatico', tipo: 'despesa', categoria: 'Estornos', valor: Number(i.total), data: i.dia, situacao: 'recebido', qtd: 0,
    descricao: `Estornos de ingressos · ${forma(i)} (${i.qtd})`, campo_id: i.campo_id, evento_id: i.evento_id,
  } : i.situacao === 'aluguel' ? {
    origem: 'automatico', tipo: 'receita', categoria: 'Aluguel de equipamentos', valor: Number(i.total), data: i.dia, situacao: i.pago === false ? 'pendente' : 'recebido', qtd: 0,
    descricao: i.pago === false ? `Aluguel de equipamentos a receber (${i.qtd} ${i.qtd === 1 ? 'item' : 'itens'})` : `Aluguel de equipamentos · ${forma(i)} (${i.qtd} ${i.qtd === 1 ? 'item' : 'itens'})`, campo_id: i.campo_id, evento_id: i.evento_id,
  } : {
    origem: 'automatico', tipo: 'receita', categoria: 'Ingressos', valor: Number(i.total), data: i.dia, situacao: i.situacao, qtd: i.qtd,
    descricao: `Inscrições ${i.situacao === 'recebido' ? 'pagas' : 'aguardando pagamento'} · ${forma(i)} (${i.qtd})`,
    campo_id: i.campo_id, evento_id: i.evento_id,
  }));
  lancs.forEach((l) => m.push({
    origem: l.origem, tipo: l.tipo, categoria: l.categoria, descricao: l.descricao, valor: l.valor_centavos,
    data: l.pago ? l.pago_em : (l.vencimento || l.created_at.slice(0, 10)),
    situacao: l.pago ? 'recebido' : (l.vencimento && l.vencimento > hoje ? 'previsto' : 'pendente'),
    vencida: !l.pago && !!l.vencimento && l.vencimento < hoje, campo_id: l.campo_id, evento_id: l.evento_id, l,
  }));
  return m.sort((a, b) => String(b.data).localeCompare(String(a.data)));
}

function totais(mov) {
  const t = { recRecebido: 0, recPendente: 0, recPrevisto: 0, despRecebido: 0, despPendente: 0, despPrevisto: 0, inscPagas: 0, inscPendentes: 0 };
  mov.forEach((x) => {
    t[(x.tipo === 'receita' ? 'rec' : 'desp') + x.situacao[0].toUpperCase() + x.situacao.slice(1)] += x.valor;
    if (x.origem === 'automatico') { if (x.situacao === 'recebido') t.inscPagas += x.qtd; else t.inscPendentes += x.qtd; }
  });
  t.lucro = t.recRecebido - t.despRecebido;
  t.projetado = t.lucro + t.recPendente + t.recPrevisto - t.despPendente - t.despPrevisto;
  return t;
}

// Só o que já entrou ou saiu de fato, mês a mês
function porMes(mov) {
  const mapa = new Map();
  mov.filter((x) => x.situacao === 'recebido' && x.data).forEach((x) => {
    const k = String(x.data).slice(0, 7); const g = mapa.get(k) || { mes: k, rec: 0, desp: 0 };
    if (x.tipo === 'receita') g.rec += x.valor; else g.desp += x.valor;
    mapa.set(k, g);
  });
  return [...mapa.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

const barraCima = (x, y, w, h, r) => { r = Math.min(r, h, w / 2); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
const barraBaixo = (x, y, w, h, r) => { r = Math.min(r, h, w / 2); return `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`; };
function tetoBonito(v) { if (v <= 0) return 100; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

// Dois gráficos na mesma escala de meses: receitas x despesas, e lucro (acima ou abaixo de zero)
function graficoMensal(meses) {
  if (!meses.length) return '<p class="vazio">Ainda não há valores recebidos ou pagos no período.</p>';
  const dados = meses.slice(-12);
  const esq = 62, passo = Math.max(64, Math.min(130, Math.floor(640 / dados.length))), larg = esq + dados.length * passo + 12, bw = 20;
  const txt = 'font-family="Montserrat, sans-serif" font-size="11" fill="#A09D90"';
  const teto = tetoBonito(Math.max(...dados.map((d) => Math.max(d.rec, d.desp)), 1));
  const altA = 150, topoA = 12, yA = (v) => topoA + altA - (v / teto) * altA;
  let a = '';
  [0, 0.5, 1].forEach((f) => { const y = yA(teto * f); a += `<line x1="${esq}" x2="${larg - 6}" y1="${y}" y2="${y}" stroke="#2D3127"/><text x="${esq - 8}" y="${y + 4}" text-anchor="end" ${txt}>${brlCurto(teto * f)}</text>`; });
  dados.forEach((d, i) => {
    const x = esq + i * passo + (passo - bw * 2 - 2) / 2;
    if (d.rec > 0) a += `<path class="marca" d="${barraCima(x, yA(d.rec), bw, topoA + altA - yA(d.rec), 4)}" fill="${COR_REC}"><title>Receitas em ${mesBR(d.mes)}: ${brl(d.rec)}</title></path>`;
    if (d.desp > 0) a += `<path class="marca" d="${barraCima(x + bw + 2, yA(d.desp), bw, topoA + altA - yA(d.desp), 4)}" fill="${COR_DESP}"><title>Despesas em ${mesBR(d.mes)}: ${brl(d.desp)}</title></path>`;
    a += `<text x="${esq + i * passo + passo / 2}" y="${topoA + altA + 16}" text-anchor="middle" ${txt}>${mesBR(d.mes)}</text>`;
  });
  const tetoL = tetoBonito(Math.max(...dados.map((d) => Math.abs(d.rec - d.desp)), 1));
  const temNeg = dados.some((d) => d.rec < d.desp), altL = temNeg ? 96 : 64, topoL = 14, zero = temNeg ? topoL + altL / 2 : topoL + altL, esc2 = (temNeg ? altL / 2 : altL) / tetoL;
  let b = `<line x1="${esq}" x2="${larg - 6}" y1="${zero}" y2="${zero}" stroke="#3D4335"/><text x="${esq - 8}" y="${zero + 4}" text-anchor="end" ${txt}>R$ 0</text><text x="${esq - 8}" y="${topoL + 4}" text-anchor="end" ${txt}>${brlCurto(tetoL)}</text>`;
  if (temNeg) b += `<text x="${esq - 8}" y="${topoL + altL + 4}" text-anchor="end" ${txt}>${brlCurto(-tetoL)}</text>`;
  dados.forEach((d, i) => {
    const l = d.rec - d.desp, h = Math.max(Math.abs(l) * esc2, l === 0 ? 0 : 2), x = esq + i * passo + (passo - 28) / 2;
    if (l !== 0) b += `<path class="marca" d="${l > 0 ? barraCima(x, zero - h, 28, h, 4) : barraBaixo(x, zero, 28, h, 4)}" fill="${COR_LUCRO}"><title>Lucro em ${mesBR(d.mes)}: ${brl(l)}</title></path>`;
    b += `<text x="${esq + i * passo + passo / 2}" y="${l >= 0 ? zero - h - 5 : zero + h + 13}" text-anchor="middle" font-family="Montserrat, sans-serif" font-size="10.5" fill="#E9E5DA">${brlCurto(l)}</text>`;
  });
  const altTotalL = topoL + altL + (temNeg ? 18 : 8);
  return `<div class="legenda"><span><i style="background:${COR_REC}"></i>Receitas recebidas</span><span><i style="background:${COR_DESP}"></i>Despesas pagas</span></div>
    <div class="grafico"><svg role="img" aria-label="Receitas recebidas e despesas pagas por mês; os valores estão na tabela de fluxo de caixa" viewBox="0 0 ${larg} ${topoA + altA + 24}" width="${larg}" height="${topoA + altA + 24}">${a}</svg></div>
    <h3>Lucro por mês</h3>
    <div class="grafico"><svg role="img" aria-label="Lucro por mês; os valores estão na tabela de fluxo de caixa" viewBox="0 0 ${larg} ${altTotalL}" width="${larg}" height="${altTotalL}">${b}</svg></div>`;
}

async function financeiro(id) { return telaFinanceiro({ escopo: 'campo', campoId: id }); }
async function financeiroGeral() { return telaFinanceiro({ escopo: 'geral' }); }
async function financeiroEvento(id) {
  if (!exigirLogin()) return;
  const e = await q(sb.from('eventos').select('id, titulo, campo_id').eq('id', id).maybeSingle());
  if (!e) return negado('Jogo não encontrado ou não liberado para o seu login.');
  return telaFinanceiro({ escopo: 'evento', campoId: e.campo_id, eventoId: id, evento: e });
}

async function telaFinanceiro({ escopo, campoId, eventoId, evento }) {
  if (!exigirLogin()) return;
  let podeEditar = false, souGerente = false;
  if (escopo === 'geral') {
    if (!ehAdmin()) return negado('Apenas o Admin Master acessa o financeiro geral.');
  } else {
    // Permissões, cadastro do campo e parcelas fixas do mês saem juntos
    const [ver, editar, ger] = await Promise.all([q(sb.rpc('pode_ver_financeiro', { p_campo: campoId })), q(sb.rpc('pode_editar_financeiro', { p_campo: campoId })), q(sb.rpc('gerente_do_campo', { p_campo: campoId })),
      sb.rpc('gerar_recorrencias', { p_campo: campoId })]);
    if (!ver) return negado(ehAdmin() ? 'O Comando deste campo não compartilhou o financeiro com a plataforma.' : 'O financeiro deste campo não está liberado para o seu login.');
    podeEditar = editar; souGerente = ger;
  }
  const cs = await q(escopo === 'geral' ? sb.from('campos').select('id, nome, financeiro_visivel_plataforma').order('nome') : sb.from('campos').select('id, nome, financeiro_visivel_plataforma').eq('id', campoId));
  if (escopo === 'geral') await Promise.all(cs.map((c) => sb.rpc('gerar_recorrencias', { p_campo: c.id }))); // cria as parcelas do mês das despesas fixas, se faltarem
  const doCampo = (c) => (escopo === 'geral' ? c : c.eq('campo_id', campoId));
  const [lancsTodos, ingsTodos, evs, catsTodas, alugs] = await Promise.all([
    q(doCampo(sb.from('lancamentos').select('*')).order('created_at', { ascending: false })),
    q(sb.rpc('financeiro_ingressos', { p_campo: escopo === 'geral' ? null : campoId })),
    q(doCampo(sb.from('eventos').select('id, titulo, campo_id, data_inicio')).order('data_inicio', { ascending: false })),
    q(sb.from('categorias_financeiras').select('*').order('nome')),
    q(sb.rpc('financeiro_alugueis', { p_campo: escopo === 'geral' ? null : campoId })),
  ]);
  alugs.forEach((a) => ingsTodos.push({ ...a, situacao: 'aluguel' }));
  const lancs = escopo === 'evento' ? lancsTodos.filter((l) => l.evento_id === eventoId) : lancsTodos;
  const ings = escopo === 'evento' ? ingsTodos.filter((i) => i.evento_id === eventoId) : ingsTodos;
  const cats = catsTodas.filter((c) => !c.campo_id || escopo === 'geral' || c.campo_id === campoId);
  const nomesCat = (tipo) => [...new Set(cats.filter((c) => c.tipo === tipo).map((c) => c.nome))];
  const nomeCampo = (id) => cs.find((c) => c.id === id)?.nome || '';
  const nomeEvento = (id) => evs.find((e) => e.id === id)?.titulo || '';
  const mov = movimentos(lancs, ings);
  const todasCategorias = [...new Set(mov.map((x) => x.categoria))].sort((a, b) => a.localeCompare(b));
  const campoAtual = cs[0];
  const titulo = escopo === 'geral' ? 'Financeiro geral' : escopo === 'campo' ? `Financeiro · ${esc(campoAtual?.nome || '')}` : `Financeiro do jogo · ${esc(evento.titulo)}`;
  const voltar = escopo === 'geral' ? ['#/painel', 'Painel'] : escopo === 'campo' ? ['#/painel/campo/' + campoId, campoAtual?.nome || 'Campo'] : ['#/painel/evento/' + eventoId, evento.titulo];
  const intro = escopo === 'geral' ? 'Consolidação dos campos que compartilharam o financeiro com a plataforma. Cada campo controla o próprio financeiro e decide se compartilha; nada é lançado em dobro.'
    : escopo === 'campo' ? 'Tudo o que entra e sai neste campo: ingressos dos jogos, patrocínios, despesas fixas e contas avulsas.'
    : 'Inscrições, receitas extras e despesas deste jogo. Tudo o que é lançado aqui entra sozinho no financeiro do campo.';
  const selCat = (id, tipo) => `<select id="${id}">${opcoes(nomesCat(tipo))}</select>`;

  app.innerHTML = `<a class="voltar" href="${voltar[0]}">← ${esc(voltar[1])}</a><h1>${titulo}</h1><p class="sub">${intro}</p>
    <div class="caixa"><div class="campos-form">
      <label>De<input type="date" id="f-de"></label><label>Até<input type="date" id="f-ate"></label>
      ${escopo === 'geral' ? `<label>Campo<select id="f-campo"><option value="">Todos os campos</option>${cs.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>` : ''}
      ${escopo !== 'evento' ? `<label>Jogo<select id="f-evento"><option value="">Todos</option><option value="-">Sem jogo</option>${evs.map((e) => `<option value="${e.id}">${esc(e.titulo)}</option>`).join('')}</select></label>` : ''}
      <label>Categoria<select id="f-cat"><option value="">Todas</option>${opcoes(todasCategorias)}</select></label>
      <label>Tipo<select id="f-tipo"><option value="">Receitas e despesas</option><option value="receita">Só receitas</option><option value="despesa">Só despesas</option></select></label>
      <label>Situação<select id="f-sit"><option value="">Todas</option><option value="recebido">Recebido ou pago</option><option value="pendente">Pendente</option><option value="previsto">Previsto</option></select></label>
    </div><div class="acoes"><button class="btn sec mini" type="button" id="f-limpar">Limpar filtros</button>
      <button class="btn sec mini" type="button" id="f-csv">Exportar movimentações (CSV)</button>
      <button class="btn sec mini" type="button" id="f-csv-fluxo">Exportar fluxo de caixa (CSV)</button>
      <button class="btn sec mini" type="button" id="f-pdf">Exportar relatório (PDF)</button></div></div>
    <div class="stats" id="f-stats"></div>
    <div class="caixa"><h2>Receitas, despesas e lucro por mês</h2><div id="f-grafico"></div></div>
    <div class="caixa"><h2>Fluxo de caixa</h2><div class="tabela-box"><table><thead><tr><th>Mês</th><th>Entradas</th><th>Saídas</th><th>Saldo do mês</th><th>Acumulado</th></tr></thead><tbody id="f-fluxo"></tbody></table></div>
      <p class="vazio" id="f-fluxo-nota"></p></div>
    <div id="f-quebra"></div>
    ${podeEditar ? `<div class="caixa"><h2>Novo lançamento manual</h2><form id="f-novo"><div class="campos-form">
        ${escopo === 'geral' ? `<label>Campo<select id="n-campo" required>${cs.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>` : ''}
        <label>Tipo<select id="n-tipo"><option value="despesa">Despesa</option><option value="receita">Receita</option></select></label>
        <label>Categoria${selCat('n-cat', 'despesa')}</label>
        <label>Descrição<input id="n-desc" required></label>
        <label>Valor (R$)<input type="number" id="n-valor" min="0.01" step="0.01" required></label>
        <label>Vencimento ou data prevista<input type="date" id="n-venc"></label>
        ${escopo !== 'evento' ? `<label>Jogo (opcional)<select id="n-evento"><option value="">Sem jogo</option>${evs.map((e) => `<option value="${e.id}" data-campo="${e.campo_id}">${esc(e.titulo)}</option>`).join('')}</select></label>` : ''}
        <label>Comprovante (opcional, até 5 MB)<input type="file" id="n-anexo" accept="image/jpeg,image/png,image/webp,application/pdf"></label>
      </div><label class="inline"><input type="checkbox" id="n-pago"> Já está pago ou recebido</label>
      <button class="btn" type="submit">Lançar</button></form></div>` : ''}
    <div class="caixa"><h2>Movimentações</h2>
      <div class="tabela-box"><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Origem</th><th>Valor</th><th>Situação</th><th>Ações</th></tr></thead><tbody id="f-linhas"></tbody></table></div>
      <input type="file" id="f-arquivo" accept="image/jpeg,image/png,image/webp,application/pdf" hidden></div>
    <div id="f-extras"></div>`;

  let csvMov = [], csvFluxo = [];
  const desenhar = () => {
    const f = { de: $('#f-de').value, ate: $('#f-ate').value, campo: $('#f-campo')?.value || '', evento: $('#f-evento')?.value || '', cat: $('#f-cat').value, tipo: $('#f-tipo').value, sit: $('#f-sit').value };
    const lista = mov.filter((x) => (!f.de || String(x.data) >= f.de) && (!f.ate || String(x.data) <= f.ate) && (!f.campo || x.campo_id === f.campo)
      && (!f.evento || (f.evento === '-' ? !x.evento_id : x.evento_id === f.evento)) && (!f.cat || x.categoria === f.cat) && (!f.tipo || x.tipo === f.tipo) && (!f.sit || x.situacao === f.sit));
    const t = totais(lista);
    const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
    const linha = (rot, v, cls = '') => `<div class="fp-linha ${cls}"><span>${rot}</span><b>${v}</b></div>`;
    const recTot = t.recRecebido + t.recPendente + t.recPrevisto, despTot = t.despRecebido + t.despPendente + t.despPrevisto;
    const margem = t.recRecebido > 0 ? Math.round((t.lucro / t.recRecebido) * 100) : 0;
    const insc = escopo === 'evento' ? `<div class="fp-insc"><span><b>${t.inscPagas}</b> inscrições pagas</span><span><b>${t.inscPendentes}</b> pendentes</span></div>` : '';
    $('#f-stats').innerHTML = `${insc}<div class="fp">
      <section class="fp-card fp-lucro ${t.lucro < 0 ? 'neg' : ''}"><small>Lucro líquido realizado</small><strong>${brl(t.lucro)}</strong>
        <em>${t.recRecebido > 0 ? `Margem de ${margem}% sobre o que entrou` : 'Sem receitas recebidas no período'}</em>
        <div class="fp-proj"><span>Resultado projetado</span><b>${brl(t.projetado)}</b></div><p>Projetado = realizado + tudo que ainda vai entrar e sair.</p></section>
      <section class="fp-card fp-ent"><small><i></i>Entradas</small><strong>${brl(t.recRecebido)}</strong><em>recebidas</em>
        <div class="fp-barra"><span style="width:${pct(t.recRecebido, recTot)}%"></span></div>
        ${linha('A receber (pendente)', brl(t.recPendente))}${linha('Receitas previstas', brl(t.recPrevisto))}${linha('Total do período', brl(recTot), 'tot')}</section>
      <section class="fp-card fp-sai"><small><i></i>Saídas</small><strong>${brl(t.despRecebido)}</strong><em>pagas</em>
        <div class="fp-barra"><span style="width:${pct(t.despRecebido, despTot)}%"></span></div>
        ${linha('A pagar (pendente)', brl(t.despPendente))}${linha('Despesas previstas', brl(t.despPrevisto))}${linha('Total do período', brl(despTot), 'tot')}</section></div>`;
    const meses = porMes(lista);
    $('#f-grafico').innerHTML = graficoMensal(meses);
    let acum = 0; csvFluxo = [['Mês', 'Entradas (R$)', 'Saídas (R$)', 'Saldo do mês (R$)', 'Acumulado (R$)']];
    const dec = (c) => (c / 100).toFixed(2).replace('.', ',');
    $('#f-fluxo').innerHTML = meses.map((m) => { acum += m.rec - m.desp; csvFluxo.push([mesBR(m.mes), dec(m.rec), dec(m.desp), dec(m.rec - m.desp), dec(acum)]);
      return `<tr><td>${mesBR(m.mes)}</td><td>${brl(m.rec)}</td><td>${brl(m.desp)}</td><td>${sinal(m.rec - m.desp)}</td><td>${sinal(acum)}</td></tr>`; }).join('') || '<tr><td colspan="5" class="vazio">Nenhuma entrada ou saída realizada no período.</td></tr>';
    $('#f-fluxo-nota').textContent = `O fluxo de caixa conta só o que já foi recebido ou pago. Ainda em aberto: ${brl(t.recPendente + t.recPrevisto)} a receber e ${brl(t.despPendente + t.despPrevisto)} a pagar.`;

    // Quebra por evento (campo e geral) e por campo (geral), sempre sobre a mesma lista filtrada
    let quebra = '';
    const linhaGrupo = (nome, link, itens) => { const g = totais(itens); return `<tr><td>${link ? `<a href="${link}">${esc(nome)}</a>` : esc(nome)}</td><td>${g.inscPagas}</td><td>${g.inscPendentes}</td><td>${brl(g.recRecebido)}</td><td>${brl(g.despRecebido)}</td><td>${sinal(g.lucro)}</td><td>${brl(g.recPendente + g.recPrevisto)}</td><td>${brl(g.despPendente + g.despPrevisto)}</td></tr>`; };
    const cab = (rot) => `<thead><tr><th>${rot}</th><th>Inscr. pagas</th><th>Inscr. pendentes</th><th>Receitas</th><th>Despesas</th><th>Lucro</th><th>A receber</th><th>A pagar</th></tr></thead>`;
    if (escopo === 'geral') quebra += `<div class="caixa"><h2>Resultado por campo</h2><div class="tabela-box"><table>${cab('Campo')}<tbody>${cs.map((c) => (c.financeiro_visivel_plataforma ? linhaGrupo(c.nome, '#/painel/campo/' + c.id + '/financeiro', lista.filter((x) => x.campo_id === c.id)) : `<tr><td>${esc(c.nome)}</td><td colspan="7" class="vazio">Financeiro não compartilhado pelo campo</td></tr>`)).join('')}</tbody></table></div></div>`;
    if (escopo !== 'evento') {
      const comMov = evs.filter((e) => lista.some((x) => x.evento_id === e.id));
      quebra += `<div class="caixa"><h2>Resultado por jogo</h2>${comMov.length ? `<div class="tabela-box"><table>${cab('Jogo')}<tbody>${comMov.map((e) => linhaGrupo(e.titulo, '#/painel/evento/' + e.id + '/financeiro', lista.filter((x) => x.evento_id === e.id))).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum jogo com movimentação no período.</p>'}</div>`;
    }
    $('#f-quebra').innerHTML = quebra;

    csvMov = [['Data', 'Campo', 'Jogo', 'Tipo', 'Categoria', 'Descrição', 'Origem', 'Situação', 'Valor (R$)']];
    $('#f-linhas').innerHTML = lista.map((x) => {
      const desp = x.tipo === 'despesa';
      const sit = x.situacao === 'recebido' ? [desp ? 'Pago' : 'Recebido', 'ok'] : x.situacao === 'previsto' ? ['Previsto', 'cinza'] : x.vencida ? ['Vencida', 'vermelho'] : ['Pendente', 'alerta'];
      csvMov.push([diaBR(x.data), nomeCampo(x.campo_id), nomeEvento(x.evento_id), desp ? 'Despesa' : 'Receita', x.categoria, x.descricao, ORIGENS[x.origem], sit[0], dec((desp ? -1 : 1) * x.valor)]);
      const l = x.l; let acoes = '';
      if (l && podeEditar) acoes += `<button class="btn mini" type="button" data-f-pago="${l.id}">${l.pago ? 'Desfazer' : desp ? 'Marcar como paga' : 'Marcar como recebida'}</button>`;
      if (l?.anexo_path) acoes += `<button class="btn sec mini" type="button" data-f-ver="${esc(l.anexo_path)}">Ver comprovante</button>`;
      else if (l && podeEditar) acoes += `<button class="btn sec mini" type="button" data-f-anexar="${l.id}">Anexar comprovante</button>`;
      if (l && podeEditar && l.origem === 'manual') acoes += `<button class="btn sec mini" type="button" data-f-del="${l.id}">Excluir</button>`;
      const sub = [escopo === 'geral' ? nomeCampo(x.campo_id) : '', escopo !== 'evento' ? nomeEvento(x.evento_id) : ''].filter(Boolean).join(' · ');
      return `<tr><td>${diaBR(x.data)}</td><td>${esc(x.descricao)}${sub ? `<br><span class="vazio">${esc(sub)}</span>` : ''}</td><td>${esc(x.categoria)}</td><td>${ORIGENS[x.origem]}</td>
        <td>${sinal((desp ? -1 : 1) * x.valor)}</td><td><span class="chip ${sit[1]}">${sit[0]}</span></td><td><div class="acoes">${acoes}</div></td></tr>`;
    }).join('') || '<tr><td colspan="7" class="vazio">Nenhuma movimentação com estes filtros.</td></tr>';

    $$('[data-f-pago]').forEach((b) => b.addEventListener('click', async () => {
      const l = lancs.find((y) => y.id === b.dataset.fPago);
      try { await q(sb.from('lancamentos').update({ pago: !l.pago, pago_em: l.pago ? null : hojeISO() }).eq('id', l.id)); rotear(); } catch (e) { falha(e); }
    }));
    $$('[data-f-del]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar exclusão'; return; }
      try { await q(sb.from('lancamentos').delete().eq('id', b.dataset.fDel)); aviso('Lançamento excluído.'); rotear(); } catch (e) { falha(e); }
    }));
    $$('[data-f-ver]').forEach((b) => b.addEventListener('click', async () => {
      const { data, error } = await sb.storage.from('financeiro').createSignedUrl(b.dataset.fVer, 300);
      if (error) return falha(error);
      b.outerHTML = `<a class="btn sec mini" href="${esc(data.signedUrl)}" target="_blank" rel="noopener">Abrir comprovante</a>`;
    }));
    $$('[data-f-anexar]').forEach((b) => b.addEventListener('click', () => { $('#f-arquivo').dataset.alvo = b.dataset.fAnexar; $('#f-arquivo').click(); }));
  };

  const enviarAnexo = async (arquivo, lanc) => {
    if (arquivo.size > 5 * 1024 * 1024) throw new Error('Arquivo maior que 5 MB.');
    const ext = (arquivo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const caminho = `${lanc.campo_id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from('financeiro').upload(caminho, arquivo, { contentType: arquivo.type });
    if (error) throw error;
    await q(sb.from('lancamentos').update({ anexo_path: caminho }).eq('id', lanc.id));
  };

  ['#f-de', '#f-ate', '#f-campo', '#f-evento', '#f-cat', '#f-tipo', '#f-sit'].forEach((s) => $(s)?.addEventListener('change', desenhar));
  $('#f-limpar').addEventListener('click', () => { ['#f-de', '#f-ate', '#f-campo', '#f-evento', '#f-cat', '#f-tipo', '#f-sit'].forEach((s) => { if ($(s)) $(s).value = ''; }); desenhar(); });
  const sufixo = (escopo === 'geral' ? 'geral' : (escopo === 'campo' ? campoAtual?.nome : evento.titulo) || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-');
  $('#f-csv').addEventListener('click', () => baixarCsv(`movimentacoes-${sufixo}.csv`, csvMov));
  $('#f-csv-fluxo').addEventListener('click', () => baixarCsv(`fluxo-de-caixa-${sufixo}.csv`, csvFluxo));
  $('#f-pdf').addEventListener('click', async () => {
    const texto = (sel) => [...document.querySelectorAll(sel)].map((el) => el.innerText.trim());
    const cartoes = [...document.querySelectorAll('#app .stats .stat')].slice(0, 8).map((el) => [el.querySelector('span')?.innerText || '', el.querySelector('b')?.innerText || '']);
    const periodo = ($('#f-de').value || $('#f-ate').value) ? `Período: ${$('#f-de').value ? diaBR($('#f-de').value) : 'início'} a ${$('#f-ate').value ? diaBR($('#f-ate').value) : 'hoje'}` : 'Todo o período';
    try { await exportarPdf(`financeiro-${sufixo}.pdf`, texto('#app h1')[0] || 'Financeiro', periodo, cartoes, csvMov[0], csvMov.slice(1)); } catch (e) { falha(e); }
  });
  $('#f-arquivo').addEventListener('change', async (ev) => {
    const arq = ev.target.files[0], l = lancs.find((y) => y.id === ev.target.dataset.alvo);
    if (!arq || !l) return;
    try { await enviarAnexo(arq, l); aviso('Comprovante anexado.'); rotear(); } catch (e) { falha(e); }
  });
  if (podeEditar) {
    $('#n-tipo').addEventListener('change', () => { $('#n-cat').innerHTML = opcoes(nomesCat($('#n-tipo').value)); });
    $('#f-novo').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const botao = $('button[type=submit]', ev.target); botao.disabled = true;
      const eventoSel = escopo === 'evento' ? eventoId : ($('#n-evento').value || null);
      const campoSel = escopo === 'geral' ? $('#n-campo').value : campoId;
      if (escopo === 'geral' && eventoSel && evs.find((e) => e.id === eventoSel)?.campo_id !== campoSel) { botao.disabled = false; return aviso('O jogo escolhido não é do campo selecionado.', true); }
      const pago = $('#n-pago').checked;
      try {
        const novo = await q(sb.from('lancamentos').insert({ campo_id: campoSel, evento_id: eventoSel, tipo: $('#n-tipo').value, categoria: $('#n-cat').value,
          descricao: $('#n-desc').value.trim(), valor_centavos: Math.round(parseFloat($('#n-valor').value) * 100), vencimento: $('#n-venc').value || null,
          pago, pago_em: pago ? hojeISO() : null, criado_por: user.id }).select().single());
        const arq = $('#n-anexo').files[0];
        if (arq) await enviarAnexo(arq, novo);
        aviso('Lançamento registrado.'); rotear();
      } catch (e) { falha(e); botao.disabled = false; }
    });
  }
  desenhar();
  app.insertAdjacentHTML('beforeend', '<div id="f-fase2"></div>');
  financeiroFase2({ escopo, campoId, eventoId, podeEditar, lancs, evs }).catch(falha);
  if (escopo !== 'evento') await extrasFinanceiro({ escopo, campoId, podeEditar, cats, nomesCat, souGerente, compartilhado: !!campoAtual?.financeiro_visivel_plataforma });
}

// Despesas fixas, categorias, permissões e histórico (níveis campo e geral)
async function extrasFinanceiro({ escopo, campoId, podeEditar, cats, nomesCat, souGerente, compartilhado }) {
  const alvo = $('#f-extras'); let html = '';
  const tabelasFin = ['lancamentos', 'recorrencias', 'categorias_financeiras', 'financeiro_permissoes'];
  const [recs, perms, logs] = await Promise.all([
    escopo === 'campo' ? q(sb.from('recorrencias').select('*').eq('campo_id', campoId).order('created_at')) : [],
    [],
    q((escopo === 'campo' ? sb.from('auditoria').select('*').eq('campo_id', campoId) : sb.from('auditoria').select('*')).in('tabela', tabelasFin).order('quando', { ascending: false }).limit(60)),
  ]);
  const idsQuem = [...new Set(logs.map((l) => l.quem).filter(Boolean))];
  const pessoas = idsQuem.length ? await q(sb.from('profiles').select('id, nome').in('id', idsQuem)) : [];

  if (escopo === 'campo') {
    html += `<div class="caixa"><h2>Despesas e receitas fixas</h2>
      <p class="vazio">Todo mês o sistema cria sozinho o lançamento de cada item ativo, com vencimento no dia escolhido.</p>
      ${recs.length ? `<div class="tabela-box"><table><thead><tr><th>Descrição</th><th>Categoria</th><th>Valor</th><th>Vence dia</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
        ${recs.map((r) => `<tr><td>${esc(r.descricao)}</td><td>${esc(r.categoria)}</td><td>${sinal((r.tipo === 'despesa' ? -1 : 1) * r.valor_centavos)}</td><td>${r.dia_vencimento}</td>
          <td><span class="chip ${r.ativo ? 'ok' : 'cinza'}">${r.ativo ? 'Ativa' : 'Pausada'}</span></td>
          <td><div class="acoes">${podeEditar ? `<button class="btn sec mini" type="button" data-rec-ativo="${r.id}">${r.ativo ? 'Pausar' : 'Reativar'}</button><button class="btn sec mini" type="button" data-rec-del="${r.id}">Excluir</button>` : ''}</div></td></tr>`).join('')}
        </tbody></table></div>` : '<p class="vazio">Nenhuma despesa ou receita fixa cadastrada.</p>'}
      ${podeEditar ? `<form id="rec-novo"><div class="campos-form">
        <label>Tipo<select id="r-tipo"><option value="despesa">Despesa fixa</option><option value="receita">Receita fixa</option></select></label>
        <label>Categoria<select id="r-cat">${opcoes(nomesCat('despesa'))}</select></label>
        <label>Descrição<input id="r-desc" required></label>
        <label>Valor mensal (R$)<input type="number" id="r-valor" min="0.01" step="0.01" required></label>
        <label>Dia do vencimento (1 a 28)<input type="number" id="r-dia" min="1" max="28" step="1" value="10" required></label>
      </div><button class="btn" type="submit">Cadastrar item fixo</button></form>` : ''}</div>`;
  }
  const proprias = cats.filter((c) => (escopo === 'geral' ? !c.campo_id : c.campo_id === campoId));
  if (podeEditar || escopo === 'geral') html += `<div class="caixa"><h2>${escopo === 'geral' ? 'Categorias padrão da plataforma' : 'Categorias deste campo'}</h2>
    ${escopo === 'campo' ? '<p class="vazio">As categorias padrão da plataforma já valem para todos os campos. Aqui ficam as que só este campo usa.</p>' : ''}
    <div class="acoes">${proprias.map((c) => `<span class="chip ${c.tipo === 'receita' ? '' : 'alerta'}">${esc(c.nome)} · ${c.tipo}<button type="button" class="x" aria-label="Remover categoria ${esc(c.nome)}" data-cat-del="${c.id}">×</button></span>`).join('') || '<span class="vazio">Nenhuma categoria própria.</span>'}</div>
    <form id="cat-nova"><div class="campos-form"><label>Tipo<select id="c-tipo"><option value="despesa">Despesa</option><option value="receita">Receita</option></select></label>
      <label>Nome da categoria<input id="c-nome" required minlength="2" maxlength="60"></label></div><button class="btn sec" type="submit">Adicionar categoria</button></form></div>`;
  if (escopo === 'campo' && podeEditar && !ehAdmin()) html += `<div class="caixa"><h2>Quem pode ver este financeiro</h2>
    <p class="vazio">Este financeiro é do campo. A plataforma só enxerga se você compartilhar.</p>
    <label class="inline"><input type="checkbox" id="fin-compartilhar"${compartilhado ? ' checked' : ''}> <span>Compartilhar o financeiro deste campo com a administração da plataforma (Admin Master), só para consulta</span></label>
    <p class="vazio">Para liberar o financeiro a um colaborador, use "Equipe e permissões" na página do campo.</p></div>`;
  const ROT = { lancamentos: 'lançamento', recorrencias: 'item fixo', categorias_financeiras: 'categoria', financeiro_permissoes: 'permissão' };
  const resumo = (l) => {
    const d = l.depois || {}, a = l.antes || {};
    if (l.acao === 'alterou') {
      if ('pago' in d) return d.pago ? 'marcou como pago ou recebido' : 'desfez o pagamento';
      if ('anexo_path' in d) return 'anexou comprovante';
      if ('ativo' in d) return d.ativo ? 'reativou' : 'pausou';
      return 'alterou: ' + Object.keys(d).join(', ');
    }
    const o = l.acao === 'criou' ? d : a;
    return `${l.acao} ${ROT[l.tabela] || ''}: ${o.descricao || o.nome || ''}${o.valor_centavos ? ' · ' + brl(o.valor_centavos) : ''}`;
  };
  html += `<div class="caixa"><h2>Histórico de movimentações</h2>${logs.length ? `<div class="tabela-box"><table><thead><tr><th>Quando</th><th>Quem</th><th>O que fez</th></tr></thead><tbody>
    ${logs.map((l) => `<tr><td>${dataBR(l.quando)}</td><td>${esc(pessoas.find((p) => p.id === l.quem)?.nome || 'Sistema')}</td><td>${esc(resumo(l))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhuma movimentação registrada ainda.</p>'}</div>`;
  alvo.innerHTML = html;

  $('#fin-compartilhar')?.addEventListener('change', async (ev) => {
    try { await q(sb.from('campos').update({ financeiro_visivel_plataforma: ev.target.checked }).eq('id', campoId)); aviso(ev.target.checked ? 'Financeiro compartilhado com a plataforma.' : 'A plataforma não vê mais o financeiro deste campo.'); }
    catch (e) { ev.target.checked = !ev.target.checked; falha(e); }
  });
  $('#r-tipo')?.addEventListener('change', () => { $('#r-cat').innerHTML = opcoes(nomesCat($('#r-tipo').value)); });
  $('#rec-novo')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await q(sb.from('recorrencias').insert({ campo_id: campoId, tipo: $('#r-tipo').value, categoria: $('#r-cat').value, descricao: $('#r-desc').value.trim(),
        valor_centavos: Math.round(parseFloat($('#r-valor').value) * 100), dia_vencimento: parseInt($('#r-dia').value, 10), criado_por: user.id }));
      aviso('Item fixo cadastrado. Os lançamentos deste mês e do próximo já foram criados.'); rotear();
    } catch (e) { falha(e); }
  });
  $$('[data-rec-ativo]').forEach((b) => b.addEventListener('click', async () => {
    const r = recs.find((x) => x.id === b.dataset.recAtivo);
    try { await q(sb.from('recorrencias').update({ ativo: !r.ativo }).eq('id', r.id)); rotear(); } catch (e) { falha(e); }
  }));
  $$('[data-rec-del]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar exclusão'; return; }
    try { await q(sb.from('recorrencias').delete().eq('id', b.dataset.recDel)); aviso('Item fixo excluído. Os lançamentos já criados continuam no financeiro.'); rotear(); } catch (e) { falha(e); }
  }));
  $('#cat-nova')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await q(sb.from('categorias_financeiras').insert({ campo_id: escopo === 'geral' ? null : campoId, tipo: $('#c-tipo').value, nome: $('#c-nome').value.trim() })); aviso('Categoria adicionada.'); rotear(); }
    catch (e) { aviso(/duplicate|unique/i.test(e.message) ? 'Esta categoria já existe.' : e.message, true); }
  });
  $$('[data-cat-del]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('categorias_financeiras').delete().eq('id', b.dataset.catDel)); aviso('Categoria removida. Os lançamentos antigos mantêm o nome.'); rotear(); } catch (e) { falha(e); }
  }));
  $('#perm-nova')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const [u] = await q(sb.rpc('buscar_usuario_por_email', { p_email: $('#p-email').value }));
      if (!u) return aviso('Nenhum cadastro com este e-mail.', true);
      await q(sb.from('financeiro_permissoes').upsert({ campo_id: campoId, user_id: u.id, nivel: $('#p-nivel').value, concedido_por: user.id }));
      aviso('Acesso liberado para ' + (u.nome || u.email) + '.'); rotear();
    } catch (e) { falha(e); }
  });
  $$('[data-perm-del]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('financeiro_permissoes').delete().eq('campo_id', campoId).eq('user_id', b.dataset.permDel)); aviso('Acesso removido.'); rotear(); } catch (e) { falha(e); }
  }));
}
