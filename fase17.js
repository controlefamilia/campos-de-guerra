/* Fase 17 — Pix do ingresso direto na conta Asaas do campo.
   - Comando: cola a chave de API do Asaas do campo (guardada criptografada no servidor) e escolhe automático ou manual.
   - Operador: gera o Pix na tela "Meus ingressos"; quando o Pix cai, o ingresso é liberado sozinho e o QR chega por e-mail. */

async function chamarAsaasCampo(corpo) {
  const { data, error } = await sb.functions.invoke('asaas-campo', { body: corpo });
  if (error) {
    let msg = ''; try { msg = (await error.context?.json?.())?.erro || ''; } catch { /* sem corpo */ }
    throw new Error(msg || 'Não foi possível falar com o servidor de pagamentos. Tente de novo.');
  }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

/* ---------------- Quadro do Comando, na página do campo ---------------- */
async function recebimentoAsaas(campoId) {
  const box = $('#recebimento-asaas');
  if (!box) return;
  box.innerHTML = '<h2>Recebimento automático (Asaas)</h2><p class="vazio">Carregando…</p>';
  let st;
  try { st = await chamarAsaasCampo({ acao: 'status', campo_id: campoId }); }
  catch (e) { box.innerHTML = `<h2>Recebimento automático (Asaas)</h2><p class="vazio">${esc(e.message)}</p>`; return; }
  const formChave = (trocar) => `<form id="ra-form" class="ra-form" autocomplete="off">
      <label>Chave de API do Asaas do campo<input type="password" id="ra-chave" required minlength="30" autocomplete="new-password" spellcheck="false" placeholder="Cole aqui a chave (começa com $aact_)"></label>
      <div class="acoes"><button class="btn" type="submit">${trocar ? 'Trocar a chave' : 'Conectar o Asaas do campo'}</button>${trocar ? '<button class="btn sec" type="button" id="ra-cancelar">Cancelar</button>' : ''}</div>
      <p class="ra-seguro"><i class="ck-ic cadeado" aria-hidden="true"></i>A chave é guardada criptografada. Ninguém da plataforma consegue ver, e ela nunca aparece de novo na tela.</p></form>`;
  if (!st.conectado) {
    box.innerHTML = `<h2>Recebimento automático (Asaas)</h2>
      <p>Receba o Pix dos ingressos <b>direto na conta Asaas do campo</b>, sem passar pela plataforma. Quando o Pix cai, o ingresso é liberado sozinho e o operador recebe o QR Code por e-mail. Ninguém precisa conferir comprovante.</p>
      <ol class="ra-passos"><li>Abra ou crie a conta do campo no <a href="https://www.asaas.com" target="_blank" rel="noopener">Asaas</a> (vale CPF ou CNPJ) e cadastre uma chave Pix lá.</li>
        <li>No site do Asaas, abra o menu do usuário → <b>Integrações</b> → <b>Chaves de API</b> → <b>Gerar chave de API</b>. Não marque a opção de saque.</li>
        <li>Ainda em <b>Integrações</b> → <b>Segurança</b>, clique em <b>Habilitar Split de pagamento</b> e confirme com o código do SMS. É por ele que a Taxa Administrativa do Site é repassada.</li>
        <li>Copie a chave e cole abaixo.</li></ol>
      ${formChave(false)}
      <p class="vazio">Enquanto não conectar, continua valendo o Pix manual: chave Pix do campo e comprovante no WhatsApp.</p>`;
  } else {
    const teste = st.ambiente === 'sandbox';
    box.innerHTML = `<h2>Recebimento automático (Asaas)</h2>
      <div class="ra-conta"><span class="chip ok">Conectado</span> <b>${esc(st.conta_nome || 'Conta Asaas do campo')}</b>${st.conta_documento ? ` · ${esc(st.conta_documento)}` : ''}
        ${teste ? ' <span class="chip alerta">Sandbox (teste, sem dinheiro real)</span>' : ' <span class="chip">Produção</span>'}
        <span class="vazio">${st.aviso_ligado ? 'Aviso automático de pagamento ligado.' : 'Aviso automático não ligou: a liberação acontece quando o operador abre a tela de pagamento.'}</span></div>
      ${st.split === false ? '<p class="ra-split"><span class="chip alerta">Falta habilitar o Split</span> No Asaas do campo: <b>Integrações</b> → <b>Segurança</b> → <b>Habilitar Split de pagamento</b> (confirma por SMS). Sem isso a Taxa Administrativa do Site não é repassada à plataforma.</p>' : ''}
      <fieldset class="aa-forma"><legend>Como o campo recebe o Pix dos ingressos</legend>
        <label class="inline"><input type="radio" name="ra-modo" value="auto"${st.automatico ? ' checked' : ''}> <span><b>Automático pelo Asaas.</b> O operador paga o Pix gerado pelo site e o ingresso é liberado sozinho.</span></label>
        <label class="inline"><input type="radio" name="ra-modo" value="manual"${st.automatico ? '' : ' checked'}> <span><b>Manual.</b> O operador paga na chave Pix do campo, manda o comprovante, e a equipe confirma.</span></label></fieldset>
      <div class="acoes"><button class="btn sec" type="button" id="ra-trocar">Trocar a chave</button><button class="btn sec" type="button" id="ra-desligar">Desconectar o Asaas</button>
        ${teste ? '<button class="btn sec" type="button" id="ra-simular">Simular o último Pix como pago (teste)</button>' : ''}</div>
      <div id="ra-troca"></div>`;
    $$('[name=ra-modo]', box).forEach((r) => r.addEventListener('change', async () => {
      try { await chamarAsaasCampo({ acao: 'modo', campo_id: campoId, automatico: r.value === 'auto' }); aviso(r.value === 'auto' ? 'Pix automático ligado para os ingressos.' : 'Pix manual ligado. O Asaas continua conectado.'); }
      catch (e) { falha(e); recebimentoAsaas(campoId); }
    }));
    $('#ra-trocar', box).addEventListener('click', () => {
      $('#ra-troca', box).innerHTML = formChave(true); ligarForm();
      $('#ra-cancelar', box).addEventListener('click', () => { $('#ra-troca', box).innerHTML = ''; });
    });
    $('#ra-desligar', box).addEventListener('click', async (e) => {
      if (!doisToques(e.currentTarget, 'Toque de novo para desconectar')) return;
      e.currentTarget.disabled = true;
      try { await chamarAsaasCampo({ acao: 'desconectar', campo_id: campoId }); aviso('Asaas desconectado.'); recebimentoAsaas(campoId); } catch (err) { falha(err); e.currentTarget.disabled = false; }
    });
    $('#ra-simular', box)?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try { await chamarAsaasCampo({ acao: 'simular_pago', campo_id: campoId }); aviso('Pix de teste confirmado: o ingresso foi liberado e o e-mail saiu.'); } catch (err) { falha(err); }
      e.currentTarget.disabled = false;
    });
  }
  function ligarForm() {
    $('#ra-form', box)?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const bt = $('#ra-form [type=submit]', box), campo = $('#ra-chave', box);
      bt.disabled = true; bt.textContent = 'Conferindo com o Asaas…';
      try {
        const r = await chamarAsaasCampo({ acao: 'conectar', campo_id: campoId, chave: campo.value });
        campo.value = '';
        aviso(r.aviso_erro ? 'Asaas conectado. O aviso automático não ligou, mas os ingressos são liberados quando o operador abre o pagamento.' : 'Asaas conectado. O Pix dos ingressos agora cai direto na conta do campo.');
        recebimentoAsaas(campoId);
      } catch (e) { bt.disabled = false; bt.textContent = 'Conectar o Asaas do campo'; falha(e); }
    });
  }
  ligarForm();
}

