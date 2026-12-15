/* Fase 16: Planos (Comando e Lojista), assinatura pelo Asaas e cadastro liberado depois do pagamento.
   - /planos: chave Mensal / Anual (no anual a pessoa paga 12 menos os meses grátis), benefícios de cada plano e botão Assinar.
   - Assinar: dados de quem paga → assinatura no Asaas (recorrente) → página de pagamento com Pix, boleto e cartão.
   - Pagou: e-mail com o link /ativar/<token>; o mesmo botão aparece na tela de pagamento confirmado.
   - Admin Master: preços, benefícios e cotas de patrocínio (com link de pagamento), e a lista de assinaturas. */

let cicloPlanos = 'mensal';
const ROT_FORMA = { pix: 'Pix Automático', cartao: 'cartão de crédito recorrente', boleto: 'boleto no WhatsApp' };
async function formasAtivas() {
  const l = await q(sb.from('formas_pagamento_planos').select('forma, ativo').order('ordem')).catch(() => []);
  const a = l.filter((x) => x.ativo).map((x) => x.forma);
  return a.length ? a : ['pix', 'cartao'];
}
const listaFormas = (fs) => { const r = fs.map((f) => ROT_FORMA[f]); return r.length > 1 ? `${r.slice(0, -1).join(', ')} ou ${r.at(-1)}` : r[0]; };
const precoCiclo = (p, ciclo) => (ciclo === 'anual' ? p.preco_mensal_centavos * (12 - p.meses_gratis_anual) : p.preco_mensal_centavos);
const brlInteiro = (c) => brl(c).replace(/,00$/, '');

// Chamada que vai no fim da página inicial e da página de Campos
function chamadaPlanos(soCampo = false) {
  return `<section class="faixa chamada-planos" aria-label="Planos para campos${soCampo ? '' : ' e lojas'}">
    <div class="chamada-planos-caixa"><div><p class="rotulo">// Para donos de campo</p><h2>Quer ter seu campo em nosso site?</h2>
      <p>Ingressos online, portaria pelo celular, jogo ao vivo, ranking e financeiro do campo num lugar só.</p></div>
      <a class="btn grande" href="#/planos">Entenda como funciona</a></div>
    ${soCampo ? '' : `<div class="chamada-planos-caixa sec"><div><p class="rotulo">// Para lojistas</p><h2>Tem uma loja de airsoft?</h2>
      <p>Coloque seus produtos na frente de quem joga. Integração com Nuvemshop e Shopify.</p></div>
      <a class="btn sec grande" href="#/planos?para=lojistas">Ver planos para lojistas</a></div>`}
  </section>`;
}

