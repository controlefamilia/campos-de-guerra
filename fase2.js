/* Fase 2: venda (lotes, grupo nominativo, lista de espera, estorno), portaria completa, estoque,
   ocorrências, fechamento e conciliação. Usa os utilitários de app.js. */

let PRECOS = (() => { try { return JSON.parse(localStorage.getItem('cdb-cache:precos'))?.valor || {}; } catch { return {}; } })();
const precoDe = (e) => (PRECOS[e.id] ?? e.preco_centavos);
// Preço do lote atual: uma consulta só, que começa junto com a abertura da página e vale por 1 minuto
// (antes cada tela esperava essa consulta terminar para só então buscar o resto)
let PRECOS_EM = 0, PRECOS_BUSCA = null;
function carregarPrecos(forcar = false) {
  if (!forcar && PRECOS_EM && Date.now() - PRECOS_EM < 60000) return Promise.resolve();
  if (PRECOS_BUSCA) return PRECOS_BUSCA;
  PRECOS_BUSCA = q(sb.rpc('precos_atuais'))
    .then((l) => { PRECOS = Object.fromEntries(l.map((p) => [p.evento_id, p.preco_centavos])); PRECOS_EM = Date.now(); try { guardarCache('precos', PRECOS); } catch { /* sem cache */ } })
    .catch(() => { PRECOS = PRECOS || {}; })
    .finally(() => { PRECOS_BUSCA = null; });
  return PRECOS_BUSCA;
}
const pagto = (f) => ({ pix: 'Pix', dinheiro: 'Dinheiro', credito: 'Crédito', debito: 'Débito' }[f] || 'Dinheiro');
const reais = (id) => Math.round(parseFloat(($(id).value || '0').replace(',', '.')) * 100);
const numOpcoes = (n, sel = 1) => Array.from({ length: Math.max(n, 1) }, (_, i) => `<option${i + 1 === sel ? ' selected' : ''}>${i + 1}</option>`).join('');
const TIPOS_OCORRENCIA = { seguranca: 'Segurança', atendimento: 'Atendimento / primeiros socorros', conduta: 'Conduta', equipamento: 'Equipamento', outro: 'Outro' };
const GRAVIDADES = { leve: 'Leve', media: 'Média', grave: 'Grave' };
const STATUS_ESPERA = { aguardando: 'Aguardando', convocado: 'Vaga reservada', atendido: 'Comprou', saiu: 'Saiu da lista', expirado: 'Prazo vencido' };
// Confirmação em dois toques para ações que não têm volta
function doisToques(b, texto) { if (b.dataset.confirma === '1') return true; b.dataset.confirma = '1'; b.textContent = texto; return false; }

/* ---------------- Página do evento: compra ---------------- */

