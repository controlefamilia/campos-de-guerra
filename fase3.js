/* Fase 3 (parte 1): Central do Operador, perfil público com privacidade por padrão, busca, comparação,
   seguir, bloquear, denunciar, moderação e LGPD. Usa os utilitários de app.js. */

const MOTIVOS_DENUNCIA = { foto: 'Foto ou banner inadequado', nickname: 'Nickname ofensivo ou se passando por outra pessoa', assedio: 'Assédio ou perseguição', fraude: 'Fraude', outro: 'Outro' };
const ND = '<span class="vazio" title="Ainda não disponível">N/D</span>';
const avatarHtml = (o, classe = '') => (o?.avatar_path
  ? `<img class="avatar ${classe}" src="${esc(urlMidia(o.avatar_path))}" alt="" loading="lazy">`
  : `<span class="avatar ${classe}" aria-hidden="true">${esc(((o?.nickname || '?')[0] || '?').toUpperCase())}</span>`);
const cartaoOperador = (o) => `<a class="cartao operador" href="/operador/${encodeURIComponent(o.nickname)}">${avatarHtml(o)}
  <div><h3>${esc(o.nickname)}${o.codigo ? `<small class="cod">#${o.codigo}</small>` : ''}</h3><div class="meta">${o.classe ? `<span>${esc(o.classe)}</span>` : ''}${o.cidade || o.uf ? `<span>${esc(localTxt(o.cidade, o.uf))}</span>` : ''}</div></div></a>`;
const linhasEstat = (s) => [['Jogos com presença confirmada', s ? s.jogos : null], ['Partidas com súmula publicada', s ? s.partidas : null],
  ['Vitórias – derrotas – empates', s && s.partidas_com_resultado ? `${s.vitorias} – ${s.derrotas} – ${s.empates}` : null],
  ['Objetivos', s ? s.objetivos : null], ['Campos diferentes', s ? s.campos : null],
  ['Modalidades', s ? (s.modalidades.length ? s.modalidades.join(', ') : '—') : null], ['Último jogo', s ? (s.ultimo_jogo ? dataBR(s.ultimo_jogo) : '—') : null]];

// Recorta (quadrado para a skin, 3:1 para o banner), reduz e regrava a imagem: o arquivo novo sai sem EXIF nem localização
async function imagemPerfil(arquivo, largura, altura, pasta) {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) throw new Error('Envie uma imagem JPG, PNG ou WebP.');
  if (arquivo.size > 15 * 1024 * 1024) throw new Error('Imagem muito grande (máximo 15 MB).');
  const bmp = await createImageBitmap(arquivo);
  const alvo = largura / altura, atual = bmp.width / bmp.height;
  const sw = atual > alvo ? bmp.height * alvo : bmp.width, sh = atual > alvo ? bmp.height : bmp.width / alvo;
  const c = document.createElement('canvas'); c.width = largura; c.height = altura;
  c.getContext('2d').drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, largura, altura);
  const blob = await new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('Não foi possível processar a imagem.'))), 'image/jpeg', 0.86));
  const caminho = `${pasta || 'perfis/' + user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from('midia').upload(caminho, blob, { contentType: 'image/jpeg' });
  if (error) throw error;
  return caminho;
}

/* ---------------- Central do Operador ---------------- */

async function operador() {
  if (!exigirLogin()) return;
  const [p, classes, ings, segs, bloqs, pedidos, favs] = await Promise.all([
    q(sb.from('profiles').select('*').eq('id', user.id).single()),
    q(sb.from('classes_jogo').select('*').eq('ativo', true).order('ordem')),
    q(sb.from('ingressos').select('id, status, checkin_em, evento:eventos(id, titulo, data_inicio, modalidade, slug, campo:campos(nome, slug))').eq('cliente_id', user.id).in('status', ['pago', 'aguardando_pagamento', 'utilizado'])),
    q(sb.rpc('seguindo')),
    q(sb.from('bloqueios').select('bloqueado_id').eq('user_id', user.id)),
    q(sb.from('solicitacoes_lgpd').select('*').eq('user_id', user.id).order('created_at', { ascending: false })),
    q(sb.from('favoritos').select('campo:campos(id, nome, slug)').eq('user_id', user.id)),
  ]);
  const agora = new Date();
  const proximos = ings.filter((i) => i.status !== 'utilizado' && new Date(i.evento.data_inicio) > agora).sort((a, b) => a.evento.data_inicio.localeCompare(b.evento.data_inicio));
  const missao = proximos[0]?.evento;
  const jogados = ings.filter((i) => i.status === 'utilizado' && i.checkin_em);
  const historico = [...new Map(jogados.map((i) => [i.evento.id, i.evento])).values()].sort((a, b) => b.data_inicio.localeCompare(a.data_inicio));
  const pedidoAberto = pedidos.find((x) => x.status === 'aberta');
  const marca = (id, rot, v, dica = '') => `<label class="inline"><input type="checkbox" id="${id}"${v ? ' checked' : ''}> <span>${rot}${dica ? ` <span class="vazio">${dica}</span>` : ''}</span></label>`;
  app.innerHTML = `${capaPagina('central', 'Dossiê do operador', 'Central do Operador', 'Sua identidade, sua carreira e a próxima missão.')}
    <div class="caixa identidade">${p.banner_path ? `<img class="banner-perfil" src="${esc(urlMidia(p.banner_path))}" alt="">` : ''}
      <div class="identidade-linha">${avatarHtml(p, 'grande')}
        <div><h2>${esc(p.nickname || 'Escolha seu nickname')}</h2>
          <div class="meta"><span>${esc(p.nome || '')}</span>${p.classe_preferida ? `<span class="com-ic">${typeof icJogo === 'function' ? icJogo(classes.find((c) => c.chave === p.classe_preferida)?.nome || p.classe_preferida) : ''}${esc(classes.find((c) => c.chave === p.classe_preferida)?.nome || '')}</span>` : ''}</div>
          <span class="chip ${p.perfil_suspenso ? 'vermelho' : p.perfil_publico ? 'ok' : 'cinza'}">${p.perfil_suspenso ? 'Perfil suspenso pela moderação' : p.perfil_publico ? 'Perfil público' : 'Perfil privado'}</span>
          ${p.nickname && p.perfil_publico ? `<a class="btn sec mini" href="/operador/${encodeURIComponent(p.nickname)}">Ver meu perfil público</a>` : ''}</div></div>
      <div class="stats"><div class="stat"><b>${historico.length}</b><span>Jogos com presença</span></div>
        <div class="stat"><b>${new Set(historico.map((e) => e.campo?.nome)).size}</b><span>Campos</span></div>
        <div class="stat"><b>${segs.length}</b><span>Seguindo</span></div>