/* ---------------- Operador: pagamento online pelo Asaas do campo (Pix, débito ou crédito) ----------------
   O operador paga ingresso + "Taxa Administrativa do Site" (o que o Asaas desconta daquela forma de pagamento).
   O total cai na conta do campo; depois do desconto do Asaas, o campo fica com o valor do ingresso. */
const TAXAS_ONLINE = { pix: { fixo: 215, pct: 0, nome: 'Pix' }, debito: { fixo: 35, pct: 0.0189, nome: 'Cartão de débito' }, credito: { fixo: 49, pct: 0.0299, nome: 'Cartão de crédito' } };
// Inclui R$ 0,40 por ingresso (ou por aluguel) da plataforma; para o jogador é uma taxa só
const TAXA_PLATAFORMA = 40;
function comTaxa(centavos, metodo, qtd = 1) {
  const t = TAXAS_ONLINE[metodo] || TAXAS_ONLINE.pix;
  const total = Math.ceil((centavos + t.fixo + TAXA_PLATAFORMA * Math.max(1, qtd)) / (1 - t.pct));
  return { ingressos: centavos, taxa: total - centavos, total };
}
const contaTaxa = (centavos, metodo, qtd = 1) => { const c = comTaxa(centavos, metodo, qtd);
  return `<div class="conta-taxa"><span>${qtd > 1 ? qtd + ' ingressos' : 'Ingresso'}</span><b>${brl(c.ingressos)}</b><span>Taxa Administrativa do Site</span><b>${brl(c.taxa)}</b>
    <span class="conta-total">Total a pagar</span><b class="conta-total">${brl(c.total)}</b></div>`; };
