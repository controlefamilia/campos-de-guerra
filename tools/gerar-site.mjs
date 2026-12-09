// Monta a pasta _site para o GitHub Pages: copia o site e gera uma página pronta (com título, descrição e resumo)
// para cada evento, campo, operador público e unidade pública, além de sitemap.xml, robots.txt e 404.html.
import fs from 'node:fs';
import path from 'node:path';
import { dados, api, esc } from './seo.mjs';

const BASE = (process.env.SITE_BASE || 'http://localhost/').replace(/\/*$/, '/');
const CAMINHO = new URL(BASE).pathname;
const ORIGEM = BASE.replace(/\/$/, '');
const FORA = new Set(['.git', '.github', '_site', 'tools', 'supabase', 'docs', 'netlify', 'node_modules']);
const SAIDA = '_site';

fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA);
for (const nome of fs.readdirSync('.')) if (!FORA.has(nome)) fs.cpSync(nome, path.join(SAIDA, nome), { recursive: true });
fs.writeFileSync(path.join(SAIDA, '.nojekyll'), '');

const index = fs.readFileSync('index.html', 'utf8');
function montar(cabeca, corpo) {
  let html = index.replace(/<title>[\s\S]*?<\/title>/i, '').replace(/<meta name="description"[^>]*>/i, '').replace(/<head>/i, `<head>\n<base href="${CAMINHO}">\n${cabeca}`);
  if (corpo) html = html.replace(/(<main[^>]*id="app"[^>]*>)/i, `$1<div class="caixa">${corpo}</div>`);
  return html;
}
function pagina(rota, d) {
  const canonica = `${BASE}${rota.slice(1)}/`;
  const imagem = d.imagem || `${BASE}assets/logo.png`;
  return montar(`<title>${esc(d.titulo)}</title>\n<meta name="description" content="${esc(d.descricao)}">\n<link rel="canonical" href="${esc(canonica)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Campo de Batalha"><meta property="og:title" content="${esc(d.titulo)}"><meta property="og:description" content="${esc(d.descricao)}">
<meta property="og:url" content="${esc(canonica)}"><meta property="og:image" content="${esc(imagem)}"><meta name="twitter:card" content="${d.imagem ? 'summary_large_image' : 'summary'}">
${d.ld ? `<script type="application/ld+json">${JSON.stringify(d.ld).replace(/</g, '\\u003c')}</script>` : ''}
<script>window.ROTA_INICIAL=${JSON.stringify(rota).replace(/</g, '\\u003c')};</script>`, d.corpo);
}

const [campos, eventos, nicks, unidades] = await Promise.all([
  api('campos?ativo=eq.true&select=id'), api('vitrine_eventos?status=in.(publicado,encerrado)&select=id'), api('rpc/nicknames_publicos', {}), api('rpc/equipes_publicas', {}),
]);
if (!campos || !eventos) { console.error('Não foi possível ler os dados do Supabase. Publicação cancelada para não apagar as páginas existentes.'); process.exit(1); }
const itens = [...campos.map((c) => ['campo', c.id]), ...eventos.map((e) => ['evento', e.id]), ...(nicks || []).map((n) => ['operador', n]), ...(unidades || []).map((u) => ['unidade', u])];
const urls = [BASE];
let feitas = 0;
for (const [tipo, chave] of itens) {
  const d = await dados(tipo, chave, ORIGEM);
  if (!d) continue;
  const pasta = path.join(SAIDA, tipo, chave);
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'index.html'), pagina(`/${tipo}/${chave}`, d));
  urls.push(`${BASE}${tipo}/${encodeURIComponent(chave)}/`);
  feitas++;
}
fs.writeFileSync(path.join(SAIDA, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${esc(u)}</loc></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(path.join(SAIDA, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: ${CAMINHO}admin/\nDisallow: ${CAMINHO}equipe/\nSitemap: ${BASE}sitemap.xml\n`);
// Endereço ainda sem página gerada (evento criado há pouco): abre o site e leva direto para a tela certa
fs.writeFileSync(path.join(SAIDA, '404.html'), montar(`<title>Campo de Batalha</title>\n<meta name="robots" content="noindex">
<script>(function(){var b=${JSON.stringify(CAMINHO)},p=location.pathname;if(p.indexOf(b)===0){var r='/'+p.slice(b.length).replace(/\\/+$/,'');if(/^\\/(evento|campo|operador|unidade)\\/[^/]+$/.test(r))window.ROTA_INICIAL=decodeURIComponent(r);}})();</script>`, ''));
console.log(`Site montado em ${SAIDA}: ${feitas} páginas indexáveis, base ${BASE}`);
