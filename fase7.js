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
