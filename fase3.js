/* Fase 3 (parte 1): Central do Operador, perfil público com privacidade por padrão, busca, comparação,
   seguir, bloquear, denunciar, moderação e LGPD. Usa os utilitários de app.js. */

const MOTIVOS_DENUNCIA = { foto: 'Foto ou banner inadequado', nickname: 'Nickname ofensivo ou se passando por outra pessoa', assedio: 'Assédio ou perseguição', fraude: 'Fraude', outro: 'Outro' };
const ND = '<span class="vazio" title="Ainda não disponível">N/D</span>';
const avatarHtml = (o, classe = '') => (o?.avatar_path
  ? `<img class="avatar ${classe}" src="${esc(urlMidia(o.avatar_path))}" alt="" loading="lazy">`
  : `<span class="avatar ${classe}" aria-hidden="true">${esc(((o?.nickname || '?')[0] || '?').toUpperCase())}</span>`);
const cartaoOperador = (o) => `<a class="cartao operador" href="#/operador/${encodeURIComponent(o.nickname)}">${avatarHtml(o)}
  <div><h3>${esc(o.nickname)}</h3><div class="meta">${o.classe ? `<span>${esc(o.classe)}</span>` : ''}${o.cidade || o.uf ? `<span>${esc(localTxt(o.cidade, o.uf))}</span>` : ''}</div></div></a>`;
const linhasEstat = (s) => [['Jogos com presença confirmada', s ? s.jogos : null], ['Campos diferentes', s ? s.campos : null],
  ['Modalidades', s ? (s.modalidades.length ? s.modalidades.join(', ') : '—') : null], ['Primeiro jogo', s ? (s.primeiro_jogo ? dataBR(s.primeiro_jogo) : '—') : null],
  ['Último jogo', s ? (s.ultimo_jogo ? dataBR(s.ultimo_jogo) : '—') : null], ['K/D, eliminações e objetivos', null], ['Patente e XP', null]];

