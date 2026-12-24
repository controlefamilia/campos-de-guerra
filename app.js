/* Airsoft Base Brasil — site de ingressos de airsoft. Dados e login: Supabase. */
// O endereço de teste (teste.airsoftbasebrasil.pages.dev) usa o banco de teste; os demais, o banco oficial.
const AMBIENTE_TESTE = /^teste\./.test(location.hostname);
const SUPABASE_URL = AMBIENTE_TESTE ? 'https://oqtxyetuuptpgdmkhemk.supabase.co' : 'https://cfofwpyaeotdecbractt.supabase.co';
const SUPABASE_KEY = AMBIENTE_TESTE ? 'sb_publishable_lI9sP0L47P_y-2lz1ApxAQ_5suYibpk' : 'sb_publishable_7olMdbsGSBSAIsUQtuCh0A_gulMQ6H1'; // chaves públicas; o acesso é controlado pelas regras do banco
if (AMBIENTE_TESTE) { document.title = 'TESTE · ' + document.title; document.body.insertAdjacentHTML('afterbegin', '<div class="faixa-teste">AMBIENTE DE TESTE · dados de teste, não use para vendas reais</div>'); }
const RECUPERANDO = /type=recovery/.test(location.hash); // voltou do link de "esqueci minha senha"
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const MODALIDADES = ['SAR', 'Pré-SAR', 'MilSim', 'CQB', 'Skirmish', 'Speedsoft', 'Treino', 'Outro'];
const STATUS_EVENTO = { rascunho: 'Rascunho', publicado: 'Publicado', encerrado: 'Encerrado', cancelado: 'Cancelado' };
const STATUS_INGRESSO = {
  aguardando_pagamento: ['Aguardando pagamento', 'alerta'], pago: ['Pago', 'ok'],
  utilizado: ['Utilizado', 'cinza'], cancelado: ['Cancelado', 'vermelho'],
};
const PAPEIS = { cliente: 'Cliente', gerente: 'Comando', admin: 'Admin Master' };
const CATEGORIAS = {
  despesa: ['Aluguel do campo', 'Água e luz', 'Manutenção', 'Equipe e staff', 'Marketing', 'Impostos e taxas', 'Equipamentos', 'Outras despesas'],
  receita: ['Patrocínio', 'Aluguel de equipamento', 'Venda de BBs e cantina', 'Outras receitas'],
};

