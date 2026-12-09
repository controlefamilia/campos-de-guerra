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

let user = null, perfil = null, ehColaborador = false, leitorAtivo = null, avisoTimer = null;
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
  user = session?.user || null; perfil = null; ehColaborador = false;
  if (user) {
    perfil = await q(sb.from('profiles').select('*').eq('id', user.id).maybeSingle()).catch(() => null);
    const col = await q(sb.from('evento_colaboradores').select('evento_id').eq('user_id', user.id).limit(1)).catch(() => []);
    ehColaborador = col.length > 0;
  }
  renderNav();
}

function renderNav() {
  const h = location.hash || '#/';
  const link = (href, txt) => `<a href="${href}"${h === href ? ' class="ativo" aria-current="page"' : ''}>${txt}</a>`;
  let html;
  if (AREA === 'site') {
    html = link('#/', 'Eventos') + link('#/campos', 'Campos');
    html += user ? link('#/ingressos', 'Meus ingressos') + link('#/senha', 'Senha') + '<button type="button" id="sair">Sair</button>' : '<a class="btn mini" href="#/entrar">Login</a>';
  } else {
    html = `<span class="chip vermelho">${AREA === 'admin' ? 'Admin Master' : 'Equipe'}</span>`;
    if (user) html += link('#/', 'Painel') + link('#/senha', 'Senha') + '<button type="button" id="sair">Sair</button>';
    html += '<a href="../">Ver site</a>';
  }
  $('#nav').innerHTML = html;
  $('#sair')?.addEventListener('click', async () => { await sb.auth.signOut(); await carregarSessao(); ir('#/'); });
}
const autorizado = () => AREA === 'site' || (AREA === 'admin' ? ehAdmin() : perfil?.papel === 'gerente' || (ehColaborador && !ehAdmin()));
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

function cartaoEvento(e) {
  const esgotado = e.vagas_restantes <= 0;
  return `<a class="cartao" href="#/evento/${e.id}">
    <span class="chip">${esc(e.modalidade)}</span>
    <h3>${esc(e.titulo)}</h3>
    <div class="meta"><span>${esc(e.campo_nome)}</span><span>${dataBR(e.data_inicio)}</span></div>
    <div class="linha"><span class="preco">${brl(e.preco_centavos)}</span>
    <span class="chip ${esgotado ? 'vermelho' : 'cinza'}">${esgotado ? 'Esgotado' : `${e.vagas_restantes} de ${e.vagas} vagas`}</span></div>
  </a>`;
}

const cartaoCampo = (c) => `<a class="cartao" href="#/campo/${c.id}">
  <h3>${esc(c.nome)}</h3><div class="meta"><span>${esc(c.endereco || c.cidade || '')}</span></div>
  <p>${esc(c.descricao || '')}</p></a>`;

async function home() {
  const [eventos, listaCampos] = await Promise.all([
    q(sb.from('eventos_publicos').select('*').eq('status', 'publicado').gte('data_inicio', new Date().toISOString()).order('data_inicio')),
    q(sb.from('campos').select('*').eq('ativo', true).order('nome')),
  ]);
  app.innerHTML = `
    <section class="hero">
      <img src="${RAIZ}assets/logo.png" alt="Campo de Batalha" width="720" height="602">
      <div class="hero-texto">
        <h1>Encontre eventos de <em>airsoft</em></h1>
        <p class="sub">Escolha o campo, garanta sua vaga e apresente o QR Code na portaria.</p>
        ${user ? '<a class="btn" href="#/ingressos">Meus ingressos</a>' : '<a class="btn" href="#/cadastro">Cadastrar-se</a>'}
      </div>
    </section>
    <h2>Próximos eventos</h2>
    ${eventos.length ? `<div class="grade">${eventos.map(cartaoEvento).join('')}</div>` : '<p class="vazio">Nenhum evento aberto no momento.</p>'}
    <h2>Campos</h2>
    ${listaCampos.length ? `<div class="grade">${listaCampos.map(cartaoCampo).join('')}</div>` : '<p class="vazio">Nenhum campo cadastrado.</p>'}`;
}

async function campos() {
  const lista = await q(sb.from('campos').select('*').eq('ativo', true).order('nome'));
  app.innerHTML = `<h1>Campos</h1>
    ${lista.length ? `<div class="grade">${lista.map(cartaoCampo).join('')}</div>` : '<p class="vazio">Nenhum campo cadastrado.</p>'}`;
}

