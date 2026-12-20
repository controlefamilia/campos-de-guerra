/* Fase 7: aplicativo instalável (PWA) e métricas de produto do Admin Master. */

if ('serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register(RAIZ + 'sw.js').catch(() => {}); });
// Sem rede: avisa em vez de deixar a tela parada
window.addEventListener('offline', () => aviso('Você está sem internet. O site volta a atualizar quando a conexão voltar.', true));
window.addEventListener('online', () => { aviso('Conexão de volta.'); rotear(); });
// Instalação opcional: o botão só aparece quando o navegador oferece instalar
let convitePwa = null;
window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault(); convitePwa = ev;
  // O rodapé já tem "Baixar o app": em vez de um segundo botão, esse mesmo link abre a instalação quando o navegador oferece
  const link = $('.rodape a[href$="#/app"]');
  if (link && !link.dataset.instalar) {
    link.dataset.instalar = '1';
    link.addEventListener('click', async (e) => { if (!convitePwa) return; e.preventDefault(); convitePwa.prompt(); await convitePwa.userChoice.catch(() => {}); convitePwa = null; });
    return;
  }
  if ($('#instalar-app') || !$('.rodape')) return;
  $('.rodape').insertAdjacentHTML('beforeend', ' <button class="btn sec mini" type="button" id="instalar-app">Instalar aplicativo</button>');
  $('#instalar-app').addEventListener('click', async () => { if (!convitePwa) return; convitePwa.prompt(); await convitePwa.userChoice.catch(() => {}); convitePwa = null; $('#instalar-app')?.remove(); });
});