</div></div>
    <div id="op-carreira"></div>
    <div class="duas">
      <div class="caixa"><h2>Próxima missão</h2>${missao ? `<h3>${esc(missao.titulo)}</h3><div class="meta"><span>${esc(missao.campo?.nome || '')}</span><span>${dataBR(missao.data_inicio)}</span></div>
        <div class="acoes"><a class="btn" href="#/ingressos">Abrir meu QR Code</a><a class="btn sec" href="${urlJogo({ ...missao, campo_slug: missao.campo?.slug })}">Ver jogo</a></div>
        ${proximos.length > 1 ? `<p class="vazio">Você tem ${proximos.length} ingressos para jogos futuros.</p>` : ''}` : '<p class="vazio">Nenhum jogo marcado.</p><a class="btn" href="#/eventos">Explorar jogos</a>'}</div>
      <div class="caixa"><h2>Histórico</h2>${historico.length ? historico.slice(0, 8).map((e) => `<div class="item-linha"><div><b>${esc(e.titulo)}</b><p class="vazio">${esc(e.campo?.nome || '')} · ${dataBR(e.data_inicio)} · ${esc(e.modalidade)}</p></div></div>`).join('') : '<p class="vazio">Seu histórico começa na primeira entrada registrada na portaria.</p>'}</div>
    </div>
    <div class="duas">
      <div class="caixa"><h2>Seguindo</h2>${segs.length ? `<div class="grade">${segs.map(cartaoOperador).join('')}</div>` : '<p class="vazio">Você ainda não segue ninguém.</p>'}<div class="acoes"><a class="btn sec mini" href="#/operadores">Buscar operadores</a><a class="btn sec mini" href="#/minha-unidade">Minha unidade</a><a class="btn sec mini" href="#/beneficios">Benefícios</a></div></div>
      <div class="caixa"><h2>Campos favoritos</h2>${favs.length ? favs.map((f) => `<div class="item-linha"><a href="${urlCampo(f.campo)}">${esc(f.campo.nome)}</a></div>`).join('') : '<p class="vazio">Nenhum campo favorito.</p>'}</div>
    </div>
    <div id="op-missoes"></div>
    <div class="caixa"><h2>Identidade e skin</h2>
      <form id="pf"><div class="campos-form">
        <label>Nickname (único, de 3 a 20: letras sem acento, números, ponto, traço ou sublinhado)<input id="pf-nick" maxlength="20" pattern="[A-Za-z0-9_.\\-]{3,20}" value="${esc(p.nickname || '')}"></label>
        <label>Classe preferida<select id="pf-classe"><option value="">Sem classe definida</option>${classes.map((c) => `<option value="${c.chave}"${c.chave === p.classe_preferida ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
        <label>Cidade<input id="pf-cidade" maxlength="80" value="${esc(p.cidade || '')}"></label>
        <label>Estado (UF)<select id="pf-uf"><option value="">Selecione</option>${opcoes(UFS, p.uf)}</select></label></div>
        <label>Sobre você (até 300 caracteres)<textarea id="pf-bio" maxlength="300">${esc(p.bio || '')}</textarea></label>
        <div class="campos-form">
          <label>Skin: foto sua ou do seu visual de jogo<input type="file" id="pf-avatar" accept="image/jpeg,image/png,image/webp"></label>
          <label>Banner do perfil (opcional)<input type="file" id="pf-banner" accept="image/jpeg,image/png,image/webp"></label></div>
        <p class="vazio">Não precisa mostrar o rosto. Use só imagem sua ou que você tem direito de usar. A imagem é recortada e regravada sem os dados de localização do arquivo original.</p>
        <div class="acoes">${p.avatar_path ? '<button class="btn sec mini" type="button" data-rm-img="avatar_path">Remover skin</button>' : ''}${p.banner_path ? '<button class="btn sec mini" type="button" data-rm-img="banner_path">Remover banner</button>' : ''}</div>
        <h3>Privacidade</h3>
        ${marca('pf-publico', 'Perfil público', p.perfil_publico, 'aparece na busca e pode ser aberto por quem clicar no seu nickname. Desligado, ninguém encontra você.')}
        ${marca('pf-foto', 'Mostrar skin e banner no perfil público', p.mostrar_foto)}
        ${marca('pf-cidade-vis', 'Mostrar cidade e estado', p.mostrar_cidade)}
        ${marca('pf-stats', 'Mostrar estatísticas', p.mostrar_estatisticas)}
        ${marca('pf-equipe', 'Mostrar equipe', p.mostrar_equipe)}
        <p class="vazio">Nome completo, e-mail, telefone e data de nascimento nunca aparecem no perfil público.</p>
        <button class="btn" type="submit">Salvar perfil</button></form></div>
    <div class="caixa"><h2>Bloqueados</h2>${bloqs.length ? `<p>${bloqs.length} ${bloqs.length > 1 ? 'perfis bloqueados' : 'perfil bloqueado'}. Quem você bloqueia não vê seu perfil nem consegue seguir você.</p>
      <div class="acoes">${bloqs.map((b, n) => `<button class="btn sec mini" type="button" data-desbloquear="${b.bloqueado_id}">Desbloquear ${n + 1}</button>`).join('')}</div>` : '<p class="vazio">Você não bloqueou ninguém.</p>'}</div>
    <div class="caixa"><h2>Seus dados (LGPD)</h2>
      <p>Você pode baixar uma cópia de tudo o que o site guarda sobre a sua conta e pedir a exclusão.</p>
      <div class="acoes"><button class="btn sec" type="button" id="pf-exportar">Baixar meus dados</button></div>
      ${pedidoAberto ? `<p><span class="chip alerta">Pedido de exclusão em análise</span> enviado em ${dataBR(pedidoAberto.created_at)}.</p>`
        : `<form id="pf-excluir" class="campos-form"><label>Pedir exclusão da conta (motivo opcional)<input id="pf-motivo" maxlength="300"></label><button class="btn sec" type="submit">Pedir exclusão da conta</button></form>
        <p class="vazio">O pedido é analisado pela plataforma. Registros de ingressos e pagamentos podem ser mantidos pelo prazo exigido por lei. Ao pedir, seu perfil público é desligado na hora.</p>`}
      ${pedidos.filter((x) => x.status !== 'aberta').map((x) => `<p class="vazio">Pedido de ${dataBR(x.created_at)}: ${x.status}${x.resposta ? ' · ' + esc(x.resposta) : ''}</p>`).join('')}</div>`;
  missoesDoOperador().catch(() => {}); carreiraBloco('#op-carreira', null).catch(() => {});
  // Nickname: tira acento, troca espaço por sublinhado e remove o que o sistema não aceita, enquanto a pessoa digita
  $('#pf-nick')?.addEventListener('input', (ev) => {
    const el = ev.target, limpo = el.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 20);
    if (limpo !== el.value) el.value = limpo;
  });
  const dados = (extra = {}) => ({ nickname: $('#pf-nick').value.trim(), classe_preferida: $('#pf-classe').value, cidade: $('#pf-cidade').value, uf: $('#pf-uf').value, bio: $('#pf-bio').value,
    perfil_publico: $('#pf-publico').checked, mostrar_foto: $('#pf-foto').checked, mostrar_cidade: $('#pf-cidade-vis').checked, mostrar_estatisticas: $('#pf-stats').checked, mostrar_equipe: $('#pf-equipe').checked, ...extra });
  const salvar = async (extra, msg) => { await q(sb.rpc('salvar_perfil', { p: dados(extra) })); await carregarSessao(); aviso(msg); rotear(); };
  $('#pf').addEventListener('submit', async (ev) => { ev.preventDefault(); try { await salvar({}, 'Perfil salvo.'); } catch (err) { falha(err); } });
  const enviar = (sel, chave, w, h) => $(sel).addEventListener('change', async (ev) => {
    const arq = ev.target.files[0]; if (!arq) return;
    aviso('Enviando imagem…');
    try { const caminho = await imagemPerfil(arq, w, h); const antiga = p[chave]; await salvar({ [chave]: caminho }, 'Imagem salva.'); apagarMidia(antiga); } catch (err) { falha(err); }
  });
  enviar('#pf-avatar', 'avatar_path', 512, 512); enviar('#pf-banner', 'banner_path', 1500, 500);
  $$('[data-rm-img]').forEach((b) => b.addEventListener('click', async () => {
    try { const antiga = p[b.dataset.rmImg]; await salvar({ [b.dataset.rmImg]: '' }, 'Imagem removida.'); apagarMidia(antiga); } catch (err) { falha(err); }
  }));
  $$('[data-desbloquear]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.rpc('bloquear_operador', { p_alvo: b.dataset.desbloquear, p_bloquear: false })); aviso('Perfil desbloqueado.'); rotear(); } catch (err) { falha(err); }
  }));
  $('#pf-exportar').addEventListener('click', async () => {
    try {
      const blob = new Blob([JSON.stringify(await q(sb.rpc('exportar_meus_dados')), null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'meus-dados-airsoft-base-brasil.json'; a.click(); URL.revokeObjectURL(a.href);
    } catch (err) { falha(err); }
  });
  $('#pf-excluir')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!doisToques($('button', ev.target), 'Confirmar pedido de exclusão')) return;
    try { await q(sb.rpc('pedir_exclusao_conta', { p_motivo: $('#pf-motivo').value || null })); await carregarSessao(); aviso('Pedido de exclusão enviado.'); rotear(); } catch (err) { falha(err); }
  });
}