async function campo(id) {
  const c = await q(sb.from('campos').select('*').eq('id', id).maybeSingle());
  if (!c) return negado('Campo não encontrado.');
  const eventos = await q(sb.from('eventos_publicos').select('*').eq('campo_id', id).eq('status', 'publicado').gte('data_inicio', new Date().toISOString()).order('data_inicio'));
  app.innerHTML = `<a class="voltar" href="#/campos">← Todos os campos</a>
    <h1>${esc(c.nome)}</h1>
    <p class="sub">${esc(c.descricao || '')}</p>
    ${c.endereco ? `<p>${esc(c.endereco)}${c.cidade ? ' · ' + esc(c.cidade) : ''}</p>` : ''}
    <h2>Eventos neste campo</h2>
    ${eventos.length ? `<div class="grade">${eventos.map(cartaoEvento).join('')}</div>` : '<p class="vazio">Nenhum evento aberto neste campo.</p>'}`;
}

async function evento(id) {
  const e = await q(sb.from('eventos_publicos').select('*').eq('id', id).maybeSingle());
  if (!e) return negado('Evento não encontrado.');
  const aberto = e.status === 'publicado' && new Date(e.data_inicio) > new Date() && e.vagas_restantes > 0;
  let compra;
  if (!aberto) compra = `<p><span class="chip vermelho">${e.vagas_restantes <= 0 ? 'Vagas esgotadas' : 'Vendas encerradas'}</span></p>`;
  else if (!user) compra = '<p>Entre na sua conta para garantir a vaga.</p><button class="btn" id="entrar-comprar" type="button">Entrar para comprar</button>';
  else compra = `<form id="comprar">
      <label class="inline"><input type="radio" name="forma" value="pix" id="forma-pix" checked> Pix (pague agora, o organizador confirma)</label>
      <label class="inline"><input type="radio" name="forma" value="dinheiro" id="forma-dinheiro"> Dinheiro (pague na portaria)</label>
      <button class="btn grande" type="submit">Garantir minha vaga</button>
    </form>`;
  app.innerHTML = `<a class="voltar" href="#/">← Todos os eventos</a>
    <span class="chip">${esc(e.modalidade)}</span>
    <h1>${esc(e.titulo)}</h1>
    <div class="meta"><a href="#/campo/${e.campo_id}">${esc(e.campo_nome)}</a>${e.campo_endereco ? ' · ' + esc(e.campo_endereco) : ''}<br>${dataBR(e.data_inicio)}</div>
    <div class="caixa">
      <div class="linha"><span class="preco">${brl(e.preco_centavos)}</span><span class="chip cinza">${Math.max(e.vagas_restantes, 0)} de ${e.vagas} vagas</span></div>
      ${compra}
    </div>
    ${e.descricao ? `<div class="caixa"><h2>Sobre o jogo</h2><p class="regras">${esc(e.descricao)}</p></div>` : ''}
    ${e.regras ? `<div class="caixa"><h2>Regras</h2><p class="regras">${esc(e.regras)}</p></div>` : ''}`;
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
    <label class="inline"><input type="checkbox" id="maior" required> Declaro ter 18 anos ou mais</label>
    <label class="inline"><input type="checkbox" id="aceite" required> <span>Li e aceito o <a href="#/termos" target="_blank">termo de responsabilidade e a política de privacidade</a></span></label>
    <button class="btn" type="submit">Criar conta</button></form>
    <p>Já tem conta? <a href="#/entrar">Entrar</a></p></div>`;
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { data, error } = await sb.auth.signUp({
      email: $('#email').value.trim(), password: $('#senha').value,
      options: { data: { nome: $('#nome').value.trim(), telefone: $('#telefone').value.trim(), aceite_termos: 'true' } },
    });
    if (error) return falha(error);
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
  if (ehGerente()) {
    const meus = ehAdmin()
      ? await q(sb.from('campos').select('*').order('nome'))
      : (await q(sb.from('campo_gerentes').select('campo:campos(*)').eq('user_id', user.id))).map((r) => r.campo).filter(Boolean);
    html += `<div class="linha"><h2>${ehAdmin() ? 'Todos os campos' : 'Meus campos'}</h2>${ehAdmin() ? '<div class="acoes"><a class="btn sec mini" href="#/painel/financeiro">Financeiro geral</a><a class="btn sec mini" href="#/painel/usuarios">Usuários e papéis</a><a class="btn sec mini" href="#/painel/historico">Histórico de ações</a></div>' : ''}</div>
      ${meus.length ? `<div class="grade">${meus.map((c) => `<a class="cartao" href="#/painel/campo/${c.id}"><h3>${esc(c.nome)}</h3>
        <div class="meta"><span>${!c.aprovado ? 'Aguardando aprovação' : c.ativo ? 'Ativo' : 'Oculto do site'}</span><span>${c.pix_chave ? 'Pix cadastrado' : 'Sem chave Pix'}</span></div></a>`).join('')}</div>` : '<p class="vazio">Nenhum campo liberado para você ainda.</p>'}
      <div class="caixa"><h3>Cadastrar novo campo</h3>
      <form id="novo-campo" class="campos-form"><label>Nome do campo<input id="nc-nome" required></label><button class="btn" type="submit">Cadastrar campo</button></form></div>`;
  }
  const escalas = await q(sb.from('evento_colaboradores').select('funcao, pode_ler_qr, evento:eventos(id, titulo, data_inicio, campo:campos(nome))').eq('user_id', user.id));
  const visiveis = escalas.filter((x) => x.evento);
  if (visiveis.length) {
    html += `<h2>Eventos em que sou colaborador</h2><div class="grade">${visiveis.map((x) => `<a class="cartao" href="#/painel/evento/${x.evento.id}">
      <span class="chip">${esc(x.funcao)}</span><h3>${esc(x.evento.titulo)}</h3>
      <div class="meta"><span>${esc(x.evento.campo?.nome || '')}</span><span>${dataBR(x.evento.data_inicio)}</span>
      <span>${x.pode_ler_qr ? 'Leitura de QR Code liberada' : 'Sem leitura de QR Code'}</span></div></a>`).join('')}</div>`;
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
  const eventos = await q(sb.from('eventos_publicos').select('*').eq('campo_id', id).order('data_inicio', { ascending: false }));
  let gerentesHtml = '';
  if (ehAdmin()) {
    const gs = await q(sb.from('campo_gerentes').select('user_id, user:profiles(nome, email)').eq('campo_id', id));
    gerentesHtml = `<div class="caixa"><h2>Gerentes deste campo</h2>
      ${gs.length ? `<div class="tabela-box"><table><tbody>${gs.map((g) => `<tr><td>${esc(g.user?.nome || '')}</td><td>${esc(g.user?.email || '')}</td>
        <td><button class="btn sec mini" type="button" data-rm-gerente="${g.user_id}">Remover</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum gerente neste campo.</p>'}
      <form id="add-gerente" class="campos-form"><label>E-mail do gerente (já cadastrado no site)<input type="email" id="ag-email" required></label><button class="btn" type="submit">Liberar campo para este gerente</button></form></div>`;
  }
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>${esc(c.nome)}</h1>
    ${c.aprovado ? '' : '<p><span class="chip alerta">Aguardando aprovação do Admin Master</span> O campo e os eventos dele só aparecem no site depois da aprovação.</p>'}
    <a class="btn" href="#/painel/campo/${id}/financeiro">Financeiro do campo</a>
    <div class="caixa"><h2>Eventos</h2>
      ${eventos.length ? `<div class="tabela-box"><table><thead><tr><th>Evento</th><th>Data</th><th>Status</th><th>Vagas</th></tr></thead><tbody>
        ${eventos.map((e) => `<tr><td><a href="#/painel/evento/${e.id}">${esc(e.titulo)}</a></td><td>${dataBR(e.data_inicio)}</td>
        <td>${STATUS_EVENTO[e.status]}</td><td>${e.vagas - e.vagas_restantes} / ${e.vagas}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum evento neste campo.</p>'}
      <h3>Novo evento</h3>
      <form id="novo-evento"><div class="campos-form">
        <label>Título<input id="ne-titulo" required></label>
        <label>Modalidade<select id="ne-mod">${opcoes(MODALIDADES)}</select></label>
        <label>Data e hora<input type="datetime-local" id="ne-data" required></label>
        <label>Preço (R$)<input type="number" id="ne-preco" min="0" step="0.01" required></label>
        <label>Limite de vagas<input type="number" id="ne-vagas" min="1" step="1" required></label>
      </div><button class="btn" type="submit">Criar evento (rascunho)</button></form>
    </div>
    <div class="caixa"><h2>Dados do campo</h2>
      <form id="editar-campo"><div class="campos-form">
        <label>Nome<input id="c-nome" required value="${esc(c.nome)}"></label>
        <label>Endereço<input id="c-endereco" value="${esc(c.endereco || '')}"></label>
        <label>Cidade<input id="c-cidade" value="${esc(c.cidade || '')}"></label>
        <label>Chave Pix para receber<input id="c-pix" value="${esc(c.pix_chave || '')}"></label>
        <label>Nome do favorecido do Pix<input id="c-fav" value="${esc(c.pix_favorecido || '')}"></label>
      </div>
      <label>Descrição<textarea id="c-desc">${esc(c.descricao || '')}</textarea></label>
      <label class="inline"><input type="checkbox" id="c-ativo"${c.ativo ? ' checked' : ''}> Mostrar este campo no site</label>
      ${ehAdmin() ? `<label class="inline"><input type="checkbox" id="c-aprovado"${c.aprovado ? ' checked' : ''}> Campo aprovado pelo Admin Master</label>` : ''}
      <button class="btn" type="submit">Salvar dados do campo</button></form>
    </div>${gerentesHtml}`;
  $('#novo-evento').addEventListener('submit', async (ev) => {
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
  $('#editar-campo').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await q(sb.from('campos').update({ nome: $('#c-nome').value.trim(), endereco: $('#c-endereco').value.trim() || null, cidade: $('#c-cidade').value.trim() || null,
        pix_chave: $('#c-pix').value.trim() || null, pix_favorecido: $('#c-fav').value.trim() || null, descricao: $('#c-desc').value.trim() || null, ativo: $('#c-ativo').checked, ...(ehAdmin() ? { aprovado: $('#c-aprovado').checked } : {}) }).eq('id', id));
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
      <p class="vazio">Receitas e despesas ligadas a este evento são lançadas no <a href="#/painel/campo/${e.campo.id}/financeiro">financeiro do campo</a>.</p>
      <h3>Caixa da portaria (dinheiro)</h3>
      ${idsCaixa.length ? `<div class="tabela-box"><table><thead><tr><th>Quem recebeu</th><th>Ingressos</th><th>Total</th></tr></thead><tbody>
        ${idsCaixa.map((u) => { const l = emDinheiro.filter((i) => i.confirmado_por === u); return `<tr><td>${esc(nomesCaixa.find((n) => n.id === u)?.nome || 'Usuário')}</td><td>${l.length}</td><td>${brl(soma(l))}</td></tr>`; }).join('')}
        </tbody></table></div>` : '<p class="vazio">Nenhum pagamento em dinheiro confirmado.</p>'}</div>`;
    html += `<div class="stats">
        <div class="stat"><b>${validos.length} / ${e.vagas}</b><span>Vagas ocupadas</span></div>
        <div class="stat"><b>${pagos.length}</b><span>Pagos</span></div>
        <div class="stat"><b>${ings.filter((i) => i.status === 'aguardando_pagamento').length}</b><span>Aguardando</span></div>
        <div class="stat"><b>${ings.filter((i) => i.status === 'utilizado').length}</b><span>Entradas na portaria</span></div>
        <div class="stat"><b>${brl(pagos.reduce((s, i) => s + i.valor_centavos, 0))}</b><span>Recebido</span></div>
        <div class="stat"><b>${cols.length}</b><span>Colaboradores</span></div>
      </div>
      ${blocoFinanceiro}
      <div class="caixa"><h2>Ingressos</h2>
      ${ings.length ? `<div class="tabela-box"><table><thead><tr><th>Cliente</th><th>Contato</th><th>Pagamento</th><th>Status</th><th>Ações</th></tr></thead><tbody>
        ${ings.map((i) => `<tr><td>${esc(i.cliente?.nome || '')}</td><td>${esc(i.cliente?.telefone || '')}<br>${esc(i.cliente?.email || '')}</td>
          <td>${i.forma_pagamento === 'pix' ? 'Pix' : 'Dinheiro'} · ${brl(i.valor_centavos)}</td><td>${chipStatus(i.status)}${i.cancelado_motivo ? '<br>' + esc(i.cancelado_motivo) : ''}</td>
          <td><div class="acoes">${i.status === 'aguardando_pagamento' ? `<button class="btn mini" type="button" data-pagar="${i.id}">Confirmar pagamento</button>` : ''}
          ${i.comprovante_path ? `<button class="btn sec mini" type="button" data-ver-comp="${esc(i.comprovante_path)}">Ver comprovante</button>` : ''}
          ${i.status === 'aguardando_pagamento' || i.status === 'pago' ? `<button class="btn sec mini" type="button" data-cancelar="${i.id}" data-status="${i.status}">Cancelar</button>` : ''}</div></td></tr>`).join('')}
        </tbody></table></div>` : '<p class="vazio">Nenhum ingresso vendido ainda.</p>'}</div>
      <div class="caixa"><h2>Colaboradores do evento</h2>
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
      <div class="caixa"><h2>Dados do evento</h2>
      <form id="editar-evento"><div class="campos-form">
        <label>Título<input id="e-titulo" required value="${esc(e.titulo)}"></label>
        <label>Modalidade<select id="e-mod">${opcoes(MODALIDADES.includes(e.modalidade) ? MODALIDADES : [e.modalidade, ...MODALIDADES], e.modalidade)}</select></label>
        <label>Data e hora<input type="datetime-local" id="e-data" required value="${paraInput(e.data_inicio)}"></label>
        <label>Preço (R$)<input type="number" id="e-preco" min="0" step="0.01" required value="${(e.preco_centavos / 100).toFixed(2)}"></label>
        <label>Limite de vagas<input type="number" id="e-vagas" min="1" step="1" required value="${e.vagas}"></label>
        <label>Status<select id="e-status">${Object.entries(STATUS_EVENTO).map(([k, v]) => `<option value="${k}"${k === e.status ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <label>Sobre o jogo<textarea id="e-desc">${esc(e.descricao || '')}</textarea></label>
      <label>Regras (FPS, equipamentos, horários, etc.)<textarea id="e-regras">${esc(e.regras || '')}</textarea></label>
      <button class="btn" type="submit">Salvar evento</button></form></div>`;
  }
  app.innerHTML = html;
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
  $('#add-colab').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      const [u] = await q(sb.rpc('buscar_usuario_por_email', { p_email: $('#ac-email').value }));
      if (!u) return aviso('Nenhum cadastro com este e-mail. A pessoa precisa criar a conta no site primeiro.', true);
      await q(sb.from('evento_colaboradores').upsert({ evento_id: id, user_id: u.id, funcao: $('#ac-funcao').value.trim(), pode_ler_qr: $('#ac-qr').checked, adicionado_por: user.id }));
      aviso((u.nome || u.email) + ' adicionado ao evento.'); rotear();
    } catch (err) { falha(err); }
  });
  $('#editar-evento').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await q(sb.from('eventos').update({ titulo: $('#e-titulo').value.trim(), modalidade: $('#e-mod').value, data_inicio: new Date($('#e-data').value).toISOString(),
        preco_centavos: Math.round(parseFloat($('#e-preco').value) * 100), vagas: parseInt($('#e-vagas').value, 10), status: $('#e-status').value,
        descricao: $('#e-desc').value.trim() || null, regras: $('#e-regras').value.trim() || null }).eq('id', id));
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
  const lista = await q(sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(500));
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Usuários e papéis</h1>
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
    <div class="tabela-box"><table><thead><tr><th>Nome</th><th>Contato</th><th>Papel</th></tr></thead><tbody id="linhas"></tbody></table></div>`;
  const desenhar = () => {
    const termo = $('#busca').value.trim().toLowerCase();
    $('#linhas').innerHTML = lista.filter((u) => !termo || (u.nome + ' ' + u.email).toLowerCase().includes(termo)).map((u) => `<tr>
      <td>${esc(u.nome)}</td><td>${esc(u.email || '')}<br>${esc(u.telefone || '')}</td>
      <td><select aria-label="Papel de ${esc(u.nome)}" data-papel="${u.id}"${u.id === user.id ? ' disabled' : ''}>
      ${Object.entries(PAPEIS).map(([k, v]) => `<option value="${k}"${k === u.papel ? ' selected' : ''}>${v}</option>`).join('')}</select></td></tr>`).join('');
    $$('[data-papel]').forEach((s) => s.addEventListener('change', async () => {
      const u = lista.find((x) => x.id === s.dataset.papel);
      try { await q(sb.rpc('definir_papel', { p_user: u.id, p_papel: s.value })); u.papel = s.value; aviso('Papel de ' + u.nome + ' atualizado.'); }
      catch (err) { s.value = u.papel; falha(err); }
    }));
  };
  $('#busca').addEventListener('input', desenhar);
  desenhar();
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
    <p>Informe o e-mail do seu cadastro. Enviamos um link para você criar uma senha nova.</p>
    <form id="f"><label>E-mail<input type="email" id="email" required autocomplete="email"></label>
    <button class="btn" type="submit">Enviar link</button></form>
    <p><a href="#/entrar">Voltar ao login</a></p></div>`;
  $('#f').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const { error } = await sb.auth.resetPasswordForEmail($('#email').value.trim(), { redirectTo: location.origin + location.pathname });
    if (error) return falha(error);
    app.innerHTML = '<div class="caixa estreita"><h1>Confira seu e-mail</h1><p>Se este e-mail tiver cadastro, o link para criar uma senha nova chega em alguns minutos. Veja também a caixa de spam.</p><a class="btn sec" href="#/entrar">Voltar ao login</a></div>';
  });
}

function termos() {
  app.innerHTML = `<h1>Termo de responsabilidade e privacidade</h1>
    <p><span class="chip alerta">Modelo</span> Texto-base para revisão do organizador e de um advogado antes da divulgação.</p>
    <div class="caixa"><h2>Termo de responsabilidade do jogador</h2>
      <p class="regras">1. O airsoft é uma atividade com risco de lesões. Participo por vontade própria e assumo os riscos da prática.
2. Uso de óculos de proteção com vedação é obrigatório durante todo o jogo. Sigo as regras de segurança, os limites de FPS da modalidade e as orientações da organização e dos árbitros.
3. Declaro estar em condições de saúde para atividade física e não estar sob efeito de álcool ou drogas.
4. Sou responsável pelos meus equipamentos e pelos danos que eu causar a pessoas, ao campo ou a equipamentos de terceiros.
5. A organização pode retirar do jogo, sem reembolso, quem descumprir as regras de segurança.
6. A política de cancelamento e reembolso de cada evento é definida pelo organizador do campo.</p></div>
    <div class="caixa"><h2>Política de privacidade</h2>
      <p class="regras">Coletamos nome, telefone e e-mail para criar sua conta, emitir ingressos e permitir o contato do organizador do evento que você comprou.
Seus dados ficam visíveis apenas para você, para a administração da plataforma e para os organizadores dos eventos em que você tem ingresso.
Comprovantes de pagamento enviados ficam acessíveis somente a você e a quem confirma pagamentos do evento.
Você pode pedir a correção ou a exclusão dos seus dados pelo contato da organização.</p></div>
    <a class="btn sec" href="#/">Voltar ao início</a>`;
}

/* ---------------- Financeiro ---------------- */

async function financeiro(id) {
  if (!exigirLogin()) return;
  if (!(await q(sb.rpc('gerencia_campo', { p_campo: id })))) return negado('Este campo não está liberado para o seu login.');
  const [c, lancs, ings, evs] = await Promise.all([
    q(sb.from('campos').select('id, nome').eq('id', id).single()),
    q(sb.from('lancamentos').select('*').eq('campo_id', id).order('created_at', { ascending: false })),
    q(sb.from('ingressos').select('valor_centavos, pago_em, evento:eventos!inner(id, titulo, campo_id)').eq('evento.campo_id', id).in('status', ['pago', 'utilizado'])),
    q(sb.from('eventos').select('id, titulo').eq('campo_id', id).order('data_inicio', { ascending: false })),
  ]);
  const nomeEvento = (eid) => evs.find((e) => e.id === eid)?.titulo || '';
  app.innerHTML = `<a class="voltar" href="#/painel/campo/${id}">← ${esc(c.nome)}</a><h1>Financeiro</h1>
    <div class="linha"><label>Período (em branco = tudo)<input type="month" id="fin-mes"></label>
      <button class="btn sec mini" type="button" id="fin-csv">Exportar planilha (CSV)</button></div>
    <div class="stats" id="fin-stats"></div>
    <div class="caixa"><h2>Novo lançamento</h2>
      <form id="fin-novo"><div class="campos-form">
        <label>Tipo<select id="fl-tipo"><option value="despesa">Conta a pagar (despesa)</option><option value="receita">Receita (patrocínio e outras)</option></select></label>
        <label>Categoria<select id="fl-cat">${opcoes(CATEGORIAS.despesa)}</select></label>
        <label>Descrição<input id="fl-desc" required></label>
        <label>Valor (R$)<input type="number" id="fl-valor" min="0.01" step="0.01" required></label>
        <label>Vencimento<input type="date" id="fl-venc"></label>
        <label>Evento (opcional)<select id="fl-evento"><option value="">Sem evento</option>${evs.map((e) => `<option value="${e.id}">${esc(e.titulo)}</option>`).join('')}</select></label>
      </div>
      <label class="inline"><input type="checkbox" id="fl-pago"> Já está pago ou recebido</label>
      <button class="btn" type="submit">Lançar</button></form>
      <p class="vazio">Os ingressos pagos entram sozinhos como receita. Aqui você lança patrocínios, outras receitas e as contas do campo.</p></div>
    <div class="caixa"><h2>Lançamentos</h2>
      <div class="tabela-box"><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Valor</th><th>Situação</th><th>Ações</th></tr></thead><tbody id="fin-linhas"></tbody></table></div></div>`;
  let linhasCsv = [];
  const desenhar = () => {
    const mes = $('#fin-mes').value;
    const noMes = (d) => !mes || String(d || '').slice(0, 7) === mes;
    const L = lancs.filter((l) => noMes(l.pago ? l.pago_em : (l.vencimento || l.created_at)));
    const I = ings.filter((i) => noMes(i.pago_em ? paraInput(i.pago_em) : ''));
    const r = resumoFinanceiro(L, I);
    $('#fin-stats').innerHTML = `
      <div class="stat"><b>${brl(r.ingressos)}</b><span>Ingressos recebidos</span></div>
      <div class="stat"><b>${brl(r.outras)}</b><span>Patrocínio e outras</span></div>
      <div class="stat"><b>${brl(r.pagas)}</b><span>Despesas pagas</span></div>
      <div class="stat"><b>${brl(r.resultado)}</b><span>Resultado</span></div>
      <div class="stat"><b>${brl(r.aPagar)}</b><span>Contas a pagar</span></div>
      <div class="stat"><b>${brl(r.aReceber)}</b><span>A receber</span></div>`;
    const porEvento = new Map();
    I.forEach((i) => { const g = porEvento.get(i.evento.id) || { titulo: i.evento.titulo, n: 0, total: 0 }; g.n++; g.total += i.valor_centavos; porEvento.set(i.evento.id, g); });
    const hoje = paraInput(new Date()).slice(0, 10);
    linhasCsv = [['Data', 'Tipo', 'Descrição', 'Categoria', 'Evento', 'Valor (R$)', 'Situação']];
    let html = [...porEvento.values()].map((g) => {
      linhasCsv.push(['', 'Receita', `Ingressos (${g.n})`, 'Ingressos', g.titulo, (g.total / 100).toFixed(2).replace('.', ','), 'Recebido']);
      return `<tr><td></td><td>Ingressos pagos (${g.n}) · ${esc(g.titulo)}</td><td>Ingressos</td><td>${sinal(g.total)}</td><td><span class="chip ok">Recebido</span></td><td></td></tr>`;
    }).join('');
    html += L.map((l) => {
      const desp = l.tipo === 'despesa';
      const vencida = desp && !l.pago && l.vencimento && l.vencimento < hoje;
      const situacao = l.pago ? (desp ? 'Paga' : 'Recebida') : vencida ? 'Vencida' : (desp ? 'A pagar' : 'A receber');
      const data = l.pago ? l.pago_em : l.vencimento;
      linhasCsv.push([diaBR(data), desp ? 'Despesa' : 'Receita', l.descricao, l.categoria, nomeEvento(l.evento_id), ((desp ? -1 : 1) * l.valor_centavos / 100).toFixed(2).replace('.', ','), situacao]);
      return `<tr><td>${diaBR(data)}${!l.pago && l.vencimento ? '<br><span class="vazio">vencimento</span>' : ''}</td>
        <td>${esc(l.descricao)}${l.evento_id ? '<br><span class="vazio">' + esc(nomeEvento(l.evento_id)) + '</span>' : ''}</td><td>${esc(l.categoria)}</td>
        <td>${sinal((desp ? -1 : 1) * l.valor_centavos)}</td>
        <td><span class="chip ${l.pago ? 'ok' : vencida ? 'vermelho' : 'alerta'}">${situacao}</span></td>
        <td><div class="acoes"><button class="btn mini" type="button" data-fin-pago="${l.id}">${l.pago ? 'Desfazer' : desp ? 'Marcar como paga' : 'Marcar como recebida'}</button>
        <button class="btn sec mini" type="button" data-fin-del="${l.id}">Excluir</button></div></td></tr>`;
    }).join('');
    $('#fin-linhas').innerHTML = html || '<tr><td colspan="6" class="vazio">Nenhum lançamento neste período.</td></tr>';
    $$('[data-fin-pago]').forEach((b) => b.addEventListener('click', async () => {
      const l = lancs.find((x) => x.id === b.dataset.finPago);
      const novo = { pago: !l.pago, pago_em: l.pago ? null : paraInput(new Date()).slice(0, 10) };
      try { await q(sb.from('lancamentos').update(novo).eq('id', l.id)); Object.assign(l, novo); desenhar(); } catch (e) { falha(e); }
    }));
    $$('[data-fin-del]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.confirma !== '1') { b.dataset.confirma = '1'; b.textContent = 'Confirmar exclusão'; return; }
      try { await q(sb.from('lancamentos').delete().eq('id', b.dataset.finDel)); lancs.splice(lancs.findIndex((x) => x.id === b.dataset.finDel), 1); aviso('Lançamento excluído.'); desenhar(); } catch (e) { falha(e); }
    }));
  };
  desenhar();
  $('#fin-mes').addEventListener('change', desenhar);
  $('#fin-csv').addEventListener('click', () => baixarCsv(`financeiro-${c.nome.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, linhasCsv));
  $('#fl-tipo').addEventListener('change', () => { $('#fl-cat').innerHTML = opcoes(CATEGORIAS[$('#fl-tipo').value]); });
  $('#fin-novo').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const pago = $('#fl-pago').checked;
    try {
      const novo = await q(sb.from('lancamentos').insert({
        campo_id: id, evento_id: $('#fl-evento').value || null, tipo: $('#fl-tipo').value, categoria: $('#fl-cat').value,
        descricao: $('#fl-desc').value.trim(), valor_centavos: Math.round(parseFloat($('#fl-valor').value) * 100),
        vencimento: $('#fl-venc').value || null, pago, pago_em: pago ? paraInput(new Date()).slice(0, 10) : null, criado_por: user.id,
      }).select().single());
      lancs.unshift(novo); ev.target.reset(); $('#fl-cat').innerHTML = opcoes(CATEGORIAS.despesa);
      aviso('Lançamento registrado.'); desenhar();
    } catch (e) { falha(e); }
  });
}

async function financeiroGeral() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Apenas o Admin Master acessa esta área.');
  const [cs, lancs, ings] = await Promise.all([
    q(sb.from('campos').select('id, nome').order('nome')),
    q(sb.from('lancamentos').select('*')),
    q(sb.from('ingressos').select('valor_centavos, evento:eventos!inner(campo_id)').in('status', ['pago', 'utilizado'])),
  ]);
  const t = resumoFinanceiro(lancs, ings);
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Financeiro geral</h1>
    <div class="stats">
      <div class="stat"><b>${brl(t.ingressos + t.outras)}</b><span>Receitas</span></div>
      <div class="stat"><b>${brl(t.pagas)}</b><span>Despesas pagas</span></div>
      <div class="stat"><b>${brl(t.resultado)}</b><span>Resultado</span></div>
      <div class="stat"><b>${brl(t.aPagar)}</b><span>Contas a pagar</span></div>
    </div>
    <div class="caixa"><h2>Por campo</h2><div class="tabela-box"><table>
      <thead><tr><th>Campo</th><th>Ingressos</th><th>Outras receitas</th><th>Despesas pagas</th><th>Resultado</th><th>A pagar</th></tr></thead><tbody>
      ${cs.map((c) => { const r = resumoFinanceiro(lancs.filter((l) => l.campo_id === c.id), ings.filter((i) => i.evento.campo_id === c.id));
        return `<tr><td><a href="#/painel/campo/${c.id}/financeiro">${esc(c.nome)}</a></td><td>${brl(r.ingressos)}</td><td>${brl(r.outras)}</td><td>${brl(r.pagas)}</td><td>${sinal(r.resultado)}</td><td>${brl(r.aPagar)}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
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

/* ---------------- Rotas ---------------- */

const ID = '([0-9a-f-]{36})';
const rotas = AREA === 'site' ? [
  [/^\/?$/, home], [/^\/campos$/, campos], [new RegExp(`^/campo/${ID}$`), campo], [new RegExp(`^/evento/${ID}$`), evento],
  [/^\/entrar$/, entrar], [/^\/cadastro$/, cadastro], [/^\/ingressos$/, ingressos], [/^\/senha$/, senha],
  [/^\/recuperar$/, recuperar], [/^\/termos$/, termos],
] : [
  [/^\/?$/, painel], [/^\/painel$/, painel], [/^\/entrar$/, entrar], [/^\/senha$/, senha],
  [/^\/recuperar$/, recuperar], [new RegExp(`^/painel/campo/${ID}/financeiro$`), financeiro],
  ...(AREA === 'admin' ? [[/^\/painel\/usuarios$/, usuarios], [/^\/painel\/financeiro$/, financeiroGeral], [/^\/painel\/historico$/, historico]] : []),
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
carregarSessao().then(() => { if (RECUPERANDO && user) location.hash = '#/senha'; else rotear(); });
