/* Fase 22: Admin Master de verdade.
   O Admin cuida do SITE inteiro (Comandos, equipes, operadores, lojistas, campos e jogos);
   o que é do dia a dia de um campo (reservas pendentes, portaria...) fica com o Comando. */

const ehAreaAdmin = () => AREA === 'admin' && typeof ehAdmin === 'function' && ehAdmin();
const soAdmin = (html) => (ehAdmin() ? html : ''); // botões de ação que o Suporte não usa

// Menu lateral do Admin: grupos com título, sempre visível no computador
function menuAdminMaster() {
  return [
    { titulo: 'Visão geral' },
    { ic: 'painel', rot: 'Dashboard', href: '#/' },
    { titulo: 'Pessoas e acessos' },
    { ic: 'usuarios', rot: 'Usuários e acessos', href: '#/painel/usuarios' },
    { ic: 'org', rot: 'Comandos', href: '#/painel/comandos' },
    { ic: 'usuarios', rot: 'Equipes dos campos', href: '#/painel/equipes-campos' },
    { ic: 'seguranca', rot: 'Time de suporte', href: '#/painel/suporte-time' },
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
    { ic: 'gamificacao', rot: 'Gamificação e pontos', sub: [{ rot: 'Gamificação e temporadas', href: '#/painel/gamificacao' }, { rot: 'Pontos e loja de trocas', href: '#/painel/pontos' }] },
    { titulo: 'Sistema' },
    { ic: 'metricas', rot: 'Métricas e marketing', sub: [{ rot: 'Métricas da plataforma', href: '#/painel/metricas' }, { rot: 'Marketing e rastreio', href: '#/painel/marketing' }] },
    { ic: 'historico', rot: 'Histórico de ações', href: '#/painel/historico' },
    { ic: 'historico', rot: 'Backup', href: '#/painel/backup' },
    { ic: 'seguranca', rot: 'Segurança da conta', href: '#/painel/seguranca' },
  ];
}

/* ---------------- Suporte do site ---------------- */
let SUPORTE = null; // permissões do Suporte logado (null = não é suporte)
const ehSuporte = () => !(typeof ehAdmin === 'function' && ehAdmin()) && Array.isArray(SUPORTE);
const podeSup = (k) => (typeof ehAdmin === 'function' && ehAdmin()) || (Array.isArray(SUPORTE) && SUPORTE.includes(k));
const SUP_CHAVES = {
  chamados: ['Chamados de suporte', 'Ver e responder os chamados de Comandos e jogadores.'],
  moderacao: ['Moderação', 'Analisar denúncias de perfis e reativar perfis suspensos.'],
  menores: ['Menores de idade', 'Conferir documentos e aprovar cadastros de menores.'],
  operadores: ['Operadores e unidades', 'Consultar jogadores e times (só ver).'],
  comandos: ['Comandos e equipes', 'Consultar Comandos e as equipes dos campos (só ver).'],
  campos: ['Campos e jogos', 'Consultar campos e jogos marcados (só ver).'],
  lojistas: ['Lojistas', 'Consultar lojas, planos e faturas (só ver).'],
  painel: ['Números do site', 'Ver os totais da plataforma no início do suporte.'],
};

function menuSuporte() {
  const itens = [
    ['chamados', 'comunidade', 'Chamados de suporte', '#/painel/chamados'], ['moderacao', 'moderacao', 'Moderação', '#/painel/moderacao'], ['menores', 'usuarios', 'Menores de idade', '#/painel/menores'],
    ['operadores', 'operador', 'Operadores', '#/painel/operadores'], ['operadores', 'unidade', 'Unidades (times)', '#/painel/unidades'],
    ['comandos', 'org', 'Comandos', '#/painel/comandos'], ['comandos', 'usuarios', 'Equipes dos campos', '#/painel/equipes-campos'],
    ['campos', 'campo', 'Campos', '#/painel/campos'], ['campos', 'evento', 'Jogos', '#/painel/jogos'], ['lojistas', 'comercial', 'Lojistas', '#/painel/lojistas'],
  ].filter(([k]) => podeSup(k));
  const at = itens.filter(([k]) => ['chamados', 'moderacao', 'menores'].includes(k)), co = itens.filter(([k]) => !['chamados', 'moderacao', 'menores'].includes(k));
  const vira = ([, i, r, h]) => ({ ic: i, rot: r, href: h });
  return [
    { titulo: 'Suporte do site' }, { ic: 'painel', rot: 'Início do suporte', href: ehSuporte() ? '#/' : '#/painel/suporte' },
    ...(at.length ? [{ titulo: 'Atendimento' }, ...at.map(vira)] : []),
    ...(co.length ? [{ titulo: 'Consultas' }, ...co.map(vira)] : []),
    ...(ehSuporte() ? [{ titulo: 'Conta' }, { ic: 'seguranca', rot: 'Segurança da conta', href: '#/painel/seguranca' }] : []),
  ];
}

