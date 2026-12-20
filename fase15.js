/* Fase 15: recebimentos da plataforma pelo Asaas (Admin Master) e página de pagamento.
   - Admin Master cria a cobrança (avulsa, de um contrato ou de uma fatura de loja); o servidor fala com o Asaas.
   - O pagador abre /#/pagar/<token>: Pix com QR Code na hora, boleto, e crédito ou débito na página segura do Asaas.
   - O número do cartão nunca passa pelo nosso site. A baixa é automática pelo aviso do Asaas. */

const CATEGORIA_ASAAS = { mensalidade: 'Mensalidade', patrocinio: 'Patrocínio', campo: 'Campo', loja: 'Loja', outro: 'Outro' };
const SITUACAO_ASAAS = { pendente: ['Aguardando pagamento', 'alerta'], pago: ['Pago', 'ok'], vencido: ['Vencida', 'vermelho'], cancelado: ['Cancelada', 'cinza'], estornado: ['Estornada', 'cinza'] };
const FORMA_ASAAS = { pix: 'Pix', boleto: 'Boleto', cartao: 'Cartão', outro: 'Outro' };
const linkPagamento = (token) => `${location.origin}/pagar/${token}`;
const docFormatado = (d) => { d = String(d || '').replace(/\D/g, ''); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : d; };

