// Cloudflare Pages Function. Páginas indexáveis: /evento/<id>, /campo/<id>, /operador/<nickname>, /unidade/<id>, /sitemap.xml e /robots.txt.
// As rotas em que ela roda estão em _routes.json; o resto do site é servido direto, sem passar por aqui.
// Entrega o mesmo site, mas já com título, descrição, dados estruturados e um resumo em HTML para buscadores e pré-visualizações de link.
const OFICIAL = { SB: 'https://cfofwpyaeotdecbractt.supabase.co', KEY: 'sb_publishable_7olMdbsGSBSAIsUQtuCh0A_gulMQ6H1' };
const TESTE = { SB: 'https://oqtxyetuuptpgdmkhemk.supabase.co', KEY: 'sb_publishable_lI9sP0L47P_y-2lz1ApxAQ_5suYibpk' };
let SB = OFICIAL.SB, KEY = OFICIAL.KEY;
// Mesmos cabeçalhos de segurança do arquivo _headers (que não vale para respostas geradas aqui)
const SEGURANCA = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=()', 'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy': "default-src 'self'; script-src 'self' https://www.googletagmanager.com https://connect.facebook.net https://analytics.tiktok.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://*.google-analytics.com https://www.googletagmanager.com https://www.google.com https://www.google.com.br https://googleads.g.doubleclick.net https://www.facebook.com https://analytics.tiktok.com https://cfofwpyaeotdecbractt.supabase.co https://oqtxyetuuptpgdmkhemk.supabase.co https://images.unsplash.com; connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.google.com https://googleads.g.doubleclick.net https://www.facebook.com https://connect.facebook.net https://analytics.tiktok.com https://*.tiktokw.us https://*.tiktok.com https://cfofwpyaeotdecbractt.supabase.co https://oqtxyetuuptpgdmkhemk.supabase.co wss://cfofwpyaeotdecbractt.supabase.co wss://oqtxyetuuptpgdmkhemk.supabase.co; media-src 'self' blob:; worker-src 'self' blob:; manifest-src 'self'; frame-src https://www.googletagmanager.com https://td.doubleclick.net; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (caminho, corpo) => {
  try {
    const r = await fetch(`${SB}/rest/v1/${caminho}`, { method: corpo ? 'POST' : 'GET', body: corpo ? JSON.stringify(corpo) : undefined,
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' } });
    return r.ok ? await r.json() : null;
  } catch { return null; }
};
const midia = (p) => `${SB}/storage/v1/object/public/midia/${p}`;
const quando = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'full', timeStyle: 'short' });
const local = (cidade, uf) => [cidade, uf && !(cidade || '').includes(uf) ? uf : ''].filter(Boolean).join(' - ');
const curto = (t, n = 160) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

