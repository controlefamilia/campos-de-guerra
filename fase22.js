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
    { ic: 'usuarios', rot: 'Cadastro e acessos', href: '#/painel/usuarios', sub: [{ rot: 'Comandos', href: '#/painel/usuarios?tipo=gerente' }, { rot: 'Suporte do site', href: '#/painel/usuarios?tipo=suporte' }, { rot: 'Lojistas', href: '#/painel/usuarios?tipo=lojista' }, { rot: 'Operadores', href: '#/painel/usuarios?tipo=cliente' }, { rot: 'Admins', href: '#/painel/usuarios?tipo=admin' }] },
    { ic: 'metricas', rot: 'Interessados e acessos', sub: [{ rot: 'Testes grátis', href: '#/painel/testes' }, { rot: 'Interessados (donos de campo)', href: '#/painel/interessados' }, { rot: 'Acessos ao site', href: '#/painel/acessos' }] },
    { ic: 'org', rot: 'Comandos e campos', href: '#/painel/comandos' },
    { ic: 'usuarios', rot: 'Equipes dos campos', href: '#/painel/equipes-campos' },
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
    const t = ev.target.value.trim();
    $$(itens).forEach((el) => { el.hidden = !!t && !casaBusca(el.dataset.busca, t); });
  });
}

/* ---------------- Equipes dos campos ---------------- */
async function equipesCamposAdmin() {
  if (!exigirLogin()) return;
  const [eq, d] = await Promise.all([q(sb.rpc('admin_equipes_campos')), q(sb.rpc('admin_painel'))]);
  const doComando = new URLSearchParams(hashAtual().split('?')[1] || '').get('comando');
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
let opSeq = 0;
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
    const t = txt.trim(), meu = ++opSeq;
    let ordem = null;
    if (t) { const achados = await q(sb.rpc('buscar_pessoas', { p_termo: t, p_limite: 30 })).catch(() => []); ordem = achados.map((p) => p.id); qy = qy.in('id', ordem.length ? ordem : ['00000000-0000-0000-0000-000000000000']); }
    try {
      let lista = await q(qy);
      if (meu !== opSeq) return;
      if (ordem) lista = lista.sort((a, b) => ordem.indexOf(a.id) - ordem.indexOf(b.id));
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
  let opTimer = null;
  $('#op-txt').addEventListener('input', () => { clearTimeout(opTimer); opTimer = setTimeout(() => { const t = $('#op-txt').value.trim(); if (t.length !== 1) carregar(t); }, 250); });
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
    <p class="vazio">Cada Comando cadastra o próprio campo ao entrar, e o campo já nasce aprovado.</p>`;
  filtrarPorTexto('#adm-busca', '.adm-cp');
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

// Uma aba para cada tipo de pessoa. Cada aba cadastra só o seu tipo, com só o que ele precisa.
const ABAS_PESSOAS = {
  cliente: { rot: 'Operadores', um: 'Operador', txt: 'Jogadores do site. Normalmente se cadastram sozinhos; aqui você cadastra por eles se precisar.' },
  gerente: { rot: 'Comandos', um: 'Comando', txt: 'Donos e responsáveis pelos campos. Cada Comando cuida dos campos ligados a ele e da equipe desses campos.' },
  suporte: { rot: 'Suporte', um: 'Suporte', txt: 'Seu time de ajuda no site. Entra pela tela do Admin e vê só o que você marcar.' },
  lojista: { rot: 'Lojistas', um: 'Lojista', txt: 'Pessoas que cuidam de uma loja na vitrine.' },
  admin: { rot: 'Admins', um: 'Admin Master', txt: 'Acesso total à plataforma. Cadastre só quem for de total confiança.' },
};

const PLANOS_LOJA = { basico: 'Loja Recruta', pro: 'Loja Tenente', premium: 'Loja Cabo', master: 'Loja Coronel' };
const campoCortesia = (id, valor = '2099-01-01') => `<label>Cortesia até<input type="date" id="${id}" required value="${valor}" min="${new Date().toISOString().slice(0, 10)}"></label>`;
function formCadastro(tipo) {
  const extra = tipo === 'gerente' ? `<div class="adm-passo"><span class="adm-n">2</span><div><h3>Cortesia do Comando</h3><div class="campos-form">
        <label>Nome da organização (campo ou empresa)<input id="nu-org" required minlength="2" maxlength="80"></label>${campoCortesia('nu-ate')}</div>
        <p class="vazio">Sem cobrança até a data escolhida. Quando ela passar, o acesso fecha sozinho. O Comando entra, troca a senha e cadastra o próprio campo, que já nasce aprovado.</p></div></div>`
    : tipo === 'suporte' ? `<div class="adm-passo"><span class="adm-n">2</span><div><h3>O que este suporte pode ver</h3>${caixasSuporte(['chamados', 'moderacao', 'menores'])}</div></div>`
    : tipo === 'lojista' ? `<div class="adm-passo"><span class="adm-n">2</span><div><h3>Cortesia da loja</h3><div class="campos-form">
        <label>Nome da loja<input id="nu-loja" required minlength="2" maxlength="80"></label>
        <label>Site da loja<input id="nu-site" required placeholder="https://sualoja.com.br" inputmode="url"></label>
        <label>Plano<select id="nu-plano">${Object.entries(PLANOS_LOJA).map(([k, v]) => `<option value="${k}"${k === 'master' ? ' selected' : ''}>${v}</option>`).join('')}</select></label>${campoCortesia('nu-ate')}</div>
        <p class="vazio">Sem cobrança até a data escolhida. O lojista entra, troca a senha e configura a loja.</p></div></div>` : '';
  return `<div class="caixa" id="nu-caixa" hidden><h2>Cadastrar ${ABAS_PESSOAS[tipo].um}</h2>
    <form id="novo-usuario" class="adm-passos">
      <div class="adm-passo"><span class="adm-n">1</span><div><h3>Dados da pessoa</h3><div class="campos-form">
        <label>Nome completo<input id="nu-nome" required></label>
        <label>WhatsApp<input type="tel" id="nu-telefone" placeholder="34 99999-0000"></label>
        <label>E-mail<input type="email" id="nu-email" required autocomplete="off"></label>
        <label>Senha provisória<span class="adm-senha"><input type="text" id="nu-senha" required minlength="8" autocomplete="off" value="${senhaAleatoria()}"><button class="btn sec mini" type="button" id="nu-outra">Outra</button></span></label>
      </div></div></div>${extra}
      <div class="acoes"><button class="btn" type="submit">Cadastrar ${ABAS_PESSOAS[tipo].um}</button><button class="btn sec" type="button" id="nu-cancelar">Cancelar</button></div>
    </form></div>`;
}

async function usuariosAdmin() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master cadastra e libera acessos.');
  const params = new URLSearchParams(hashAtual().split('?')[1] || '');
  const tipo = ABAS_PESSOAS[params.get('tipo')] ? params.get('tipo') : 'gerente';
  const [pessoas, cg, sup, pu, orgs, pedidos] = await Promise.all([
    q(sb.from('profiles').select('id, nome, email, telefone, papel, codigo, usuario, nickname, avatar_path, created_at, perfil_suspenso').order('created_at', { ascending: false }).limit(1000)),
    q(sb.from('campo_gerentes').select('user_id, campo:campos(id, nome, aprovado)')).catch(() => []),
    q(sb.from('suporte_site').select('user_id, ativo, permissoes')).catch(() => []),
    q(sb.from('parceiro_usuarios').select('user_id, parceiro:parceiros(id, nome, plano, plano_ate, cortesia, bloqueado_pagamento)')).catch(() => []),
    q(sb.from('organizacoes').select('titular_id, plano, cortesia_ate, assinatura_status, bloqueado_pagamento')).catch(() => []),
    q(sb.from('pedidos_senha').select('*').eq('atendido', false).order('created_at')).catch(() => []),
  ]);
  const ehSup = (p) => sup.some((s) => s.user_id === p.id), ehLoj = (p) => pu.some((x) => x.user_id === p.id);
  // Cada pessoa aparece só na aba do papel dela (Suporte e Lojista saem da aba Operadores)
  const doTipo = (p, k) => (k === 'suporte' ? ehSup(p) : k === 'lojista' ? ehLoj(p) : k === 'cliente' ? p.papel === 'cliente' && !ehSup(p) && !ehLoj(p) : p.papel === k);
  const situacao = (cortesia, ate, bloq, status) => (bloq ? '<span class="chip alerta">Bloqueado</span>' : cortesia ? `<span class="chip">Cortesia até ${String(ate).slice(0, 10).split('-').reverse().join('/')}</span>` : `<span class="chip">${status === 'ativa' || status === undefined ? 'Plano pago' : esc(status)}</span>`);
  // Pedido de nova senha aparece só na aba do tipo da pessoa (sem cadastro: aba Operadores); as outras abas mostram só um "!" no botão
  const tipoDe = (p) => (p ? Object.keys(ABAS_PESSOAS).find((k) => doTipo(p, k)) : null) || 'cliente';
  const pessoaPedido = (pd) => pessoas.find((x) => (x.email || '').toLowerCase() === pd.email);
  const pedidosAba = (k) => pedidos.filter((pd) => tipoDe(pessoaPedido(pd)) === k);
  const pedidosAqui = pedidosAba(tipo);
  const planoCmd = (p) => { const o = orgs.find((x) => x.titular_id === p.id); return o ? situacao(!!o.cortesia_ate, o.cortesia_ate, o.bloqueado_pagamento, o.assinatura_status) : '<span class="vazio">Sem plano</span>'; };
  const cols = {
    cliente: ['Cidade', (p) => '—'],
    gerente: ['Plano e campos', (p) => planoCmd(p) + '<br>' + (cg.filter((x) => x.user_id === p.id && x.campo).map((x) => esc(x.campo.nome)).join('<br>') || '<span class="vazio">Ainda não cadastrou o campo</span>')],
    suporte: ['Pode ver', (p) => { const s = sup.find((x) => x.user_id === p.id); return (s.ativo ? '' : '<span class="chip alerta">Pausado</span> ') + (s.permissoes.map((k) => `<span class="chip">${esc(SUP_CHAVES[k]?.[0] || k)}</span>`).join(' ') || '<span class="vazio">Nada liberado</span>'); }],
    lojista: ['Loja e plano', (p) => pu.filter((x) => x.user_id === p.id && x.parceiro).map((x) => `${esc(x.parceiro.nome)} · ${PLANOS_LOJA[x.parceiro.plano] || esc(x.parceiro.plano || '')}<br>${situacao(x.parceiro.cortesia, x.parceiro.plano_ate, x.parceiro.bloqueado_pagamento)}`).join('<br>')],
    admin: ['', () => ''],
  }[tipo];
  app.innerHTML = `${topoAdmin('Usuários e acessos', 'Escolha o tipo de pessoa. Cada aba cadastra e mostra só aquele tipo.')}
    ${pedidosAqui.length ? `<div class="caixa adm-pend"><h2>Pedidos de nova senha</h2><ul>${pedidosAqui.map((pd) => { const u = pessoas.find((x) => (x.email || '').toLowerCase() === pd.email); return `<li><a href="${u ? '#/painel/usuario/' + u.id : '#/painel/usuarios'}"><b>!</b><span>${esc(u?.nome || pd.email)} pediu senha nova · ${dataBR(pd.created_at)}</span>${ic('seta')}</a></li>`; }).join('')}</ul></div>` : ''}
    <div class="adm-abas" role="tablist">${Object.entries(ABAS_PESSOAS).map(([k, a]) => `<a role="tab" href="#/painel/usuarios?tipo=${k}" aria-selected="${k === tipo}">${a.rot} <small>${pessoas.filter((p) => doTipo(p, k)).length}</small>${k !== tipo && pedidosAba(k).length ? `<b class="adm-aba-alerta" title="${pedidosAba(k).length} pedido(s) de nova senha">!</b>` : ''}</a>`).join('')}</div>
    <div class="caixa adm-aba-topo"><div><h2>${ABAS_PESSOAS[tipo].rot}</h2><p class="vazio">${ABAS_PESSOAS[tipo].txt}</p></div><button class="btn mini" type="button" id="abrir-novo">+ Cadastrar ${ABAS_PESSOAS[tipo].um}</button></div>
    <div id="nu-resultado"></div>
    ${formCadastro(tipo)}
    <div class="adm-filtro"><input id="adm-busca" type="search" placeholder="Nome, e-mail ou #número" autocomplete="off"></div>
    <div class="tabela-box"><table class="adm-tab"><thead><tr><th>Pessoa</th>${cols[0] && tipo !== 'cliente' ? `<th>${cols[0]}</th>` : ''}<th>Cadastro</th><th></th></tr></thead><tbody id="us-linhas"></tbody></table></div>`;
  const lista = pessoas.filter((p) => doTipo(p, tipo));
  const desenhar = () => {
    const t = ($('#adm-busca').value || '').trim();
    const vis = lista.filter((p) => !t || casaBusca(`${p.nome} ${p.email} ${p.codigo} ${p.usuario || ''} ${p.nickname || ''}`, t));
    $('#us-linhas').innerHTML = vis.slice(0, 300).map((p) => `<tr><td><span class="adm-pessoa">${fotoPessoa(p)}<span><b>${esc(p.nome || 'Sem nome')}</b><small class="cod">#${p.codigo ?? '-----'}</small><br><span class="vazio">${esc(p.email || '')}</span></span></span>${p.perfil_suspenso ? ' <span class="chip alerta">suspenso</span>' : ''}</td>
      ${cols[0] && tipo !== 'cliente' ? `<td>${cols[1](p)}</td>` : ''}<td>${dataBR(p.created_at)}</td>
      <td><a class="btn sec mini" href="#/painel/usuario/${p.id}?de=${tipo}">Abrir ficha</a></td></tr>`).join('') || `<tr><td colspan="4" class="vazio">Nenhum ${ABAS_PESSOAS[tipo].um.toLowerCase()} ${t ? 'encontrado' : 'cadastrado ainda'}.</td></tr>`;
  };
  $('#adm-busca').addEventListener('input', desenhar);
  desenhar();
  $('#nu-outra').addEventListener('click', () => { $('#nu-senha').value = senhaAleatoria(); });
  $('#abrir-novo').addEventListener('click', () => { $('#nu-caixa').hidden = false; $('#nu-nome').focus(); });
  $('#nu-cancelar').addEventListener('click', () => { $('#nu-caixa').hidden = true; });
  if (params.get('novo')) $('#nu-caixa').hidden = false;
  $('#novo-usuario').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const botao = $('button[type=submit]', ev.target); botao.disabled = true;
    const dados = { nome: $('#nu-nome').value.trim(), telefone: $('#nu-telefone').value.trim(), email: $('#nu-email').value.trim(), senha: $('#nu-senha').value };
    try {
      const { data, error } = await sb.functions.invoke('criar-usuario', { body: { ...dados, papel: ['gerente', 'admin'].includes(tipo) ? tipo : 'cliente' } });
      if (error) throw error;
      if (data?.erro) throw new Error(data.erro);
      const id = data.id;
      if (tipo === 'gerente') await q(sb.rpc('admin_cortesia_comando', { p_user: id, p_nome: $('#nu-org').value.trim(), p_ate: $('#nu-ate').value }));
      if (tipo === 'suporte') await q(sb.from('suporte_site').insert({ user_id: id, permissoes: lerSuporte($('#novo-usuario')), criado_por: user.id }));
      if (tipo === 'lojista') await q(sb.rpc('admin_cortesia_lojista', { p_user: id, p_loja: $('#nu-loja').value.trim(), p_site: $('#nu-site').value.trim(), p_plano: $('#nu-plano').value, p_ate: $('#nu-ate').value }));
      $('#nu-caixa').hidden = true; ev.target.reset();
      cartaoSenha($('#nu-resultado'), dados.nome, dados.email, dados.senha, dados.telefone, id);
      aviso(ABAS_PESSOAS[tipo].um + ' cadastrado.');
    } catch (err) { falha(err); } finally { botao.disabled = false; }
  });
}

/* ---------------- Ficha da pessoa: mostra só o que ela é ---------------- */
async function fichaUsuarioAdmin(id) {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master abre a ficha completa.');
  const de = new URLSearchParams(hashAtual().split('?')[1] || '').get('de');
  const [f, at] = await Promise.all([q(sb.rpc('admin_ficha', { p_user: id })), q(sb.rpc('admin_usuario_atividade', { p_user: id })).catch(() => null)]);
  const p = f?.perfil;
  if (!p) return negado('Pessoa não encontrada.');
  const eu = p.id === user.id, s = f.suporte;
  const FUNC = { portaria: 'Portaria', arbitro: 'Árbitro', suporte: 'Apoio', transmissor: 'Transmissor' };
  const ehCmd = p.papel === 'gerente' || f.campos_comando.length || (f.organizacoes || []).length, ehAdm = p.papel === 'admin';
  const papeis = [ehAdm && 'Admin Master', ehCmd && 'Comando', s && 'Suporte do site', f.lojas.length && 'Lojista', f.campos_equipe.length && 'Equipe de campo', !ehAdm && !ehCmd && 'Operador'].filter(Boolean);
  const voltar = de && ABAS_PESSOAS[de] ? `#/painel/usuarios?tipo=${de}` : '#/painel/usuarios';
  const blocos = [];
  // Dados e senha (todo mundo)
  blocos.push(`<div class="caixa"><h2>Dados e acesso</h2>
    <div class="adm-cred"><span>E-mail</span><b>${esc(p.email || '—')}</b><span>WhatsApp</span><b>${esc(p.telefone || '—')}</b><span>Cadastro</span><b>${dataBR(p.created_at)}</b></div>
    ${eu ? '<p class="vazio">Esta é a sua conta.</p>' : `<div class="acoes"><button class="btn sec mini" type="button" id="fx-nova-senha">Gerar senha provisória</button><button class="btn sec mini" type="button" id="fx-encerrar">Encerrar sessões</button></div>`}</div>`);
  if (at) {
    const qd = (d) => (d ? dataBR(d) : '—'), orig = at.primeira?.origem;
    const nomeOrig = orig ? (typeof NOME_ORIGEM !== 'undefined' && NOME_ORIGEM[orig]) || orig : 'Sem registro';
    blocos.push(`<div class="caixa"><h2>Atividade</h2>
      <div class="adm-cred"><span>Último login</span><b>${qd(at.ultimo_login)}</b><span>Último acesso ao site</span><b>${qd(at.ultimo_acesso)}</b>
        <span>Visitas em 30 dias</span><b>${at.visitas_30d} (${at.paginas_30d} páginas)</b><span>Primeira origem registrada</span><b>${esc(nomeOrig)}${at.primeira?.campanha ? ` · campanha ${esc(at.primeira.campanha)}` : ''}</b>
        <span>Aparelho</span><b>${esc({ celular: 'Celular', computador: 'Computador', tablet: 'Tablet' }[at.aparelho] || '—')}${at.usa_app ? ' · usa o app instalado' : ''}</b><span>Cidade aproximada</span><b>${esc(at.cidade || '—')}</b>
        <span>Ingressos</span><b>${at.ingressos} (${at.ingressos_pagos} pagos, ${at.presencas} presenças)</b><span>Aluguéis</span><b>${at.alugueis}</b>
        ${at.interesse ? `<span>Interesse em plano</span><b><a href="#/painel/interessados">${esc(({ novo: 'Novo', contatado: 'Contatado', negociando: 'Negociando', cliente: 'Virou cliente', perdido: 'Não quis' })[at.interesse.status] || at.interesse.status)}</a></b>` : ''}</div>
      ${(at.ultimas || []).length ? `<h3>Últimas páginas</h3><ul class="adm-ligs fx-paginas">${at.ultimas.map((u) => `<li><span>${esc(u.pagina)}</span><span class="vazio">${dataBR(u.quando)}</span></li>`).join('')}</ul>` : ''}
      <p class="vazio">O registro de acessos começou em 20/12/2026: antes disso não há último acesso nem origem.</p></div>`);
  }
  const dataISO = (d) => (d ? String(d).slice(0, 10) : '');
  const sit = (cortesia, ate, bloq, status) => (bloq ? '<span class="chip alerta">Bloqueado</span>' : cortesia ? `<span class="chip">Cortesia até ${String(ate).slice(0, 10).split('-').reverse().join('/')}</span>` : `<span class="chip">${status === 'ativa' ? 'Plano pago' : esc(status || '')}</span>`);
  if (ehCmd) blocos.push(`<div class="caixa"><h2>Plano do Comando</h2>
    ${(f.organizacoes || []).length ? `<ul class="adm-ligs">${f.organizacoes.map((o) => `<li><b>${esc(o.nome)}</b>${sit(!!o.cortesia_ate, o.cortesia_ate, o.bloqueado, o.status)}
      ${o.cortesia_ate ? `<span class="acoes"><input type="date" class="adm-data" data-ate-org="${o.id}" value="${dataISO(o.cortesia_ate)}"><button class="btn sec mini" type="button" data-salvar-org="${o.id}">Mudar data</button></span>` : ''}</li>`).join('')}</ul>`
      : '<p class="vazio">Sem plano. Use "Mudar o papel" para dar cortesia, ou o Comando compra o plano no site.</p>'}
    <h3>Campos</h3>
    ${f.campos_comando.length ? `<ul class="adm-ligs">${f.campos_comando.map((c) => `<li><a href="#/painel/campo/${c.id}"><b>${esc(c.nome)}</b></a>${c.aprovado ? '<span class="chip">No site</span>' : '<span class="chip alerta">Fora do site</span>'}</li>`).join('')}</ul>` : '<p class="vazio">Ainda não cadastrou o campo. Ele mesmo cadastra ao entrar, e o campo já nasce aprovado.</p>'}</div>`);
  if (s) blocos.push(`<div class="caixa"><h2>O que este suporte pode ver ${s.ativo ? '<span class="chip">Ativo</span>' : '<span class="chip alerta">Pausado</span>'}</h2>
    <div id="fx-sup">${caixasSuporte(s.permissoes || [])}</div>
    <div class="acoes"><button class="btn mini" type="button" id="fx-sup-salvar">Salvar</button><button class="btn sec mini" type="button" id="fx-sup-pausar">${s.ativo ? 'Pausar acesso' : 'Reativar acesso'}</button><button class="btn sec mini" type="button" id="fx-sup-tirar">Tirar do suporte</button></div></div>`);
  if (f.lojas.length) blocos.push(`<div class="caixa"><h2>Lojas que cuida</h2><ul class="adm-ligs">${f.lojas.map((l) => `<li><b>${esc(l.nome)}</b><span>${PLANOS_LOJA[l.plano] || esc(l.plano || '')}</span>${sit(l.cortesia, l.plano_ate, l.bloqueado)}
      <span class="acoes">${l.cortesia ? `<input type="date" class="adm-data" data-ate-loja="${l.id}" value="${dataISO(l.plano_ate)}"><button class="btn sec mini" type="button" data-salvar-loja="${l.id}">Mudar data</button>` : ''}<button class="btn sec mini" type="button" data-tirar-loja="${l.id}">Tirar da loja</button></span></li>`).join('')}</ul></div>`);
  if (f.campos_equipe.length) blocos.push(`<div class="caixa"><h2>Equipe de campo</h2><p class="vazio">Quem coloca a pessoa na equipe é o Comando do campo.</p>
    <ul class="adm-ligs">${f.campos_equipe.map((c) => `<li><b>${esc(c.nome)}</b><span>${FUNC[c.funcao] || 'Colaborador'} · ${c.permissoes} permissão(ões)</span></li>`).join('')}</ul>
    <a class="btn sec mini" href="#/painel/usuario/${id}/permissoes">Ajustar permissões</a></div>`);
  // Mudar papel: fechado, só abre se o Admin pedir
  const opcoes = eu ? [] : [
    !(f.organizacoes || []).length && !ehAdm && ['cmd', 'Dar cortesia de Comando'], !s && !ehAdm && ['sup', 'Colocar no time de Suporte'], !ehAdm && ['loja', 'Dar cortesia de Lojista'],
    !ehAdm && ['adm', 'Tornar Admin Master'], ehAdm && ['op', 'Tirar de Admin Master'], ehCmd && !f.campos_comando.length && !(f.organizacoes || []).length && ['op', 'Voltar a ser só Operador'],
  ].filter(Boolean);
  app.innerHTML = `<a class="voltar" href="${voltar}">← Usuários e acessos</a>
    ${topoAdmin(`${esc(p.nome || 'Sem nome')}<small class="cod">#${p.codigo ?? '-----'}</small>`, papeis.map((x) => `<span class="chip">${x}</span>`).join(' '))}
    <div id="fx-senha"></div>
    <div class="adm-ficha">${blocos.join('')}</div>
    ${opcoes.length ? `<details class="caixa adm-mudar"><summary>Mudar o papel desta pessoa</summary>
      <div class="acoes">${opcoes.map(([k, r]) => `<button class="btn sec mini" type="button" data-mudar="${k}">${r}</button>`).join('')}</div><div id="fx-mudar"></div></details>` : ''}`;
  const rodar = async (fn, ok) => { try { await fn(); aviso(ok); rotear(); } catch (e) { falha(e); } };
  $$('[data-mudar]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.mudar, alvo = $('#fx-mudar');
    if (k === 'cmd') {
      alvo.innerHTML = `<form id="fx-cmd" class="campos-form"><label>Nome da organização (campo ou empresa)<input id="fx-org" required minlength="2" maxlength="80"></label>${campoCortesia('fx-ate')}<button class="btn mini" type="submit">Dar cortesia</button></form>
        <p class="vazio">A pessoa vira Comando sem cobrança até a data. Ela mesma cadastra o campo ao entrar.</p>`;
      $('#fx-cmd').addEventListener('submit', (ev) => { ev.preventDefault(); rodar(() => q(sb.rpc('admin_cortesia_comando', { p_user: id, p_nome: $('#fx-org').value.trim(), p_ate: $('#fx-ate').value })), 'Cortesia de Comando liberada.'); });
    }
    if (k === 'sup') {
      alvo.innerHTML = `<p class="vazio">Marque o que este suporte pode ver.</p>${caixasSuporte(['chamados'])}<button class="btn mini" type="button" id="fx-sup-criar">Colocar no suporte</button>`;
      $('#fx-sup-criar').addEventListener('click', () => rodar(() => q(sb.from('suporte_site').insert({ user_id: id, permissoes: lerSuporte(alvo), criado_por: user.id })), 'Pessoa colocada no time de suporte.'));
    }
    if (k === 'loja') {
      alvo.innerHTML = `<form id="fx-loja" class="campos-form"><label>Nome da loja<input id="fx-loja-nome" required minlength="2" maxlength="80"></label><label>Site da loja<input id="fx-site" required inputmode="url" placeholder="https://sualoja.com.br"></label>
        <label>Plano<select id="fx-plano">${Object.entries(PLANOS_LOJA).map(([kk, v]) => `<option value="${kk}"${kk === 'master' ? ' selected' : ''}>${v}</option>`).join('')}</select></label>${campoCortesia('fx-ate')}<button class="btn mini" type="submit">Dar cortesia</button></form>`;
      $('#fx-loja').addEventListener('submit', (ev) => { ev.preventDefault(); rodar(() => q(sb.rpc('admin_cortesia_lojista', { p_user: id, p_loja: $('#fx-loja-nome').value.trim(), p_site: $('#fx-site').value.trim(), p_plano: $('#fx-plano').value, p_ate: $('#fx-ate').value })), 'Cortesia de Lojista liberada.'); });
    }
    if (k === 'adm' || k === 'op') {
      alvo.innerHTML = `<p>${k === 'adm' ? 'Admin Master vê e muda tudo no site.' : 'A pessoa volta a ter só a conta de jogador.'}</p><button class="btn mini" type="button" id="fx-papel-ok">Confirmar</button>`;
      $('#fx-papel-ok').addEventListener('click', () => rodar(() => q(sb.rpc('definir_papel', { p_user: id, p_papel: k === 'adm' ? 'admin' : 'cliente' })), 'Papel atualizado.'));
    }
  }));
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
  $$('[data-salvar-org]').forEach((b) => b.addEventListener('click', () => rodar(() => q(sb.rpc('admin_definir_cortesia', { p_tipo: 'comando', p_id: b.dataset.salvarOrg, p_ate: $(`[data-ate-org="${b.dataset.salvarOrg}"]`).value })), 'Data da cortesia atualizada.')));
  $$('[data-salvar-loja]').forEach((b) => b.addEventListener('click', () => rodar(() => q(sb.rpc('admin_definir_cortesia', { p_tipo: 'loja', p_id: b.dataset.salvarLoja, p_ate: $(`[data-ate-loja="${b.dataset.salvarLoja}"]`).value })), 'Data da cortesia atualizada.')));
  $('#fx-sup-salvar')?.addEventListener('click', () => rodar(() => q(sb.from('suporte_site').update({ permissoes: lerSuporte($('#fx-sup')), atualizado_em: new Date().toISOString() }).eq('user_id', id)), 'Acessos de suporte salvos.'));
  $('#fx-sup-pausar')?.addEventListener('click', () => rodar(() => q(sb.from('suporte_site').update({ ativo: !s.ativo, atualizado_em: new Date().toISOString() }).eq('user_id', id)), s.ativo ? 'Acesso pausado.' : 'Acesso reativado.'));
  $('#fx-sup-tirar')?.addEventListener('click', (ev) => {
    const b = ev.currentTarget;
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: tirar'; return; }
    rodar(() => q(sb.from('suporte_site').delete().eq('user_id', id)), 'Tirado do time de suporte.');
  });
  $$('[data-tirar-loja]').forEach((b) => b.addEventListener('click', () => rodar(() => q(sb.from('parceiro_usuarios').delete().eq('parceiro_id', b.dataset.tirarLoja).eq('user_id', id)), 'Acesso à loja retirado.')));
}

// Endereço antigo do time de suporte: agora é a aba Suporte de Usuários e acessos
function timeSuporteAdmin() { location.replace('#/painel/usuarios?tipo=suporte'); }

/* ---------------- Primeiro acesso: senha → duas etapas → primeiros passos ---------------- */
function ofertaDoisFatores() {
  const seg = AREA === 'site' ? '#/seguranca' : '#/painel/seguranca';
  const depois = AREA === 'site' ? (ehLojista ? '#/minha-loja' : '#/') : '#/';
  sessionStorage.setItem('mostrar-passos', '1');
  app.innerHTML = `<div class="caixa estreita adm-2fa"><p class="rotulo">// Senha criada</p><h1>Quer mais segurança?</h1>
    <p>Com a <b>verificação em duas etapas</b>, além da senha o site pede um código de 6 números do aplicativo autenticador do seu celular (Google Authenticator, Microsoft Authenticator ou similar). Mesmo que alguém descubra a sua senha, não entra.</p>
    <p class="vazio">Você pode ativar agora ou depois, em Segurança da conta.</p>
    <div class="acoes"><a class="btn" href="${seg}">Ativar agora</a><a class="btn sec" href="${depois}">Agora não</a></div></div>`;
}

const PASSOS_TXT = {
  comando: { titulo: 'Seus 5 primeiros passos como Comando', passos: [
    ['Cadastrar o seu campo', 'Digite o nome do campo. Ele já entra aprovado e aparece no site.'],
    ['Completar a página do campo', 'Endereço, WhatsApp, fotos e logo: é o que o jogador vê.'],
    ['Configurar o recebimento', 'Chave Pix ou Pix automático pelo Asaas, para vender ingressos.'],
    ['Montar a sua equipe', 'Cadastre portaria e árbitros. Cada um entra com o próprio login.'],
    ['Criar o primeiro jogo', 'Data, preço e vagas. Depois é só publicar.'],
  ] },
  loja: { titulo: 'Seus 5 primeiros passos como Lojista', passos: [
    ['Completar os dados da loja', 'Descrição e logo: é o que o jogador vê na vitrine.'],
    ['Conectar a sua loja online', 'Nuvemshop ou Shopify, para trazer os produtos sozinhos.'],
    ['Escolher os produtos da vitrine', 'Marque o que aparece para os jogadores.'],
    ['Criar um cupom de desconto', 'O jogador usa o cupom e você vê as vendas que vieram daqui.'],
    ['Conferir a sua loja na vitrine', 'Veja como os jogadores enxergam a sua loja.'],
  ] },
};

async function estadoPassos(tipo) {
  if (tipo === 'comando') {
    const meus = (await q(sb.from('campo_gerentes').select('campo:campos(id, nome, endereco, cidade, whatsapp, logo_path, banner_path, pix_chave, pix_automatico)').eq('user_id', user.id)).catch(() => [])).map((x) => x.campo).filter(Boolean);
    const c = meus[0];
    if (!c) return { feitos: [false, false, false, false, false], links: ['#/', '#/', '#/', '#/', '#/'] };
    const [eq, ev] = await Promise.all([
      sb.from('colaborador_funcoes').select('user_id', { count: 'exact', head: true }).eq('campo_id', c.id).then((r) => r.count || 0).catch(() => 0),
      sb.from('eventos').select('id', { count: 'exact', head: true }).eq('campo_id', c.id).then((r) => r.count || 0).catch(() => 0),
    ]);
    const pag = `#/painel/campo/${c.id}`;
    return { feitos: [true, !!(c.endereco && c.cidade && c.whatsapp && (c.logo_path || c.banner_path)), !!(c.pix_chave || c.pix_automatico), eq > 0, ev > 0], links: ['#/', pag, pag, pag, pag] };
  }
  const lj = (await q(sb.rpc('minhas_lojas')).catch(() => []))[0];
  if (!lj) return null;
  const [p, ints, prods] = await Promise.all([q(sb.from('parceiros').select('descricao, logo_path, cupom').eq('id', lj.id).maybeSingle()).catch(() => null),
    sb.from('lojas_integracoes').select('id', { count: 'exact', head: true }).eq('parceiro_id', lj.id).then((r) => r.count || 0).catch(() => 0),
    sb.from('produtos').select('id', { count: 'exact', head: true }).eq('parceiro_id', lj.id).eq('ativo', true).then((r) => r.count || 0).catch(() => 0)]);
  let viu = false; try { viu = localStorage.getItem('viu-vitrine:' + user.id) === '1'; } catch { /* sem armazenamento */ }
  return { feitos: [!!(p?.descricao && p?.logo_path), ints > 0, prods > 0, !!p?.cupom, viu], links: ['#/minha-loja', '#/minha-loja', '#/minha-loja', '#/minha-loja', '#/lojas'] };
}