async function planosPagina(consulta) {
  tituloPagina('Planos para campos e lojas');
  const [planos, formas] = await Promise.all([q(sb.from('planos_venda').select('*').eq('ativo', true).in('publico', ['comando', 'loja']).order('ordem')), formasAtivas()]);
  const comando = planos.filter((p) => p.publico === 'comando'), lojas = planos.filter((p) => p.publico === 'loja');
  const gratis = Math.max(0, ...planos.map((p) => p.meses_gratis_anual));
  const cartao = (p) => {
    const v = precoCiclo(p, cicloPlanos), eco = p.preco_mensal_centavos * 12 - v;
    return `<article class="plano${p.destaque ? ' destaque' : ''}" id="plano-${p.codigo}">
      ${p.destaque ? `<span class="plano-selo">${p.publico === 'comando' ? 'Para o seu campo' : 'Mais escolhido'}</span>` : ''}
      <h3>${esc(p.nome)}</h3>${p.subtitulo ? `<p class="plano-sub">${esc(p.subtitulo)}</p>` : ''}
      <p class="plano-preco"><b>${brlInteiro(v)}</b><span>${cicloPlanos === 'anual' ? '/ano' : '/mês'}</span></p>
      <p class="plano-nota">${cicloPlanos === 'anual' ? `Equivale a ${brl(Math.round(v / 12))} por mês · você economiza ${brlInteiro(eco)}` : `Ou ${brlInteiro(precoCiclo(p, 'anual'))} por ano, com ${p.meses_gratis_anual} meses grátis`}</p>
      <button class="btn grande" type="button" data-assinar="${p.codigo}">Assinar ${cicloPlanos === 'anual' ? 'anual' : 'mensal'}</button>
      <ul class="plano-lista">${p.beneficios.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></article>`;
  };
  app.innerHTML = `${capaPagina('campos', 'Planos', 'Leve o seu campo ou a sua loja para o Airsoft Base Brasil', `Escolha o plano, pague com ${listaFormas(formas)} e receba o acesso por e-mail.`)}
    <div class="planos-chave" role="group" aria-label="Forma de cobrança">
      <button type="button" class="${cicloPlanos === 'mensal' ? 'ativa' : ''}" data-ciclo="mensal" aria-pressed="${cicloPlanos === 'mensal'}">Mensal</button>
      <button type="button" class="${cicloPlanos === 'anual' ? 'ativa' : ''}" data-ciclo="anual" aria-pressed="${cicloPlanos === 'anual'}">Anual${gratis ? ` <small>${gratis} meses grátis</small>` : ''}</button></div>
    <section class="planos-bloco" id="comando"><p class="rotulo">// Para donos de campo</p><h2>Plano Comando</h2>
      <div class="planos-grade um">${comando.map(cartao).join('')}</div></section>
    <section class="planos-bloco" id="lojistas"><p class="rotulo">// Para lojistas</p><h2>Planos para lojas</h2>
      <div class="planos-grade">${lojas.map(cartao).join('')}</div></section>
    <section class="caixa planos-como"><h2>Como funciona</h2><ol class="passos">
      <li><b>Escolha o plano</b> e a forma de cobrança: mensal, ou anual com ${gratis} meses grátis.</li>
      <li><b>Escolha como pagar:</b> ${listaFormas(formas)}. A cobrança se repete sozinha, sem você precisar lembrar.</li>
      <li><b>Receba o acesso por e-mail</b> assim que o pagamento for confirmado e faça o seu cadastro.</li>
      <li><b>Renovação automática:</b> no mensal, a cobrança chega todo mês. No anual, só no ano seguinte.</li></ol>
      <p class="vazio">Dúvidas antes de assinar? <a href="#/privacidade">Política de privacidade</a> · <a href="#/termos">Termos de uso</a> · <a href="#/cancelamento">Cancelamento</a></p></section>`;
  $$('[data-ciclo]').forEach((b) => b.addEventListener('click', () => { cicloPlanos = b.dataset.ciclo; const y = window.scrollY; planosPagina(consulta).then(() => window.scrollTo(0, y)); }));
  $$('[data-assinar]').forEach((b) => b.addEventListener('click', () => { location.hash = `#/assinar/${b.dataset.assinar}?ciclo=${cicloPlanos}`; }));
  if (new URLSearchParams(consulta || '').get('para') === 'lojistas') setTimeout(() => $('#lojistas')?.scrollIntoView({ behavior: 'smooth' }), 60);
}