// Botões das três formas, com o total de cada uma
const opcoesPagamentoOnline = (ingressoId, centavos, evento = '', qtd = 1) => `<div class="pag-opcoes">${Object.entries(TAXAS_ONLINE).map(([k, t]) => {
  const c = comTaxa(centavos, k, qtd);
  return `<button type="button" class="pag-opcao" data-pagar-online="${ingressoId}" data-metodo="${k}" data-centavos="${centavos}" data-qtd="${qtd}" data-evento="${evento}"><b>${t.nome}</b><span>${brl(c.total)}</span><small>taxa ${brl(c.taxa)}</small></button>`;
}).join('')}</div>`;
function ligarPagamentoOnline(raiz = document) {
  $$('[data-pagar-online]', raiz).forEach((b) => b.addEventListener('click', () => pagarOnline(b.dataset.pagarOnline, Number(b.dataset.centavos), b.dataset.metodo, Number(b.dataset.qtd || 1))));
}

let pixAutoTimer = null, CPF_PAGANTE = ''; // CPF só na memória desta aba (não fica gravado no aparelho)
const pixAutomatico = (ingressoId, centavos) => pagarOnline(ingressoId, centavos, 'pix');
async function pagarOnline(ingressoId, centavos, metodo = 'pix', qtd = 1) {
  clearTimeout(pixAutoTimer);
  const t = TAXAS_ONLINE[metodo] || TAXAS_ONLINE.pix, conta = comTaxa(centavos, metodo, qtd);
  const m = abrirModal(`<h2>${t.nome} · ${brl(conta.total)}</h2>${contaTaxa(centavos, metodo, qtd)}<div id="pa-corpo"><p class="vazio">Preparando o pagamento…</p></div>`);
  const corpo = $('#pa-corpo', m);
  const esperar = () => {
    const conferir = async () => {
      if (!document.body.contains(corpo)) return;
      try { const n = await chamarAsaasCampo({ acao: 'consultar', ingresso_id: ingressoId }); if (n.status === 'pago') { mostrar(n); return; } } catch { /* tenta de novo */ }
      pixAutoTimer = setTimeout(conferir, 5000);
    };
    pixAutoTimer = setTimeout(conferir, 5000);
  };
  const mostrar = (r) => {
    if (r.status === 'pago') { fecharModal(); aviso('Pagamento confirmado! O QR de entrada está liberado e foi para o seu e-mail.'); rotear(); return; }
    const teste = r.teste ? '<p class="ck-alerta">Ambiente de teste do Asaas: nenhum valor real é cobrado.</p>' : '';
    if (metodo !== 'pix') {
      if (!r.pagina) { corpo.innerHTML = '<p>O pagamento com cartão não pôde ser aberto agora. Tente de novo em instantes.</p>'; return; }
      corpo.innerHTML = `${teste}<p class="ck-passo">Toque no botão para pagar com <b>${t.nome.toLowerCase()}</b> na página segura do Asaas.${metodo === 'debito' ? ' Lá, escolha <b>Cartão de débito</b>.' : ''} O valor vai direto para a conta do campo.</p>
        <a class="btn" href="${esc(r.pagina)}" target="_blank" rel="noopener">Pagar ${brl(r.valor_centavos)} no cartão</a>
        <p class="ck-espera"><span class="ck-pulso" aria-hidden="true"></span>Depois de pagar, volte aqui: esta tela confirma sozinha.</p>`;
      esperar(); return;
    }
    if (!r.pix) { corpo.innerHTML = '<p>O Pix não pôde ser gerado agora. Tente de novo em instantes.</p>'; return; }
    corpo.innerHTML = `${teste}
      <p class="ck-passo">Abra o app do banco, escolha <b>Pix</b> e leia o QR Code. O dinheiro vai direto para a conta do campo.</p>
      <div class="ck-qr"><img src="data:image/png;base64,${r.pix.imagem}" alt="QR Code Pix de ${brl(r.valor_centavos)}" width="220" height="220"></div>
      <label class="ck-copia">Pix copia e cola<span><input readonly value="${esc(r.pix.copiaecola)}" id="pa-copia"><button class="btn" type="button" id="pa-copiar">Copiar</button></span></label>
      <p class="ck-espera"><span class="ck-pulso" aria-hidden="true"></span>Aguardando o pagamento… esta tela confirma sozinha.</p>`;
    $('#pa-copiar', m).addEventListener('click', async (e) => {
      try { await navigator.clipboard.writeText(r.pix.copiaecola); e.currentTarget.textContent = 'Copiado!'; } catch { $('#pa-copia', m).select(); }
    });
    esperar();
  };
  const pedirCpf = (msg) => {
    corpo.innerHTML = `<p>${esc(msg || 'Para gerar o pagamento, o Asaas pede o CPF de quem está pagando.')}</p>
      <form id="pa-cpf"><label>CPF de quem paga<input id="pa-doc" required inputmode="numeric" maxlength="18" placeholder="Só números" autocomplete="off"></label>
      <div class="acoes"><button class="btn sec" type="button" data-f>Voltar</button><button class="btn" type="submit">Continuar</button></div></form>`;
    $('[data-f]', m).addEventListener('click', fecharModal);
    $('#pa-cpf', m).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const bt = $('#pa-cpf [type=submit]', m); bt.disabled = true; bt.textContent = 'Gerando…';
      try { const cpf = $('#pa-doc', m).value; const r = await chamarAsaasCampo({ acao: 'pagar', ingresso_id: ingressoId, metodo, cpf }); CPF_PAGANTE = cpf; mostrar(r); }
      catch (e) { if (/CPF/i.test(e.message)) pedirCpf(e.message); else corpo.innerHTML = `<p>${esc(e.message)}</p>`; }
    });
  };
  try { mostrar(await chamarAsaasCampo({ acao: 'pagar', ingresso_id: ingressoId, metodo, cpf: CPF_PAGANTE || undefined })); }
  catch (e) { if (/CPF/i.test(e.message)) pedirCpf(); else corpo.innerHTML = `<p>${esc(e.message)}</p>`; }
}