const app = document.getElementById('app');
// Três áreas: 'site' (clientes), 'equipe' (gerentes e colaboradores) e 'admin' (Admin Master)
const AREA = document.body.dataset.area || 'site';
const RAIZ = AREA === 'site' ? '' : '../';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Um só lugar para idioma, moeda e país: é o ponto de partida para abrir o site em outros países
const LOCAL = { idioma: 'pt-BR', moeda: 'BRL', pais: 'BR', fuso: 'America/Sao_Paulo' };
const ROTA_INICIAL = document.querySelector('meta[name="rota-inicial"]')?.content || '';
// O resumo que o servidor manda para buscadores some assim que o site abre de verdade
document.querySelector('#app > .ssr')?.setAttribute('hidden', '');
const brl = (c) => (c / 100).toLocaleString(LOCAL.idioma, { style: 'currency', currency: LOCAL.moeda });
const dataBR = (d) => new Date(d).toLocaleString(LOCAL.idioma, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const paraInput = (d) => { const x = new Date(d); return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const diaBR = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
const soma = (l) => l.reduce((t, x) => t + x.valor_centavos, 0);
const sinal = (c) => `<span class="${c < 0 ? 'valor-neg' : 'valor-pos'}">${brl(c)}</span>`;
function resumoFinanceiro(lancs, ings) {
  const ingressos = soma(ings);
  const outras = soma(lancs.filter((l) => l.tipo === 'receita' && l.pago));
  const pagas = soma(lancs.filter((l) => l.tipo === 'despesa' && l.pago));
  return { ingressos, outras, pagas, aReceber: soma(lancs.filter((l) => l.tipo === 'receita' && !l.pago)),
    aPagar: soma(lancs.filter((l) => l.tipo === 'despesa' && !l.pago)), resultado: ingressos + outras - pagas };
}
function baixarCsv(nome, linhas) {
  const csv = '\ufeff' + linhas.map((l) => l.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chipStatus = (s) => `<span class="chip ${STATUS_INGRESSO[s][1]}">${STATUS_INGRESSO[s][0]}</span>`;
const opcoes = (lista, atual) => lista.map((o) => `<option${o === atual ? ' selected' : ''}>${esc(o)}</option>`).join('');

let user = null, perfil = null, ehColaborador = false, ehFinanceiro = false, leitorAtivo = null, avisoTimer = null;
const ehAdmin = () => perfil?.papel === 'admin';
const ehGerente = () => perfil?.papel === 'gerente' || ehAdmin();
const temPainel = () => ehGerente() || ehColaborador;

function aviso(texto, erro = false) {
  const el = document.getElementById('aviso');
  el.innerHTML = `<div class="${erro ? 'erro' : ''}">${esc(texto)}</div>`;
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => { el.innerHTML = ''; }, 5000);
}
const falha = (e) => { if (typeof ehFalhaDeRede === 'function' && ehFalhaDeRede(e)) { marcarOffline(); return aviso('Sem conexão com o servidor: esta ação precisa de internet. Portaria e jogo ao vivo continuam funcionando offline.', true); } aviso(e?.message || 'Algo deu errado. Tente de novo.', true); };
// Executa uma chamada ao Supabase e lança o erro, se houver
async function q(promessa) { const { data, error } = await promessa; if (error) throw error; return data; }
// Endereços limpos no site, sem "#": /entrar, /nome-do-campo, /nome-do-campo/nome-do-jogo.
// Os painéis da equipe e do Admin (equipe/, admin/) continuam com "#". Links antigos com "#/..." seguem funcionando.
const URL_LIMPA = AREA === 'site';
function hashAtual() { return URL_LIMPA && !/^#\//.test(location.hash) ? '#' + ((location.pathname.replace(/\/+$/, '') || '/') + location.search) : location.hash; }
function navegar(destino, trocar = false) {
  const c = String(destino || '/').replace(/^#/, '') || '/';
  if (!URL_LIMPA) { location.hash = '#' + c; return; }
  history[trocar ? 'replaceState' : 'pushState'](null, '', c);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
// Endereço com nome da página que já está aberta (ex.: /evento/<código> vira /nome-do-campo/nome-do-jogo), sem recarregar
function enderecoComNome(c) {
  if (!URL_LIMPA || !c || location.pathname + location.search === c) return;
  history.replaceState(null, '', c); rotear.ultima = hashAtual();
}
const urlCampo = (c) => (c?.slug ? '/' + c.slug : '/campo/' + c.id);
const urlJogo = (e) => (e?.slug && e?.campo_slug ? `/${e.campo_slug}/${e.slug}` : '/evento/' + e.id);
const ir = (hash) => { if (hashAtual() === hash) rotear(); else navegar(hash); };

// Sessão que caiu sozinha (senha trocada em outro aparelho, login encerrado, token vencido): a tela deixa de agir como logada
sb.auth.onAuthStateChange((ev) => {
  if (ev !== 'SIGNED_OUT') return;
  // O botão Sair já recarrega a sessão logo em seguida; aqui só tratamos quando ninguém fez isso
  setTimeout(async () => { if (!user) return; await carregarSessao(); aviso('Sua sessão terminou. Entre de novo para continuar.'); rotear(); }, 1200);
});
async function carregarSessao() {
  const { data: { session } } = await sb.auth.getSession();
  user = session?.user || null; perfil = null; ehColaborador = false; ehFinanceiro = false; ehLojista = false; SUPORTE = null;
  if (user) {
    // As cinco consultas saem juntas (antes iam uma depois da outra)
    const umDe = (t, col) => q(sb.from(t).select(col).eq('user_id', user.id).limit(1)).catch(() => []);
    let col, pm, fin, loj, sup, pend;
    // Na área da equipe, a conferência de pagamento pendente sai junto (antes era mais uma espera antes de abrir a tela)
    const pendencia = AREA !== 'site' && typeof pendenciaCache !== 'undefined' ? q(sb.rpc('minha_pendencia')).catch(() => undefined) : Promise.resolve(undefined);
    [perfil, col, pm, fin, loj, sup, pend] = await Promise.all([q(sb.from('profiles').select('*').eq('id', user.id).maybeSingle()).catch(() => null),
      umDe('evento_colaboradores', 'evento_id'), umDe('permissoes', 'campo_id'), umDe('financeiro_permissoes', 'campo_id'), umDe('parceiro_usuarios', 'parceiro_id'), umDe('suporte_site', 'permissoes, ativo'), pendencia]);
    if (pend !== undefined) pendenciaCache = { uid: user.id, quando: Date.now(), lista: pend || [] };
    SUPORTE = sup[0]?.ativo ? (sup[0].permissoes || []) : null;
    ehColaborador = col.length > 0 || pm.length > 0;
    ehFinanceiro = fin.length > 0;
    ehLojista = loj.length > 0;
    // Sem conexão, usa o último cadastro guardado neste aparelho para manter o login funcionando
    if (perfil) guardarCache('sessao:' + user.id, { perfil, ehColaborador, ehFinanceiro, ehLojista, SUPORTE });
    else { const c = lerCache('sessao:' + user.id); if (c) ({ perfil, ehColaborador, ehFinanceiro } = c), ehLojista = !!c?.ehLojista, SUPORTE = c?.SUPORTE || null; }
  }
  renderNav();
}

function renderNavAntigo() {
  const h = hashAtual() || '#/';
  const link = (href, txt) => `<a href="${href}"${h === href ? ' class="ativo" aria-current="page"' : ''}>${txt}</a>`;
  // Quem é da equipe ou Admin Master também é jogador: alterna entre as áreas sem trocar de login
  const areaEquipe = !user ? null : ehAdmin() ? ['admin/', 'Admin Master'] : (perfil?.papel === 'gerente' || ehColaborador || ehFinanceiro) ? ['equipe/', 'Equipe'] : null;
  let html;
  if (AREA === 'site') {
    html = link('#/', 'Jogos') + link('#/campos', 'Campos') + link('#/hall', 'Hall') + link('#/operadores', 'Operadores') + link('#/unidades', 'Unidades') + link('#/lojas', 'Lojas');
    if (user) {
      const nome = (perfil?.nome || user.email || 'Conta').trim().split(' ')[0];
      html += (ehAdmin() ? link('admin/#/', 'Painel Admin') : link('#/operador', 'Central do Operador') + link('#/avisos', 'Avisos') + link('#/ingressos', 'Meus ingressos')) + link('#/senha', 'Senha') + '<button type="button" id="sair">Sair</button>'
        + `<a class="eu" href="${areaEquipe ? areaEquipe[0] : '#/ingressos'}" title="${areaEquipe ? 'Voltar para a área ' + areaEquipe[1] : 'Meus ingressos'}"><i aria-hidden="true">${esc(nome[0].toUpperCase())}</i><span>${esc(nome)}${perfil?.codigo ? `<small class="cod">#${perfil.codigo}</small>` : ''}${areaEquipe ? `<small>voltar para ${areaEquipe[1]}</small>` : ''}</span></a>`;
    } else html += '<a class="btn mini" href="#/entrar">Login</a>';
  } else {
    html = `<span class="chip">${AREA === 'admin' ? (ehSuporte() ? 'Suporte do site' : 'Admin Master') : 'Equipe'}</span>`;
    if (user) html += link('#/', 'Painel') + link('#/painel/seguranca', 'Segurança') + link('#/senha', 'Senha') + '<button type="button" id="sair">Sair</button><a class="btn mini" href="../">Ver como jogador</a>';
    else html += '<a href="../">Ver site</a>';
  }
  $('#nav').innerHTML = html;
  if (user && AREA === 'site') contarAvisos().catch(() => {});
  $('#sair')?.addEventListener('click', async () => { navigator.serviceWorker?.controller?.postMessage('limpar'); Object.keys(localStorage).filter((k) => k.startsWith('cdb-cache:mapas:')).forEach((k) => localStorage.removeItem(k)); await sb.auth.signOut(); await carregarSessao(); ir('#/'); });
}
const autorizado = () => AREA === 'site' || (AREA === 'admin' ? ehAdmin() || ehSuporte() : perfil?.papel === 'gerente' || ((ehColaborador || ehFinanceiro) && !ehAdmin()));
function negadoArea() {
  // Admin ou Suporte que entrou pela Área Restrita da equipe: vai direto para a área do Admin
  if (AREA === 'equipe' && (ehAdmin() || (typeof ehSuporte === 'function' && ehSuporte()))) { location.replace('../admin/' + (MODO_APP ? '?app=1' : '') + '#/'); return; }
  if (AREA === 'equipe' && ehLojista && !(perfil?.papel === 'gerente' || ehColaborador || ehFinanceiro)) { location.replace('../' + (MODO_APP ? '?app=1' : '') + '#/minha-loja'); return; }
  app.innerHTML = `<div class="caixa estreita"><h2>Acesso restrito</h2>
    <p>${AREA === 'admin' ? 'Esta área é só para o Admin Master e o Suporte do site.' : 'Esta área é para Comandos e colaboradores.'}</p>
    ${AREA === 'equipe' && ehAdmin() ? '<a class="btn" href="../admin/">Ir para a área do Admin Master</a>' : ''}
    ${ehLojista ? '<a class="btn" href="../#/minha-loja">Ir para a área do Lojista</a>' : ''}
    <a class="btn sec" href="../">Ir para o site</a></div>`;
}

function exigirLogin() {
  if (user) return true;
  sessionStorage.setItem('voltar', hashAtual());
  ir('#/entrar');
  return false;
}
const negado = (txt = 'Você não tem acesso a esta área.') => { app.innerHTML = `<div class="caixa"><h2>Acesso restrito</h2><p>${esc(txt)}</p><a class="btn sec" href="#/">Voltar ao início</a></div>`; };

/* ---------------- Páginas públicas ---------------- */

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
const localTxt = (cidade, uf) => (cidade ? (uf && !cidade.includes(uf) ? `${cidade} - ${uf}` : cidade) : (uf || ''));
const NOMES_MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

// Endereços públicos que o Google lê (o servidor monta título, capa e resumo de cada um)
const TITULO_BASE = 'Airsoft no Brasil · campos e jogos de airsoft perto de você';
const tituloPagina = (t) => { document.title = (typeof AMBIENTE_TESTE !== 'undefined' && AMBIENTE_TESTE ? 'TESTE · ' : '') + (t ? `${t} · Airsoft Base Brasil` : TITULO_BASE); };
const CAMINHO_PUBLICO = /^\/(evento|campo|operador|unidade|campos|eventos|airsoft)(\/|$)/;
const slug = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const NOME_UF = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };
const linkCidade = (cidade, uf) => (cidade && uf ? `/airsoft/${uf.toLowerCase()}/${slug(String(cidade).replace(/\s*-\s*[A-Z]{2}$/, ''))}` : uf ? `/airsoft/${uf.toLowerCase()}` : '');
// Compartilhar: no celular abre o menu do aparelho (WhatsApp, Instagram...); no computador abre o WhatsApp Web e copia o link
async function compartilharLink(caminho, titulo, texto) {
  const url = location.origin + caminho;
  if (navigator.share) { try { await navigator.share({ title: titulo, text: texto, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); aviso('Link copiado. Abrindo o WhatsApp…'); } catch { /* sem área de transferência */ }
  window.open(`https://wa.me/?text=${encodeURIComponent(texto + ' ' + url)}`, '_blank', 'noopener');
}
// Clique em qualquer link interno do site: troca de tela sem recarregar e sem "#" no endereço
document.addEventListener('click', (ev) => {
  if (!URL_LIMPA || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  const a = ev.target.closest?.('a[href]'); if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
  const h = a.getAttribute('href');
  const interno = /^#\//.test(h) || (/^\/(?!\/)/.test(h) && !/^\/(equipe|admin|assets|vendor)(\/|$)/.test(h) && !/\.[a-z0-9]{2,5}(\?|$)/i.test(h));
  if (!interno) return;
  ev.preventDefault();
  navegar(h);
});

async function airsoftLocal(ufMin, cid) {
  const uf = ufMin.toUpperCase();
  if (!NOME_UF[uf]) return negado('Estado não encontrado.');
  await carregarPrecos();
  const [todos, evs] = await Promise.all([q(sb.from('campos').select('*').eq('ativo', true).eq('uf', uf).order('nome')),
    q(sb.from('vitrine_eventos').select('*').eq('status', 'publicado').eq('campo_uf', uf).gte('data_inicio', new Date().toISOString()).order('data_inicio').limit(30))]);
  const daCidade = (x) => slug(String(x || '').replace(/\s*-\s*[A-Z]{2}$/, ''));
  const cs = cid ? todos.filter((c) => daCidade(c.cidade) === cid) : todos;
  const es = cid ? evs.filter((e) => daCidade(e.campo_cidade) === cid) : evs;
  const nomeCidade = cid ? String(cs[0]?.cidade || es[0]?.campo_cidade || cid).replace(/\s*-\s*[A-Z]{2}$/, '') : '';
  const onde = cid ? `${nomeCidade} - ${uf}` : NOME_UF[uf];
  const cidades = [...new Map(todos.filter((c) => c.cidade).map((c) => [daCidade(c.cidade), String(c.cidade).replace(/\s*-\s*[A-Z]{2}$/, '')])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  tituloPagina(`Airsoft em ${onde} · campos e jogos`);
  app.innerHTML = `${capaPagina('campos', 'Onde jogar', `Airsoft em ${esc(onde)}`, `Campos e próximos jogos de airsoft em ${esc(onde)}. Garanta a vaga online e entre com o QR Code.`)}
    ${cid ? `<a class="voltar" href="/airsoft/${ufMin}">← Airsoft em ${esc(NOME_UF[uf])}</a>` : ''}
    <h2>Próximos jogos</h2>${es.length ? `<div class="grade">${es.map(cartaoEvento).join('')}</div>` : '<p class="vazio">Nenhum jogo marcado aqui por enquanto. Veja os campos abaixo e ative os avisos.</p>'}
    <h2>Campos${cid ? '' : ' no estado'}</h2>${cs.length ? `<div class="campos-grade">${cs.map(cartaoCampo).join('')}</div>` : '<p class="vazio">Ainda não há campos cadastrados aqui. É dono de campo? <a href="#/beneficios">Traga o seu campo</a>.</p>'}
    ${!cid && cidades.length ? `<div class="caixa"><h2>Cidades</h2><div class="acoes">${cidades.map(([s, n]) => `<a class="chip" href="/airsoft/${ufMin}/${s}">${esc(n)}</a>`).join('')}</div></div>` : ''}`;
}

function cartaoEvento(e) {
  const esgotado = e.vagas_restantes <= 0;
  const capa = e.banner_path || e.campo_banner_path;
  return `<a class="cartao" href="${urlJogo(e)}">
    ${capa ? `<img class="capa" src="${esc(urlMidia(capa))}" alt="" loading="lazy">` : ''}
    <span class="chip">${esc(e.modalidade)}</span>
    <h3>${esc(e.titulo)}</h3>
    <div class="meta"><span>${esc(e.campo_nome)}${localTxt(e.campo_cidade, e.campo_uf) ? ' · ' + esc(localTxt(e.campo_cidade, e.campo_uf)) : ''}</span><span>${dataBR(e.data_inicio)}</span></div>
    <div class="linha"><span class="preco">${brl(precoDe(e))}</span>
    <span class="chip ${esgotado ? 'vermelho' : 'cinza'}">${esgotado ? 'Esgotado' : `${e.vagas_restantes} de ${e.vagas} vagas`}</span></div>
  </a>`;
}
// Modalidades escritas pelo campo do jeito que vier ("MILSIN", "cqb", "pre sar"): mostra sempre no mesmo padrão
const NOMES_MODALIDADE = { cqb: 'CQB', sar: 'SAR', presar: 'Pré-SAR', milsim: 'Milsim', milsin: 'Milsim', speedsoft: 'Speedsoft', forfun: 'Forfun', woodland: 'Woodland', mata: 'Mata', urbano: 'Urbano', noturno: 'Noturno', treinamento: 'Treinamento', ctf: 'CTF' };
const nomeModalidade = (m) => { const k = slug(m).replace(/-/g, ''); return NOMES_MODALIDADE[k] || (m.trim().charAt(0).toUpperCase() + m.trim().slice(1).toLowerCase()); };
const listaModalidades = (txt) => [...new Set(String(txt || '').split(/[,;/]+/).map((m) => m.trim()).filter(Boolean).map(nomeModalidade))];
// Campo que ainda não subiu foto: usa uma foto do banco de imagens (sempre a mesma para o mesmo campo)
const FOTOS_CAMPO_PADRAO = ['https://images.unsplash.com/photo-1689251713606-fbbee3225ae6', 'https://images.unsplash.com/photo-1687349150004-9aceffe89a42',
  'https://images.unsplash.com/photo-1661339050715-007ee06d4dc7', 'https://images.unsplash.com/photo-1677506345287-22efe7c1e510', 'https://images.unsplash.com/photo-1541513982013-5dc4f56697f9'];
const fotoPadraoCampo = (id, w = 720) => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `${FOTOS_CAMPO_PADRAO[h % FOTOS_CAMPO_PADRAO.length]}?auto=format&fit=crop&q=60&w=${w}`; };
const cartaoCampo = (c) => `<a class="campo-cartao" href="${urlCampo(c)}">
  <img src="${esc(c.banner_path ? urlMidia(c.banner_path) : fotoPadraoCampo(c.id))}" alt="" loading="lazy"${c.banner_path ? '' : ' class="foto-banco"'}>
  <span class="campo-cartao-texto"><b>${esc(c.nome)}</b><span>${esc(localTxt(c.cidade, c.uf))}${listaModalidades(c.modalidades).length ? ' · ' + esc(listaModalidades(c.modalidades).join(', ')) : ''}</span></span></a>`;

// Links de navegação até a ENTRADA cadastrada do campo. Sem coordenadas, não inventa: mostra estado pendente.
function blocoMapa(c) {
  const lat = Number(c.latitude), lng = Number(c.longitude);
  const temCoord = c.latitude != null && c.longitude != null && Number.isFinite(lat) && Number.isFinite(lng);
  if (temCoord) return `<div class="acoes"><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(lat + ',' + lng)}">Abrir no Google Maps</a>
    <a class="btn sec" target="_blank" rel="noopener" href="https://waze.com/ul?ll=${encodeURIComponent(lat + ',' + lng)}&navigate=yes">Abrir no Waze</a></div>
    <p class="vazio">A rota leva até a entrada cadastrada pelo campo.</p>`;
  const end = [c.endereco, localTxt(c.cidade, c.uf)].filter(Boolean).join(', ');
  return `<p class="vazio">O ponto exato da entrada ainda não foi cadastrado pelo campo.</p>${c.endereco ? `<div class="acoes"><a class="btn sec" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(end)}">Buscar o endereço no Google Maps</a></div>` : ''}`;
}

// Barra de busca com lupa e botão "Filtros" que abre e fecha a gaveta de filtros
function barraBusca(p, dica) {
  return `<div class="busca-barra"><span class="busca-lupa">${ic('lupa')}</span><input type="search" id="${p}-texto" placeholder="${esc(dica)}" aria-label="${esc(dica)}" enterkeyhint="search" autocomplete="off">
    <button type="button" class="busca-filtro-btn" id="${p}-abrir" aria-expanded="false" aria-controls="${p}-filtros">${ic('filtro')}<span>Filtros</span><i id="${p}-qtd" hidden></i></button></div>`;
}
function ligarBarraBusca(p, filtros, aoMudar) {
  const bt = $('#' + p + '-abrir'), gaveta = $('#' + p + '-filtros'), qtd = $('#' + p + '-qtd');
  const contar = () => { const n = filtros.filter((s) => { const el = $(s); return el && (el.type === 'checkbox' ? el.checked : el.value); }).length; qtd.hidden = !n; qtd.textContent = n; };
  bt.addEventListener('click', () => { const abrir = !gaveta.classList.contains('aberta'); gaveta.classList.toggle('aberta', abrir); bt.setAttribute('aria-expanded', String(abrir)); bt.classList.toggle('ativo', abrir); });
  filtros.forEach((s) => $(s)?.addEventListener('input', contar));
  $('#' + p + '-texto')?.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); });
  if (filtros.some((s) => { const el = $(s); return el && (el.type === 'checkbox' ? el.checked : el.value); })) { gaveta.classList.add('aberta'); bt.setAttribute('aria-expanded', 'true'); bt.classList.add('ativo'); }
  contar();
  return contar;
}

async function eventosPagina() {
  tituloPagina('Próximos jogos de airsoft');
  await carregarPrecos();
  const [eventos, listaCampos] = await Promise.all([
    q(sb.from('vitrine_eventos').select('*').eq('status', 'publicado').gte('data_inicio', new Date().toISOString()).order('data_inicio')),
    q(sb.from('campos').select('*').eq('ativo', true).order('nome')),
  ]);
  const modalidades = [...new Set(eventos.map((e) => e.modalidade))].sort();
  const ufs = [...new Set(listaCampos.map((c) => c.uf).filter(Boolean))].sort();
  app.innerHTML = `
    ${capaPagina('eventos', 'Agenda', 'Jogos', 'Todos os jogos abertos nos campos da plataforma.')}
    <div class="caixa busca busca-compacta" id="busca-eventos">
      ${barraBusca('b', 'Buscar jogo ou campo')}
      <div class="busca-filtros" id="b-filtros"><div class="busca-filtros-dentro"><div class="campos-form">
        <label>Estado<select id="b-uf"><option value="">Todos</option>${opcoes(ufs)}</select></label>
        <label>Modalidade<select id="b-mod"><option value="">Todas</option>${opcoes(modalidades)}</select></label>
        <label>A partir de<input type="date" id="b-data"></label>
        <label>Preço até (R$)<input type="number" id="b-preco" min="0" step="1"></label>
      </div>
      <div class="linha"><label class="inline"><input type="checkbox" id="b-vagas"> Só jogos com vagas</label><label class="inline"><input type="checkbox" id="b-ini"> Jogos para iniciantes</label><button class="btn sec mini" type="button" id="b-limpar">Limpar busca</button></div>
    </div></div></div>
    <div class="linha"><div><p class="rotulo">// Próximos jogos</p><h2>Agenda aberta</h2></div><span class="vazio" id="b-total"></span></div>
    <div id="b-resultado"></div>`;
  const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filtrar = () => {
    const t = sem($('#b-texto').value.trim()), uf = $('#b-uf').value, mod = $('#b-mod').value, data = $('#b-data').value, preco = parseFloat($('#b-preco').value), vagas = $('#b-vagas').checked, ini = $('#b-ini').checked;
    const r = eventos.filter((e) => (!t || sem([e.titulo, e.campo_nome, e.campo_cidade, e.modalidade].join(' ')).includes(t)) && (!uf || e.campo_uf === uf) && (!mod || e.modalidade === mod)
      && (!data || paraInput(e.data_inicio).slice(0, 10) >= data) && (!(preco >= 0) || precoDe(e) <= preco * 100) && (!vagas || e.vagas_restantes > 0) && (!ini || e.aceita_iniciante));
    $('#b-total').textContent = `${r.length} de ${eventos.length} jogo${eventos.length === 1 ? '' : 's'}`;
    $('#b-resultado').innerHTML = r.length ? `<div class="agenda-lista">${r.map(linhaEvento).join('')}</div>`
      : `<p class="vazio">${eventos.length ? 'Nenhum jogo com estes filtros. Tente limpar a busca.' : 'Nenhum jogo aberto no momento.'}</p>`;
  };
  ['#b-texto', '#b-uf', '#b-mod', '#b-data', '#b-preco', '#b-vagas', '#b-ini'].forEach((s) => $(s).addEventListener('input', filtrar));
  const contarFiltros = ligarBarraBusca('b', ['#b-uf', '#b-mod', '#b-data', '#b-preco', '#b-vagas', '#b-ini'], filtrar);
  $('#b-limpar').addEventListener('click', () => { ['#b-texto', '#b-uf', '#b-mod', '#b-data', '#b-preco'].forEach((s) => { $(s).value = ''; }); $('#b-vagas').checked = false; $('#b-ini').checked = false; contarFiltros(); filtrar(); });
  filtrar();
}

async function campos(consulta) {
  tituloPagina('Campos de airsoft perto de você');
  const pc = new URLSearchParams(consulta || '');
  const lista = await q(sb.from('campos').select('*').eq('ativo', true).order('nome'));
  const ufs = [...new Set(lista.map((c) => c.uf).filter(Boolean))].sort();
  const favs = user ? (await q(sb.from('favoritos').select('campo_id').eq('user_id', user.id))).map((f) => f.campo_id) : [];
  const favoritos = lista.filter((c) => favs.includes(c.id));
  app.innerHTML = `${capaPagina('campos', 'Onde jogar', 'Campos', 'Todos os campos da plataforma. Busque pelo nome ou pela cidade.')}
    ${favoritos.length ? `<h2>Seus campos favoritos</h2><div class="campos-grade">${favoritos.map(cartaoCampo).join('')}</div><h2>Todos os campos</h2>` : ''}
    <div class="caixa busca busca-compacta">
      ${barraBusca('bc', 'Buscar campo ou cidade')}
      <div class="busca-filtros" id="bc-filtros"><div class="busca-filtros-dentro"><div class="campos-form"><label>Estado<select id="bc-uf"><option value="">Todos</option>${opcoes(ufs)}</select></label></div>
      <div class="filtros-campo"><label class="inline"><input type="checkbox" id="bc-ini"${pc.get('iniciante') ? ' checked' : ''}> Recebe iniciantes</label><label class="inline"><input type="checkbox" id="bc-aluga"${pc.get('aluguel') ? ' checked' : ''}> Aluga equipamento</label></div></div></div></div>
    <div id="bc-resultado"></div>
    ${ufs.length ? `<div class="caixa"><h2>Airsoft por estado</h2><div class="acoes">${ufs.map((u) => `<a class="chip" href="/airsoft/${u.toLowerCase()}">${esc(NOME_UF[u] || u)}</a>`).join('')}</div></div>` : ''}
    ${chamadaPlanos(true)}`;
  const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filtrar = () => {
    const t = sem($('#bc-texto').value.trim()), uf = $('#bc-uf').value;
    const ini = $('#bc-ini').checked, alu = $('#bc-aluga').checked;
    const r = lista.filter((c) => (!t || sem(c.nome + ' ' + (c.cidade || '')).includes(t)) && (!uf || c.uf === uf) && (!ini || c.aceita_iniciante) && (!alu || c.aluga_equipamento));
    $('#bc-resultado').innerHTML = r.length ? `<div class="campos-grade">${r.map(cartaoCampo).join('')}</div>` : '<p class="vazio">Nenhum campo encontrado. Tente outro nome ou cidade.</p>';
  };
  ligarBarraBusca('bc', ['#bc-uf', '#bc-ini', '#bc-aluga'], filtrar);
  $('#bc-texto').addEventListener('input', filtrar); $('#bc-uf').addEventListener('input', filtrar); $('#bc-ini').addEventListener('change', filtrar); $('#bc-aluga').addEventListener('change', filtrar); filtrar();
}

async function campo(id) {
  await carregarPrecos();
  const c = await q(sb.from('campos').select('*').eq('id', id).maybeSingle());
  if (!c) return negado('Campo não encontrado.');
  enderecoComNome(urlCampo(c)); window.PAGINA_ID = id;
  tituloPagina(`${c.nome} · campo de airsoft${localTxt(c.cidade, c.uf) ? ' em ' + localTxt(c.cidade, c.uf) : ''}`);
  const todos = await q(sb.from('vitrine_eventos').select('*').eq('campo_id', id).in('status', ['publicado', 'encerrado']).order('data_inicio'));
  const fotos = await q(sb.from('campo_fotos').select('path').eq('campo_id', id).order('created_at'));
  const agora = new Date();
  const futuros = todos.filter((e) => e.status === 'publicado' && new Date(e.data_inicio) > agora);
  const passados = todos.filter((e) => new Date(e.data_inicio) <= agora).reverse();
  const texto = (rot, v) => (v ? `<h3>${rot}</h3><p class="regras">${esc(v)}</p>` : '');
  app.innerHTML = `${cabecaDetalhe({ foto: c.banner_path ? urlMidia(c.banner_path) : '', voltar: { href: '#/campos', texto: 'Todos os campos' }, etiqueta: 'Campo', titulo: c.nome, linhas: [linkCidade(c.cidade, c.uf) ? `<a href="${linkCidade(c.cidade, c.uf)}">${esc(localTxt(c.cidade, c.uf))}</a>` : esc(localTxt(c.cidade, c.uf))],
      acoes: `<button class="btn sec mini" type="button" id="favoritar" hidden></button>${c.video_url ? `<a class="btn sec mini" href="${esc(c.video_url)}" target="_blank" rel="noopener">Assistir ao vídeo do campo</a>` : ''}<button class="btn sec mini" type="button" id="compartilhar">Compartilhar o campo</button>` })}
    ${c.modalidades || c.aceita_iniciante || c.aluga_equipamento ? `<div class="acoes">${listaModalidades(c.modalidades).map((m) => `<span class="chip">${esc(m)}</span>`).join('')}${chipsCampo(c)}</div>` : ''}
    <div class="duas">
      <div class="caixa"><h2>Sobre o campo</h2>${c.descricao ? `<p class="regras">${esc(c.descricao)}</p>` : '<p class="vazio">O campo ainda não publicou a descrição.</p>'}
        ${texto('Estrutura', c.estrutura)}${texto('Contato oficial', c.contato)}</div>
      <div class="caixa"><h2>Localização e acesso</h2>
        ${c.endereco ? `<p>${esc(c.endereco)}${c.cep ? ' · CEP ' + esc(c.cep) : ''}<br>${esc(localTxt(c.cidade, c.uf))}</p>` : '<p class="vazio">Endereço ainda não cadastrado.</p>'}
        ${blocoMapa(c)}${texto('Como chegar', c.como_chegar)}</div>
    </div>
    ${blocoLimitesCampo(c)}
    ${fotos.length ? `<div class="caixa"><h2>Fotos do campo</h2><div class="galeria">${fotos.map((f) => `<a href="${esc(urlMidia(f.path))}" target="_blank" rel="noopener"><img src="${esc(urlMidia(f.path))}" alt="Foto do campo" loading="lazy"></a>`).join('')}</div></div>` : ''}
    <div class="caixa"><div class="linha"><h2>Calendário de jogos</h2>
      <div class="acoes"><button class="btn sec mini" type="button" id="cal-ant" aria-label="Mês anterior">‹</button><b id="cal-titulo"></b><button class="btn sec mini" type="button" id="cal-prox" aria-label="Próximo mês">›</button></div></div>
      <div class="duas"><div id="cal"></div><div id="cal-lista"></div></div></div>
    <div><p class="rotulo">// Agenda do campo</p><h2>Próximos jogos</h2></div>
    ${futuros.length ? `<div class="agenda-lista">${futuros.map(linhaEvento).join('')}</div>` : '<p class="vazio">Nenhum jogo aberto neste campo agora. Veja o calendário acima ou a agenda completa.</p><div class="acoes"><a class="btn sec" href="#/eventos">Ver todos os jogos</a></div>'}
    <div class="caixa al-op" id="aluguel-campo" hidden></div>
    <div class="caixa" id="social-campo"></div>
    <div class="caixa"><h2>Jogos anteriores</h2>
      ${passados.length ? `<div class="tabela-box"><table><tbody>${passados.map((e) => `<tr><td>${dataBR(e.data_inicio)}</td><td><a href="${urlJogo(e)}">${esc(e.titulo)}</a></td><td>${esc(e.modalidade)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Ainda não há jogos realizados neste campo.</p>'}</div>`;
  campanhasDoCampo(id).catch(() => {});
  $('#compartilhar').addEventListener('click', () => compartilharLink(urlCampo(c), c.nome, `Conhece o ${c.nome}? Campo de airsoft${localTxt(c.cidade, c.uf) ? ' em ' + localTxt(c.cidade, c.uf) : ''}.`));
  let ref = futuros.length ? new Date(futuros[0].data_inicio) : new Date(); ref = new Date(ref.getFullYear(), ref.getMonth(), 1);
  const desenharCal = (diaSel) => {
    const ano = ref.getFullYear(), mes = ref.getMonth(), dias = new Date(ano, mes + 1, 0).getDate(), vazios = new Date(ano, mes, 1).getDay();
    const doMes = todos.filter((e) => { const d = new Date(e.data_inicio); return d.getFullYear() === ano && d.getMonth() === mes; });
    const porDia = (d) => doMes.filter((e) => new Date(e.data_inicio).getDate() === d);
    $('#cal-titulo').textContent = `${NOMES_MES[mes]} de ${ano}`;
    let h = '<div class="cal" role="grid" aria-label="Dias do mês">' + ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((s) => `<span class="cal-sem">${s}</span>`).join('') + '<span></span>'.repeat(vazios);
    for (let d = 1; d <= dias; d++) h += porDia(d).length ? `<button type="button" class="cal-dia tem${d === diaSel ? ' sel' : ''}" data-dia="${d}" aria-label="Dia ${d}, ${porDia(d).length} evento(s)">${d}</button>` : `<span class="cal-dia">${d}</span>`;
    $('#cal').innerHTML = h + '</div>';
    const lista = diaSel ? porDia(diaSel) : doMes;
    $('#cal-lista').innerHTML = lista.length ? lista.map((e) => `<a class="cartao compacto" href="${urlJogo(e)}"><div class="linha"><h3>${esc(e.titulo)}</h3><span class="chip">${esc(e.modalidade)}</span></div>
      <div class="meta"><span>${dataBR(e.data_inicio)} · ${brl(precoDe(e))}</span></div></a>`).join('') : '<p class="vazio">Nenhum jogo neste mês.</p>';
    $$('#cal [data-dia]').forEach((b) => b.addEventListener('click', () => desenharCal(+b.dataset.dia === diaSel ? null : +b.dataset.dia)));
  };
  $('#cal-ant').addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() - 1, 1); desenharCal(); });
  $('#cal-prox').addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() + 1, 1); desenharCal(); });
  desenharCal();
  socialDoCampo(c).catch(() => {});
  if (typeof chamadaAluguelCampo === 'function') chamadaAluguelCampo(c).catch(() => {});
}

function baixarIcs(e) {
  const f = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const limpa = (t) => String(t || '').replace(/[,;\\]/g, (m) => '\\' + m).replace(/\n/g, ' ');
  const fim = e.data_fim || new Date(new Date(e.data_inicio).getTime() + 4 * 3600e3);
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Airsoft Base Brasil//PT-BR', 'BEGIN:VEVENT', `UID:${e.id}@airsoftbasebrasil`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(e.data_inicio)}`, `DTEND:${f(fim)}`,
    `SUMMARY:${limpa(e.titulo)}`, `LOCATION:${limpa([e.campo_nome, e.campo_endereco, localTxt(e.campo_cidade, e.campo_uf)].filter(Boolean).join(' - '))}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'evento-airsoft-base-brasil.ics';
  document.body.appendChild(a); a.click(); a.remove();
}

/* ---------------- Conta ---------------- */

// Área restrita (equipe/): a pessoa escolhe por onde entra. Comando = dono/gerente do campo;
// Equipe = colaboradores (portaria, financeiro); Lojista = loja parceira (configura a loja e também joga).
const PERFIS_ACESSO = {
  comando: { rot: 'Comando', sub: 'Dono ou gerente do campo', txt: 'Jogos, partidas, portaria, resultados e financeiro do seu campo.', foto: 'https://images.unsplash.com/photo-1615133878310-b053dda98b04', ic: 'campo' },
  equipe: { rot: 'Equipe', sub: 'Colaborador do campo', txt: 'Portaria, check-in, jogo ao vivo e as tarefas liberadas pelo Comando.', foto: 'https://images.unsplash.com/photo-1677506345287-22efe7c1e510', ic: 'usuarios' },
  lojista: { rot: 'Lojista', sub: 'Loja parceira', txt: 'Conecte a sua loja online e escolha os produtos da vitrine. Sua conta de jogador continua a mesma.', foto: 'https://images.unsplash.com/photo-1539164497212-44b208124bbe', ic: 'comercial' },
};
function destinoDoPerfil(escolha) {
  const daEquipe = perfil?.papel === 'gerente' || ehColaborador || ehFinanceiro;
  if (escolha === 'lojista') return ehLojista ? '../#/minha-loja' : null;
  if (ehAdmin()) return '../admin/';
  return daEquipe ? '#/' : null;
}
function entrar() {
  if (user) return ir('#/');
  if (AREA === 'equipe') return entrarEquipe();
  app.innerHTML = `<div class="caixa estreita"><h1>${AREA === 'site' ? 'Entrar' : AREA === 'admin' ? 'Admin Master' : 'Área da equipe'}</h1>
    <form id="f"><label>${AREA === 'site' ? 'E-mail ou usuário' : 'E-mail'}<input type="${AREA === 'site' ? 'text' : 'email'}" id="email" required autocomplete="username" autocapitalize="none"></label>
    <label>Senha<input type="password" id="senha" required autocomplete="current-password"></label>
    <button class="btn" type="submit">Entrar</button></form>
    <p><a href="#/recuperar">Esqueci minha senha</a></p>
    ${AREA === 'site' ? '<p>Ainda não tem conta? <a href="#/cadastro">Cadastre-se</a></p>' : '<p class="vazio">Acesso só para logins liberados pelo organizador.</p>'}</div>`;
  vestirAcesso();
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ident = $('#email').value.trim().toLowerCase();
    // Menor de idade entra com o usuário criado pelo responsável
    const email = ident.includes('@') ? ident : `${ident}@dependentes.campo-de-batalha.pages.dev`;
    const { error } = await sb.auth.signInWithPassword({ email, password: $('#senha').value });
    if (error) return aviso(/banned/i.test(error.message) ? 'Este login ainda não foi liberado pelo responsável.' : error.message === 'Invalid login credentials' ? 'E-mail, usuário ou senha incorretos.' : error.message === 'Email not confirmed' ? 'Confirme seu e-mail pelo link que enviamos antes de entrar.' : error.message, true);
    await carregarSessao();
    const voltar = sessionStorage.getItem('voltar'); sessionStorage.removeItem('voltar');
    ir(voltar || '#/');
  });
}

function entrarEquipe() {
  let escolha = localStorage.getItem('acesso-perfil');
  if (!PERFIS_ACESSO[escolha]) escolha = 'comando';
  app.innerHTML = `<div class="caixa estreita"><h1>Área restrita</h1>
    <p class="vazio">Escolha por onde você vai entrar.</p>
    <div class="perfis-acesso" role="tablist" aria-label="Tipo de acesso">${Object.entries(PERFIS_ACESSO).map(([k, p]) => `<button type="button" role="tab" class="perfil-acesso" data-perfil="${k}" aria-selected="${k === escolha}">
      <img src="${fotoBanco(p.foto, 200)}" alt="" decoding="async"><span class="perfil-ic">${ic(p.ic)}</span><b>${p.rot}</b><small>${p.sub}</small></button>`).join('')}</div>
    <p id="perfil-txt" class="perfil-txt"></p>
    <form id="f"><label>E-mail<input type="email" id="email" required autocomplete="username" autocapitalize="none"></label>
    <label>Senha<input type="password" id="senha" required autocomplete="current-password"></label>
    <button class="btn" type="submit" id="entrar-btn">Entrar</button></form>
    <p><a href="#/recuperar">Esqueci minha senha</a></p>
    <p class="vazio" id="perfil-rodape"></p></div>`;
  vestirAcesso();
  const fundo = $('.acesso > img');
  if (fundo) {
    fundo.replaceWith(...Object.entries(PERFIS_ACESSO).map(([k, p]) => Object.assign(document.createElement('img'), {
      src: fotoBanco(p.foto, 1280), srcset: `${fotoBanco(p.foto, 720)} 720w, ${fotoBanco(p.foto, 1280)} 1280w`, sizes: '100vw', alt: '', decoding: 'async', className: 'foto-perfil',
    })).map((i, n) => { i.dataset.foto = Object.keys(PERFIS_ACESSO)[n]; if (Object.keys(PERFIS_ACESSO)[n] !== escolha) i.loading = 'lazy'; return i; }));
  }
  const marcar = (k) => {
    escolha = k; localStorage.setItem('acesso-perfil', k);
    const p = PERFIS_ACESSO[k];
    $$('.perfil-acesso').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.perfil === k)));
    $('#perfil-txt').innerHTML = `<b>${p.rot}</b> · ${p.txt}`;
    $('#entrar-btn').textContent = `Entrar como ${p.rot}`;
    $('#perfil-rodape').innerHTML = k === 'lojista' ? 'Loja nova? Fale com a plataforma para liberar o acesso da sua loja.' : 'Acesso só para logins liberados pelo Comando do campo.';
    // As três fotos ficam carregadas uma sobre a outra: trocar é instantâneo, sem baixar de novo
    $$('.acesso > img[data-foto]').forEach((i) => i.classList.toggle('ativa', i.dataset.foto === k));
    const rot = $('.acesso-form .rotulo'); if (rot) rot.textContent = `// ${p.rot}`;
  };
  $$('.perfil-acesso').forEach((b) => b.addEventListener('click', () => marcar(b.dataset.perfil)));
  marcar(escolha);
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: $('#email').value.trim().toLowerCase(), password: $('#senha').value });
    if (error) return aviso(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message === 'Email not confirmed' ? 'Confirme seu e-mail pelo link que enviamos antes de entrar.' : error.message, true);
    await carregarSessao();
    const voltar = sessionStorage.getItem('voltar'); sessionStorage.removeItem('voltar');
    const destino = destinoDoPerfil(escolha);
    if (!destino) {
      // Login certo, mas sem esse tipo de acesso: mostra para onde ele pode ir
      const outro = ehLojista ? ['../#/minha-loja', 'Entrar como Lojista'] : (perfil?.papel === 'gerente' || ehColaborador || ehFinanceiro) ? ['#/', 'Entrar como Comando/Equipe'] : null;
      app.innerHTML = `<div class="caixa estreita"><h2>Este login não tem acesso de ${PERFIS_ACESSO[escolha].rot}</h2>
        <p>${escolha === 'lojista' ? 'A sua conta ainda não está ligada a uma loja parceira. Fale com a plataforma para liberar.' : 'A sua conta não faz parte da equipe de nenhum campo. O Comando do campo libera o acesso.'}</p>
        <div class="acoes">${outro ? `<a class="btn" href="${outro[0]}">${outro[1]}</a>` : ''}<a class="btn sec" href="../">Ir para a área do jogador</a></div></div>`;
      return;
    }
    if (destino.startsWith('../')) { location.href = destino; return; }
    ir(voltar && voltar !== '#/entrar' ? voltar : destino);
  });
}