// O Suporte só abre as telas que o Admin liberou
function bloqueioSuporte(caminho) {
  if (AREA !== 'admin' || !ehSuporte()) return false;
  const livres = [/^\/?$/, /^\/painel$/, /^\/senha$/, /^\/painel\/seguranca$/, /^\/entrar$/, /^\/recuperar$/, /^\/painel\/suporte$/];
  if (livres.some((re) => re.test(caminho))) return false;
  const mapa = [[/^\/painel\/chamados$/, 'chamados'], [/^\/painel\/moderacao$/, 'moderacao'], [/^\/painel\/menores$/, 'menores'], [/^\/painel\/(operadores|unidades)$/, 'operadores'],
    [/^\/painel\/(comandos|equipes-campos)(\?.*)?$/, 'comandos'], [/^\/painel\/(campos|jogos)$/, 'campos'], [/^\/painel\/lojistas$/, 'lojistas']];
  const k = mapa.find(([re]) => re.test(caminho))?.[1];
  if (k && podeSup(k)) return false;
  negado('Esta tela não foi liberada para o seu acesso de Suporte. Peça ao Admin Master se precisar.');
  return true;
}

async function painelSuporte() {
  if (!exigirLogin()) return;
  const conta = async (k, fn) => (podeSup(k) ? fn().catch(() => null) : null);
  const [ch, den, men, tot] = await Promise.all([
    conta('chamados', async () => (await sb.from('chamados').select('id', { count: 'exact', head: true }).in('status', ['aberto', 'em_andamento'])).count),
    conta('moderacao', async () => (await q(sb.rpc('denuncias_abertas'))).filter((d) => d.status === 'aberta').length),
    conta('menores', async () => (await sb.from('profiles').select('id', { count: 'exact', head: true }).eq('menor_status', 'pendente')).count),
    conta('painel', async () => (await q(sb.rpc('admin_painel'))).totais),
  ]);
  const fila = [[ch, 'chamado(s) aberto(s)', '#/painel/chamados'], [den, 'denúncia(s) para analisar', '#/painel/moderacao'], [men, 'menor(es) para conferir', '#/painel/menores']].filter(([n]) => n !== null);
  const atalhos = menuSuporte().filter((i) => i.href && !/suporte|seguranca|^#\/$/.test(i.href));
  app.innerHTML = `${topoAdmin('Início do suporte', ehSuporte() ? `Olá, ${esc((perfil?.nome || '').split(' ')[0])}. Aqui está o que precisa de atenção.` : 'Esta é a tela que o seu time de suporte vê ao entrar.', '', 'Suporte do site')}
    ${tot ? `<div class="adm-kpis">${kpi('Operadores', numBR(tot.operadores || 0))}${kpi('Comandos', numBR(tot.comandos || 0))}${kpi('Campos ativos', numBR(tot.campos_ativos || 0))}${kpi('Jogos marcados', numBR(tot.jogos_futuros || 0))}</div>` : ''}
    <div class="adm-duas"><div class="caixa adm-pend"><h2>Fila de atendimento</h2>
      ${fila.length ? `<ul>${fila.map(([n, t, h]) => `<li><a href="${h}"><b>${n || 0}</b><span>${t}</span>${ic('seta')}</a></li>`).join('')}</ul>` : '<p class="vazio">Nenhuma fila liberada para este acesso.</p>'}</div>
      <div class="caixa"><h2>Consultas liberadas</h2>${atalhos.length ? `<div class="adm-atalhos">${atalhos.map((i) => `<a href="${i.href}">${ic(i.ic)}<span>${i.rot}</span></a>`).join('')}</div>` : '<p class="vazio">Nenhuma consulta liberada.</p>'}</div></div>`;
}

// Cabeçalho pequeno das páginas do Admin (sem a capa grande)
const topoAdmin = (titulo, apoio = '', acoes = '', rotulo = '') => `<div class="adm-topo"><div><span class="adm-rot">${rotulo || (ehSuporte() ? 'Suporte do site' : 'Admin Master')}</span><h1>${titulo}</h1>${apoio ? `<p>${apoio}</p>` : ''}</div>${acoes ? `<div class="acoes">${acoes}</div>` : ''}</div>`;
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

const chipCampo = (c) => `<a class="adm-campo" ${ehAdmin() ? `href="#/painel/campo/${c.id}"` : ''}>${esc(c.nome)}${!c.aprovado ? ' <span class="chip alerta">aprovar</span>' : !c.ativo ? ' <span class="chip">oculto</span>' : ''}</a>`;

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
      <td>${soAdmin(`<a class="btn sec mini" href="#/painel/usuario/${c.id}">Abrir ficha</a>`)}</td></tr>`).join('')}</tbody></table></div>`;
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
        ${soAdmin(`<a class="btn sec mini" href="#/painel/usuario/${c.id}">Abrir ficha</a>`)}</div>
      <div class="adm-mini">${kpi('Campos', c.campos.length)}${kpi('Equipe', c.equipe)}${kpi('Jogos marcados', c.jogos_futuros)}${kpi('Ingressos', numBR(c.ingressos || 0))}</div>
      <div>${c.campos.length ? c.campos.map(chipCampo).join('') : '<span class="chip alerta">Sem campo liberado</span>'}</div>
      ${pessoas.length ? `<details class="adm-det"><summary>Ver equipe (${pessoas.length})</summary><ul class="adm-pessoas">${pessoas.map((e) => `<li><b>${esc(e.nome)}</b><small class="cod">#${e.codigo ?? '-----'}</small>
        <span>${esc(e.campo)}</span><span>${[...e.funcoes.map((f) => FUNC[f] || f), e.financeiro ? 'Financeiro' : ''].filter(Boolean).join(', ') || (e.permissoes + ' permissão(ões)')}</span></li>`).join('')}</ul></details>` : '<p class="vazio">Sem equipe cadastrada ainda.</p>'}
    </div>`;
  };
  app.innerHTML = `${topoAdmin('Comandos', `${lista.length} Comando(s) cadastrado(s). Cada um com seus campos e sua equipe.`, soAdmin('<a class="btn sec mini" href="#/painel/usuarios?novo=gerente">Cadastrar Comando</a>'))}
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
        <div class="linha"><div><h3>${esc(nome)}</h3><span class="vazio">Comando: ${esc(dono(id) || '—')}</span></div>${soAdmin(`<a class="btn sec mini" href="#/painel/campo/${id}">Abrir campo</a>`)}</div>
        <div class="tabela-box"><table class="adm-tab"><thead><tr><th>Pessoa</th><th>Função</th><th>Financeiro</th><th>Permissões</th><th></th></tr></thead><tbody>
        ${gente.map((g) => `<tr><td><b>${esc(g.nome)}</b><small class="cod">#${g.codigo ?? '-----'}</small><br><span class="vazio">${esc(g.email || '')}</span></td>
          <td>${g.funcoes.length ? g.funcoes.map((f) => `<span class="chip">${FUNC[f] || esc(f)}</span>`).join(' ') : '<span class="vazio">—</span>'}</td>
          <td>${g.financeiro === 'editar' ? 'Ver e lançar' : g.financeiro ? 'Só ver' : '—'}</td><td>${g.permissoes}</td>
          <td>${soAdmin(`<a class="btn sec mini" href="#/painel/usuario/${g.user_id}">Ficha</a>`)}</td></tr>`).join('')}</tbody></table></div></div>`;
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
          <td>${dataBR(p.created_at)}</td><td>${soAdmin(`<a class="btn sec mini" href="#/painel/usuario/${p.id}">Ficha</a>`)}</td></tr>`).join('')}</tbody></table></div>
        <p class="vazio">${txt ? lista.length + ' encontrado(s).' : 'Mostrando os 60 cadastros mais recentes. Use a busca para achar outros.'}</p>` : '<p class="vazio">Ninguém encontrado.</p>';
    } catch (e) { $('#op-lista').innerHTML = `<p class="vazio">${esc(e.message)}</p>`; }
  };
  $('#op-busca').addEventListener('submit', (ev) => { ev.preventDefault(); carregar($('#op-txt').value); });
  carregar();
}

/* ---------------- Unidades (times de operadores) ---------------- */
async function unidadesAdmin() {
  if (!exigirLogin()) return;
  const lista = (await q(sb.rpc('admin_unidades'))).map((u) => ({ ...u, membros: [{ count: u.membros }] }));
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
  app.innerHTML = `${topoAdmin('Lojistas', 'Lojas na vitrine do site: plano, acesso, integrações e faturas.', soAdmin('<a class="btn sec mini" href="#/painel/parceiros">Cadastrar ou editar loja</a>'))}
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
          <td>${cmds.length ? cmds.map((x) => (ehAdmin() ? `<a href="#/painel/usuario/${x.id}">${esc(x.nome)}</a>` : esc(x.nome))).join(', ') : '<span class="chip alerta">Sem Comando</span>'}</td>
          <td>${c.pix_automatico ? 'Pix automático (Asaas)' : c.pix_chave ? 'Pix manual' : '<span class="vazio">Sem Pix</span>'}</td>
          <td>${evs.filter((e) => e.campo_id === c.id && e.status !== 'cancelado').length}</td>
          <td>${!c.aprovado ? '<span class="chip alerta">Aguardando aprovação</span>' : c.ativo ? '<span class="chip">Ativo</span>' : '<span class="chip">Oculto do site</span>'}</td>
          <td>${soAdmin(`<a class="btn sec mini" href="#/painel/campo/${c.id}">Abrir</a>`)}</td></tr>`;
      }).join('')}</tbody></table></div>
    ${soAdmin(`<div class="caixa"><h2>Cadastrar novo campo</h2>
      <form id="novo-campo" class="campos-form"><label>Nome do campo<input id="nc-nome" required></label><button class="btn" type="submit">Cadastrar campo</button></form></div>`)}`;
  filtrarPorTexto('#adm-busca', '.adm-cp');
  $('#novo-campo')?.addEventListener('submit', async (ev) => {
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
      ${jogos.map((e) => `<tr class="adm-jg" data-busca="${esc((e.titulo + ' ' + (e.campo_nome || '')).toLowerCase())}"><td>${dataBR(e.data_inicio)}</td><td>${ehAdmin() ? `<a href="#/painel/evento/${e.id}">${esc(e.titulo)}</a>` : esc(e.titulo)}</td>
        <td>${esc(e.campo_nome || '')}</td><td>${(e.vagas || 0) - (e.vagas_restantes || 0)} / ${e.vagas || 0}</td><td>${esc((typeof STATUS_EVENTO !== 'undefined' && STATUS_EVENTO[e.status]) || e.status || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum jogo marcado.</p>'}`;
  filtrarPorTexto('#adm-busca', '.adm-jg');
}

// Admin no computador: menu lateral sempre aberto
function ajustarLateralAdmin() {
  document.body.classList.toggle('admin-fixo', ehAreaAdmin());
}

/* ---------------- Usuários e acessos (organizado em passos) ---------------- */
const senhaAleatoria = () => { const c = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'; const v = crypto.getRandomValues(new Uint32Array(10)); return [...v].map((n) => c[n % c.length]).join(''); };
const TIPOS_PESSOA = { todos: 'Todos', cliente: 'Operadores', gerente: 'Comandos', suporte: 'Suporte', lojista: 'Lojistas', admin: 'Admin' };
const caixasSuporte = (marcadas = []) => `<div class="adm-sup-grade">${Object.entries(SUP_CHAVES).map(([k, [rot, txt]]) => `<label class="adm-sup-op"><input type="checkbox" data-sup="${k}"${marcadas.includes(k) ? ' checked' : ''}><span><b>${rot}</b><small>${txt}</small></span></label>`).join('')}</div>`;
const lerSuporte = (raiz) => $$('[data-sup]', raiz).filter((c) => c.checked).map((c) => c.dataset.sup);

function cartaoSenha(alvo, nome, email, senha, telefone, fichaId) {
  alvo.innerHTML = `<div class="caixa adm-ok"><h3>Pronto: ${esc(nome)}</h3>
    <p>Passe estes dados para a pessoa${telefone ? ' pelo WhatsApp ' + esc(telefone) : ''}. No primeiro acesso o site pede uma senha nova. A senha não aparece de novo depois que você sair desta tela.</p>
    <div class="adm-cred"><span>E-mail</span><code>${esc(email)}</code><span>Senha provisória</span><code>${esc(senha)}</code></div>
    <div class="acoes"><button class="btn sec mini" type="button" id="copiar-acesso">Copiar e-mail e senha</button>${fichaId ? `<a class="btn mini" href="#/painel/usuario/${fichaId}">Abrir ficha</a>` : ''}</div></div>`;
  $('#copiar-acesso').addEventListener('click', async () => { try { await navigator.clipboard.writeText(`E-mail: ${email}\nSenha provisória: ${senha}`); aviso('Copiado.'); } catch { aviso('Não foi possível copiar. Selecione e copie manualmente.', true); } });
  alvo.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function usuariosAdmin() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master cadastra e libera acessos.');
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const [pessoas, cg, sup, pu, campos, pedidos] = await Promise.all([
    q(sb.from('profiles').select('id, nome, email, telefone, papel, codigo, usuario, nickname, avatar_path, cidade, uf, created_at, perfil_suspenso').order('created_at', { ascending: false }).limit(1000)),
    q(sb.from('campo_gerentes').select('user_id, campo:campos(id, nome, aprovado)')).catch(() => []),
    q(sb.from('suporte_site').select('user_id, ativo, permissoes')).catch(() => []),
    q(sb.from('parceiro_usuarios').select('user_id, parceiro:parceiros(id, nome)')).catch(() => []),
    q(sb.from('campos').select('id, nome, aprovado').order('nome')),
    q(sb.from('pedidos_senha').select('*').eq('atendido', false).order('created_at')).catch(() => []),
  ]);
  const tipos = (p) => [p.papel === 'admin' && 'admin', p.papel === 'gerente' && 'gerente', sup.some((s) => s.user_id === p.id && s.ativo) && 'suporte', pu.some((x) => x.user_id === p.id) && 'lojista', p.papel === 'cliente' && 'cliente'].filter(Boolean);
  const ROT = { admin: 'Admin', gerente: 'Comando', suporte: 'Suporte', lojista: 'Lojista', cliente: 'Operador' };
  const comComando = new Set(cg.map((x) => x.campo?.id));
  let filtro = TIPOS_PESSOA[params.get('tipo')] ? params.get('tipo') : 'todos';
  const novo = params.get('novo');
  app.innerHTML = `${topoAdmin('Usuários e acessos', 'Cadastre pessoas, escolha o papel e libere o que cada uma pode ver.', '<button class="btn mini" type="button" id="abrir-novo">+ Cadastrar pessoa</button>')}
    ${pedidos.length ? `<div class="caixa adm-pend"><h2>Pedidos de nova senha</h2><ul>${pedidos.map((pd) => { const u = pessoas.find((x) => (x.email || '').toLowerCase() === pd.email); return `<li><a href="${u ? '#/painel/usuario/' + u.id : '#/painel/usuarios'}"><b>!</b><span>${esc(u?.nome || pd.email)} pediu senha nova · ${dataBR(pd.created_at)}</span>${ic('seta')}</a></li>`; }).join('')}</ul></div>` : ''}
    <div id="nu-resultado"></div>
    <div class="caixa" id="nu-caixa"${novo ? '' : ' hidden'}><h2>Cadastrar pessoa</h2>
      <form id="novo-usuario" class="adm-passos">
        <div class="adm-passo"><span class="adm-n">1</span><div><h3>Dados da pessoa</h3><div class="campos-form">
          <label>Nome completo<input id="nu-nome" required></label>
          <label>WhatsApp<input type="tel" id="nu-telefone" placeholder="34 99999-0000"></label>
          <label>E-mail<input type="email" id="nu-email" required autocomplete="off"></label>
          <label>Senha provisória<span class="adm-senha"><input type="text" id="nu-senha" required minlength="8" autocomplete="off" value="${senhaAleatoria()}"><button class="btn sec mini" type="button" id="nu-outra">Outra</button></span></label>
        </div></div></div>
        <div class="adm-passo"><span class="adm-n">2</span><div><h3>Papel no site</h3><div class="adm-papeis">
          ${[['cliente', 'Operador', 'Joga, compra ingressos e participa da comunidade.'], ['gerente', 'Comando de campo', 'Responsável por um ou mais campos e pela equipe deles.'], ['suporte', 'Suporte do site', 'Ajuda você no site e vê só o que você liberar.'], ['admin', 'Admin Master', 'Acesso total à plataforma. Use com cuidado.']]
            .map(([k, r, t]) => `<label class="adm-papel"><input type="radio" name="nu-papel" value="${k}"${(novo || 'cliente') === k ? ' checked' : ''}><span><b>${r}</b><small>${t}</small></span></label>`).join('')}
        </div></div></div>
        <div class="adm-passo" id="nu-p3-gerente"><span class="adm-n">3</span><div><h3>Campo sob responsabilidade</h3><div class="campos-form">
          <label>Campo<select id="nu-campo"><option value="">Escolher depois</option><option value="novo">+ Criar campo novo</option>
            ${campos.map((c) => `<option value="${c.id}">${esc(c.nome)}${comComando.has(c.id) ? '' : ' · sem Comando'}${c.aprovado ? '' : ' · aguardando aprovação'}</option>`).join('')}</select></label>
          <label id="nu-campo-nome-l" hidden>Nome do campo novo<input id="nu-campo-nome"></label></div>
          <label class="inline"><input type="checkbox" id="nu-aprovar" checked> Aprovar o campo agora (aparece no site)</label></div></div>
        <div class="adm-passo" id="nu-p3-suporte"><span class="adm-n">3</span><div><h3>O que o suporte pode ver</h3>${caixasSuporte(['chamados', 'moderacao', 'menores'])}</div></div>
        <div class="acoes"><button class="btn" type="submit">Cadastrar</button><button class="btn sec" type="button" id="nu-cancelar">Cancelar</button></div>
      </form></div>
    <div class="adm-abas" role="tablist">${Object.entries(TIPOS_PESSOA).map(([k, r]) => `<button type="button" role="tab" data-filtro="${k}" aria-selected="${k === filtro}">${r} <small>${k === 'todos' ? pessoas.length : pessoas.filter((p) => tipos(p).includes(k)).length}</small></button>`).join('')}</div>
    <div class="adm-filtro"><input id="adm-busca" type="search" placeholder="Nome, e-mail ou #número" autocomplete="off"></div>
    <div class="tabela-box"><table class="adm-tab"><thead><tr><th>Pessoa</th><th>Papel</th><th>Ligado a</th><th>Cadastro</th><th></th></tr></thead><tbody id="us-linhas"></tbody></table></div>`;
  const desenhar = () => {
    const t = ($('#adm-busca').value || '').trim().toLowerCase().replace(/^#/, '');
    const vis = pessoas.filter((p) => (filtro === 'todos' || tipos(p).includes(filtro)) && (!t || `${p.nome} ${p.email} ${p.codigo} ${p.usuario || ''}`.toLowerCase().includes(t)));
    $('#us-linhas').innerHTML = vis.slice(0, 300).map((p) => {
      const lig = [...cg.filter((x) => x.user_id === p.id && x.campo).map((x) => esc(x.campo.nome) + (x.campo.aprovado ? '' : ' <span class="chip alerta">aprovar</span>')), ...pu.filter((x) => x.user_id === p.id && x.parceiro).map((x) => 'Loja ' + esc(x.parceiro.nome))];
      return `<tr><td><span class="adm-pessoa">${fotoPessoa(p)}<span><b>${esc(p.nome || 'Sem nome')}</b><small class="cod">#${p.codigo ?? '-----'}</small><br><span class="vazio">${esc(p.email || '')}</span></span></span></td>
        <td>${tipos(p).map((k) => `<span class="chip${k === 'admin' ? ' alerta' : ''}">${ROT[k]}</span>`).join(' ')}${p.perfil_suspenso ? ' <span class="chip alerta">suspenso</span>' : ''}</td>
        <td>${lig.join('<br>') || '<span class="vazio">—</span>'}</td><td>${dataBR(p.created_at)}</td>
        <td><a class="btn sec mini" href="#/painel/usuario/${p.id}">Abrir ficha</a></td></tr>`;
    }).join('') || '<tr><td colspan="5" class="vazio">Ninguém encontrado.</td></tr>';
  };
  $$('[data-filtro]').forEach((b) => b.addEventListener('click', () => { filtro = b.dataset.filtro; $$('[data-filtro]').forEach((x) => x.setAttribute('aria-selected', x === b)); desenhar(); }));
  $('#adm-busca').addEventListener('input', desenhar);
  desenhar();
  const passo3 = () => { const v = $('input[name=nu-papel]:checked').value; $('#nu-p3-gerente').hidden = v !== 'gerente'; $('#nu-p3-suporte').hidden = v !== 'suporte'; };
  $$('input[name=nu-papel]').forEach((r) => r.addEventListener('change', passo3)); passo3();
  $('#nu-campo').addEventListener('change', () => { $('#nu-campo-nome-l').hidden = $('#nu-campo').value !== 'novo'; $('#nu-campo-nome').required = $('#nu-campo').value === 'novo'; });
  $('#nu-outra').addEventListener('click', () => { $('#nu-senha').value = senhaAleatoria(); });
  $('#abrir-novo').addEventListener('click', () => { $('#nu-caixa').hidden = false; $('#nu-nome').focus(); });
  $('#nu-cancelar').addEventListener('click', () => { $('#nu-caixa').hidden = true; });
  $('#novo-usuario').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const botao = $('button[type=submit]', ev.target); botao.disabled = true;
    const papel = $('input[name=nu-papel]:checked').value;
    const dados = { nome: $('#nu-nome').value.trim(), telefone: $('#nu-telefone').value.trim(), email: $('#nu-email').value.trim(), senha: $('#nu-senha').value };
    try {
      const { data, error } = await sb.functions.invoke('criar-usuario', { body: { ...dados, papel: papel === 'suporte' ? 'cliente' : papel } });
      if (error) throw error;
      if (data?.erro) throw new Error(data.erro);
      const id = data.id, avisos = [];
      if (papel === 'gerente' && $('#nu-campo').value) {
        let campoId = $('#nu-campo').value;
        if (campoId === 'novo') {
          campoId = crypto.randomUUID();
          await q(sb.from('campos').insert({ id: campoId, nome: $('#nu-campo-nome').value.trim(), created_by: user.id }));
          await q(sb.rpc('admin_vincular_comando', { p_user: user.id, p_campo: campoId, p_ligar: false })).catch(() => {});
        }
        await q(sb.rpc('admin_vincular_comando', { p_user: id, p_campo: campoId, p_ligar: true }));
        if ($('#nu-aprovar').checked) await q(sb.rpc('admin_aprovar_campo', { p_campo: campoId, p_aprovado: true }));
        avisos.push('campo ligado');
      }
      if (papel === 'suporte') await q(sb.from('suporte_site').insert({ user_id: id, permissoes: lerSuporte($('#nu-p3-suporte')), criado_por: user.id }));
      $('#nu-caixa').hidden = true; ev.target.reset();
      cartaoSenha($('#nu-resultado'), dados.nome, dados.email, dados.senha, dados.telefone, id);
      aviso('Cadastro feito' + (avisos.length ? ' e ' + avisos.join(', ') : '') + '.');
    } catch (err) { falha(err); } finally { botao.disabled = false; }
  });
}

/* ---------------- Ficha da pessoa ---------------- */
async function fichaUsuarioAdmin(id) {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master abre a ficha completa.');
  const [f, campos, lojas] = await Promise.all([q(sb.rpc('admin_ficha', { p_user: id })), q(sb.from('campos').select('id, nome, aprovado').order('nome')),
    q(sb.from('parceiros').select('id, nome').eq('tipo', 'loja').order('nome')).catch(() => [])]);
  const p = f?.perfil;
  if (!p) return negado('Pessoa não encontrada.');
  const eu = p.id === user.id, s = f.suporte;
  const FUNC = { portaria: 'Portaria', arbitro: 'Árbitro', suporte: 'Apoio', transmissor: 'Transmissor' };
  const ligados = new Set(f.campos_comando.map((c) => c.id));
  app.innerHTML = `<a class="voltar" href="#/painel/usuarios">← Usuários e acessos</a>
    ${topoAdmin(`${esc(p.nome || 'Sem nome')}<small class="cod">#${p.codigo ?? '-----'}</small>`, `${esc(p.email || '')}${p.telefone ? ' · ' + esc(p.telefone) : ''} · cadastro em ${dataBR(p.created_at)}`)}
    <div id="fx-senha"></div>
    <div class="adm-ficha">
    <div class="caixa"><div class="adm-sec"><span class="adm-n">1</span><h2>Papel e acesso</h2></div>
      <div class="campos-form"><label>Papel<select id="fx-papel"${eu ? ' disabled' : ''}>${Object.entries(PAPEIS).map(([k, v]) => `<option value="${k}"${k === p.papel ? ' selected' : ''}>${k === 'cliente' ? 'Operador' : v}</option>`).join('')}</select></label></div>
      <p class="vazio">Comando e Suporte se ligam nos passos abaixo. Admin Master tem acesso a tudo.</p>
      ${eu ? '<p class="vazio">Esta é a sua conta.</p>' : `<div class="acoes"><button class="btn sec mini" type="button" id="fx-nova-senha">Gerar senha provisória</button><button class="btn sec mini" type="button" id="fx-encerrar">Encerrar sessões</button></div>`}</div>
    <div class="caixa"><div class="adm-sec"><span class="adm-n">2</span><h2>Campos sob responsabilidade</h2></div>
      ${f.campos_comando.length ? `<ul class="adm-ligs">${f.campos_comando.map((c) => `<li><a href="#/painel/campo/${c.id}"><b>${esc(c.nome)}</b></a>
        ${c.aprovado ? '<span class="chip">Aprovado</span>' : '<span class="chip alerta">Aguardando aprovação</span>'}
        <span class="acoes"><button class="btn mini${c.aprovado ? ' sec' : ''}" type="button" data-aprovar="${c.id}" data-valor="${!c.aprovado}">${c.aprovado ? 'Retirar aprovação' : 'Aprovar campo'}</button><button class="btn sec mini" type="button" data-desligar="${c.id}">Desligar</button></span></li>`).join('')}</ul>` : '<p class="vazio">Não é Comando de nenhum campo.</p>'}
      <form id="fx-ligar" class="campos-form"><label>Tornar Comando do campo<select id="fx-campo" required><option value="">Escolha o campo</option><option value="novo">+ Criar campo novo</option>
        ${campos.filter((c) => !ligados.has(c.id)).map((c) => `<option value="${c.id}">${esc(c.nome)}${c.aprovado ? '' : ' · aguardando aprovação'}</option>`).join('')}</select></label>
        <label id="fx-novo-l" hidden>Nome do campo novo<input id="fx-novo"></label>
        <label class="inline"><input type="checkbox" id="fx-aprovar" checked> Aprovar o campo</label>
        <button class="btn mini" type="submit">Ligar como Comando</button></form>
      <p class="vazio">Ligar dá ao Comando todas as permissões do campo e muda o papel para Comando.</p></div>
    <div class="caixa"><div class="adm-sec"><span class="adm-n">3</span><h2>Equipe em campos</h2></div>
      ${f.campos_equipe.length ? `<ul class="adm-ligs">${f.campos_equipe.map((c) => `<li><b>${esc(c.nome)}</b><span>${FUNC[c.funcao] || 'Colaborador'} · ${c.permissoes} permissão(ões)</span></li>`).join('')}</ul>` : '<p class="vazio">Não faz parte da equipe de nenhum campo. O Comando de cada campo adiciona a equipe dele.</p>'}
      <a class="btn sec mini" href="#/painel/usuario/${id}/permissoes">Ajustar permissões campo a campo</a></div>
    <div class="caixa"><div class="adm-sec"><span class="adm-n">4</span><h2>Suporte do site</h2>${s?.ativo ? '<span class="chip">Ativo</span>' : s ? '<span class="chip alerta">Pausado</span>' : ''}</div>
      ${p.papel === 'admin' ? '<p class="vazio">Admin Master já vê tudo. Não precisa de acesso de suporte.</p>' : `<div id="fx-sup">${caixasSuporte(s?.permissoes || [])}</div>
        <div class="acoes"><button class="btn mini" type="button" id="fx-sup-salvar">${s ? 'Salvar acessos' : 'Tornar Suporte do site'}</button>
        ${s ? `<button class="btn sec mini" type="button" id="fx-sup-pausar">${s.ativo ? 'Pausar acesso' : 'Reativar acesso'}</button><button class="btn sec mini" type="button" id="fx-sup-tirar">Remover do suporte</button>` : ''}</div>
        <p class="vazio">O Suporte entra pela tela do Admin e vê só o que estiver marcado.</p>`}</div>
    <div class="caixa"><div class="adm-sec"><span class="adm-n">5</span><h2>Lojista</h2></div>
      ${f.lojas.length ? `<ul class="adm-ligs">${f.lojas.map((l) => `<li><b>${esc(l.nome)}</b>${l.ativo ? '<span class="chip">Ativa</span>' : '<span class="chip alerta">Inativa</span>'}<span class="acoes"><button class="btn sec mini" type="button" data-tirar-loja="${l.id}">Desligar</button></span></li>`).join('')}</ul>` : '<p class="vazio">Não cuida de nenhuma loja.</p>'}
      ${lojas.length ? `<form id="fx-loja" class="campos-form"><label>Dar acesso à loja<select id="fx-loja-id" required><option value="">Escolha a loja</option>${lojas.filter((l) => !f.lojas.some((x) => x.id === l.id)).map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('')}</select></label><button class="btn mini" type="submit">Ligar à loja</button></form>` : '<p class="vazio">Nenhuma loja cadastrada. Cadastre em Parceiros e fidelidade.</p>'}</div>
    </div>`;
  const rodar = async (fn, ok) => { try { await fn(); aviso(ok); rotear(); } catch (e) { falha(e); } };
  $('#fx-papel')?.addEventListener('change', (ev) => rodar(() => q(sb.rpc('definir_papel', { p_user: id, p_papel: ev.target.value })), 'Papel atualizado.'));
  $('#fx-nova-senha')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: trocar a senha'; return; }
    b.disabled = true;
    const { data, error } = await sb.functions.invoke('redefinir-senha', { body: { user_id: id } });
    if (error || data?.erro) { b.disabled = false; return aviso(data?.erro || error.message, true); }
    cartaoSenha($('#fx-senha'), p.nome || p.email, p.email, data.senha, p.telefone, null);
    b.textContent = 'Senha gerada';
  });
  $('#fx-encerrar')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: encerrar'; return; }
    try { await q(sb.rpc('encerrar_sessoes', { p_user: id })); aviso('Sessões encerradas. Os aparelhos dessa pessoa perdem o acesso em até uma hora.'); b.textContent = 'Sessões encerradas'; b.disabled = true; } catch (e) { falha(e); }
  });
  $('#fx-campo').addEventListener('change', () => { $('#fx-novo-l').hidden = $('#fx-campo').value !== 'novo'; $('#fx-novo').required = $('#fx-campo').value === 'novo'; });
  $('#fx-ligar').addEventListener('submit', (ev) => { ev.preventDefault(); rodar(async () => {
    let campoId = $('#fx-campo').value;
    if (campoId === 'novo') {
      campoId = crypto.randomUUID();
      await q(sb.from('campos').insert({ id: campoId, nome: $('#fx-novo').value.trim(), created_by: user.id }));
      if (id !== user.id) await q(sb.rpc('admin_vincular_comando', { p_user: user.id, p_campo: campoId, p_ligar: false })).catch(() => {});
    }
    await q(sb.rpc('admin_vincular_comando', { p_user: id, p_campo: campoId, p_ligar: true }));
    if ($('#fx-aprovar').checked) await q(sb.rpc('admin_aprovar_campo', { p_campo: campoId, p_aprovado: true }));
  }, 'Comando ligado ao campo.'); });
  $$('[data-aprovar]').forEach((b) => b.addEventListener('click', () => rodar(() => q(sb.rpc('admin_aprovar_campo', { p_campo: b.dataset.aprovar, p_aprovado: b.dataset.valor === 'true' })), b.dataset.valor === 'true' ? 'Campo aprovado.' : 'Aprovação retirada.')));
  $$('[data-desligar]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: desligar'; return; }
    rodar(() => q(sb.rpc('admin_vincular_comando', { p_user: id, p_campo: b.dataset.desligar, p_ligar: false })), 'Comando desligado do campo.');
  }));
  $('#fx-sup-salvar')?.addEventListener('click', () => rodar(() => q(sb.from('suporte_site').upsert({ user_id: id, permissoes: lerSuporte($('#fx-sup')), ativo: s ? s.ativo : true, criado_por: s?.criado_por || user.id, atualizado_em: new Date().toISOString() })), 'Acessos de suporte salvos.'));
  $('#fx-sup-pausar')?.addEventListener('click', () => rodar(() => q(sb.from('suporte_site').update({ ativo: !s.ativo, atualizado_em: new Date().toISOString() }).eq('user_id', id)), s.ativo ? 'Acesso pausado.' : 'Acesso reativado.'));
  $('#fx-sup-tirar')?.addEventListener('click', (ev) => {
    const b = ev.currentTarget;
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: remover'; return; }
    rodar(() => q(sb.from('suporte_site').delete().eq('user_id', id)), 'Removido do suporte.');
  });
  $('#fx-loja')?.addEventListener('submit', (ev) => { ev.preventDefault(); rodar(() => q(sb.from('parceiro_usuarios').insert({ parceiro_id: $('#fx-loja-id').value, user_id: id, criado_por: user.id })), 'Acesso à loja liberado.'); });
  $$('[data-tirar-loja]').forEach((b) => b.addEventListener('click', () => rodar(() => q(sb.from('parceiro_usuarios').delete().eq('parceiro_id', b.dataset.tirarLoja).eq('user_id', id)), 'Acesso à loja retirado.')));
}

/* ---------------- Time de suporte ---------------- */
async function timeSuporteAdmin() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master monta o time de suporte.');
  const lista = await q(sb.from('suporte_site').select('user_id, ativo, permissoes, created_at, pessoa:profiles!suporte_site_user_id_fkey(nome, email, codigo, telefone)').order('created_at'));
  app.innerHTML = `${topoAdmin('Time de suporte', 'Pessoas que ajudam você no site. Cada uma vê só o que você liberar.', '<a class="btn mini" href="#/painel/usuarios?novo=suporte">+ Cadastrar suporte</a>')}
    <div class="adm-kpis">${kpi('No time', lista.length)}${kpi('Ativos', lista.filter((x) => x.ativo).length)}${kpi('Pausados', lista.filter((x) => !x.ativo).length)}</div>
    ${lista.length ? `<div class="tabela-box"><table class="adm-tab"><thead><tr><th>Pessoa</th><th>Pode ver</th><th>Situação</th><th></th></tr></thead><tbody>
      ${lista.map((x) => `<tr><td><b>${esc(x.pessoa?.nome || '')}</b><small class="cod">#${x.pessoa?.codigo ?? '-----'}</small><br><span class="vazio">${esc(x.pessoa?.email || '')}</span></td>
        <td>${x.permissoes.length ? x.permissoes.map((k) => `<span class="chip">${esc(SUP_CHAVES[k]?.[0] || k)}</span>`).join(' ') : '<span class="vazio">Nada liberado</span>'}</td>
        <td>${x.ativo ? '<span class="chip">Ativo</span>' : '<span class="chip alerta">Pausado</span>'}</td>
        <td><a class="btn sec mini" href="#/painel/usuario/${x.user_id}">Editar acessos</a></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="caixa"><p class="vazio">Ninguém no time de suporte ainda.</p><p>Cadastre uma pessoa nova como "Suporte do site", ou abra a ficha de alguém já cadastrado e marque o passo 4.</p></div>'}`;
}