/* ---------------- Central de bloqueio por pagamento ----------------
   7 dias com cobrança vencida (ou assinatura cancelada): o Comando e a equipe (área da equipe) e o lojista (Minha loja)
   veem só o aviso com o link do pagamento. Pagou, libera sozinho. */
let pendenciaCache = { uid: null, quando: 0, lista: [] };
async function bloqueadoPorPagamento(caminho) {
  if (/^\/(senha|entrar|recuperar)$/.test(caminho)) return false;
  if (pendenciaCache.uid !== user.id || Date.now() - pendenciaCache.quando > 60000) {
    try { pendenciaCache = { uid: user.id, quando: Date.now(), lista: (await q(sb.rpc('minha_pendencia'))) || [] }; }
    catch { return false; }
  }
  const tipo = AREA === 'equipe' ? 'comando' : 'loja';
  const p = pendenciaCache.lista.find((x) => x.tipo === tipo);
  if (!p) return false;
  telaBloqueio(p);
  return true;
}

function telaBloqueio(p) {
  if (p.teste) return telaFimTeste(p);
  const loja = p.tipo === 'loja';
  const link = p.token ? `/#/pagar/${p.token}` : '/#/planos';
  const venc = p.vencimento ? String(p.vencimento).split('-').reverse().join('/') : '';
  app.innerHTML = `<section class="bloqueio">
    <div class="bloqueio-cartao">
      <span class="bloqueio-ic" aria-hidden="true"><i class="ck-ic cadeado"></i></span>
      <p class="bloqueio-olho">${loja ? 'Loja' : 'Comando'} · ${esc(p.nome)}</p>
      <h1>${p.cancelada ? 'Assinatura cancelada' : 'Efetue seu pagamento para continuar acessando'}</h1>
      <p>${p.cancelada
        ? `A assinatura ${loja ? 'da loja' : 'do Comando'} foi cancelada. ${loja ? 'Os produtos saíram da vitrine.' : 'O painel do campo fica fechado.'} Escolha um plano para voltar.`
        : `Há uma cobrança em aberto há mais de 7 dias${venc ? ` (venceu em ${venc})` : ''}. ${loja ? 'Enquanto isso, os produtos da loja ficam ocultos da vitrine.' : 'Enquanto isso, o painel do campo fica fechado para toda a equipe.'} Assim que o pagamento cair, o acesso volta sozinho.`}</p>
      ${p.valor_centavos ? `<p class="bloqueio-valor">${brl(p.valor_centavos)}</p>` : ''}
      <a class="btn" href="${link}">${p.cancelada ? 'Ver planos e reativar' : 'Pagar agora'}</a>
      <p class="bloqueio-ajuda">${p.cancelada ? '' : 'Já pagou? Pode levar alguns minutos para o banco confirmar. '}Dúvidas: <a href="mailto:contato@airsoftbasebrasil.com.br">contato@airsoftbasebrasil.com.br</a></p>
    </div></section>`;
  tituloPagina?.(p.cancelada ? 'Assinatura cancelada' : 'Pagamento pendente');
}