function cadastro() {
  if (user) return ir('#/');
  app.innerHTML = `<div class="caixa estreita"><h1>Criar conta</h1>
    <form id="f"><label>Nome completo<input id="nome" required autocomplete="name"></label>
    <label>Telefone (WhatsApp)<input type="tel" id="telefone" required autocomplete="tel" placeholder="(34) 90000-0000"></label>
    <label>E-mail<input type="email" id="email" required autocomplete="email"></label>
    <label>Senha (mínimo 8 caracteres)<input type="password" id="senha" required minlength="8" autocomplete="new-password"></label>
    <label>Data de nascimento<input type="date" id="nascimento" required autocomplete="bday"><small class="dica">Precisa ter 18 anos ou mais. Menor de idade entra pelo responsável, em Meus dependentes.</small></label>
    <label class="inline"><input type="checkbox" id="aceite" required> <span>Li e aceito o <a href="#/termos" target="_blank">termo de responsabilidade</a>, os <a href="#/uso" target="_blank">termos de uso</a> e a <a href="#/privacidade" target="_blank">política de privacidade</a></span></label>
    <button class="btn" type="submit">Criar conta</button></form>
    <p>Já tem conta? <a href="#/entrar">Entrar</a></p></div>`;
  vestirAcesso();
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nasc = $('#nascimento').value;
    const limite = new Date(); limite.setFullYear(limite.getFullYear() - 18);
    if (!nasc || new Date(nasc + 'T00:00:00') > limite) return aviso('É preciso ter 18 anos ou mais para criar conta.', true);
    const { data, error } = await sb.auth.signUp({
      email: $('#email').value.trim(), password: $('#senha').value,
      options: { data: { nome: $('#nome').value.trim(), telefone: $('#telefone').value.trim(), aceite_termos: 'true', data_nascimento: nasc } },
    });
    if (error) {
      const m = error.message || '';
      return aviso(/already registered|already been registered/i.test(m) ? 'Já existe uma conta com este e-mail. Use "Esqueci minha senha" no login.'
        : /invalid/i.test(m) && /email/i.test(m) ? 'Este e-mail não é válido. Confira se digitou certo.'
        : /password/i.test(m) ? 'Senha fraca: use pelo menos 8 caracteres, misturando letras e números.'
        : /rate limit|too many|seconds/i.test(m) ? 'Muitas tentativas seguidas. Espere um minuto e tente de novo.'
        : /fetch|network/i.test(m) ? 'Sem conexão. Confira a internet e tente de novo.' : m, true);
    }
    rastrear('cadastro', {});
    if (!data.session) { app.innerHTML = '<div class="caixa estreita"><h1>Confirme seu e-mail</h1><p>Enviamos um link de confirmação para o seu e-mail. Abra o link e depois entre com sua senha.</p><a class="btn" href="#/entrar">Ir para o login</a></div>'; return; }
    await carregarSessao();
    const voltar = sessionStorage.getItem('voltar'); sessionStorage.removeItem('voltar');
    ir(voltar || '#/');
  });
}

async function senha() {
  if (!exigirLogin()) return;
  const primeiro = perfil?.precisa_trocar_senha;
  app.innerHTML = `<div class="caixa estreita"><h1>${primeiro ? 'Crie sua senha' : 'Trocar senha'}</h1>
    ${primeiro ? '<p>Este é o seu primeiro acesso. Troque a senha provisória por uma senha só sua para continuar.</p>' : ''}
    <form id="f"><label>Nova senha (mínimo 8 caracteres)<input type="password" id="nova" required minlength="8" autocomplete="new-password"></label>
    <label>Repita a nova senha<input type="password" id="nova2" required minlength="8" autocomplete="new-password"></label>
    <button class="btn" type="submit">Salvar nova senha</button></form></div>`;
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if ($('#nova').value !== $('#nova2').value) return aviso('As duas senhas não são iguais.', true);
    const { error } = await sb.auth.updateUser({ password: $('#nova').value });
    if (error) return aviso(/different from the old/i.test(error.message) ? 'A nova senha precisa ser diferente da provisória.' : error.message, true);
    try { await q(sb.rpc('senha_trocada')); } catch (e) { return falha(e); }
    await carregarSessao();
    aviso(primeiro ? 'Senha criada.' : 'Senha alterada.');
    if (primeiro && typeof ofertaDoisFatores === 'function' && (perfil?.papel === 'gerente' || ehLojista)) return ofertaDoisFatores();
    ir('#/');
  });
}

// WhatsApp só com números, com o 55 do Brasil na frente quando faltar
function whatsCampo(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (!d) return null;
  const n = d.length === 10 || d.length === 11 ? '55' + d : d;
  if (!/^\d{12,13}$/.test(n)) throw new Error('WhatsApp inválido: use DDD e número, por exemplo 34 99999-0000.');
  return n;
}

/* ---------------- Painel ---------------- */

async function painel() {
  if (!exigirLogin()) return;
  if (typeof painelAdminMaster === 'function' && ehAreaAdmin()) return painelAdminMaster();
  if (typeof painelSuporte === 'function' && AREA === 'admin' && ehSuporte()) return painelSuporte();
  let html = capaPagina(AREA === 'admin' ? 'painelAdmin' : 'painelEquipe', AREA === 'admin' ? 'Chefe' : 'Comando do campo', AREA === 'admin' ? 'Admin Master' : 'Painel da equipe', AREA === 'admin' ? 'Campos, contas, financeiro e regras da plataforma.' : 'Jogos, portaria, resultados e financeiro do seu campo.');
  if (!ehAdmin()) html += '<div class="acoes"><a class="btn sec" href="#/painel/chamados">Solicitar suporte</a></div>';
  html += '<div id="reservas-pendentes"></div>';
  if (AREA === 'equipe') html += '<div id="plano-usuarios"></div>';
  if (ehAdmin()) {
    const fat = await sb.auth.mfa.listFactors();
    if (!(fat.data?.totp || []).some((f) => f.status === 'verified')) html += '<p><span class="chip alerta">Segurança</span> Sua conta de Admin Master está só com senha. <a href="#/painel/seguranca">Ativar verificação em duas etapas</a></p>';
  }
  // Escalas e financeiro liberado saem já, junto com os campos (antes uma consulta esperava a outra)
  const EXTRAS_PAINEL = { escalas: q(sb.from('evento_colaboradores').select('funcao, pode_ler_qr, evento:eventos(id, titulo, data_inicio, campo:campos(nome))').eq('user_id', user.id)),
    liberados: q(sb.from('financeiro_permissoes').select('nivel, campo:campos(id, nome)').eq('user_id', user.id)) };
  EXTRAS_PAINEL.escalas.catch(() => {}); EXTRAS_PAINEL.liberados.catch(() => {});
  const meus = ehAdmin()
    ? await q(sb.from('campos').select('*').order('nome'))
    : [...new Map((await q(sb.from('permissoes').select('campo:campos(*)').eq('user_id', user.id))).filter((r) => r.campo).map((r) => [r.campo.id, r.campo])).values()];
  if (ehAdmin() || meus.length || ehGerente()) {
    html += `<div class="linha"><h2>${ehAdmin() ? 'Todos os campos' : 'Meus campos'}</h2>${ehAdmin() ? '<div class="acoes"><a class="btn sec mini" href="#/painel/organizacoes">Organizações</a><a class="btn sec mini" href="#/painel/plataforma">Receita da plataforma</a><a class="btn sec mini" href="#/painel/chamados">Chamados</a><a class="btn sec mini" href="#/painel/financeiro">Financeiro geral</a><a class="btn sec mini" href="#/painel/usuarios">Usuários e papéis</a><a class="btn sec mini" href="#/painel/historico">Histórico de ações</a><a class="btn sec mini" href="#/painel/moderacao">Moderação</a><a class="btn sec mini" href="#/painel/gamificacao">Gamificação</a><a class="btn sec mini" href="#/painel/parceiros">Patrocínio e parceiros</a><a class="btn sec mini" href="#/painel/vitrine">Vitrine de lojas</a><a class="btn sec mini" href="#/painel/metricas">Métricas</a><a class="btn sec mini" href="#/painel/menores">Menores de idade</a><a class="btn sec mini" href="#/painel/backup">Backup</a></div>' : ''}</div>
      ${meus.length ? `<div class="grade">${meus.map((c) => `<a class="cartao" href="#/painel/campo/${c.id}"><h3>${esc(c.nome)}</h3>
        <div class="meta"><span>${!c.aprovado ? 'Aguardando aprovação' : c.ativo ? 'Ativo' : 'Oculto do site'}</span><span>${c.pix_chave ? 'Pix cadastrado' : 'Sem chave Pix'}</span></div></a>`).join('')}</div>` : '<p class="vazio">Nenhum campo liberado para você ainda.</p>'}
      ${ehGerente() ? `<div class="caixa"><h3>Cadastrar novo campo</h3>
      <form id="novo-campo" class="campos-form"><label>Nome do campo<input id="nc-nome" required></label><button class="btn" type="submit">Cadastrar campo</button></form></div>` : ''}`;
  }
  if (ehAdmin()) {
    // Comandos cadastrados: quem tem o papel e em quais campos atua
    const [cmds, vinc] = await Promise.all([
      q(sb.from('profiles').select('id, nome, email, telefone').eq('papel', 'gerente').order('nome')),
      q(sb.from('campo_gerentes').select('user_id, campo:campos(id, nome)')),
    ]);
    html += `<div class="caixa"><div class="linha"><h2>Comandos cadastrados</h2><span class="vazio">${cmds.length} ${cmds.length === 1 ? 'conta' : 'contas'}</span></div>
      ${cmds.length ? `<div class="tabela-box"><table><thead><tr><th>Comando</th><th>Contato</th><th>Campos</th><th></th></tr></thead><tbody>${cmds.map((g) => {
        const campos = vinc.filter((v) => v.user_id === g.id && v.campo);
        return `<tr><td><b>${esc(g.nome || 'Sem nome')}</b></td><td>${esc(g.email || '')}${g.telefone ? '<br><span class="vazio">' + esc(g.telefone) + '</span>' : ''}</td>
          <td>${campos.length ? campos.map((v) => `<a href="#/painel/campo/${v.campo.id}">${esc(v.campo.nome)}</a>`).join(', ') : '<span class="chip alerta">Sem campo</span>'}</td>
          <td><a class="btn sec mini" href="#/painel/usuario/${g.id}">Abrir ficha</a></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum Comando cadastrado ainda. Crie em Usuários e papéis.</p>'}</div>`;
  }
  html += '<div id="atalhos-jogo"></div>';
  const [escalas, liberadosTodos] = await Promise.all([EXTRAS_PAINEL.escalas, EXTRAS_PAINEL.liberados]);
  const visiveis = escalas.filter((x) => x.evento);
  if (visiveis.length) {
    html += `<h2>Jogos em que sou colaborador</h2><div class="grade">${visiveis.map((x) => `<a class="cartao" href="#/painel/evento/${x.evento.id}">
      <span class="chip">${esc(x.funcao)}</span><h3>${esc(x.evento.titulo)}</h3>
      <div class="meta"><span>${esc(x.evento.campo?.nome || '')}</span><span>${dataBR(x.evento.data_inicio)}</span>
      <span>${x.pode_ler_qr ? 'Leitura de QR Code liberada' : 'Sem leitura de QR Code'}</span></div></a>`).join('')}</div>`;
  }
  const liberados = liberadosTodos.filter((x) => x.campo);
  if (liberados.length) {
    html += `<h2>Financeiro liberado para você</h2><div class="grade">${liberados.map((x) => `<a class="cartao" href="#/painel/campo/${x.campo.id}/financeiro">
      <span class="chip">${x.nivel === 'editar' ? 'Ver e lançar' : 'Só ver'}</span><h3>${esc(x.campo.nome)}</h3><div class="meta"><span>Financeiro do campo</span></div></a>`).join('')}</div>`;
  }
  app.innerHTML = html;
  if (typeof passosIniciais === 'function' && AREA === 'equipe') passosIniciais('comando').catch(() => {});
  if (typeof carregarMenuPainel === 'function') carregarMenuPainel(true).then(() => renderLateral()).catch(() => {});
  atalhosDeJogo().catch(() => {});
  reservasPendentes().catch(() => {});
  if (typeof planoUsuariosPainel === 'function') planoUsuariosPainel($('#plano-usuarios')).catch(() => {});
  $('#novo-campo')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      // O id é gerado aqui porque um campo novo (ainda não aprovado) só fica visível ao gerente depois de gravado
      const novoId = crypto.randomUUID();
      await q(sb.from('campos').insert({ id: novoId, nome: $('#nc-nome').value.trim(), created_by: user.id }));
      aviso(ehAdmin() ? 'Campo cadastrado. Complete os dados e a chave Pix.' : 'Campo cadastrado. Ele aparece no site depois da aprovação do Admin Master.'); ir('#/painel/campo/' + novoId);
    } catch (e) { falha(e); }
  });
}

