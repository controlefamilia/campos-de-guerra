/* Campo de Batalha — site de ingressos de airsoft. Dados e login: Supabase. */
const SUPABASE_URL = 'https://cfofwpyaeotdecbractt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_7olMdbsGSBSAIsUQtuCh0A_gulMQ6H1'; // chave pública; o acesso é controlado pelas regras do banco
const RECUPERANDO = /type=recovery/.test(location.hash); // voltou do link de "esqueci minha senha"
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const MODALIDADES = ['SAR', 'Pré-SAR', 'MilSim', 'CQB', 'Skirmish', 'Speedsoft', 'Treino', 'Outro'];
const STATUS_EVENTO = { rascunho: 'Rascunho', publicado: 'Publicado', encerrado: 'Encerrado', cancelado: 'Cancelado' };
const STATUS_INGRESSO = {
  aguardando_pagamento: ['Aguardando pagamento', 'alerta'], pago: ['Pago', 'ok'],
  utilizado: ['Utilizado', 'cinza'], cancelado: ['Cancelado', 'vermelho'],
};
const PAPEIS = { cliente: 'Cliente', gerente: 'Gerente', admin: 'Admin Master' };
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
const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (d) => new Date(d).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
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
const falha = (e) => aviso(e?.message || 'Algo deu errado. Tente de novo.', true);
// Executa uma chamada ao Supabase e lança o erro, se houver
async function q(promessa) { const { data, error } = await promessa; if (error) throw error; return data; }
const ir = (hash) => { if (location.hash === hash) rotear(); else location.hash = hash; };

async function carregarSessao() {
  const { data: { session } } = await sb.auth.getSession();
  user = session?.user || null; perfil = null; ehColaborador = false; ehFinanceiro = false;
  if (user) {
    perfil = await q(sb.from('profiles').select('*').eq('id', user.id).maybeSingle()).catch(() => null);
    const col = await q(sb.from('evento_colaboradores').select('evento_id').eq('user_id', user.id).limit(1)).catch(() => []);
    const pm = await q(sb.from('permissoes').select('campo_id').eq('user_id', user.id).limit(1)).catch(() => []);
    ehColaborador = col.length > 0 || pm.length > 0;
    const fin = await q(sb.from('financeiro_permissoes').select('campo_id').eq('user_id', user.id).limit(1)).catch(() => []);
    ehFinanceiro = fin.length > 0;
  }
  renderNav();
}

function renderNav() {
  const h = location.hash || '#/';
  const link = (href, txt) => `<a href="${href}"${h === href ? ' class="ativo" aria-current="page"' : ''}>${txt}</a>`;
  // Quem é da equipe ou Admin Master também é jogador: alterna entre as áreas sem trocar de login
  const areaEquipe = !user ? null : ehAdmin() ? ['admin/', 'Admin Master'] : (perfil?.papel === 'gerente' || ehColaborador || ehFinanceiro) ? ['equipe/', 'Equipe'] : null;
  let html;
  if (AREA === 'site') {
    html = link('#/', 'Eventos') + link('#/campos', 'Campos');
    if (user) {
      const nome = (perfil?.nome || user.email || 'Conta').trim().split(' ')[0];
      html += link('#/ingressos', 'Meus ingressos') + link('#/senha', 'Senha') + '<button type="button" id="sair">Sair</button>'
        + `<a class="eu" href="${areaEquipe ? areaEquipe[0] : '#/ingressos'}" title="${areaEquipe ? 'Voltar para a área ' + areaEquipe[1] : 'Meus ingressos'}"><i aria-hidden="true">${esc(nome[0].toUpperCase())}</i><span>${esc(nome)}${areaEquipe ? `<small>voltar para ${areaEquipe[1]}</small>` : ''}</span></a>`;
    } else html += '<a class="btn mini" href="#/entrar">Login</a>';
  } else {
    html = `<span class="chip">${AREA === 'admin' ? 'Admin Master' : 'Equipe'}</span>`;
    if (user) html += link('#/', 'Painel') + link('#/painel/seguranca', 'Segurança') + link('#/senha', 'Senha') + '<button type="button" id="sair">Sair</button><a class="btn mini" href="../">Ver como jogador</a>';
    else html += '<a href="../">Ver site</a>';
  }
  $('#nav').innerHTML = html;
  $('#sair')?.addEventListener('click', async () => { await sb.auth.signOut(); await carregarSessao(); ir('#/'); });
}
const autorizado = () => AREA === 'site' || (AREA === 'admin' ? ehAdmin() : perfil?.papel === 'gerente' || ((ehColaborador || ehFinanceiro) && !ehAdmin()));
function negadoArea() {
  app.innerHTML = `<div class="caixa estreita"><h2>Acesso restrito</h2>
    <p>${AREA === 'admin' ? 'Esta área é só para o Admin Master.' : 'Esta área é para gerentes e colaboradores.'}</p>
    ${AREA === 'equipe' && ehAdmin() ? '<a class="btn" href="../admin/">Ir para a área do Admin Master</a>' : ''}
    <a class="btn sec" href="../">Ir para o site</a></div>`;
}

function exigirLogin() {
  if (user) return true;
  sessionStorage.setItem('voltar', location.hash);
  ir('#/entrar');
  return false;
}
const negado = (txt = 'Você não tem acesso a esta área.') => { app.innerHTML = `<div class="caixa"><h2>Acesso restrito</h2><p>${esc(txt)}</p><a class="btn sec" href="#/">Voltar ao início</a></div>`; };

/* ---------------- Páginas públicas ---------------- */

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
const localTxt = (cidade, uf) => (cidade ? (uf && !cidade.includes(uf) ? `${cidade} - ${uf}` : cidade) : (uf || ''));
const NOMES_MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function cartaoEvento(e) {
  const esgotado = e.vagas_restantes <= 0;
  const capa = e.banner_path || e.campo_banner_path;
  return `<a class="cartao" href="#/evento/${e.id}">
    ${capa ? `<img class="capa" src="${esc(urlMidia(capa))}" alt="" loading="lazy">` : ''}
    <span class="chip">${esc(e.modalidade)}</span>
    <h3>${esc(e.titulo)}</h3>
    <div class="meta"><span>${esc(e.campo_nome)}${localTxt(e.campo_cidade, e.campo_uf) ? ' · ' + esc(localTxt(e.campo_cidade, e.campo_uf)) : ''}</span><span>${dataBR(e.data_inicio)}</span></div>
    <div class="linha"><span class="preco">${brl(e.preco_centavos)}</span>
    <span class="chip ${esgotado ? 'vermelho' : 'cinza'}">${esgotado ? 'Esgotado' : `${e.vagas_restantes} de ${e.vagas} vagas`}</span></div>
  </a>`;
}
const cartaoCampo = (c) => `<a class="cartao" href="#/campo/${c.id}">
  ${c.banner_path ? `<img class="capa" src="${esc(urlMidia(c.banner_path))}" alt="" loading="lazy">` : ''}
  <h3>${esc(c.nome)}</h3><div class="meta"><span>${esc(localTxt(c.cidade, c.uf))}</span>${c.modalidades ? `<span>${esc(c.modalidades)}</span>` : ''}</div>
  <p>${esc((c.descricao || '').slice(0, 140))}</p></a>`;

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

