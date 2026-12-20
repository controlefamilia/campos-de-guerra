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
  const m = await q(sb.rpc('admin_acessos', { p_dias: dias }));
  const n = (v) => Number(v || 0).toLocaleString('pt-BR');
  const cartao = (v, rot, nota = '') => `<div class="stat"><b>${v}</b><span>${rot}</span>${nota ? `<span class="vazio">${nota}</span>` : ''}</div>`;
  const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '0%');
  const tabela = (cab, linhas, vazio) => linhas.length ? `<div class="tabela-box"><table><thead><tr>${cab.map((c, i) => `<th${i ? ' class="num"' : ''}>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="vazio">${vazio}</p>`;
  // Gráfico de visitas por dia
  const pd = m.por_dia || [], teto = tetoBonito(Math.max(1, ...pd.map((d) => d.sessoes))), esq = 34, passo = dias > 30 ? 8 : dias > 7 ? 18 : 44, bw = Math.max(4, passo - 4), alt = 110, topo = 10;
  const larg = esq + pd.length * passo + 8, y = (v) => topo + alt - (v / teto) * alt, txt = 'font-family="Montserrat, sans-serif" font-size="10" fill="#A09D90"';
  let g = '';
  [0, 0.5, 1].forEach((f) => { const yy = y(teto * f); g += `<line x1="${esq}" x2="${larg - 4}" y1="${yy}" y2="${yy}" stroke="#2D3127"/><text x="${esq - 6}" y="${yy + 3}" text-anchor="end" ${txt}>${n(teto * f)}</text>`; });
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
    <div class="caixa"><h2>Resumo dos últimos ${dias} dias</h2><div class="stats">
      ${cartao(n(m.agora), 'No site agora', 'últimos 5 minutos')}${cartao(n(m.hoje), 'Visitas hoje')}${cartao(n(sessoes), 'Visitas', 'cada aba aberta conta uma')}
      ${cartao(n(m.paginas_vistas), 'Páginas vistas', `${String(m.paginas_por_sessao || 0).replace('.', ',')} por visita`)}${cartao(n(m.logados), 'Pessoas logadas que visitaram')}${cartao(n(m.cadastros), 'Contas criadas', `${pct(m.cadastros, sessoes)} das visitas`)}
      ${cartao(n(m.planos?.visitas), 'Visitas em Planos', `${n(m.planos?.logados)} logadas: possíveis donos de campo`)}${cartao(n(m.app), 'Visitas pelo app instalado', pct(m.app, sessoes))}</div></div>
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