async function evento(id) {
  const e = await q(sb.from('vitrine_eventos').select('*').eq('id', id).maybeSingle());
  if (!e) return negado('Jogo não encontrado.');
  enderecoComNome(urlJogo(e)); window.PAGINA_ID = id;
  tituloPagina(`${e.titulo} · ${e.campo_nome}`);
  const [lotes, extra, espera, reservas] = await Promise.all([
    q(sb.rpc('lotes_do_evento', { p_evento: id })),
    q(sb.from('eventos').select('limite_por_pessoa, campo:campos(pix_automatico)').eq('id', id).maybeSingle()),
    user ? q(sb.from('lista_espera').select('*').eq('evento_id', id).eq('cliente_id', user.id).in('status', ['aguardando', 'convocado'])).catch(() => []) : [],
    user ? q(sb.from('ingressos').select('id').eq('evento_id', id).eq('status', 'aguardando_pagamento').or(`cliente_id.eq.${user.id},comprador_id.eq.${user.id}`).limit(1)).catch(() => []) : [],
  ]);
  const limite = extra?.limite_por_pessoa || 4;
  const online = !!extra?.campo?.pix_automatico && typeof comTaxa === 'function';
  const minha = espera[0];
  const chamado = !!minha && minha.status === 'convocado' && new Date(minha.expira_em) > new Date();
  const naFila = !!minha && !chamado;
  const passou = new Date(e.data_inicio) <= new Date();
  const ativos = lotes.filter((l) => l.ativo);
  const aVenda = ativos.filter((l) => l.disponivel);
  const livres = e.vagas_restantes + (chamado ? minha.quantidade : 0);
  const proximo = ativos.find((l) => !l.disponivel && l.inicio_venda && new Date(l.inicio_venda) > new Date());
  const precoBase = ativos.length ? (aVenda[0] || ativos[0]).preco_centavos : e.preco_centavos;
  const formEspera = `<form id="espera"><p><span class="chip vermelho">Vagas esgotadas</span></p>
      <p>Entre na lista de espera. Se uma vaga abrir, ela fica reservada para você por 24 horas e o aviso aparece em Meus ingressos.</p>
      <label>Quantas vagas você quer?<select id="esp-qtd">${numOpcoes(limite)}</select></label>
      <button class="btn" type="submit">Entrar na lista de espera</button></form>`;
  let compra;
  if (passou || e.status === 'encerrado') compra = '<p><span class="chip cinza">Jogo encerrado</span> Este jogo já aconteceu e fica aqui como histórico.</p>';
  else if (e.status !== 'publicado') compra = '<p><span class="chip vermelho">Vendas encerradas</span></p>';
  // Venda pelo site e app vai até 1 hora antes do jogo; depois disso, só na portaria
  else if (new Date(e.data_inicio).getTime() - 3600e3 <= Date.now()) compra = '<p><span class="chip alerta">Venda online encerrada</span></p><p>Olá, você não consegue mais comprar online. Adquira seu ingresso na portaria do jogo.</p>';
  else if (!user) compra = livres <= 0 ? '<p><span class="chip vermelho">Vagas esgotadas</span></p><button class="btn" id="entrar-comprar" type="button">Entrar na lista de espera</button>'
    : `${aVenda.length > 1 ? `<div class="lotes-ver">${aVenda.map((l) => `<span class="chip">${esc(l.nome)} · ${brl(l.preco_centavos)}</span>`).join('')}</div>` : ''}${ativos.length && !aVenda.length ? '<p><span class="chip vermelho">Vendas fechadas no momento</span></p>' : '<button class="btn grande" id="entrar-comprar" type="button">Comprar ingresso</button>'}`;
  else if (ehAdmin()) compra = '<p><span class="chip alerta">Conta Admin</span> A conta Admin Master não compra ingressos. Para jogar, saia e entre com a sua conta de jogador.</p>';
  else if (perfil?.responsavel_id) compra = '<p>O ingresso de menor de idade é comprado pelo responsável, na conta dele.</p>';
  else if (reservas?.length) compra = '<p><span class="chip alerta">Reserva aguardando pagamento</span></p><p>Você já tem uma reserva neste jogo. Pague por ela (ou cancele) antes de fazer outra compra.</p><a class="btn" href="#/ingressos">Ver e pagar minha reserva</a>';
  else if (naFila) {
    const pos = await q(sb.rpc('minha_posicao_espera', { p_evento: id }));
    compra = `<p><span class="chip alerta">Lista de espera</span></p><p>Você está na lista de espera${pos ? `, na posição ${pos}` : ''}, pedindo ${minha.quantidade} ${minha.quantidade > 1 ? 'vagas' : 'vaga'}. Quando a vaga abrir, o aviso aparece em Meus ingressos.</p>
      <button class="btn sec" type="button" id="sair-espera">Sair da lista de espera</button>`;
  } else if (livres <= 0) compra = formEspera;
  else if (ativos.length && !aVenda.length) compra = `<p><span class="chip vermelho">Vendas fechadas no momento</span></p>${proximo ? `<p>O lote ${esc(proximo.nome)} (${brl(proximo.preco_centavos)}) abre em ${dataBR(proximo.inicio_venda)}.</p>` : ''}`;
  else {
    compra = `<form id="comprar">
      ${chamado ? `<div class="pix"><b>Chegou a sua vez</b><span>${minha.quantidade} ${minha.quantidade > 1 ? 'vagas reservadas' : 'vaga reservada'} para você até ${dataBR(minha.expira_em)}.</span></div>` : ''}
      ${aVenda.length ? `<div class="grupo-radio"><b>Ingresso</b>${aVenda.map((l, i) => `<label class="inline"><input type="radio" name="lote" value="${l.id}" data-preco="${l.preco_centavos}"${i ? '' : ' checked'}> <span>${esc(l.nome)} · ${brl(l.preco_centavos)}${l.quantidade ? ` <span class="vazio">(restam ${l.quantidade - l.vendidos})</span>` : ''}${l.fim_venda ? ` <span class="vazio">até ${dataBR(l.fim_venda)}</span>` : ''}</span></label>`).join('')}</div>` : ''}
      <div class="operadores-compra"><b>Quem vai jogar</b><div id="lista-op"></div>
        <div class="busca-op"><label>Comprar também para outro operador cadastrado<input id="op-termo" type="search" placeholder="Digite o nome, nick ou #número" autocomplete="off" autocapitalize="none"></label><button class="btn sec mini" type="button" id="op-add">Adicionar</button></div>
        <div class="acoes" id="op-deps"></div></div>
      ${online ? `<div class="grupo-radio formas-online"><b>Como você vai pagar</b>
        <label class="inline"><input type="radio" name="metodo" value="pix" checked> Pix</label>
        <label class="inline"><input type="radio" name="metodo" value="debito"> Cartão de débito</label>
        <label class="inline"><input type="radio" name="metodo" value="credito"> Cartão de crédito</label>
        <span class="vazio">Pagamento em dinheiro só na portaria do evento.</span></div>
        <div id="conta-compra"></div>`
      : `<div class="grupo-radio"><b>Pagamento</b><label class="inline"><input type="radio" name="forma" value="pix" checked> Pix (pague agora, o organizador confirma)</label>
      <span class="vazio">Pagamento em dinheiro só na portaria do evento.</span></div>`}
      <p class="total-compra">Total: <b id="total"></b></p>
      <label class="inline"><input type="checkbox" id="aceite-compra" required> <span>Li e aceito o <a href="#/termos" target="_blank">termo de responsabilidade</a> e a <a href="#/cancelamento" target="_blank">política de cancelamento</a>, e confirmo que os participantes conhecem e aceitam o termo; menores de idade só com o responsável legal cadastrado no site</span></label>
      <button class="btn grande" type="submit">Garantir ${'vaga'}</button>
    </form>`;
  }
  const bloco = (rot, v) => (v ? `<div class="caixa"><h2>${rot}</h2><p class="regras">${esc(v)}</p></div>` : '');
  app.innerHTML = `${cabecaDetalhe({ foto: e.banner_path || e.campo_banner_path ? urlMidia(e.banner_path || e.campo_banner_path) : '', voltar: { href: e.campo_slug ? '/' + e.campo_slug : '/campo/' + e.campo_id, texto: e.campo_nome }, etiqueta: e.modalidade, titulo: e.titulo, data: e.data_inicio,
      linhas: [`<a href="${e.campo_slug ? '/' + e.campo_slug : '/campo/' + e.campo_id}">${esc(e.campo_nome)}</a>${localTxt(e.campo_cidade, e.campo_uf) ? ' · ' + esc(localTxt(e.campo_cidade, e.campo_uf)) : ''}`, `Início: ${dataBR(e.data_inicio)}${e.data_fim ? ' · Término: ' + dataBR(e.data_fim) : ''}`] })}
    <div class="duas">
      <div class="caixa busca"><p class="rotulo">// Garanta sua vaga</p><div class="linha"><span class="preco grande">${brl(precoBase)}</span><span class="chip cinza">${Math.max(e.vagas_restantes, 0)} de ${e.vagas} vagas</span></div>${compra}</div>
      <div id="formato-publico"></div>
      <div id="quadro-times"></div>
      <div class="caixa"><h2>Como chegar</h2>${e.campo_endereco ? `<p>${esc(e.campo_endereco)}</p>` : ''}
        ${blocoMapa({ latitude: e.campo_latitude, longitude: e.campo_longitude, endereco: e.campo_endereco, cidade: e.campo_cidade, uf: e.campo_uf })}
        <div class="acoes">${passou ? '' : '<button class="btn sec mini" type="button" id="ics">Adicionar ao meu calendário</button>'}<button class="btn sec mini" type="button" id="compartilhar-evento">Compartilhar o jogo</button></div></div>
    </div>
    ${(e.aceita_iniciante || e.campo_aluga_equipamento) ? `<div class="acoes">${e.aceita_iniciante ? '<span class="chip ok">Recebe iniciantes</span>' : ''}${e.campo_aluga_equipamento ? '<span class="chip ok">Campo aluga equipamento</span>' : ''}</div>` : ''}
    ${blocoLimitesCampo({ id: e.campo_id, limites_fps: e.limites_fps }, { titulo: 'Limites de FPS deste jogo', nota: e.limites_proprios ? 'Regras próprias deste jogo.' : 'Este jogo usa o padrão do campo.', link: `#/calculadora?evento=${e.id}` })}
    <div id="mapa-evento"></div>
    ${bloco('Sobre o jogo', e.descricao)}${bloco('Briefing', e.briefing)}${bloco('Regras', e.regras)}${bloco('Checklist de equipamentos', e.checklist)}`;
  if (typeof quadroDeTimes === 'function') quadroDeTimes(id, $('#quadro-times')).catch(() => {});
  if (typeof formatoPublico === 'function') formatoPublico(id, $('#formato-publico')).catch(() => {});
  $('#ics')?.addEventListener('click', () => baixarIcs(e));
  blocoResultado(id).catch(() => {});
  if (user) blocoMapaMissao('#mapa-evento', id).catch(() => {});
  rastrear('ver_evento', { id, nome: e.titulo, centavos: precoBase });
  $('#entrar-comprar')?.addEventListener('click', () => {
    sessionStorage.setItem('voltar', hashAtual());
    abrirModal(`<p class="rotulo">// Cadastro obrigatório</p><h2>Crie sua conta para comprar</h2>
      <p>Todo ingresso é nominal: para comprar, cada pessoa precisa ter cadastro no Airsoft Base Brasil. Leva 1 minuto.</p>
      <p class="vazio">Depois da compra, o ingresso aparece no site, no app e chega no seu e-mail.</p>
      <div class="acoes"><a class="btn" href="#/cadastro" data-fechar>Criar conta</a><a class="btn sec" href="#/entrar" data-fechar>Já tenho conta</a></div>
      <button class="btn sec mini" type="button" data-fechar>Agora não</button>`);
    $$('.modal-rede [data-fechar]').forEach((b) => b.addEventListener('click', fecharModal));
  });
  $('#compartilhar-evento').addEventListener('click', () => compartilharLink(urlJogo(e), `${e.titulo} · ${e.campo_nome}`, `Bora jogar? ${e.titulo} em ${e.campo_nome}, ${dataBR(e.data_inicio)}.`));
  const ligarEspera = () => $('#espera')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await q(sb.rpc('entrar_lista_espera', { p_evento: id, p_quantidade: parseInt($('#esp-qtd').value, 10) })); aviso('Você entrou na lista de espera.'); rotear(); } catch (err) { falha(err); }
  });
  ligarEspera();
  $('#sair-espera')?.addEventListener('click', async (ev) => {
    if (!doisToques(ev.target, 'Toque de novo para sair da lista')) return;
    try { await q(sb.rpc('sair_lista_espera', { p_evento: id })); aviso('Você saiu da lista de espera.'); rotear(); } catch (err) { falha(err); }
  });
  const form = $('#comprar');
  if (!form) return;
  // Times do jogo: o Comando define se é automático, se o jogador escolhe aqui ou se a equipe monta no campo
  const modoT = (await q(sb.from('eventos').select('escolha_time').eq('id', id).maybeSingle()).catch(() => null))?.escolha_time;
  const timesC = modoT === 'online' ? await q(sb.rpc('times_do_jogo', { p_evento: id })).catch(() => []) : [];
  const caixaOp = $('.operadores-compra', form);
  if (modoT === 'online' && timesC.length) {
    caixaOp.insertAdjacentHTML('afterend', `<div class="grupo-radio times-compra"><b>Escolha seu time</b>${timesC.map((t) => { const cheio = t.vagas && t.ocupadas >= t.vagas;
      return `<label class="inline"><input type="radio" name="time-compra" value="${t.id}"${cheio ? ' disabled' : ''}> <span><i class="tm-ponto" style="background:${esc(t.cor)}"></i>${esc(t.nome)} <span class="vazio">${t.ocupadas}${t.vagas ? '/' + t.vagas : ''}${cheio ? ' · completo' : ''}</span></span></label>`; }).join('')}
      <span class="vazio">Vale para todos desta compra. O Comando pode reorganizar os times para equilibrar o jogo.</span></div>`);
  } else if (modoT === 'automatico' || modoT === 'campo' || modoT === 'nenhuma') {
    caixaOp.insertAdjacentHTML('afterend', `<p class="vazio times-compra">${modoT === 'automatico' ? 'Times automáticos: você entra no time com menos gente. O Comando pode reorganizar depois.' : 'Os times deste jogo são montados pela equipe do campo, depois da entrada pela portaria.'}</p>`);
  }
  const precoAtual = () => { const r = $('input[name=lote]:checked'); return r ? +r.dataset.preco : e.preco_centavos; };
  const maxOp = Math.max(1, Math.min(limite, livres));
  const ops = [{ id: user.id, nome: perfil?.nome || 'Você', eu: true }];
  const deps = (await q(sb.rpc('meus_dependentes')).catch(() => [])).filter((d) => d.menor_status === 'aprovado' && d.login_liberado);
  const desenhar = () => {
    $('#lista-op').innerHTML = ops.length ? ops.map((o, i) => `<div class="op-item"><span><b>${esc(o.nome)}</b>${o.eu ? ' <span class="vazio">(você)</span>' : o.nickname ? ` <span class="vazio">@${esc(o.nickname)}</span>` : ''}${o.menor ? ' <span class="chip alerta">Menor</span>' : ''}</span>
      <button class="btn sec mini" type="button" data-op-tirar="${i}">Tirar</button></div>`).join('') : '<p class="vazio">Adicione ao menos um operador.</p>';
    const livresDeps = deps.filter((d) => !ops.some((o) => o.id === d.id));
    $('#op-deps').innerHTML = (ops.some((o) => o.eu) ? '' : '<button class="btn sec mini" type="button" data-op-eu>+ Eu também vou jogar</button>')
      + livresDeps.map((d) => `<button class="btn sec mini" type="button" data-op-dep="${d.id}">+ ${esc(d.nome)} (dependente)</button>`).join('');
    const metodo = $('input[name=metodo]:checked')?.value;
    if (online && metodo && metodo !== 'dinheiro') {
      const c = comTaxa(precoAtual() * ops.length, metodo, ops.length);
      $('#conta-compra').innerHTML = contaTaxa(precoAtual() * ops.length, metodo, ops.length);
      $('#total').textContent = brl(c.total); $('#total').closest('.total-compra').hidden = true;
    } else { if ($('#total').closest('.total-compra')) $('#total').closest('.total-compra').hidden = false; if ($('#conta-compra')) $('#conta-compra').innerHTML = ''; $('#total').textContent = brl(precoAtual() * ops.length); }
    $('button[type=submit]', form).textContent = ops.length > 1 ? `Garantir ${ops.length} vagas` : 'Garantir a vaga';
    $$('[data-op-tirar]').forEach((b) => b.addEventListener('click', () => { ops.splice(+b.dataset.opTirar, 1); desenhar(); }));
    $('[data-op-eu]')?.addEventListener('click', () => { if (ops.length >= maxOp) return aviso(`Limite de ${maxOp} ingressos nesta compra.`, true); ops.unshift({ id: user.id, nome: perfil?.nome || 'Você', eu: true }); desenhar(); });
    $$('[data-op-dep]').forEach((b) => b.addEventListener('click', () => {
      if (ops.length >= maxOp) return aviso(`Limite de ${maxOp} ingressos nesta compra.`, true);
      const d = deps.find((x) => x.id === b.dataset.opDep); ops.push({ id: d.id, nome: d.nome, nickname: d.nickname, menor: true }); desenhar();
    }));
  };
  const adicionar = async (escolhido) => {
    const termo = escolhido || $('#op-termo').value.trim();
    if (termo.length < 2) return aviso('Digite o nome, nick ou #número do operador e toque nele na lista.', true);
    if (ops.length >= maxOp) return aviso(`Limite de ${maxOp} ingressos nesta compra.`, true);
    try {
      const r = (await q(sb.rpc('buscar_operador_compra', { p_termo: termo })))[0];
      if (!r) return aviso('Nenhum operador com esse nickname ou e-mail. A pessoa precisa ter cadastro no site.', true);
      if (r.impedimento) return aviso(r.impedimento, true);
      if (ops.some((o) => o.id === r.id)) return aviso('Este operador já está na compra.', true);
      ops.push({ id: r.id, nome: r.nome, nickname: r.nickname, menor: r.menor, eu: r.id === user.id });
      $('#op-termo').value = ''; desenhar();
    } catch (err) { falha(err); }
  };
  $('#op-add').addEventListener('click', () => adicionar());
  sugestoesPessoa($('#op-termo'), { aoEscolher: (p) => adicionar(p.id) });
  $('#op-termo').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); adicionar(); } });
  desenhar();
  $$('input[name=lote], input[name=metodo]').forEach((r) => r.addEventListener('change', desenhar));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!ops.length) return aviso('Adicione ao menos um operador.', true);
    const timeSel = $('input[name=time-compra]:checked', form)?.value;
    if ($('input[name=time-compra]', form) && !timeSel) return aviso('Escolha o seu time.', true);
    const botao = $('button[type=submit]', form); botao.disabled = true;
    const precoSel = Number($('input[name=lote]:checked')?.dataset.preco ?? precoBase);
    rastrear('iniciar_compra', { id, nome: e.titulo, centavos: precoSel * ops.length, qtd: ops.length });
    try {
      const metodo = $('input[name=metodo]:checked')?.value;
      const forma = online ? (metodo === 'dinheiro' ? 'dinheiro' : 'pix') : $('input[name=forma]:checked').value;
      if (online && metodo !== 'dinheiro') { try { sessionStorage.setItem('pagar-agora', JSON.stringify({ evento: id, metodo, em: Date.now() })); } catch { /* segue */ } }
      const novos = await q(sb.rpc('comprar_ingressos', { p_evento: id, p_forma: forma, p_titulares: ops.map((o) => o.id), p_lote: $('input[name=lote]:checked')?.value || null }));
      if (timeSel) {
        let falhou = '';
        for (const ing of novos || []) { try { await q(sb.rpc('escolher_time', { p_ingresso: ing.id, p_time: timeSel })); } catch (err) { falhou = err.message; } }
        if (falhou) aviso(falhou + ' Escolha outro time em Meus ingressos.', true);
      }
      rastrear('reservar', { id, nome: e.titulo, centavos: precoSel * ops.length, qtd: ops.length, transacao: id + ':' + Date.now() });
      aviso(ops.length > 1 ? 'Vagas reservadas. Veja o pagamento em Meus ingressos.' : 'Vaga reservada. Veja o pagamento em Meus ingressos.');
      ir('#/ingressos');
    } catch (err) {
      falha(err); botao.disabled = false;
      if (/lista de espera|esgotad/i.test(err.message || '')) { form.outerHTML = formEspera; ligarEspera(); }
    }
  });
}

/* ---------------- Pix copia e cola e WhatsApp ---------------- */

function crc16Pix(s) {
  let c = 0xFFFF;
  for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
function cpfValido(d) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +d[9] && dv(10) === +d[10];
}
// Chave como o banco espera: e-mail e chave aleatória como estão; CPF/CNPJ só números; telefone com +55
function chavePixPadrao(chave) {
  const k = String(chave || '').trim();
  if (k.includes('@') || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return k;
  const d = k.replace(/\D/g, '');
  if (k.startsWith('+')) return '+' + d;
  if (d.length === 14 || cpfValido(d)) return d;
  if (d.length === 10 || d.length === 11) return '+55' + d;
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return '+' + d;
  return k;
}
function pixBrCode({ chave, nome, cidade, centavos }) {
  const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
  const limpo = (s, max) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim().toUpperCase().slice(0, max);
  const corpo = campo('00', '01') + campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chavePixPadrao(chave)))
    + campo('52', '0000') + campo('53', '986') + (centavos > 0 ? campo('54', (centavos / 100).toFixed(2)) : '')
    + campo('58', 'BR') + campo('59', limpo(nome, 25) || 'CAMPO') + campo('60', limpo(String(cidade || '').split(' - ')[0], 15) || 'BRASIL')
    // Identificador sempre "***": muitos bancos recebedores (Mercado Pago, PicPay, Nubank...) recusam Pix de chave fixa
    // com identificador próprio. O código da reserva vai na tela e na mensagem do comprovante.
    + campo('62', campo('05', '***')) + '6304';
  return corpo + crc16Pix(corpo);
}
const linkWhats = (numero, texto) => `https://wa.me/${String(numero).replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;

/* ---------------- Meus ingressos ---------------- */

async function ingressos() {
  if (!exigirLogin()) return;
  const [lista, esperas, classesJogo] = await Promise.all([
    q(sb.from('ingressos').select('*, lote:lotes(nome), evento:eventos(titulo, data_inicio, modalidade, status, campo:campos(nome, endereco, cidade, pix_chave, pix_favorecido, whatsapp, pix_automatico, classes_aceitas))').or(`cliente_id.eq.${user.id},comprador_id.eq.${user.id}`).order('created_at', { ascending: false })),
    q(sb.from('lista_espera').select('*, evento:eventos(titulo, data_inicio, slug, campo:campos(slug))').eq('cliente_id', user.id).in('status', ['aguardando', 'convocado']).order('created_at')),
    q(sb.from('classes_jogo').select('chave, nome').eq('ativo', true).order('ordem')),
  ]);
  const agora = new Date();
  const avisos = esperas.map((w) => (w.status === 'convocado' && new Date(w.expira_em) > agora
    ? `<div class="caixa destaque"><span class="chip ok">Vaga liberada</span><h3>${esc(w.evento.titulo)}</h3>
        <p>${w.quantidade} ${w.quantidade > 1 ? 'vagas reservadas' : 'vaga reservada'} para você até ${dataBR(w.expira_em)}. Depois disso, a vez passa para a próxima pessoa.</p>
        <a class="btn" href="${urlJogo({ id: w.evento_id, slug: w.evento?.slug, campo_slug: w.evento?.campo?.slug })}">Garantir agora</a></div>`
    : `<div class="caixa"><span class="chip alerta">Lista de espera</span><h3>${esc(w.evento.titulo)}</h3>
        <p class="vazio">${dataBR(w.evento.data_inicio)} · ${w.quantidade} ${w.quantidade > 1 ? 'vagas' : 'vaga'}. O aviso aparece aqui quando a vaga abrir.</p>
        <a class="btn sec mini" href="${urlJogo({ id: w.evento_id, slug: w.evento?.slug, campo_slug: w.evento?.campo?.slug })}">Ver jogo</a></div>`)).join('');
  app.innerHTML = `${capaPagina('ingressos', 'Sua vaga', 'Meus ingressos', 'QR Code, pagamento e dados de cada participante.')}<div id="em-jogo"></div><div id="meus-times"></div>${avisos}
    ${lista.length ? lista.map((i) => {
      const c = i.evento.campo;
      const expirada = i.status === 'aguardando_pagamento' && i.expira_em && new Date(i.expira_em) < agora;
      const eventoCancelado = i.evento.status === 'cancelado';
      const souComprador = (i.comprador_id || i.cliente_id) === user.id, souTitular = i.cliente_id === user.id;
      // QR de entrada só depois do pagamento (no dinheiro, ele é mostrado na portaria para pagar lá)
      const mostraQr = !eventoCancelado && (i.status === 'pago' || i.status === 'utilizado' || (i.status === 'aguardando_pagamento' && i.forma_pagamento === 'dinheiro'));
      const qrEmEspera = !eventoCancelado && i.status === 'aguardando_pagamento' && i.forma_pagamento === 'pix';
      const futuro = new Date(i.evento.data_inicio) > agora;
      const irmaos = i.compra_id ? lista.filter((x) => x.compra_id === i.compra_id && x.status === 'aguardando_pagamento' && (x.comprador_id || x.cliente_id) === user.id) : [];
      const grupo = irmaos.length > 1 ? `<span><b>Esta compra tem ${irmaos.length} ingressos: total ${brl(irmaos.reduce((s, x) => s + x.valor_centavos, 0))}.</b> Pode pagar tudo em um Pix só e enviar o mesmo comprovante.</span>` : '';
      const editavel = futuro && !eventoCancelado && (i.status === 'aguardando_pagamento' || i.status === 'pago');
      let pagamento = '';
      if (eventoCancelado && (i.status === 'pago' || i.status === 'utilizado')) {
        pagamento = `<div class="pix"><b>Jogo cancelado pelo organizador</b><span>O valor pago (${brl(i.valor_centavos)}) será devolvido por ${esc(c.nome)}. Você recebe um aviso quando a devolução for registrada.</span></div>`;
      } else if (i.status === 'aguardando_pagamento' && !souComprador) {
        pagamento = '<div class="pix"><span>Aguardando o pagamento de quem comprou este ingresso para você.</span></div>';
      } else if (i.status === 'aguardando_pagamento' && i.forma_pagamento === 'pix') {
        const compra = irmaos.length > 1 ? irmaos : [i];
        const total = compra.reduce((s, x) => s + x.valor_centavos, 0);
        const codigoCompra = 'CDB' + String(i.compra_id || i.id).replace(/-/g, '').slice(0, 10).toUpperCase();
        const nomes = compra.map((x) => x.participante_nome).filter(Boolean).join(', ');
        const msg = `Olá! Paguei o Pix da reserva ${codigoCompra}: ${i.evento.titulo} (${dataBR(i.evento.data_inicio)}). ${compra.length > 1 ? 'Participantes' : 'Participante'}: ${nomes}. Valor: ${brl(total)}. Segue o comprovante.`;
        const whats = c.whatsapp ? `<a class="btn" href="${esc(linkWhats(c.whatsapp, msg))}" target="_blank" rel="noopener">Enviar comprovante no WhatsApp</a>` : '<span>Envie o comprovante ao organizador do campo.</span>';
        if (compra[0].id !== i.id) pagamento = `<div class="pix"><span>Pagamento feito junto com a reserva ${codigoCompra}, no total de ${brl(total)}.</span></div>`;
        else if (c.pix_automatico) {
          pagamento = `<div class="pix"><b>Pague online: ${compra.length > 1 ? compra.length + ' ingressos' : 'ingresso'} de ${brl(total)} + Taxa Administrativa do Site</b>
             <span>Escolha a forma de pagamento. Confirmação automática: assim que o pagamento cair, o QR de entrada aparece aqui e chega no seu e-mail.</span>
             ${opcoesPagamentoOnline(i.id, total, i.evento_id || i.evento?.id || '', compra.length)}</div>`;
        } else if (c.pix_chave) {
          const copia = pixBrCode({ chave: c.pix_chave, nome: c.pix_favorecido || c.nome, cidade: c.cidade, centavos: total, txid: codigoCompra });
          pagamento = `<div class="pix"><b>Pague ${brl(total)} via Pix</b>${compra.length > 1 ? `<span>Um Pix só para os ${compra.length} ingressos desta reserva.</span>` : ''}
             <span>Pix copia e cola:</span><code class="pix-copia">${esc(copia)}</code>
             <button class="btn sec mini" type="button" data-copiar="${esc(copia)}">Copiar código Pix</button>
             <span>QR Code do Pix (abra o app do banco e aponte a câmera):</span><div class="qr pix-qr" data-pix-qr="${esc(copia)}" role="img" aria-label="QR Code para pagar o Pix"></div>
             <span>Chave: ${esc(c.pix_chave)}${c.pix_favorecido ? ' · ' + esc(c.pix_favorecido) : ''} · Reserva ${codigoCompra}</span>
             ${whats}
             <span>O ingresso é liberado quando a equipe do campo confirmar o pagamento.</span></div>`;
        } else pagamento = `<div class="pix"><b>Pague ${brl(total)} via Pix</b><span>O campo ainda não cadastrou a chave Pix. Fale com a organização para combinar o pagamento.</span>${whats}</div>`;
      } else if (i.status === 'aguardando_pagamento') {
        pagamento = `<div class="pix">Leve ${brl(i.valor_centavos)} em dinheiro e pague na portaria, mostrando este QR Code.${grupo}</div>`;
      }
      return `<div class="caixa ingresso">
        ${mostraQr ? `<div class="qr-entrada"><div class="qr" data-qr="${i.codigo}" role="img" aria-label="QR Code de entrada"></div><span>QR de entrada · ${String(i.codigo).slice(0, 8).toUpperCase()}</span></div>` : qrEmEspera ? '<div class="qr-espera">O QR de entrada aparece aqui quando o pagamento for confirmado.</div>' : ''}
        <div class="ingresso-info">
          ${eventoCancelado && i.status !== 'cancelado' ? '<span class="chip vermelho">Jogo cancelado</span>' : expirada ? '<span class="chip vermelho">Reserva expirada</span>' : chipStatus(i.status)}
          <h3>${esc(i.evento.titulo)}</h3>
          <div class="meta"><span>${esc(c.nome)}${c.endereco ? ' · ' + esc(c.endereco) : ''}</span><span>${dataBR(i.evento.data_inicio)}</span>
          <span>${brl(i.valor_centavos)} · ${pagto(i.forma_pagamento)}${i.lote ? ' · ' + esc(i.lote.nome) : ''}</span></div>
          ${i.participante_nome ? `<p>${souTitular ? 'Operador' : 'Ingresso de'}: <b>${esc(i.participante_nome)}</b>${souTitular ? '' : ' <span class="vazio">(comprado por você)</span>'}</p>` : ''}
          ${editavel && souTitular ? `<label>Função que pretende jogar (opcional; a organização confirma no dia)<select data-classe="${i.id}"><option value="">Sem preferência</option>${classesJogo.filter((c) => !(i.evento.campo?.classes_aceitas || []).length || i.evento.campo.classes_aceitas.includes(c.chave)).map((c) => `<option value="${c.chave}"${c.chave === i.classe ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>` : ''}
          ${i.status === 'cancelado' && i.cancelado_motivo ? `<p class="vazio">Motivo: ${esc(i.cancelado_motivo)}</p>` : ''}
          ${i.estorno_centavos != null ? `<p class="vazio">${i.estorno_centavos > 0 ? `Valor devolvido: ${brl(i.estorno_centavos)} (${pagto(i.estorno_forma)}) em ${dataBR(i.estornado_em)}.` : 'Cancelado sem devolução de valor.'}</p>` : ''}
          ${pagamento}
          <div class="acoes">${editavel && souComprador ? `<button class="btn sec mini" type="button" data-transferir="${i.id}">Passar para outro operador</button>` : ''}
          ${i.status === 'aguardando_pagamento' ? `<button class="btn sec mini" type="button" data-cancelar="${i.id}">Cancelar reserva</button>` : ''}</div>
        </div></div>`;
    }).join('') : (avisos ? '' : '<p class="vazio">Você ainda não tem ingressos.</p><a class="btn" href="#/eventos">Ver jogos</a>')}`;
  if (typeof cartaoEmJogo === 'function') cartaoEmJogo($('#em-jogo')).catch(() => {});
  if (typeof meusTimes === 'function') { meusTimes($('#meus-times')).catch(() => {}); escolhaDeTimePendente().catch(() => {}); }
  $$('[data-qr]').forEach((el) => { const qr = qrcode(0, 'M'); qr.addData(el.dataset.qr); qr.make(); el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); });
  $$('[data-pix-qr]').forEach((el) => { const qr = qrcode(0, 'M'); qr.addData(el.dataset.pixQr); qr.make(); el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); });
  ligarPagamentoOnline(app);
  // Veio da compra com a forma de pagamento escolhida: já abre o pagamento
  try {
    const agora = JSON.parse(sessionStorage.getItem('pagar-agora') || 'null'); sessionStorage.removeItem('pagar-agora');
    if (agora && Date.now() - agora.em < 120000) $(`[data-pagar-online][data-metodo="${agora.metodo}"][data-evento="${agora.evento}"]`)?.click();
  } catch { /* sem armazenamento */ }
  $$('[data-copiar]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copiar); aviso('Código Pix copiado. Cole no app do seu banco, na opção Pix copia e cola.'); } catch { aviso('Não foi possível copiar. Selecione o código e copie manualmente.', true); }
  }));
  $$('[data-cancelar]').forEach((b) => b.addEventListener('click', async () => {
    if (!doisToques(b, 'Toque de novo para cancelar')) return;
    try { await q(sb.rpc('cancelar_ingresso', { p_ingresso: b.dataset.cancelar })); aviso('Reserva cancelada.'); rotear(); } catch (e) { falha(e); }
  }));
  $$('[data-classe]').forEach((s) => s.addEventListener('change', async () => {
    try { await q(sb.rpc('definir_classe_ingresso', { p_ingresso: s.dataset.classe, p_classe: s.value })); aviso('Função registrada.'); } catch (e) { falha(e); }
  }));
  $$('[data-transferir]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.transferir;
    b.outerHTML = `<form class="campos-form" data-form-transf="${id}"><label>Operador cadastrado (nome, nick ou #número)<input data-tf-termo type="search" required minlength="2" autocomplete="off" autocapitalize="none"></label>
      <button class="btn mini" type="submit">Buscar operador</button><p data-tf-res></p></form>`;
    const f = $(`[data-form-transf="${id}"]`), tf = $('[data-tf-termo]', f);
    tf.addEventListener('input', () => { delete f.dataset.pessoa; });
    sugestoesPessoa(tf, { aoEscolher: (p) => { tf.value = p.usuario || p.nome; f.dataset.pessoa = p.id; f.requestSubmit(); } });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        const r = (await q(sb.rpc('buscar_operador_compra', { p_termo: f.dataset.pessoa || tf.value })))[0];
        const res = $('[data-tf-res]', f);
        if (!r) { res.textContent = 'Nenhum operador com esse nickname ou e-mail. A pessoa precisa ter cadastro no site.'; return; }
        if (r.impedimento) { res.textContent = r.impedimento; return; }
        res.innerHTML = `Passar para <b>${esc(r.nome)}</b>${r.nickname ? ' (@' + esc(r.nickname) + ')' : ''}? <button class="btn mini" type="button" data-tf-ok>Confirmar</button>`;
        $('[data-tf-ok]', f).addEventListener('click', async () => {
          try { await q(sb.rpc('transferir_ingresso', { p_ingresso: id, p_titular: r.id })); aviso('Ingresso passado para ' + r.nome + '.'); rotear(); } catch (e) { falha(e); }
        });
      } catch (e) { falha(e); }
    });
  }));
}

/* ---------------- Painel do evento: ingressos, lotes, fila, ocorrências ---------------- */

function tabelaIngressos(ings) {
  const linha = (i) => {
    const pendentesCompra = i.compra_id ? ings.filter((x) => x.compra_id === i.compra_id && x.status === 'aguardando_pagamento') : [];
    const primeiroDaCompra = pendentesCompra.length > 1 && pendentesCompra[0].id === i.id;
    const estorno = i.estorno_centavos != null ? `<br><span class="vazio">${i.estorno_centavos > 0 ? `Devolvido ${brl(i.estorno_centavos)} (${pagto(i.estorno_forma)})` : 'Sem devolução'}</span>` : '';
    return `<tr><td><b>${esc(i.participante_nome || i.cliente?.nome || '')}</b>${i.cliente?.responsavel_id ? ' <span class="chip alerta">Menor</span>' : ''}${i.avulso ? '<br><span class="chip cinza">Venda na hora</span>' : i.participante_nome && i.cliente?.nome && i.participante_nome !== i.cliente.nome ? `<br><span class="vazio">Comprado por ${esc(i.cliente.nome)}</span>` : ''}</td>
      <td>${esc(i.participante_telefone || i.cliente?.telefone || '')}<br>${esc(i.cliente?.email || '')}</td>
      <td>${pagto(i.forma_pagamento)} · ${brl(i.valor_centavos)}${i.lote ? `<br><span class="vazio">${esc(i.lote.nome)}</span>` : ''}${i.classe ? `<br><span class="vazio">Função: ${esc(i.classe)}</span>` : ''}</td>
      <td>${chipStatus(i.status)}${i.checkout_em ? '<br><span class="vazio">Saiu ' + dataBR(i.checkout_em) + '</span>' : ''}${i.cancelado_motivo ? '<br>' + esc(i.cancelado_motivo) : ''}${estorno}</td>
      <td><div class="acoes">${i.status === 'aguardando_pagamento' ? `<button class="btn mini" type="button" data-perm="ingressos.confirmar_pagamento" data-pagar="${i.id}">Confirmar pagamento</button>` : ''}
      ${primeiroDaCompra ? `<button class="btn mini" type="button" data-perm="ingressos.confirmar_pagamento" data-pagar-compra="${i.compra_id}">Confirmar a compra toda (${pendentesCompra.length})</button>` : ''}
      ${i.comprovante_path ? `<button class="btn sec mini" type="button" data-ver-comp="${esc(i.comprovante_path)}">Ver comprovante</button>` : ''}
      ${i.status === 'aguardando_pagamento' ? `<button class="btn sec mini" type="button" data-perm="ingressos.cancelar" data-cancelar="${i.id}">Cancelar</button>` : ''}
      ${i.status === 'pago' || i.status === 'utilizado' ? `<button class="btn sec mini" type="button" data-perm="ingressos.estornar" data-estornar="${i.id}" data-valor="${i.valor_centavos}" data-forma="${i.forma_pagamento}">Estornar</button>` : ''}</div></td></tr>`;
  };
  return `<div class="caixa" data-perm="ingressos.ver"><h2>Ingressos</h2>
    ${ings.length ? `<div class="tabela-box"><table class="cartoes-celular tab-ingressos"><thead><tr><th>Participante</th><th>Contato</th><th>Pagamento</th><th>Status</th><th>Ações</th></tr></thead><tbody>${ings.map(linha).join('')}</tbody></table></div>
      <button class="btn sec mini" type="button" id="csv-inscritos">Exportar lista de inscritos (CSV)</button>` : '<p class="vazio">Nenhum ingresso vendido ainda.</p>'}</div>`;
}

async function blocosFase2(e, perms) {
  const id = e.id;
  const tem = (p) => perms.includes(p);
  const [lotes, fila, ocorr, emps, estoque, fechado] = await Promise.all([
    q(sb.rpc('lotes_do_evento', { p_evento: id })),
    tem('ingressos.ver') ? q(sb.rpc('lista_espera_do_evento', { p_evento: id })) : [],
    tem('ocorrencias.gerenciar') ? q(sb.from('ocorrencias').select('*').eq('evento_id', id).order('created_at', { ascending: false })) : [],
    q(sb.from('emprestimos').select('*').eq('evento_id', id).order('retirado_em', { ascending: false })),
    q(sb.rpc('estoque_do_evento', { p_evento: id })),
    q(sb.rpc('evento_fechado', { p_evento: id })),
  ]);
  const nomeEq = (x) => estoque.find((s) => s.id === x)?.nome || 'Equipamento';
  const abertos = emps.filter((m) => !m.devolvido_em);
  const filaAtiva = fila.filter((f) => f.status === 'aguardando' || f.status === 'convocado');
  return `${fechado ? '<div class="caixa destaque"><span class="chip ok">Financeiro fechado</span><p>O fechamento deste jogo foi feito. Vendas, estornos e lançamentos ficam travados até alguém reabrir no financeiro do jogo.</p></div>' : ''}
    <div class="caixa" data-perm="eventos.gerenciar"><h2>Lotes e tipos de ingresso</h2>
      <p class="sub">Sem lote cadastrado, vale o preço do jogo. Com lotes, o site vende os que estão dentro do prazo e com quantidade disponível, na ordem definida.</p>
      ${lotes.length ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Lote</th><th>Preço</th><th>Vendidos</th><th>Período</th><th>Situação</th><th></th></tr></thead><tbody>
        ${lotes.map((l) => `<tr><td data-rot="Lote"><b>${esc(l.nome)}</b><br><span class="vazio">Ordem ${l.ordem}</span></td><td data-rot="Preço">${brl(l.preco_centavos)}</td><td data-rot="Vendidos">${l.vendidos}${l.quantidade ? ' / ' + l.quantidade : ''}</td>
          <td data-rot="Período">${l.inicio_venda ? dataBR(l.inicio_venda) : 'Desde já'}<br>${l.fim_venda ? 'até ' + dataBR(l.fim_venda) : 'sem data final'}</td>
          <td data-rot="Situação"><span class="chip ${l.disponivel ? 'ok' : 'cinza'}">${!l.ativo ? 'Desligado' : l.disponivel ? 'À venda' : l.quantidade && l.vendidos >= l.quantidade ? 'Esgotado' : 'Fora do prazo'}</span></td>
          <td><div class="acoes"><button class="btn sec mini" type="button" data-lote-ativo="${l.id}" data-para="${l.ativo ? '0' : '1'}">${l.ativo ? 'Desligar' : 'Ligar'}</button>
          ${l.vendidos === 0 ? `<button class="btn sec mini" type="button" data-lote-del="${l.id}">Excluir</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum lote cadastrado.</p>'}
      <form id="novo-lote"><div class="campos-form">
        <label>Nome (ex.: 1º lote, Com aluguel de equipamento)<input id="lt-nome" required maxlength="60"></label>
        <label>Preço (R$)<input type="number" id="lt-preco" min="0" step="0.01" required></label>
        <label>Quantidade (vazio = sem limite próprio)<input type="number" id="lt-qtd" min="1" step="1"></label>
        <label>Ordem de venda<input type="number" id="lt-ordem" step="1" value="${lotes.length + 1}"></label>
        <label>Início das vendas (opcional)<input type="datetime-local" id="lt-ini"></label>
        <label>Fim das vendas (opcional)<input type="datetime-local" id="lt-fim"></label></div>
        <button class="btn" type="submit">Adicionar lote</button></form></div>
    <div class="caixa" data-perm="ingressos.ver"><h2>Lista de espera</h2>
      ${filaAtiva.length ? `<div class="tabela-box"><table><thead><tr><th>Posição</th><th>Nome</th><th>Contato</th><th>Vagas</th><th>Situação</th></tr></thead><tbody>
        ${filaAtiva.map((f, n) => `<tr><td>${n + 1}</td><td>${esc(f.nome || '')}</td><td>${esc(f.telefone || '')}<br>${esc(f.email || '')}</td><td>${f.quantidade}</td>
          <td><span class="chip ${f.status === 'convocado' ? 'ok' : 'alerta'}">${STATUS_ESPERA[f.status]}</span>${f.status === 'convocado' ? '<br><span class="vazio">até ' + dataBR(f.expira_em) + '</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
        <p class="vazio">A vez é automática: quando uma vaga abre, o primeiro da fila tem 24 horas para comprar. O site ainda não envia mensagem, então vale avisar a pessoa pelo contato acima.</p>`
        : '<p class="vazio">Ninguém na lista de espera.</p>'}
      ${fila.length > filaAtiva.length ? `<p class="vazio">Já passaram pela lista: ${fila.length - filaAtiva.length}.</p>` : ''}</div>
    <div class="caixa" data-perm="portaria.ler_qr"><h2>Equipamentos emprestados</h2>
      ${abertos.length ? `<div class="tabela-box"><table><thead><tr><th>Equipamento</th><th>Com quem</th><th>Retirada</th></tr></thead><tbody>
        ${abertos.map((m) => `<tr><td>${m.quantidade}× ${esc(nomeEq(m.equipamento_id))}</td><td>${esc(m.participante_nome)}</td><td>${dataBR(m.retirado_em)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum equipamento fora no momento.</p>'}
      <p class="vazio">Retiradas neste jogo: ${emps.length}. A devolução é registrada na tela da portaria.</p></div>
    <div class="caixa" data-perm="ocorrencias.gerenciar"><h2>Ocorrências</h2>
      ${ocorr.length ? ocorr.map((o) => `<div class="item-linha"><div><span class="chip ${o.gravidade === 'grave' ? 'vermelho' : o.gravidade === 'media' ? 'alerta' : 'cinza'}">${GRAVIDADES[o.gravidade]}</span> <b>${TIPOS_OCORRENCIA[o.tipo]}</b> <span class="vazio">${dataBR(o.created_at)}</span>
          <p class="regras">${esc(o.descricao)}</p>${o.envolvidos ? `<p class="vazio">Envolvidos: ${esc(o.envolvidos)}</p>` : ''}
          ${o.resolvida ? `<p><span class="chip ok">Resolvida</span> ${esc(o.resolucao || '')}</p>` : `<form class="campos-form" data-resolver="${o.id}"><label>O que foi feito<input required maxlength="500"></label><button class="btn mini" type="submit">Marcar como resolvida</button></form>`}</div></div>`).join('')
        : '<p class="vazio">Nenhuma ocorrência registrada neste jogo.</p>'}
      <p class="vazio">O registro é feito na tela da portaria.</p></div>`;
}

function ligarFase2(id, ings) {
  $$('[data-pagar]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.rpc('confirmar_pagamento', { p_ingresso: b.dataset.pagar })); aviso('Pagamento confirmado.'); rotear(); } catch (err) { falha(err); }
  }));
  $$('[data-pagar-compra]').forEach((b) => b.addEventListener('click', async () => {
    try { const n = await q(sb.rpc('confirmar_compra', { p_compra: b.dataset.pagarCompra })); aviso(`${n} pagamentos confirmados.`); rotear(); } catch (err) { falha(err); }
  }));
  $$('[data-cancelar]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.confirma !== '1') {
      b.dataset.confirma = '1'; b.textContent = 'Confirmar cancelamento';
      b.insertAdjacentHTML('beforebegin', '<input data-motivo aria-label="Motivo do cancelamento" placeholder="Motivo">');
      return;
    }
    const motivo = b.parentElement.querySelector('[data-motivo]')?.value || null;
    try { await q(sb.rpc('cancelar_ingresso', { p_ingresso: b.dataset.cancelar, p_motivo: motivo })); aviso('Ingresso cancelado.'); rotear(); } catch (err) { falha(err); }
  }));
  $$('[data-estornar]').forEach((b) => b.addEventListener('click', () => {
    const valor = (+b.dataset.valor / 100).toFixed(2);
    b.outerHTML = `<form class="campos-form estorno" data-form-estorno="${b.dataset.estornar}">
      <label>Valor devolvido (R$, de 0 a ${valor})<input type="number" data-es-valor min="0" max="${valor}" step="0.01" value="${valor}" required></label>
      <label>Devolvido por<select data-es-forma>${['pix', 'dinheiro'].map((f) => `<option value="${f}"${f === b.dataset.forma ? ' selected' : ''}>${pagto(f)}</option>`).join('')}</select></label>
      <label>Motivo<input data-es-motivo required maxlength="200"></label>
      <button class="btn mini" type="submit">Cancelar ingresso e registrar estorno</button>
      <p class="vazio">O sistema só registra: a devolução do dinheiro é feita por você. Com valor zero, o ingresso é cancelado e a receita fica.</p></form>`;
    const f = $(`[data-form-estorno="${b.dataset.estornar}"]`);
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        await q(sb.rpc('estornar_ingresso', { p_ingresso: f.dataset.formEstorno, p_valor_centavos: Math.round(parseFloat($('[data-es-valor]', f).value) * 100), p_motivo: $('[data-es-motivo]', f).value, p_forma: $('[data-es-forma]', f).value }));
        aviso('Estorno registrado e ingresso cancelado.'); rotear();
      } catch (err) { falha(err); }
    });
  }));
  $$('[data-ver-comp]').forEach((b) => b.addEventListener('click', async () => {
    const { data, error } = await sb.storage.from('comprovantes').createSignedUrl(b.dataset.verComp, 300);
    if (error) return falha(error);
    b.outerHTML = `<a class="btn sec mini" href="${esc(data.signedUrl)}" target="_blank" rel="noopener">Abrir comprovante</a>`;
  }));
  $('#csv-inscritos')?.addEventListener('click', () => baixarCsv('inscritos.csv', [['Participante', 'Comprador', 'Telefone', 'E-mail', 'Lote', 'Pagamento', 'Valor (R$)', 'Status', 'Entrada', 'Saída'],
    ...ings.map((i) => [i.participante_nome || i.cliente?.nome || '', i.cliente?.nome || '', i.participante_telefone || i.cliente?.telefone || '', i.cliente?.email || '', i.lote?.nome || '', pagto(i.forma_pagamento),
      (i.valor_centavos / 100).toFixed(2).replace('.', ','), i.status, i.checkin_em ? dataBR(i.checkin_em) : '', i.checkout_em ? dataBR(i.checkout_em) : ''])]));
  $('#novo-lote')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const dt = (sel) => ($(sel).value ? new Date($(sel).value).toISOString() : null);
    try {
      await q(sb.from('lotes').insert({ evento_id: id, nome: $('#lt-nome').value.trim(), preco_centavos: reais('#lt-preco'), quantidade: $('#lt-qtd').value ? parseInt($('#lt-qtd').value, 10) : null,
        ordem: parseInt($('#lt-ordem').value || '0', 10), inicio_venda: dt('#lt-ini'), fim_venda: dt('#lt-fim') }));
      aviso('Lote adicionado.'); rotear();
    } catch (err) { falha(err); }
  });
  $$('[data-lote-ativo]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.from('lotes').update({ ativo: b.dataset.para === '1' }).eq('id', b.dataset.loteAtivo)); rotear(); } catch (err) { falha(err); }
  }));
  $$('[data-lote-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!doisToques(b, 'Confirmar exclusão')) return;
    try { await q(sb.from('lotes').delete().eq('id', b.dataset.loteDel)); aviso('Lote excluído.'); rotear(); } catch (err) { falha(err); }
  }));
  $$('[data-resolver]').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await q(sb.rpc('resolver_ocorrencia', { p_ocorrencia: f.dataset.resolver, p_resolucao: $('input', f).value })); aviso('Ocorrência resolvida.'); rotear(); } catch (err) { falha(err); }
  }));
}