async function dados(tipo, chave, origem) {
  if (tipo === 'evento' && ID.test(chave)) {
    const e = (await api(`vitrine_eventos?id=eq.${chave}&status=in.(publicado,encerrado)&select=*`))?.[0];
    if (!e) return null;
    const onde = [e.campo_nome, local(e.campo_cidade, e.campo_uf)].filter(Boolean).join(', ');
    return { titulo: `${e.titulo} · ${e.campo_nome}`, descricao: curto(`${e.modalidade} em ${onde}, ${quando(e.data_inicio)}. ${e.descricao || ''}`),
      imagem: e.banner_path || e.campo_banner_path ? midia(e.banner_path || e.campo_banner_path) : null,
      corpo: `<h1>${esc(e.titulo)}</h1><p>${esc(e.modalidade)} · ${esc(onde)}</p><p>${esc(quando(e.data_inicio))}</p><p>${esc(e.descricao || '')}</p><p><a href="/campo/${e.campo_id}">${esc(e.campo_nome)}</a></p>`,
      ld: { '@context': 'https://schema.org', '@type': 'SportsEvent', name: e.titulo, startDate: e.data_inicio, ...(e.data_fim ? { endDate: e.data_fim } : {}),
        eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', description: curto(e.descricao, 300) || undefined,
        location: { '@type': 'Place', name: e.campo_nome, address: { '@type': 'PostalAddress', streetAddress: e.campo_endereco || undefined, addressLocality: e.campo_cidade || undefined, addressRegion: e.campo_uf || undefined, addressCountry: 'BR' } },
        offers: { '@type': 'Offer', price: (e.preco_centavos / 100).toFixed(2), priceCurrency: 'BRL', url: `${origem}/evento/${e.id}`,
          availability: e.status === 'publicado' && e.vagas_restantes > 0 ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut' } } };
  }
  if (tipo === 'campo' && ID.test(chave)) {
    const c = (await api(`campos?id=eq.${chave}&ativo=eq.true&select=id,nome,descricao,endereco,cidade,uf,modalidades,banner_path,latitude,longitude`))?.[0];
    if (!c) return null;
    return { titulo: `${c.nome} · campo de airsoft${local(c.cidade, c.uf) ? ' em ' + local(c.cidade, c.uf) : ''}`, descricao: curto(c.descricao || `Eventos de airsoft no campo ${c.nome}.`),
      imagem: c.banner_path ? midia(c.banner_path) : null,
      corpo: `<h1>${esc(c.nome)}</h1><p>${esc(local(c.cidade, c.uf))}</p><p>${esc(c.descricao || '')}</p>${c.modalidades ? `<p>Modalidades: ${esc(c.modalidades)}</p>` : ''}`,
      ld: { '@context': 'https://schema.org', '@type': 'SportsActivityLocation', name: c.nome, description: curto(c.descricao, 300) || undefined, url: `${origem}/campo/${c.id}`,
        address: { '@type': 'PostalAddress', streetAddress: c.endereco || undefined, addressLocality: c.cidade || undefined, addressRegion: c.uf || undefined, addressCountry: 'BR' },
        ...(c.latitude != null && c.longitude != null ? { geo: { '@type': 'GeoCoordinates', latitude: c.latitude, longitude: c.longitude } } : {}) } };
  }
  if (tipo === 'unidade' && ID.test(chave)) {
    const u = await api('rpc/equipe_detalhe', { p_equipe: chave });
    if (!u) return null;
    return { titulo: `${u.nome} [${u.sigla}] · unidade de airsoft`, descricao: curto(u.descricao || `Unidade ${u.nome} no Airsoft Base Brasil.`), imagem: u.banner_path ? midia(u.banner_path) : u.brasao_path ? midia(u.brasao_path) : null,
      corpo: `<h1>${esc(u.nome)} [${esc(u.sigla)}]</h1><p>${esc(local(u.cidade, u.uf))}</p><p>${esc(u.descricao || '')}</p>`, ld: null };
  }
  if (tipo === 'operador' && /^[A-Za-z0-9_.-]{3,20}$/.test(chave)) {
    const o = await api('rpc/perfil_publico', { p_nickname: chave });
    if (!o) return null;
    return { titulo: `${o.nickname} · operador no Airsoft Base Brasil`, descricao: curto(o.bio || `Perfil público do operador ${o.nickname} no Airsoft Base Brasil.`),
      imagem: o.avatar_path ? midia(o.avatar_path) : null, corpo: `<h1>${esc(o.nickname)}</h1>${o.classe ? `<p>${esc(o.classe)}</p>` : ''}<p>${esc(o.bio || '')}</p>`, ld: null };
  }
  return null;
}

async function sitemap(origem) {
  const [campos, eventos, nicks, unidades] = await Promise.all([api('campos?ativo=eq.true&select=id'), api('vitrine_eventos?status=in.(publicado,encerrado)&select=id'), api('rpc/nicknames_publicos', {}), api('rpc/equipes_publicas', {})]);
  const urls = [`${origem}/`, ...(campos || []).map((c) => `${origem}/campo/${c.id}`), ...(eventos || []).map((e) => `${origem}/evento/${e.id}`), ...(nicks || []).map((n) => `${origem}/operador/${encodeURIComponent(n)}`), ...(unidades || []).map((u) => `${origem}/unidade/${u}`)];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${esc(u)}</loc></url>`).join('\n')}\n</urlset>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=900' } });
}

export async function onRequest(context) {
  ({ SB, KEY } = /^teste\./.test(new URL(context.request.url).hostname) ? TESTE : OFICIAL);
  const url = new URL(context.request.url);
  if (url.pathname === '/sitemap.xml') return sitemap(url.origin);
  if (url.pathname === '/robots.txt') return new Response(`User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /equipe/\nSitemap: ${url.origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  if (!['evento', 'campo', 'operador', 'unidade'].includes(url.pathname.split('/')[1])) return context.next();
  const [, tipo, bruto, resto] = url.pathname.split('/');
  if (!bruto || (resto !== undefined && resto !== '')) return context.next();
  let chave = bruto || '';
  try { chave = decodeURIComponent(chave); } catch { /* mantém */ }
  const base = await context.env.ASSETS.fetch(new URL('/', url.origin));
  if (!base.ok) return context.next();
  let html = await base.text();
  const d = await dados(tipo, chave, url.origin);
  const rota = `/${tipo}/${encodeURIComponent(chave)}`;
  const canonica = `${url.origin}${rota}`;
  const titulo = d ? d.titulo : 'Página não encontrada · Airsoft Base Brasil';
  const descricao = d ? d.descricao : 'Esta página não existe ou não é pública.';
  const imagem = d?.imagem || `${url.origin}/assets/logo.png`;
  const cabeca = `<base href="/">\n<title>${esc(titulo)}</title>\n<meta name="description" content="${esc(descricao)}">\n${d ? `<link rel="canonical" href="${esc(canonica)}">` : '<meta name="robots" content="noindex">'}
<meta property="og:type" content="website"><meta property="og:site_name" content="Airsoft Base Brasil"><meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${esc(canonica)}"><meta property="og:image" content="${esc(imagem)}"><meta name="twitter:card" content="${d?.imagem ? 'summary_large_image' : 'summary'}">
${d?.ld ? `<script type="application/ld+json">${JSON.stringify(d.ld).replace(/</g, '\\u003c')}</script>` : ''}
<meta name="rota-inicial" content="${esc(rota)}">`;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, '').replace(/<meta name="description"[^>]*>/i, '').replace(/<head>/i, `<head>\n${cabeca}`);
  if (d) html = html.replace(/(<main[^>]*id="app"[^>]*>)/i, `$1<div class="caixa">${d.corpo}</div>`);
  return new Response(html, { status: d ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', ...SEGURANCA } });
}