async function home() {
  const [eventos, listaCampos] = await Promise.all([
    q(sb.from('vitrine_eventos').select('*').eq('status', 'publicado').gte('data_inicio', new Date().toISOString()).order('data_inicio')),
    q(sb.from('campos').select('*').eq('ativo', true).order('nome')),
  ]);
  const favs = user ? (await q(sb.from('favoritos').select('campo_id').eq('user_id', user.id))).map((f) => f.campo_id) : [];
  const favoritos = listaCampos.filter((c) => favs.includes(c.id));
  const modalidades = [...new Set(eventos.map((e) => e.modalidade))].sort();
  const ufs = [...new Set(listaCampos.map((c) => c.uf).filter(Boolean))].sort();
  app.innerHTML = `
    <section class="hero">
      <img src="${RAIZ}assets/logo.png?v=2" alt="Campo de Batalha" width="512" height="520">
      <div class="hero-texto">
        <h1>A plataforma do <em>airsoft</em> brasileiro</h1>
        <p class="sub">Encontre campos, garanta sua vaga nos eventos e entre com o QR Code na portaria.</p>
        <div class="acoes"><a class="btn" href="#busca-eventos" id="cta-eventos">Explorar eventos</a><a class="btn sec" href="#/campos">Conhecer campos</a>${user ? '' : '<a class="btn sec" href="#/cadastro">Criar perfil</a>'}</div>
      </div>
    </section>
    <div class="caixa" id="busca-eventos"><h2>Buscar eventos</h2>
      <div class="campos-form">
        <label>Campo, evento ou cidade<input type="search" id="b-texto" placeholder="Ex.: Chernobyl, CQB, Uberlândia"></label>
        <label>Estado<select id="b-uf"><option value="">Todos</option>${opcoes(ufs)}</select></label>
        <label>Modalidade<select id="b-mod"><option value="">Todas</option>${opcoes(modalidades)}</select></label>
        <label>A partir de<input type="date" id="b-data"></label>
        <label>Preço até (R$)<input type="number" id="b-preco" min="0" step="1"></label>
      </div>
      <div class="linha"><label class="inline"><input type="checkbox" id="b-vagas"> Só eventos com vagas</label><button class="btn sec mini" type="button" id="b-limpar">Limpar busca</button></div>
    </div>
    <div class="linha"><h2>Próximos eventos</h2><span class="vazio" id="b-total"></span></div>
    <div id="b-resultado"></div>
    ${favoritos.length ? `<h2>Seus campos favoritos</h2><div class="grade">${favoritos.map(cartaoCampo).join('')}</div>` : ''}
    <div class="linha"><h2>Campos</h2><a class="btn sec mini" href="#/campos">Ver todos</a></div>
    ${listaCampos.length ? `<div class="grade">${listaCampos.slice(0, 6).map(cartaoCampo).join('')}</div>` : '<p class="vazio">Nenhum campo cadastrado ainda.</p>'}`;
  const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filtrar = () => {
    const t = sem($('#b-texto').value.trim()), uf = $('#b-uf').value, mod = $('#b-mod').value, data = $('#b-data').value, preco = parseFloat($('#b-preco').value), vagas = $('#b-vagas').checked;
    const r = eventos.filter((e) => (!t || sem([e.titulo, e.campo_nome, e.campo_cidade, e.modalidade].join(' ')).includes(t)) && (!uf || e.campo_uf === uf) && (!mod || e.modalidade === mod)
      && (!data || paraInput(e.data_inicio).slice(0, 10) >= data) && (!(preco >= 0) || e.preco_centavos <= preco * 100) && (!vagas || e.vagas_restantes > 0));
    $('#b-total').textContent = `${r.length} de ${eventos.length} evento${eventos.length === 1 ? '' : 's'}`;
    $('#b-resultado').innerHTML = r.length ? `<div class="grade">${r.map(cartaoEvento).join('')}</div>`
      : `<p class="vazio">${eventos.length ? 'Nenhum evento com estes filtros. Tente limpar a busca.' : 'Nenhum evento aberto no momento.'}</p>`;
  };
  ['#b-texto', '#b-uf', '#b-mod', '#b-data', '#b-preco', '#b-vagas'].forEach((s) => $(s).addEventListener('input', filtrar));
  $('#b-limpar').addEventListener('click', () => { ['#b-texto', '#b-uf', '#b-mod', '#b-data', '#b-preco'].forEach((s) => { $(s).value = ''; }); $('#b-vagas').checked = false; filtrar(); });
  $('#cta-eventos').addEventListener('click', (ev) => { ev.preventDefault(); $('#busca-eventos').scrollIntoView({ behavior: 'smooth' }); $('#b-texto').focus({ preventScroll: true }); });
  filtrar();
}

async function campos() {
  const lista = await q(sb.from('campos').select('*').eq('ativo', true).order('nome'));
  const ufs = [...new Set(lista.map((c) => c.uf).filter(Boolean))].sort();
  app.innerHTML = `<h1>Campos</h1>
    <div class="campos-form"><label>Nome ou cidade<input type="search" id="bc-texto"></label><label>Estado<select id="bc-uf"><option value="">Todos</option>${opcoes(ufs)}</select></label></div>
    <div id="bc-resultado"></div>`;
  const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filtrar = () => {
    const t = sem($('#bc-texto').value.trim()), uf = $('#bc-uf').value;
    const r = lista.filter((c) => (!t || sem(c.nome + ' ' + (c.cidade || '')).includes(t)) && (!uf || c.uf === uf));
    $('#bc-resultado').innerHTML = r.length ? `<div class="grade">${r.map(cartaoCampo).join('')}</div>` : '<p class="vazio">Nenhum campo encontrado.</p>';
  };
  $('#bc-texto').addEventListener('input', filtrar); $('#bc-uf').addEventListener('input', filtrar); filtrar();
}

async function campo(id) {
  const c = await q(sb.from('campos').select('*').eq('id', id).maybeSingle());
  if (!c) return negado('Campo não encontrado.');
  const todos = await q(sb.from('vitrine_eventos').select('*').eq('campo_id', id).in('status', ['publicado', 'encerrado']).order('data_inicio'));
  const fotos = await q(sb.from('campo_fotos').select('path').eq('campo_id', id).order('created_at'));
  const agora = new Date();
  const futuros = todos.filter((e) => e.status === 'publicado' && new Date(e.data_inicio) > agora);
  const passados = todos.filter((e) => new Date(e.data_inicio) <= agora).reverse();
  const texto = (rot, v) => (v ? `<h3>${rot}</h3><p class="regras">${esc(v)}</p>` : '');
  app.innerHTML = `<a class="voltar" href="#/campos">← Todos os campos</a>
    ${c.banner_path ? `<img class="capa-campo" src="${esc(urlMidia(c.banner_path))}" alt="Foto do campo ${esc(c.nome)}">` : ''}
    <div class="linha"><div class="titulo-campo">${c.logo_path ? `<img src="${esc(urlMidia(c.logo_path))}" alt="">` : ''}<div><h1>${esc(c.nome)}</h1><p class="sub">${esc(localTxt(c.cidade, c.uf))}</p></div></div>
      <div class="acoes"><button class="btn sec mini" type="button" id="favoritar" hidden></button>${c.video_url ? `<a class="btn sec mini" href="${esc(c.video_url)}" target="_blank" rel="noopener">Assistir ao vídeo do campo</a>` : ''}<button class="btn sec mini" type="button" id="compartilhar">Copiar link do campo</button></div></div>
    ${c.modalidades ? `<div class="acoes">${c.modalidades.split(',').map((m) => m.trim()).filter(Boolean).map((m) => `<span class="chip">${esc(m)}</span>`).join('')}</div>` : ''}
    <div class="duas">
      <div class="caixa"><h2>Sobre o campo</h2>${c.descricao ? `<p class="regras">${esc(c.descricao)}</p>` : '<p class="vazio">O campo ainda não publicou a descrição.</p>'}
        ${texto('Estrutura', c.estrutura)}${texto('Contato oficial', c.contato)}</div>
      <div class="caixa"><h2>Localização e acesso</h2>
        ${c.endereco ? `<p>${esc(c.endereco)}${c.cep ? ' · CEP ' + esc(c.cep) : ''}<br>${esc(localTxt(c.cidade, c.uf))}</p>` : '<p class="vazio">Endereço ainda não cadastrado.</p>'}
        ${blocoMapa(c)}${texto('Como chegar', c.como_chegar)}</div>
    </div>
    ${fotos.length ? `<div class="caixa"><h2>Fotos do campo</h2><div class="galeria">${fotos.map((f) => `<a href="${esc(urlMidia(f.path))}" target="_blank" rel="noopener"><img src="${esc(urlMidia(f.path))}" alt="Foto do campo" loading="lazy"></a>`).join('')}</div></div>` : ''}
    <div class="caixa"><div class="linha"><h2>Calendário de eventos</h2>
      <div class="acoes"><button class="btn sec mini" type="button" id="cal-ant" aria-label="Mês anterior">‹</button><b id="cal-titulo"></b><button class="btn sec mini" type="button" id="cal-prox" aria-label="Próximo mês">›</button></div></div>
      <div class="duas"><div id="cal"></div><div id="cal-lista"></div></div></div>
    <h2>Próximos eventos</h2>
    ${futuros.length ? `<div class="grade">${futuros.map(cartaoEvento).join('')}</div>` : '<p class="vazio">Nenhum evento aberto neste campo.</p>'}
    <div class="caixa" id="social-campo"></div>
    <div class="caixa"><h2>Eventos anteriores</h2>
      ${passados.length ? `<div class="tabela-box"><table><tbody>${passados.map((e) => `<tr><td>${dataBR(e.data_inicio)}</td><td><a href="#/evento/${e.id}">${esc(e.titulo)}</a></td><td>${esc(e.modalidade)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Ainda não há eventos realizados neste campo.</p>'}</div>`;
  $('#compartilhar').addEventListener('click', async () => { try { await navigator.clipboard.writeText(location.href); aviso('Link copiado.'); } catch { aviso('Copie o endereço na barra do navegador.', true); } });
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
    $('#cal-lista').innerHTML = lista.length ? lista.map((e) => `<a class="cartao compacto" href="#/evento/${e.id}"><div class="linha"><h3>${esc(e.titulo)}</h3><span class="chip">${esc(e.modalidade)}</span></div>
      <div class="meta"><span>${dataBR(e.data_inicio)} · ${brl(e.preco_centavos)}</span></div></a>`).join('') : '<p class="vazio">Nenhum evento neste mês.</p>';
    $$('#cal [data-dia]').forEach((b) => b.addEventListener('click', () => desenharCal(+b.dataset.dia === diaSel ? null : +b.dataset.dia)));
  };
  $('#cal-ant').addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() - 1, 1); desenharCal(); });
  $('#cal-prox').addEventListener('click', () => { ref = new Date(ref.getFullYear(), ref.getMonth() + 1, 1); desenharCal(); });
  desenharCal();
  socialDoCampo(c).catch(() => {});
}