/* ---------------- Busca e perfil público ---------------- */

async function operadores() {
  const classes = await q(sb.from('classes_jogo').select('*').eq('ativo', true).order('ordem'));
  app.innerHTML = `${capaPagina('operadores', 'Comunidade', 'Operadores', 'Só aparecem aqui os jogadores que escolheram ter perfil público.')}
    <form id="bo" class="caixa"><div class="campos-form">
      <label>Nome, nickname ou #número<input id="bo-termo" type="search" autocomplete="off" maxlength="40" placeholder="Digite 2 letras do nome, nick ou #número"></label>
      <label>Estado<select id="bo-uf"><option value="">Todos</option>${opcoes(UFS)}</select></label>
      <label>Classe<select id="bo-classe"><option value="">Todas</option>${classes.map((c) => `<option value="${c.chave}">${esc(c.nome)}</option>`).join('')}</select></label></div>
      <button class="btn" type="submit">Buscar</button></form>
    <div id="bo-lista" class="grade"></div><div class="acoes" id="bo-mais"></div>
    ${user ? '' : '<div class="caixa"><p>Crie sua conta para montar o seu perfil de operador.</p><a class="btn" href="#/cadastro">Criar perfil</a></div>'}`;
  let pagina = 0;
  const buscar = async (mais) => {
    pagina = mais ? pagina + 1 : 0;
    const lista = await q(sb.rpc('buscar_operadores', { p_termo: $('#bo-termo').value, p_uf: $('#bo-uf').value || null, p_classe: $('#bo-classe').value || null, p_limite: 30, p_pagina: pagina }));
    const html = lista.map(cartaoOperador).join('');
    if (mais) $('#bo-lista').insertAdjacentHTML('beforeend', html);
    else $('#bo-lista').innerHTML = html || '<p class="vazio">Nenhum operador encontrado com esses filtros.</p>';
    $('#bo-mais').innerHTML = lista.length === 30 ? '<button class="btn sec" type="button" id="bo-ver-mais">Ver mais</button>' : '';
    $('#bo-ver-mais')?.addEventListener('click', () => buscar(true).catch(falha));
  };
  let boTimer = null;
  $('#bo-termo').addEventListener('input', () => { clearTimeout(boTimer); boTimer = setTimeout(() => { const t = $('#bo-termo').value.trim(); if (t.length === 1) return; buscar().catch(falha); }, 250); });
  $$('#bo-uf, #bo-classe').forEach((s) => s.addEventListener('change', () => buscar().catch(falha)));
  $('#bo').addEventListener('submit', (ev) => { ev.preventDefault(); buscar(false).catch(falha); });
  await buscar(false);
}

