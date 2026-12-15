/* Fase 22: Admin Master de verdade.
   O Admin cuida do SITE inteiro (Comandos, equipes, operadores, lojistas, campos e jogos);
   o que é do dia a dia de um campo (reservas pendentes, portaria...) fica com o Comando. */

const ehAreaAdmin = () => AREA === 'admin' && typeof ehAdmin === 'function' && ehAdmin();

// Menu lateral do Admin: grupos com título, sempre visível no computador
function menuAdminMaster() {
  return [
    { titulo: 'Visão geral' },
    { ic: 'painel', rot: 'Dashboard', href: '#/' },
    { titulo: 'Pessoas' },
    { ic: 'org', rot: 'Comandos', href: '#/painel/comandos' },
    { ic: 'usuarios', rot: 'Equipes dos campos', href: '#/painel/equipes-campos' },
    { ic: 'operador', rot: 'Operadores', href: '#/painel/operadores' },
    { ic: 'unidade', rot: 'Unidades (times)', href: '#/painel/unidades' },
    { ic: 'seguranca', rot: 'Usuários e papéis', href: '#/painel/usuarios' },
    { ic: 'usuarios', rot: 'Menores de idade', href: '#/painel/menores' },
    { titulo: 'Campos e jogos' },
    { ic: 'campo', rot: 'Campos', href: '#/painel/campos' },
    { ic: 'evento', rot: 'Jogos', href: '#/painel/jogos' },
    { ic: 'org', rot: 'Organizações', href: '#/painel/organizacoes' },
    { titulo: 'Lojas e parceiros' },
    { ic: 'comercial', rot: 'Lojistas', href: '#/painel/lojistas' },
    { ic: 'comercial', rot: 'Parceiros e fidelidade', sub: [{ rot: 'Patrocínio, lojas e fidelidade', href: '#/painel/parceiros' }, { rot: 'Vitrine, pacotes e lojas', href: '#/painel/vitrine' }, { rot: 'Espaços de patrocínio', href: '#/painel/anuncios' }] },
    { titulo: 'Dinheiro' },
    { ic: 'financeiro', rot: 'Receita da plataforma', href: '#/painel/plataforma' },
    { ic: 'financeiro', rot: 'Cobranças e planos', sub: [{ rot: 'Recebimentos (Asaas)', href: '#/painel/recebimentos' }, { rot: 'Planos e assinaturas', href: '#/painel/planos' }, { rot: 'Financeiro dos campos', href: '#/painel/financeiro' }] },
    { titulo: 'Comunidade' },
    { ic: 'comunidade', rot: 'Chamados de suporte', href: '#/painel/chamados' },
    { ic: 'moderacao', rot: 'Moderação', href: '#/painel/moderacao' },
    { ic: 'gamificacao', rot: 'Gamificação e pontos', sub: [{ rot: 'Gamificação e temporadas', href: '#/painel/gamificacao' }, { rot: 'Pontos e loja de trocas', href: '#/painel/pontos' }] },
    { titulo: 'Sistema' },
    { ic: 'metricas', rot: 'Métricas e marketing', sub: [{ rot: 'Métricas da plataforma', href: '#/painel/metricas' }, { rot: 'Marketing e rastreio', href: '#/painel/marketing' }] },
    { ic: 'historico', rot: 'Histórico de ações', href: '#/painel/historico' },
    { ic: 'historico', rot: 'Backup', href: '#/painel/backup' },
    { ic: 'seguranca', rot: 'Segurança da conta', href: '#/painel/seguranca' },
  ];
}