function baixarIcs(e) {
  const f = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const limpa = (t) => String(t || '').replace(/[,;\\]/g, (m) => '\\' + m).replace(/\n/g, ' ');
  const fim = e.data_fim || new Date(new Date(e.data_inicio).getTime() + 4 * 3600e3);
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Campo de Batalha//PT-BR', 'BEGIN:VEVENT', `UID:${e.id}@campodebatalha`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(e.data_inicio)}`, `DTEND:${f(fim)}`,
    `SUMMARY:${limpa(e.titulo)}`, `LOCATION:${limpa([e.campo_nome, e.campo_endereco, localTxt(e.campo_cidade, e.campo_uf)].filter(Boolean).join(' - '))}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'evento-campo-de-batalha.ics';
  document.body.appendChild(a); a.click(); a.remove();
}

async function evento(id) {
  const e = await q(sb.from('vitrine_eventos').select('*').eq('id', id).maybeSingle());
  if (!e) return negado('Evento não encontrado.');
  const passou = new Date(e.data_inicio) <= new Date();
  const aberto = e.status === 'publicado' && !passou && e.vagas_restantes > 0;
  let compra;
  if (passou || e.status === 'encerrado') compra = '<p><span class="chip cinza">Evento encerrado</span> Este evento já aconteceu e fica aqui como histórico.</p>';
  else if (!aberto) compra = `<p><span class="chip vermelho">${e.vagas_restantes <= 0 ? 'Vagas esgotadas' : 'Vendas encerradas'}</span></p>`;
  else if (!user) compra = '<p>Entre na sua conta para garantir a vaga.</p><button class="btn" id="entrar-comprar" type="button">Entrar para comprar</button>';
  else compra = `<form id="comprar">
      <label class="inline"><input type="radio" name="forma" value="pix" id="forma-pix" checked> Pix (pague agora, o organizador confirma)</label>
      <label class="inline"><input type="radio" name="forma" value="dinheiro" id="forma-dinheiro"> Dinheiro (pague na portaria)</label>
      <label class="inline"><input type="checkbox" id="aceite-compra" required> <span>Li e aceito o <a href="#/termos" target="_blank">termo de responsabilidade</a> e a <a href="#/cancelamento" target="_blank">política de cancelamento</a></span></label>
      <button class="btn grande" type="submit">Garantir minha vaga</button>
    </form>`;
  const bloco = (rot, v) => (v ? `<div class="caixa"><h2>${rot}</h2><p class="regras">${esc(v)}</p></div>` : '');
  app.innerHTML = `<a class="voltar" href="#/campo/${e.campo_id}">← ${esc(e.campo_nome)}</a>
    ${e.banner_path || e.campo_banner_path ? `<img class="capa-campo" src="${esc(urlMidia(e.banner_path || e.campo_banner_path))}" alt="">` : ''}
    <span class="chip">${esc(e.modalidade)}</span>
    <h1>${esc(e.titulo)}</h1>
    <div class="meta"><span><a href="#/campo/${e.campo_id}">${esc(e.campo_nome)}</a>${localTxt(e.campo_cidade, e.campo_uf) ? ' · ' + esc(localTxt(e.campo_cidade, e.campo_uf)) : ''}</span>
      <span>Início: ${dataBR(e.data_inicio)}${e.data_fim ? ' · Término: ' + dataBR(e.data_fim) : ''}</span></div>
    <div class="duas">
      <div class="caixa"><div class="linha"><span class="preco">${brl(e.preco_centavos)}</span><span class="chip cinza">${Math.max(e.vagas_restantes, 0)} de ${e.vagas} vagas</span></div>${compra}</div>
      <div class="caixa"><h2>Como chegar</h2>${e.campo_endereco ? `<p>${esc(e.campo_endereco)}</p>` : ''}
        ${blocoMapa({ latitude: e.campo_latitude, longitude: e.campo_longitude, endereco: e.campo_endereco, cidade: e.campo_cidade, uf: e.campo_uf })}
        ${passou ? '' : '<button class="btn sec mini" type="button" id="ics">Adicionar ao meu calendário</button>'}</div>
    </div>
    ${bloco('Sobre o jogo', e.descricao)}${bloco('Briefing', e.briefing)}${bloco('Regras', e.regras)}${bloco('Checklist de equipamentos', e.checklist)}`;
  $('#ics')?.addEventListener('click', () => baixarIcs(e));
  $('#entrar-comprar')?.addEventListener('click', exigirLogin);
  $('#comprar')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const botao = $('button', ev.target); botao.disabled = true;
    try {
      await q(sb.rpc('comprar_ingresso', { p_evento: id, p_forma: $('input[name=forma]:checked').value }));
      aviso('Vaga reservada. Veja o pagamento e o QR Code em Meus ingressos.');
      ir('#/ingressos');
    } catch (err) { falha(err); botao.disabled = false; }
  });
}

/* ---------------- Conta ---------------- */

function entrar() {
  if (user) return ir('#/');
  app.innerHTML = `<div class="caixa estreita"><h1>${AREA === 'site' ? 'Entrar' : AREA === 'admin' ? 'Admin Master' : 'Área da equipe'}</h1>
    <form id="f"><label>E-mail<input type="email" id="email" required autocomplete="email"></label>
    <label>Senha<input type="password" id="senha" required autocomplete="current-password"></label>
    <button class="btn" type="submit">Entrar</button></form>
    <p><a href="#/recuperar">Esqueci minha senha</a></p>
    ${AREA === 'site' ? '<p>Ainda não tem conta? <a href="#/cadastro">Cadastre-se</a></p>' : '<p class="vazio">Acesso só para logins liberados pelo organizador.</p>'}</div>`;
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#senha').value });
    if (error) return aviso(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message === 'Email not confirmed' ? 'Confirme seu e-mail pelo link que enviamos antes de entrar.' : error.message, true);
    await carregarSessao();
    const voltar = sessionStorage.getItem('voltar'); sessionStorage.removeItem('voltar');
    ir(voltar || '#/');
  });
}

function cadastro() {
  if (user) return ir('#/');
  app.innerHTML = `<div class="caixa estreita"><h1>Criar conta</h1>
    <form id="f"><label>Nome completo<input id="nome" required autocomplete="name"></label>
    <label>Telefone (WhatsApp)<input type="tel" id="telefone" required autocomplete="tel" placeholder="(34) 90000-0000"></label>
    <label>E-mail<input type="email" id="email" required autocomplete="email"></label>
    <label>Senha (mínimo 8 caracteres)<input type="password" id="senha" required minlength="8" autocomplete="new-password"></label>
    <label>Data de nascimento (é preciso ter 18 anos ou mais; ingresso de menor é comprado pelo responsável)<input type="date" id="nascimento" required autocomplete="bday"></label>
    <label class="inline"><input type="checkbox" id="aceite" required> <span>Li e aceito o <a href="#/termos" target="_blank">termo de responsabilidade</a>, os <a href="#/uso" target="_blank">termos de uso</a> e a <a href="#/privacidade" target="_blank">política de privacidade</a></span></label>
    <button class="btn" type="submit">Criar conta</button></form>
    <p>Já tem conta? <a href="#/entrar">Entrar</a></p></div>`;
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nasc = $('#nascimento').value;
    const limite = new Date(); limite.setFullYear(limite.getFullYear() - 18);
    if (!nasc || new Date(nasc + 'T00:00:00') > limite) return aviso('É preciso ter 18 anos ou mais para criar conta.', true);
    const { data, error } = await sb.auth.signUp({
      email: $('#email').value.trim(), password: $('#senha').value,
      options: { data: { nome: $('#nome').value.trim(), telefone: $('#telefone').value.trim(), aceite_termos: 'true', data_nascimento: nasc } },
    });
    if (error) return aviso(/already registered/i.test(error.message) ? 'Já existe uma conta com este e-mail. Use "Esqueci minha senha" no login.' : error.message, true);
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
    aviso('Senha alterada.'); ir('#/');
  });
}

async function ingressos() {
  if (!exigirLogin()) return;
  const lista = await q(sb.from('ingressos').select('*, evento:eventos(titulo, data_inicio, modalidade, campo:campos(nome, endereco, pix_chave, pix_favorecido))').eq('cliente_id', user.id).order('created_at', { ascending: false }));
  app.innerHTML = `<h1>Meus ingressos</h1>
    ${lista.length ? lista.map((i) => {
      const c = i.evento.campo;
      const expirada = i.status === 'aguardando_pagamento' && i.expira_em && new Date(i.expira_em) < new Date();
      const mostraQr = i.status === 'pago' || i.status === 'aguardando_pagamento' || i.status === 'utilizado';
      let pagamento = '';
      if (i.status === 'aguardando_pagamento' && i.forma_pagamento === 'pix') {
        pagamento = c.pix_chave
          ? `<div class="pix"><b>Pague ${brl(i.valor_centavos)} via Pix</b><span>Chave: <code>${esc(c.pix_chave)}</code></span>
             ${c.pix_favorecido ? `<span>Favorecido: ${esc(c.pix_favorecido)}</span>` : ''}
             <button class="btn sec mini" type="button" data-copiar="${esc(c.pix_chave)}">Copiar chave Pix</button>
             <span>${expirada ? 'O prazo desta reserva venceu e a vaga pode ter sido liberada. Fale com o organizador ou faça uma nova reserva.' : i.expira_em ? 'Pague até ' + dataBR(i.expira_em) + ' para manter a vaga.' : ''}</span>
             <label>${i.comprovante_path ? 'Comprovante enviado. Para trocar, envie outro:' : 'Envie o comprovante do Pix (foto ou PDF, até 5 MB)'}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-comprovante="${i.id}"></label>
             <span>O ingresso é liberado quando o organizador confirmar o pagamento.</span></div>`
          : '<div class="pix">O organizador ainda não cadastrou a chave Pix deste campo. Fale com ele para combinar o pagamento.</div>';
      } else if (i.status === 'aguardando_pagamento') {
        pagamento = `<div class="pix">Leve ${brl(i.valor_centavos)} em dinheiro e pague na portaria, mostrando este QR Code.</div>`;
      }
      return `<div class="caixa ingresso">
        ${mostraQr ? `<div class="qr" data-qr="${i.codigo}" role="img" aria-label="QR Code do ingresso"></div>` : ''}
        <div class="ingresso-info">
          ${expirada ? '<span class="chip vermelho">Reserva expirada</span>' : chipStatus(i.status)}
          <h3>${esc(i.evento.titulo)}</h3>
          <div class="meta"><span>${esc(c.nome)}${c.endereco ? ' · ' + esc(c.endereco) : ''}</span><span>${dataBR(i.evento.data_inicio)}</span>
          <span>${brl(i.valor_centavos)} · ${i.forma_pagamento === 'pix' ? 'Pix' : 'Dinheiro'}</span></div>
          ${i.status === 'cancelado' && i.cancelado_motivo ? `<p class="vazio">Motivo: ${esc(i.cancelado_motivo)}</p>` : ''}
          ${pagamento}
          ${i.status === 'aguardando_pagamento' ? `<button class="btn sec mini" type="button" data-cancelar="${i.id}">Cancelar reserva</button>` : ''}
        </div></div>`;
    }).join('') : '<p class="vazio">Você ainda não tem ingressos.</p><a class="btn" href="#/">Ver eventos</a>'}`;
  $$('[data-qr]').forEach((el) => { const qr = qrcode(0, 'M'); qr.addData(el.dataset.qr); qr.make(); el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); });
  $$('[data-copiar]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copiar); aviso('Chave Pix copiada.'); } catch { aviso('Não foi possível copiar. Selecione a chave e copie manualmente.', true); }
  }));
  $$('[data-comprovante]').forEach((inp) => inp.addEventListener('change', async () => {
    const f = inp.files[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return aviso('Arquivo maior que 5 MB. Envie uma foto menor.', true);
    const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const caminho = `${user.id}/${inp.dataset.comprovante}-${Date.now()}.${ext}`;
    try {
      const { error } = await sb.storage.from('comprovantes').upload(caminho, f, { contentType: f.type });
      if (error) throw error;
      await q(sb.rpc('anexar_comprovante', { p_ingresso: inp.dataset.comprovante, p_path: caminho }));
      aviso('Comprovante enviado.'); rotear();
    } catch (e) { falha(e); }
  }));
  $$('[data-cancelar]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Toque de novo para cancelar'; return; }
    try { await q(sb.rpc('cancelar_ingresso', { p_ingresso: b.dataset.cancelar })); aviso('Reserva cancelada.'); rotear(); } catch (e) { falha(e); }
  }));
}

/* ---------------- Painel ---------------- */

async function painel() {
  if (!exigirLogin()) return;
  let html = `<h1>${AREA === 'admin' ? 'Admin Master' : 'Painel da equipe'}</h1>`;
  if (ehAdmin()) {
    const fat = await sb.auth.mfa.listFactors();
    if (!(fat.data?.totp || []).some((f) => f.status === 'verified')) html += '<p><span class="chip alerta">Segurança</span> Sua conta de Admin Master está só com senha. <a href="#/painel/seguranca">Ativar verificação em duas etapas</a></p>';
  }
  const meus = ehAdmin()
    ? await q(sb.from('campos').select('*').order('nome'))
    : [...new Map((await q(sb.from('permissoes').select('campo:campos(*)').eq('user_id', user.id))).filter((r) => r.campo).map((r) => [r.campo.id, r.campo])).values()];
  if (ehAdmin() || meus.length || ehGerente()) {
    html += `<div class="linha"><h2>${ehAdmin() ? 'Todos os campos' : 'Meus campos'}</h2>${ehAdmin() ? '<div class="acoes"><a class="btn sec mini" href="#/painel/organizacoes">Organizações</a><a class="btn sec mini" href="#/painel/financeiro">Financeiro geral</a><a class="btn sec mini" href="#/painel/usuarios">Usuários e papéis</a><a class="btn sec mini" href="#/painel/historico">Histórico de ações</a></div>' : ''}</div>
      ${meus.length ? `<div class="grade">${meus.map((c) => `<a class="cartao" href="#/painel/campo/${c.id}"><h3>${esc(c.nome)}</h3>
        <div class="meta"><span>${!c.aprovado ? 'Aguardando aprovação' : c.ativo ? 'Ativo' : 'Oculto do site'}</span><span>${c.pix_chave ? 'Pix cadastrado' : 'Sem chave Pix'}</span></div></a>`).join('')}</div>` : '<p class="vazio">Nenhum campo liberado para você ainda.</p>'}
      ${ehGerente() ? `<div class="caixa"><h3>Cadastrar novo campo</h3>
      <form id="novo-campo" class="campos-form"><label>Nome do campo<input id="nc-nome" required></label><button class="btn" type="submit">Cadastrar campo</button></form></div>` : ''}`;
  }
  const escalas = await q(sb.from('evento_colaboradores').select('funcao, pode_ler_qr, evento:eventos(id, titulo, data_inicio, campo:campos(nome))').eq('user_id', user.id));
  const visiveis = escalas.filter((x) => x.evento);
  if (visiveis.length) {
    html += `<h2>Eventos em que sou colaborador</h2><div class="grade">${visiveis.map((x) => `<a class="cartao" href="#/painel/evento/${x.evento.id}">
      <span class="chip">${esc(x.funcao)}</span><h3>${esc(x.evento.titulo)}</h3>
      <div class="meta"><span>${esc(x.evento.campo?.nome || '')}</span><span>${dataBR(x.evento.data_inicio)}</span>
      <span>${x.pode_ler_qr ? 'Leitura de QR Code liberada' : 'Sem leitura de QR Code'}</span></div></a>`).join('')}</div>`;
  }
  const liberados = (await q(sb.from('financeiro_permissoes').select('nivel, campo:campos(id, nome)').eq('user_id', user.id))).filter((x) => x.campo);
  if (liberados.length) {
    html += `<h2>Financeiro liberado para você</h2><div class="grade">${liberados.map((x) => `<a class="cartao" href="#/painel/campo/${x.campo.id}/financeiro">
      <span class="chip">${x.nivel === 'editar' ? 'Ver e lançar' : 'Só ver'}</span><h3>${esc(x.campo.nome)}</h3><div class="meta"><span>Financeiro do campo</span></div></a>`).join('')}</div>`;
  }
  app.innerHTML = html;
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
  if (!(await q(sb.rpc('gerencia_campo', { p_campo: id })))) return negado('Este campo não está liberado para o seu login.');
  const c = await q(sb.from('campos').select('*').eq('id', id).single());
  const perms = await q(sb.rpc('minhas_permissoes', { p_campo: id }));
  const orgs = ehAdmin() ? await q(sb.from('organizacoes').select('id, nome').order('nome')) : [];
  const eventos = await q(sb.from('vitrine_eventos').select('*').eq('campo_id', id).order('data_inicio', { ascending: false }));
  let gerentesHtml = '<div class="caixa" data-perm="equipe.gerenciar"><h2>Equipe e permissões</h2><div id="equipe-campo"></div></div>';
  if (false) {
    const gs = await q(sb.from('campo_gerentes').select('user_id, user:profiles(nome, email)').eq('campo_id', id));
    gerentesHtml = `<div class="caixa"><h2>Gerentes deste campo</h2>
      ${gs.length ? `<div class="tabela-box"><table><tbody>${gs.map((g) => `<tr><td>${esc(g.user?.nome || '')}</td><td>${esc(g.user?.email || '')}</td>
        <td><button class="btn sec mini" type="button" data-rm-gerente="${g.user_id}">Remover</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum gerente neste campo.</p>'}
      <form id="add-gerente" class="campos-form"><label>E-mail do gerente (já cadastrado no site)<input type="email" id="ag-email" required></label><button class="btn" type="submit">Liberar campo para este gerente</button></form></div>`;
  }
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>${esc(c.nome)}</h1>
    ${c.aprovado ? '' : '<p><span class="chip alerta">Aguardando aprovação do Admin Master</span> O campo e os eventos dele só aparecem no site depois da aprovação.</p>'}
    ${perms.includes('financeiro.ver') || perms.includes('financeiro.editar') ? `<a class="btn" href="#/painel/campo/${id}/financeiro">Financeiro do campo</a>` : !ehAdmin() ? '' : '<p class="vazio">O financeiro deste campo é controlado pelo gerente e não foi compartilhado com a plataforma.</p>'}
    <div class="caixa"><h2>Eventos</h2>
      ${eventos.length ? `<div class="tabela-box"><table><thead><tr><th>Evento</th><th>Data</th><th>Status</th><th>Vagas</th></tr></thead><tbody>
        ${eventos.map((e) => `<tr><td><a href="#/painel/evento/${e.id}">${esc(e.titulo)}</a></td><td>${dataBR(e.data_inicio)}</td>
        <td>${STATUS_EVENTO[e.status]}</td><td>${e.vagas - e.vagas_restantes} / ${e.vagas}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum evento neste campo.</p>'}
      <h3 data-perm="eventos.gerenciar">Novo evento</h3>
      <form id="novo-evento" data-perm="eventos.gerenciar"><div class="campos-form">
        <label>Título<input id="ne-titulo" required></label>
        <label>Modalidade<select id="ne-mod">${opcoes(MODALIDADES)}</select></label>
        <label>Data e hora<input type="datetime-local" id="ne-data" required></label>
        <label>Preço (R$)<input type="number" id="ne-preco" min="0" step="0.01" required></label>
        <label>Limite de vagas<input type="number" id="ne-vagas" min="1" step="1" required></label>
      </div><button class="btn" type="submit">Criar evento (rascunho)</button></form>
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
        <label>Modalidades (separe por vírgula)<input id="c-mods" value="${esc(c.modalidades || '')}" placeholder="CQB, MilSim, SAR"></label>
        <label>Contato oficial<input id="c-contato" value="${esc(c.contato || '')}"></label>
        <label>Vídeo do campo (link, opcional)<input type="url" id="c-video" value="${esc(c.video_url || '')}" placeholder="https://..."></label>
        <label>Chave Pix para receber<input id="c-pix" value="${esc(c.pix_chave || '')}"></label>
        <label>Nome do favorecido do Pix<input id="c-fav" value="${esc(c.pix_favorecido || '')}"></label>
      </div>
      <label>Descrição<textarea id="c-desc">${esc(c.descricao || '')}</textarea></label>
      <label>Estrutura (estacionamento, banheiros, alimentação, aluguel, área segura)<textarea id="c-estrutura">${esc(c.estrutura || '')}</textarea></label>
      <label>Como chegar e ponto de encontro<textarea id="c-chegar">${esc(c.como_chegar || '')}</textarea></label>
      <p class="vazio">Latitude e longitude são as do portão de entrada. No Google Maps, toque e segure no portão para ver os números. Sem elas, o site não mostra os botões de rota.</p>
      <label class="inline"><input type="checkbox" id="c-ativo"${c.ativo ? ' checked' : ''}> Mostrar este campo no site</label>
      ${ehAdmin() ? `<label class="inline"><input type="checkbox" id="c-aprovado"${c.aprovado ? ' checked' : ''}> Campo aprovado pelo Admin Master</label>
      <label>Organização (cliente da plataforma)<select id="c-org"><option value="">Sem organização</option>${orgs.map((o) => `<option value="${o.id}"${o.id === c.organizacao_id ? ' selected' : ''}>${esc(o.nome)}</option>`).join('')}</select></label>` : ''}
      <button class="btn" type="submit">Salvar dados do campo</button></form>
    </div>${gerentesHtml}`;
  $$('[data-perm]').forEach((el) => { if (!perms.includes(el.dataset.perm)) el.remove(); });
  if (perms.includes('equipe.gerenciar')) equipeDoCampo(id, perms);
  if (perms.includes('campo.editar')) imagensDoCampo(c);
  $('#novo-evento')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const e = await q(sb.from('eventos').insert({
        campo_id: id, titulo: $('#ne-titulo').value.trim(), modalidade: $('#ne-mod').value,
        data_inicio: new Date($('#ne-data').value).toISOString(),
        preco_centavos: Math.round(parseFloat($('#ne-preco').value) * 100), vagas: parseInt($('#ne-vagas').value, 10), created_by: user.id,
      }).select().single());
      aviso('Evento criado como rascunho. Complete as regras e publique.'); ir('#/painel/evento/' + e.id);
    } catch (e) { falha(e); }
  });
  $('#editar-campo')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await q(sb.from('campos').update({ nome: $('#c-nome').value.trim(), endereco: $('#c-endereco').value.trim() || null, cidade: $('#c-cidade').value.trim() || null, uf: $('#c-uf').value || null, cep: $('#c-cep').value.trim() || null, latitude: $('#c-lat').value === '' ? null : Number($('#c-lat').value), longitude: $('#c-lng').value === '' ? null : Number($('#c-lng').value), modalidades: $('#c-mods').value.trim() || null, contato: $('#c-contato').value.trim() || null, video_url: $('#c-video').value.trim() || null, estrutura: $('#c-estrutura').value.trim() || null, como_chegar: $('#c-chegar').value.trim() || null,
        pix_chave: $('#c-pix').value.trim() || null, pix_favorecido: $('#c-fav').value.trim() || null, descricao: $('#c-desc').value.trim() || null, ativo: $('#c-ativo').checked, ...(ehAdmin() ? { aprovado: $('#c-aprovado').checked, organizacao_id: $('#c-org').value || null } : {}) }).eq('id', id));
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
    try { await q(sb.from('campo_gerentes').delete().eq('campo_id', id).eq('user_id', b.dataset.rmGerente)); aviso('Gerente removido deste campo.'); rotear(); } catch (e) { falha(e); }
  }));
}