async function perfilOperador(nick) {
  const o = await q(sb.rpc('perfil_publico', { p_nickname: decodeURIComponent(nick) }));
  if (!o) { app.innerHTML = '<div class="caixa"><h2>Perfil não disponível</h2><p>Este operador não existe ou mantém o perfil privado.</p><a class="btn sec" href="#/operadores">Buscar operadores</a></div>'; return; }
  const s = o.estatisticas;
  app.innerHTML = `<a class="voltar" href="#/operadores">← Operadores</a>
    <div class="caixa identidade">${o.banner_path ? `<img class="banner-perfil" src="${esc(urlMidia(o.banner_path))}" alt="">` : ''}
      <div class="identidade-linha">${avatarHtml(o, 'grande')}
        <div><h1>${esc(o.nickname)}</h1>
          <div class="meta">${o.classe ? `<span>${esc(o.classe)}</span>` : ''}${o.cidade || o.uf ? `<span>${esc(localTxt(o.cidade, o.uf))}</span>` : ''}<span>${o.seguidores} ${o.seguidores === 1 ? 'seguidor' : 'seguidores'}</span><span>No Airsoft Base Brasil desde ${diaBR(o.desde).slice(3)}</span></div>
          ${o.bio ? `<p class="regras">${esc(o.bio)}</p>` : ''}
          <div class="acoes">${o.sou_eu ? '<a class="btn sec mini" href="#/operador">Editar meu perfil</a>'
            : user ? `<button class="btn mini" type="button" id="po-seguir">${o.sigo ? 'Deixar de seguir' : 'Seguir'}</button>
              ${perfil?.nickname ? `<a class="btn sec mini" href="#/comparar/${encodeURIComponent(perfil.nickname)}/${encodeURIComponent(o.nickname)}">Comparar comigo</a>` : ''}
              <button class="btn sec mini" type="button" id="po-bloquear">${o.bloqueei ? 'Desbloquear' : 'Bloquear'}</button>
              <button class="btn sec mini" type="button" id="po-denunciar">Denunciar</button>`
            : '<a class="btn mini" href="#/entrar">Entrar para seguir</a>'}</div></div></div></div>
    <div id="po-carreira"></div>
    <div class="caixa"><h2>Estatísticas oficiais</h2>
      ${s ? `<div class="tabela-box"><table><tbody>${linhasEstat(s).map(([r, v]) => `<tr><td>${r}</td><td>${v == null ? ND : esc(String(v))}</td></tr>`).join('')}</tbody></table></div>
        <p class="vazio">Contam só presenças registradas na portaria e súmulas publicadas pelos campos.</p>` : '<p class="vazio">Este operador prefere não mostrar estatísticas.</p>'}</div>
    <div id="po-unidade"></div><div id="po-form"></div>`;
  carreiraBloco('#po-carreira', o.nickname).catch(() => {});
  q(sb.rpc('equipe_do_operador', { p_user: o.id })).then((u) => { if (u && $('#po-unidade')) $('#po-unidade').innerHTML = `<div class="caixa"><h2>Unidade</h2><a class="cartao operador" href="/unidade/${u.id}"><span class="avatar" aria-hidden="true">${esc(u.sigla)}</span><div><h3>${esc(u.nome)}</h3>${u.squad ? `<div class="meta"><span>Squad ${esc(u.squad)}</span></div>` : ''}</div></a></div>`; }).catch(() => {});
  $('#po-seguir')?.addEventListener('click', async () => { try { await q(sb.rpc('seguir_operador', { p_alvo: o.id, p_seguir: !o.sigo })); rotear(); } catch (err) { falha(err); } });
  $('#po-bloquear')?.addEventListener('click', async (ev) => {
    if (!o.bloqueei && !doisToques(ev.target, 'Confirmar bloqueio')) return;
    try { await q(sb.rpc('bloquear_operador', { p_alvo: o.id, p_bloquear: !o.bloqueei })); aviso(o.bloqueei ? 'Perfil desbloqueado.' : 'Perfil bloqueado.'); rotear(); } catch (err) { falha(err); }
  });
  $('#po-denunciar')?.addEventListener('click', () => {
    $('#po-form').innerHTML = `<form class="caixa" id="po-den"><h2>Denunciar este perfil</h2>
      <label>Motivo<select id="den-motivo">${Object.entries(MOTIVOS_DENUNCIA).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Detalhes (opcional)<textarea id="den-det" maxlength="1000"></textarea></label>
      <p class="vazio">A denúncia vai para a moderação da plataforma. O denunciado não vê quem denunciou.</p><button class="btn" type="submit">Enviar denúncia</button></form>`;
    $('#po-den').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try { await q(sb.rpc('denunciar_operador', { p_alvo: o.id, p_motivo: $('#den-motivo').value, p_detalhes: $('#den-det').value || null })); aviso('Denúncia enviada para a moderação.'); $('#po-form').innerHTML = ''; } catch (err) { falha(err); }
    });
    $('#po-den').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

async function comparar(a, b) {
  const [x, y] = await Promise.all([a, b].map((n) => q(sb.rpc('perfil_publico', { p_nickname: decodeURIComponent(n) }))));
  if (!x || !y) { app.innerHTML = '<div class="caixa"><h2>Comparação indisponível</h2><p>Um dos perfis não existe ou é privado.</p><a class="btn sec" href="#/operadores">Buscar operadores</a></div>'; return; }
  const lx = linhasEstat(x.estatisticas), ly = linhasEstat(y.estatisticas);
  const cel = (v) => (v == null ? ND : esc(String(v)));
  app.innerHTML = `<a class="voltar" href="/operador/${encodeURIComponent(y.nickname)}">← ${esc(y.nickname)}</a><h1>Comparação</h1>
    <div class="caixa"><div class="tabela-box"><table><thead><tr><th></th><th>${avatarHtml(x)} ${esc(x.nickname)}</th><th>${avatarHtml(y)} ${esc(y.nickname)}</th></tr></thead>
      <tbody>${lx.map(([r, v], i) => `<tr><td>${r}</td><td>${cel(v)}</td><td>${cel(ly[i][1])}</td></tr>`).join('')}</tbody></table></div>
      <p class="vazio">Período: carreira inteira. N/D significa que o dado não existe ou que o operador preferiu não mostrar; não é zero. Comparações por jogo, mês e temporada entram junto com os resultados oficiais.</p></div>`;
}

/* ---------------- Admin Master: moderação e pedidos LGPD ---------------- */

async function moderacao() {
  if (!podeSup('moderacao')) return negado('Apenas o Admin Master e o Suporte liberado moderam a comunidade.');
  const [dens, peds] = await Promise.all([q(sb.rpc('denuncias_abertas')), ehAdmin() ? q(sb.rpc('pedidos_lgpd')) : Promise.resolve([])]);
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Moderação</h1>
    <div class="caixa"><h2>Denúncias de perfis</h2>${dens.length ? dens.map((d) => `<div class="item-linha"><div>
        <span class="chip ${d.status === 'aberta' ? 'alerta' : 'cinza'}">${d.status}</span> <b>${esc(MOTIVOS_DENUNCIA[d.motivo])}</b> <span class="vazio">${dataBR(d.created_at)} · denunciado por ${esc(d.autor || 'conta removida')}</span>
        <p>Perfil: <b>${esc(d.alvo_nickname || 'sem nickname')}</b>${d.alvo_suspenso ? ' <span class="chip vermelho">Suspenso</span>' : ''}</p>
        ${d.alvo_avatar ? `<img class="avatar grande" src="${esc(urlMidia(d.alvo_avatar))}" alt="Skin denunciada">` : ''}
        ${d.detalhes ? `<p class="regras">${esc(d.detalhes)}</p>` : ''}${d.decisao ? `<p class="vazio">Decisão: ${esc(d.decisao)}</p>` : ''}
        ${d.status === 'aberta' ? `<form class="campos-form" data-moderar="${d.id}">
          <label>Ação<select data-acao><option value="nenhuma">Nenhuma (improcedente)</option><option value="remover_foto">Remover skin e banner</option><option value="remover_nickname">Remover nickname e tirar do ar</option><option value="suspender_perfil">Suspender perfil público</option></select></label>
          <label>Decisão (fica registrada)<input data-decisao required maxlength="300"></label><button class="btn mini" type="submit">Registrar decisão</button></form>`
          : d.alvo_suspenso ? `<button class="btn sec mini" type="button" data-reativar="${d.alvo_id}">Reativar perfil</button>` : ''}</div></div>`).join('') : '<p class="vazio">Nenhuma denúncia.</p>'}</div>
    <div class="caixa"><h2>Pedidos de exclusão de conta (LGPD)</h2>
      <p class="sub">A exclusão em si ainda é feita manualmente no banco, respeitando o que a lei manda guardar. Aqui fica o registro do pedido e da resposta.</p>
      ${peds.length ? peds.map((s) => `<div class="item-linha"><div><span class="chip ${s.status === 'aberta' ? 'alerta' : 'cinza'}">${s.status}</span> <b>${esc(s.nome || '')}</b> <span class="vazio">${esc(s.email || '')} · ${dataBR(s.created_at)}</span>
        ${s.motivo ? `<p class="regras">${esc(s.motivo)}</p>` : ''}${s.resposta ? `<p class="vazio">Resposta: ${esc(s.resposta)}</p>` : ''}
        ${s.status === 'aberta' ? `<form class="campos-form" data-lgpd="${s.id}"><label>Situação<select data-st><option value="atendida">Atendida</option><option value="recusada">Recusada</option></select></label>
          <label>Resposta ao titular<input data-resp required maxlength="300"></label><button class="btn mini" type="submit">Responder</button></form>` : ''}</div></div>`).join('') : '<p class="vazio">Nenhum pedido.</p>'}</div>`;
  $$('[data-moderar]').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault(); const acao = $('[data-acao]', f).value;
    try { await q(sb.rpc('moderar_denuncia', { p_denuncia: f.dataset.moderar, p_procedente: acao !== 'nenhuma', p_acao: acao, p_decisao: $('[data-decisao]', f).value })); aviso('Decisão registrada.'); rotear(); } catch (err) { falha(err); }
  }));
  $$('[data-reativar]').forEach((b) => b.addEventListener('click', async () => { try { await q(sb.rpc('reativar_perfil', { p_user: b.dataset.reativar })); aviso('Perfil reativado.'); rotear(); } catch (err) { falha(err); } }));
  $$('[data-lgpd]').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try { await q(sb.rpc('responder_lgpd', { p_id: f.dataset.lgpd, p_status: $('[data-st]', f).value, p_resposta: $('[data-resp]', f).value })); aviso('Resposta registrada.'); rotear(); } catch (err) { falha(err); }
  }));
}

/* ---------------- Minha Unidade: equipes, squads, convites ---------------- */

const CARGOS = { comandante: 'Comandante', subcomandante: 'Subcomandante', lider_squad: 'Líder de squad', lider_grupo: 'Líder de grupo', membro: 'Membro' };
const brasaoHtml = (e, classe = '') => (e.brasao_path ? `<img class="avatar ${classe}" src="${esc(urlMidia(e.brasao_path))}" alt="" loading="lazy">` : `<span class="avatar ${classe}" aria-hidden="true">${esc(e.sigla || '?')}</span>`);
const cartaoEquipe = (e) => `<a class="cartao operador" href="/unidade/${e.id}">${brasaoHtml(e)}
  <div><h3>${esc(e.nome)} <span class="vazio">[${esc(e.sigla)}]</span></h3><div class="meta"><span>${e.tipo === 'squad' ? 'Squad independente' : 'Equipe'}</span>${e.cidade || e.uf ? `<span>${esc(localTxt(e.cidade, e.uf))}</span>` : ''}
    <span>${e.membros} de ${e.limite_membros} integrantes</span></div>${e.recrutando ? '<span class="chip ok">Recrutando</span>' : ''}</div></a>`;

async function unidades() {
  const [minha, convites] = user ? await Promise.all([q(sb.rpc('minha_equipe')), q(sb.rpc('meus_convites'))]) : [null, []];
  app.innerHTML = `${capaPagina('unidades', 'Equipes e squads', 'Unidades', 'Equipes permanentes e squads independentes. Cargo na unidade é só organização do time: não dá nenhum acesso administrativo no site.')}
    ${convites.map((c) => `<div class="caixa destaque"><span class="chip ok">Convite</span><p>${c.de ? esc(c.de) + ' convidou você para' : 'Você foi convidado para'} <b>${esc(c.equipe.nome)}</b> [${esc(c.equipe.sigla)}]. Vale até ${dataBR(c.expira_em)}.</p>
      <div class="acoes"><button class="btn mini" type="button" data-cv="${c.id}" data-ok="1">Aceitar</button><button class="btn sec mini" type="button" data-cv="${c.id}" data-ok="0">Recusar</button><a class="btn sec mini" href="/unidade/${c.equipe.id}">Ver unidade</a></div></div>`).join('')}
    <div class="acoes">${minha ? `<a class="btn" href="/unidade/${minha}">Abrir minha unidade</a>` : user ? '<a class="btn" href="#/unidade/nova">Criar unidade</a>' : '<a class="btn" href="#/entrar">Entrar para criar ou participar</a>'}</div>
    <form id="bu" class="caixa"><div class="campos-form">
      <label>Nome ou sigla<input id="bu-termo" maxlength="40" autocomplete="off"></label>
      <label>Estado<select id="bu-uf"><option value="">Todos</option>${opcoes(UFS)}</select></label></div>
      <label class="inline"><input type="checkbox" id="bu-rec"> Só quem está recrutando</label>
      <button class="btn" type="submit">Buscar</button></form>
    <div id="bu-lista" class="grade"></div>`;
  const buscar = async () => { const l = await q(sb.rpc('buscar_equipes', { p_termo: $('#bu-termo').value, p_uf: $('#bu-uf').value || null, p_recrutando: $('#bu-rec').checked })); $('#bu-lista').innerHTML = l.map(cartaoEquipe).join('') || '<p class="vazio">Nenhuma unidade encontrada.</p>'; };
  $('#bu').addEventListener('submit', (ev) => { ev.preventDefault(); buscar().catch(falha); });
  $$('[data-cv]').forEach((b) => b.addEventListener('click', async () => {
    try { const id = await q(sb.rpc('responder_convite', { p_convite: b.dataset.cv, p_token: null, p_aceitar: b.dataset.ok === '1' })); aviso(b.dataset.ok === '1' ? 'Você entrou na unidade.' : 'Convite recusado.'); if (id) ir('#/unidade/' + id); else rotear(); } catch (err) { falha(err); }
  }));
  await buscar();
}

function formEquipe(e = {}) {
  return `<div class="campos-form">
      <label>Nome<input id="un-nome" required minlength="3" maxlength="40" value="${esc(e.nome || '')}"></label>
      <label>Sigla (2 a 5 letras ou números)<input id="un-sigla" required maxlength="5" pattern="[A-Za-z0-9]{2,5}" value="${esc(e.sigla || '')}"></label>
      ${e.id ? '' : '<label>Tipo<select id="un-tipo"><option value="equipe">Equipe permanente (pode ter vários squads)</option><option value="squad">Squad independente</option></select></label>'}
      <label>Cidade<input id="un-cidade" maxlength="80" value="${esc(e.cidade || '')}"></label>
      <label>Estado (UF)<select id="un-uf"><option value="">Selecione</option>${opcoes(UFS, e.uf)}</select></label>
      ${e.id ? `<label>Limite de integrantes<input type="number" id="un-limite" min="2" max="200" value="${e.limite_membros}"></label>` : ''}</div>
    <label>Descrição (até 500 caracteres)<textarea id="un-desc" maxlength="500">${esc(e.descricao || '')}</textarea></label>
    <label class="inline"><input type="checkbox" id="un-publica"${e.publica === false ? '' : ' checked'}> <span>Unidade pública <span class="vazio">aparece na busca; desligada, só os integrantes veem</span></span></label>
    <label class="inline"><input type="checkbox" id="un-rec"${e.recrutando ? ' checked' : ''}> <span>Recrutando <span class="vazio">aceita pedidos de ingresso</span></span></label>`;
}
const dadosEquipe = () => ({ nome: $('#un-nome').value, sigla: $('#un-sigla').value, tipo: $('#un-tipo')?.value, cidade: $('#un-cidade').value, uf: $('#un-uf').value, descricao: $('#un-desc').value,
  publica: $('#un-publica').checked, recrutando: $('#un-rec').checked, ...($('#un-limite') ? { limite_membros: parseInt($('#un-limite').value, 10) } : {}) });

async function novaUnidade() {
  if (!exigirLogin()) return;
  if (!perfil?.nickname) { app.innerHTML = '<div class="caixa"><h2>Falta o nickname</h2><p>Escolha seu nickname na Central do Operador antes de criar uma unidade.</p><a class="btn" href="#/operador">Abrir Central do Operador</a></div>'; return; }
  app.innerHTML = `<a class="voltar" href="#/unidades">← Unidades</a><h1>Criar unidade</h1><form id="un" class="caixa">${formEquipe()}<button class="btn" type="submit">Criar unidade</button></form>`;
  $('#un').addEventListener('submit', async (ev) => { ev.preventDefault(); try { const id = await q(sb.rpc('criar_equipe', { p: dadosEquipe() })); aviso('Unidade criada. Você é o comandante.'); ir('#/unidade/' + id); } catch (err) { falha(err); } });
}

async function unidade(id) {
  const e = await q(sb.rpc('equipe_detalhe', { p_equipe: id }));
  if (!e) { app.innerHTML = '<div class="caixa"><h2>Unidade não disponível</h2><p>Esta unidade não existe ou é privada.</p><a class="btn sec" href="#/unidades">Buscar unidades</a></div>'; return; }
  const lista = e.lista_membros;
  const meu = e.meu_cargo, comando = meu === 'comandante' || meu === 'subcomandante', lider = comando || meu === 'lider_squad';
  const nomeSquad = (s) => e.squads.find((x) => x.id === s)?.nome;
  const linhaMembro = (m) => `<div class="item-linha"><div>${m.publico ? `<a href="/operador/${encodeURIComponent(m.nickname)}">` : ''}${avatarHtml(m)} <b>${esc(m.nickname || 'Operador')}</b>${m.publico ? '</a>' : ''}
      <p class="vazio">${CARGOS[m.cargo]}${m.squad_id && nomeSquad(m.squad_id) ? ' · Squad ' + esc(nomeSquad(m.squad_id)) : ''}${m.classe ? ' · ' + esc(m.classe) : ''}</p></div>
    ${comando && m.id !== user?.id && m.cargo !== 'comandante' && !(meu === 'subcomandante' && m.cargo === 'subcomandante') ? `<div class="acoes">
      <select data-m-cargo="${m.id}" aria-label="Cargo de ${esc(m.nickname || '')}">${Object.entries(CARGOS).filter(([k]) => k !== 'comandante' && (meu === 'comandante' || k !== 'subcomandante')).map(([k, v]) => `<option value="${k}"${k === m.cargo ? ' selected' : ''}>${v}</option>`).join('')}</select>
      ${e.squads.length ? `<select data-m-squad="${m.id}" aria-label="Squad de ${esc(m.nickname || '')}"><option value="">Sem squad</option>${e.squads.map((s) => `<option value="${s.id}"${s.id === m.squad_id ? ' selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>` : ''}
      ${meu === 'comandante' ? `<button class="btn sec mini" type="button" data-m-transferir="${m.id}">Passar o comando</button>` : ''}
      <button class="btn sec mini" type="button" data-m-remover="${m.id}">Remover</button></div>` : ''}</div>`;
  const linkConvite = (t) => `${location.origin}/convite/${t}`;
  app.innerHTML = `<a class="voltar" href="#/unidades">← Unidades</a>
    <div class="caixa identidade">${e.banner_path ? `<img class="banner-perfil" src="${esc(urlMidia(e.banner_path))}" alt="">` : ''}
      <div class="identidade-linha">${brasaoHtml(e, 'grande')}<div><h1>${esc(e.nome)} <span class="vazio">[${esc(e.sigla)}]</span></h1>
        <div class="meta"><span>${e.tipo === 'squad' ? 'Squad independente' : 'Equipe'}</span>${e.cidade || e.uf ? `<span>${esc(localTxt(e.cidade, e.uf))}</span>` : ''}<span>${e.membros} de ${e.limite_membros} integrantes</span></div>
        ${e.descricao ? `<p class="regras">${esc(e.descricao)}</p>` : ''}
        <div class="acoes">${meu ? `<span class="chip ok">Você: ${CARGOS[meu]}</span><button class="btn sec mini" type="button" id="un-sair">Sair da unidade</button>`
          : e.meu_pedido ? '<span class="chip alerta">Pedido enviado</span><button class="btn sec mini" type="button" id="un-cancelar-pedido">Cancelar pedido</button>'
          : e.recrutando && user ? '<button class="btn mini" type="button" id="un-pedir">Pedir para entrar</button>' : e.recrutando ? '<a class="btn mini" href="#/entrar">Entrar para pedir vaga</a>' : '<span class="chip cinza">Não está recrutando</span>'}</div></div></div></div>
    <div id="un-form-pedido"></div>
    ${meu ? `<div class="duas"><div class="caixa"><h2>Avisos</h2>${e.avisos.length ? e.avisos.map((a) => `<div class="item-linha"><div><p class="regras">${esc(a.texto)}</p><p class="vazio">${esc(a.autor || '')} · ${dataBR(a.created_at)}</p></div></div>`).join('') : '<p class="vazio">Nenhum aviso.</p>'}
        ${lider ? '<form id="un-aviso" class="campos-form"><label>Novo aviso<input id="av-texto" required maxlength="500"></label><button class="btn sec" type="submit">Publicar aviso</button></form>' : ''}</div>
      <div class="caixa"><h2>Calendário da unidade</h2>${e.calendario.length ? e.calendario.map((c) => `<div class="item-linha"><div><a href="/evento/${c.id}"><b>${esc(c.titulo)}</b></a><p class="vazio">${esc(c.campo)} · ${dataBR(c.data_inicio)} · ${c.vao} ${c.vao === 1 ? 'integrante vai' : 'integrantes vão'}</p></div></div>`).join('') : '<p class="vazio">Nenhum integrante com ingresso para jogos futuros.</p>'}</div></div>` : ''}
    <div class="caixa"><h2>Integrantes</h2><div id="un-membros"></div></div>
    ${comando && e.tipo === 'equipe' ? `<div class="caixa"><h2>Squads</h2>${e.squads.length ? e.squads.map((s) => `<div class="item-linha"><div><b>${esc(s.nome)}</b></div><div class="acoes"><button class="btn sec mini" type="button" data-sq-del="${s.id}">Excluir</button></div></div>`).join('') : '<p class="vazio">Nenhum squad. Exemplos: Alpha, Bravo, Charlie.</p>'}
      <form id="un-squad" class="campos-form"><label>Novo squad<input id="sq-nome" required minlength="2" maxlength="30"></label><button class="btn sec" type="submit">Criar squad</button></form></div>` : ''}
    ${lider ? `<div class="caixa"><h2>Convites e pedidos</h2>
      <h3>Pedidos para entrar</h3>${e.pedidos.length ? e.pedidos.map((p) => `<div class="item-linha"><div><b>${esc(p.nickname || 'Operador')}</b><p class="vazio">${dataBR(p.created_at)}${p.mensagem ? ' · ' + esc(p.mensagem) : ''}</p></div>
        <div class="acoes"><button class="btn mini" type="button" data-pd="${p.id}" data-ok="1">Aceitar</button><button class="btn sec mini" type="button" data-pd="${p.id}" data-ok="0">Recusar</button></div></div>`).join('') : '<p class="vazio">Nenhum pedido.</p>'}
      <h3>Convites em aberto</h3>${e.convites.length ? e.convites.map((c) => `<div class="item-linha"><div>${c.token ? `<b>Link de convite</b> <span class="vazio">${c.usos} de ${c.max_usos} usos</span><div class="qr pequeno" data-qr-link="${esc(linkConvite(c.token))}"></div>` : `<b>${esc(c.nickname || 'Operador')}</b>`}<p class="vazio">Vale até ${dataBR(c.expira_em)}</p></div>
        <div class="acoes">${c.token ? `<button class="btn sec mini" type="button" data-copiar-link="${esc(linkConvite(c.token))}">Copiar link</button>` : ''}<button class="btn sec mini" type="button" data-cv-rev="${c.id}">Revogar</button></div></div>`).join('') : '<p class="vazio">Nenhum convite em aberto.</p>'}
      <form id="un-convidar" class="campos-form"><label>Convidar operador (digite 2 letras do nick)<input id="cv-nick" type="search" maxlength="40" required autocomplete="off"></label><button class="btn sec" type="submit">Enviar convite</button></form>
      <form id="un-link" class="campos-form"><label>Link ou QR Code: quantas pessoas podem usar<input type="number" id="cv-usos" min="1" max="50" value="10"></label><label>Validade (dias)<input type="number" id="cv-dias" min="1" max="30" value="7"></label><button class="btn sec" type="submit">Gerar link de convite</button></form></div>` : ''}
    ${comando ? `<div class="caixa"><h2>Dados da unidade</h2><form id="un-editar">${formEquipe(e)}
      <div class="campos-form"><label>Brasão<input type="file" id="un-brasao" accept="image/jpeg,image/png,image/webp"></label><label>Banner<input type="file" id="un-banner" accept="image/jpeg,image/png,image/webp"></label></div>
      <button class="btn" type="submit">Salvar unidade</button></form></div>` : ''}`;
  $('#un-membros').innerHTML = lista.length ? lista.map(linhaMembro).join('') : '<p class="vazio">Os integrantes desta unidade preferem não aparecer.</p>';
  $$('[data-qr-link]').forEach((el) => { const qr = qrcode(0, 'M'); qr.addData(el.dataset.qrLink); qr.make(); el.innerHTML = qr.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); });
  const acao = (fn, msg) => async (ev) => { ev?.preventDefault?.(); try { await fn(ev); if (msg) aviso(msg); rotear(); } catch (err) { falha(err); } };
  const membro = (alvo, a, extra = {}) => q(sb.rpc('gerir_membro', { p_equipe: id, p_user: alvo, p_acao: a, p_cargo: null, p_squad: null, ...extra }));
  $('#un-sair')?.addEventListener('click', async (ev) => { if (!doisToques(ev.target, 'Confirmar saída')) return; try { await q(sb.rpc('sair_da_equipe')); aviso('Você saiu da unidade.'); ir('#/unidades'); } catch (err) { falha(err); } });
  $('#un-cancelar-pedido')?.addEventListener('click', acao(() => q(sb.rpc('pedir_ingresso_equipe', { p_equipe: id, p_mensagem: null, p_cancelar: true })), 'Pedido cancelado.'));
  $('#un-pedir')?.addEventListener('click', () => {
    $('#un-form-pedido').innerHTML = '<form class="caixa" id="un-pedido"><label>Mensagem para a liderança (opcional)<input id="pd-msg" maxlength="300"></label><button class="btn" type="submit">Enviar pedido</button></form>';
    $('#un-pedido').addEventListener('submit', acao(() => q(sb.rpc('pedir_ingresso_equipe', { p_equipe: id, p_mensagem: $('#pd-msg').value || null, p_cancelar: false })), 'Pedido enviado.'));
  });
  $('#un-aviso')?.addEventListener('submit', acao(() => q(sb.rpc('publicar_aviso_equipe', { p_equipe: id, p_texto: $('#av-texto').value })), 'Aviso publicado.'));
  $('#un-squad')?.addEventListener('submit', acao(() => q(sb.rpc('gerir_squad', { p_equipe: id, p_nome: $('#sq-nome').value, p_excluir: null })), 'Squad criado.'));
  $$('[data-sq-del]').forEach((b) => b.addEventListener('click', async () => { if (!doisToques(b, 'Confirmar exclusão')) return; acao(() => q(sb.rpc('gerir_squad', { p_equipe: id, p_nome: null, p_excluir: b.dataset.sqDel })), 'Squad excluído.')(); }));
  $$('[data-m-cargo]').forEach((s) => s.addEventListener('change', acao(() => membro(s.dataset.mCargo, 'cargo', { p_cargo: s.value }), 'Cargo atualizado.')));
  $$('[data-m-squad]').forEach((s) => s.addEventListener('change', acao(() => membro(s.dataset.mSquad, 'squad', { p_squad: s.value || null }), 'Squad atualizado.')));
  $$('[data-m-transferir]').forEach((b) => b.addEventListener('click', () => { if (doisToques(b, 'Confirmar: passar o comando')) acao(() => membro(b.dataset.mTransferir, 'transferir'), 'Comando transferido.')(); }));
  $$('[data-m-remover]').forEach((b) => b.addEventListener('click', () => { if (doisToques(b, 'Confirmar remoção')) acao(() => membro(b.dataset.mRemover, 'remover'), 'Integrante removido.')(); }));
  $$('[data-pd]').forEach((b) => b.addEventListener('click', acao(() => q(sb.rpc('responder_pedido_equipe', { p_pedido: b.dataset.pd, p_aceitar: b.dataset.ok === '1' })), 'Pedido respondido.')));
  $$('[data-cv-rev]').forEach((b) => b.addEventListener('click', acao(() => q(sb.rpc('revogar_convite', { p_convite: b.dataset.cvRev })), 'Convite revogado.')));
  $$('[data-copiar-link]').forEach((b) => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copiarLink); aviso('Link copiado.'); } catch { aviso('Não foi possível copiar.', true); } }));
  sugestoesPessoa($('#cv-nick'), { vazio: 'Ninguém com perfil público e nickname encontrado.',
    fonte: (t) => q(sb.rpc('buscar_operadores', { p_termo: t, p_limite: 8 })).then((l) => l.map((x) => ({ ...x, nome: x.nickname }))),
    aoEscolher: (p) => { $('#cv-nick').value = p.nickname; } });
  $('#un-convidar')?.addEventListener('submit', acao(() => q(sb.rpc('convidar_para_equipe', { p_equipe: id, p_nickname: $('#cv-nick').value, p_max_usos: 1, p_dias: 7 })), 'Convite enviado.'));
  $('#un-link')?.addEventListener('submit', acao(() => q(sb.rpc('convidar_para_equipe', { p_equipe: id, p_nickname: null, p_max_usos: parseInt($('#cv-usos').value, 10), p_dias: parseInt($('#cv-dias').value, 10) })), 'Link de convite criado.'));
  $('#un-editar')?.addEventListener('submit', acao(() => q(sb.rpc('editar_equipe', { p_equipe: id, p: dadosEquipe() })), 'Unidade salva.'));
  const enviarImg = (sel, chave, w, h) => $(sel)?.addEventListener('change', async (ev) => {
    const arq = ev.target.files[0]; if (!arq) return; aviso('Enviando imagem…');
    try { const caminho = await imagemPerfil(arq, w, h, `equipes/${id}`); await q(sb.rpc('editar_equipe', { p_equipe: id, p: { ...dadosEquipe(), [chave]: caminho } })); apagarMidia(e[chave]); aviso('Imagem salva.'); rotear(); } catch (err) { falha(err); }
  });
  enviarImg('#un-brasao', 'brasao_path', 512, 512); enviarImg('#un-banner', 'banner_path', 1500, 500);
}