// Cabeçalho pequeno das páginas do Admin (sem a capa grande)
const topoAdmin = (titulo, apoio = '', acoes = '') => `<div class="adm-topo"><div><span class="adm-rot">Admin Master</span><h1>${titulo}</h1>${apoio ? `<p>${apoio}</p>` : ''}</div>${acoes ? `<div class="acoes">${acoes}</div>` : ''}</div>`;
const kpi = (rot, valor, extra = '', href = '') => `<${href ? `a href="${href}"` : 'div'} class="adm-kpi"><span>${rot}</span><b>${valor}</b>${extra ? `<small>${extra}</small>` : ''}</${href ? 'a' : 'div'}>`;
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// Barras simples (uma série por gráfico, um eixo só); o valor aparece ao passar o dedo/mouse
function barrasMes(serie, chave, titulo) {
  const max = Math.max(1, ...serie.map((s) => s[chave] || 0));
  const L = 300, A = 120, base = 100, larg = L / serie.length, b = Math.min(26, larg - 14);
  const barras = serie.map((s, i) => {
    const v = s[chave] || 0, h = Math.round((v / max) * 84), x = i * larg + (larg - b) / 2;
    const mes = MESES_CURTOS[Number(s.mes.slice(5)) - 1];
    const ultimo = i === serie.length - 1;
    return `<g class="adm-barra"><title>${mes}: ${numBR(v || 0)}</title>
      <rect class="alvo" x="${i * larg}" y="0" width="${larg}" height="${A}"/>
      ${h ? `<path d="M${x},${base} v-${Math.max(0, h - 4)} q0,-4 4,-4 h${b - 8} q4,0 4,4 v${Math.max(0, h - 4)} z" class="${ultimo ? 'atual' : ''}"/>` : `<rect x="${x}" y="${base - 1}" width="${b}" height="1" class="zero"/>`}
      <text x="${x + b / 2}" y="${base - h - 5}" class="val${ultimo ? '' : ' so-hover'}">${numBR(v || 0)}</text>
      <text x="${x + b / 2}" y="${A - 4}" class="mes">${mes}</text></g>`;
  }).join('');
  return `<div class="adm-graf"><h3>${titulo}</h3><svg viewBox="0 0 ${L} ${A}" role="img" aria-label="${titulo}"><line x1="0" x2="${L}" y1="${base}" y2="${base}" class="eixo"/>${barras}</svg>
    <table class="so-leitor"><tbody>${serie.map((s) => `<tr><td>${s.mes}</td><td>${s[chave] || 0}</td></tr>`).join('')}</tbody></table></div>`;
}

const chipCampo = (c) => `<a class="adm-campo" href="#/painel/campo/${c.id}">${esc(c.nome)}${!c.aprovado ? ' <span class="chip alerta">aprovar</span>' : !c.ativo ? ' <span class="chip">oculto</span>' : ''}</a>`;