/* ---------------- Estoque do campo ---------------- */

async function estoqueDoCampo(campoId, perms) {
  const alvo = $('#estoque-campo');
  if (!alvo || !perms.includes('estoque.gerenciar')) return;
  const [itens, fora, receber] = await Promise.all([
    q(sb.from('equipamentos').select('id, quantidade_total, ativo').eq('campo_id', campoId)),
    q(sb.from('emprestimos').select('quantidade').eq('campo_id', campoId).is('devolvido_em', null)),
    q(sb.from('locacoes').select('total_centavos').eq('campo_id', campoId).eq('pago', false).gt('total_centavos', 0)).catch(() => []),
  ]);
  const total = itens.filter((i) => i.ativo).reduce((s, i) => s + i.quantidade_total, 0), uso = fora.reduce((s, m) => s + m.quantidade, 0);
  alvo.innerHTML = `<div class="caixa"><h2>Equipamentos de aluguel e estoque</h2>
    <p class="sub">Máscaras, réplicas, coletes, rádios: cadastre na loja, alugue para operadores cadastrados (com ou sem jogo) e acompanhe quem pagou.</p>
    <div class="stats"><div class="stat"><b>${itens.length}</b><span>equipamentos</span></div><div class="stat"><b>${uso} de ${total}</b><span>com operadores</span></div>
      <div class="stat"><b>${brl(receber.reduce((s, l) => s + l.total_centavos, 0))}</b><span>a receber</span></div></div>
    <a class="btn" href="#/painel/campo/${campoId}/aluguel">Abrir a loja de aluguel</a></div>`;
}