async function painelCampo(id) {
  if (!exigirLogin()) return;
  // Tudo sai junto; a permissão continua sendo conferida antes de mostrar qualquer coisa
  const [pode, c, perms, orgs, eventos] = await Promise.all([q(sb.rpc('gerencia_campo', { p_campo: id })), q(sb.from('campos').select('*').eq('id', id).maybeSingle()).catch(() => null),
    q(sb.rpc('minhas_permissoes', { p_campo: id })).catch(() => []), ehAdmin() ? q(sb.from('organizacoes').select('id, nome').order('nome')) : [],
    q(sb.from('vitrine_eventos').select('*').eq('campo_id', id).order('data_inicio', { ascending: false })).catch(() => [])]);
  if (!pode || !c) return negado('Este campo não está liberado para o seu login.');
  let gerentesHtml = '<div class="caixa" data-perm="equipe.gerenciar"><h2>Equipe e permissões</h2><div id="equipe-campo"></div></div>';
  if (false) {
    const gs = await q(sb.from('campo_gerentes').select('user_id, user:profiles(nome, email)').eq('campo_id', id));
    gerentesHtml = `<div class="caixa"><h2>Comandos deste campo</h2>
      ${gs.length ? `<div class="tabela-box"><table><tbody>${gs.map((g) => `<tr><td>${esc(g.user?.nome || '')}</td><td>${esc(g.user?.email || '')}</td>
        <td><button class="btn sec mini" type="button" data-rm-gerente="${g.user_id}">Remover</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum Comando neste campo.</p>'}
      <form id="add-gerente" class="campos-form"><label>E-mail do Comando (já cadastrado no site)<input type="email" id="ag-email" required></label><button class="btn" type="submit">Liberar campo para este Comando</button></form></div>`;
  }
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>${esc(c.nome)}</h1>
    ${c.aprovado ? '' : '<p><span class="chip alerta">Aguardando aprovação do Admin Master</span> O campo e os jogos dele só aparecem no site depois da aprovação.</p>'}
    ${perms.includes('financeiro.ver') || perms.includes('financeiro.editar') ? `<a class="btn" href="#/painel/campo/${id}/financeiro">Financeiro do campo</a>` : !ehAdmin() ? '' : '<p class="vazio">O financeiro deste campo é controlado pelo Comando e não foi compartilhado com a plataforma.</p>'}
    <div class="caixa"><h2>Jogos</h2>
      ${eventos.length ? `<div class="tabela-box"><table><thead><tr><th>Jogo</th><th>Data</th><th>Status</th><th>Vagas</th></tr></thead><tbody>
        ${eventos.map((e) => `<tr><td><a href="#/painel/evento/${e.id}">${esc(e.titulo)}</a></td><td>${dataBR(e.data_inicio)}</td>
        <td>${STATUS_EVENTO[e.status]}</td><td>${e.vagas - e.vagas_restantes} / ${e.vagas}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum jogo neste campo.</p>'}
      <h3 data-perm="eventos.gerenciar">Novo jogo</h3>
      <form id="novo-evento" data-perm="eventos.gerenciar"><div class="campos-form">
        <label>Título<input id="ne-titulo" required></label>
        <label>Modalidade<select id="ne-mod">${opcoes(MODALIDADES)}</select></label>
        <label>Data e hora<input type="datetime-local" id="ne-data" required></label>
        <label>Preço (R$)<input type="number" id="ne-preco" min="0" step="0.01" required></label>
        <label>Limite de vagas<input type="number" id="ne-vagas" min="1" step="1" required></label>
        <label>Times do jogo<select id="ne-times">${MODOS_TIME.map(([k, r]) => `<option value="${k}"${k === 'automatico' ? ' selected' : ''}>${r}</option>`).join('')}</select></label>
      </div><button class="btn" type="submit">Criar jogo (rascunho)</button></form>
    </div>
    <div class="caixa" data-perm="campo.editar"><h2>Imagens do campo</h2><div id="imagens-campo"></div></div>
    <div class="caixa" data-perm="campo.editar"><h2>Dados do campo</h2>
      <form id="editar-campo"><div class="campos-form">
        <label>Nome<input id="c-nome" required value="${esc(c.nome)}"></label>
        <label>Endereço<input id="c-endereco" value="${esc(c.endereco || '')}"></label>
        <label>Cidade<input id="c-cidade" value="${esc(c.cidade || '')}"></label>
        <label>Estado (UF)<select id="c-uf"><option value="">Selecione</option>${opcoes(UFS, c.uf)}</select></label>
        <label>CEP<input id="c-cep" value="${esc(c.cep || '')}"></label>
        <label>Latitude da entrada<input type="number" id="c-lat" step="0.000001" min="-90" max="90" value="${c.latitude ?? ''}" placeholder="Ex.: -18.912345"></label>
        <label>Longitude da entrada<input type="number" id="c-lng" step="0.000001" min="-180" max="180" value="${c.longitude ?? ''}" placeholder="Ex.: -48.275432"></label>
        <label>Modalidades que o campo costuma receber (separe por vírgula; cada jogo escolhe a sua)<input id="c-mods" value="${esc(c.modalidades || '')}" placeholder="CQB, MilSim, SAR"></label>
        <label>Contato oficial<input id="c-contato" value="${esc(c.contato || '')}"></label>
        <label>Vídeo do campo (link, opcional)<input type="url" id="c-video" value="${esc(c.video_url || '')}" placeholder="https://..."></label>
        <label>Chave Pix para receber<input id="c-pix" value="${esc(c.pix_chave || '')}"></label>
        <label>Nome do favorecido do Pix<input id="c-fav" value="${esc(c.pix_favorecido || '')}"></label>
        <label>WhatsApp que recebe os comprovantes (com DDD)<input id="c-whats" inputmode="tel" value="${esc(c.whatsapp || '')}" placeholder="34 99999-0000"></label>
      </div>
      <label>Descrição<textarea id="c-desc">${esc(c.descricao || '')}</textarea></label>
      <label>Estrutura (estacionamento, banheiros, alimentação, aluguel, área segura)<textarea id="c-estrutura">${esc(c.estrutura || '')}</textarea></label>
      <label>Como chegar e ponto de encontro<textarea id="c-chegar">${esc(c.como_chegar || '')}</textarea></label>
      <p class="vazio">Latitude e longitude são as do portão de entrada. No Google Maps, toque e segure no portão para ver os números. Sem elas, o site não mostra os botões de rota.</p>
      ${formLimitesCampo(c)}
      <label class="inline"><input type="checkbox" id="c-ativo"${c.ativo ? ' checked' : ''}> Mostrar este campo no site</label>
      ${ehAdmin() ? `<label class="inline"><input type="checkbox" id="c-aprovado"${c.aprovado ? ' checked' : ''}> Campo aprovado pelo Admin Master</label>
      <label>Organização (cliente da plataforma)<select id="c-org"><option value="">Sem organização</option>${orgs.map((o) => `<option value="${o.id}"${o.id === c.organizacao_id ? ' selected' : ''}>${esc(o.nome)}</option>`).join('')}</select></label>` : ''}
      <button class="btn" type="submit">Salvar dados do campo</button></form>
    </div><div class="caixa" id="recebimento-asaas" data-perm="equipe.gerenciar"></div>${gerentesHtml}
    <div class="caixa" data-perm="sancoes.gerenciar"><h2>Advertências e exclusões</h2><div id="sancoes-campo"><p class="carregando">Carregando…</p></div></div>`;
  $$('[data-perm]').forEach((el) => { if (!perms.includes(el.dataset.perm)) el.remove(); });
  if (perms.includes('equipe.gerenciar')) { equipeDoCampo(id, perms); recebimentoAsaas(id); }
  if (perms.includes('sancoes.gerenciar') && typeof sancoesDoCampo === 'function') sancoesDoCampo(id, perms).catch(falha);
  if (perms.includes('campo.editar')) { imagensDoCampo(c); ligarClassesCampo().catch(() => {}); }
  app.insertAdjacentHTML('beforeend', '<div id="estoque-campo"></div><div id="fidelidade-campo"></div>'); estoqueDoCampo(id, perms).catch(falha);
  if (perms.includes('fidelidade.gerenciar')) planoDoCampo(id).then((pl) => (temRecurso(pl, 'fidelidade') || ehAdmin() ? campanhasPainel('#fidelidade-campo', id) : ($('#fidelidade-campo').innerHTML = avisoPlano('fidelidade', pl)))).catch(falha);
  $('#novo-evento')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const e = await q(sb.from('eventos').insert({
        campo_id: id, titulo: $('#ne-titulo').value.trim(), modalidade: $('#ne-mod').value,
        data_inicio: new Date($('#ne-data').value).toISOString(),
        preco_centavos: Math.round(parseFloat($('#ne-preco').value) * 100), vagas: parseInt($('#ne-vagas').value, 10), escolha_time: $('#ne-times').value, created_by: user.id,
      }).select().single());
      aviso('Jogo criado como rascunho. Complete as regras e publique.'); ir('#/painel/evento/' + e.id);
    } catch (e) { falha(e); }
  });
  $('#editar-campo')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await q(sb.from('campos').update({ nome: $('#c-nome').value.trim(), endereco: $('#c-endereco').value.trim() || null, cidade: $('#c-cidade').value.trim() || null, uf: $('#c-uf').value || null, cep: $('#c-cep').value.trim() || null, latitude: $('#c-lat').value === '' ? null : Number($('#c-lat').value), longitude: $('#c-lng').value === '' ? null : Number($('#c-lng').value), modalidades: $('#c-mods').value.trim() || null, contato: $('#c-contato').value.trim() || null, video_url: $('#c-video').value.trim() || null, estrutura: $('#c-estrutura').value.trim() || null, como_chegar: $('#c-chegar').value.trim() || null,
        pix_chave: $('#c-pix').value.trim() || null, pix_favorecido: $('#c-fav').value.trim() || null, whatsapp: whatsCampo($('#c-whats').value), descricao: $('#c-desc').value.trim() || null, ativo: $('#c-ativo').checked, ...lerLimitesCampo(), ...(ehAdmin() ? { aprovado: $('#c-aprovado').checked, organizacao_id: $('#c-org').value || null } : {}) }).eq('id', id));
      aviso('Dados do campo salvos.'); rotear();
    } catch (e) { falha(e); }
  });
  $('#add-gerente')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const [u] = await q(sb.rpc('buscar_usuario_por_email', { p_email: $('#ag-email').value }));
      if (!u) return aviso('Nenhum cadastro com este e-mail. A pessoa precisa criar a conta no site primeiro.', true);
      const p = await q(sb.from('profiles').select('papel').eq('id', u.id).single());
      if (p.papel === 'cliente') await q(sb.rpc('definir_papel', { p_user: u.id, p_papel: 'gerente' }));
      await q(sb.from('campo_gerentes').upsert({ campo_id: id, user_id: u.id }));
      aviso('Campo liberado para ' + (u.nome || u.email) + '.'); rotear();
    } catch (e) { falha(e); }
  });
  $$('[data-rm-gerente]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('campo_gerentes').delete().eq('campo_id', id).eq('user_id', b.dataset.rmGerente)); aviso('Comando removido deste campo.'); rotear(); } catch (e) { falha(e); }
  }));
}

async function painelEvento(id) {
  if (!exigirLogin()) return;
  const [gerencia, lerQr] = await Promise.all([q(sb.rpc('gerencia_evento', { p_evento: id })), q(sb.rpc('pode_ler_qr', { p_evento: id }))]);
  const e = await q(sb.from('eventos').select('*, campo:campos(id, nome, limites_fps, aceita_iniciante, bbs_aceitas)').eq('id', id).maybeSingle());
  const minha = (await q(sb.from('evento_colaboradores').select('funcao').eq('evento_id', id).eq('user_id', user.id)))[0];
  if (!e || (!gerencia && !minha)) return negado('Este jogo não está liberado para o seu login.');
  const perms = e.campo ? await q(sb.rpc('minhas_permissoes', { p_campo: e.campo.id })) : [];
  let html = `<a class="voltar" href="${gerencia ? '#/painel/campo/' + e.campo.id : '#/painel'}">← ${esc(e.campo.nome)}</a>
    <span class="chip">${esc(e.modalidade)}</span><h1>${esc(e.titulo)}</h1>
    <div class="meta">${dataBR(e.data_inicio)} · ${STATUS_EVENTO[e.status]}${minha ? ' · Sua função: ' + esc(minha.funcao) : ''}</div>
    ${lerQr ? `<a class="btn grande" href="#/painel/evento/${id}/qr">Portaria: QR Code, busca por nome e venda na hora</a>` : '<p class="vazio">A portaria não está liberada para o seu login neste jogo.</p>'}`;
  if (perms.includes('jogo.conduzir') || perms.includes('jogo.registrar')) html += `<a class="btn grande" href="#/painel/evento/${id}/jogo">Jogo ao vivo: cronômetro, placar e registros</a>`;
  if (perms.includes('resultados.lancar') || perms.includes('resultados.publicar')) html += `<a class="btn sec" href="#/painel/evento/${id}/resultados">Súmulas e resultados</a>`;
  if (perms.includes('transmissao.exibir') || perms.includes('jogo.conduzir')) html += `<a class="btn sec" href="#/painel/evento/${id}/transmissao">Transmissão ao vivo (telão)</a>`;
  html += '<div id="mapa-painel"></div>';
  if (perms.includes('eventos.gerenciar') || perms.includes('jogo.conduzir') || perms.includes('transmissao.exibir') || ehAdmin()) html += '<div class="caixa"><h2>Formato do jogo</h2><div id="formato-jogo"><p class="carregando">Carregando…</p></div></div>';
  if (perms.includes('eventos.gerenciar') || perms.includes('jogo.conduzir') || ehAdmin()) html += '<div class="caixa"><h2>Times do jogo</h2><div id="times-jogo"><p class="carregando">Carregando…</p></div></div>';
  html += '<div class="caixa" data-perm="cronagem.registrar"><h2>Cronagem</h2><div id="cronagem-jogo"><p class="carregando">Carregando…</p></div></div>';
  if (gerencia) {
    const [ings, cols, lancs] = await Promise.all([
      q(sb.from('ingressos').select('*, lote:lotes(nome), cliente:profiles!ingressos_cliente_id_fkey(nome, telefone, email, responsavel_id)').eq('evento_id', id).order('created_at')),
      q(sb.from('evento_colaboradores').select('*, user:profiles!evento_colaboradores_user_id_fkey(nome, email)').eq('evento_id', id).order('created_at')),
      q(sb.from('lancamentos').select('*').eq('evento_id', id)),
    ]);
    const validos = ings.filter((i) => i.status !== 'cancelado');
    const pagos = ings.filter((i) => i.status === 'pago' || i.status === 'utilizado');
    const verFin = await q(sb.rpc('pode_ver_financeiro', { p_campo: e.campo.id }));
    const retidos = ings.filter((i) => i.status === 'cancelado' && i.estorno_centavos != null && i.pago_em).map((i) => ({ ...i, valor_centavos: i.valor_centavos - i.estorno_centavos }));
    const fin = resumoFinanceiro(lancs, pagos.concat(retidos));
    const extrasFase2 = await blocosFase2(e, perms);
    const emDinheiro = pagos.filter((i) => i.forma_pagamento === 'dinheiro' && i.confirmado_por);
    const idsCaixa = [...new Set(emDinheiro.map((i) => i.confirmado_por))];
    const nomesCaixa = idsCaixa.length ? await q(sb.from('profiles').select('id, nome').in('id', idsCaixa)) : [];
    const blocoFinanceiro = `<div class="caixa"><h2>Resultado do jogo</h2>
      <div class="stats">
        <div class="stat"><b>${brl(fin.ingressos)}</b><span>Ingressos recebidos</span></div>
        <div class="stat"><b>${brl(fin.outras)}</b><span>Patrocínio e outras</span></div>
        <div class="stat"><b>${brl(fin.pagas + fin.aPagar)}</b><span>Despesas do jogo</span></div>
        <div class="stat"><b>${brl(fin.ingressos + fin.outras - fin.pagas - fin.aPagar)}</b><span>Resultado</span></div>
      </div>
      <a class="btn sec" href="#/painel/evento/${id}/financeiro">Abrir financeiro do jogo</a>
      <h3>Caixa da portaria (dinheiro)</h3>
      ${idsCaixa.length ? `<div class="tabela-box"><table><thead><tr><th>Quem recebeu</th><th>Ingressos</th><th>Total</th></tr></thead><tbody>
        ${idsCaixa.map((u) => { const l = emDinheiro.filter((i) => i.confirmado_por === u); return `<tr><td>${esc(nomesCaixa.find((n) => n.id === u)?.nome || 'Usuário')}</td><td>${l.length}</td><td>${brl(soma(l))}</td></tr>`; }).join('')}
        </tbody></table></div>` : '<p class="vazio">Nenhum pagamento em dinheiro confirmado.</p>'}</div>`;
    html += `<div class="stats">
        <div class="stat"><b>${validos.length} / ${e.vagas}</b><span>Vagas ocupadas</span></div>
        <div class="stat"><b>${pagos.length}</b><span>Pagos</span></div>
        <div class="stat"><b>${ings.filter((i) => i.status === 'aguardando_pagamento').length}</b><span>Aguardando</span></div>
        <div class="stat"><b>${ings.filter((i) => i.status === 'utilizado').length}</b><span>Entradas na portaria</span></div>
        ${verFin ? `<div class="stat"><b>${brl(pagos.reduce((s, i) => s + i.valor_centavos, 0))}</b><span>Recebido</span></div>` : ''}
        <div class="stat"><b>${cols.length}</b><span>Colaboradores</span></div>
      </div>
      ${e.status === 'cancelado' && pagos.length ? `<div class="caixa alerta-caixa" data-perm="ingressos.estornar"><h2>Reembolsos pendentes</h2>
        <p>Este jogo foi cancelado. ${pagos.length} ${pagos.length > 1 ? 'ingressos pagos aguardam' : 'ingresso pago aguarda'} devolução, total de <b>${brl(soma(pagos))}</b>. Devolva o valor a cada jogador e registre em <b>Estornar</b> na lista de ingressos abaixo: o jogador recebe o aviso e o caixa do jogo fica certo.</p></div>` : ''}
      ${verFin ? blocoFinanceiro : ''}
      ${tabelaIngressos(ings)}${extrasFase2}
      <div class="caixa" data-perm="equipe.gerenciar"><h2>Colaboradores do jogo</h2>
      ${cols.length ? `<div class="tabela-box"><table><thead><tr><th>Nome</th><th>Função</th><th>Ler QR Code</th><th>Receber dinheiro</th><th></th></tr></thead><tbody>
        ${cols.map((c) => `<tr><td>${esc(c.user?.nome || '')}<br>${esc(c.user?.email || '')}</td><td>${esc(c.funcao)}</td>
          <td><input type="checkbox" aria-label="Liberar leitura de QR Code" data-colab="pode_ler_qr" data-user="${c.user_id}"${c.pode_ler_qr ? ' checked' : ''}></td>
          <td><input type="checkbox" aria-label="Liberar recebimento em dinheiro" data-colab="pode_receber_dinheiro" data-user="${c.user_id}"${c.pode_receber_dinheiro ? ' checked' : ''}></td>
          <td><button class="btn sec mini" type="button" data-rm-colab="${c.user_id}">Remover</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum colaborador neste jogo.</p>'}
      <form id="add-colab"><div class="campos-form">
        <label>E-mail do colaborador (já cadastrado no site)<input type="email" id="ac-email" required></label>
        <label>Função<input id="ac-funcao" value="Portaria" required></label></div>
        <label class="inline"><input type="checkbox" id="ac-qr" checked> Liberar leitura de QR Code</label>
        <button class="btn" type="submit">Adicionar colaborador</button></form></div>
      <div class="caixa" data-perm="eventos.gerenciar"><h2>Dados do jogo</h2>
      <form id="editar-evento"><div class="campos-form">
        <label>Título<input id="e-titulo" required value="${esc(e.titulo)}"></label>
        <label>Modalidade<select id="e-mod">${opcoes(MODALIDADES.includes(e.modalidade) ? MODALIDADES : [e.modalidade, ...MODALIDADES], e.modalidade)}</select></label>
        <label>Início<input type="datetime-local" id="e-data" required value="${paraInput(e.data_inicio)}"></label>
        <label>Término (opcional)<input type="datetime-local" id="e-fim" value="${e.data_fim ? paraInput(e.data_fim) : ''}"></label>
        <label>Preço (R$)<input type="number" id="e-preco" min="0" step="0.01" required value="${(e.preco_centavos / 100).toFixed(2)}"></label>
        <label>Limite de vagas<input type="number" id="e-vagas" min="1" step="1" required value="${e.vagas}"></label>
        <label>Máximo de ingressos por pessoa<input type="number" id="e-limite" min="1" max="20" step="1" required value="${e.limite_por_pessoa}"></label>
        <label>Times do jogo<select id="e-times">${MODOS_TIME.map(([k, r]) => `<option value="${k}"${k === modoTime(e.escolha_time) ? ' selected' : ''}>${r}</option>`).join('')}</select></label>
        <label>Status<select id="e-status">${Object.entries(STATUS_EVENTO).map(([k, v]) => `<option value="${k}"${k === e.status ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <p class="pix" id="e-aviso-cancelar" hidden><b>Ao salvar como Cancelado:</b> as reservas não pagas são canceladas, todos os inscritos recebem aviso e os ingressos pagos aparecem em Reembolsos pendentes para você registrar a devolução.</p>
      <label>Banner do jogo (opcional; sem ele, o site usa a foto do campo)<input type="file" id="e-banner" accept="image/jpeg,image/png,image/webp"></label>
      ${e.banner_path ? `<div class="galeria"><figure><img src="${esc(urlMidia(e.banner_path))}" alt="Banner atual"><figcaption>Banner atual</figcaption></figure></div>` : ''}
      <label>Sobre o jogo<textarea id="e-desc">${esc(e.descricao || '')}</textarea></label>
      <label>Regras do jogo (equipamentos, horários, etc.)<textarea id="e-regras">${esc(e.regras || '')}</textarea></label>
      <label>Briefing da operação<textarea id="e-briefing">${esc(e.briefing || '')}</textarea></label>
      <label>Checklist de equipamentos<textarea id="e-checklist">${esc(e.checklist || '')}</textarea></label>
      ${formLimitesJogo(e, e.campo)}
      <button class="btn" type="submit">Salvar jogo</button></form></div>`;
  }
  app.innerHTML = html;
  $$('[data-perm]').forEach((el) => { if (!perms.includes(el.dataset.perm)) el.remove(); });
  blocoMapaMissao('#mapa-painel', id).catch(() => {});
  if (perms.includes('cronagem.registrar') && typeof cronagemDoJogo === 'function') cronagemDoJogo(e).catch(falha);
  if ((perms.includes('eventos.gerenciar') || perms.includes('jogo.conduzir') || ehAdmin()) && typeof timesDoJogoPainel === 'function') timesDoJogoPainel(e).catch(falha);
  if (typeof formatoPainel === 'function' && $('#formato-jogo')) formatoPainel(id).catch(falha);
  if (!gerencia) return;
  ligarFase2(id, (await q(sb.from('ingressos').select('*, lote:lotes(nome), cliente:profiles!ingressos_cliente_id_fkey(nome, telefone, email, responsavel_id)').eq('evento_id', id).order('created_at'))));
  $$('[data-colab]').forEach((c) => c.addEventListener('change', async () => {
    try { await q(sb.from('evento_colaboradores').update({ [c.dataset.colab]: c.checked }).eq('evento_id', id).eq('user_id', c.dataset.user)); aviso('Permissão atualizada.'); }
    catch (err) { c.checked = !c.checked; falha(err); }
  }));
  $$('[data-rm-colab]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('evento_colaboradores').delete().eq('evento_id', id).eq('user_id', b.dataset.rmColab)); aviso('Colaborador removido.'); rotear(); } catch (err) { falha(err); }
  }));
  $('#e-banner')?.addEventListener('change', async (ev) => {
    const arq = ev.target.files[0]; if (!arq) return;
    aviso('Enviando imagem…');
    try { const p = await enviarMidia('eventos/' + id, arq, 1800); await q(sb.from('eventos').update({ banner_path: p }).eq('id', id)); apagarMidia(e.banner_path); aviso('Banner salvo.'); rotear(); } catch (err) { falha(err); }
  });
  $('#add-colab')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const [u] = await q(sb.rpc('buscar_usuario_por_email', { p_email: $('#ac-email').value }));
      if (!u) return aviso('Nenhum cadastro com este e-mail. A pessoa precisa criar a conta no site primeiro.', true);
      await q(sb.from('evento_colaboradores').upsert({ evento_id: id, user_id: u.id, funcao: $('#ac-funcao').value.trim(), pode_ler_qr: $('#ac-qr').checked, adicionado_por: user.id }));
      aviso((u.nome || u.email) + ' adicionado ao jogo.'); rotear();
    } catch (err) { falha(err); }
  });
  if ($('#e-lim-grade')) ligarLimitesJogo();
  $('#e-status')?.addEventListener('change', (ev) => { $('#e-aviso-cancelar').hidden = !(ev.target.value === 'cancelado' && e.status !== 'cancelado'); });
  $('#editar-evento')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await q(sb.from('eventos').update({ titulo: $('#e-titulo').value.trim(), modalidade: $('#e-mod').value, data_inicio: new Date($('#e-data').value).toISOString(),
        preco_centavos: Math.round(parseFloat($('#e-preco').value) * 100), vagas: parseInt($('#e-vagas').value, 10), limite_por_pessoa: parseInt($('#e-limite').value, 10), escolha_time: $('#e-times').value, status: $('#e-status').value,
        descricao: $('#e-desc').value.trim() || null, regras: $('#e-regras').value.trim() || null, data_fim: $('#e-fim').value ? new Date($('#e-fim').value).toISOString() : null, briefing: $('#e-briefing').value.trim() || null, checklist: $('#e-checklist').value.trim() || null, ...lerLimitesJogo() }).eq('id', id));
      aviso($('#e-status').value === 'cancelado' && e.status !== 'cancelado' ? 'Jogo cancelado. Inscritos avisados e reservas não pagas canceladas.' : 'Jogo salvo.'); rotear();
    } catch (err) { falha(err); }
  });
}

