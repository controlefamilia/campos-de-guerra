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
        <li>Copie a chave e cole abaixo.</li></ol>
      ${formChave(false)}
      <p class="vazio">Enquanto não conectar, continua valendo o Pix manual: chave Pix do campo e comprovante no WhatsApp.</p>`;
  } else {
    const teste = st.ambiente === 'sandbox';
    box.innerHTML = `<h2>Recebimento automático (Asaas)</h2>
      <div class="ra-conta"><span class="chip ok">Conectado</span> <b>${esc(st.conta_nome || 'Conta Asaas do campo')}</b>${st.conta_documento ? ` · ${esc(st.conta_documento)}` : ''}
        ${teste ? ' <span class="chip alerta">Sandbox (teste, sem dinheiro real)</span>' : ' <span class="chip">Produção</span>'}
        <span class="vazio">${st.aviso_ligado ? 'Aviso automático de pagamento ligado.' : 'Aviso automático não ligou: a liberação acontece quando o operador abre a tela de pagamento.'}</span></div>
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

/* ---------------- Operador: Pix com confirmação automática ---------------- */
let pixAutoTimer = null;
async function pixAutomatico(ingressoId, total) {
  clearTimeout(pixAutoTimer);
  const m = abrirModal(`<h2>Pix de ${brl(total)}</h2><div id="pa-corpo"><p class="vazio">Gerando o Pix…</p></div>`);
  const corpo = $('#pa-corpo', m);
  const mostrar = (r) => {
    if (r.status === 'pago') { fecharModal(); aviso('Pagamento confirmado! O QR de entrada está liberado e foi para o seu e-mail.'); rotear(); return; }
    if (!r.pix) { corpo.innerHTML = '<p>O Pix não pôde ser gerado agora. Tente de novo em instantes.</p>'; return; }
    corpo.innerHTML = `${r.teste ? '<p class="ck-alerta">Ambiente de teste do Asaas: nenhum valor real é cobrado.</p>' : ''}
      <p class="ck-passo">Abra o app do banco, escolha <b>Pix</b> e leia o QR Code. O dinheiro vai direto para a conta do campo.</p>
      <div class="ck-qr"><img src="data:image/png;base64,${r.pix.imagem}" alt="QR Code Pix de ${brl(r.valor_centavos)}" width="220" height="220"></div>
      <label class="ck-copia">Pix copia e cola<span><input readonly value="${esc(r.pix.copiaecola)}" id="pa-copia"><button class="btn" type="button" id="pa-copiar">Copiar</button></span></label>
      <p class="ck-espera"><span class="ck-pulso" aria-hidden="true"></span>Aguardando o pagamento… esta tela confirma sozinha.</p>`;
    $('#pa-copiar', m).addEventListener('click', async (e) => {
      try { await navigator.clipboard.writeText(r.pix.copiaecola); e.currentTarget.textContent = 'Copiado!'; } catch { $('#pa-copia', m).select(); }
    });
    const conferir = async () => {
      if (!document.body.contains(corpo)) return;
      try { const n = await chamarAsaasCampo({ acao: 'consultar', ingresso_id: ingressoId }); if (n.status === 'pago') { mostrar(n); return; } } catch { /* tenta de novo */ }
      pixAutoTimer = setTimeout(conferir, 5000);
    };
    pixAutoTimer = setTimeout(conferir, 5000);
  };
  const pedirCpf = (msg) => {
    corpo.innerHTML = `<p>${esc(msg || 'Para gerar o Pix, o Asaas pede o CPF de quem está pagando.')}</p>
      <form id="pa-cpf"><label>CPF de quem paga<input id="pa-doc" required inputmode="numeric" maxlength="18" placeholder="Só números" autocomplete="off"></label>
      <div class="acoes"><button class="btn sec" type="button" data-f>Voltar</button><button class="btn" type="submit">Gerar Pix</button></div></form>`;
    $('[data-f]', m).addEventListener('click', fecharModal);
    $('#pa-cpf', m).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const bt = $('#pa-cpf [type=submit]', m); bt.disabled = true; bt.textContent = 'Gerando…';
      try { mostrar(await chamarAsaasCampo({ acao: 'pagar', ingresso_id: ingressoId, cpf: $('#pa-doc', m).value })); }
      catch (e) { if (/CPF/i.test(e.message)) pedirCpf(e.message); else corpo.innerHTML = `<p>${esc(e.message)}</p>`; }
    });
  };
  try { mostrar(await chamarAsaasCampo({ acao: 'pagar', ingresso_id: ingressoId })); }
  catch (e) { if (/CPF/i.test(e.message)) pedirCpf(); else corpo.innerHTML = `<p>${esc(e.message)}</p>`; }
}