/* ---------------- Dashboard ---------------- */
async function painelAdminMaster() {
  const [d, fat] = await Promise.all([q(sb.rpc('admin_painel')), sb.auth.mfa.listFactors().catch(() => ({}))]);
  const t = d.totais, p = d.pendencias;
  const sem2fa = !((fat.data?.totp || []).some((f) => f.status === 'verified'));
  const pend = [
    [p.campos_aprovar, 'campo(s) aguardando aprovação', '#/painel/campos'],
    [p.chamados, 'chamado(s) de suporte abertos', '#/painel/chamados'],
    [p.denuncias, 'denúncia(s) para moderar', '#/painel/moderacao'],
    [p.menores, 'cadastro(s) de menor para conferir', '#/painel/menores'],
    [p.assinaturas, 'assinatura(s) aguardando pagamento', '#/painel/planos'],
    [p.lojas_atrasadas, 'fatura(s) de loja atrasadas', '#/painel/lojistas'],
    [p.comandos_sem_campo, 'Comando(s) sem campo liberado', '#/painel/comandos'],
  ].filter(([n]) => n > 0);
  app.innerHTML = `${topoAdmin('Visão geral do site', 'Como está a plataforma inteira: pessoas, campos, lojas e vendas.')}
    ${sem2fa ? '<p class="adm-aviso"><span class="chip alerta">Segurança</span> Sua conta está só com senha. <a href="#/painel/seguranca">Ativar verificação em duas etapas</a></p>' : ''}
    <div class="adm-kpis">
      ${kpi('Operadores', numBR(t.operadores || 0), `+${numBR(t.operadores_30d || 0)} em 30 dias`, '#/painel/operadores')}
      ${kpi('Comandos', numBR(t.comandos || 0), `${numBR(t.campos_ativos || 0)} de ${numBR(t.campos || 0)} campos ativos`, '#/painel/comandos')}
      ${kpi('Equipes dos campos', numBR(t.equipe_campos || 0), 'portaria, árbitros e apoio', '#/painel/equipes-campos')}
      ${kpi('Unidades', numBR(t.unidades || 0), 'times de operadores', '#/painel/unidades')}
      ${kpi('Lojistas', numBR(t.lojistas || 0), `${numBR(t.patrocinadores || 0)} patrocinador(es)`, '#/painel/lojistas')}
      ${kpi('Jogos marcados', numBR(t.jogos_futuros || 0), 'daqui para frente', '#/painel/jogos')}
      ${kpi('Ingressos vendidos', numBR(t.ingressos_vendidos || 0), `${numBR(t.ingressos_30d || 0)} em 30 dias`)}
      ${kpi('Vendas em 30 dias', brl(t.vendido_30d_centavos), 'ingressos pagos nos campos', '#/painel/financeiro')}
    </div>
    <div class="adm-duas">
      <div class="caixa adm-pend"><h2>Precisa de você</h2>
        ${pend.length ? `<ul>${pend.map(([n, txt, href]) => `<li><a href="${href}"><b>${n}</b><span>${txt}</span>${ic('seta')}</a></li>`).join('')}</ul>` : '<p class="vazio">Tudo em dia. Nenhuma pendência da plataforma.</p>'}
      </div>
      <div class="caixa"><h2>Últimos 6 meses</h2><div class="adm-grafs">
        ${barrasMes(d.serie || [], 'cadastros', 'Cadastros novos')}
        ${barrasMes(d.serie || [], 'ingressos', 'Ingressos vendidos')}
        ${barrasMes(d.serie || [], 'jogos', 'Jogos realizados')}
      </div></div>
    </div>
    <div class="caixa"><div class="linha"><h2>Comandos e suas equipes</h2><a class="btn sec mini" href="#/painel/comandos">Ver todos</a></div>
      ${tabelaComandos(d.comandos || [])}</div>`;
}

function tabelaComandos(lista) {
  if (!lista.length) return '<p class="vazio">Nenhum Comando cadastrado. Crie em Usuários e papéis.</p>';
  return `<div class="tabela-box"><table class="adm-tab"><thead><tr><th>Comando</th><th>Campos</th><th>Equipe</th><th>Jogos marcados</th><th>Ingressos</th><th></th></tr></thead><tbody>
    ${lista.map((c) => `<tr><td><b>${esc(c.nome)}</b><small class="cod">#${c.codigo ?? '-----'}</small><br><span class="vazio">${esc(c.email || '')}</span></td>
      <td>${c.campos.length ? c.campos.map(chipCampo).join('') : '<span class="chip alerta">Sem campo</span>'}</td>
      <td><a href="#/painel/equipes-campos?comando=${c.id}">${numBR(c.equipe || 0)} pessoa(s)</a></td><td>${numBR(c.jogos_futuros || 0)}</td><td>${numBR(c.ingressos || 0)}</td>
      <td><a class="btn sec mini" href="#/painel/usuario/${c.id}">Abrir ficha</a></td></tr>`).join('')}</tbody></table></div>`;
}