/* ---------------- Portaria: leitura de QR Code ---------------- */

async function pararLeitor() {
  const l = leitorAtivo; leitorAtivo = null;
  if (l) { try { await l.stop(); } catch { /* já parado */ } try { l.clear(); } catch { /* sem elemento */ } }
}

/* ---------------- Admin Master: usuários ---------------- */

async function usuarios() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master acessa esta área.');
  const [lista, pedidos] = await Promise.all([
    q(sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(500)),
    q(sb.from('pedidos_senha').select('*').eq('atendido', false).order('created_at')),
  ]);
  const gerarSenha = async (u, botao) => {
    if (botao.dataset.confirma !== '1') { botao.dataset.confirma = '1'; botao.textContent = 'Confirmar: trocar a senha'; return; }
    botao.disabled = true;
    const { data, error } = await sb.functions.invoke('redefinir-senha', { body: { user_id: u.id } });
    if (error || data?.erro) { botao.disabled = false; return aviso(data?.erro || error.message, true); }
    $('#senha-gerada').innerHTML = `<div class="caixa"><h3>Senha provisória de ${esc(u.nome || u.email)}</h3>
      <div class="pix"><code>${esc(data.senha)}</code></div>
      <p>Passe esta senha para a pessoa${u.telefone ? ' pelo WhatsApp ' + esc(u.telefone) : ''}. No próximo login o site pede uma senha nova. Ela não aparece de novo depois que você sair desta tela.</p>
      <button class="btn sec mini" type="button" id="copiar-senha">Copiar senha</button></div>`;
    $('#copiar-senha').addEventListener('click', async () => { try { await navigator.clipboard.writeText(data.senha); aviso('Senha copiada.'); } catch { aviso('Não foi possível copiar. Selecione e copie manualmente.', true); } });
    $('#senha-gerada').scrollIntoView({ behavior: 'smooth', block: 'center' });
    botao.textContent = 'Senha gerada';
  };
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Usuários e papéis</h1>
    ${pedidos.length ? `<div class="caixa"><h2>Pedidos de nova senha</h2><div class="tabela-box"><table><tbody>
      ${pedidos.map((p) => { const u = lista.find((x) => (x.email || '').toLowerCase() === p.email); return `<tr><td>${esc(u?.nome || '')}<br>${esc(p.email)}</td><td>${esc(u?.telefone || '')}</td><td>${dataBR(p.created_at)}</td>
        <td>${u ? `<button class="btn mini" type="button" data-pedido-senha="${u.id}">Gerar senha provisória</button>` : 'Cadastro não encontrado'}</td></tr>`; }).join('')}
      </tbody></table></div></div>` : ''}
    <div id="senha-gerada"></div>
    <div class="caixa"><h2>Cadastrar usuário</h2>
      <form id="novo-usuario"><div class="campos-form">
        <label>Nome completo<input id="nu-nome" required></label>
        <label>Telefone (WhatsApp)<input type="tel" id="nu-telefone"></label>
        <label>E-mail<input type="email" id="nu-email" required autocomplete="off"></label>
        <label>Senha provisória (mínimo 8 caracteres)<input type="text" id="nu-senha" required minlength="8" autocomplete="off"></label>
        <label>Papel<select id="nu-papel">${Object.entries(PAPEIS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      </div><p class="vazio">A pessoa entra com esta senha e o site pede uma senha nova no primeiro acesso.</p>
      <button class="btn" type="submit">Cadastrar usuário</button></form></div>
    <label>Buscar por nome ou e-mail<input id="busca" type="search"></label>
    <div class="tabela-box"><table><thead><tr><th>Nome</th><th>Contato</th><th>Cargo</th><th>Acesso</th></tr></thead><tbody id="linhas"></tbody></table></div>`;
  const desenhar = () => {
    const termo = $('#busca').value.trim().toLowerCase();
    $('#linhas').innerHTML = lista.filter((u) => !termo || (u.nome + ' ' + u.email).toLowerCase().includes(termo)).map((u) => `<tr>
      <td>${esc(u.nome)}</td><td>${esc(u.email || '')}<br>${esc(u.telefone || '')}</td>
      <td><select aria-label="Papel de ${esc(u.nome)}" data-papel="${u.id}"${u.id === user.id ? ' disabled' : ''}>
      ${Object.entries(PAPEIS).map(([k, v]) => `<option value="${k}"${k === u.papel ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><div class="acoes"><a class="btn mini" href="#/painel/usuario/${u.id}">Permissões</a>${u.id === user.id ? '' : `<button class="btn sec mini" type="button" data-nova-senha="${u.id}">Gerar senha provisória</button><button class="btn sec mini" type="button" data-encerrar="${u.id}">Encerrar sessões</button>`}</div></td></tr>`).join('');
    $$('[data-encerrar]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: encerrar'; return; }
      try { await q(sb.rpc('encerrar_sessoes', { p_user: b.dataset.encerrar })); aviso('Sessões encerradas. Os aparelhos dessa pessoa perdem o acesso em até uma hora.'); b.textContent = 'Sessões encerradas'; b.disabled = true; } catch (e) { falha(e); }
    }));
    $$('[data-nova-senha]').forEach((b) => b.addEventListener('click', () => gerarSenha(lista.find((x) => x.id === b.dataset.novaSenha), b)));
    $$('[data-papel]').forEach((s) => s.addEventListener('change', async () => {
      const u = lista.find((x) => x.id === s.dataset.papel);
      try { await q(sb.rpc('definir_papel', { p_user: u.id, p_papel: s.value })); u.papel = s.value; aviso('Papel de ' + u.nome + ' atualizado.'); }
      catch (err) { s.value = u.papel; falha(err); }
    }));
  };
  $('#busca').addEventListener('input', desenhar);
  desenhar();
  $$('[data-pedido-senha]').forEach((b) => b.addEventListener('click', () => gerarSenha(lista.find((x) => x.id === b.dataset.pedidoSenha), b)));
  $('#novo-usuario').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const botao = $('button', ev.target); botao.disabled = true;
    try {
      const { data, error } = await sb.functions.invoke('criar-usuario', { body: {
        nome: $('#nu-nome').value, telefone: $('#nu-telefone').value, email: $('#nu-email').value, senha: $('#nu-senha').value, papel: $('#nu-papel').value } });
      if (error) throw error;
      if (data?.erro) throw new Error(data.erro);
      aviso('Usuário cadastrado. Passe o e-mail e a senha provisória para a pessoa.'); rotear();
    } catch (err) { falha(err); botao.disabled = false; }
  });
}

/* ---------------- Senha esquecida e termos ---------------- */

function recuperar() {
  app.innerHTML = `<div class="caixa estreita"><h1>Esqueci minha senha</h1>
    <p>Confirme os dados do seu cadastro e escolha uma senha nova.</p>
    <form id="f"><label>E-mail<input type="email" id="email" required autocomplete="email"></label>
    <label>Telefone (WhatsApp) do cadastro<input type="tel" id="telefone" required autocomplete="tel"></label>
    <label>Data de nascimento<input type="date" id="nascimento" required autocomplete="bday"></label>
    <label>Nova senha (mínimo 8 caracteres)<input type="password" id="nova" required minlength="8" autocomplete="new-password"></label>
    <label>Repita a nova senha<input type="password" id="nova2" required minlength="8" autocomplete="new-password"></label>
    <button class="btn" type="submit">Trocar senha</button></form>
    <div id="rec-extra"></div>
    <p><a href="#/entrar">Voltar ao login</a></p></div>`;
  vestirAcesso();
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if ($('#nova').value !== $('#nova2').value) return aviso('As duas senhas não são iguais.', true);
    const botao = $('button', ev.target); botao.disabled = true;
    const email = $('#email').value.trim();
    const { data, error } = await sb.functions.invoke('recuperar-senha', { body: {
      email, telefone: $('#telefone').value, data_nascimento: $('#nascimento').value, nova_senha: $('#nova').value } });
    botao.disabled = false;
    if (error) return falha(error);
    if (data?.ok) {
      app.innerHTML = '<div class="caixa estreita"><h1>Senha alterada</h1><p>Sua senha nova já está valendo.</p><a class="btn" href="#/entrar">Entrar</a></div>';
      return;
    }
    aviso(data?.erro || 'Não foi possível trocar a senha.', true);
    if (data?.pedir || data?.bloqueado) {
      $('#rec-extra').innerHTML = '<p>A administração pode gerar uma senha provisória e enviar para o WhatsApp do seu cadastro.</p><button class="btn sec" type="button" id="pedir-adm">Pedir senha à administração</button>';
      $('#pedir-adm').addEventListener('click', async () => {
        try { await q(sb.rpc('pedir_nova_senha', { p_email: email })); } catch (e) { return falha(e); }
        $('#rec-extra').innerHTML = '<p><span class="chip ok">Pedido registrado</span> A administração vai enviar uma senha provisória para o WhatsApp do cadastro.</p>';
      });
    }
  });
}