/* ---------------- Checkout da assinatura (página própria) ---------------- */
async function checkoutPagina(codigo, consulta) {
  const ciclo = new URLSearchParams(consulta || '').get('ciclo') === 'anual' ? 'anual' : 'mensal';
  const [lista, formas] = await Promise.all([q(sb.from('planos_venda').select('*').eq('codigo', codigo).eq('ativo', true).in('publico', ['comando', 'loja'])), formasAtivas()]);
  const p = lista[0];
  if (!p) { app.innerHTML = '<div class="caixa estreita"><h2>Plano não encontrado</h2><a class="btn sec" href="#/planos">Ver planos</a></div>'; return; }
  tituloPagina(`Assinar ${p.nome}`);
  const v = precoCiclo(p, ciclo), eco = p.preco_mensal_centavos * 12 - precoCiclo(p, 'anual');
  const foto = p.publico === 'loja' ? FOTOS_CAPA.lojas : FOTOS_CAPA.operadores;
  const forma = (k, ic, t, d, marcado) => `<label class="co-forma"><input type="radio" name="co-forma" value="${k}"${marcado ? ' checked' : ''}>
      <span class="co-forma-ic"><i class="ck-ic ${ic}" aria-hidden="true"></i></span><span class="co-forma-txt"><b>${t}</b><small>${d}</small></span></label>`;
  app.innerHTML = `<section class="co">
    <aside class="co-foto">
      <img src="${fotoBanco(foto.base, 1000)}" alt="" style="object-position:${foto.pos || '50% 40%'}" decoding="async" fetchpriority="high">
      <div class="co-foto-texto">
        <p class="rotulo">// ${p.publico === 'loja' ? 'Para lojistas' : 'Para donos de campo'}</p>
        <h1>Plano ${esc(p.nome.replace(/^Loja /, 'Loja '))}</h1>
        <p class="co-preco"><b>${brlInteiro(v)}</b><span>${ciclo === 'anual' ? '/ano' : '/mês'}</span></p>
        <div class="co-ciclo" role="group" aria-label="Forma de cobrança">
          <a class="${ciclo === 'mensal' ? 'ativa' : ''}" href="#/assinar/${p.codigo}?ciclo=mensal">Mensal</a>
          <a class="${ciclo === 'anual' ? 'ativa' : ''}" href="#/assinar/${p.codigo}?ciclo=anual">Anual · ${p.meses_gratis_anual} meses grátis</a></div>
        ${ciclo === 'anual' ? `<p class="co-nota">Equivale a ${brl(Math.round(v / 12))} por mês. Você economiza ${brlInteiro(eco)}.</p>` : ''}
        <ul class="co-lista">${p.beneficios.slice(0, 6).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      </div>
    </aside>
    <div class="co-lado">
      <a class="co-voltar" href="#/planos">← Todos os planos</a>
      <ol class="co-passos"><li class="ativo">Seus dados</li><li>Pagamento</li><li>Acesso liberado</li></ol>
      <form id="co-form" class="co-cartao" novalidate>
        <h2>Finalize sua assinatura</h2>
        <div class="co-grade">
          <label class="co-largo">Nome completo ou razão social<input id="co-nome" required minlength="3" maxlength="120" autocomplete="name" value="${esc(perfil?.nome || '')}"></label>
          <label>CPF ou CNPJ<input id="co-doc" required inputmode="numeric" maxlength="18" placeholder="Só números"></label>
          <label>WhatsApp com DDD<input id="co-fone" required inputmode="tel" maxlength="20" autocomplete="tel" placeholder="34 99999-0000"></label>
          <label class="co-largo">E-mail (o acesso chega por aqui)<input type="email" id="co-email" required maxlength="120" autocomplete="email" value="${esc(user?.email || '')}"></label>
        </div>
        <p class="co-titulo">Forma de pagamento · ${ciclo === 'anual' ? 'renova todo ano' : 'cobrança automática todo mês'}</p>
        <div class="co-formas" style="--n:${formas.length}">
          ${formas.map((k, i) => ({ pix: () => forma('pix', 'pix', 'Pix Automático', 'Autorize no app do banco uma vez', !i),
            cartao: () => forma('cartao', 'cartao', 'Cartão de crédito', 'Recorrente, cadastrado no Asaas', !i),
            boleto: () => forma('boleto', 'boleto', 'Boleto', `Chega ${ciclo === 'anual' ? 'todo ano' : 'todo mês'} no WhatsApp`, !i) })[k]()).join('')}
        </div>
        <div class="co-total"><span>Total ${ciclo === 'anual' ? 'por ano' : 'por mês'}</span><b>${brl(v)}</b></div>
        <label class="inline co-aceite"><input type="checkbox" id="co-aceite"> <span>Li e aceito os <a href="#/termos" target="_blank">termos de uso</a> e a <a href="#/cancelamento" target="_blank">política de cancelamento</a></span></label>
        <button class="btn grande" type="submit">Continuar para o pagamento</button>
        <ul class="co-selos"><li><i class="ck-ic cadeado" aria-hidden="true"></i>Conexão protegida</li><li><i class="ck-ic escudo" aria-hidden="true"></i>Processado pelo Asaas</li><li><i class="ck-ic cartao" aria-hidden="true"></i>Cartão não passa pelo site</li></ul>
      </form>
    </div></section>`;
  $('#co-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget, bt = $('[type=submit]', f);
    const falta = [['#co-nome', (x) => x.length >= 3, 'Informe o seu nome completo ou a razão social.'], ['#co-doc', (x) => [11, 14].includes(x.replace(/\D/g, '').length), 'Informe um CPF (11 números) ou CNPJ (14 números).'],
      ['#co-fone', (x) => x.replace(/\D/g, '').length >= 10, 'Informe um WhatsApp com DDD.'], ['#co-email', (x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x), 'Informe um e-mail válido.']].find(([s, ok]) => !ok($(s, f).value.trim()));
    if (falta) { $(falta[0], f).focus(); aviso(falta[2], true); return; }
    if (!$('#co-aceite', f).checked) { aviso('Marque que leu e aceita os termos para continuar.', true); return; }
    bt.disabled = true; bt.textContent = 'Preparando o pagamento…';
    try {
      const r = await chamarAsaas({ acao: 'assinar', plano: p.codigo, ciclo, forma: $('[name=co-forma]:checked', f)?.value || formas[0],
        cliente: { nome: $('#co-nome', f).value.trim(), documento: $('#co-doc', f).value, email: $('#co-email', f).value.trim(), telefone: $('#co-fone', f).value } });
      location.hash = '#/pagar/' + r.token;
    } catch (e) { bt.disabled = false; bt.textContent = 'Continuar para o pagamento'; aviso(e.message, true); }
  });
}