async function painelEvento(id) {
  if (!exigirLogin()) return;
  const [gerencia, lerQr] = await Promise.all([q(sb.rpc('gerencia_evento', { p_evento: id })), q(sb.rpc('pode_ler_qr', { p_evento: id }))]);
  const e = await q(sb.from('eventos').select('*, campo:campos(id, nome)').eq('id', id).maybeSingle());
  const minha = (await q(sb.from('evento_colaboradores').select('funcao').eq('evento_id', id).eq('user_id', user.id)))[0];
  if (!e || (!gerencia && !minha)) return negado('Este evento não está liberado para o seu login.');
  const perms = e.campo ? await q(sb.rpc('minhas_permissoes', { p_campo: e.campo.id })) : [];
  let html = `<a class="voltar" href="${gerencia ? '#/painel/campo/' + e.campo.id : '#/painel'}">← ${esc(e.campo.nome)}</a>
    <span class="chip">${esc(e.modalidade)}</span><h1>${esc(e.titulo)}</h1>
    <div class="meta">${dataBR(e.data_inicio)} · ${STATUS_EVENTO[e.status]}${minha ? ' · Sua função: ' + esc(minha.funcao) : ''}</div>
    ${lerQr ? `<a class="btn grande" href="#/painel/evento/${id}/qr">Leitura de QR Code</a>` : '<p class="vazio">A leitura de QR Code não está liberada para o seu login neste evento.</p>'}`;
  if (gerencia) {
    const [ings, cols, lancs] = await Promise.all([
      q(sb.from('ingressos').select('*, cliente:profiles!ingressos_cliente_id_fkey(nome, telefone, email)').eq('evento_id', id).order('created_at')),
      q(sb.from('evento_colaboradores').select('*, user:profiles!evento_colaboradores_user_id_fkey(nome, email)').eq('evento_id', id).order('created_at')),
      q(sb.from('lancamentos').select('*').eq('evento_id', id)),
    ]);
    const validos = ings.filter((i) => i.status !== 'cancelado');
    const pagos = ings.filter((i) => i.status === 'pago' || i.status === 'utilizado');
    const verFin = await q(sb.rpc('pode_ver_financeiro', { p_campo: e.campo.id }));
    const fin = resumoFinanceiro(lancs, pagos);
    const emDinheiro = pagos.filter((i) => i.forma_pagamento === 'dinheiro' && i.confirmado_por);
    const idsCaixa = [...new Set(emDinheiro.map((i) => i.confirmado_por))];
    const nomesCaixa = idsCaixa.length ? await q(sb.from('profiles').select('id, nome').in('id', idsCaixa)) : [];
    const blocoFinanceiro = `<div class="caixa"><h2>Resultado do evento</h2>
      <div class="stats">
        <div class="stat"><b>${brl(fin.ingressos)}</b><span>Ingressos recebidos</span></div>
        <div class="stat"><b>${brl(fin.outras)}</b><span>Patrocínio e outras</span></div>
        <div class="stat"><b>${brl(fin.pagas + fin.aPagar)}</b><span>Despesas do evento</span></div>
        <div class="stat"><b>${brl(fin.ingressos + fin.outras - fin.pagas - fin.aPagar)}</b><span>Resultado</span></div>
      </div>
      <a class="btn sec" href="#/painel/evento/${id}/financeiro">Abrir financeiro do evento</a>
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
      ${verFin ? blocoFinanceiro : ''}
      <div class="caixa" data-perm="ingressos.ver"><h2>Ingressos</h2>
      ${ings.length ? `<div class="tabela-box"><table><thead><tr><th>Cliente</th><th>Contato</th><th>Pagamento</th><th>Status</th><th>Ações</th></tr></thead><tbody>
        ${ings.map((i) => `<tr><td>${esc(i.cliente?.nome || '')}</td><td>${esc(i.cliente?.telefone || '')}<br>${esc(i.cliente?.email || '')}</td>
          <td>${i.forma_pagamento === 'pix' ? 'Pix' : 'Dinheiro'} · ${brl(i.valor_centavos)}</td><td>${chipStatus(i.status)}${i.cancelado_motivo ? '<br>' + esc(i.cancelado_motivo) : ''}</td>
          <td><div class="acoes">${i.status === 'aguardando_pagamento' ? `<button class="btn mini" type="button" data-perm="ingressos.confirmar_pagamento" data-pagar="${i.id}">Confirmar pagamento</button>` : ''}
          ${i.comprovante_path ? `<button class="btn sec mini" type="button" data-ver-comp="${esc(i.comprovante_path)}">Ver comprovante</button>` : ''}
          ${i.status === 'aguardando_pagamento' || i.status === 'pago' ? `<button class="btn sec mini" type="button" data-perm="ingressos.cancelar" data-cancelar="${i.id}" data-status="${i.status}">Cancelar</button>` : ''}</div></td></tr>`).join('')}
        </tbody></table></div>` : '<p class="vazio">Nenhum ingresso vendido ainda.</p>'}</div>
      <div class="caixa" data-perm="equipe.gerenciar"><h2>Colaboradores do evento</h2>
      ${cols.length ? `<div class="tabela-box"><table><thead><tr><th>Nome</th><th>Função</th><th>Ler QR Code</th><th>Receber dinheiro</th><th></th></tr></thead><tbody>
        ${cols.map((c) => `<tr><td>${esc(c.user?.nome || '')}<br>${esc(c.user?.email || '')}</td><td>${esc(c.funcao)}</td>
          <td><input type="checkbox" aria-label="Liberar leitura de QR Code" data-perm="pode_ler_qr" data-user="${c.user_id}"${c.pode_ler_qr ? ' checked' : ''}></td>
          <td><input type="checkbox" aria-label="Liberar recebimento em dinheiro" data-perm="pode_receber_dinheiro" data-user="${c.user_id}"${c.pode_receber_dinheiro ? ' checked' : ''}></td>
          <td><button class="btn sec mini" type="button" data-rm-colab="${c.user_id}">Remover</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum colaborador neste evento.</p>'}
      <form id="add-colab"><div class="campos-form">
        <label>E-mail do colaborador (já cadastrado no site)<input type="email" id="ac-email" required></label>
        <label>Função<input id="ac-funcao" value="Portaria" required></label></div>
        <label class="inline"><input type="checkbox" id="ac-qr" checked> Liberar leitura de QR Code</label>
        <button class="btn" type="submit">Adicionar colaborador</button></form></div>
      <div class="caixa" data-perm="eventos.gerenciar"><h2>Dados do evento</h2>
      <form id="editar-evento"><div class="campos-form">
        <label>Título<input id="e-titulo" required value="${esc(e.titulo)}"></label>
        <label>Modalidade<select id="e-mod">${opcoes(MODALIDADES.includes(e.modalidade) ? MODALIDADES : [e.modalidade, ...MODALIDADES], e.modalidade)}</select></label>
        <label>Início<input type="datetime-local" id="e-data" required value="${paraInput(e.data_inicio)}"></label>
        <label>Término (opcional)<input type="datetime-local" id="e-fim" value="${e.data_fim ? paraInput(e.data_fim) : ''}"></label>
        <label>Preço (R$)<input type="number" id="e-preco" min="0" step="0.01" required value="${(e.preco_centavos / 100).toFixed(2)}"></label>
        <label>Limite de vagas<input type="number" id="e-vagas" min="1" step="1" required value="${e.vagas}"></label>
        <label>Status<select id="e-status">${Object.entries(STATUS_EVENTO).map(([k, v]) => `<option value="${k}"${k === e.status ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <label>Banner do evento (opcional; sem ele, o site usa a foto do campo)<input type="file" id="e-banner" accept="image/jpeg,image/png,image/webp"></label>
      ${e.banner_path ? `<div class="galeria"><figure><img src="${esc(urlMidia(e.banner_path))}" alt="Banner atual"><figcaption>Banner atual</figcaption></figure></div>` : ''}
      <label>Sobre o jogo<textarea id="e-desc">${esc(e.descricao || '')}</textarea></label>
      <label>Regras (FPS, equipamentos, horários, etc.)<textarea id="e-regras">${esc(e.regras || '')}</textarea></label>
      <label>Briefing da operação<textarea id="e-briefing">${esc(e.briefing || '')}</textarea></label>
      <label>Checklist de equipamentos<textarea id="e-checklist">${esc(e.checklist || '')}</textarea></label>
      <button class="btn" type="submit">Salvar evento</button></form></div>`;
  }
  app.innerHTML = html;
  $$('[data-perm]').forEach((el) => { if (!perms.includes(el.dataset.perm)) el.remove(); });
  if (!gerencia) return;
  $$('[data-pagar]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.rpc('confirmar_pagamento', { p_ingresso: b.dataset.pagar })); aviso('Pagamento confirmado.'); rotear(); } catch (err) { falha(err); }
  }));
  $$('[data-cancelar]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.confirma !== '1') {
      b.dataset.confirma = '1'; b.textContent = 'Confirmar cancelamento';
      b.insertAdjacentHTML('beforebegin', `<input data-motivo aria-label="Motivo do cancelamento" placeholder="Motivo${b.dataset.status === 'pago' ? ' (obrigatório)' : ''}">`);
      return;
    }
    const motivo = b.parentElement.querySelector('[data-motivo]')?.value || null;
    try { await q(sb.rpc('cancelar_ingresso', { p_ingresso: b.dataset.cancelar, p_motivo: motivo })); aviso('Ingresso cancelado.'); rotear(); } catch (err) { falha(err); }
  }));
  $$('[data-ver-comp]').forEach((b) => b.addEventListener('click', async () => {
    const { data, error } = await sb.storage.from('comprovantes').createSignedUrl(b.dataset.verComp, 300);
    if (error) return falha(error);
    b.outerHTML = `<a class="btn sec mini" href="${esc(data.signedUrl)}" target="_blank" rel="noopener">Abrir comprovante</a>`;
  }));
  $$('[data-perm]').forEach((c) => c.addEventListener('change', async () => {
    try { await q(sb.from('evento_colaboradores').update({ [c.dataset.perm]: c.checked }).eq('evento_id', id).eq('user_id', c.dataset.user)); aviso('Permissão atualizada.'); }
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
      aviso((u.nome || u.email) + ' adicionado ao evento.'); rotear();
    } catch (err) { falha(err); }
  });
  $('#editar-evento')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await q(sb.from('eventos').update({ titulo: $('#e-titulo').value.trim(), modalidade: $('#e-mod').value, data_inicio: new Date($('#e-data').value).toISOString(),
        preco_centavos: Math.round(parseFloat($('#e-preco').value) * 100), vagas: parseInt($('#e-vagas').value, 10), status: $('#e-status').value,
        descricao: $('#e-desc').value.trim() || null, regras: $('#e-regras').value.trim() || null, data_fim: $('#e-fim').value ? new Date($('#e-fim').value).toISOString() : null, briefing: $('#e-briefing').value.trim() || null, checklist: $('#e-checklist').value.trim() || null }).eq('id', id));
      aviso('Evento salvo.'); rotear();
    } catch (err) { falha(err); }
  });
}

/* ---------------- Portaria: leitura de QR Code ---------------- */

async function pararLeitor() {
  const l = leitorAtivo; leitorAtivo = null;
  if (l) { try { await l.stop(); } catch { /* já parado */ } try { l.clear(); } catch { /* sem elemento */ } }
}

async function leitor(id) {
  if (!exigirLogin()) return;
  const [lerQr, receber] = await Promise.all([q(sb.rpc('pode_ler_qr', { p_evento: id })), q(sb.rpc('pode_receber', { p_evento: id }))]);
  if (!lerQr) return negado('A leitura de QR Code não está liberada para o seu login neste evento.');
  const e = await q(sb.from('eventos').select('titulo, campo:campos(nome)').eq('id', id).maybeSingle());
  app.innerHTML = `<a class="voltar" href="#/painel/evento/${id}">← ${esc(e?.titulo || 'Evento')}</a>
    <h1>Leitura de QR Code</h1><p class="sub">${esc(e?.campo?.nome || '')} · aponte a câmera para o QR Code do ingresso.</p>
    <div id="leitor"></div>
    <div id="resultado" class="resultado" aria-live="assertive"><p class="vazio">Aguardando leitura…</p></div>
    <form id="manual" class="campos-form"><label>Sem câmera? Digite o código do ingresso<input id="codigo-manual" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"></label><button class="btn sec" type="submit">Validar código</button></form>`;
  const painelRes = $('#resultado');
  let ocupado = false, ultimo = '', ultimoEm = 0;
  const mostrar = (classe, titulo, linhas = [], extra = '') => { painelRes.className = 'resultado ' + classe; painelRes.innerHTML = `<h2>${titulo}</h2>${linhas.map((l) => `<p>${l}</p>`).join('')}${extra}`; };
  async function validar(codigo) {
    codigo = codigo.trim();
    if (ocupado) return;
    if (codigo === ultimo && Date.now() - ultimoEm < 4000) return;
    ocupado = true; ultimo = codigo; ultimoEm = Date.now();
    try {
      if (!UUID.test(codigo)) return mostrar('negado', 'QR inválido', ['Este código não é um ingresso do Campo de Batalha.']);
      const r = await q(sb.rpc('validar_ingresso', { p_evento: id, p_codigo: codigo }));
      const quem = r.cliente ? `<b>${esc(r.cliente)}</b>` : '';
      if (r.resultado === 'liberado') mostrar('liberado', 'Entrada liberada', [quem]);
      else if (r.resultado === 'ja_utilizado') mostrar('negado', 'Já utilizado', [quem, 'Este ingresso entrou em ' + dataBR(r.checkin_em) + '.']);
      else if (r.resultado === 'aguardando_pagamento') {
        mostrar('pendente', 'Pagamento pendente', [quem, `${r.forma_pagamento === 'pix' ? 'Pix' : 'Dinheiro'} · ${brl(r.valor_centavos)}`],
          receber ? `<button class="btn" type="button" id="receber">Recebi ${brl(r.valor_centavos)} e liberar entrada</button>` : '<p>Encaminhe ao gerente para confirmar o pagamento.</p>');
        $('#receber')?.addEventListener('click', async () => {
          try { await q(sb.rpc('confirmar_pagamento', { p_ingresso: r.ingresso_id })); ultimo = ''; await validar(codigo); } catch (err) { falha(err); }
        });
      } else if (r.resultado === 'outro_evento') mostrar('negado', 'Outro evento', ['Este ingresso é de outro evento.']);
      else if (r.resultado === 'cancelado') mostrar('negado', 'Ingresso cancelado', [quem]);
      else mostrar('negado', 'Não encontrado', ['Nenhum ingresso com este código.']);
    } catch (err) { mostrar('negado', 'Erro', [esc(err.message || 'Falha na validação.')]); }
    finally { ocupado = false; ultimoEm = Date.now(); }
  }
  $('#manual').addEventListener('submit', (ev) => { ev.preventDefault(); ultimo = ''; validar($('#codigo-manual').value); });
  try {
    const l = new Html5Qrcode('leitor');
    await l.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } }, (texto) => validar(texto), () => {});
    leitorAtivo = l;
  } catch (err) {
    $('#leitor').innerHTML = '<p class="vazio" style="padding:16px">Não foi possível abrir a câmera. Libere o acesso à câmera no navegador ou digite o código abaixo.</p>';
  }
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
const ORG = { nome: 'Campo de Batalha', documento: '', contato: '' };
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
    'Ao criar a conta e a cada compra de ingresso, você declara que leu e aceita este termo. Ele vale para todos os eventos divulgados na plataforma.', [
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
      'Pirotecnia, granadas e fumaça só podem ser usadas quando autorizadas pela organização do evento.',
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
      'Menores de 18 anos só participam quando o campo permitir, com autorização por escrito do responsável legal apresentada na portaria, junto com documento de ambos.',
      'O cadastro e a compra do ingresso do menor são feitos pelo responsável legal, que declara conhecer este termo e responde pelos atos do menor durante o evento.',
    ]),
    secao('Imagem', [
      'Autorizo o uso gratuito de fotos e vídeos feitos durante os eventos para divulgação da organização e do campo, em redes sociais e materiais de comunicação. Posso pedir a retirada de uma imagem específica pelo contato da organização.',
    ]),
    secao('Aceite eletrônico', [
      'O aceite marcado no cadastro e na compra do ingresso fica registrado com data e hora e tem a mesma validade de uma assinatura para os fins deste termo.',
      'O organizador do campo pode exigir também a assinatura de termo físico na portaria.',
    ]),
  ]);
}