/* ---------------- Páginas legais ---------------- */

// Preencha para aparecer nas páginas legais (razão social, CNPJ e canal de contato do responsável pela plataforma)
const ORG = { nome: 'Airsoft Base Brasil', documento: '', contato: '' };
const ATUALIZADO = '08/12/2026';
const LEGAIS = [['#/termos', 'Termo de responsabilidade'], ['#/uso', 'Termos de uso'], ['#/privacidade', 'Privacidade e cookies'], ['#/cancelamento', 'Cancelamento e reembolso']];
const secao = (titulo, itens) => `<div class="caixa"><h2>${titulo}</h2><ol class="legal">${itens.map((i) => `<li>${i}</li>`).join('')}</ol></div>`;
function paginaLegal(titulo, intro, secoes) {
  app.innerHTML = `<h1>${titulo}</h1>
    <p class="sub">${intro}</p>
    <p class="vazio">Última atualização: ${ATUALIZADO}${ORG.documento ? ' · ' + esc(ORG.nome) + ' · ' + esc(ORG.documento) : ''}</p>
    ${secoes.join('')}
    ${ORG.contato ? `<p>Contato: ${esc(ORG.contato)}</p>` : ''}
    <div class="acoes">${LEGAIS.map(([h, t]) => `<a class="btn sec mini" href="${h}">${t}</a>`).join('')}</div>`;
}

function termos() {
  paginaLegal('Termo de responsabilidade do jogador',
    'Ao criar a conta e a cada compra de ingresso, você declara que leu e aceita este termo. Ele vale para todos os jogos divulgados na plataforma.', [
    secao('Ciência dos riscos', [
      'O airsoft e o paintball são atividades físicas de combate simulado, com disparo de projéteis, corrida, terreno irregular, obstáculos e contato com o ambiente. Há risco de hematomas, cortes, torções, quedas e lesões nos olhos, dentes e face.',
      'Participo por vontade própria, conheço esses riscos e assumo os que são próprios da prática, comprometendo-me a reduzi-los seguindo as regras de segurança.',
      'Este termo não afasta os deveres legais de segurança do organizador nem os direitos garantidos ao consumidor pela legislação brasileira.',
    ]),
    secao('Equipamentos de proteção', [
      'O uso de óculos de proteção com vedação completa (ou máscara, no paintball) é obrigatório durante todo o tempo dentro da área de jogo. Retirar a proteção só é permitido na área segura.',
      'Recomenda-se proteção de face e dentes, luvas, calçado fechado com boa aderência, calça e manga longa.',
      'Na área segura, o equipamento fica sem magazine, travado e com protetor de cano. Disparos fora da área de jogo e do local de teste são proibidos.',
    ]),
    secao('Regras de jogo e conduta', [
      'Sigo o briefing, as regras da modalidade (SAR, pré-SAR, MilSim, CQB e outras), os limites de energia e FPS medidos no cronógrafo e a distância mínima de engajamento definida para cada tipo de equipamento.',
      'Acuso honestamente quando for atingido. Disparo às cegas, disparo em quem está sem proteção, em árbitros, em animais ou para fora do campo é proibido.',
      'Pirotecnia, granadas e fumaça só podem ser usadas quando autorizadas pela organização do jogo.',
      'Agressão física ou verbal, discriminação e desrespeito à arbitragem resultam em retirada do jogo, sem reembolso.',
      'É proibido jogar sob efeito de álcool ou de drogas.',
    ]),
    secao('Saúde', [
      'Declaro estar em condições de saúde para atividade física intensa e me comprometo a avisar a organização sobre qualquer condição que exija atenção.',
      'Autorizo a organização a acionar atendimento médico de emergência em meu nome, se necessário. Despesas médicas e de transporte são de minha responsabilidade, salvo quando a lei dispuser de outra forma.',
    ]),
    secao('Equipamentos e legislação', [
      'Sou responsável pelos equipamentos que levo, que devem ter origem lícita, ponta de identificação laranja ou vermelha e ser transportados de forma discreta, em bolsa ou case, acompanhados da nota fiscal, conforme as normas do Exército Brasileiro para armas de pressão.',
      'A compra de armas de pressão é restrita a maiores de 18 anos.',
      'Respondo pelos danos que eu causar a pessoas, ao campo e a equipamentos de terceiros ou alugados. A organização não responde por perda, furto ou dano de objetos pessoais.',
    ]),
    secao('Menores de idade', [
      'Menores de 18 anos só participam quando o campo permitir e com conta própria criada pelo responsável legal (pai, mãe ou responsável legal) em Meus dependentes. A plataforma confere o documento do responsável antes de liberar ingressos para o menor.',
      'O ingresso do menor é comprado pelo responsável legal, que declara conhecer este termo, responde pelos atos do menor durante o jogo e apresenta documento e autorização assinada na portaria.',
    ]),
    secao('Imagem', [
      'Autorizo o uso gratuito de fotos e vídeos feitos durante os jogos para divulgação da organização e do campo, em redes sociais e materiais de comunicação. Posso pedir a retirada de uma imagem específica pelo contato da organização.',
    ]),
    secao('Aceite eletrônico', [
      'O aceite marcado no cadastro e na compra do ingresso fica registrado com data e hora e tem a mesma validade de uma assinatura para os fins deste termo.',
      'O organizador do campo pode exigir também a assinatura de termo físico na portaria.',
    ]),
  ]);
}

function termosDeUso() {
  paginaLegal('Termos de uso', 'Regras para usar a plataforma Airsoft Base Brasil.', [
    secao('O que é a plataforma', [
      'O Airsoft Base Brasil divulga jogos de airsoft, registra a reserva de vagas e emite ingressos com QR Code para entrada nos campos.',
      'Cada jogo é organizado pelo Comando do respectivo campo, que define data, regras, preço, vagas e forma de recebimento.',
    ]),
    secao('Conta', [
      'O cadastro exige nome, telefone e e-mail verdadeiros. A senha é pessoal: não compartilhe.',
      'Para criar conta é preciso ter 18 anos ou mais. A conta de menor de idade é criada pelo responsável legal em Meus dependentes, com as fotos do documento do responsável, guardadas em área privada e vistas só pela administração da plataforma.',
      'Contas com dados falsos, uso abusivo de reservas ou conduta inadequada nos jogos podem ser suspensas.',
    ]),
    secao('Reserva, pagamento e ingresso', [
      'A reserva só garante a vaga dentro do prazo indicado. Reservas via Pix não pagas no prazo são canceladas automaticamente e a vaga volta a ficar disponível.',
      'O pagamento é feito diretamente ao organizador do campo, por Pix na chave informada (ou Pix e cartão, quando o campo usa pagamento automático). Pagamento em dinheiro, só na portaria do evento. A plataforma não guarda dados de cartão nem processa pagamentos.',
      'O ingresso é liberado depois que o organizador confirma o pagamento. Cada QR Code vale para uma única entrada; prints repetidos são recusados na portaria.',
      'Há limite de ingressos por pessoa em cada jogo.',
    ]),
    secao('Responsabilidades', [
      'O organizador do campo responde pela realização do jogo, pela segurança do local e pelas informações que publica.',
      'O jogador responde pelo cumprimento do termo de responsabilidade e das regras do jogo.',
      'Podemos atualizar estes termos. A data da última atualização aparece no topo da página.',
    ]),
  ]);
}

function privacidade() {
  paginaLegal('Privacidade e cookies', 'Como tratamos seus dados pessoais, de acordo com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).', [
    secao('Dados que coletamos', [
      'Cadastro: nome, telefone, e-mail e senha (guardada de forma criptografada, sem acesso da equipe).',
      'Uso: ingressos reservados e comprados, forma de pagamento escolhida, data e hora da entrada no jogo e registro do aceite dos termos.',
      'Não coletamos dados de cartão nem dados bancários.',
      'Perfil de operador (opcional): nickname, foto ou avatar (skin), banner, cidade, estado, classe preferida e texto de apresentação. O perfil nasce privado e só fica público se você ligar essa opção na Central do Operador. Nome completo, e-mail, telefone e data de nascimento nunca aparecem no perfil público. Você pode desligar o perfil, remover a foto, baixar seus dados e pedir a exclusão da conta a qualquer momento.',
    ]),
    secao('Para que usamos', [
      'Criar e proteger sua conta, emitir e validar ingressos, confirmar pagamentos e permitir que o organizador do jogo fale com você sobre a sua participação (execução de contrato).',
      'Cumprir obrigações legais e manter registros de segurança, como o histórico de alterações feitas por administradores (obrigação legal e legítimo interesse).',
      'Não vendemos dados e não enviamos publicidade de terceiros.',
    ]),
    secao('Quem tem acesso', [
      'Você, a administração da plataforma e os organizadores e colaboradores dos jogos em que você tem ingresso, cada um apenas no que precisa para o seu trabalho.',
      'Os dados de pagamento ficam visíveis só para você e para quem confirma pagamentos daquele jogo.',
      'Usamos fornecedores de hospedagem e banco de dados para manter o serviço no ar. Eles podem armazenar dados fora do Brasil, com garantias contratuais de proteção.',
    ]),
    secao('Por quanto tempo', [
      'Guardamos os dados enquanto a conta estiver ativa e, depois, pelo prazo necessário para cumprir obrigações legais e resguardar direitos.',
    ]),
    secao('Seus direitos', [
      'Você pode pedir confirmação do tratamento, acesso, correção, portabilidade, anonimização ou exclusão dos seus dados e revogar consentimentos, nos termos do artigo 18 da LGPD.',
      'Os pedidos são feitos pelo canal de contato da organização e respondidos dentro do prazo legal.',
    ]),
    secao('Cookies e armazenamento no navegador', [
      'Usamos armazenamento essencial no seu navegador para manter você conectado, guardar dados para o uso sem internet e lembrar as suas escolhas.',
      'Somente com a sua permissão, usamos ferramentas de medição e anúncios de terceiros (Google Analytics e Google Ads, Meta e TikTok). Elas registram as páginas visitadas e ações como ver um jogo, reservar uma vaga ou criar a conta, para medir o uso do site e mostrar anúncios de jogos de airsoft. Se você escolher "Só os essenciais", essas ferramentas não são carregadas.',
      'Você pode mudar a sua escolha a qualquer momento em "Preferências de cookies", no rodapé do site. As fontes do site são carregadas do Google Fonts, que pode registrar o endereço IP do acesso.',
    ]),
  ]);
}

function cancelamento() {
  paginaLegal('Cancelamento e reembolso', 'Regras gerais da plataforma. O organizador de cada campo pode oferecer condições mais favoráveis.', [
    secao('Antes de pagar', [
      'Você pode cancelar a reserva a qualquer momento em Meus ingressos, sem custo.',
      'Reservas não pagas podem ser canceladas pela organização do campo e deixam de valer quando o jogo começa.',
    ]),
    secao('Depois de pagar', [
      'Desistência: você pode desistir em até 7 dias após a compra, desde que o pedido seja feito antes do início do jogo, com devolução integral do valor pago.',
      'Fora desse prazo, a devolução ou a transferência do ingresso para outra data ou outra pessoa depende da política do organizador do campo.',
      'Ausência no dia do jogo, atraso ou retirada do jogo por descumprimento das regras de segurança não geram reembolso.',
    ]),
    secao('Jogo cancelado ou adiado', [
      'Se o organizador cancelar o jogo, você recebe o valor de volta integralmente.',
      'Se o jogo for adiado, por chuva forte ou outro motivo, você escolhe entre manter o ingresso para a nova data ou receber o valor de volta.',
    ]),
    secao('Como pedir', [
      'O pedido é feito diretamente ao organizador do campo, que é quem recebeu o pagamento, pelos contatos informados no jogo.',
      'A devolução é feita pelo mesmo meio do pagamento, em até 7 dias após a aprovação do pedido.',
    ]),
  ]);
}

/* ---------------- Rodapé e aviso de cookies ---------------- */

// Rodapé: "Siga @airsoftbasebrasil" com as 3 últimas postagens (cada uma abre no Instagram)
const IG_ICONE = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none"/></svg>';
async function blocoInstagram() {
  const alvo = $('.rodape .ig'); if (!alvo) return;
  const perfil = 'https://www.instagram.com/airsoftbasebrasil/';
  let posts = [1, 2, 3].map((n) => ({ img: `/assets/instagram/${n}.webp?v=2`, link: perfil, alt: 'Post da Airsoft Base Brasil no Instagram' }));
  try { const r = await fetch('/api/instagram'); if (r.ok) { const j = await r.json(); if (j.posts?.length >= 3) posts = j.posts.slice(0, 3); } } catch { /* fica com as artes da marca */ }
  alvo.innerHTML = `<a class="ig-topo" href="${perfil}" target="_blank" rel="noopener">${IG_ICONE}<span>Siga <b>@airsoftbasebrasil</b></span></a>
    <div class="ig-grade">${posts.map((p) => `<a href="${esc(p.link)}" target="_blank" rel="noopener" aria-label="Abrir post no Instagram"><img src="${esc(p.img)}" alt="${esc(p.alt)}" loading="lazy" decoding="async" width="120" height="150"></a>`).join('')}</div>`;
}

function renderRodape() {
  const base = AREA === 'site' ? '' : '../';
  $('.rodape').innerHTML = `${AREA === 'site' ? '<section class="ig" aria-label="Instagram"></section>' : ''}<span>Airsoft Base Brasil · Plataforma de jogos de airsoft</span>
    <a class="btn sec mini" href="${base}#/app">Baixar o app · iOS e Android</a>
    <nav aria-label="Informações legais">${LEGAIS.map(([h, t]) => `<a href="${base}${h}">${t}</a>`).join('')}</nav>`;
  if (AREA === 'site') blocoInstagram();
  let aceito = false;
  try { aceito = localStorage.getItem('cb_aviso_cookies') === '1'; } catch { /* navegador sem armazenamento */ }
  if (aceito) return;
  const barra = document.createElement('div');
  barra.className = 'cookies'; barra.setAttribute('role', 'region'); barra.setAttribute('aria-label', 'Aviso de cookies');
  barra.innerHTML = `<p>Usamos apenas armazenamento essencial no seu navegador, para manter o login. Sem publicidade e sem rastreamento. <a href="${base}#/privacidade">Saiba mais</a></p>
    <button class="btn mini" type="button">Entendi</button>`;
  $('button', barra).addEventListener('click', () => { try { localStorage.setItem('cb_aviso_cookies', '1'); } catch { /* segue sem lembrar */ } barra.remove(); });
  document.body.appendChild(barra);
}

/* ---------------- Admin Master: histórico de ações ---------------- */