/* ---------------- Cadastro liberado depois do pagamento ---------------- */
async function ativarPlano(token) {
  tituloPagina('Fazer meu cadastro');
  let c;
  try { c = await chamarAsaas({ acao: 'convite', token }); }
  catch (e) { app.innerHTML = `<div class="caixa estreita"><h1>Cadastro</h1><p>${esc(e.message)}</p></div>`; return; }
  const loja = c.publico === 'loja';
  if (c.usado) { app.innerHTML = `<div class="caixa estreita"><h1>Cadastro já feito</h1><p>O plano ${esc(c.plano)} já está ligado a um login. Entre com o e-mail ${esc(c.email)}.</p>
    <a class="btn" href="${loja ? '#/entrar' : RAIZ + 'equipe/'}">Entrar</a></div>`; return; }
  if (!c.pago) { app.innerHTML = `<div class="caixa estreita"><h1>Aguardando o pagamento</h1><p>Assim que o pagamento do plano ${esc(c.plano)} for confirmado, este link libera o cadastro. No Pix, leva só alguns segundos; no boleto, até 3 dias úteis.</p></div>`; return; }
  const logado = !!user;
  app.innerHTML = `<div class="caixa estreita"><p class="rotulo">// Pagamento confirmado</p><h1>Plano ${esc(c.plano)} liberado</h1>
    <p>${loja ? 'Crie o seu login e a sua loja. Depois é só conectar a sua loja online e escolher os produtos da vitrine.' : 'Crie o seu login de Comando. Depois, no painel da equipe, cadastre o seu campo: ele já entra aprovado.'}</p>
    <form id="at-form"><div class="campos-form">
      ${logado ? `<p class="vazio">Você está logado como <b>${esc(user.email)}</b>. O plano vai ser ligado a este login.</p>` : `
      <label>Seu nome<input id="at-nome" required minlength="3" maxlength="120" value="${esc(c.nome)}"></label>
      <label>E-mail de acesso<input value="${esc(c.email)}" disabled></label>
      <p class="vazio">A senha provisória é criada na hora e também vai para o seu e-mail. No primeiro acesso você cria a sua.</p>`}
      <label>${loja ? 'Nome da loja' : 'Nome da organização (o nome do campo ou da empresa)'}<input id="at-negocio" required minlength="2" maxlength="80"></label>
      ${loja ? '<label>Site da loja<input id="at-site" required placeholder="https://sualoja.com.br" inputmode="url"></label>' : ''}</div>
      ${logado ? '' : '<label class="inline"><input type="checkbox" id="at-aceite" required> <span>Li e aceito os <a href="#/termos" target="_blank">termos de uso</a> e a <a href="#/privacidade" target="_blank">política de privacidade</a></span></label>'}
      <button class="btn grande" type="submit">${logado ? 'Ligar o plano ao meu login' : 'Criar meu acesso'}</button></form></div>`;
  $('#at-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const bt = $('#at-form [type=submit]'); bt.disabled = true; bt.textContent = 'Criando…';
    try {
      const r = await chamarAsaas({ acao: 'ativar', token, negocio: $('#at-negocio').value.trim(), site: $('#at-site')?.value.trim() || '', nome: $('#at-nome')?.value.trim(), aceite: !!$('#at-aceite')?.checked });
      aviso('Tudo pronto! Seu acesso foi liberado.');
      if (r?.senha) {
        // Mostra o acesso e manda entrar pela área restrita (lá ele troca a senha)
        const area = loja ? '#/entrar' : RAIZ + 'equipe/#/entrar';
        app.innerHTML = `<div class="caixa estreita"><p class="rotulo">// Acesso liberado</p><h1>Seu acesso ${loja ? 'de Lojista' : 'de Comando'}</h1>
          <p>Guarde estes dados. Também mandamos para o seu e-mail.</p>
          <div class="adm-cred"><span>E-mail</span><code>${esc(c.email)}</code><span>Senha provisória</span><code>${esc(r.senha)}</code></div>
          <div class="acoes"><button class="btn sec" type="button" id="at-copiar">Copiar</button><a class="btn grande" href="${area}">Entrar na ${loja ? 'área do Lojista' : 'área do Comando'}</a></div>
          <p class="vazio">No primeiro acesso o site pede para você criar a sua senha.</p></div>`;
        $('#at-copiar').addEventListener('click', async () => { try { await navigator.clipboard.writeText(`E-mail: ${c.email}\nSenha provisória: ${r.senha}`); aviso('Copiado.'); } catch { aviso('Não foi possível copiar.', true); } });
        return;
      }
      if (loja) { await carregarSessao(); location.hash = '#/minha-loja'; } else location.href = RAIZ + 'equipe/#/';
    } catch (e) { bt.disabled = false; bt.textContent = logado ? 'Ligar o plano ao meu login' : 'Criar meu acesso'; aviso(e.message, true); }
  });
}