async function metricas() {
  if (!ehAdmin()) return negado('Apenas o Admin Master vê as métricas da plataforma.');
  const m = await q(sb.rpc('metricas_produto'));
  const pct = (a, b) => (b ? (a / b * 100).toFixed(0) + '%' : ND);
  const cartao = (v, rot, nota = '') => `<div class="stat"><b>${v}</b><span>${rot}</span>${nota ? `<span class="vazio">${nota}</span>` : ''}</div>`;
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Métricas da plataforma</h1>
    <p class="sub">Calculadas na hora, a partir do que está registrado. Onde ainda não há base para calcular, aparece N/D: nenhum número é estimado.</p>
    <div class="caixa"><h2>Tamanho</h2><div class="stats">${cartao(m.organizacoes, 'Organizações')}${cartao(m.campos_ativos, 'Campos ativos')}${cartao(m.eventos_publicados_futuros, 'Jogos publicados à frente')}${cartao(m.eventos_realizados, 'Jogos realizados')}
      ${cartao(m.contas, 'Contas')}${cartao(m.perfis_publicos, 'Perfis públicos')}${cartao(m.unidades, 'Unidades')}${cartao(m.parceiros_no_ar, 'Parceiros no ar')}</div></div>
    <div class="caixa"><h2>Inscrição e presença</h2><div class="stats">${cartao(m.reservas, 'Reservas feitas no site')}${cartao(pct(m.reservas_pagas, m.reservas), 'Conversão em pagamento', `${m.reservas_pagas} de ${m.reservas}`)}
      ${cartao(pct(m.presencas, m.ingressos_pagos), 'Taxa de presença', `${m.presencas} de ${m.ingressos_pagos} pagos em jogos já realizados`)}${cartao(pct(m.eventos_com_resultado, m.eventos_realizados), 'Jogos com resultado publicado', `${m.eventos_com_resultado} de ${m.eventos_realizados}`)}</div></div>
    <div class="caixa"><h2>Retenção</h2><div class="stats">${cartao(m.jogadores_30d, 'Jogadores com presença em 30 dias')}${cartao(m.jogadores_90d, 'Em 90 dias')}
      ${cartao(pct(m.retidos_30, m.base_retencao_30), 'Retenção em 30 dias', `${m.retidos_30} de ${m.base_retencao_30} que jogaram no mês anterior`)}${cartao(pct(m.retidos_90, m.base_retencao_90), 'Retenção em 90 dias', `${m.retidos_90} de ${m.base_retencao_90} do trimestre anterior`)}
      ${cartao(pct(m.jogadores_que_voltaram, m.jogadores_total), 'Jogadores que voltaram', `${m.jogadores_que_voltaram} de ${m.jogadores_total} jogaram mais de uma vez`)}</div></div>
    <div class="caixa"><h2>Satisfação e receita</h2><div class="stats">${cartao(m.avaliacao_media != null ? String(m.avaliacao_media).replace('.', ',') : ND, 'Nota média dos campos', `${m.avaliacoes} avaliações`)}
      ${cartao(ND, 'Receita da plataforma (SaaS)', 'Ainda não há cobrança de assinatura registrada no sistema')}${cartao(ND, 'Cancelamento de assinaturas', 'Idem')}</div></div>`;
}

/* ---------------- Acessos ao site (registro próprio) ---------------- */
const NOME_ORIGEM = { direto: 'Direto (digitou ou favorito)', instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', google: 'Google (busca)', 'google anúncio': 'Google (anúncio)', bing: 'Bing', youtube: 'YouTube', tiktok: 'TikTok', x: 'X (Twitter)', aplicativo: 'Aplicativo instalado' };
const NOME_PAGINA = { '/': 'Início', '/eventos': 'Jogos', '/campos': 'Campos', '/planos': 'Planos (donos de campo)', '/entrar': 'Entrar', '/cadastro': 'Cadastro', '/app': 'Baixar o app', '/guia': 'Guia', '/calculadora': 'Calculadora de FPS', '/alugar': 'Alugar equipamento', '/ingressos': 'Meus ingressos' };
async function acessosAdmin(qs) {
  if (!ehAdmin()) return negado('Apenas o Admin Master vê os acessos ao site.');
  const dias = [7, 30, 90].includes(+new URLSearchParams(qs || '').get('dias')) ? +new URLSearchParams(qs || '').get('dias') : 30;
  const [m, fu] = await Promise.all([q(sb.rpc('admin_acessos', { p_dias: dias })), q(sb.rpc('admin_funil', { p_dias: dias })).catch(() => null)]);
  const n = (v) => Number(v || 0).toLocaleString('pt-BR');
  const cartao = (v, rot, nota = '') => `<div class="stat"><b>${v}</b><span>${rot}</span>${nota ? `<span class="vazio">${nota}</span>` : ''}</div>`;
  const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '0%');
  const tabela = (cab, linhas, vazio) => linhas.length ? `<div class="tabela-box"><table class="manter-tabela ac-tab"><thead><tr>${cab.map((c, i) => `<th${i ? ' class="num"' : ''}>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="vazio">${vazio}</p>`;
  // Gráfico de visitas por dia
  const pd = m.por_dia || [], teto = tetoBonito(Math.max(1, ...pd.map((d) => d.sessoes))), esq = 34, passo = dias > 30 ? 8 : dias > 7 ? 18 : 44, bw = Math.max(4, passo - 4), alt = 110, topo = 10;
  const larg = esq + pd.length * passo + 18, y = (v) => topo + alt - (v / teto) * alt, txt = 'font-family="Montserrat, sans-serif" font-size="10" fill="#A09D90"';
  let g = '';
  (Number.isInteger(teto / 2) ? [0, 0.5, 1] : [0, 1]).forEach((f) => { const yy = y(teto * f); g += `<line x1="${esq}" x2="${larg - 4}" y1="${yy}" y2="${yy}" stroke="#2D3127"/><text x="${esq - 6}" y="${yy + 3}" text-anchor="end" ${txt}>${n(teto * f)}</text>`; });
  pd.forEach((d, i) => {
    const x = esq + i * passo + (passo - bw) / 2, dt = d.dia.slice(8, 10) + '/' + d.dia.slice(5, 7);
    if (d.sessoes > 0) g += `<path class="marca" d="${barraCima(x, y(d.sessoes), bw, topo + alt - y(d.sessoes), 3)}" fill="${COR_REC}"><title>${dt}: ${n(d.sessoes)} visitas, ${n(d.paginas)} páginas vistas</title></path>`;
    const rotulo = dias === 7 || (dias === 30 && i % 5 === 0) || (dias === 90 && i % 15 === 0) || i === pd.length - 1;
    if (rotulo) g += `<text x="${esq + i * passo + passo / 2}" y="${topo + alt + 14}" text-anchor="middle" ${txt}>${dt}</text>`;
  });
  const sessoes = m.sessoes || 0;
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Acessos ao site</h1>
    <p class="sub">Registro próprio do site e do app, anônimo: sem IP e sem nome. Quem está logado aparece só na contagem de "pessoas logadas". As visitas do Admin não entram.</p>
    <div class="acoes ac-periodo">${[7, 30, 90].map((d) => `<a class="btn mini${d === dias ? '' : ' sec'}" href="#/painel/acessos?dias=${d}">${d} dias</a>`).join('')}</div>
    <div class="caixa"><h2>Resumo dos últimos ${dias} dias</h2><div class="stats ac-stats">
      ${cartao(n(m.agora), 'No site agora', 'últimos 5 minutos')}${cartao(n(m.hoje), 'Visitas hoje')}${cartao(n(sessoes), 'Visitas no período')}
      ${cartao(n(m.paginas_vistas), 'Páginas vistas', `${String(m.paginas_por_sessao || 0).replace('.', ',')} por visita`)}${cartao(n(m.logados), 'Pessoas logadas que visitaram')}${cartao(n(m.cadastros), 'Contas criadas')}
      ${cartao(n(m.planos?.visitas), 'Visitas em Planos', `${n(m.planos?.logados)} logadas`)}${cartao(n(m.app), 'Visitas pelo app instalado', pct(m.app, sessoes))}</div></div>
    ${fu ? `<div class="ac-grade ac-funis">${[['jogador', 'Funil do jogador'], ['dono', 'Funil do dono de campo']].map(([k, t]) => { const l = fu[k] || [], topo = Math.max(1, ...l.map((e) => e.n)); return `<div class="caixa"><h2>${t}</h2><ol class="funil">${l.map((e, i) => `<li><div class="funil-txt"><span>${esc(e.etapa)}</span><b>${n(e.n)}</b>${i && l[0].n ? `<em>${pct(e.n, l[0].n)} de quem ${k === 'jogador' ? 'visitou o site' : 'abriu Planos'}</em>` : ''}</div><div class="funil-barra"><i style="width:${Math.max(e.n ? 3 : 0, Math.round(e.n / topo * 100))}%"></i></div></li>`).join('')}</ol></div>`; }).join('')}</div>` : ''}
    <div class="caixa"><h2>Visitas por dia</h2>${sessoes ? `<div class="grafico"><svg role="img" aria-label="Visitas por dia" viewBox="0 0 ${larg} ${topo + alt + 20}" width="${larg}" height="${topo + alt + 20}">${g}</svg></div>` : '<p class="vazio">Ainda não há visitas registradas no período.</p>'}</div>
    <div class="ac-grade">
      <div class="caixa"><h2>Páginas mais vistas</h2>${tabela(['Página', 'Vistas', 'Visitas'], (m.paginas || []).map((p) => [`${esc(NOME_PAGINA[p.pagina] || p.pagina)}${NOME_PAGINA[p.pagina] ? `<span class="vazio ac-end">${esc(p.pagina)}</span>` : ''}`, n(p.vistas), n(p.pessoas)]), 'Nada registrado ainda.')}</div>
      <div class="caixa"><h2>De onde vieram</h2>${tabela(['Origem', 'Visitas', '%'], (m.origens || []).map((o) => [esc(NOME_ORIGEM[o.origem] || o.origem), n(o.sessoes), pct(o.sessoes, sessoes)]), 'Nada registrado ainda.')}
        <p class="vazio">Para saber qual post ou anúncio trouxe a visita, use links com ?utm_source=instagram&amp;utm_campaign=nome-da-campanha.</p></div>
      <div class="caixa"><h2>Campanhas (utm_campaign)</h2>${tabela(['Campanha', 'Visitas'], (m.campanhas || []).map((c) => [esc(c.campanha), n(c.sessoes)]), 'Nenhum link de campanha usado no período.')}</div>
      <div class="caixa"><h2>Aparelho</h2>${tabela(['Aparelho', 'Visitas', '%'], (m.dispositivos || []).map((d) => [esc({ celular: 'Celular', computador: 'Computador', tablet: 'Tablet' }[d.dispositivo] || 'Outro'), n(d.sessoes), pct(d.sessoes, sessoes)]), 'Nada registrado ainda.')}</div>
      <div class="caixa"><h2>Cidades (aproximadas)</h2>${tabela(['Cidade', 'Visitas'], (m.cidades || []).map((c) => [esc([c.cidade, c.uf].filter(Boolean).join(' - ')), n(c.sessoes)]), 'Nada registrado ainda.')}
        <p class="vazio">Estimada pela rede de internet de quem visita: pode mostrar a cidade da operadora.</p></div>
    </div>`;
}

/* ---------------- Interessados em ser dono de campo ---------------- */
const SIT_INT = { novo: 'Novo', contatado: 'Contatado', negociando: 'Negociando', cliente: 'Virou cliente', perdido: 'Não quis' };
let abaInt = 'formulario';
const linkWhatsInt = (fone, nome) => {
  let d = String(fone || '').replace(/\D/g, ''); if (!d) return '';
  if (d.length <= 11) d = '55' + d;
  const txt = `Olá${nome ? ', ' + String(nome).split(' ')[0] : ''}! Aqui é da Airsoft Base Brasil. Vi que você se interessou em ter o seu campo na plataforma. Posso te mostrar como funciona?`;
  return `https://wa.me/${d}?text=${encodeURIComponent(txt)}`;
};
const quandoCurto = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
async function interessadosAdmin() {
  if (!ehAdmin()) return negado('Apenas o Admin Master vê os interessados.');
  const m = await q(sb.rpc('admin_interessados', { p_dias: 180 }));
  const listas = { formulario: m.formulario || [], assinaturas: m.assinaturas || [], visitas: m.visitas || [] };
  const fone = (f) => { const d = String(f || '').replace(/\D/g, ''); return d.length >= 10 ? `(${d.slice(-11, -9) || d.slice(0, 2)}) ${d.slice(-9, -4)}-${d.slice(-4)}` : esc(f || ''); };
  const cartaoInt = (x, chave) => {
    const wa = linkWhatsInt(x.whatsapp, x.nome);
    const det = chave === 'formulario' ? [x.campo_nome && `Campo: ${esc(x.campo_nome)}`, x.jogos_mes && esc(x.jogos_mes), [x.cidade, x.uf].filter(Boolean).map(esc).join(' - '), x.origem && `Veio de: ${esc(NOME_ORIGEM[x.origem] || x.origem)}`]
      : chave === 'assinaturas' ? [`Plano ${esc(x.plano)} · ${x.ciclo === 'anual' ? 'anual' : x.ciclo === 'unico' ? 'pagamento único' : 'mensal'} · ${brl(x.valor_centavos)}`, x.forma && `Escolheu ${esc(x.ciclo === 'unico' ? ({ pix: 'Pix', cartao: 'cartão de crédito', boleto: 'boleto' }[x.forma] || x.forma) : (ROT_FORMA?.[x.forma] || x.forma))}`]
      : [`Abriu Planos ${x.vezes} ${x.vezes > 1 ? 'vezes' : 'vez'}`, [x.cidade, x.uf].filter(Boolean).map(esc).join(' - ')];
    return `<article class="int-cartao sit-${x.status}" data-int='${esc(JSON.stringify({ id: x.id || null, a: x.assinatura_id || null, u: chave === 'visitas' ? x.user_id : null }))}'>
      <div class="int-topo"><b>${esc(x.nome || 'Sem nome')}</b><span class="chip">${SIT_INT[x.status] || 'Novo'}</span></div>
      <p class="int-quando">${quandoCurto(chave === 'visitas' ? x.ultima : x.criado_em)}${x.contatado_em ? ` · contato em ${quandoCurto(x.contatado_em)}` : ''}</p>
      <p class="int-det">${det.filter(Boolean).join('<br>')}</p>
      ${x.mensagem ? `<p class="int-msg">“${esc(x.mensagem)}”</p>` : ''}
      <p class="int-contato">${x.whatsapp ? fone(x.whatsapp) : 'Sem telefone'}${x.email ? ` · ${esc(x.email)}` : ''}</p>
      <div class="int-acoes">${wa ? `<a class="btn mini" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${x.email ? `<a class="btn sec mini" href="mailto:${esc(x.email)}">E-mail</a>` : ''}
        <select class="int-sit" aria-label="Situação">${Object.entries(SIT_INT).map(([k, v]) => `<option value="${k}"${k === x.status ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="int-nota"><input class="int-anot" maxlength="1000" placeholder="Anotação (ex.: ligar sexta)" value="${esc(x.anotacao || '')}"><button class="btn sec mini int-salvar" type="button">Salvar</button></div>
    </article>`;
  };
  const abas = [['formulario', 'Pediram contato'], ['assinaturas', 'Começaram a assinar'], ['visitas', 'Visitaram Planos logados']];
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Interessados</h1>
    <p class="sub">Quem quer levar o campo para a plataforma: pediu contato em Planos, começou a assinar e não pagou, ou abriu Planos logado. Últimos 180 dias.</p>
    <div class="stats ac-stats"><div class="stat"><b>${m.resumo?.novos || 0}</b><span>Pedidos sem contato</span></div><div class="stat"><b>${listas.assinaturas.length}</b><span>Assinaturas não pagas</span></div>
      <div class="stat"><b>${listas.visitas.length}</b><span>Visitaram Planos logados</span></div><div class="stat"><b>${m.resumo?.clientes || 0}</b><span>Viraram clientes</span></div></div>
    <div class="acoes ac-periodo int-abas">${abas.map(([k, r]) => `<button type="button" class="btn mini${k === abaInt ? '' : ' sec'}" data-aba-int="${k}">${r} (${listas[k].length})</button>`).join('')}</div>
    <div class="int-grade">${listas[abaInt].length ? listas[abaInt].map((x) => cartaoInt(x, abaInt)).join('') : `<p class="vazio">${{ formulario: 'Ninguém pediu contato ainda. O formulário fica no fim da página Planos.', assinaturas: 'Nenhuma assinatura parada no pagamento.', visitas: 'Nenhum jogador logado abriu Planos sem assinar.' }[abaInt]}</p>`}</div>`;
  $$('[data-aba-int]').forEach((b) => b.addEventListener('click', () => { abaInt = b.dataset.abaInt; interessadosAdmin(); }));
  $$('.int-cartao').forEach((c) => {
    const salvar = async () => {
      const k = JSON.parse(c.dataset.int);
      try {
        const id = await q(sb.rpc('admin_interessado_salvar', { p_id: k.id, p_assinatura: k.a, p_user: k.u, p_status: $('.int-sit', c).value, p_anotacao: $('.int-anot', c).value }));
        k.id = id; c.dataset.int = JSON.stringify(k);
        c.className = 'int-cartao sit-' + $('.int-sit', c).value; $('.chip', c).textContent = SIT_INT[$('.int-sit', c).value];
        aviso('Salvo.');
      } catch (e) { falha(e); }
    };
    $('.int-sit', c).addEventListener('change', salvar);
    $('.int-salvar', c).addEventListener('click', salvar);
  });
}

/* ---------------- Testes grátis (contas de Comando nos 7 dias) ---------------- */
let abaTeste = 'em_teste';
async function testesAdmin() {
  if (!ehAdmin()) return negado('Apenas o Admin Master vê os testes grátis.');
  const lista = await q(sb.rpc('admin_testes_gratis'));
  const grupos = { em_teste: lista.filter((x) => x.situacao === 'em_teste'), terminou: lista.filter((x) => x.situacao === 'terminou'), cliente: lista.filter((x) => x.situacao === 'cliente') };
  const fone = (f) => { const d = String(f || '').replace(/\D/g, ''); return d.length >= 10 ? `(${d.slice(-11, -9)}) ${d.slice(-9, -4)}-${d.slice(-4)}` : esc(f || ''); };
  const wa = (x) => { let d = String(x.whatsapp || '').replace(/\D/g, ''); if (!d) return ''; if (d.length <= 11) d = '55' + d;
    const txt = x.situacao === 'terminou' ? `Olá, ${String(x.titular || '').split(' ')[0]}! Aqui é da Airsoft Base Brasil. Vi que o teste grátis do ${x.nome} terminou. Posso te ajudar a escolher o plano?`
      : `Olá, ${String(x.titular || '').split(' ')[0]}! Aqui é da Airsoft Base Brasil. Vi que você começou o teste grátis do ${x.nome}. Posso te ajudar a configurar o campo?`;
    return `https://wa.me/${d}?text=${encodeURIComponent(txt)}`; };
  const passo = (ok, t) => `<span class="ts-passo${ok ? ' ok' : ''}">${ok ? '✓' : '·'} ${t}</span>`;
  const cartao = (x) => `<article class="int-cartao sit-${x.crm_status}" data-teste="${x.id}">
    <div class="int-topo"><b>${esc(x.nome)}</b><span class="chip${x.situacao === 'terminou' ? ' alerta' : x.situacao === 'cliente' ? ' ok' : ''}">${x.situacao === 'em_teste' ? (x.dias === 0 ? 'Último dia' : `Faltam ${x.dias + 1} dias`) : x.situacao === 'terminou' ? 'Teste terminou' : 'Plano ' + esc(({ cabo: 'Cabo', sargento: 'Sargento', capitao: 'Capitão' })[x.plano] || x.plano)}</span></div>
    <p class="int-quando">Começou ${quandoCurto(x.inicio)} · até ${String(x.ate || '').split('-').reverse().join('/')}${x.ultimo_acesso ? ` · último acesso ${quandoCurto(x.ultimo_acesso)}` : ''}</p>
    <p class="int-det">${esc(x.titular || '')}${x.cidade ? ` · ${esc([x.cidade, x.uf].filter(Boolean).join(' - '))}` : ''}</p>
    <div class="ts-passos">${passo(x.campos > 0, 'Campo cadastrado')}${passo(x.jogos > 0, `${x.jogos} jogo${x.jogos === 1 ? '' : 's'}`)}${passo(x.equipe > 1, `${x.equipe} na equipe`)}${passo(x.ingressos > 0, `${x.ingressos} ingresso${x.ingressos === 1 ? '' : 's'} pago${x.ingressos === 1 ? '' : 's'}`)}</div>
    <p class="int-contato">${fone(x.whatsapp)}${x.email ? ` · ${esc(x.email)}` : ''}</p>
    <div class="int-acoes">${wa(x) ? `<a class="btn mini" href="${wa(x)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      <select class="int-sit" aria-label="Situação">${Object.entries(SIT_INT).map(([k, v]) => `<option value="${k}"${k === x.crm_status ? ' selected' : ''}>${v}</option>`).join('')}</select>
      ${x.situacao !== 'cliente' ? '<select class="ts-dias" aria-label="Dar mais dias"><option value="0">Mais dias…</option><option value="3">+3 dias</option><option value="7">+7 dias</option></select>' : ''}</div>
    <div class="int-nota"><input class="int-anot" maxlength="1000" placeholder="Anotação (ex.: ligar sexta)" value="${esc(x.crm_anotacao || '')}"><button class="btn sec mini int-salvar" type="button">Salvar</button></div></article>`;
  const abas = [['em_teste', 'Em teste'], ['terminou', 'Terminaram sem pagar'], ['cliente', 'Viraram clientes']];
  app.innerHTML = `<a class="voltar" href="#/painel">← Painel</a><h1>Testes grátis</h1>
    <p class="sub">Contas de Comando nos 7 dias grátis. Veja o que cada dono já fez e chame no WhatsApp para ajudar e fechar o plano.</p>
    <div class="stats ac-stats"><div class="stat"><b>${grupos.em_teste.length}</b><span>Em teste agora</span></div><div class="stat"><b>${grupos.terminou.length}</b><span>Terminaram sem pagar</span></div>
      <div class="stat"><b>${grupos.cliente.length}</b><span>Viraram clientes</span></div><div class="stat"><b>${lista.length ? Math.round(grupos.cliente.length / lista.length * 100) : 0}%</b><span>Conversão</span></div></div>
    <div class="acoes ac-periodo int-abas">${abas.map(([k, r]) => `<button type="button" class="btn mini${k === abaTeste ? '' : ' sec'}" data-aba-teste="${k}">${r} (${grupos[k].length})</button>`).join('')}</div>
    <div class="int-grade">${grupos[abaTeste].length ? grupos[abaTeste].map(cartao).join('') : '<p class="vazio">Nenhuma conta aqui por enquanto.</p>'}</div>`;
  $$('[data-aba-teste]').forEach((b) => b.addEventListener('click', () => { abaTeste = b.dataset.abaTeste; testesAdmin(); }));
  $$('[data-teste]').forEach((c) => {
    const salvar = async () => {
      const dias = +($('.ts-dias', c)?.value || 0);
      try { await q(sb.rpc('admin_teste_salvar', { p_org: c.dataset.teste, p_status: $('.int-sit', c).value, p_anotacao: $('.int-anot', c).value, p_mais_dias: dias }));
        aviso(dias ? `Teste estendido em ${dias} dias.` : 'Salvo.'); if (dias) testesAdmin(); } catch (e) { falha(e); }
    };
    $('.int-sit', c).addEventListener('change', salvar); $('.int-salvar', c).addEventListener('click', salvar); $('.ts-dias', c)?.addEventListener('change', salvar);
  });
}