async function conviteLink(token) {
  const e = UUID.test(token) ? await q(sb.rpc('convite_por_token', { p_token: token })) : null;
  if (!e) { app.innerHTML = '<div class="caixa"><h2>Convite inválido</h2><p>Este convite venceu, foi revogado ou já foi usado.</p><a class="btn sec" href="#/unidades">Ver unidades</a></div>'; return; }
  app.innerHTML = `<div class="caixa identidade"><div class="identidade-linha">${brasaoHtml(e, 'grande')}<div><span class="chip ok">Convite</span><h1>${esc(e.nome)} <span class="vazio">[${esc(e.sigla)}]</span></h1>
    <div class="meta"><span>${e.membros} de ${e.limite_membros} integrantes</span><span>Convite vale até ${dataBR(e.expira_em)}</span></div>
    <div class="acoes">${user ? '<button class="btn" type="button" id="cv-aceitar">Aceitar e entrar na unidade</button>' : '<a class="btn" href="#/entrar">Entrar ou criar conta para aceitar</a>'}<a class="btn sec" href="/unidade/${e.id}">Ver unidade</a></div></div></div></div>`;
  if (!user) sessionStorage.setItem('voltar', hashAtual());
  $('#cv-aceitar')?.addEventListener('click', async () => { try { const id = await q(sb.rpc('responder_convite', { p_convite: null, p_token: token, p_aceitar: true })); aviso('Você entrou na unidade.'); ir('#/unidade/' + id); } catch (err) { falha(err); } });
}
