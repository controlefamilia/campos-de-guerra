// Fase 10: menores de idade (cadastro pelo responsável, liberação do login, conferência dos documentos pelo Admin Master)

const PARENTESCO_ROT = { pai: 'Pai', mae: 'Mãe', responsavel_legal: 'Responsável legal' };
const STATUS_MENOR = { pendente: ['Aguardando conferência', 'alerta'], aprovado: ['Aprovado', 'ok'], recusado: ['Cadastro cancelado', 'vermelho'] };
const idadeDe = (nasc) => { if (!nasc) return null; const n = new Date(nasc + 'T00:00:00'), h = new Date(); let a = h.getFullYear() - n.getFullYear(); if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) a--; return a; };

async function enviarDocumento(arquivo, lado) {
  if (!arquivo) throw new Error('Envie a foto do documento.');
  const blob = await prepararImagem(arquivo, 1600, 'image/jpeg');
  const caminho = `${user.id}/${Date.now()}-${lado}.jpg`;
  const { error } = await sb.storage.from('documentos').upload(caminho, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return caminho;
}
async function chamarDependente(corpo) {
  const { data, error } = await sb.functions.invoke('dependente', { body: corpo });
  if (error) throw new Error('Não foi possível falar com o servidor. Tente de novo.');
  if (data?.erro) throw new Error(data.erro);
  return data;
}
const camposDocumento = (pref) => `<p class="rotulo">// Seu documento (RG ou CNH)</p><div class="campos-form">
    <label>Frente do seu documento<input type="file" id="${pref}-frente" accept="image/*" required></label>
    <label>Verso do seu documento<input type="file" id="${pref}-verso" accept="image/*" required></label></div>
    <p class="rotulo">// Documento do menor (RG ou certidão de nascimento)</p><div class="campos-form">
    <label>Frente do documento do menor<input type="file" id="${pref}-mfrente" accept="image/*" required></label>
    <label>Verso do documento do menor<input type="file" id="${pref}-mverso" accept="image/*" required></label></div>
    <p class="vazio">A conferência é automática: o nome do pai ou da mãe que faz o cadastro precisa aparecer no documento do menor. Fotos nítidas, inteiras e sem reflexo.</p>`;
// Envia as 4 fotos (responsável e menor, frente e verso)
async function enviarQuatro(pref) {
  const f = (id) => $(`#${pref}-${id}`).files[0];
  const [frente, verso, mfrente, mverso] = await Promise.all([enviarDocumento(f('frente'), 'frente'), enviarDocumento(f('verso'), 'verso'), enviarDocumento(f('mfrente'), 'menor-frente'), enviarDocumento(f('mverso'), 'menor-verso')]);
  return { frente, verso, mfrente, mverso };
}
const avisoConferencia = (r, nome) => (r?.conferencia === 'aprovado' ? aviso(`Documentos conferidos: cadastro de ${nome} aprovado.`)
  : r?.conferencia === 'recusado' ? aviso(`Cadastro cancelado. ${r.motivo || ''}`, true)
  : aviso('Documentos recebidos. A conferência vai ser feita pela nossa equipe.'));

/* ---------------- Meus dependentes (responsável) ---------------- */

async function dependentesPagina() {
  if (!exigirLogin()) return;
  if (perfil?.responsavel_id) return negado('Conta de menor de idade não cadastra dependentes.');
  const deps = await q(sb.rpc('meus_dependentes'));
  const maior = idadeDe(perfil?.data_nascimento) >= 18;
  app.innerHTML = `${capaPagina('operadores', 'Central do Operador', 'Meus dependentes', 'Operadores menores de idade sob sua responsabilidade.')}
    ${deps.map((d) => { const st = STATUS_MENOR[d.menor_status] || STATUS_MENOR.pendente; return `<div class="caixa" data-dep="${d.id}">
      <div class="linha"><h2>${esc(d.nome)}</h2><span class="chip ${st[1]}">${st[0]}</span></div>
      <div class="meta"><span>${idadeDe(d.data_nascimento) ?? '?'} anos</span><span>Você é: ${PARENTESCO_ROT[d.parentesco] || ''}</span><span>Login: <b>${esc(d.usuario || '')}</b></span><span>${d.login_liberado ? 'Login liberado' : 'Login bloqueado'}</span></div>
      ${d.menor_status === 'recusado' && d.menor_motivo ? `<p><span class="chip vermelho">Motivo</span> ${esc(d.menor_motivo)}</p>` : ''}
      <div class="acoes">
        <button class="btn${d.login_liberado ? ' sec' : ''} mini" type="button" data-dep-login="${d.id}" data-liberar="${d.login_liberado ? '0' : '1'}">${d.login_liberado ? 'Bloquear login' : 'Liberar login'}</button>
        <button class="btn sec mini" type="button" data-dep-senha="${d.id}">Trocar senha</button>
        ${d.menor_status === 'recusado' ? `<button class="btn sec mini" type="button" data-dep-docs="${d.id}">Enviar documentos de novo</button>` : ''}
      </div></div>`; }).join('')}
    <div class="caixa"><h2>Cadastrar menor de idade</h2>
      ${!maior ? '<p>Só um operador maior de idade, com data de nascimento no cadastro, pode cadastrar um menor. Se a sua data de nascimento não aparece no cadastro, abra um chamado de suporte.</p>' : `
      <form id="dep-novo">
        <div class="campos-form">
          <label>Nome completo do menor<input id="dn-nome" required minlength="3" maxlength="120"></label>
          <label>Data de nascimento<input type="date" id="dn-nasc" required></label>
          <label>Você é<select id="dn-par" required><option value="">Escolha</option><option value="pai">Pai</option><option value="mae">Mãe</option><option value="responsavel_legal">Responsável legal</option></select></label>
          <label>Usuário para o login do menor<input id="dn-usuario" required minlength="4" maxlength="20" pattern="[a-z0-9._]{4,20}" autocapitalize="none" autocomplete="off" placeholder="ex.: lucas.souza"></label>
          <label>Senha do menor<input type="password" id="dn-senha" required minlength="8" autocomplete="new-password"></label>
          <label>Repita a senha<input type="password" id="dn-senha2" required minlength="8" autocomplete="new-password"></label>
        </div>
        ${camposDocumento('dn')}
        <label class="inline"><input type="checkbox" id="dn-ok" required> <span>Sou pai, mãe ou responsável legal deste menor. Autorizo o cadastro, a participação dele nos jogos e o uso dos dados dele e das fotos do meu documento para conferência pela plataforma e pelos campos.</span></label>
        <button class="btn" type="submit">Cadastrar menor</button>
      </form>`}</div>`;

  $('#dep-novo')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if ($('#dn-senha').value !== $('#dn-senha2').value) return aviso('As senhas não são iguais.', true);
    const botao = $('button[type=submit]', ev.target); botao.disabled = true; botao.textContent = 'Enviando…';
    try {
      botao.textContent = 'Enviando as fotos…';
      const d = await enviarQuatro('dn');
      botao.textContent = 'Conferindo os documentos…';
      const r = await chamarDependente({ acao: 'criar', nome: $('#dn-nome').value.trim(), data_nascimento: $('#dn-nasc').value, parentesco: $('#dn-par').value,
        usuario: $('#dn-usuario').value.trim().toLowerCase(), senha: $('#dn-senha').value, frente_path: d.frente, verso_path: d.verso, menor_frente_path: d.mfrente, menor_verso_path: d.mverso, consentimento: $('#dn-ok').checked });
      avisoConferencia(r, $('#dn-nome').value.trim());
      rotear();
    } catch (e) { falha(e); botao.disabled = false; botao.textContent = 'Cadastrar menor'; }
  });
  $$('[data-dep-login]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { const liberar = b.dataset.liberar === '1'; await chamarDependente({ acao: 'liberar', dependente_id: b.dataset.depLogin, liberar }); aviso(liberar ? 'Login liberado.' : 'Login bloqueado.'); rotear(); }
    catch (e) { falha(e); b.disabled = false; }
  }));
  $$('[data-dep-senha]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.depSenha;
    b.outerHTML = `<form class="campos-form" data-dep-form-senha="${id}"><label>Nova senha do menor<input type="password" required minlength="8" autocomplete="new-password"></label><button class="btn mini" type="submit">Salvar senha</button></form>`;
    const f = $(`[data-dep-form-senha="${id}"]`);
    f.addEventListener('submit', async (ev) => { ev.preventDefault();
      try { await chamarDependente({ acao: 'senha', dependente_id: id, senha: $('input', f).value }); aviso('Senha do menor trocada.'); rotear(); } catch (e) { falha(e); } });
  }));
  $$('[data-dep-docs]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.depDocs;
    b.outerHTML = `<form data-dep-form-docs="${id}">${camposDocumento('rd-' + id.slice(0, 8))}<button class="btn mini" type="submit">Enviar documentos</button></form>`;
    const f = $(`[data-dep-form-docs="${id}"]`);
    f.addEventListener('submit', async (ev) => { ev.preventDefault();
      const bt = $('button[type=submit]', f); bt.disabled = true; bt.textContent = 'Conferindo…';
      try { const d = await enviarQuatro('rd-' + id.slice(0, 8));
        await q(sb.rpc('dependente_reenviar_documentos', { p_menor: id, p_frente: d.frente, p_verso: d.verso, p_menor_frente: d.mfrente, p_menor_verso: d.mverso }));
        avisoConferencia(await chamarDependente({ acao: 'conferir', dependente_id: id }), 'menor'); rotear(); } catch (e) { falha(e); bt.disabled = false; bt.textContent = 'Enviar documentos'; } });
  }));
}