function termosDeUso() {
  paginaLegal('Termos de uso', 'Regras para usar a plataforma Campo de Batalha.', [
    secao('O que é a plataforma', [
      'O Campo de Batalha divulga eventos de airsoft, registra a reserva de vagas e emite ingressos com QR Code para entrada nos campos.',
      'Cada evento é organizado pelo gerente do respectivo campo, que define data, regras, preço, vagas e forma de recebimento.',
    ]),
    secao('Conta', [
      'O cadastro exige nome, telefone e e-mail verdadeiros. A senha é pessoal: não compartilhe.',
      'Para criar conta é preciso ter 18 anos ou mais. O ingresso de menor é comprado pelo responsável legal.',
      'Contas com dados falsos, uso abusivo de reservas ou conduta inadequada nos eventos podem ser suspensas.',
    ]),
    secao('Reserva, pagamento e ingresso', [
      'A reserva só garante a vaga dentro do prazo indicado. Reservas via Pix não pagas no prazo são canceladas automaticamente e a vaga volta a ficar disponível.',
      'O pagamento é feito diretamente ao organizador do campo, por Pix na chave informada ou em dinheiro na portaria. A plataforma não guarda dados de cartão nem processa pagamentos.',
      'O ingresso é liberado depois que o organizador confirma o pagamento. Cada QR Code vale para uma única entrada; prints repetidos são recusados na portaria.',
      'Há limite de ingressos por pessoa em cada evento.',
    ]),
    secao('Responsabilidades', [
      'O organizador do campo responde pela realização do evento, pela segurança do local e pelas informações que publica.',
      'O jogador responde pelo cumprimento do termo de responsabilidade e das regras do evento.',
      'Podemos atualizar estes termos. A data da última atualização aparece no topo da página.',
    ]),
  ]);
}