async function chamarAsaas(corpo) {
  const { data, error } = await sb.functions.invoke('asaas', { body: corpo });
  if (error) {
    let msg = ''; try { msg = (await error.context?.json?.())?.erro || ''; } catch { /* sem corpo */ }
    throw new Error(msg || 'Não foi possível falar com o servidor de pagamentos. Tente de novo.');
  }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

/* ---------------- Admin Master: Recebimentos ---------------- */
async function recebimentos() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Esta área é só do Admin Master.');
  const [st, lista, cart, taxas] = await Promise.all([chamarAsaas({ acao: 'status' }).catch((e) => ({ conectado: false, erro: e.message })), q(sb.from('asaas_cobrancas').select('*').order('created_at', { ascending: false }).limit(500)),
    q(sb.rpc('admin_carteira_status')).catch(() => ({})), q(sb.rpc('admin_taxa_plataforma', { p_dias: 30 })).catch(() => [])]);
  const hoje = hojeISO(), mes = hoje.slice(0, 7);
  const pagas = lista.filter((c) => c.status === 'pago');
  const doMes = pagas.filter((c) => (c.pago_em || '').slice(0, 7) === mes);
  const abertas = lista.filter((c) => ['pendente', 'vencido'].includes(c.status));
  const soma = (l, k = 'valor_centavos') => l.reduce((t, c) => t + Number(c[k] || 0), 0);
  const stat = (v, r) => `<div class="stat"><b>${v}</b><span>${r}</span></div>`;
  const amb = st.ambiente === 'producao' ? '<span class="chip ok">Produção · dinheiro real</span>' : '<span class="chip alerta">Sandbox · ambiente de teste do Asaas</span>';
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Recebimentos</h1>
    <p class="sub">Tudo o que a plataforma recebe (mensalidades, patrocínios e cobranças avulsas) pelo Asaas, direto na sua conta. Pix, boleto e cartão de crédito ou débito. A baixa é automática.</p>
    <div class="caixa"><div class="linha"><h2>Conta Asaas</h2>${st.ambiente ? amb : ''}</div>
      ${st.conectado ? `<p><span class="chip ok">Conectada</span> ${st.saldo != null ? `Saldo disponível no Asaas: <b>${brl(Math.round(st.saldo * 100))}</b>` : ''}</p>
        <div class="acoes"><button class="btn sec mini" type="button" id="as-avisos">Ligar aviso automático</button><button class="btn mini" type="button" id="as-nova">Nova cobrança</button></div>
        <p class="vazio">O aviso automático faz o Asaas contar para o sistema, na hora, quando alguém paga. Ligue uma vez depois de conectar a conta.</p>`
      : `<p><span class="chip vermelho">Não conectada</span> ${st.erro ? esc(st.erro) : 'Falta a chave da API do Asaas no servidor.'}</p>
        <p class="vazio">No Asaas: Menu do usuário → Integrações → Chaves de API → Gerar chave. A chave é colada direto no cofre seguro do servidor, nunca aqui na tela.</p>`}</div>
    <div class="caixa"><div class="linha"><h2>Taxa da plataforma por ingresso</h2>${(st.ambiente === 'producao' ? cart?.producao : cart?.sandbox) ? '<span class="chip ok">Ligada</span>' : '<span class="chip alerta">Falta a carteira</span>'}</div>
      <p class="vazio">Em cada ingresso e aluguel pago online, R$ 0,40 vai direto para a conta Asaas da plataforma, dentro da "Taxa Administrativa do Site". O jogador vê uma taxa só, e o campo recebe o valor cheio dele. Para isso o sistema precisa do código da sua carteira no Asaas (walletId).</p>
      <p>${(st.ambiente === 'producao' ? cart?.producao : cart?.sandbox) ? `Carteira ${st.ambiente === 'producao' ? 'de produção' : 'do Sandbox'} salva: final <b>${esc(st.ambiente === 'producao' ? cart.producao : cart.sandbox)}</b>` : 'Nenhuma carteira salva ainda. Enquanto isso, as vendas funcionam normalmente, só sem a divisão dos R$ 0,40.'}</p>
      <div class="acoes"><button class="btn mini" type="button" id="as-cart-auto"${st.conectado ? '' : ' disabled'}>Buscar carteira automaticamente</button><button class="btn sec mini" type="button" id="as-cart-manual">Colar o walletId</button></div>
      ${(taxas || []).length ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Campo (30 dias)</th><th>Pagas online</th><th>Recebido</th><th>Não repassado</th></tr></thead><tbody>${taxas.map((t) => `<tr><td data-rot="Campo"><b>${esc(t.campo)}</b>${t.sem_split ? '<br><span class="chip alerta">Split desligado no Asaas do campo</span>' : ''}</td><td data-rot="Pagas online">${t.pagas}</td><td data-rot="Recebido">${brl(t.recebido)}</td><td data-rot="Não repassado">${brl(t.perdido)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum ingresso ou aluguel pago online nos últimos 30 dias.</p>'}</div>
    <div class="stats">${stat(brl(soma(doMes)), 'Recebido neste mês')}${stat(brl(soma(doMes, 'valor_liquido_centavos')), 'Líquido do mês (após taxas do Asaas)')}
      ${stat(brl(soma(abertas)), `A receber${abertas.filter((c) => c.status === 'vencido' || c.vencimento < hoje).length ? ` · ${abertas.filter((c) => c.status === 'vencido' || c.vencimento < hoje).length} vencidas` : ''}`)}${stat(pagas.length, 'Cobranças pagas (total)')}</div>
    <div class="caixa"><div class="linha"><h2>Cobranças</h2>${st.conectado ? '<button class="btn sec mini" type="button" id="as-nova2">Nova cobrança</button>' : ''}</div>
      ${lista.length ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Cobrança</th><th>Quem paga</th><th>Valor</th><th>Vencimento</th><th>Situação</th><th></th></tr></thead><tbody>
        ${lista.map((c) => `<tr><td data-rot="Cobrança"><b>${esc(c.descricao)}</b><br><small class="vazio">${CATEGORIA_ASAAS[c.categoria] || ''}${c.origem !== 'avulsa' ? ` · ${c.origem === 'loja' ? 'fatura de loja' : 'contrato'}` : ''}${c.ambiente === 'sandbox' ? ' · teste' : ''}</small></td>
          <td data-rot="Quem paga">${esc(c.cliente_nome)}<br><small class="vazio">${esc(docFormatado(c.cliente_documento))}</small></td>
          <td data-rot="Valor"><b>${brl(c.valor_centavos)}</b>${c.valor_liquido_centavos != null ? `<br><small class="vazio">líquido ${brl(c.valor_liquido_centavos)}</small>` : ''}</td>
          <td data-rot="Vencimento">${diaBR(c.vencimento)}</td>
          <td data-rot="Situação"><span class="chip ${SITUACAO_ASAAS[c.status][1]}">${SITUACAO_ASAAS[c.status][0]}</span>${c.pago_em ? `<br><small class="vazio">${FORMA_ASAAS[c.forma_paga] || ''} em ${diaBR(c.pago_em)}</small>` : ''}</td>
          <td><div class="acoes">${['pendente', 'vencido'].includes(c.status) ? `<button class="btn mini" type="button" data-as-link="${c.id}">Enviar link</button>` : ''}
            <a class="btn sec mini" href="${RAIZ}#/pagar/${c.token}" target="_blank" rel="noopener">Ver página</a>
            <button class="btn sec mini" type="button" data-as-sync="${c.id}">Atualizar</button>
            ${['pendente', 'vencido'].includes(c.status) ? `<button class="btn sec mini" type="button" data-as-cancelar="${c.id}">Cancelar</button>` : ''}
            ${c.ambiente === 'sandbox' && ['pendente', 'vencido'].includes(c.status) ? `<button class="btn sec mini" type="button" data-as-simular="${c.id}" data-forma="PIX">Simular Pix pago</button><button class="btn sec mini" type="button" data-as-simular="${c.id}" data-forma="BOLETO">Simular boleto pago</button>` : ''}
            ${c.comprovante_url ? `<a class="btn sec mini" href="${esc(c.comprovante_url)}" target="_blank" rel="noopener">Comprovante</a>` : ''}</div></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="vazio">Nenhuma cobrança ainda. Crie a primeira em "Nova cobrança", ou use o botão "Cobrar pelo Asaas" em Receita da plataforma e em Financeiro das lojas.</p>'}</div>`;
  $('#as-cart-auto')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { await chamarAsaasCampo({ acao: 'carteira_plataforma' }); aviso('Carteira da plataforma salva. A taxa de R$ 0,40 já vai para a sua conta.'); recebimentos(); } catch (err) { falha(err); e.currentTarget.disabled = false; }
  });
  $('#as-cart-manual')?.addEventListener('click', () => {
    const m = abrirModal(`<h2>Colar o walletId</h2><p class="vazio">No Asaas: Minha conta → Integrações → a "Carteira" (walletId) aparece junto das chaves de API. É um código no formato 00000000-0000-0000-0000-000000000000.</p>
      <form id="cart-f" class="campos-form"><label>walletId<input id="cart-id" required maxlength="36" autocomplete="off" spellcheck="false"></label>
      <div class="acoes"><button class="btn sec" type="button" data-f>Voltar</button><button class="btn" type="submit">Salvar</button></div></form>`);
    m.querySelector('[data-f]').addEventListener('click', fecharModal);
    m.querySelector('#cart-f').addEventListener('submit', async (ev) => { ev.preventDefault();
      try { await chamarAsaasCampo({ acao: 'carteira_plataforma', carteira: m.querySelector('#cart-id').value.trim() }); fecharModal(); aviso('Carteira salva.'); recebimentos(); } catch (err) { falha(err); } });
  });
  const nova = () => formCobrancaAsaas({ origem: 'avulsa', aoCriar: recebimentos });
  $('#as-nova')?.addEventListener('click', nova); $('#as-nova2')?.addEventListener('click', nova);
  $('#as-avisos')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { const r = await chamarAsaas({ acao: 'ligar_avisos' }); aviso(r.atualizado ? 'Aviso automático atualizado no Asaas.' : 'Aviso automático ligado no Asaas.'); } catch (err) { falha(err); }
    e.currentTarget.disabled = false;
  });
  $$('[data-as-link]').forEach((b) => b.addEventListener('click', () => modalLinkAsaas(lista.find((c) => c.id === b.dataset.asLink))));
  $$('[data-as-sync]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; try { await chamarAsaas({ acao: 'sincronizar', id: b.dataset.asSync }); aviso('Situação conferida no Asaas.'); recebimentos(); } catch (e) { b.disabled = false; falha(e); }
  }));
  $$('[data-as-simular]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true; try { await chamarAsaas({ acao: 'simular_pago', id: b.dataset.asSimular, forma: b.dataset.forma }); aviso('Pagamento de teste confirmado no Sandbox.'); recebimentos(); } catch (e) { b.disabled = false; falha(e); }
  }));
  $$('[data-as-cancelar]').forEach((b) => b.addEventListener('click', async () => {
    const c = lista.find((x) => x.id === b.dataset.asCancelar);
    const m = abrirModal(`<h2>Cancelar cobrança?</h2><p><b>${esc(c.descricao)}</b> · ${brl(c.valor_centavos)}</p><p>O link de pagamento deixa de funcionar e a cobrança é apagada no Asaas.</p>
      <div class="acoes"><button class="btn sec" type="button" data-f>Voltar</button><button class="btn" type="button" data-ok>Cancelar cobrança</button></div>`);
    m.querySelector('[data-f]').addEventListener('click', fecharModal);
    m.querySelector('[data-ok]').addEventListener('click', async (ev) => {
      ev.currentTarget.disabled = true;
      try { await chamarAsaas({ acao: 'cancelar', id: c.id }); fecharModal(); aviso('Cobrança cancelada.'); recebimentos(); } catch (e) { fecharModal(); falha(e); }
    });
  }));
}