// Mostra o popup dos primeiros passos (uma vez por sessão, ou logo depois de criar a senha)
async function passosIniciais(tipo, forcar = false) {
  if (!user || ehAdmin()) return;
  if (tipo === 'comando' && perfil?.papel !== 'gerente') return;
  const e = await estadoPassos(tipo).catch(() => null);
  if (!e) return;
  const n = e.feitos.filter(Boolean).length, cfg = PASSOS_TXT[tipo];
  // Atalho fixo no alto da tela enquanto faltar passo
  $('#passos-atalho')?.remove();
  if (n < 5) app.insertAdjacentHTML('afterbegin', `<button type="button" id="passos-atalho" class="passos-atalho">Primeiros passos · ${n} de 5 feitos</button>`);
  $('#passos-atalho')?.addEventListener('click', () => passosIniciais(tipo, true));
  const jaViu = sessionStorage.getItem('passos-vistos:' + tipo) === '1', pedir = sessionStorage.getItem('mostrar-passos') === '1';
  if (n >= 5 || (!forcar && !pedir && jaViu)) return;
  sessionStorage.setItem('passos-vistos:' + tipo, '1'); sessionStorage.removeItem('mostrar-passos');
  const prox = e.feitos.indexOf(false);
  const m = abrirModal(`<div class="passos-pop"><p class="rotulo">// Bem-vindo</p><h2>${cfg.titulo}</h2><div class="passos-barra"><i style="width:${n * 20}%"></i></div>
    <ol class="passos-lista">${cfg.passos.map(([t, d], i) => `<li class="${e.feitos[i] ? 'feito' : i === prox ? 'agora' : ''}"><span class="passos-n">${e.feitos[i] ? '✓' : i + 1}</span><span><b>${t}</b><small>${d}</small></span></li>`).join('')}</ol>
    <div class="acoes"><button class="btn" type="button" id="passos-ir">${prox === 0 ? 'Começar' : 'Continuar'}: ${cfg.passos[prox][0].toLowerCase()}</button><button class="btn sec" type="button" id="passos-depois">Ver depois</button></div></div>`);
  m.querySelector('#passos-depois').addEventListener('click', fecharModal);
  m.querySelector('#passos-ir').addEventListener('click', () => {
    fecharModal();
    if (tipo === 'loja' && prox === 4) { try { localStorage.setItem('viu-vitrine:' + user.id, '1'); } catch { /* sem armazenamento */ } }
    const alvo = e.links[prox];
    if (hashAtual() !== alvo) location.hash = alvo;
    if (tipo === 'comando' && prox === 0) setTimeout(() => { $('#nc-nome')?.focus(); $('#nc-nome')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 600);
  });
}

// Admin Master não usa a área do jogador (ingressos, carreira, times...): pede a conta de jogador
const ROTAS_SO_JOGADOR = [/^\/ingressos/, /^\/alugueis/, /^\/alugar/, /^\/operador$/, /^\/beneficios/, /^\/minha-unidade/, /^\/dependentes/, /^\/em-jogo/, /^\/meus-times/, /^\/carteira/, /^\/minha-loja/];
function bloqueioAdminJogador(caminho) {
  if (AREA !== 'site' || !user || !ehAdmin() || !ROTAS_SO_JOGADOR.some((re) => re.test(caminho))) return false;
  app.innerHTML = `<div class="caixa estreita"><p class="rotulo">// Conta Admin</p><h1>Esta é a área do jogador</h1>
    <p>A conta Admin Master só administra o site. Para comprar ingressos, jogar e aparecer no ranking, entre com a sua conta de jogador.</p>
    <div class="acoes"><a class="btn" href="admin/#/">Ir para o painel Admin</a><button class="btn sec" type="button" id="sair-admin">Sair e entrar como jogador</button></div></div>`;
  $('#sair-admin').addEventListener('click', async () => { await sb.auth.signOut(); location.hash = '#/entrar'; location.reload(); });
  return true;
}