function privacidade() {
  paginaLegal('Privacidade e cookies', 'Como tratamos seus dados pessoais, de acordo com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).', [
    secao('Dados que coletamos', [
      'Cadastro: nome, telefone, e-mail e senha (guardada de forma criptografada, sem acesso da equipe).',
      'Uso: ingressos reservados e comprados, forma de pagamento escolhida, comprovantes de Pix que você enviar, data e hora da entrada no evento e registro do aceite dos termos.',
      'Não coletamos dados de cartão nem dados bancários.',
    ]),
    secao('Para que usamos', [
      'Criar e proteger sua conta, emitir e validar ingressos, confirmar pagamentos e permitir que o organizador do evento fale com você sobre a sua participação (execução de contrato).',
      'Cumprir obrigações legais e manter registros de segurança, como o histórico de alterações feitas por administradores (obrigação legal e legítimo interesse).',
      'Não vendemos dados e não enviamos publicidade de terceiros.',
    ]),
    secao('Quem tem acesso', [
      'Você, a administração da plataforma e os organizadores e colaboradores dos eventos em que você tem ingresso, cada um apenas no que precisa para o seu trabalho.',
      'Comprovantes de pagamento ficam visíveis só para você e para quem confirma pagamentos daquele evento.',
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
      'Usamos somente armazenamento essencial no seu navegador, para manter você conectado e lembrar que este aviso já foi lido.',
      'Não usamos cookies de publicidade nem de rastreamento. As fontes do site são carregadas do Google Fonts, que pode registrar o endereço IP do acesso.',
    ]),
  ]);
}