/* ---------------- Comandos ---------------- */
async function comandosAdmin() {
  if (!exigirLogin()) return;
  const [d, eq] = await Promise.all([q(sb.rpc('admin_painel')), q(sb.rpc('admin_equipes_campos')).catch(() => [])]);
  const lista = d.comandos || [];
  const FUNC = { portaria: 'Portaria', arbitro: 'Árbitro', suporte: 'Apoio', transmissor: 'Transmissor' };
  const cartao = (c) => {
    const ids = c.campos.map((x) => x.id);
    const pessoas = eq.filter((e) => ids.includes(e.campo_id));
    return `<div class="caixa adm-cmd" data-busca="${esc((c.nome + ' ' + c.email + ' ' + c.codigo + ' ' + c.campos.map((x) => x.nome).join(' ')).toLowerCase())}">
      <div class="linha"><div><h3>${esc(c.nome)}<small class="cod">#${c.codigo ?? '-----'}</small></h3><span class="vazio">${esc(c.email || '')}${c.telefone ? ' · ' + esc(c.telefone) : ''}</span></div>
        <a class="btn sec mini" href="#/painel/usuario/${c.id}">Abrir ficha</a></div>
      <div class="adm-mini">${kpi('Campos', c.campos.length)}${kpi('Equipe', c.equipe)}${kpi('Jogos marcados', c.jogos_futuros)}${kpi('Ingressos', numBR(c.ingressos || 0))}</div>
      <div>${c.campos.length ? c.campos.map(chipCampo).join('') : '<span class="chip alerta">Sem campo liberado</span>'}</div>
      ${pessoas.length ? `<details class="adm-det"><summary>Ver equipe (${pessoas.length})</summary><ul class="adm-pessoas">${pessoas.map((e) => `<li><b>${esc(e.nome)}</b><small class="cod">#${e.codigo ?? '-----'}</small>
        <span>${esc(e.campo)}</span><span>${[...e.funcoes.map((f) => FUNC[f] || f), e.financeiro ? 'Financeiro' : ''].filter(Boolean).join(', ') || (e.permissoes + ' permissão(ões)')}</span></li>`).join('')}</ul></details>` : '<p class="vazio">Sem equipe cadastrada ainda.</p>'}
    </div>`;
  };
  app.innerHTML = `${topoAdmin('Comandos', `${lista.length} Comando(s) cadastrado(s). Cada um com seus campos e sua equipe.`, '<a class="btn sec mini" href="#/painel/usuarios">Criar Comando</a>')}
    <div class="adm-filtro"><input id="adm-busca" type="search" placeholder="Buscar por nome, e-mail, #número ou campo" autocomplete="off"></div>
    <div class="adm-lista">${lista.map(cartao).join('') || '<p class="vazio">Nenhum Comando cadastrado.</p>'}</div>`;
  filtrarPorTexto('#adm-busca', '.adm-cmd');
}