async function historico() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master acessa esta área.');
  const [logs, pessoas] = await Promise.all([
    q(sb.from('auditoria').select('*').order('quando', { ascending: false }).limit(200)),
    q(sb.from('profiles').select('id, nome')),
  ]);
  const TABELAS = { profiles: 'Usuário', campos: 'Campo', eventos: 'Jogo', ingressos: 'Ingresso', lancamentos: 'Financeiro', campo_gerentes: 'Comando do campo', evento_colaboradores: 'Colaborador' };
  const resumo = (l) => {
    let txt;
    if (l.acao === 'alterou') txt = Object.keys(l.depois || {}).map((k) => `${k}: ${l.antes?.[k] == null ? 'vazio' : JSON.stringify(l.antes[k])} → ${l.depois[k] == null ? 'vazio' : JSON.stringify(l.depois[k])}`).join('; ');
    else { const d = l.depois || l.antes || {}; txt = d.titulo || d.nome || d.descricao || (d.user_id ? pessoas.find((p) => p.id === d.user_id)?.nome : '') || ''; }
    return txt.length > 180 ? txt.slice(0, 180) + '…' : txt;
  };
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Histórico de ações</h1>
    <p class="sub">Últimas 200 alterações em campos, jogos, ingressos, papéis e financeiro.</p>
    <div class="tabela-box"><table><thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Detalhes</th></tr></thead><tbody>
    ${logs.length ? logs.map((l) => `<tr><td>${dataBR(l.quando)}</td><td>${esc(pessoas.find((p) => p.id === l.quem)?.nome || 'Sistema')}</td>
      <td>${esc(l.acao)} · ${TABELAS[l.tabela] || esc(l.tabela)}</td><td>${esc(resumo(l))}</td></tr>`).join('') : '<tr><td colspan="4" class="vazio">Nenhuma ação registrada ainda.</td></tr>'}
    </tbody></table></div>`;
}

/* ---------------- Imagens (logo, banner, galeria) ---------------- */

const urlMidia = (p) => (p ? sb.storage.from('midia').getPublicUrl(p).data.publicUrl : '');
// Redimensiona no navegador antes de enviar: arquivo menor e sem os dados embutidos da câmera (local, aparelho)
async function prepararImagem(arquivo, max, tipo) {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) throw new Error('Envie uma imagem JPG, PNG ou WebP.');
  if (arquivo.size > 15 * 1024 * 1024) throw new Error('Imagem muito grande (máximo 15 MB).');
  const bmp = await createImageBitmap(arquivo);
  const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('Não foi possível processar a imagem.'))), tipo, 0.86));
}
async function enviarMidia(pasta, arquivo, max = 1600, tipo = 'image/jpeg') {
  const blob = await prepararImagem(arquivo, max, tipo);
  const caminho = `${pasta}/${crypto.randomUUID()}.${tipo === 'image/png' ? 'png' : 'jpg'}`;
  const { error } = await sb.storage.from('midia').upload(caminho, blob, { contentType: tipo });
  if (error) throw error;
  return caminho;
}
const apagarMidia = (p) => (p ? sb.storage.from('midia').remove([p]).catch(() => {}) : null);

// Painel do campo: logo, banner e galeria
async function imagensDoCampo(c) {
  const alvo = $('#imagens-campo');
  if (!alvo) return;
  const fotos = await q(sb.from('campo_fotos').select('*').eq('campo_id', c.id).order('created_at'));
  alvo.innerHTML = `<p class="vazio">Envie só imagens que o campo tem direito de usar e, se aparecerem pessoas, com autorização delas.</p>
    <div class="campos-form">
      <label>Logo do campo<input type="file" accept="image/jpeg,image/png,image/webp" data-midia="logo"></label>
      <label>Banner (foto principal)<input type="file" accept="image/jpeg,image/png,image/webp" data-midia="banner"></label>
      <label>Adicionar foto à galeria (${fotos.length} de 12)<input type="file" accept="image/jpeg,image/png,image/webp" data-midia="galeria"${fotos.length >= 12 ? ' disabled' : ''}></label>
    </div>
    <div class="galeria">
      ${c.logo_path ? `<figure><img src="${esc(urlMidia(c.logo_path))}" alt="Logo atual"><figcaption>Logo <button class="btn sec mini" type="button" data-rm-midia="logo">Remover</button></figcaption></figure>` : ''}
      ${c.banner_path ? `<figure><img src="${esc(urlMidia(c.banner_path))}" alt="Banner atual"><figcaption>Banner <button class="btn sec mini" type="button" data-rm-midia="banner">Remover</button></figcaption></figure>` : ''}
      ${fotos.map((f) => `<figure><img src="${esc(urlMidia(f.path))}" alt="Foto da galeria" loading="lazy"><figcaption>Galeria <button class="btn sec mini" type="button" data-rm-foto="${f.id}">Remover</button></figcaption></figure>`).join('')}
    </div>`;
  $$('[data-midia]', alvo).forEach((inp) => inp.addEventListener('change', async () => {
    const arq = inp.files[0]; if (!arq) return;
    inp.disabled = true; aviso('Enviando imagem…');
    try {
      const tipo = inp.dataset.midia;
      if (tipo === 'logo') { const p = await enviarMidia('campos/' + c.id, arq, 600, 'image/png'); await q(sb.from('campos').update({ logo_path: p }).eq('id', c.id)); apagarMidia(c.logo_path); }
      else if (tipo === 'banner') { const p = await enviarMidia('campos/' + c.id, arq, 1800); await q(sb.from('campos').update({ banner_path: p }).eq('id', c.id)); apagarMidia(c.banner_path); }
      else { const p = await enviarMidia('campos/' + c.id, arq, 1600); await q(sb.from('campo_fotos').insert({ campo_id: c.id, path: p, enviado_por: user.id })); }
      aviso('Imagem salva.'); rotear();
    } catch (e) { inp.disabled = false; falha(e); }
  }));
  $$('[data-rm-midia]', alvo).forEach((b) => b.addEventListener('click', async () => {
    const col = b.dataset.rmMidia === 'logo' ? 'logo_path' : 'banner_path';
    try { await q(sb.from('campos').update({ [col]: null }).eq('id', c.id)); apagarMidia(c[col]); aviso('Imagem removida.'); rotear(); } catch (e) { falha(e); }
  }));
  $$('[data-rm-foto]', alvo).forEach((b) => b.addEventListener('click', async () => {
    const f = fotos.find((x) => x.id === b.dataset.rmFoto);
    try { await q(sb.from('campo_fotos').delete().eq('id', f.id)); apagarMidia(f.path); aviso('Foto removida.'); rotear(); } catch (e) { falha(e); }
  }));
}

/* ---------------- Admin Master: organizações (clientes da plataforma) ---------------- */

async function organizacoes() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master acessa esta área.');
  const [orgs, cs] = await Promise.all([q(sb.from('organizacoes').select('*').order('nome')), q(sb.from('campos').select('id, nome, organizacao_id').order('nome'))]);
  const STATUS = { teste: 'Em teste', ativa: 'Ativa', suspensa: 'Suspensa', cancelada: 'Cancelada' };
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Organizações</h1>
    <p class="sub">Cada organização é um cliente da plataforma e pode ter um ou mais campos. Planos e valores ainda não estão definidos; o status da assinatura é só um registro.</p>
    ${orgs.length ? `<div class="tabela-box"><table><thead><tr><th>Organização</th><th>Campos</th><th>Assinatura</th></tr></thead><tbody>
      ${orgs.map((o) => `<tr><td>${esc(o.nome)}<br><span class="vazio">${esc([o.documento, o.contato].filter(Boolean).join(' · '))}</span></td>
        <td>${cs.filter((c) => c.organizacao_id === o.id).map((c) => `<a href="#/painel/campo/${c.id}">${esc(c.nome)}</a>`).join(', ') || '<span class="vazio">Nenhum campo vinculado</span>'}</td>
        <td><select aria-label="Assinatura de ${esc(o.nome)}" data-org-status="${o.id}">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}"${k === o.assinatura_status ? ' selected' : ''}>${v}</option>`).join('')}</select></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="vazio">Nenhuma organização cadastrada.</p>'}
    <div class="caixa"><h2>Nova organização</h2><form id="org-nova"><div class="campos-form">
      <label>Nome<input id="o-nome" required></label><label>CNPJ ou CPF (opcional)<input id="o-doc"></label><label>Contato (opcional)<input id="o-contato"></label>
    </div><button class="btn" type="submit">Cadastrar organização</button></form>
    <p class="vazio">Para vincular um campo, abra o campo e escolha a organização em "Dados do campo".</p></div>`;
  $('#org-nova').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await q(sb.from('organizacoes').insert({ nome: $('#o-nome').value.trim(), documento: $('#o-doc').value.trim() || null, contato: $('#o-contato').value.trim() || null, criado_por: user.id })); aviso('Organização cadastrada.'); rotear(); } catch (e) { falha(e); }
  });
  $$('[data-org-status]').forEach((s) => s.addEventListener('change', async () => {
    try { await q(sb.from('organizacoes').update({ assinatura_status: s.value }).eq('id', s.dataset.orgStatus)); aviso('Assinatura atualizada.'); } catch (e) { falha(e); rotear(); }
  }));
}

/* ---------------- Verificação em duas etapas ---------------- */

// Tela pedida quando a conta tem a verificação ativada e ainda não informou o código nesta sessão
async function pedirCodigo() {
  const { data } = await sb.auth.mfa.listFactors();
  const fator = (data?.totp || []).find((f) => f.status === 'verified');
  if (!fator) return false;
  app.innerHTML = `<div class="caixa estreita"><h1>Verificação em duas etapas</h1>
    <p>Abra o aplicativo autenticador no seu celular e digite o código de 6 números.</p>
    <form id="f"><label>Código<input id="codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
    <button class="btn" type="submit">Confirmar</button></form>
    <p class="vazio">Perdeu o aparelho? Peça a outro Admin Master ou ao suporte técnico para remover a verificação da sua conta.</p></div>`;
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fator.id, code: $('#codigo').value.trim() });
    if (error) return aviso('Código incorreto ou vencido. Tente o código atual do aplicativo.', true);
    await carregarSessao(); rotear();
  });
  return true;
}

async function seguranca() {
  if (!exigirLogin()) return;
  const { data } = await sb.auth.mfa.listFactors();
  const ativo = (data?.totp || []).find((f) => f.status === 'verified');
  app.innerHTML = `<a class="voltar" href="#/">← Painel</a><h1>Segurança da conta</h1>
    <div class="caixa"><h2>Verificação em duas etapas</h2>
      <p>${ativo ? '<span class="chip ok">Ativada</span> Além da senha, o sistema pede um código do aplicativo autenticador a cada login.' : '<span class="chip alerta">Desativada</span> Com ela ativada, mesmo que alguém descubra a sua senha, não consegue entrar sem o seu celular.'}</p>
      <div id="mfa-area">${ativo ? '<button class="btn sec" type="button" id="mfa-remover">Desativar verificação</button>' : '<button class="btn" type="button" id="mfa-ativar">Ativar verificação em duas etapas</button>'}</div></div>
    <div class="caixa"><h2>Sessões</h2><p>Encerra o acesso em todos os aparelhos em que a sua conta está aberta. Vale em até uma hora, quando o acesso atual de cada aparelho vence.</p>
      <button class="btn sec" type="button" id="sair-todos">Sair de todos os aparelhos</button></div>`;
  $('#mfa-ativar')?.addEventListener('click', async () => {
    // Remove tentativas anteriores que não foram concluídas
    for (const f of (data?.all || []).filter((x) => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data: novo, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Airsoft Base Brasil ' + Date.now() });
    if (error) return falha(error);
    $('#mfa-area').innerHTML = `<p>1. Instale um aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou Authy).<br>2. No aplicativo, leia este QR Code.<br>3. Digite abaixo o código de 6 números que aparecer.</p>
      <div class="qr"><img src="${esc(novo.totp.qr_code)}" alt="QR Code para o aplicativo autenticador" style="width:100%;height:100%"></div>
      <p class="vazio">Sem câmera? Digite esta chave no aplicativo: <code>${esc(novo.totp.secret)}</code></p>
      <form id="mfa-f"><label>Código do aplicativo<input id="mfa-codigo" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label><button class="btn" type="submit">Confirmar e ativar</button></form>`;
    $('#mfa-f').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const r = await sb.auth.mfa.challengeAndVerify({ factorId: novo.id, code: $('#mfa-codigo').value.trim() });
      if (r.error) return aviso('Código incorreto. Confira o código atual do aplicativo.', true);
      aviso('Verificação em duas etapas ativada.'); await carregarSessao(); rotear();
    });
  });
  $('#mfa-remover')?.addEventListener('click', async (ev) => {
    const b = ev.target;
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: desativar'; return; }
    const { error } = await sb.auth.mfa.unenroll({ factorId: ativo.id });
    if (error) return falha(error);
    await sb.auth.refreshSession(); aviso('Verificação em duas etapas desativada.'); await carregarSessao(); rotear();
  });
  $('#sair-todos').addEventListener('click', async (ev) => {
    const b = ev.target;
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar: sair de todos'; return; }
    try { await q(sb.rpc('encerrar_sessoes', { p_user: user.id })); await sb.auth.signOut(); await carregarSessao(); ir('#/'); } catch (e) { falha(e); }
  });
}

// Página pública do campo: favorito e avaliações de quem esteve lá
async function socialDoCampo(c) {
  const alvo = $('#social-campo');
  const [avs, fav, pode, minha] = await Promise.all([
    q(sb.rpc('avaliacoes_do_campo', { p_campo: c.id })),
    user ? q(sb.from('favoritos').select('campo_id').eq('campo_id', c.id).eq('user_id', user.id)) : [],
    user ? q(sb.rpc('pode_avaliar', { p_campo: c.id })) : false,
    user ? q(sb.from('avaliacoes').select('*').eq('campo_id', c.id).eq('user_id', user.id).maybeSingle()) : null,
  ]);
  const estrelas = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
  const btnFav = $('#favoritar');
  if (btnFav && user) {
    btnFav.hidden = false; btnFav.textContent = fav.length ? '★ Campo favorito' : '☆ Favoritar campo';
    btnFav.addEventListener('click', async () => {
      try { if (fav.length) await q(sb.from('favoritos').delete().eq('campo_id', c.id).eq('user_id', user.id)); else await q(sb.from('favoritos').insert({ campo_id: c.id, user_id: user.id })); rotear(); } catch (e) { falha(e); }
    });
  }
  alvo.innerHTML = `<h2>Avaliações</h2>
    ${avs.length ? `<p><b class="preco">${String(avs[0].media).replace('.', ',')}</b> de 5 · ${avs[0].total} avaliaç${avs[0].total === 1 ? 'ão' : 'ões'} de jogadores com presença confirmada</p>
      ${avs.map((a) => `<div class="avaliacao"><span class="estrelas" aria-label="${a.nota} de 5">${estrelas(a.nota)}</span> <b>${esc(a.autor)}</b> <span class="vazio">${diaBR(a.dia)}</span>${a.comentario ? `<p>${esc(a.comentario)}</p>` : ''}</div>`).join('')}`
      : '<p class="vazio">Este campo ainda não tem avaliações. Só avalia quem teve a entrada registrada na portaria.</p>'}
    ${pode ? `<form id="av-form"><h3>${minha ? 'Sua avaliação' : 'Avalie este campo'}</h3><div class="campos-form">
      <label>Nota<select id="av-nota">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}"${minha?.nota === n ? ' selected' : ''}>${n} · ${estrelas(n)}</option>`).join('')}</select></label>
      <label>Comentário (opcional)<input id="av-texto" maxlength="600" value="${esc(minha?.comentario || '')}"></label></div>
      <button class="btn sec" type="submit">${minha ? 'Atualizar avaliação' : 'Enviar avaliação'}</button></form>` : ''}`;
  $('#av-form')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await q(sb.from('avaliacoes').upsert({ campo_id: c.id, user_id: user.id, nota: +$('#av-nota').value, comentario: $('#av-texto').value.trim() || null }, { onConflict: 'campo_id,user_id' })); aviso('Avaliação salva.'); rotear(); } catch (e) { falha(e); }
  });
}

/* ---------------- Central de permissões ---------------- */

// Caixas de seleção do catálogo para uma pessoa em um campo. `permitidas` limita o que quem está editando pode conceder.
async function editorPermissoes(alvo, userId, campoId, permitidas, aoSalvar) {
  const [catalogo, atuais] = await Promise.all([
    q(sb.from('permissoes_catalogo').select('*').order('ordem')),
    q(sb.from('permissoes').select('chave').eq('user_id', userId).eq('campo_id', campoId)),
  ]);
  const tem = new Set(atuais.map((a) => a.chave));
  const modulos = [...new Set(catalogo.map((c) => c.modulo))];
  alvo.innerHTML = `<form class="perm-form">${modulos.map((m) => `<fieldset><legend>${esc(m)}</legend>${catalogo.filter((c) => c.modulo === m).map((c) => {
    const pode = !permitidas || permitidas.includes(c.chave);
    return `<label class="inline"><input type="checkbox" value="${c.chave}"${tem.has(c.chave) ? ' checked' : ''}${pode ? '' : ' disabled'}> <span>${esc(c.rotulo)}${pode ? '' : ' (só o Admin Master concede)'}</span></label>`;
  }).join('')}</fieldset>`).join('')}
    <div class="acoes"><button class="btn sec mini" type="button" data-todos="1">Marcar tudo</button><button class="btn sec mini" type="button" data-todos="0">Desmarcar tudo</button>
    <button class="btn" type="submit">Salvar permissões</button></div></form>`;
  $$('[data-todos]', alvo).forEach((b) => b.addEventListener('click', () => $$('input[type=checkbox]:not(:disabled)', alvo).forEach((c) => { c.checked = b.dataset.todos === '1'; })));
  $('form', alvo).addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const caixas = $$('input[type=checkbox]:not(:disabled)', alvo);
    const incluir = caixas.filter((c) => c.checked && !tem.has(c.value)).map((c) => c.value);
    const remover = caixas.filter((c) => !c.checked && tem.has(c.value)).map((c) => c.value);
    try {
      if (incluir.length) await q(sb.from('permissoes').insert(incluir.map((chave) => ({ user_id: userId, campo_id: campoId, chave, concedido_por: user.id }))));
      if (remover.length) await q(sb.from('permissoes').delete().eq('user_id', userId).eq('campo_id', campoId).in('chave', remover));
      aviso(incluir.length || remover.length ? 'Permissões salvas. Valem a partir de agora.' : 'Nada mudou.');
      if (aoSalvar) aoSalvar();
    } catch (e) { falha(e); }
  });
}

// Admin Master: permissões de um usuário, campo a campo
async function usuarioPermissoes(id) {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master acessa esta área.');
  const [u, cs, grants] = await Promise.all([
    q(sb.from('profiles').select('*').eq('id', id).maybeSingle()),
    q(sb.from('campos').select('id, nome').order('nome')),
    q(sb.from('permissoes').select('campo_id').eq('user_id', id)),
  ]);
  if (!u) return negado('Usuário não encontrado.');
  const qtd = (c) => grants.filter((g) => g.campo_id === c).length;
  app.innerHTML = `<a class="voltar" href="#/painel/usuarios">← Usuários</a><h1>Permissões de ${esc(u.nome || u.email)}</h1>
    <p class="sub">${esc(u.email || '')} · ${PAPEIS[u.papel]}. O cargo é só um rótulo: o acesso vem das caixas marcadas em cada campo. Sem nenhuma caixa, a pessoa não entra no campo.</p>
    <div class="caixa"><label>Campo<select id="up-campo">${cs.map((c) => `<option value="${c.id}">${esc(c.nome)}${qtd(c.id) ? ` · ${qtd(c.id)} permissões` : ''}</option>`).join('')}</select></label>
      <div id="up-editor"></div></div>`;
  const abrir = () => editorPermissoes($('#up-editor'), id, $('#up-campo').value, null, () => {});
  $('#up-campo').addEventListener('change', abrir);
  if (cs.length) await abrir(); else $('#up-editor').innerHTML = '<p class="vazio">Nenhum campo cadastrado.</p>';
}

// Funções de colaborador: cada uma é um pacote pronto de permissões, que o Comando aplica e ainda pode ajustar
const FUNCOES_COLAB = {
  portaria: { nome: 'Portaria', resumo: 'Lê o QR Code, registra entrada e saída, confirma pagamento e cuida do aluguel de equipamentos.', chaves: ['ingressos.ver', 'ingressos.confirmar_pagamento', 'portaria.ler_qr', 'estoque.gerenciar', 'cronagem.registrar'] },
  arbitro: { nome: 'Árbitro de campo', resumo: 'Conduz o jogo: inicia, pausa e encerra, registra pontuação e ocorrências e lança a súmula.', chaves: ['ingressos.ver', 'jogo.conduzir', 'jogo.registrar', 'ocorrencias.gerenciar', 'resultados.lancar', 'cronagem.registrar'] },
  suporte: { nome: 'Suporte de campo', resumo: 'Apoia o jogo em campo: registra acontecimentos e ocorrências com foto em tempo real.', chaves: ['jogo.registrar'] },
  transmissor: { nome: 'Transmissor', resumo: 'Abre a transmissão ao vivo no telão: tempo, placar, baixas, objetivos, infrações e o mapa com os operadores.', chaves: ['transmissao.exibir'] },
};