function modalLinkAsaas(c) {
  const link = linkPagamento(c.token);
  const texto = `Olá, ${String(c.cliente_nome).split(' ')[0]}! Segue o link para pagamento de "${c.descricao}" (${brl(c.valor_centavos)}, vencimento ${diaBR(c.vencimento)}). Pix, boleto ou cartão: ${link}`;
  const fone = String(c.cliente_telefone || '').replace(/\D/g, '');
  const m = abrirModal(`<h2>Link de pagamento</h2><p>${esc(c.descricao)} · <b>${brl(c.valor_centavos)}</b></p>
    <label>Link<input readonly value="${esc(link)}" id="as-l"></label>
    <div class="acoes"><button class="btn" type="button" data-cp>Copiar link</button>
      <a class="btn sec" target="_blank" rel="noopener" href="https://wa.me/${fone ? (fone.length <= 11 ? '55' + fone : fone) : ''}?text=${encodeURIComponent(texto)}">Enviar no WhatsApp</a>
      ${c.cliente_email ? `<a class="btn sec" href="mailto:${esc(c.cliente_email)}?subject=${encodeURIComponent('Pagamento: ' + c.descricao)}&body=${encodeURIComponent(texto)}">Enviar por e-mail</a>` : ''}
      <button class="btn sec" type="button" data-f>Fechar</button></div>`);
  m.querySelector('[data-f]').addEventListener('click', fecharModal);
  m.querySelector('[data-cp]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); aviso('Link copiado.'); } catch { m.querySelector('#as-l').select(); } });
}

// Formulário de nova cobrança. opts: { origem, idOrigem, descricao, valor_centavos, vencimento, categoria, nome, aoCriar }
function formCobrancaAsaas(opts = {}) {
  const amanha = new Date(Date.now() + 86400e3 * 3).toISOString().slice(0, 10);
  const venc = opts.vencimento && opts.vencimento >= hojeISO() ? opts.vencimento : amanha;
  const m = abrirModal(`<h2>Cobrar pelo Asaas</h2><p class="vazio">Quem paga recebe um link com Pix, boleto e cartão de crédito ou débito.</p>
    <form id="as-form"><div class="campos-form">
      <label>Descrição<input id="as-desc" required minlength="3" maxlength="300" value="${esc(opts.descricao || '')}" placeholder="Ex.: Mensalidade dezembro · Campo X"></label>
      <label>Categoria<select id="as-cat">${Object.entries(CATEGORIA_ASAAS).map(([k, v]) => `<option value="${k}"${k === (opts.categoria || 'outro') ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Valor (R$)<input type="number" id="as-valor" min="5" step="0.01" required value="${opts.valor_centavos ? (opts.valor_centavos / 100).toFixed(2) : ''}"></label>
      <label>Vencimento<input type="date" id="as-venc" required min="${hojeISO()}" value="${venc}"></label>
      <label>Nome ou razão social de quem paga<input id="as-nome" required minlength="3" maxlength="120" value="${esc(opts.nome || '')}"></label>
      <label>CPF ou CNPJ<input id="as-doc" required inputmode="numeric" maxlength="18" placeholder="Só números"></label>
      <label>E-mail (opcional)<input type="email" id="as-email" maxlength="120"></label>
      <label>WhatsApp (opcional)<input id="as-fone" inputmode="tel" maxlength="20" placeholder="34 99999-0000"></label>
    </div>${opts.origem && opts.origem !== 'avulsa' ? '<p class="vazio">Quando for paga, a cobrança de origem é marcada como recebida sozinha.</p>' : ''}
    <div class="acoes"><button class="btn sec" type="button" data-f>Voltar</button><button class="btn" type="submit">Gerar cobrança</button></div></form>`);
  m.querySelector('[data-f]').addEventListener('click', fecharModal);
  m.querySelector('#as-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const bt = ev.submitter || m.querySelector('[type=submit]'); bt.disabled = true; bt.textContent = 'Gerando…';
    try {
      const r = await chamarAsaas({ acao: 'criar', origem: opts.origem || 'avulsa', id_origem: opts.idOrigem || null, categoria: $('#as-cat', m).value, descricao: $('#as-desc', m).value.trim(),
        valor_centavos: Math.round(parseFloat($('#as-valor', m).value || '0') * 100), vencimento: $('#as-venc', m).value,
        cliente: { nome: $('#as-nome', m).value.trim(), documento: $('#as-doc', m).value, email: $('#as-email', m).value.trim(), telefone: $('#as-fone', m).value } });
      fecharModal();
      if (r.reaproveitada) aviso('Já existia um link em aberto para esta cobrança: é o mesmo.');
      modalLinkAsaas(r.cobranca);
      opts.aoCriar?.();
    } catch (e) { bt.disabled = false; bt.textContent = 'Gerar cobrança'; aviso(e.message, true); }
  });
}

/* ---------------- Página de pagamento (pública) ---------------- */
let pagarTimer = null;
async function pagar(token) {
  clearTimeout(pagarTimer);
  tituloPagina('Pagamento seguro');
  let d;
  try { d = await chamarAsaas({ acao: 'checkout', token }); }
  catch (e) { app.innerHTML = `<div class="caixa estreita"><h1>Pagamento</h1><p>${esc(e.message)}</p><a class="btn sec" href="#/">Ir para o início</a></div>`; return; }
  const valor = brl(d.valor_centavos);
  const logo = `<picture><source srcset="${RAIZ}assets/logo-96.webp" type="image/webp"><img src="${RAIZ}assets/logo-96.png" alt="" width="56" height="57"></picture>`;
  const resumo = `<aside class="ck-resumo">
      <div class="ck-marca">${logo}<div><small>Pagamento para</small><b>Airsoft Base Brasil</b></div></div>
      <p class="ck-desc">${esc(d.descricao)}</p>
      <p class="ck-valor">${valor}</p>
      <dl class="ck-dados"><div><dt>Vencimento</dt><dd>${diaBR(d.vencimento)}</dd></div><div><dt>Cliente</dt><dd>${esc(d.cliente)}</dd></div></dl>
      <ul class="ck-selos"><li><i class="ck-ic cadeado" aria-hidden="true"></i>Conexão protegida (HTTPS)</li><li><i class="ck-ic escudo" aria-hidden="true"></i>Processado pelo Asaas</li><li><i class="ck-ic cartao" aria-hidden="true"></i>O número do seu cartão não passa pelo nosso site</li></ul>
    </aside>`;
  const faixa = d.teste ? '<p class="ck-teste">Ambiente de teste do Asaas: nenhum valor real é cobrado.</p>' : '';
  if (d.status === 'pago') {
    app.innerHTML = `<div class="ck">${resumo}<section class="ck-pagar ck-ok">${faixa}<div class="ck-check" aria-hidden="true"></div><h1>Pagamento confirmado</h1>
      <p>Obrigado, ${esc(d.cliente)}! Recebemos ${valor}${d.forma_paga ? ` por ${FORMA_ASAAS[d.forma_paga] || ''}` : ''}${d.pago_em ? ` em ${diaBR(d.pago_em)}` : ''}.${({ cartao: ' As próximas cobranças saem sozinhas neste mesmo cartão.', boleto: ' Os próximos boletos chegam no seu WhatsApp e no e-mail.', pix: ' Se você aceitou o Pix Automático, as próximas cobranças saem sozinhas da sua conta.' })[d.forma_assinatura] || ''}</p>
      ${d.cadastro ? `<div class="ck-cadastro"><p><b>Seu acesso está liberado.</b> Também enviamos este link para o seu e-mail.</p><a class="btn grande" href="#/ativar/${esc(d.cadastro)}">Fazer meu cadastro agora</a></div>` : ''}
      ${d.comprovante ? `<a class="btn sec" href="${esc(d.comprovante)}" target="_blank" rel="noopener">Ver comprovante</a>` : ''}</section></div>`;
    return;
  }
  if (d.status === 'cancelado' || d.status === 'estornado') {
    app.innerHTML = `<div class="ck">${resumo}<section class="ck-pagar">${faixa}<h1>Cobrança ${d.status === 'cancelado' ? 'cancelada' : 'estornada'}</h1><p>Este link não está mais ativo. Se precisar, fale com a Airsoft Base Brasil.</p></section></div>`;
    return;
  }
  const fa = d.forma_assinatura;
  let abas = fa === 'cartao' ? [['cartao', 'Cartão de crédito']] : fa === 'pix' && d.pix ? [['pix', 'Pix Automático']] : fa === 'boleto' && (d.boleto_url || d.linha_boleto) ? [['boleto', 'Boleto']] : [];
  if (!abas.length) abas = [d.pix ? ['pix', 'Pix'] : null, ['cartao', 'Cartão'], d.boleto_url || d.linha_boleto ? ['boleto', 'Boleto'] : null].filter(Boolean);
  app.innerHTML = `<div class="ck">${resumo}<section class="ck-pagar">${faixa}
      ${d.status === 'vencido' ? '<p class="ck-alerta">Esta cobrança está vencida, mas ainda pode ser paga.</p>' : ''}
      <h1>${fa ? 'Pague a primeira cobrança' : 'Como você quer pagar?'}</h1>
      <div class="ck-abas" role="tablist">${abas.map(([k, r], i) => `<button type="button" role="tab" class="ck-aba${i === 0 ? ' ativa' : ''}" aria-selected="${i === 0}" data-ck="${k}"><i class="ck-ic ${k}" aria-hidden="true"></i>${r}</button>`).join('')}</div>
      ${d.pix ? `<div class="ck-painel" data-ckp="pix"><p class="ck-passo">Abra o app do seu banco, escolha <b>Pix</b> e leia o QR Code. ${fa === 'pix' ? 'No fim do pagamento, o banco oferece o <b>Pix Automático</b>: aceite, e as próximas cobranças saem sozinhas da sua conta. ' : ''}A confirmação aparece aqui sozinha.</p>
        <div class="ck-qr"><img src="data:image/png;base64,${d.pix.imagem}" alt="QR Code Pix de ${valor}" width="220" height="220"></div>
        <label class="ck-copia">Pix copia e cola<span><input readonly value="${esc(d.pix.copiaecola)}" id="ck-pix"><button class="btn" type="button" data-copiar="ck-pix">Copiar</button></span></label>
        <p class="ck-espera"><span class="ck-pulso" aria-hidden="true"></span>Aguardando o pagamento…</p></div>` : ''}
      <div class="ck-painel" data-ckp="cartao"${d.pix ? ' hidden' : ''}><p class="ck-passo">${fa === 'cartao' ? 'Cartão de crédito <b>recorrente</b>: você cadastra o cartão uma vez, na página segura do Asaas, e as próximas cobranças são feitas sozinhas no mesmo cartão.' : 'Crédito ou débito, na página segura do Asaas. Você digita os dados do cartão lá, protegidos pelo Asaas.'}</p>
        <a class="btn grande" href="${esc(d.pagina_segura)}" target="_blank" rel="noopener">Pagar ${valor} com cartão</a>
        <p class="vazio">Depois de pagar, volte para esta página: ela mostra a confirmação.</p></div>
      ${d.boleto_url || d.linha_boleto ? `<div class="ck-painel" data-ckp="boleto" hidden><p class="ck-passo">O boleto compensa em até 3 dias úteis depois do pagamento.${fa === 'boleto' ? ' Os próximos boletos chegam no seu WhatsApp e no e-mail antes do vencimento.' : ''}</p>
        ${d.linha_boleto ? `<label class="ck-copia">Linha digitável<span><input readonly value="${esc(d.linha_boleto)}" id="ck-bol"><button class="btn" type="button" data-copiar="ck-bol">Copiar</button></span></label>` : ''}
        ${d.boleto_url ? `<a class="btn sec" href="${esc(d.boleto_url)}" target="_blank" rel="noopener">Abrir o boleto (PDF)</a>` : ''}</div>` : ''}
    </section></div>`;
  $$('.ck-painel').forEach((p) => { if (!abas.some(([k]) => k === p.dataset.ckp)) p.remove(); else p.hidden = p.dataset.ckp !== abas[0][0]; });
  $$('.ck-aba').forEach((b) => b.addEventListener('click', () => {
    $$('.ck-aba').forEach((x) => { x.classList.toggle('ativa', x === b); x.setAttribute('aria-selected', String(x === b)); });
    $$('.ck-painel').forEach((p) => { p.hidden = p.dataset.ckp !== b.dataset.ck; });
  }));
  $$('[data-copiar]').forEach((b) => b.addEventListener('click', async () => {
    const i = $('#' + b.dataset.copiar);
    try { await navigator.clipboard.writeText(i.value); b.textContent = 'Copiado!'; setTimeout(() => { b.textContent = 'Copiar'; }, 2500); } catch { i.select(); }
  }));
  // Confere a cada 6 s se já caiu (por até 15 minutos), sem redesenhar a tela enquanto nada muda
  const inicio = Date.now(), rota = hashAtual();
  const conferir = async () => {
    if (hashAtual() !== rota || Date.now() - inicio > 15 * 60e3) return;
    try { const n = await chamarAsaas({ acao: 'checkout', token }); if (n.status === 'pago' && hashAtual() === rota) { pagar(token); return; } } catch { /* tenta de novo */ }
    pagarTimer = setTimeout(conferir, 6000);
  };
  pagarTimer = setTimeout(conferir, 6000);
}

/* ---------------- Botões "Cobrar pelo Asaas" nas telas que já existem ---------------- */
// Contratos da plataforma (fase9) e faturas das lojas (fase14) chamam isto
function cobrarAsaasDe(tipo, x, nome) {
  if (tipo === 'plataforma') formCobrancaAsaas({ origem: 'plataforma', idOrigem: x.id, categoria: x.categoria || 'mensalidade', nome,
    descricao: `${x.rotulo || 'Mensalidade'} ${x.competencia.slice(5, 7)}/${x.competencia.slice(0, 4)} · ${nome}`, valor_centavos: x.valor_centavos, vencimento: x.vencimento, aoCriar: () => rotear() });
  else formCobrancaAsaas({ origem: 'loja', idOrigem: x.id, categoria: 'loja', nome,
    descricao: `Pacote da loja ${x.mes.slice(5, 7)}/${x.mes.slice(0, 4)} · ${nome}`, valor_centavos: Number(x.total_centavos), vencimento: x.vencimento, aoCriar: () => rotear() });
}