/* ---------------- Admin Master: planos, preços, patrocínio e assinaturas ---------------- */
const PUBLICO_PLANO = { comando: 'Comando (campo)', loja: 'Lojista', patrocinio: 'Patrocínio (interno)' };
const SITUACAO_ASSINATURA = { aguardando: ['Aguardando 1º pagamento', 'alerta'], ativa: ['Ativa', 'ok'], atrasada: ['Pagamento atrasado', 'vermelho'], cancelada: ['Cancelada', 'cinza'] };
async function planosAdmin() {
  if (!exigirLogin()) return;
  if (!ehAdmin()) return negado('Esta área é só do Admin Master.');
  const [planos, assin, formasCfg] = await Promise.all([q(sb.from('planos_venda').select('*').order('publico').order('ordem')), q(sb.from('assinaturas').select('*').order('created_at', { ascending: false }).limit(300)),
    q(sb.from('formas_pagamento_planos').select('*').order('ordem')).catch(() => [])]);
  const nomePlano = (c) => planos.find((p) => p.codigo === c)?.nome || c;
  const linha = (p) => `<tr><td data-rot="Plano"><b>${esc(p.nome)}</b><br><small class="vazio">${PUBLICO_PLANO[p.publico]}${p.ativo ? '' : ' · desativado'}</small></td>
    <td data-rot="Mensal">${brl(p.preco_mensal_centavos)}</td><td data-rot="Anual">${brl(precoCiclo(p, 'anual'))}<br><small class="vazio">${p.meses_gratis_anual} meses grátis</small></td>
    <td><div class="acoes"><button class="btn sec mini" type="button" data-pl-editar="${p.codigo}">Editar</button>${p.publico === 'patrocinio' ? `<button class="btn mini" type="button" data-pl-link="${p.codigo}">Gerar link de pagamento</button>` : ''}</div></td></tr>`;
  const ativas = assin.filter((a) => a.status === 'ativa');
  const mrr = ativas.reduce((t, a) => t + (a.ciclo === 'anual' ? Math.round(a.valor_centavos / 12) : a.valor_centavos), 0);
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Planos e assinaturas</h1>
    <p class="sub">Preços e benefícios que aparecem na página de Planos. O que você muda aqui muda lá na hora. As assinaturas renovam sozinhas pelo Asaas.</p>
    <div class="acoes"><a class="btn sec mini" href="${RAIZ}#/planos" target="_blank" rel="noopener">Ver a página de Planos</a><a class="btn sec mini" href="#/painel/recebimentos">Recebimentos (Asaas)</a></div>
    <div class="stats"><div class="stat"><b>${ativas.length}</b><span>Assinaturas ativas</span></div><div class="stat"><b>${brl(mrr)}</b><span>Receita recorrente por mês</span></div>
      <div class="stat"><b>${assin.filter((a) => a.status === 'atrasada').length}</b><span>Com pagamento atrasado</span></div></div>
    <div class="caixa"><h2>Formas de pagamento das assinaturas</h2>
      <p class="vazio">O que estiver ligado aparece no checkout. Desligar não afeta quem já assinou.</p>
      <div class="formas-cfg">${formasCfg.map((x) => `<label class="chave-liga"><input type="checkbox" data-forma-cfg="${x.forma}"${x.ativo ? ' checked' : ''}><span class="chave-trilho" aria-hidden="true"></span><span><b>${({ pix: 'Pix Automático', cartao: 'Cartão de crédito recorrente', boleto: 'Boleto (WhatsApp e e-mail)' })[x.forma]}</b><small>${x.ativo ? 'Ligado' : 'Desligado'}</small></span></label>`).join('')}</div></div>
    <div class="caixa"><h2>Planos à venda</h2><div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Plano</th><th>Mensal</th><th>Anual</th><th></th></tr></thead>
      <tbody>${planos.filter((p) => p.publico !== 'patrocinio').map(linha).join('')}</tbody></table></div></div>
    <div class="caixa"><div class="linha"><h2>Cotas de patrocínio</h2><button class="btn sec mini" type="button" id="pl-nova-cota">Nova cota</button></div>
      <p class="vazio">Não aparecem na página pública. Gere o link de pagamento e envie para o patrocinador.</p>
      ${planos.some((p) => p.publico === 'patrocinio') ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Cota</th><th>Mensal</th><th>Anual</th><th></th></tr></thead><tbody>${planos.filter((p) => p.publico === 'patrocinio').map(linha).join('')}</tbody></table></div>` : '<p class="vazio">Nenhuma cota cadastrada ainda.</p>'}</div>
    <div class="caixa"><h2>Assinaturas</h2>${assin.length ? `<div class="tabela-box"><table class="cartoes-celular"><thead><tr><th>Cliente</th><th>Plano</th><th>Valor</th><th>Situação</th><th>Pago até</th><th>Cadastro</th></tr></thead><tbody>
      ${assin.map((a) => `<tr><td data-rot="Cliente"><b>${esc(a.cliente_nome)}</b><br><small class="vazio">${esc(a.cliente_email)}${a.ambiente === 'sandbox' ? ' · teste' : ''}</small></td><td data-rot="Plano">${esc(nomePlano(a.plano_codigo))}</td>
        <td data-rot="Valor">${brl(a.valor_centavos)}<br><small class="vazio">${a.ciclo}</small></td><td data-rot="Situação"><span class="chip ${SITUACAO_ASSINATURA[a.status][1]}">${SITUACAO_ASSINATURA[a.status][0]}</span></td>
        <td data-rot="Pago até">${a.pago_ate ? diaBR(a.pago_ate) : '—'}</td><td data-rot="Cadastro">${a.convite_usado_em ? `<span class="chip ok">Feito em ${diaBR(a.convite_usado_em)}</span>` : a.status === 'ativa' ? `<button class="btn sec mini" type="button" data-pl-convite="${a.convite_token}" data-email="${esc(a.cliente_email)}" data-fone="${esc(a.cliente_telefone || '')}">Reenviar link</button>` : '—'}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="vazio">Nenhuma assinatura ainda.</p>'}</div>`;
  $$('[data-forma-cfg]').forEach((c) => c.addEventListener('change', async () => {
    if (!c.checked && $$('[data-forma-cfg]').every((x) => !x.checked)) { c.checked = true; return aviso('Deixe pelo menos uma forma de pagamento ligada.', true); }
    try { await q(sb.from('formas_pagamento_planos').update({ ativo: c.checked, atualizado_em: new Date().toISOString() }).eq('forma', c.dataset.formaCfg)); c.closest('label').querySelector('small').textContent = c.checked ? 'Ligado' : 'Desligado'; aviso('Formas de pagamento atualizadas.'); }
    catch (e) { c.checked = !c.checked; falha(e); }
  }));
  $$('[data-pl-editar]').forEach((b) => b.addEventListener('click', () => editarPlano(planos.find((p) => p.codigo === b.dataset.plEditar))));
  $('#pl-nova-cota').addEventListener('click', () => editarPlano({ publico: 'patrocinio', nome: '', preco_mensal_centavos: 0, meses_gratis_anual: 2, beneficios: [], ativo: true, ordem: 50 }));
  $$('[data-pl-link]').forEach((b) => b.addEventListener('click', () => { const p = planos.find((x) => x.codigo === b.dataset.plLink);
    formCobrancaAsaas({ origem: 'avulsa', categoria: 'patrocinio', descricao: `Patrocínio ${p.nome} · Airsoft Base Brasil`, valor_centavos: p.preco_mensal_centavos, aoCriar: planosAdmin }); }));
  $$('[data-pl-convite]').forEach((b) => b.addEventListener('click', () => {
    const link = `${location.origin}/#/ativar/${b.dataset.plConvite}`, fone = b.dataset.fone.replace(/\D/g, '');
    const m = abrirModal(`<h2>Link de cadastro</h2><label>Link<input readonly value="${esc(link)}" id="pl-l"></label>
      <div class="acoes"><button class="btn" type="button" data-cp>Copiar link</button><a class="btn sec" target="_blank" rel="noopener" href="https://wa.me/${fone ? (fone.length <= 11 ? '55' + fone : fone) : ''}?text=${encodeURIComponent('Seu pagamento foi confirmado! Faça o seu cadastro no Airsoft Base Brasil: ' + link)}">Enviar no WhatsApp</a><button class="btn sec" type="button" data-f>Fechar</button></div>`);
    m.querySelector('[data-f]').addEventListener('click', fecharModal);
    m.querySelector('[data-cp]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); aviso('Link copiado.'); } catch { m.querySelector('#pl-l').select(); } });
  }));
}

function editarPlano(p) {
  const novo = !p.codigo;
  const m = abrirModal(`<h2>${novo ? 'Nova cota de patrocínio' : 'Editar ' + esc(p.nome)}</h2><form id="pl-form"><div class="campos-form">
    <label>Nome<input id="pl-nome" required minlength="2" maxlength="60" value="${esc(p.nome)}"></label>
    <label>Frase de apoio (opcional)<input id="pl-sub" maxlength="120" value="${esc(p.subtitulo || '')}"></label>
    <label>Preço mensal (R$)<input type="number" id="pl-preco" min="5" step="0.01" required value="${p.preco_mensal_centavos ? (p.preco_mensal_centavos / 100).toFixed(2) : ''}"></label>
    <label>Meses grátis no anual<input type="number" id="pl-gratis" min="0" max="11" step="1" required value="${p.meses_gratis_anual}"></label>
    <label>O que o plano libera (um por linha)<textarea id="pl-benef" rows="7">${esc((p.beneficios || []).join('\n'))}</textarea></label>
    <label class="inline"><input type="checkbox" id="pl-dest"${p.destaque ? ' checked' : ''}> Destacar na página</label>
    <label class="inline"><input type="checkbox" id="pl-ativo"${p.ativo ? ' checked' : ''}> À venda</label></div>
    ${p.loja_plano ? '<p class="vazio">O preço deste plano é o mesmo do pacote da loja na vitrine: mudar aqui muda lá também.</p>' : ''}
    <p class="vazio">Quem já assina continua pagando o valor da assinatura. O preço novo vale para as próximas compras.</p>
    <div class="acoes"><button class="btn sec" type="button" data-f>Voltar</button><button class="btn" type="submit">Salvar</button></div></form>`);
  m.querySelector('[data-f]').addEventListener('click', fecharModal);
  m.querySelector('#pl-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const dados = { nome: $('#pl-nome', m).value.trim(), subtitulo: $('#pl-sub', m).value.trim() || null, preco_mensal_centavos: Math.round(parseFloat($('#pl-preco', m).value) * 100),
      meses_gratis_anual: parseInt($('#pl-gratis', m).value, 10), beneficios: $('#pl-benef', m).value.split('\n').map((x) => x.trim()).filter(Boolean), destaque: $('#pl-dest', m).checked, ativo: $('#pl-ativo', m).checked };
    try {
      if (novo) await q(sb.from('planos_venda').insert({ ...dados, codigo: 'patro_' + slug(dados.nome).replace(/-/g, '_').slice(0, 30), publico: 'patrocinio', ordem: 50 }));
      else await q(sb.from('planos_venda').update(dados).eq('codigo', p.codigo));
      fecharModal(); aviso('Plano salvo.'); planosAdmin();
    } catch (e) { aviso(/duplicate|unique/i.test(e.message || '') ? 'Já existe uma cota com esse nome.' : e.message, true); }
  });
}