// Fim do teste grátis: o painel trava e mostra os pacotes. Pagou, libera na hora com tudo o que já foi feito.
async function telaFimTeste(p) {
  app.innerHTML = `<section class="bloqueio"><div class="bloqueio-cartao fim-teste"><span class="bloqueio-ic" aria-hidden="true"><i class="ck-ic cadeado"></i></span>
    <p class="bloqueio-olho">Comando · ${esc(p.nome)}</p><h1>Seu teste grátis terminou</h1>
    <p>Gostou? Escolha o pacote do seu campo para continuar. Tudo o que você cadastrou continua aqui: o painel libera assim que o pagamento for confirmado.</p>
    <div id="ft-planos" class="ft-planos"><p class="vazio">Carregando os pacotes…</p></div>
    <p class="bloqueio-ajuda">Quer conversar antes? <a href="${RAIZ}#/planos" target="_blank" rel="noopener">Veja os detalhes de cada pacote</a> ou escreva para <a href="mailto:contato@airsoftbasebrasil.com.br">contato@airsoftbasebrasil.com.br</a></p></div></section>`;
  tituloPagina?.('Escolha o seu plano');
  try {
    const planos = await q(sb.from('planos_venda').select('codigo, nome, subtitulo, preco_mensal_centavos, usuarios_inclusos, destaque').eq('publico', 'comando').eq('ativo', true).order('ordem'));
    $('#ft-planos').innerHTML = planos.map((x) => `<div class="ft-plano${x.destaque ? ' destaque' : ''}"><b>${esc(x.nome)}</b><span>${brl(x.preco_mensal_centavos)}/mês · ${x.usuarios_inclusos} usuários</span>
      <small>${esc(x.subtitulo || '')}</small><a class="btn mini${x.destaque ? '' : ' sec'}" href="${RAIZ}#/assinar/${x.codigo}?ciclo=mensal">Escolher ${esc(x.nome)}</a></div>`).join('');
  } catch { $('#ft-planos').innerHTML = `<a class="btn" href="${RAIZ}#/planos">Ver os planos</a>`; }
}