/* ---------------- Conta do menor: mostra o responsável ---------------- */

async function operadorComVinculo() {
  await operador();
  if (!perfil?.responsavel_id || !$('#app')) return;
  const v = await q(sb.rpc('meu_responsavel')).catch(() => null);
  if (!v) return;
  const st = STATUS_MENOR[v.menor_status] || STATUS_MENOR.pendente;
  $('#app').insertAdjacentHTML('afterbegin', `<div class="caixa"><div class="linha"><h2>Responsável legal</h2><span class="chip ${st[1]}">${st[0]}</span></div>
    <p><b>${esc(v.nome)}</b> · ${PARENTESCO_ROT[v.parentesco] || ''}</p>${v.menor_status === 'recusado' && v.menor_motivo ? `<p class="vazio">${esc(v.menor_motivo)}</p>` : ''}</div>`);
}

/* ---------------- Admin Master: conferência dos documentos ---------------- */

async function menoresAdmin() {
  if (!podeSup('menores')) return negado('Apenas o Admin Master e o Suporte liberado conferem os cadastros de menores.');
  const lista = await q(sb.rpc('menores_para_conferir'));
  const url = async (p) => (p ? (await sb.storage.from('documentos').createSignedUrl(p, 600)).data?.signedUrl : null);
  const fotos = await Promise.all(lista.map(async (m) => Promise.all([m.frente_path, m.verso_path, m.menor_frente_path, m.menor_verso_path].map(url))));
  const ROT_FOTO = ['Responsável · frente', 'Responsável · verso', 'Menor · frente', 'Menor · verso'];
  const pend = lista.filter((m) => m.menor_status === 'pendente').length;
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Menores de idade</h1>
    <p class="sub">${pend ? `${pend} ${pend > 1 ? 'cadastros aguardam' : 'cadastro aguarda'} conferência.` : 'Nenhum cadastro aguardando conferência.'}</p>
    ${lista.map((m, i) => { const st = STATUS_MENOR[m.menor_status] || STATUS_MENOR.pendente; return `<div class="caixa">
      <div class="linha"><h2>${esc(m.nome)}</h2><span class="chip ${st[1]}">${st[0]}</span></div>
      <div class="meta"><span>${idadeDe(m.data_nascimento) ?? '?'} anos (${esc(m.data_nascimento || '')})</span><span>Login: ${esc(m.usuario || '')}</span><span>Cadastrado em ${dataBR(m.criado_em)}</span></div>
      <p>Responsável: <b>${esc(m.responsavel_nome)}</b> (${PARENTESCO_ROT[m.parentesco] || ''}) · ${idadeDe(m.responsavel_nascimento) ?? '?'} anos · ${esc(m.responsavel_email || '')}${m.responsavel_telefone ? ' · ' + esc(m.responsavel_telefone) : ''}</p>
      <p class="vazio">Autorização do responsável em ${m.consentimento_em ? dataBR(m.consentimento_em) : '—'}.</p>
      <div class="doc-fotos">${fotos[i].map((u, k) => (u ? `<a href="${esc(u)}" target="_blank" rel="noopener" title="${ROT_FOTO[k]}"><img src="${esc(u)}" alt="${ROT_FOTO[k]}"><small>${ROT_FOTO[k]}</small></a>` : '')).join('') || '<p class="vazio">Sem fotos.</p>'}</div>
      ${m.analise && !m.analise.erro ? `<div class="doc-leitura"><b>${m.conferido_auto ? 'Conferência automática' : 'Leitura automática'}</b>
        <span>Nome no doc. do responsável: ${esc(m.analise.nome_responsavel || '—')}</span><span>Nome no doc. do menor: ${esc(m.analise.nome_menor || '—')}</span>
        <span>Nascimento no doc.: ${esc(m.analise.nascimento_menor || '—')}</span><span>Filiação: ${esc((m.analise.filiacao_menor || []).join(' e ') || '—')}</span></div>`
        : m.analise?.erro ? '<p class="vazio">A leitura automática falhou. Confira manualmente.</p>' : ''}
      ${m.menor_status === 'recusado' && m.menor_motivo ? `<p class="vazio">Motivo do cancelamento: ${esc(m.menor_motivo)}</p>` : ''}
      <form class="campos-form" data-conferir="${m.id}"><label>Motivo, se recusar (o responsável vê)<input maxlength="300" data-motivo></label>
        <div class="acoes"><button class="btn mini" type="submit" data-acao="aprovar">Aprovar</button><button class="btn sec mini" type="submit" data-acao="recusar">Recusar</button></div></form>
    </div>`; }).join('') || '<p class="vazio">Nenhum menor cadastrado.</p>'}`;
  $$('[data-conferir]').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const aprovar = ev.submitter?.dataset.acao === 'aprovar';
    try { await q(sb.rpc('menor_conferir', { p_menor: f.dataset.conferir, p_aprovar: aprovar, p_motivo: $('[data-motivo]', f).value || null })); aviso(aprovar ? 'Cadastro aprovado. O responsável foi avisado.' : 'Cadastro recusado. O responsável foi avisado.'); rotear(); }
    catch (e) { falha(e); }
  }));
}