/* ---------------- Portaria completa ---------------- */

async function leitor(id) {
  if (!exigirLogin()) return;
  const [lerQr, receber] = await comCache('portaria-perm:' + id, () => Promise.all([q(sb.rpc('pode_ler_qr', { p_evento: id })), q(sb.rpc('pode_receber', { p_evento: id }))]));
  if (!lerQr) return negado('A portaria não está liberada para o seu login neste jogo.');
  const [e, lotes] = await comCache('portaria-ev:' + id, () => Promise.all([
    q(sb.from('eventos').select('titulo, vagas, preco_centavos, campo:campos(nome)').eq('id', id).maybeSingle()),
    q(sb.rpc('lotes_do_evento', { p_evento: id })),
  ]));
  const lotesVenda = lotes.filter((l) => l.disponivel);
  app.innerHTML = `<a class="voltar" href="#/painel/evento/${id}">← ${esc(e?.titulo || 'Jogo')}</a>
    <h1>Portaria</h1><p class="sub">${esc(e?.campo?.nome || '')} · leia o QR Code ou procure pelo nome.</p>
    <div class="stats" id="pt-stats"></div>
    <div id="leitor"></div>
    <div id="resultado" class="resultado" aria-live="assertive"><p class="vazio">Aguardando leitura…</p></div>
    <form id="manual" class="campos-form"><label>Sem câmera? Digite o código que aparece embaixo do QR<input id="codigo-manual" placeholder="Ex.: 3F2A9C1E" autocomplete="off" autocapitalize="characters" maxlength="36"></label><button class="btn sec" type="submit">Validar código</button></form>
    <div class="caixa"><h2>Buscar por nome ou telefone</h2>
      <form id="pt-busca" class="campos-form"><label>Nome, usuário, email, #número ou telefone<input id="pt-termo" type="search" autocomplete="off" placeholder="Ex.: Lucas ou #12543"></label><button class="btn sec" type="submit">Buscar</button></form>
      <div id="pt-lista"><p class="vazio">Digite ao menos 2 letras, ou busque em branco para ver todos.</p></div></div>
    ${receber ? `<div class="caixa"><h2>Venda na hora</h2><p class="sub">Para quem chegou sem cadastro. O ingresso já sai pago e com a entrada registrada.</p>
      <form id="pt-avulso"><div class="campos-form">
        <label>Nome completo<input id="av-nome" required minlength="3" maxlength="120"></label>
        <label>Telefone (opcional)<input id="av-tel" inputmode="tel" maxlength="30"></label>
        <label>Pagamento<select id="av-forma"><option value="dinheiro">Dinheiro</option><option value="pix">Pix</option></select></label>
        ${lotesVenda.length ? `<label>Ingresso<select id="av-lote">${lotesVenda.map((l) => `<option value="${l.id}">${esc(l.nome)} · ${brl(l.preco_centavos)}</option>`).join('')}</select></label>` : `<p>Valor: <b>${brl(e.preco_centavos)}</b></p>`}</div>
        <label class="inline"><input type="checkbox" id="av-termo" required> <span>O participante tem 18 anos ou mais, mostrou documento e assinou o termo de responsabilidade impresso</span></label>
        <button class="btn" type="submit">Receber e liberar entrada</button></form></div>` : ''}
    <div class="caixa"><h2>Equipamentos</h2><div id="pt-equip"><p class="carregando">Carregando…</p></div></div>
    <div class="caixa"><h2>Registrar ocorrência</h2>
      <form id="pt-ocorrencia"><div class="campos-form">
        <label>Tipo<select id="oc-tipo">${Object.entries(TIPOS_OCORRENCIA).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label>Gravidade<select id="oc-grav">${Object.entries(GRAVIDADES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <label>Envolvidos (opcional)<input id="oc-env" maxlength="200"></label></div>
        <label>O que aconteceu<textarea id="oc-desc" required minlength="5" maxlength="2000"></textarea></label>
        <button class="btn sec" type="submit">Registrar ocorrência</button></form>
      <div id="pt-ocorrencias"></div></div>`;
  const painelRes = $('#resultado');
  let ocupado = false, ultimo = '', ultimoEm = 0, termoAtual = null;
  // Times do jogo (da última partida criada; sem partida, os times padrão da modalidade)
  // A portaria não escolhe time: quem monta os times é a arbitragem ou o responsável pelo jogo, depois da entrada.
  // Aqui só mostra o time (se já foi escolhido online ou pela arbitragem) e o número.
  const blocoTime = (ingressoId, atual, numero) => atual ? `<div class="pt-time"><p class="vazio pt-num">Time <b>${esc(atual)}</b>${numero ? ` · operador <b>#${numero}</b>` : ''}</p></div>`
    : '<div class="pt-time"><p class="vazio pt-num">O time é definido pela arbitragem depois da entrada.</p></div>';
  const ligarTime = () => {};
  const mostrar = (classe, titulo, linhas = [], extra = '') => { painelRes.className = 'resultado ' + classe; painelRes.innerHTML = `<h2>${titulo}</h2>${linhas.filter(Boolean).map((l) => `<p>${l}</p>`).join('')}${extra}`; };
  const vivo = () => hashAtual() === `#/painel/evento/${id}/qr`;

  // Lista guardada no aparelho: baixada ao abrir e a cada minuto; sem internet, a portaria trabalha com ela
  let base = lerCache('portaria:' + id) || { evento: null, ingressos: [] };
  async function baixar() {
    if (!OFF.online) return;
    try { base = await q(sb.rpc('portaria_lista_offline', { p_evento: id })); guardarCache('portaria:' + id, base); }
    catch (err) { if (!ehFalhaDeRede(err)) throw err; marcarOffline(); }
  }
  // Lista local = última lista baixada + o que este aparelho fez e ainda não enviou
  const listaLocal = () => {
    const l = (base.ingressos || []).map((t) => ({ ...t }));
    for (const op of lerFila().filter((o) => o.args?.evento === id)) {
      const t = l.find((x) => (op.args.codigo && x.codigo === op.args.codigo) || (op.args.ingresso && x.id === op.args.ingresso));
      if ((op.tipo === 'entrada' || op.tipo === 'receber') && t && t.status !== 'cancelado') Object.assign(t, { status: 'utilizado', checkin_em: t.checkin_em || op.quando, pendente: true });
      else if (op.tipo === 'saida' && t) Object.assign(t, { checkout_em: op.args.saiu ? op.quando : null, pendente: true });
      else if (op.tipo === 'venda_avulsa') l.push({ id: op.id, codigo: null, participante: op.args.nome, telefone: op.args.telefone, status: 'utilizado', forma: op.args.forma, valor_centavos: op.args.valor, checkin_em: op.quando, avulso: true, pendente: true });
    }
    return l;
  };
  function validarLocal(codigo) {
    const ev = base.evento || {};
    const t = listaLocal().find((x) => x.codigo === codigo);
    if (!t) return { resultado: 'fora_da_lista' };
    const r = { ingresso_id: t.id, jogo_faccao: t.jogo_faccao, jogo_numero: t.jogo_numero, cod: t.cod, avatar: t.avatar, cliente: t.participante, comprador: t.comprador, menor: t.menor, responsavel: t.responsavel, parentesco: t.parentesco, forma_pagamento: t.forma, valor_centavos: t.valor_centavos, checkin_em: t.checkin_em, checkout_em: t.checkout_em, offline: true };
    if (ev.status === 'cancelado') return { ...r, resultado: 'evento_cancelado' };
    if (ev.data_inicio && Date.now() < new Date(ev.data_inicio).getTime() - 12 * 3600e3) return { ...r, resultado: 'fora_do_dia', data_inicio: ev.data_inicio };
    if (t.status === 'pago') { enfileirar('entrada', { evento: id, codigo }, 'Entrada de ' + (t.participante || 'participante')); return { ...r, resultado: 'liberado' }; }
    if (t.status === 'utilizado') return { ...r, resultado: 'ja_utilizado' };
    if (t.status === 'aguardando_pagamento') return { ...r, resultado: 'aguardando_pagamento' };
    return { ...r, resultado: 'cancelado' };
  }

  async function contadores() {
    const todos = listaLocal();
    if (!vivo()) return;
    const dentro = todos.filter((t) => t.status === 'utilizado');
    $('#pt-stats').innerHTML = `<div class="stat"><b>${dentro.length}</b><span>Entradas</span></div>
      <div class="stat"><b>${dentro.filter((t) => !t.checkout_em).length}</b><span>No campo agora</span></div>
      <div class="stat"><b>${todos.filter((t) => t.status === 'pago').length}</b><span>Pagos que faltam chegar</span></div>
      <div class="stat"><b>${todos.filter((t) => t.status === 'aguardando_pagamento' && !t.expirada).length}</b><span>Pagam na portaria</span></div>`;
  }
  async function saida(ingressoId, saiu) {
    try {
      const x = await acaoOuFila(() => q(sb.rpc('portaria_saida', { p_ingresso: ingressoId, p_saiu: saiu })), 'saida', { evento: id, ingresso: ingressoId, saiu }, saiu ? 'Saída do campo' : 'Retorno ao campo');
      aviso((saiu ? 'Saída registrada' : 'Retorno registrado') + (x.offline ? ' offline. Será enviado quando a conexão voltar.' : '.')); await atualizar();
    } catch (err) { falha(err); }
  }
  async function validar(codigo) {
    codigo = codigo.trim();
    if (ocupado) return;
    if (codigo === ultimo && Date.now() - ultimoEm < 4000) return;
    ocupado = true; ultimo = codigo; ultimoEm = Date.now();
    try {
      if (!UUID.test(codigo)) return mostrar('negado', 'QR inválido', ['Este código não é um ingresso do Airsoft Base Brasil.']);
      let r = null;
      if (OFF.online) { try { r = await q(sb.rpc('validar_ingresso', { p_evento: id, p_codigo: codigo })); } catch (err) { if (!ehFalhaDeRede(err)) throw err; marcarOffline(); } }
      if (!r) r = validarLocal(codigo);
      const quem = r.cliente ? `<span class="pt-quem">${typeof fotoPessoa === 'function' ? fotoPessoa({ avatar_path: r.avatar, nome: r.cliente }) : ''}<b>${esc(r.cliente)}${r.cod ? `<small class="cod">#${r.cod}</small>` : ''}</b></span>` : '';
      const comprador = r.comprador && r.comprador !== r.cliente ? `Comprado por ${esc(r.comprador)}` : '';
      const menor = r.menor ? `<span class="chip alerta">Menor de idade</span> Responsável: <b>${esc(r.responsavel || '')}</b>${r.parentesco ? ' (' + ({ pai: 'pai', mae: 'mãe', responsavel_legal: 'responsável legal' }[r.parentesco] || '') + ')' : ''}. Confira o documento do responsável e a autorização assinada.` : '';
      const offTxt = r.offline ? '<span class="chip pendente-envio">Offline</span> Registrado neste aparelho: será enviado quando a conexão voltar.' : '';
      if (r.resultado === 'liberado') { mostrar('liberado', 'Entrada liberada', [quem, menor, comprador, offTxt], r.ingresso_id ? blocoTime(r.ingresso_id, r.jogo_faccao, r.jogo_numero) : ''); ligarTime(); }
      else if (r.resultado === 'fora_da_lista') mostrar('negado', 'Não está na lista deste aparelho', ['Sem conexão, só dá para conferir os ingressos baixados até a queda. Busque pelo nome ou faça a venda na hora.']);
      else if (r.resultado === 'fora_do_dia') mostrar('pendente', 'Ainda não é o dia do jogo', [quem, 'A entrada só é registrada a partir de 12 horas antes do início (' + dataBR(r.data_inicio) + ').']);
      else if (r.resultado === 'ja_utilizado') {
        mostrar('negado', r.checkout_em ? 'Já saiu do campo' : 'Já utilizado', [quem, 'Este ingresso entrou em ' + dataBR(r.checkin_em) + '.', r.checkout_em ? 'Saída registrada em ' + dataBR(r.checkout_em) + '.' : ''],
          `<button class="btn sec" type="button" id="res-saida">${r.checkout_em ? 'Registrar retorno ao campo' : 'Registrar saída'}</button>${r.ingresso_id && !r.checkout_em ? blocoTime(r.ingresso_id, r.jogo_faccao, r.jogo_numero) : ''}`);
        ligarTime();
        $('#res-saida').addEventListener('click', async () => { await saida(r.ingresso_id, !r.checkout_em); ultimo = ''; painelRes.innerHTML = '<p class="vazio">Aguardando leitura…</p>'; painelRes.className = 'resultado'; });
      } else if (r.resultado === 'aguardando_pagamento') {
        mostrar('pendente', 'Pagamento pendente', [quem, menor, comprador, `${pagto(r.forma_pagamento)} · ${brl(r.valor_centavos)}`],
          receber ? `<button class="btn" type="button" id="receber">Recebi ${brl(r.valor_centavos)} e liberar entrada</button>` : '<p>Encaminhe ao Comando para confirmar o pagamento.</p>');
        $('#receber')?.addEventListener('click', async () => {
          try {
            const x = await acaoOuFila(() => q(sb.rpc('confirmar_pagamento', { p_ingresso: r.ingresso_id })), 'receber', { evento: id, ingresso: r.ingresso_id }, 'Pagamento na portaria e entrada de ' + (r.cliente || 'participante'));
            ultimo = '';
            if (x.offline) { mostrar('liberado', 'Entrada liberada', [quem, menor, '<span class="chip pendente-envio">Offline</span> Pagamento e entrada guardados neste aparelho: serão enviados quando a conexão voltar.']); atualizar(); }
            else await validar(codigo);
          } catch (err) { falha(err); }
        });
      } else if (r.resultado === 'outro_evento') mostrar('negado', 'Outro jogo', ['Este ingresso é de outro jogo.']);
      else if (r.resultado === 'cancelado') mostrar('negado', 'Ingresso cancelado', [quem]);
      else if (r.resultado === 'evento_cancelado') mostrar('negado', 'Jogo cancelado', [quem, 'Este jogo foi cancelado. Nenhuma entrada é registrada.']);
      else if (r.resultado === 'evento_indisponivel') mostrar('negado', 'Jogo não publicado', [quem, 'Publique o jogo antes de liberar entradas.']);
      else mostrar('negado', 'Não encontrado', ['Nenhum ingresso com este código.']);
      if (r.resultado === 'liberado') atualizar();
    } catch (err) { mostrar('negado', 'Erro', [esc(err.message || 'Falha na validação.')]); }
    finally { ocupado = false; ultimoEm = Date.now(); }
  }
  async function buscar() {
    if (termoAtual === null) return;
    const termo = termoAtual.toLowerCase(), dig = termoAtual.replace(/\D/g, '');
    const semHash = termo.replace(/^[#@]/, '');
    const lista = listaLocal().filter((t) => !termo || casaBusca(`${t.participante || ''} ${t.comprador || ''} ${t.usuario || ''}`, semHash) || (t.email || '').toLowerCase() === semHash || (t.cod && String(t.cod).startsWith(dig) && dig.length >= 2)
      || (dig.length > 2 && String(t.telefone || '').replace(/\D/g, '').includes(dig)));
    if (!vivo()) return;
    $('#pt-lista').innerHTML = lista.length ? lista.map((t) => {
      let acoes = '';
      if (t.avulso && t.pendente) acoes = '';
      else if (t.status === 'pago') acoes = `<button class="btn mini" type="button" data-pt-entrar="${t.codigo}">Registrar entrada</button>`;
      else if (t.status === 'aguardando_pagamento') acoes = receber ? `<button class="btn mini" type="button" data-pt-receber="${t.id}" data-codigo="${t.codigo}">Recebi ${brl(t.valor_centavos)} e liberar</button>` : '<span class="vazio">Pagamento pendente: chame o Comando</span>';
      else if (t.status === 'utilizado') acoes = `<button class="btn sec mini" type="button" data-pt-saida="${t.id}" data-saiu="${t.checkout_em ? '0' : '1'}">${t.checkout_em ? 'Registrar retorno' : 'Registrar saída'}</button>`;
      return `<div class="item-linha pt-pessoa">${typeof fotoPessoa === 'function' ? fotoPessoa({ avatar_path: t.avatar, nome: t.participante }) : ''}<div><b>${esc(t.participante || '')}${t.cod ? `<small class="cod">#${t.cod}</small>` : ''}</b> ${t.expirada ? '<span class="chip vermelho">Reserva expirada</span>' : chipStatus(t.status)}${t.checkout_em ? ' <span class="chip cinza">Saiu</span>' : ''}${t.pendente ? ' <span class="chip pendente-envio">Não enviado</span>' : ''}
        <p class="vazio">${t.comprador && t.comprador !== t.participante ? 'Comprado por ' + esc(t.comprador) + ' · ' : ''}${esc(t.telefone || 'sem telefone')} · ${pagto(t.forma)} ${brl(t.valor_centavos)}${t.checkin_em ? ' · entrou ' + dataBR(t.checkin_em) : ''}</p></div>
        <div class="acoes">${acoes}<button class="btn sec mini" type="button" data-pt-emprestar="${t.id}" data-nome="${esc(t.participante || '')}">Emprestar equipamento</button></div></div>`;
    }).join('') : '<p class="vazio">Ninguém encontrado com esse nome ou telefone.</p>';
    $$('[data-pt-entrar]').forEach((b) => b.addEventListener('click', async () => { ultimo = ''; await validar(b.dataset.ptEntrar); painelRes.scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
    $$('[data-pt-receber]').forEach((b) => b.addEventListener('click', async () => {
      try {
        const x = await acaoOuFila(() => q(sb.rpc('confirmar_pagamento', { p_ingresso: b.dataset.ptReceber })), 'receber', { evento: id, ingresso: b.dataset.ptReceber }, 'Pagamento na portaria e entrada');
        ultimo = '';
        if (x.offline) { mostrar('liberado', 'Entrada liberada', ['<span class="chip pendente-envio">Offline</span> Pagamento e entrada guardados neste aparelho.']); atualizar(); } else await validar(b.dataset.codigo);
        painelRes.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (err) { falha(err); }
    }));
    $$('[data-pt-saida]').forEach((b) => b.addEventListener('click', () => saida(b.dataset.ptSaida, b.dataset.saiu === '1')));
    $$('[data-pt-emprestar]').forEach((b) => b.addEventListener('click', () => {
      const f = $('#pt-emprestar'); if (!f) return aviso('Nenhum equipamento cadastrado neste campo.', true);
      $('#em-nome').value = b.dataset.nome; f.dataset.ingresso = b.dataset.ptEmprestar; f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  }
  async function equipamentos() {
    const [estoque, emps] = await Promise.all([q(sb.rpc('estoque_do_evento', { p_evento: id })), q(sb.from('emprestimos').select('*').eq('evento_id', id).is('devolvido_em', null).order('retirado_em'))]);
    if (!vivo()) return;
    const nomeEq = (x) => estoque.find((s) => s.id === x)?.nome || 'Equipamento';
    $('#pt-equip').innerHTML = estoque.length ? `<div class="tabela-box"><table><thead><tr><th>Item</th><th>Disponível</th><th>Aluguel</th></tr></thead><tbody>
        ${estoque.map((s) => `<tr><td>${esc(s.nome)}</td><td>${s.disponivel} de ${s.quantidade_total}</td><td>${s.aluguel_centavos ? brl(s.aluguel_centavos) : 'Sem cobrança'}</td></tr>`).join('')}</tbody></table></div>
      <form id="pt-emprestar"><div class="campos-form">
        <label>Item<select id="em-item">${estoque.map((s) => `<option value="${s.id}" data-preco="${s.aluguel_centavos}"${s.disponivel ? '' : ' disabled'}>${esc(s.nome)} (${s.disponivel} disp.)</option>`).join('')}</select></label>
        <label>Quantidade<input type="number" id="em-qtd" min="1" step="1" value="1" required></label>
        <label>Com quem fica<input id="em-nome" required minlength="3" maxlength="120"></label>
        <label>Valor cobrado (R$)<input type="number" id="em-valor" min="0" step="0.01" value="0"${receber ? '' : ' disabled'}></label>
        <label>Pagamento<select id="em-forma"><option value="dinheiro">Dinheiro</option><option value="pix">Pix</option></select></label>
        <label>Observação (opcional)<input id="em-obs" maxlength="200"></label></div>
        ${receber ? '' : '<p class="vazio">Seu login não recebe valores: só empréstimos sem cobrança.</p>'}
        <button class="btn sec" type="submit">Registrar retirada</button></form>
      <h3>Fora agora</h3>
      ${emps.length ? emps.map((m) => `<div class="item-linha"><div><b>${m.quantidade}× ${esc(nomeEq(m.equipamento_id))}</b> com ${esc(m.participante_nome)}
        <p class="vazio">Retirado ${dataBR(m.retirado_em)}${m.valor_centavos ? ' · ' + brl(m.valor_centavos) + ' (' + pagto(m.forma_pagamento) + ')' : ''}${m.observacao ? ' · ' + esc(m.observacao) : ''}</p></div>
        <div class="acoes"><button class="btn mini" type="button" data-devolver="${m.id}">Registrar devolução</button></div></div>`).join('') : '<p class="vazio">Nenhum equipamento fora.</p>'}`
      : '<p class="vazio">Este campo ainda não cadastrou equipamentos de aluguel. O cadastro fica no painel do campo.</p>';
    const f = $('#pt-emprestar');
    if (!f) return;
    const sugerir = () => { if (!receber) return; const o = $('#em-item').selectedOptions[0]; $('#em-valor').value = ((+o.dataset.preco * (parseInt($('#em-qtd').value, 10) || 1)) / 100).toFixed(2); };
    sugerir();
    $('#em-item').addEventListener('change', sugerir); $('#em-qtd').addEventListener('change', sugerir);
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const valor = receber ? reais('#em-valor') : 0;
      try {
        await q(sb.rpc('emprestar_equipamento', { p_evento: id, p_equipamento: $('#em-item').value, p_nome: $('#em-nome').value, p_quantidade: parseInt($('#em-qtd').value, 10), p_valor_centavos: valor,
          p_forma: valor > 0 ? $('#em-forma').value : null, p_ingresso: f.dataset.ingresso || null, p_obs: $('#em-obs').value || null }));
        aviso('Retirada registrada.'); equipamentos();
      } catch (err) { falha(err); }
    });
    $$('[data-devolver]').forEach((b) => b.addEventListener('click', async () => {
      try { await q(sb.rpc('devolver_equipamento', { p_emprestimo: b.dataset.devolver })); aviso('Devolução registrada.'); equipamentos(); } catch (err) { falha(err); }
    }));
  }
  async function ocorrencias() {
    const lista = await q(sb.from('ocorrencias').select('*').eq('evento_id', id).order('created_at', { ascending: false }).limit(20));
    if (!vivo()) return;
    $('#pt-ocorrencias').innerHTML = lista.length ? '<h3>Registradas neste jogo</h3>' + lista.map((o) => `<div class="item-linha"><div><span class="chip ${o.gravidade === 'grave' ? 'vermelho' : o.gravidade === 'media' ? 'alerta' : 'cinza'}">${GRAVIDADES[o.gravidade]}</span> <b>${TIPOS_OCORRENCIA[o.tipo]}</b> <span class="vazio">${dataBR(o.created_at)}</span>
      <p class="regras">${esc(o.descricao)}</p>${o.resolvida ? `<p><span class="chip ok">Resolvida</span> ${esc(o.resolucao || '')}</p>` : ''}</div></div>`).join('') : '';
  }
  async function atualizar() { await baixar(); await Promise.all([contadores(), buscar()]); }

  $('#manual').addEventListener('submit', async (ev) => {
    ev.preventDefault(); ultimo = '';
    const v = $('#codigo-manual').value.trim();
    if (UUID.test(v)) return validar(v);
    if (!OFF.online) {
      const achados = listaLocal().filter((t) => t.codigo && t.codigo.startsWith(v.toLowerCase()));
      if (v.replace(/-/g, '').length < 6) return mostrar('negado', 'Código incompleto', ['Digite ao menos 6 caracteres do código.']);
      if (achados.length === 1) return validar(achados[0].codigo);
      return mostrar('negado', achados.length ? 'Código repetido' : 'Não encontrado', [achados.length ? 'Mais de um ingresso começa assim. Digite mais caracteres.' : 'Nenhum ingresso da lista deste aparelho começa com esse código.']);
    }
    try {
      const cod = await q(sb.rpc('portaria_por_codigo', { p_evento: id, p_inicio: v }));
      if (!cod) return mostrar('negado', 'Não encontrado', ['Nenhum ingresso deste jogo começa com esse código. Confira ou busque pelo nome.']);
      validar(cod);
    } catch (err) { mostrar('negado', 'Código incompleto', [esc(err.message || '')]); }
  });
  let ptTimer = null;
  $('#pt-termo').addEventListener('input', () => { clearTimeout(ptTimer); ptTimer = setTimeout(() => { const t = $('#pt-termo').value.trim(); if (t.length === 1) return; termoAtual = t || null; if (!t) { $('#pt-lista').innerHTML = ''; return; } buscar().catch(falha); }, 220); });
  $('#pt-busca').addEventListener('submit', async (ev) => { ev.preventDefault(); const t = $('#pt-termo').value.trim(); if (t.length === 1) return aviso('Digite ao menos 2 letras.', true); termoAtual = t; try { await buscar(); } catch (err) { falha(err); } });
  $('#pt-avulso')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const botao = $('button', ev.target); botao.disabled = true;
    try {
      const dados = { evento: id, nome: $('#av-nome').value.trim(), telefone: $('#av-tel').value || null, forma: $('#av-forma').value, lote: $('#av-lote')?.value || null,
        valor: $('#av-lote') ? (lotesVenda.find((l) => l.id === $('#av-lote').value)?.preco_centavos ?? e.preco_centavos) : e.preco_centavos };
      if (dados.nome.length < 3) throw new Error('Informe o nome completo do participante.');
      if (!OFF.online && listaLocal().length >= (base.evento?.vagas || e.vagas)) throw new Error('Jogo lotado: não há vaga para venda na hora.');
      const x = await acaoOuFila(() => q(sb.rpc('portaria_venda_avulsa', { p_evento: id, p_nome: dados.nome, p_telefone: dados.telefone, p_forma: dados.forma, p_termo_assinado: $('#av-termo').checked, p_lote: dados.lote })), 'venda_avulsa', dados, 'Venda na hora para ' + dados.nome);
      const ing = x.dado || { participante_nome: dados.nome, forma_pagamento: dados.forma, valor_centavos: dados.valor };
      mostrar('liberado', 'Entrada liberada', [`<b>${esc(ing.participante_nome)}</b>`, `Venda na hora · ${pagto(ing.forma_pagamento)} ${brl(ing.valor_centavos)}`, x.offline ? '<span class="chip pendente-envio">Offline</span> Venda guardada neste aparelho: será enviada quando a conexão voltar.' : '']);
      ev.target.reset(); painelRes.scrollIntoView({ behavior: 'smooth', block: 'center' }); atualizar();
    } catch (err) { falha(err); }
    botao.disabled = false;
  });
  $('#pt-ocorrencia').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { const oc = { evento: id, tipo: $('#oc-tipo').value, gravidade: $('#oc-grav').value, descricao: $('#oc-desc').value, envolvidos: $('#oc-env').value || null };
      const x = await acaoOuFila(() => q(sb.rpc('registrar_ocorrencia', { p_evento: id, p_tipo: oc.tipo, p_gravidade: oc.gravidade, p_descricao: oc.descricao, p_envolvidos: oc.envolvidos })), 'ocorrencia', oc, 'Ocorrência na portaria');
      aviso(x.offline ? 'Ocorrência guardada neste aparelho. Será enviada quando a conexão voltar.' : 'Ocorrência registrada.'); ev.target.reset(); ocorrencias(); } catch (err) { falha(err); }
  });
  atualizar().catch(() => {});
  equipamentos().catch((err) => { if (ehFalhaDeRede(err)) { const a = $('#pt-equip'); if (a) a.innerHTML = '<p class="vazio">Empréstimo de equipamentos precisa de conexão com o servidor.</p>'; } else falha(err); });
  ocorrencias().catch(() => {});
  const renovar = setInterval(() => { if (!vivo()) return clearInterval(renovar); if (OFF.online && !document.hidden) atualizar().catch(() => {}); }, 60000);
  try {
    // O leitor de QR (375 KB) só é baixado quando a portaria abre, e fica guardado para funcionar offline
    if (typeof Html5Qrcode === 'undefined') await new Promise((ok, erro) => { const sc = document.createElement('script'); sc.src = RAIZ + 'vendor/html5-qrcode.min.js'; sc.onload = ok; sc.onerror = () => erro(new Error('Não foi possível carregar o leitor de QR.')); document.head.appendChild(sc); });
    const l = new Html5Qrcode('leitor');
    await l.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } }, (texto) => validar(texto), () => {});
    leitorAtivo = l;
  } catch (err) {
    $('#leitor').innerHTML = '<p class="vazio" style="padding:16px">Não foi possível abrir a câmera. Libere o acesso à câmera no navegador, digite o código ou busque pelo nome.</p>';
  }
}

/* ---------------- Financeiro: fechamento, conciliação e PDF ---------------- */

function carregarScript(src) {
  return new Promise((ok, erro) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Não foi possível carregar o gerador de PDF.')); document.head.appendChild(s); });
}
async function exportarPdf(nome, titulo, subtitulo, resumo, cabecalho, linhas) {
  if (!window.jspdf) await carregarScript(RAIZ + 'vendor/jspdf.umd.min.js?v=1');
  if (!window.jspdf.jsPDF.API.autoTable) await carregarScript(RAIZ + 'vendor/jspdf.plugin.autotable.min.js?v=1');
  const doc = new window.jspdf.jsPDF({ orientation: cabecalho.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(16); doc.text('Airsoft Base Brasil', 40, 44);
  doc.setFontSize(12); doc.text(titulo, 40, 64);
  doc.setFontSize(9); doc.setTextColor(90); doc.text(subtitulo + ' · gerado em ' + dataBR(new Date().toISOString()), 40, 80);
  let y = 96;
  if (resumo.length) { doc.autoTable({ startY: y, body: resumo, theme: 'plain', styles: { fontSize: 9, cellPadding: 2 }, columnStyles: { 0: { textColor: 90 }, 1: { fontStyle: 'bold' } }, margin: { left: 40, right: 40 } }); y = doc.lastAutoTable.finalY + 14; }
  doc.autoTable({ startY: y, head: [cabecalho], body: linhas, styles: { fontSize: 8, cellPadding: 3 }, headStyles: { fillColor: [69, 77, 63] }, alternateRowStyles: { fillColor: [245, 241, 233] }, margin: { left: 40, right: 40 } });
  doc.save(nome);
}

async function financeiroFase2({ escopo, campoId, eventoId, podeEditar, lancs, evs }) {
  const alvo = $('#f-fase2');
  if (!alvo || escopo === 'geral') return;
  const [pags, fechs] = await Promise.all([
    q(sb.rpc('pagamentos_para_conciliar', { p_campo: campoId, p_evento: escopo === 'evento' ? eventoId : null })),
    escopo === 'evento' ? q(sb.from('fechamentos').select('*, quem:profiles!fechamentos_fechado_por_fkey(nome)').eq('evento_id', eventoId).order('fechado_em', { ascending: false })) : [],
  ]);
  const atual = fechs.find((f) => !f.reaberto_em);
  // Fechamentos antigos guardaram um resumo menor: completa com zero para não aparecer "NaN"
  const R0 = atual?.resumo || {};
  const R = atual ? { estornos: 0, alugueis: 0, outras_receitas: 0, despesas_pagas: 0, dinheiro_esperado: 0, ...R0,
    ingressos_recebidos: R0.ingressos_recebidos ?? R0.receita_centavos ?? 0, resultado: R0.resultado ?? R0.receita_centavos ?? 0, entradas: R0.entradas ?? R0.ingressos ?? 0 } : null;
  const linhaResumo = (rot, v, forte) => `<tr><td>${rot}</td><td>${forte ? '<b>' + v + '</b>' : v}</td></tr>`;
  let fechamento = '';
  if (escopo === 'evento') {
    fechamento = `<div class="caixa"><h2>Fechamento do jogo</h2>${atual ? `<p><span class="chip ok">Fechado</span> em ${dataBR(atual.fechado_em)}${atual.quem?.nome ? ' por ' + esc(atual.quem.nome) : ''}. Vendas, estornos e lançamentos deste jogo ficam travados.</p>
        <div class="tabela-box"><table><tbody>
          ${linhaResumo('Ingressos recebidos', brl(R.ingressos_recebidos))}${linhaResumo('Estornos', sinal(-R.estornos))}${linhaResumo('Aluguel de equipamentos', brl(R.alugueis))}
          ${linhaResumo('Outras receitas', brl(R.outras_receitas))}${linhaResumo('Despesas pagas', sinal(-R.despesas_pagas))}${linhaResumo('Resultado', sinal(R.resultado), true)}
          ${linhaResumo('Dinheiro esperado no caixa', brl(R.dinheiro_esperado))}${R.dinheiro_contado != null ? linhaResumo('Dinheiro contado', brl(R.dinheiro_contado)) + linhaResumo('Diferença de caixa', sinal(R.diferenca_caixa), true) : ''}
          ${linhaResumo('Entradas na portaria', R.entradas)}${R.despesas_em_aberto ? linhaResumo('Despesas ainda em aberto', brl(R.despesas_em_aberto)) : ''}
          ${R.ingressos_pendentes ? linhaResumo('Ingressos sem pagamento', R.ingressos_pendentes) : ''}${R.equipamentos_nao_devolvidos ? linhaResumo('Equipamentos não devolvidos', R.equipamentos_nao_devolvidos) : ''}
        </tbody></table></div>${atual.observacao ? `<p class="vazio">Observação: ${esc(atual.observacao)}</p>` : ''}
        <div class="acoes"><button class="btn sec mini" type="button" id="fc-pdf">Exportar fechamento (PDF)</button></div>
        ${podeEditar ? '<form id="fc-reabrir" class="campos-form"><label>Motivo para reabrir<input id="fc-motivo" required maxlength="200"></label><button class="btn sec" type="submit">Reabrir financeiro do jogo</button></form>' : ''}`
      : `<p class="sub">Confere o caixa, registra o resultado e trava o jogo: depois de fechado, nada que mexe em dinheiro muda sem reabrir.</p>
        ${podeEditar ? `<form id="fc-fechar"><div class="campos-form">
          <label>Dinheiro contado no caixa (R$, opcional)<input type="number" id="fc-contado" min="0" step="0.01"></label>
          <label>Observação (opcional)<input id="fc-obs" maxlength="300"></label></div>
          <button class="btn" type="submit">Fechar financeiro do jogo</button></form>` : '<p class="vazio">Seu login não fecha o financeiro deste campo.</p>'}`}
      ${fechs.filter((f) => f.reaberto_em).map((f) => `<p class="vazio">Fechado em ${dataBR(f.fechado_em)} e reaberto em ${dataBR(f.reaberto_em)}: ${esc(f.reaberto_motivo || '')}</p>`).join('')}</div>`;
  }
  const pagos = lancs.filter((l) => l.pago);
  const itens = [
    ...pags.map((p) => ({ tipo: 'ingresso', id: p.id, data: p.pago_em, desc: `Ingresso · ${p.nome || ''}${escopo === 'campo' ? ' · ' + p.titulo : ''}`, forma: pagto(p.forma), valor: p.valor_centavos, ok: p.conciliado_em, nota: p.estorno_centavos != null ? `Estornado ${brl(p.estorno_centavos)}` : '' })),
    ...pagos.map((l) => ({ tipo: 'lancamento', id: l.id, data: l.pago_em, desc: `${l.categoria} · ${l.descricao}${escopo === 'campo' && l.evento_id ? ' · ' + (evs.find((x) => x.id === l.evento_id)?.titulo || '') : ''}`, forma: '', valor: (l.tipo === 'despesa' ? -1 : 1) * l.valor_centavos, ok: l.conciliado_em, nota: '' })),
  ].sort((a, b) => String(b.data).localeCompare(String(a.data)));
  const faltam = itens.filter((x) => !x.ok);
  alvo.innerHTML = `${fechamento}<div class="caixa"><h2>Conciliação com o extrato</h2>
    <p class="sub">Marque o que você já conferiu no extrato do banco ou no caixa. Serve para achar pagamento confirmado que não caiu, ou que caiu em dobro.</p>
    <div class="stats"><div class="stat"><b>${itens.length - faltam.length} de ${itens.length}</b><span>Conferidos</span></div>
      <div class="stat"><b>${brl(faltam.filter((x) => x.valor > 0).reduce((s, x) => s + x.valor, 0))}</b><span>Entradas a conferir</span></div>
      <div class="stat"><b>${brl(-faltam.filter((x) => x.valor < 0).reduce((s, x) => s + x.valor, 0))}</b><span>Saídas a conferir</span></div></div>
    <label class="inline"><input type="checkbox" id="cc-so-faltam" checked> Mostrar só o que falta conferir</label>
    <div class="tabela-box"><table><thead><tr><th>Conferido</th><th>Data</th><th>Descrição</th><th>Forma</th><th>Valor</th></tr></thead><tbody id="cc-linhas"></tbody></table></div></div>`;
  const desenhar = () => {
    const ver = $('#cc-so-faltam').checked ? itens.filter((x) => !x.ok) : itens;
    $('#cc-linhas').innerHTML = ver.map((x) => `<tr><td><input type="checkbox" aria-label="Conferido no extrato" data-cc="${x.tipo}" data-id="${x.id}"${x.ok ? ' checked' : ''}${podeEditar ? '' : ' disabled'}></td>
      <td>${x.data ? (String(x.data).length > 10 ? dataBR(x.data) : diaBR(x.data)) : ''}</td><td>${esc(x.desc)}${x.nota ? `<br><span class="vazio">${esc(x.nota)}</span>` : ''}</td><td>${x.forma}</td><td>${sinal(x.valor)}</td></tr>`).join('')
      || '<tr><td colspan="5" class="vazio">Nada para conferir.</td></tr>';
    $$('[data-cc]').forEach((c) => c.addEventListener('change', async () => {
      try { await q(sb.rpc('conciliar', { p_tipo: c.dataset.cc, p_id: c.dataset.id, p_ok: c.checked })); itens.find((x) => x.id === c.dataset.id).ok = c.checked ? new Date().toISOString() : null; }
      catch (err) { c.checked = !c.checked; falha(err); }
    }));
  };
  desenhar();
  $('#cc-so-faltam').addEventListener('change', desenhar);
  $('#fc-fechar')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!doisToques($('button', ev.target), 'Confirmar fechamento')) return;
    try { await q(sb.rpc('fechar_evento', { p_evento: eventoId, p_dinheiro_contado_centavos: $('#fc-contado').value ? reais('#fc-contado') : null, p_obs: $('#fc-obs').value || null })); aviso('Financeiro do jogo fechado.'); rotear(); } catch (err) { falha(err); }
  });
  $('#fc-reabrir')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await q(sb.rpc('reabrir_evento', { p_evento: eventoId, p_motivo: $('#fc-motivo').value })); aviso('Financeiro reaberto.'); rotear(); } catch (err) { falha(err); }
  });
  $('#fc-pdf')?.addEventListener('click', async () => {
    const ev = evs.find((x) => x.id === eventoId);
    const txt = (c) => 'R$ ' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    try {
      await exportarPdf('fechamento-evento.pdf', 'Fechamento financeiro · ' + (ev?.titulo || 'Jogo'), 'Fechado em ' + dataBR(atual.fechado_em),
        [['Ingressos recebidos', txt(R.ingressos_recebidos)], ['Estornos', txt(-R.estornos)], ['Aluguel de equipamentos', txt(R.alugueis)], ['Outras receitas', txt(R.outras_receitas)], ['Despesas pagas', txt(-R.despesas_pagas)], ['Resultado', txt(R.resultado)],
          ['Dinheiro esperado no caixa', txt(R.dinheiro_esperado)], ...(R.dinheiro_contado != null ? [['Dinheiro contado', txt(R.dinheiro_contado)], ['Diferença de caixa', txt(R.diferenca_caixa)]] : []), ['Entradas na portaria', String(R.entradas)]],
        ['Data', 'Descrição', 'Forma', 'Valor', 'Conferido'], itens.map((x) => [x.data ? (String(x.data).length > 10 ? dataBR(x.data) : diaBR(x.data)) : '', x.desc + (x.nota ? ' (' + x.nota + ')' : ''), x.forma, txt(x.valor), x.ok ? 'Sim' : 'Não']));
    } catch (err) { falha(err); }
  });
}

/* ---------------- Reservas aguardando pagamento (painel do Comando) ---------------- */

async function reservasPendentes() {
  const caixa = $('#reservas-pendentes');
  if (!caixa) return;
  const lista = await q(sb.from('ingressos').select('id, compra_id, participante_nome, valor_centavos, forma_pagamento, created_at, evento:eventos(id, titulo, data_inicio, status), cliente:profiles!ingressos_cliente_id_fkey(nome, telefone)').eq('status', 'aguardando_pagamento').order('created_at'));
  const grupos = [...lista.reduce((m, i) => m.set(i.compra_id || i.id, [...(m.get(i.compra_id || i.id) || []), i]), new Map()).values()];
  if (!grupos.length) { caixa.innerHTML = ''; return; }
  const dias = (d) => { const n = Math.floor((Date.now() - new Date(d)) / 86400000); return n <= 0 ? 'hoje' : n === 1 ? 'há 1 dia' : `há ${n} dias`; };
  caixa.innerHTML = `<div class="caixa"><h2>Reservas aguardando pagamento</h2>
    <p class="sub">${grupos.length} ${grupos.length > 1 ? 'reservas' : 'reserva'}, ${brl(soma(lista))}. Confira os comprovantes no WhatsApp e os Pix no banco.</p>
    <div class="tabela-box"><table class="cartoes-celular tab-reservas"><thead><tr><th>Reserva</th><th>Jogo</th><th>Quem reservou</th><th>Valor</th><th></th></tr></thead><tbody>
    ${grupos.map((g) => { const i = g[0], cod = 'CDB' + String(i.compra_id || i.id).replace(/-/g, '').slice(0, 10).toUpperCase(); const tel = i.cliente?.telefone ? String(i.cliente.telefone).replace(/\D/g, '') : '';
      return `<tr><td><b>${cod}</b><br><span class="vazio">${dias(i.created_at)}</span></td>
      <td><a href="#/painel/evento/${i.evento.id}">${esc(i.evento.titulo)}</a><br><span class="vazio">${dataBR(i.evento.data_inicio)}</span></td>
      <td>${esc(i.cliente?.nome || '')}${tel ? `<br><a href="${esc(linkWhats(tel.length <= 11 ? '55' + tel : tel, `Olá! Sobre a sua reserva ${cod} em ${i.evento.titulo}:`))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}<br><span class="vazio">${g.map((x) => esc(x.participante_nome || '')).join(', ')}</span></td>
      <td>${brl(soma(g))}<br><span class="vazio">${pagto(i.forma_pagamento)} · ${g.length} ${g.length > 1 ? 'ingressos' : 'ingresso'}</span></td>
      <td><div class="acoes"><button class="btn mini" type="button" data-rp-ok="${i.compra_id || ''}" data-rp-id="${i.id}">Confirmar pagamento</button>
        <button class="btn sec mini" type="button" data-rp-cancelar="${g.map((x) => x.id).join(',')}">Cancelar reserva</button></div></td></tr>`; }).join('')}
    </tbody></table></div></div>`;
  $$('[data-rp-ok]', caixa).forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { if (b.dataset.rpOk) await q(sb.rpc('confirmar_compra', { p_compra: b.dataset.rpOk })); else await q(sb.rpc('confirmar_pagamento', { p_ingresso: b.dataset.rpId })); aviso('Pagamento confirmado. O jogador recebe o aviso e o QR Code fica liberado.'); reservasPendentes(); }
    catch (e) { falha(e); b.disabled = false; }
  }));
  $$('[data-rp-cancelar]', caixa).forEach((b) => b.addEventListener('click', async () => {
    if (!doisToques(b, 'Toque de novo para cancelar')) return;
    b.disabled = true;
    try { for (const id of b.dataset.rpCancelar.split(',')) await q(sb.rpc('cancelar_ingresso', { p_ingresso: id, p_motivo: 'Pagamento não identificado' })); aviso('Reserva cancelada. O jogador recebe o aviso e a vaga volta para a venda.'); reservasPendentes(); }
    catch (e) { falha(e); b.disabled = false; }
  }));
}
