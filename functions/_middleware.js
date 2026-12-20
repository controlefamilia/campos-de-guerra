// Cloudflare Pages Function. Páginas indexáveis: /, /campos, /eventos, /airsoft/<uf>[/<cidade>], /evento/<id>, /campo/<id>, /operador/<nickname>, /unidade/<id>, /sitemap.xml e /robots.txt.
// As rotas em que ela roda estão em _routes.json; o resto do site é servido direto, sem passar por aqui.
// Entrega o mesmo site, mas já com título, descrição, dados estruturados e um resumo em HTML para buscadores e pré-visualizações de link.
const OFICIAL = { SB: 'https://cfofwpyaeotdecbractt.supabase.co', KEY: 'sb_publishable_7olMdbsGSBSAIsUQtuCh0A_gulMQ6H1' };
const TESTE = { SB: 'https://oqtxyetuuptpgdmkhemk.supabase.co', KEY: 'sb_publishable_lI9sP0L47P_y-2lz1ApxAQ_5suYibpk' };
let SB = OFICIAL.SB, KEY = OFICIAL.KEY;
// Mesmos cabeçalhos de segurança do arquivo _headers (que não vale para respostas geradas aqui)
const SEGURANCA = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=(self), payment=()', 'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy': "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com https://www.googletagmanager.com https://connect.facebook.net https://analytics.tiktok.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://cloudflareinsights.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://www.google.com https://*.doubleclick.net https://www.facebook.com https://connect.facebook.net https://analytics.tiktok.com https://*.tiktokw.us https://*.tiktok.com https://cfofwpyaeotdecbractt.supabase.co https://oqtxyetuuptpgdmkhemk.supabase.co wss://cfofwpyaeotdecbractt.supabase.co wss://oqtxyetuuptpgdmkhemk.supabase.co; media-src 'self' blob:; worker-src 'self' blob:; manifest-src 'self'; frame-src https://www.googletagmanager.com https://td.doubleclick.net; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (caminho, corpo) => {
  try {
    const r = await fetch(`${SB}/rest/v1/${caminho}`, { method: corpo ? 'POST' : 'GET', body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(2500),
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' } });
    return r.ok ? await r.json() : null;
  } catch { return null; }
};
const midia = (p) => `${SB}/storage/v1/object/public/midia/${p}`;
const quando = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'full', timeStyle: 'short' });
const local = (cidade, uf) => [cidade, uf && !(cidade || '').includes(uf) ? uf : ''].filter(Boolean).join(' - ');
const slug = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const semUf = (c) => String(c || '').replace(/\s*-\s*[A-Z]{2}$/, '');
const linkCidade = (cidade, uf) => (cidade && uf ? `/airsoft/${uf.toLowerCase()}/${slug(semUf(cidade))}` : '');
const NOME_UF = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };
const diaCurto = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const listaEventos = (evs) => (evs || []).length ? `<ul>${evs.map((e) => `<li><a href="${urlJ(e)}">${esc(e.titulo)}</a> · ${esc(e.campo_nome)}${e.campo_cidade ? ' · ' + esc(local(e.campo_cidade, e.campo_uf)) : ''} · ${esc(diaCurto(e.data_inicio))}</li>`).join('')}</ul>` : '<p>Nenhum jogo marcado no momento.</p>';
const listaCampos = (cs) => (cs || []).length ? `<ul>${cs.map((c) => `<li><a href="${urlC(c)}">${esc(c.nome)}</a>${c.cidade ? ` · <a href="${linkCidade(c.cidade, c.uf)}">${esc(local(c.cidade, c.uf))}</a>` : ''}</li>`).join('')}</ul>` : '<p>Nenhum campo cadastrado ainda.</p>';
const agoraIso = () => new Date().toISOString();
// Endereços com nome: /nome-do-campo e /nome-do-campo/nome-do-jogo (sem código); sem nome ainda, o endereço antigo
const urlC = (c) => (c.slug ? `/${c.slug}` : `/campo/${c.id}`);
const urlJ = (e) => (e.slug && e.campo_slug ? `/${e.campo_slug}/${e.slug}` : `/evento/${e.id}`);
const SLUG = /^[a-z0-9-]{1,80}$/;
// Palavras que são páginas do site (não são nome de campo)
const RESERVADAS = new Set(['aar','airsoft','alugar','alugueis','app','assinar','ativar','avisos','beneficios','cadastro','calculadora','campo','campos','cancelamento','carteira','teste-gratis','testes',
  'comparar','convite','dependentes','em-jogo','entrar','evento','eventos','guia','hall','ingressos','lojas','loja','meus-times','minha-loja','minha-unidade',
  'operador','operadores','pagar','painel','planos','privacidade','recuperar','resultado','seguranca','senha','termos','unidade','unidades','uso',
  'equipe','admin','assets','vendor','functions','jogo','jogos','s','api','transmissao','tv','missao','vitrine','teste','index.html']);