// Comando com "equipe.gerenciar": colaboradores do campo e o que cada um pode fazer
async function equipeDoCampo(campoId, minhas) {
  const alvo = $('#equipe-campo');
  const funcoes = new Map((await q(sb.from('colaborador_funcoes').select('user_id, funcao').eq('campo_id', campoId))).map((f) => [f.user_id, f.funcao]));
  const linhas = await q(sb.from('permissoes').select('user_id, chave, user:profiles!permissoes_user_id_fkey(nome, email)').eq('campo_id', campoId));
  const pessoas = new Map();
  linhas.forEach((l) => { const p = pessoas.get(l.user_id) || { id: l.user_id, nome: l.user?.nome, email: l.user?.email, chaves: [] }; p.chaves.push(l.chave); pessoas.set(l.user_id, p); });
  const lista = [...pessoas.values()].filter((p) => p.id !== user.id);
  const permitidas = ehAdmin() ? null : minhas.filter((k) => k !== 'equipe.gerenciar');
  alvo.innerHTML = `<p class="vazio">${ehAdmin() ? 'Você define as permissões dos Comandos. O Comando define as dos colaboradores dele.' : 'Você define o que cada colaborador pode fazer neste campo, dentro do que foi liberado para você.'}</p>
    ${lista.length ? `<div class="tabela-box"><table><tbody>${lista.map((p) => { const gerente = p.chaves.includes('equipe.gerenciar'); return `<tr><td>${esc(p.nome || '')}<br>${esc(p.email || '')}</td>
      <td>${gerente ? '<span class="chip">Comando</span>' : `<span class="chip ${funcoes.has(p.id) ? 'ok' : 'cinza'}">${funcoes.has(p.id) ? FUNCOES_COLAB[funcoes.get(p.id)].nome : 'Colaborador sem função'}</span>`} ${p.chaves.length} permissões</td>
      <td>${ehAdmin() || !gerente ? `<button class="btn sec mini" type="button" data-eq-editar="${p.id}">Editar permissões</button>` : '<span class="vazio">Definido pelo Admin Master</span>'}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="vazio">Ninguém além de você tem acesso a este campo.</p>'}
    <form id="eq-add" class="campos-form"><label>E-mail da pessoa (já cadastrada no site)<input type="email" id="eq-email" required></label><button class="btn sec" type="submit">Adicionar à equipe</button></form>
    <div id="eq-editor"></div>`;
  const abrir = (uid, nome) => {
    const ehComando = (pessoas.get(uid)?.chaves || []).includes('equipe.gerenciar');
    $('#eq-editor').innerHTML = `<h3>Permissões de ${esc(nome || 'colaborador')}</h3>
      ${ehComando ? '' : `<div class="funcoes-colab"><p class="rotulo">// Função no campo</p><div class="grade">${Object.entries(FUNCOES_COLAB).map(([k, f]) => `<button type="button" class="cartao funcao-colab${funcoes.get(uid) === k ? ' ativa' : ''}" data-funcao="${k}" aria-pressed="${funcoes.get(uid) === k}"><h3>${f.nome}</h3><span class="vazio">${f.resumo}</span></button>`).join('')}</div>
        <p class="vazio">Escolher uma função marca as permissões dela de uma vez. Depois você ainda pode ajustar uma a uma abaixo.</p></div>`}
      <div id="eq-caixas"></div>`;
    editorPermissoes($('#eq-caixas'), uid, campoId, permitidas, () => equipeDoCampo(campoId, minhas));
    $$('[data-funcao]').forEach((b) => b.addEventListener('click', async () => {
      const k = b.dataset.funcao, alvoChaves = FUNCOES_COLAB[k].chaves.filter((c) => !permitidas || permitidas.includes(c));
      const faltou = FUNCOES_COLAB[k].chaves.filter((c) => !alvoChaves.includes(c));
      try {
        const atuais = (await q(sb.from('permissoes').select('chave').eq('campo_id', campoId).eq('user_id', uid))).map((x) => x.chave);
        const tirar = atuais.filter((c) => !alvoChaves.includes(c) && c !== 'equipe.gerenciar' && (!permitidas || permitidas.includes(c)));
        const por = alvoChaves.filter((c) => !atuais.includes(c));
        if (tirar.length) await q(sb.from('permissoes').delete().eq('campo_id', campoId).eq('user_id', uid).in('chave', tirar));
        if (por.length) await q(sb.from('permissoes').insert(por.map((chave) => ({ user_id: uid, campo_id: campoId, chave }))));
        await q(sb.from('colaborador_funcoes').upsert({ user_id: uid, campo_id: campoId, funcao: k }));
        aviso(`${FUNCOES_COLAB[k].nome} definida.${faltou.length ? ' Algumas permissões desta função não foram liberadas para você, então ficaram de fora.' : ''}`, !!faltou.length);
        await equipeDoCampo(campoId, minhas);
      } catch (e) { falha(e); }
    }));
    $('#eq-editor').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  $$('[data-eq-editar]').forEach((b) => b.addEventListener('click', () => { const p = pessoas.get(b.dataset.eqEditar); abrir(p.id, p.nome || p.email); }));
  $('#eq-add').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const [u] = await q(sb.rpc('buscar_usuario_por_email', { p_email: $('#eq-email').value }));
      if (!u) return aviso('Nenhum cadastro com este e-mail. A pessoa precisa criar a conta no site primeiro.', true);
      if (u.id === user.id) return aviso('Você não altera as suas próprias permissões.', true);
      abrir(u.id, u.nome || u.email);
    } catch (e) { falha(e); }
  });
}

/* ---------------- Endereços com nome ---------------- */
const naoEncontrada = () => { app.innerHTML = '<div class="caixa"><h2>Página não encontrada</h2><p class="vazio">O endereço pode ter mudado ou o jogo já saiu da agenda.</p><a class="btn sec" href="/">Voltar ao início</a></div>'; };
async function campoPorNome(s) {
  const c = await q(sb.from('campos').select('id').eq('slug', s).maybeSingle());
  return c ? campo(c.id) : naoEncontrada();
}
async function jogoPorNome(cs, js) {
  const e = await q(sb.from('vitrine_eventos').select('id').eq('campo_slug', cs).eq('slug', js).maybeSingle());
  return e ? evento(e.id) : naoEncontrada();
}

/* ---------------- Rotas ---------------- */

const ID = '([0-9a-f-]{36})';
const rotas = AREA === 'site' ? [
  [/^\/?$/, inicio], [/^\/eventos$/, eventosPagina], [/^\/campos(?:\?(.*))?$/, campos], [/^\/airsoft\/([a-z]{2})(?:\/([a-z0-9-]+))?\/?$/, airsoftLocal], [/^\/pagar\/([0-9a-f-]{36})$/, pagar], [/^\/planos(?:\?(.*))?$/, planosPagina], [/^\/teste-gratis(?:\?(.*))?$/, (...x) => testeGratisPagina(...x)], [/^\/assinar\/([a-z_]+)(?:\?(.*))?$/, checkoutPagina], [/^\/ativar\/([0-9a-f-]{36})$/, ativarPlano], [/^\/guia$/, guiaPagina], [/^\/app$/, baixarApp], [/^\/calculadora(?:\?(.*))?$/, calculadoraPagina], [new RegExp(`^/campo/${ID}$`), campo], [new RegExp(`^/evento/${ID}$`), evento],
  [/^\/entrar$/, entrar], [/^\/cadastro$/, cadastro], [/^\/ingressos$/, ingressos], [/^\/alugueis$/, (...x) => meusAlugueis(...x)], [/^\/alugar$/, (...x) => alugarEscolherCampo(...x)], [new RegExp(`^/alugar/${ID}$`), (...x) => alugarNoCampo(...x)], [/^\/senha$/, senha],
  [/^\/operador$/, operadorComVinculo], [/^\/operadores$/, operadores], [/^\/operador\/([^/]+)$/, perfilOperador], [/^\/comparar\/([^/]+)\/([^/]+)$/, comparar],
  [new RegExp(`^/resultado/${ID}$`), resultadoPublico], [new RegExp(`^/aar/${ID}$`), aar],
  [/^\/hall$/, hallPage], [/^\/lojas$/, (...a) => (VITRINE_LIGADA ? lojas(...a) : lojasEmBreve())], [/^\/beneficios$/, beneficios], [/^\/avisos$/, avisos], [/^\/unidades$/, unidades], [/^\/minha-unidade$/, minhaUnidade], [/^\/dependentes$/, dependentesPagina], [/^\/minha-loja(?:\/([0-9a-f-]{36}))?(?:\?.*)?$/, (...a) => (VITRINE_LIGADA || ehAdmin() || ehLojista ? minhaLoja(...a) : lojasEmBreve())], [/^\/unidade\/nova$/, novaUnidade], [new RegExp(`^/unidade/${ID}$`), unidade], [/^\/convite\/([^/]+)$/, conviteLink],
  [/^\/recuperar$/, recuperar], [/^\/seguranca$/, seguranca], [/^\/termos$/, termos], [/^\/uso$/, termosDeUso], [/^\/privacidade$/, privacidade], [/^\/cancelamento$/, cancelamento],
  // Por último: /nome-do-campo/nome-do-jogo e /nome-do-campo
  [/^\/([a-z0-9-]+)\/([a-z0-9-]+)\/?(?:\?.*)?$/, jogoPorNome], [/^\/([a-z0-9-]+)\/?(?:\?.*)?$/, campoPorNome],
] : [
  [/^\/?$/, painel], [/^\/painel$/, painel], [/^\/entrar$/, entrar], [/^\/senha$/, senha], [/^\/painel\/seguranca$/, seguranca],
  [/^\/recuperar$/, recuperar], [new RegExp(`^/painel/campo/${ID}/financeiro$`), financeiro], [new RegExp(`^/painel/evento/${ID}/financeiro$`), financeiroEvento],
  ...(AREA === 'admin' ? [[/^\/painel\/comandos$/, (...x) => comandosAdmin(...x)], [/^\/painel\/equipes-campos(?:\?.*)?$/, (...x) => equipesCamposAdmin(...x)], [/^\/painel\/operadores$/, (...x) => operadoresAdmin(...x)], [/^\/painel\/unidades$/, (...x) => unidadesAdmin(...x)], [/^\/painel\/lojistas$/, (...x) => lojistasAdmin(...x)], [/^\/painel\/campos$/, (...x) => camposAdmin(...x)], [/^\/painel\/jogos$/, (...x) => jogosAdmin(...x)], [/^\/painel\/recebimentos$/, recebimentos], [/^\/painel\/planos$/, planosAdmin], [/^\/painel\/usuarios(?:\?.*)?$/, (...x) => usuariosAdmin(...x)], [/^\/painel\/usuarios-antigo$/, usuarios], [/^\/painel\/organizacoes$/, organizacoes], [new RegExp(`^/painel/usuario/${ID}(?:\\?.*)?$`), (...x) => fichaUsuarioAdmin(...x)], [new RegExp(`^/painel/usuario/${ID}/permissoes$`), usuarioPermissoes], [/^\/painel\/suporte-time$/, (...x) => timeSuporteAdmin(...x)], [/^\/painel\/suporte$/, (...x) => painelSuporte(...x)], [/^\/painel\/financeiro$/, financeiroGeral], [/^\/painel\/historico$/, historico], [/^\/painel\/moderacao$/, moderacao], [/^\/painel\/gamificacao$/, gamificacao], [/^\/painel\/parceiros$/, parceirosAdmin], [/^\/painel\/metricas$/, metricas], [/^\/painel\/acessos(?:\?(.*))?$/, (...x) => acessosAdmin(...x)], [/^\/painel\/interessados$/, (...x) => interessadosAdmin(...x)], [/^\/painel\/testes$/, (...x) => testesAdmin(...x)], [/^\/painel\/plataforma$/, plataforma], [/^\/painel\/anuncios$/, anuncios], [/^\/painel\/pontos$/, pontosAdmin], [/^\/painel\/backup$/, backupPagina], [/^\/painel\/marketing$/, marketingAdmin], [/^\/painel\/vitrine$/, vitrineAdmin], [/^\/painel\/menores$/, menoresAdmin]] : []),
  [/^\/painel\/chamados$/, chamados],
  [new RegExp(`^/painel/campo/${ID}$`), painelCampo], [new RegExp(`^/painel/evento/${ID}$`), painelEvento], [new RegExp(`^/painel/evento/${ID}/qr$`), leitor], [new RegExp(`^/painel/evento/${ID}/resultados$`), resultadosEvento], [new RegExp(`^/painel/evento/${ID}/jogo$`), jogoAoVivo], [new RegExp(`^/painel/evento/${ID}/transmissao$`), (...x) => (typeof transmissaoFormato === 'function' ? transmissaoFormato(...x) : transmissaoPagina(...x))], [new RegExp(`^/painel/campo/${ID}/aluguel$`), (...x) => lojaAluguel(...x)],
];
let navegacao = 0;
async function rotear() {
  const atual = ++navegacao;
  rotear.carregando = Date.now(); window.PAGINA_ID = null;
  await pararLeitor();
  renderNav();
  if (AREA !== 'site' && user && typeof carregarMenuPainel === 'function' && !MENU_PAINEL) carregarMenuPainel().then(() => renderLateral()).catch(() => {});
  const bruto = hashAtual().slice(1) || ROTA_INICIAL || '/';
  const caminho = typeof separarSecao === 'function' ? separarSecao(bruto) : bruto;
  // Mesma tela de novo (depois de salvar): não pisca "Carregando" e a tela fica onde estava
  const mesmaTela = rotear.ultima === hashAtual(), yAntes = window.scrollY;
  rotear.ultima = hashAtual();
  if (user && perfil?.precisa_trocar_senha && caminho !== '/senha') { location.hash = '#/senha'; return; }
  // Conta com verificação em duas etapas também pede o código na área do jogador/lojista
  if (AREA === 'site' && user) { const nv = await sb.auth.mfa.getAuthenticatorAssuranceLevel(); if (nv.data && nv.data.currentLevel === 'aal1' && nv.data.nextLevel === 'aal2' && await pedirCodigo()) return; }
  if (typeof bloqueioAdminJogador === 'function' && bloqueioAdminJogador(caminho)) return;
  if (AREA !== 'site') {
    if (!user && caminho !== '/recuperar') { if (caminho !== '/entrar') sessionStorage.setItem('voltar', hashAtual() || '#/'); entrar(); return; }
    if (!user) { recuperar(); return; }
    // Conta com verificação em duas etapas: pede o código antes de abrir o painel
    const nivel = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (nivel.data && nivel.data.currentLevel === 'aal1' && nivel.data.nextLevel === 'aal2' && await pedirCodigo()) return;
    if (!autorizado() && caminho !== '/senha') { negadoArea(); return; }
    if (typeof bloqueioSuporte === 'function' && bloqueioSuporte(caminho)) return;
  }
  if (typeof portaApp === 'function' && portaApp(caminho)) return;
  if (user && (AREA === 'equipe' || /^\/minha-loja/.test(caminho)) && typeof bloqueadoPorPagamento === 'function' && await bloqueadoPorPagamento(caminho)) return;
  if (user && AREA === 'equipe' && typeof travaPlano === 'function' && await travaPlano(caminho)) return;
  // Endereço com parâmetros de campanha (?utm_..., ?fbclid...) abre a mesma página
  const semParametros = caminho.split('?')[0] || '/';
  for (const [re, fn] of rotas) {
    const m = caminho.match(re) || (semParametros !== caminho ? semParametros.match(re) : null);
    if (!m) continue;
    if (!mesmaTela) app.innerHTML = '<p class="carregando">Carregando…</p>';
    if (AREA === 'site') tituloPagina('');
    ROTA_FN = fn.name || (String(fn).match(/=>\s*\(?\s*(?:VITRINE_LIGADA[^?]*\?\s*)?([\w$]+)\(/) || [])[1] || '';
    const nomeRota = ROTA_FN;
    for (const [n, nav] of ROTAS_EM_CURSO) if (nav !== atual && n !== nomeRota) ROTAS_VELHAS.add(n);
    ROTAS_VELHAS.delete(nomeRota); ROTAS_EM_CURSO.set(nomeRota, atual);
    const fimRota = () => { if (ROTAS_EM_CURSO.get(nomeRota) === atual) ROTAS_EM_CURSO.delete(nomeRota); else if (nomeRota !== ROTA_FN) ROTAS_VELHAS.delete(nomeRota); };
    try { await fn(...m.slice(1)); fimRota(); if (atual === navegacao && !mesmaTela && typeof registrarAcesso === 'function') registrarAcesso(caminho); if (atual === navegacao) { rotear.carregando = false; if (typeof organizarSecoes === 'function') organizarSecoes(caminho); } }
    catch (err) { fimRota(); if (atual === navegacao) rotear.carregando = false; const rede = typeof ehFalhaDeRede === 'function' && ehFalhaDeRede(err); if (rede) marcarOffline(); if (atual === navegacao) app.innerHTML = `<div class="caixa"><h2>${rede ? 'Sem conexão com o servidor' : 'Não foi possível carregar'}</h2><p>${rede ? 'Esta tela precisa de internet. A portaria e o jogo ao vivo funcionam offline depois de abertos uma vez com conexão.' : esc(err.message || 'Erro inesperado.')}</p><a class="btn sec" href="#/">Voltar ao início</a></div>`; }
    window.scrollTo(0, mesmaTela ? yAntes : 0);
    return;
  }
  app.innerHTML = '<div class="caixa"><h2>Página não encontrada</h2><a class="btn sec" href="/">Voltar ao início</a></div>';
}

// Toque rápido entre telas: uma tela antiga que termina de carregar depois não pode apagar a tela nova
const NOMES_ROTA = new Set(rotas.map(([, fn]) => fn.name || (String(fn).match(/=>\s*\(?\s*(?:VITRINE_LIGADA[^?]*\?\s*)?([\w$]+)\(/) || [])[1]).filter(Boolean));
let ROTA_FN = '';
const ROTAS_EM_CURSO = new Map(), ROTAS_VELHAS = new Set(); // telas que ainda carregam de navegações antigas
(() => {
  const d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  if (!d?.set) return;
  Object.defineProperty(app, 'innerHTML', { configurable: true, get() { return d.get.call(this); },
    set(v) {
      if (ROTA_FN) {
        const pilha = new Error().stack || '';
        const nomes = [...pilha.matchAll(/(?:at (?:async )?([\w$]+)[ (]|^([\w$]+)@)/gm)].map((x) => x[1] || x[2]);
        if (nomes.some((n) => ROTAS_VELHAS.has(n)) && !nomes.includes(ROTA_FN)) return; // tela antiga: ignora
      }
      d.set.call(this, v);
    } });
})();
window.addEventListener('hashchange', () => {
  // Link antigo ou trecho do sistema que ainda usa "#/...": vira endereço limpo antes de abrir a tela
  if (URL_LIMPA && /^#\//.test(location.hash)) history.replaceState(null, '', location.hash.slice(1));
  rotear();
});
if (URL_LIMPA) window.addEventListener('popstate', () => rotear());
// Links da tela sem "#": ao passar o mouse, copiar ou abrir em nova aba já aparece o endereço limpo
if (URL_LIMPA) {
  const limpa = (a) => { if (!a.closest('#secoes')) a.setAttribute('href', a.getAttribute('href').slice(1) || '/'); };
  const limpar = (raiz) => raiz.querySelectorAll?.('a[href^="#/"]').forEach(limpa);
  new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType !== 1) return; if (n.matches('a[href^="#/"]')) limpa(n); limpar(n); })))
    .observe(document.body, { childList: true, subtree: true });
  limpar(document);
}
if (URL_LIMPA && /^#\//.test(location.hash)) history.replaceState(null, '', location.hash.slice(1));
if (URL_LIMPA && /[?&]app=/.test(location.search)) { const p = new URLSearchParams(location.search); p.delete('app'); history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '') + location.hash); }
renderRodape();
carregarMarketing().then(() => { if (temMarketing(MKT.config) && AREA === 'site') { $('.rodape nav')?.insertAdjacentHTML('beforeend', '<a href="#/privacidade" id="pref-cookies">Preferências de cookies</a>'); $('#pref-cookies')?.addEventListener('click', () => setTimeout(avisoConsentimento, 50)); } }).catch(() => {});
if (AREA === 'site') carregarPrecos(); // já sai junto com a sessão
carregarSessao().then(() => { if (RECUPERANDO && user) location.hash = '#/senha'; else rotear(); });