function filtrarPorTexto(campo, itens) {
  $(campo)?.addEventListener('input', (ev) => {
    const t = ev.target.value.trim().toLowerCase().replace(/^#/, '');
    $$(itens).forEach((el) => { el.hidden = !!t && !el.dataset.busca.includes(t); });
  });
}

/* ---------------- Equipes dos campos ---------------- */
async function equipesCamposAdmin() {
  if (!exigirLogin()) return;
  const [eq, d] = await Promise.all([q(sb.rpc('admin_equipes_campos')), q(sb.rpc('admin_painel'))]);
  const doComando = new URLSearchParams(location.hash.split('?')[1] || '').get('comando');
  const cmd = (d.comandos || []).find((c) => c.id === doComando);
  const FUNC = { portaria: 'Portaria', arbitro: 'Árbitro', suporte: 'Apoio', transmissor: 'Transmissor' };
  const campos = [...new Map(eq.map((e) => [e.campo_id, e.campo])).entries()];
  const dono = (campoId) => (d.comandos || []).filter((c) => c.campos.some((x) => x.id === campoId)).map((c) => c.nome).join(', ');
  const visiveis = cmd ? campos.filter(([id]) => cmd.campos.some((x) => x.id === id)) : campos;
  const conta = (f) => eq.filter((e) => e.funcoes.includes(f)).length;
  app.innerHTML = `${topoAdmin('Equipes dos campos', cmd ? `Equipe de ${esc(cmd.nome)}. <a href="#/painel/equipes-campos">Ver todas</a>` : 'Quem trabalha em cada campo: portaria, árbitros, transmissão, financeiro e apoio.')}
    <div class="adm-kpis">${kpi('Pessoas nas equipes', new Set(eq.map((e) => e.user_id)).size)}${kpi('Portaria', conta('portaria'))}${kpi('Árbitros', conta('arbitro'))}${kpi('Transmissores', conta('transmissor'))}${kpi('Financeiro', eq.filter((e) => e.financeiro).length)}</div>
    <div class="adm-filtro"><input id="adm-busca" type="search" placeholder="Buscar pessoa ou campo" autocomplete="off"></div>
    ${visiveis.length ? visiveis.map(([id, nome]) => {
      const gente = eq.filter((e) => e.campo_id === id);
      return `<div class="caixa adm-eqc" data-busca="${esc((nome + ' ' + gente.map((g) => g.nome + ' ' + g.email + ' ' + g.codigo).join(' ')).toLowerCase())}">
        <div class="linha"><div><h3>${esc(nome)}</h3><span class="vazio">Comando: ${esc(dono(id) || '—')}</span></div><a class="btn sec mini" href="#/painel/campo/${id}">Abrir campo</a></div>
        <div class="tabela-box"><table class="adm-tab"><thead><tr><th>Pessoa</th><th>Função</th><th>Financeiro</th><th>Permissões</th><th></th></tr></thead><tbody>
        ${gente.map((g) => `<tr><td><b>${esc(g.nome)}</b><small class="cod">#${g.codigo ?? '-----'}</small><br><span class="vazio">${esc(g.email || '')}</span></td>
          <td>${g.funcoes.length ? g.funcoes.map((f) => `<span class="chip">${FUNC[f] || esc(f)}</span>`).join(' ') : '<span class="vazio">—</span>'}</td>
          <td>${g.financeiro === 'editar' ? 'Ver e lançar' : g.financeiro ? 'Só ver' : '—'}</td><td>${g.permissoes}</td>
          <td><a class="btn sec mini" href="#/painel/usuario/${g.user_id}">Ficha</a></td></tr>`).join('')}</tbody></table></div></div>`;
    }).join('') : '<p class="vazio">Nenhuma equipe cadastrada nos campos ainda.</p>'}`;
  filtrarPorTexto('#adm-busca', '.adm-eqc');
}

/* ---------------- Operadores ---------------- */
async function operadoresAdmin() {
  if (!exigirLogin()) return;
  const d = await q(sb.rpc('admin_painel'));
  app.innerHTML = `${topoAdmin('Operadores', 'Jogadores cadastrados no site.')}
    <div class="adm-kpis">${kpi('Operadores', numBR(d.totais.operadores || 0))}${kpi('Novos em 30 dias', numBR(d.totais.operadores_30d || 0))}${kpi('Menores para conferir', numBR(d.pendencias.menores || 0), '', '#/painel/menores')}${kpi('Unidades', numBR(d.totais.unidades || 0), '', '#/painel/unidades')}</div>
    <form id="op-busca" class="adm-filtro"><input id="op-txt" type="search" placeholder="Nome, usuário, e-mail ou #número" autocomplete="off"><button class="btn mini" type="submit">Buscar</button></form>
    <div id="op-lista"></div>`;
  const carregar = async (txt = '') => {
    $('#op-lista').innerHTML = '<p class="vazio">Carregando…</p>';
    let qy = sb.from('profiles').select('id, nome, email, usuario, nickname, codigo, cidade, uf, avatar_path, created_at, papel, perfil_suspenso, menor_status').order('created_at', { ascending: false }).limit(60);
    const t = txt.trim().replace(/^#/, '');
    if (/^\d{3,6}$/.test(t)) qy = qy.eq('codigo', Number(t));
    else if (t) { const s = t.replace(/[%,()]/g, ' '); qy = qy.or(`nome.ilike.%${s}%,email.ilike.%${s}%,usuario.ilike.%${s}%,nickname.ilike.%${s}%`); }
    try {
      const lista = await q(qy);
      const PAPEL = { cliente: 'Operador', gerente: 'Comando', admin: 'Admin' };
      $('#op-lista').innerHTML = lista.length ? `<div class="tabela-box"><table class="adm-tab"><thead><tr><th>Operador</th><th>Cidade</th><th>Papel</th><th>Cadastro</th><th></th></tr></thead><tbody>
        ${lista.map((p) => `<tr><td><span class="adm-pessoa">${fotoPessoa(p)}<span><b>${nomeId(p)}</b><br><span class="vazio">${esc(p.nome || '')} · ${esc(p.email || '')}</span></span></span></td>
          <td>${esc(p.cidade || '—')}${p.uf ? '/' + esc(p.uf) : ''}</td>
          <td><span class="chip">${PAPEL[p.papel] || esc(p.papel)}</span>${p.perfil_suspenso ? ' <span class="chip alerta">suspenso</span>' : ''}${p.menor_status === 'pendente' ? ' <span class="chip alerta">menor</span>' : ''}</td>
          <td>${dataBR(p.created_at)}</td><td><a class="btn sec mini" href="#/painel/usuario/${p.id}">Ficha</a></td></tr>`).join('')}</tbody></table></div>
        <p class="vazio">${txt ? lista.length + ' encontrado(s).' : 'Mostrando os 60 cadastros mais recentes. Use a busca para achar outros.'}</p>` : '<p class="vazio">Ninguém encontrado.</p>';
    } catch (e) { $('#op-lista').innerHTML = `<p class="vazio">${esc(e.message)}</p>`; }
  };
  $('#op-busca').addEventListener('submit', (ev) => { ev.preventDefault(); carregar($('#op-txt').value); });
  carregar();
}

/* ---------------- Unidades (times de operadores) ---------------- */
async function unidadesAdmin() {
  if (!exigirLogin()) return;
  const lista = await q(sb.from('equipes').select('id, nome, sigla, tipo, cidade, uf, ativa, publica, recrutando, created_at, membros:equipe_membros(count)').order('nome'));
  app.innerHTML = `${topoAdmin('Unidades', 'Times e squads criados pelos operadores.')}
    <div class="adm-kpis">${kpi('Unidades ativas', lista.filter((u) => u.ativa).length)}${kpi('Recrutando', lista.filter((u) => u.recrutando).length)}${kpi('Operadores em unidades', numBR(lista.reduce((s, u) => s + (u.membros?.[0]?.count || 0), 0)))}</div>
    <div class="adm-filtro"><input id="adm-busca" type="search" placeholder="Buscar unidade ou cidade" autocomplete="off"></div>
    ${lista.length ? `<div class="tabela-box"><table class="adm-tab"><thead><tr><th>Unidade</th><th>Tipo</th><th>Cidade</th><th>Membros</th><th>Situação</th></tr></thead><tbody>
      ${lista.map((u) => `<tr class="adm-un" data-busca="${esc((u.nome + ' ' + u.sigla + ' ' + (u.cidade || '')).toLowerCase())}"><td><b>${esc(u.nome)}</b> <span class="vazio">[${esc(u.sigla)}]</span></td><td>${u.tipo === 'squad' ? 'Squad' : 'Equipe'}</td>
        <td>${esc(u.cidade || '—')}${u.uf ? '/' + esc(u.uf) : ''}</td><td>${u.membros?.[0]?.count || 0}</td>
        <td>${u.ativa ? '<span class="chip">Ativa</span>' : '<span class="chip alerta">Inativa</span>'}${u.recrutando ? ' <span class="chip">Recrutando</span>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhuma unidade criada ainda.</p>'}`;
  filtrarPorTexto('#adm-busca', '.adm-un');
}

/* ---------------- Lojistas ---------------- */
async function lojistasAdmin() {
  if (!exigirLogin()) return;
  const [lojas, integ, fat] = await Promise.all([
    q(sb.from('parceiros').select('id, nome, cidade, uf, plano, plano_ate, ativo, bloqueado_pagamento, cupom, catalogo_status, usuarios:parceiro_usuarios(count)').eq('tipo', 'loja').order('nome')),
    q(sb.from('lojas_integracoes').select('parceiro_id, plataforma, status')).catch(() => []),
    q(sb.from('loja_faturas').select('parceiro_id, total_centavos, vencimento, pago_em, cancelada')).catch(() => []),
  ]);
  const hoje = new Date().toISOString().slice(0, 10);
  const aberto = (id) => fat.filter((f) => f.parceiro_id === id && !f.pago_em && !f.cancelada);
  app.innerHTML = `${topoAdmin('Lojistas', 'Lojas na vitrine do site: plano, acesso, integrações e faturas.', '<a class="btn sec mini" href="#/painel/parceiros">Cadastrar ou editar loja</a>')}
    <div class="adm-kpis">${kpi('Lojas ativas', lojas.filter((l) => l.ativo).length)}${kpi('Bloqueadas por pagamento', lojas.filter((l) => l.bloqueado_pagamento).length)}
      ${kpi('Faturas em aberto', fat.filter((f) => !f.pago_em && !f.cancelada).length)}${kpi('Atrasadas', fat.filter((f) => !f.pago_em && !f.cancelada && f.vencimento < hoje).length)}</div>
    <div class="adm-filtro"><input id="adm-busca" type="search" placeholder="Buscar loja ou cidade" autocomplete="off"></div>
    ${lojas.length ? `<div class="tabela-box"><table class="adm-tab"><thead><tr><th>Loja</th><th>Plano</th><th>Acessos</th><th>Integrações</th><th>Faturas</th><th>Situação</th></tr></thead><tbody>
      ${lojas.map((l) => {
        const ab = aberto(l.id), atras = ab.filter((f) => f.vencimento < hoje);
        const ints = integ.filter((i) => i.parceiro_id === l.id);
        return `<tr class="adm-lj" data-busca="${esc((l.nome + ' ' + (l.cidade || '')).toLowerCase())}"><td><b>${esc(l.nome)}</b><br><span class="vazio">${esc(l.cidade || '—')}${l.uf ? '/' + esc(l.uf) : ''}</span></td>
          <td>${esc(l.plano || '—')}${l.plano_ate ? `<br><span class="vazio">até ${dataBR(l.plano_ate)}</span>` : ''}</td>
          <td>${l.usuarios?.[0]?.count || 0} pessoa(s)</td>
          <td>${ints.length ? ints.map((i) => `<span class="chip">${esc(i.plataforma)}</span>`).join(' ') : '<span class="vazio">—</span>'}</td>
          <td>${ab.length ? `${ab.length} em aberto${atras.length ? ` <span class="chip alerta">${atras.length} atrasada(s)</span>` : ''}` : '<span class="vazio">Em dia</span>'}</td>
          <td>${l.ativo ? '<span class="chip">Ativa</span>' : '<span class="chip alerta">Inativa</span>'}${l.bloqueado_pagamento ? ' <span class="chip alerta">Bloqueada</span>' : ''}</td></tr>`;
      }).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum lojista cadastrado.</p>'}`;
  filtrarPorTexto('#adm-busca', '.adm-lj');
}

/* ---------------- Campos ---------------- */
async function camposAdmin() {
  if (!exigirLogin()) return;
  const [campos, d, evs] = await Promise.all([
    q(sb.from('campos').select('id, nome, cidade, uf, aprovado, ativo, pix_chave, pix_automatico, created_at').order('nome')),
    q(sb.rpc('admin_painel')),
    q(sb.from('eventos').select('campo_id, data_inicio, status').gte('data_inicio', new Date().toISOString())).catch(() => []),
  ]);
  const dono = (id) => (d.comandos || []).filter((c) => c.campos.some((x) => x.id === id));
  app.innerHTML = `${topoAdmin('Campos', 'Todos os campos do site, quem comanda cada um e a situação.')}
    <div class="adm-kpis">${kpi('Campos', campos.length)}${kpi('Ativos no site', campos.filter((c) => c.aprovado && c.ativo).length)}${kpi('Aguardando aprovação', campos.filter((c) => !c.aprovado).length)}${kpi('Com Pix automático', campos.filter((c) => c.pix_automatico).length)}</div>
    <div class="adm-filtro"><input id="adm-busca" type="search" placeholder="Buscar campo, cidade ou Comando" autocomplete="off"></div>
    <div class="tabela-box"><table class="adm-tab"><thead><tr><th>Campo</th><th>Comando</th><th>Pagamento</th><th>Jogos marcados</th><th>Situação</th><th></th></tr></thead><tbody>
      ${campos.map((c) => {
        const cmds = dono(c.id);
        return `<tr class="adm-cp" data-busca="${esc((c.nome + ' ' + (c.cidade || '') + ' ' + cmds.map((x) => x.nome).join(' ')).toLowerCase())}"><td><b>${esc(c.nome)}</b><br><span class="vazio">${esc(c.cidade || '—')}${c.uf ? '/' + esc(c.uf) : ''}</span></td>
          <td>${cmds.length ? cmds.map((x) => `<a href="#/painel/usuario/${x.id}">${esc(x.nome)}</a>`).join(', ') : '<span class="chip alerta">Sem Comando</span>'}</td>
          <td>${c.pix_automatico ? 'Pix automático (Asaas)' : c.pix_chave ? 'Pix manual' : '<span class="vazio">Sem Pix</span>'}</td>
          <td>${evs.filter((e) => e.campo_id === c.id && e.status !== 'cancelado').length}</td>
          <td>${!c.aprovado ? '<span class="chip alerta">Aguardando aprovação</span>' : c.ativo ? '<span class="chip">Ativo</span>' : '<span class="chip">Oculto do site</span>'}</td>
          <td><a class="btn sec mini" href="#/painel/campo/${c.id}">Abrir</a></td></tr>`;
      }).join('')}</tbody></table></div>
    <div class="caixa"><h2>Cadastrar novo campo</h2>
      <form id="novo-campo" class="campos-form"><label>Nome do campo<input id="nc-nome" required></label><button class="btn" type="submit">Cadastrar campo</button></form></div>`;
  filtrarPorTexto('#adm-busca', '.adm-cp');
  $('#novo-campo').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const novoId = crypto.randomUUID();
      await q(sb.from('campos').insert({ id: novoId, nome: $('#nc-nome').value.trim(), created_by: user.id }));
      aviso('Campo cadastrado. Complete os dados e libere para um Comando.'); ir('#/painel/campo/' + novoId);
    } catch (e) { falha(e); }
  });
}

/* ---------------- Jogos ---------------- */
async function jogosAdmin() {
  if (!exigirLogin()) return;
  const desde = new Date(Date.now() - 86400000).toISOString();
  const jogos = await q(sb.from('vitrine_eventos').select('*').gte('data_inicio', desde).order('data_inicio').limit(150));
  const vendidos = jogos.reduce((s, e) => s + ((e.vagas || 0) - (e.vagas_restantes || 0)), 0);
  const vagas = jogos.reduce((s, e) => s + (e.vagas || 0), 0);
  app.innerHTML = `${topoAdmin('Jogos', 'Jogos marcados em todos os campos, do mais próximo ao mais distante.')}
    <div class="adm-kpis">${kpi('Jogos marcados', jogos.length)}${kpi('Vagas ocupadas', `${numBR(vendidos || 0)} / ${numBR(vagas || 0)}`)}${kpi('Ocupação', vagas ? Math.round((vendidos / vagas) * 100) + '%' : '—')}</div>
    <div class="adm-filtro"><input id="adm-busca" type="search" placeholder="Buscar jogo ou campo" autocomplete="off"></div>
    ${jogos.length ? `<div class="tabela-box"><table class="adm-tab"><thead><tr><th>Data</th><th>Jogo</th><th>Campo</th><th>Vagas</th><th>Status</th></tr></thead><tbody>
      ${jogos.map((e) => `<tr class="adm-jg" data-busca="${esc((e.titulo + ' ' + (e.campo_nome || '')).toLowerCase())}"><td>${dataBR(e.data_inicio)}</td><td><a href="#/painel/evento/${e.id}">${esc(e.titulo)}</a></td>
        <td>${esc(e.campo_nome || '')}</td><td>${(e.vagas || 0) - (e.vagas_restantes || 0)} / ${e.vagas || 0}</td><td>${esc((typeof STATUS_EVENTO !== 'undefined' && STATUS_EVENTO[e.status]) || e.status || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum jogo marcado.</p>'}`;
  filtrarPorTexto('#adm-busca', '.adm-jg');
}

// Admin no computador: menu lateral sempre aberto
function ajustarLateralAdmin() {
  document.body.classList.toggle('admin-fixo', ehAreaAdmin());
}