function cancelamento() {
  paginaLegal('Cancelamento e reembolso', 'Regras gerais da plataforma. O organizador de cada campo pode oferecer condições mais favoráveis.', [
    secao('Antes de pagar', [
      'Você pode cancelar a reserva a qualquer momento em Meus ingressos, sem custo.',
      'Reservas via Pix não pagas no prazo indicado são canceladas automaticamente.',
    ]),
    secao('Depois de pagar', [
      'Desistência: você pode desistir em até 7 dias após a compra, desde que o pedido seja feito antes do início do evento, com devolução integral do valor pago.',
      'Fora desse prazo, a devolução ou a transferência do ingresso para outra data ou outra pessoa depende da política do organizador do campo.',
      'Ausência no dia do evento, atraso ou retirada do jogo por descumprimento das regras de segurança não geram reembolso.',
    ]),
    secao('Evento cancelado ou adiado', [
      'Se o organizador cancelar o evento, você recebe o valor de volta integralmente.',
      'Se o evento for adiado, por chuva forte ou outro motivo, você escolhe entre manter o ingresso para a nova data ou receber o valor de volta.',
    ]),
    secao('Como pedir', [
      'O pedido é feito diretamente ao organizador do campo, que é quem recebeu o pagamento, pelos contatos informados no evento.',
      'A devolução é feita pelo mesmo meio do pagamento, em até 7 dias após a aprovação do pedido.',
    ]),
  ]);
}