const curto = (t, n = 160) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

async function dados(tipo, chave, origem) {
  if (tipo === 'evento' && (ID.test(chave) || /^[a-z0-9-]+\/[a-z0-9-]+$/.test(chave))) {
    const [cs, js] = chave.split('/');
    const e = (await api(ID.test(chave) ? `vitrine_eventos?id=eq.${chave}&status=in.(publicado,encerrado)&select=*`
      : `vitrine_eventos?campo_slug=eq.${cs}&slug=eq.${js}&status=in.(publicado,encerrado)&select=*`))?.[0];
    if (!e) return null;
    const onde = [e.campo_nome, local(e.campo_cidade, e.campo_uf)].filter(Boolean).join(', ');
    return { url: urlJ(e), titulo: `${e.titulo} · ${e.campo_nome}`, descricao: curto(`${e.modalidade} em ${onde}, ${quando(e.data_inicio)}. ${e.descricao || ''}`),
      imagem: e.banner_path || e.campo_banner_path ? midia(e.banner_path || e.campo_banner_path) : null,
      corpo: `<h1>${esc(e.titulo)}</h1><p>${esc(e.modalidade)} · ${esc(onde)}</p><p>${esc(quando(e.data_inicio))}</p><p>${esc(e.descricao || '')}</p><p><a href="${e.campo_slug ? '/' + e.campo_slug : '/campo/' + e.campo_id}">${esc(e.campo_nome)}</a>${linkCidade(e.campo_cidade, e.campo_uf) ? ` · <a href="${linkCidade(e.campo_cidade, e.campo_uf)}">Airsoft em ${esc(local(e.campo_cidade, e.campo_uf))}</a>` : ''}</p>`,
      ld: { '@context': 'https://schema.org', '@type': 'SportsEvent', name: e.titulo, startDate: e.data_inicio, ...(e.data_fim ? { endDate: e.data_fim } : {}),
        eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', description: curto(e.descricao, 300) || undefined,
        location: { '@type': 'Place', name: e.campo_nome, address: { '@type': 'PostalAddress', streetAddress: e.campo_endereco || undefined, addressLocality: e.campo_cidade || undefined, addressRegion: e.campo_uf || undefined, addressCountry: 'BR' } },
        offers: { '@type': 'Offer', price: (e.preco_centavos / 100).toFixed(2), priceCurrency: 'BRL', url: `${origem}${urlJ(e)}`,
          availability: e.status === 'publicado' && e.vagas_restantes > 0 ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut' } } };
  }
  if (tipo === 'campo' && (ID.test(chave) || SLUG.test(chave))) {
    const c0 = ID.test(chave) ? null : (await api(`campos?slug=eq.${chave}&ativo=eq.true&select=id`))?.[0];
    if (!ID.test(chave)) { if (!c0) return null; chave = c0.id; }
    const [cl, evs] = await Promise.all([api(`campos?id=eq.${chave}&ativo=eq.true&select=id,slug,nome,descricao,endereco,cidade,uf,modalidades,banner_path,latitude,longitude`),
      api(`vitrine_eventos?campo_id=eq.${chave}&status=eq.publicado&data_inicio=gte.${agoraIso()}&order=data_inicio&limit=12&select=id,slug,campo_slug,titulo,campo_nome,campo_cidade,campo_uf,data_inicio`)]);
    const c = cl?.[0];
    if (!c) return null;
    return { url: urlC(c), titulo: `${c.nome} · campo de airsoft${local(c.cidade, c.uf) ? ' em ' + local(c.cidade, c.uf) : ''}`, descricao: curto(c.descricao || `Jogos de airsoft no campo ${c.nome}.`),
      imagem: c.banner_path ? midia(c.banner_path) : null,
      corpo: `<h1>${esc(c.nome)}</h1><p>${esc(local(c.cidade, c.uf))}</p><p>${esc(c.descricao || '')}</p>${c.modalidades ? `<p>Modalidades: ${esc(c.modalidades)}</p>` : ''}<h2>Próximos jogos</h2>${listaEventos(evs)}${linkCidade(c.cidade, c.uf) ? `<p><a href="${linkCidade(c.cidade, c.uf)}">Mais airsoft em ${esc(local(c.cidade, c.uf))}</a></p>` : ''}`,
      ld: { '@context': 'https://schema.org', '@type': 'SportsActivityLocation', name: c.nome, description: curto(c.descricao, 300) || undefined, url: `${origem}${urlC(c)}`,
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
  if (tipo === 'inicio' || tipo === 'eventos' || tipo === 'campos') {
    const [evs, cs] = await Promise.all([tipo === 'campos' ? [] : api(`vitrine_eventos?status=eq.publicado&data_inicio=gte.${agoraIso()}&order=data_inicio&limit=${tipo === 'eventos' ? 60 : 12}&select=id,slug,campo_slug,titulo,campo_nome,campo_cidade,campo_uf,data_inicio`),
      tipo === 'eventos' ? [] : api('campos?ativo=eq.true&select=id,slug,nome,cidade,uf&order=nome')]);
    const ufs = [...new Set((cs || []).map((c) => c.uf).filter(Boolean))].sort();
    const porEstado = ufs.length ? `<h2>Airsoft por estado</h2><ul>${ufs.map((u) => `<li><a href="/airsoft/${u.toLowerCase()}">Airsoft em ${esc(NOME_UF[u] || u)}</a></li>`).join('')}</ul>` : '';
    if (tipo === 'inicio') return { titulo: 'Airsoft no Brasil · campos e jogos de airsoft perto de você', descricao: 'Encontre campos de airsoft e jogos perto de você em todo o Brasil: SAR, CQB, Milsim e mais. Garanta a vaga online e entre com QR Code. Guia do iniciante e calculadora de FPS.',
      corpo: `<h1>Airsoft no Brasil: campos e jogos de airsoft</h1><p>Encontre um campo de airsoft perto de você, escolha o jogo, garanta a vaga e entre com o QR Code.</p><h2>Próximos jogos de airsoft</h2>${listaEventos(evs)}<p><a href="/eventos">Ver todos os jogos</a></p><h2>Campos de airsoft</h2>${listaCampos(cs)}<p><a href="/campos">Ver todos os campos</a></p>${porEstado}<p><a href="/guia">Guia do iniciante: como começar no airsoft</a> · <a href="/calculadora">Calculadora de FPS</a></p><h2>Perguntas frequentes sobre airsoft</h2>${PERGUNTAS.map(([p, r]) => `<h3>${esc(p)}</h3><p>${esc(r)}</p>`).join('')}`,
      ld: [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: PERGUNTAS.map(([p, r]) => ({ '@type': 'Question', name: p, acceptedAnswer: { '@type': 'Answer', text: r } })) }, { '@context': 'https://schema.org', '@type': 'Organization', name: 'Airsoft Base Brasil', url: origem, logo: `${origem}/assets/logo.png`, sameAs: ['https://www.instagram.com/airsoftbasebrasil/'] },
        { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Airsoft Base Brasil', url: origem, inLanguage: 'pt-BR' }] };
    if (tipo === 'eventos') return { titulo: 'Próximos jogos de airsoft · Airsoft Base Brasil', descricao: 'Agenda de jogos de airsoft: SAR, CQB, Milsim e mais. Garanta a vaga online e entre com QR Code.', corpo: `<h1>Próximos jogos de airsoft</h1>${listaEventos(evs)}`, ld: null };
    return { titulo: 'Campos de airsoft perto de você · Airsoft Base Brasil', descricao: `Lista de campos de airsoft${ufs.length ? ' em ' + ufs.join(', ') : ''}. Veja endereço, modalidades, próximos jogos e garanta a vaga online.`, corpo: `<h1>Campos de airsoft no Brasil</h1>${listaCampos(cs)}${porEstado}`, ld: null };
  }
  // Páginas de conteúdo: guia do iniciante e calculadora de FPS
  if (tipo === 'guia') return { titulo: 'Como começar no airsoft · Guia do iniciante · Airsoft Base Brasil', descricao: 'O que é airsoft, o que vestir e levar, alugar ou comprar equipamento, regras e segurança, e onde jogar a primeira vez. Tudo para o seu primeiro jogo de airsoft.',
    corpo: '<h1>Guia do iniciante: como começar no airsoft</h1><h2>O que é airsoft</h2><p>Airsoft é um esporte de simulação em equipe. Os jogadores usam réplicas que disparam bolinhas plásticas de 6 mm (BBs) e cumprem objetivos.</p><h2>O primeiro dia</h2><p>Para estrear, você não precisa comprar nada: escolha um campo que recebe iniciantes e aluga equipamento, compre o ingresso pelo site e chegue cedo.</p><h2>O que vestir e levar</h2><h2>Alugar ou comprar</h2><h2>Como é o dia de jogo</h2><h2>Regras e segurança</h2><p><a href="/campos">Encontre um campo de airsoft perto de você</a></p>', ld: null };
  if (tipo === 'calculadora') return { titulo: 'Calculadora de FPS e joules para airsoft · Airsoft Base Brasil', descricao: 'Converta FPS em joules e veja se a sua réplica de airsoft está dentro do limite de cada classe e de cada campo, com BBs de 0,20 g a 0,50 g.',
    corpo: '<h1>Calculadora de FPS para airsoft</h1><p>Informe o FPS medido com BB de 0,20 g e veja a energia em joules, a velocidade com outros pesos de BB e se a réplica passa na cronagem de cada campo.</p><p><a href="/guia">Guia do iniciante</a> · <a href="/campos">Campos de airsoft</a></p>', ld: null };
  if (tipo === 'airsoft') {
    const [ufMin, cid] = chave.split('/');
    const uf = String(ufMin || '').toUpperCase();
    if (!NOME_UF[uf] || (cid !== undefined && !/^[a-z0-9-]{2,60}$/.test(cid))) return null;
    const [csUf, evsUf] = await Promise.all([api(`campos?ativo=eq.true&uf=eq.${uf}&select=id,slug,nome,cidade,uf&order=nome`),
      api(`vitrine_eventos?status=eq.publicado&campo_uf=eq.${uf}&data_inicio=gte.${agoraIso()}&order=data_inicio&limit=30&select=id,slug,campo_slug,titulo,campo_nome,campo_cidade,campo_uf,data_inicio`)]);
    const cs = cid ? (csUf || []).filter((c) => slug(semUf(c.cidade)) === cid) : (csUf || []);
    const evs = cid ? (evsUf || []).filter((e) => slug(semUf(e.campo_cidade)) === cid) : (evsUf || []);
    if (cid && !cs.length && !evs.length) return null;
    const nomeCid = cid ? semUf(cs[0]?.cidade || evs[0]?.campo_cidade) : '';
    const onde = cid ? `${nomeCid} - ${uf}` : NOME_UF[uf];
    const cidades = [...new Map((csUf || []).filter((c) => c.cidade).map((c) => [slug(semUf(c.cidade)), semUf(c.cidade)])).entries()];
    return { titulo: `Airsoft em ${onde} · campos e jogos`, descricao: `${cs.length} ${cs.length === 1 ? 'campo' : 'campos'} de airsoft e ${evs.length} ${evs.length === 1 ? 'jogo marcado' : 'jogos marcados'} em ${onde}. Garanta a vaga online e entre com QR Code.`,
      corpo: `<h1>Airsoft em ${esc(onde)}</h1><h2>Próximos jogos</h2>${listaEventos(evs)}<h2>Campos</h2>${listaCampos(cs)}${!cid && cidades.length ? `<h2>Cidades</h2><ul>${cidades.map(([s, n]) => `<li><a href="/airsoft/${ufMin}/${s}">Airsoft em ${esc(n)}</a></li>`).join('')}</ul>` : cid ? `<p><a href="/airsoft/${ufMin}">Airsoft em ${esc(NOME_UF[uf])}</a></p>` : ''}`,
      ld: { '@context': 'https://schema.org', '@type': 'ItemList', name: `Campos de airsoft em ${onde}`, itemListElement: cs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: `${origem}${urlC(c)}`, name: c.nome })) } };
  }
  return null;
}

// Perguntas frequentes da página inicial: o mesmo texto aparece no site e vai para o Google (FAQPage)
const PERGUNTAS = [
  ['O que é airsoft?', 'Airsoft é um esporte de simulação em equipe. Os jogadores usam réplicas que disparam bolinhas plásticas de 6 mm (BBs) e cumprem objetivos, como dominar uma área ou defender uma base. Quem é atingido levanta a mão e sai do jogo: a honestidade de cada um faz o jogo funcionar.'],
  ['Onde jogar airsoft perto de mim?', 'No Airsoft Base Brasil você encontra campos de airsoft por estado e por cidade, com endereço, modalidades e a agenda de jogos de cada campo. Escolha o jogo, garanta a vaga online e entre com o QR Code.'],
  ['Preciso ter equipamento para jogar airsoft?', 'Não. Muitos campos alugam réplica, máscara e colete. Na página de cada campo aparece se ele aluga equipamento e se recebe quem nunca jogou. O Guia do iniciante explica o que vestir e levar.'],
  ['Quais são as modalidades de airsoft?', 'As mais comuns são SAR e Pré-SAR (jogos de objetivos), CQB (combate em ambiente fechado), Milsim (simulação militar, com jogos longos) e Skirmish (partidas rápidas). Cada jogo mostra a modalidade e as regras.'],
  ['Como funciona o limite de FPS no airsoft?', 'Cada campo define a potência máxima de cada classe de réplica, medida em FPS com BB de 0,20 g, e confere na cronagem antes do jogo. A Calculadora de FPS mostra se a sua réplica está dentro do limite de cada campo.'],
];

async function sitemap(origem) {
  const [campos, eventos, nicks, unidades] = await Promise.all([api('campos?ativo=eq.true&select=id,slug,cidade,uf'), api('vitrine_eventos?status=in.(publicado,encerrado)&select=id,slug,campo_slug,status,data_inicio&order=data_inicio.desc&limit=5000'), api('rpc/nicknames_publicos', {}), api('rpc/equipes_publicas', {})]);
  const ufs = [...new Set((campos || []).map((c) => c.uf).filter(Boolean))];
  const cidades = [...new Set((campos || []).filter((c) => c.cidade && c.uf).map((c) => linkCidade(c.cidade, c.uf)))];
  const u = (loc, extra = '') => `<url><loc>${esc(origem + loc)}</loc>${extra}</url>`;
  const urls = [u('/', '<changefreq>daily</changefreq><priority>1.0</priority>'), u('/eventos', '<changefreq>daily</changefreq><priority>0.9</priority>'), u('/campos', '<changefreq>weekly</changefreq><priority>0.9</priority>'), u('/guia', '<changefreq>monthly</changefreq><priority>0.7</priority>'), u('/calculadora', '<changefreq>monthly</changefreq><priority>0.6</priority>'),
    ...ufs.map((x) => u(`/airsoft/${x.toLowerCase()}`, '<changefreq>daily</changefreq><priority>0.8</priority>')), ...cidades.map((x) => u(x, '<changefreq>daily</changefreq><priority>0.8</priority>')),
    ...(campos || []).map((c) => u(urlC(c), '<changefreq>weekly</changefreq><priority>0.8</priority>')),
    ...(eventos || []).map((e) => u(urlJ(e), e.status === 'publicado' ? '<changefreq>daily</changefreq><priority>0.7</priority>' : '<priority>0.3</priority>')),
    ...(nicks || []).map((n) => u(`/operador/${encodeURIComponent(n)}`, '<priority>0.4</priority>')), ...(unidades || []).map((x) => u(`/unidade/${x}`, '<priority>0.5</priority>'))];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
    { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=900' } });
}

const TIPOS = { '': 'inicio', eventos: 'eventos', campos: 'campos', guia: 'guia', calculadora: 'calculadora', evento: 'evento', campo: 'campo', operador: 'operador', unidade: 'unidade', airsoft: 'airsoft' };

// Últimas postagens do Instagram para o rodapé do site. Com IG_TOKEN (app da Meta) busca as 3 últimas;
// sem a chave, ou se a Meta falhar, mostra 3 artes da marca. Guarda por 1 hora na borda.
const IG_PERFIL = 'https://www.instagram.com/airsoftbasebrasil/';
async function instagram(context, origem) {
  const reserva = [1, 2, 3].map((n) => ({ img: `${origem}/assets/instagram/${n}.webp?v=2`, link: IG_PERFIL, alt: 'Post da Airsoft Base Brasil no Instagram' }));
  const resposta = (posts, idade) => new Response(JSON.stringify({ perfil: IG_PERFIL, posts }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${idade}` } });
  const token = context.env.IG_TOKEN;
  if (!token) return resposta(reserva, 3600);
  const chave = new Request(`${origem}/api/instagram?__c=1`);
  const guardada = await caches.default.match(chave).catch(() => null);
  if (guardada) return guardada;
  try {
    const r = await fetch(`https://graph.instagram.com/me/media?fields=media_type,media_url,thumbnail_url,permalink,caption&limit=3&access_token=${encodeURIComponent(token)}`);
    const j = await r.json();
    const posts = (j.data || []).map((m) => ({ img: m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url, link: m.permalink, alt: (m.caption || 'Post da Airsoft Base Brasil no Instagram').slice(0, 120) })).filter((x) => x.img && x.link);
    if (posts.length < 3) return resposta(reserva, 600);
    const resp = resposta(posts, 3600);
    context.waitUntil(caches.default.put(chave, resp.clone()).catch(() => {}));
    return resp;
  } catch { return resposta(reserva, 600); }
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  ({ SB, KEY } = /^teste\./.test(url.hostname) ? TESTE : OFICIAL);
  if (context.request.method !== 'GET') return context.next();
  if (url.pathname === '/sitemap.xml') return sitemap(url.origin);
  if (url.pathname === '/api/instagram') return instagram(context, url.origin);
  // Cidade aproximada de quem visita (pela rede, sem guardar o IP): usada só no registro de acessos do Admin
  if (url.pathname === '/api/onde') { const cf = context.request.cf || {}; return new Response(JSON.stringify({ cidade: cf.city || null, uf: cf.country === 'BR' ? (cf.regionCode || null) : null, pais: cf.country || null }), { headers: { ...SEGURANCA, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } }); }
  const teste = /^teste\./.test(url.hostname);
  // O site de teste nunca entra no Google (senão concorre com o oficial)
  if (url.pathname === '/robots.txt') return new Response(teste ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /equipe/\nSitemap: ${url.origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
  const partes = url.pathname.split('/').slice(1);
  let tipo = TIPOS[partes[0]];
  // /nome-do-campo e /nome-do-campo/nome-do-jogo
  const comNome = !tipo && partes.length >= 1 && partes.length <= 2 && partes.every((x) => SLUG.test(x)) && !RESERVADAS.has(partes[0]);
  if (comNome) tipo = partes.length === 1 ? 'campo' : 'evento';
  if (!tipo) return context.next();
  let chave = '';
  if (tipo === 'airsoft') { if (partes.length < 2 || partes.length > 3 || (partes.length === 3 && !partes[2])) return context.next(); chave = partes.slice(1).filter(Boolean).join('/').toLowerCase(); }
  else if (['inicio', 'eventos', 'campos', 'guia', 'calculadora'].includes(tipo)) { if (partes.length !== 1) return context.next(); }
  else if (comNome) chave = partes.join('/');
  else { if (partes.length !== 2 || !partes[1]) return context.next(); chave = partes[1]; try { chave = decodeURIComponent(chave); } catch { /* mantém */ } }
  // Cache na borda da Cloudflare: a mesma página volta pronta por 5 minutos (cai sozinho a cada nova publicação do site)
  const base = await context.env.ASSETS.fetch(new URL('/', url.origin));
  if (!base.ok) return context.next();
  let html = await base.text();
  // A chave muda sozinha a cada publicação (vem do próprio index.html publicado)
  let versao = 0; for (let i = 0; i < html.length; i++) versao = (versao * 31 + html.charCodeAt(i)) | 0;
  const chaveCache = new Request(`${url.origin}${url.pathname}?__v=${versao >>> 0}`);
  const cache = caches.default;
  const guardada = await cache.match(chaveCache).catch(() => null);
  if (guardada) return guardada;
  const d = await dados(tipo, chave, url.origin);
  // Endereço antigo com código (/evento/<código>, /campo/<código>): leva para o endereço com nome
  if (d?.url && !comNome && url.pathname.replace(/\/$/, '') !== d.url) return Response.redirect(`${url.origin}${d.url}${url.search}`, 301);
  if (!d && comNome) return context.next(); // não é campo nem jogo: o próprio site mostra a página (ou "não encontrada")
  const rota = tipo === 'inicio' ? '' : url.pathname.replace(/\/$/, '');
  const canonica = `${url.origin}${tipo === 'inicio' ? '/' : rota}`;
  const titulo = d ? d.titulo : 'Página não encontrada · Airsoft Base Brasil';
  const descricao = d ? d.descricao : 'Esta página não existe ou não é pública.';
  const imagem = d?.imagem || `${url.origin}/assets/og-capa.jpg`;
  const lds = d?.ld ? (Array.isArray(d.ld) ? d.ld : [d.ld]) : [];
  const cabeca = `<base href="/">\n<title>${esc(titulo)}</title>\n<meta name="description" content="${esc(descricao)}">\n${d ? `<link rel="canonical" href="${esc(canonica)}">` : '<meta name="robots" content="noindex">'}
<meta property="og:type" content="website"><meta property="og:locale" content="pt_BR"><meta property="og:site_name" content="Airsoft Base Brasil"><meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${esc(canonica)}"><meta property="og:image" content="${esc(imagem)}">${d?.imagem ? '' : '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'}<meta name="twitter:card" content="summary_large_image">
${lds.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('\n')}
${rota ? `<meta name="rota-inicial" content="${esc(rota)}">` : ''}`;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, '').replace(/<meta name="description"[^>]*>/i, '').replace(/<meta (property|name)="(og|twitter):[^>]*>\s*/gi, '').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<head>/i, `<head>\n${cabeca}`);
  if (d) html = html.replace(/(<main[^>]*id="app"[^>]*>)/i, `$1<div class="caixa ssr">${d.corpo}</div>`);
  const resp = new Response(html, { status: d ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', ...SEGURANCA, ...(teste ? { 'x-robots-tag': 'noindex, nofollow' } : {}) } });
  if (d) context.waitUntil(cache.put(chaveCache, resp.clone()).catch(() => {}));
  return resp;
}