// Recorta (quadrado para a skin, 3:1 para o banner), reduz e regrava a imagem: o arquivo novo sai sem EXIF nem localização
async function imagemPerfil(arquivo, largura, altura) {
  if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) throw new Error('Envie uma imagem JPG, PNG ou WebP.');
  if (arquivo.size > 15 * 1024 * 1024) throw new Error('Imagem muito grande (máximo 15 MB).');
  const bmp = await createImageBitmap(arquivo);
  const alvo = largura / altura, atual = bmp.width / bmp.height;
  const sw = atual > alvo ? bmp.height * alvo : bmp.width, sh = atual > alvo ? bmp.height : bmp.width / alvo;
  const c = document.createElement('canvas'); c.width = largura; c.height = altura;
  c.getContext('2d').drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, largura, altura);
  const blob = await new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('Não foi possível processar a imagem.'))), 'image/jpeg', 0.86));
  const caminho = `perfis/${user.id}/${crypto.randomUUID()}.jpg`;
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
    q(sb.from('ingressos').select('id, status, checkin_em, evento:eventos(id, titulo, data_inicio, modalidade, campo:campos(nome))').eq('cliente_id', user.id).in('status', ['pago', 'aguardando_pagamento', 'utilizado'])),
    q(sb.rpc('seguindo')),
    q(sb.from('bloqueios').select('bloqueado_id').eq('user_id', user.id)),
    q(sb.from('solicitacoes_lgpd').select('*').eq('user_id', user.id).order('created_at', { ascending: false })),
    q(sb.from('favoritos').select('campo:campos(id, nome)').eq('user_id', user.id)),
  ]);
  const agora = new Date();
  const proximos = ings.filter((i) => i.status !== 'utilizado' && new Date(i.evento.data_inicio) > agora).sort((a, b) => a.evento.data_inicio.localeCompare(b.evento.data_inicio));
  const missao = proximos[0]?.evento;
  const jogados = ings.filter((i) => i.status === 'utilizado' && i.checkin_em);
  const historico = [...new Map(jogados.map((i) => [i.evento.id, i.evento])).values()].sort((a, b) => b.data_inicio.localeCompare(a.data_inicio));
  const pedidoAberto = pedidos.find((x) => x.status === 'aberta');
  const marca = (id, rot, v, dica = '') => `<label class="inline"><input type="checkbox" id="${id}"${v ? ' checked' : ''}> <span>${rot}${dica ? ` <span class="vazio">${dica}</span>` : ''}</span></label>`;
  app.innerHTML = `<h1>Central do Operador</h1>
    <div class="caixa identidade">${p.banner_path ? `<img class="banner-perfil" src="${esc(urlMidia(p.banner_path))}" alt="">` : ''}
      <div class="identidade-linha">${avatarHtml(p, 'grande')}
        <div><h2>${esc(p.nickname || 'Escolha seu nickname')}</h2>
          <div class="meta"><span>${esc(p.nome || '')}</span>${p.classe_preferida ? `<span>${esc(classes.find((c) => c.chave === p.classe_preferida)?.nome || '')}</span>` : ''}</div>
          <span class="chip ${p.perfil_suspenso ? 'vermelho' : p.perfil_publico ? 'ok' : 'cinza'}">${p.perfil_suspenso ? 'Perfil suspenso pela moderação' : p.perfil_publico ? 'Perfil público' : 'Perfil privado'}</span>
          ${p.nickname && p.perfil_publico ? `<a class="btn sec mini" href="#/operador/${encodeURIComponent(p.nickname)}">Ver meu perfil público</a>` : ''}</div></div>
      <div class="stats"><div class="stat"><b>${historico.length}</b><span>Jogos com presença</span></div>
        <div class="stat"><b>${new Set(historico.map((e) => e.campo?.nome)).size}</b><span>Campos</span></div>
        <div class="stat"><b>${segs.length}</b><span>Seguindo</span></div>
        <div class="stat"><b>${ND}</b><span>Patente e XP</span></div></div>
      <p class="vazio">Patente, XP, K/D e conquistas aparecem aqui quando os resultados oficiais dos eventos começarem a ser publicados. Até lá, o site não inventa número.</p></div>
    <div class="duas">
      <div class="caixa"><h2>Próxima missão</h2>${missao ? `<h3>${esc(missao.titulo)}</h3><div class="meta"><span>${esc(missao.campo?.nome || '')}</span><span>${dataBR(missao.data_inicio)}</span></div>
        <div class="acoes"><a class="btn" href="#/ingressos">Abrir meu QR Code</a><a class="btn sec" href="#/evento/${missao.id}">Ver evento</a></div>
        ${proximos.length > 1 ? `<p class="vazio">Você tem ${proximos.length} ingressos para eventos futuros.</p>` : ''}` : '<p class="vazio">Nenhum evento marcado.</p><a class="btn" href="#/">Explorar eventos</a>'}</div>
      <div class="caixa"><h2>Histórico</h2>${historico.length ? historico.slice(0, 8).map((e) => `<div class="item-linha"><div><b>${esc(e.titulo)}</b><p class="vazio">${esc(e.campo?.nome || '')} · ${dataBR(e.data_inicio)} · ${esc(e.modalidade)}</p></div></div>`).join('') : '<p class="vazio">Seu histórico começa na primeira entrada registrada na portaria.</p>'}</div>
    </div>
    <div class="duas">
      <div class="caixa"><h2>Seguindo</h2>${segs.length ? `<div class="grade">${segs.map(cartaoOperador).join('')}</div>` : '<p class="vazio">Você ainda não segue ninguém.</p>'}<a class="btn sec mini" href="#/operadores">Buscar operadores</a></div>
      <div class="caixa"><h2>Campos favoritos</h2>${favs.length ? favs.map((f) => `<div class="item-linha"><a href="#/campo/${f.campo.id}">${esc(f.campo.nome)}</a></div>`).join('') : '<p class="vazio">Nenhum campo favorito.</p>'}</div>
    </div>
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
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'meus-dados-campo-de-batalha.json'; a.click(); URL.revokeObjectURL(a.href);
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
  app.innerHTML = `<h1>Operadores</h1><p class="sub">Só aparecem aqui os jogadores que escolheram ter perfil público.</p>
    <form id="bo" class="caixa"><div class="campos-form">
      <label>Nickname<input id="bo-termo" autocomplete="off" maxlength="20"></label>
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
          <div class="meta">${o.classe ? `<span>${esc(o.classe)}</span>` : ''}${o.cidade || o.uf ? `<span>${esc(localTxt(o.cidade, o.uf))}</span>` : ''}<span>${o.seguidores} ${o.seguidores === 1 ? 'seguidor' : 'seguidores'}</span><span>No Campo de Batalha desde ${diaBR(o.desde).slice(3)}</span></div>
          ${o.bio ? `<p class="regras">${esc(o.bio)}</p>` : ''}
          <div class="acoes">${o.sou_eu ? '<a class="btn sec mini" href="#/operador">Editar meu perfil</a>'
            : user ? `<button class="btn mini" type="button" id="po-seguir">${o.sigo ? 'Deixar de seguir' : 'Seguir'}</button>
              ${perfil?.nickname ? `<a class="btn sec mini" href="#/comparar/${encodeURIComponent(perfil.nickname)}/${encodeURIComponent(o.nickname)}">Comparar comigo</a>` : ''}
              <button class="btn sec mini" type="button" id="po-bloquear">${o.bloqueei ? 'Desbloquear' : 'Bloquear'}</button>
              <button class="btn sec mini" type="button" id="po-denunciar">Denunciar</button>`
            : '<a class="btn mini" href="#/entrar">Entrar para seguir</a>'}</div></div></div></div>
    <div class="caixa"><h2>Estatísticas oficiais</h2>
      ${s ? `<div class="tabela-box"><table><tbody>${linhasEstat(s).map(([r, v]) => `<tr><td>${r}</td><td>${v == null ? ND : esc(String(v))}</td></tr>`).join('')}</tbody></table></div>
        <p class="vazio">Contam só presenças registradas na portaria. K/D, objetivos, patente e XP aparecem quando houver resultados oficiais publicados.</p>` : '<p class="vazio">Este operador prefere não mostrar estatísticas.</p>'}</div>
    <div id="po-form"></div>`;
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
  app.innerHTML = `<a class="voltar" href="#/operador/${encodeURIComponent(y.nickname)}">← ${esc(y.nickname)}</a><h1>Comparação</h1>
    <div class="caixa"><div class="tabela-box"><table><thead><tr><th></th><th>${avatarHtml(x)} ${esc(x.nickname)}</th><th>${avatarHtml(y)} ${esc(y.nickname)}</th></tr></thead>
      <tbody>${lx.map(([r, v], i) => `<tr><td>${r}</td><td>${cel(v)}</td><td>${cel(ly[i][1])}</td></tr>`).join('')}</tbody></table></div>
      <p class="vazio">Período: carreira inteira. N/D significa que o dado não existe ou que o operador preferiu não mostrar; não é zero. Comparações por evento, mês e temporada entram junto com os resultados oficiais.</p></div>`;
}

/* ---------------- Admin Master: moderação e pedidos LGPD ---------------- */

async function moderacao() {
  if (!ehAdmin()) return negado('Apenas o Admin Master modera a comunidade.');
  const [dens, peds] = await Promise.all([q(sb.rpc('denuncias_abertas')), q(sb.rpc('pedidos_lgpd'))]);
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