/* ---------------- Rodapé e aviso de cookies ---------------- */

function renderRodape() {
  const base = AREA === 'site' ? '' : '../';
  $('.rodape').innerHTML = `<span>Campo de Batalha · Plataforma de eventos de airsoft</span>
    <nav aria-label="Informações legais">${LEGAIS.map(([h, t]) => `<a href="${base}${h}">${t}</a>`).join('')}${AREA === 'site' ? '<a href="equipe/">Área da equipe</a>' : ''}</nav>`;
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
  const TABELAS = { profiles: 'Usuário', campos: 'Campo', eventos: 'Evento', ingressos: 'Ingresso', lancamentos: 'Financeiro', campo_gerentes: 'Gerente de campo', evento_colaboradores: 'Colaborador' };
  const resumo = (l) => {
    let txt;
    if (l.acao === 'alterou') txt = Object.keys(l.depois || {}).map((k) => `${k}: ${JSON.stringify(l.antes?.[k])} → ${JSON.stringify(l.depois[k])}`).join('; ');
    else { const d = l.depois || l.antes || {}; txt = d.titulo || d.nome || d.descricao || (d.user_id ? pessoas.find((p) => p.id === d.user_id)?.nome : '') || ''; }
    return txt.length > 180 ? txt.slice(0, 180) + '…' : txt;
  };
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Histórico de ações</h1>
    <p class="sub">Últimas 200 alterações em campos, eventos, ingressos, papéis e financeiro.</p>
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
    const { data: novo, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Campo de Batalha ' + Date.now() });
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

// Gerente com "equipe.gerenciar": colaboradores do campo e o que cada um pode fazer
async function equipeDoCampo(campoId, minhas) {
  const alvo = $('#equipe-campo');
  const linhas = await q(sb.from('permissoes').select('user_id, chave, user:profiles!permissoes_user_id_fkey(nome, email)').eq('campo_id', campoId));
  const pessoas = new Map();
  linhas.forEach((l) => { const p = pessoas.get(l.user_id) || { id: l.user_id, nome: l.user?.nome, email: l.user?.email, chaves: [] }; p.chaves.push(l.chave); pessoas.set(l.user_id, p); });
  const lista = [...pessoas.values()].filter((p) => p.id !== user.id);
  const permitidas = ehAdmin() ? null : minhas.filter((k) => k !== 'equipe.gerenciar');
  alvo.innerHTML = `<p class="vazio">${ehAdmin() ? 'Você define as permissões dos gerentes. O gerente define as dos colaboradores dele.' : 'Você define o que cada colaborador pode fazer neste campo, dentro do que foi liberado para você.'}</p>
    ${lista.length ? `<div class="tabela-box"><table><tbody>${lista.map((p) => { const gerente = p.chaves.includes('equipe.gerenciar'); return `<tr><td>${esc(p.nome || '')}<br>${esc(p.email || '')}</td>
      <td>${gerente ? '<span class="chip">Gerente</span>' : '<span class="chip cinza">Colaborador</span>'} ${p.chaves.length} permissões</td>
      <td>${ehAdmin() || !gerente ? `<button class="btn sec mini" type="button" data-eq-editar="${p.id}">Editar permissões</button>` : '<span class="vazio">Definido pelo Admin Master</span>'}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="vazio">Ninguém além de você tem acesso a este campo.</p>'}
    <form id="eq-add" class="campos-form"><label>E-mail da pessoa (já cadastrada no site)<input type="email" id="eq-email" required></label><button class="btn sec" type="submit">Adicionar à equipe</button></form>
    <div id="eq-editor"></div>`;
  const abrir = (uid, nome) => {
    $('#eq-editor').innerHTML = `<h3>Permissões de ${esc(nome || 'colaborador')}</h3><div id="eq-caixas"></div>`;
    editorPermissoes($('#eq-caixas'), uid, campoId, permitidas, () => equipeDoCampo(campoId, minhas));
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

/* ---------------- Rotas ---------------- */

const ID = '([0-9a-f-]{36})';
const rotas = AREA === 'site' ? [
  [/^\/?$/, home], [/^\/campos$/, campos], [new RegExp(`^/campo/${ID}$`), campo], [new RegExp(`^/evento/${ID}$`), evento],
  [/^\/entrar$/, entrar], [/^\/cadastro$/, cadastro], [/^\/ingressos$/, ingressos], [/^\/senha$/, senha],
  [/^\/recuperar$/, recuperar], [/^\/termos$/, termos], [/^\/uso$/, termosDeUso], [/^\/privacidade$/, privacidade], [/^\/cancelamento$/, cancelamento],
] : [
  [/^\/?$/, painel], [/^\/painel$/, painel], [/^\/entrar$/, entrar], [/^\/senha$/, senha], [/^\/painel\/seguranca$/, seguranca],
  [/^\/recuperar$/, recuperar], [new RegExp(`^/painel/campo/${ID}/financeiro$`), financeiro], [new RegExp(`^/painel/evento/${ID}/financeiro$`), financeiroEvento],
  ...(AREA === 'admin' ? [[/^\/painel\/usuarios$/, usuarios], [/^\/painel\/organizacoes$/, organizacoes], [new RegExp(`^/painel/usuario/${ID}$`), usuarioPermissoes], [/^\/painel\/financeiro$/, financeiroGeral], [/^\/painel\/historico$/, historico]] : []),
  [new RegExp(`^/painel/campo/${ID}$`), painelCampo], [new RegExp(`^/painel/evento/${ID}$`), painelEvento], [new RegExp(`^/painel/evento/${ID}/qr$`), leitor],
];
let navegacao = 0;
async function rotear() {
  const atual = ++navegacao;
  await pararLeitor();
  renderNav();
  const caminho = location.hash.slice(1) || '/';
  if (user && perfil?.precisa_trocar_senha && caminho !== '/senha') { location.hash = '#/senha'; return; }
  if (AREA !== 'site') {
    if (!user && caminho !== '/recuperar') { if (caminho !== '/entrar') sessionStorage.setItem('voltar', location.hash || '#/'); entrar(); return; }
    if (!user) { recuperar(); return; }
    // Conta com verificação em duas etapas: pede o código antes de abrir o painel
    const nivel = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (nivel.data && nivel.data.currentLevel === 'aal1' && nivel.data.nextLevel === 'aal2' && await pedirCodigo()) return;
    if (!autorizado() && caminho !== '/senha') { negadoArea(); return; }
  }
  for (const [re, fn] of rotas) {
    const m = caminho.match(re);
    if (!m) continue;
    app.innerHTML = '<p class="carregando">Carregando…</p>';
    try { await fn(...m.slice(1)); }
    catch (err) { if (atual === navegacao) app.innerHTML = `<div class="caixa"><h2>Não foi possível carregar</h2><p>${esc(err.message || 'Erro inesperado.')}</p><a class="btn sec" href="#/">Voltar ao início</a></div>`; }
    window.scrollTo(0, 0);
    return;
  }
  app.innerHTML = '<div class="caixa"><h2>Página não encontrada</h2><a class="btn sec" href="#/">Voltar ao início</a></div>';
}

window.addEventListener('hashchange', rotear);
renderRodape();
carregarSessao().then(() => { if (RECUPERANDO && user) location.hash = '#/senha'; else rotear(); });
