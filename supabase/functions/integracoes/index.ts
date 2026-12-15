// Integrações com as plataformas das lojas parceiras (Nuvemshop e Shopify).
// - A loja conecta a conta (OAuth); o token fica em lojas_tokens (só o servidor lê).
// - Os produtos entram na vitrine automaticamente e são atualizados pelos avisos da plataforma.
// - Pedido pago que veio de um clique da vitrine (abb_clique no link) vira venda rastreada.
// Segredos: NUVEMSHOP_CLIENT_SECRET, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, SITE_URL.
import { createClient } from "jsr:@supabase/supabase-js@2";

const NUVEMSHOP_APP_ID = "57853";
const SHOPIFY_API = "2026-10";
const SHOPIFY_ESCOPOS = "read_products,read_orders";
const UA = "Airsoft Base Brasil (contato@airsoftbasebrasil.com.br)";

const BASE = `${Deno.env.get("SUPABASE_URL")}/functions/v1/integracoes`;
const SITE = Deno.env.get("SITE_URL") ?? "https://teste.airsoftbasebrasil.pages.dev";
const adm = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const voltar = (ok: boolean, msg: string) =>
  Response.redirect(`${SITE}/#/minha-loja?integracao=${ok ? "ok" : "erro"}&msg=${encodeURIComponent(msg)}`, 302);

const centavos = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

async function hmacHex(chave: string, corpo: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(corpo)));
  return { hex: [...s].map((b) => b.toString(16).padStart(2, "0")).join(""), b64: btoa(String.fromCharCode(...s)) };
}
const iguais = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

async function usarEstado(state: string | null, plataforma: string) {
  if (!state || !UUID.test(state)) return null;
  const { data } = await adm.from("integracao_estados").delete().eq("state", state).eq("plataforma", plataforma).gt("expira_em", new Date().toISOString()).select().maybeSingle();
  return data;
}
type Tok = { access_token: string; refresh_token?: string; expires_in?: number; refresh_token_expires_in?: number };
const emSeg = (s?: number) => (s ? new Date(Date.now() + s * 1000).toISOString() : null);
async function guardarToken(integracaoId: string, t: Tok) {
  await adm.from("lojas_tokens").upsert({
    integracao_id: integracaoId, access_token: t.access_token, refresh_token: t.refresh_token ?? null,
    expira_em: emSeg(t.expires_in), refresh_expira_em: emSeg(t.refresh_token_expires_in), atualizado_em: new Date().toISOString(),
  });
}
async function salvarConexao(parceiro: string, plataforma: string, loja: string, url: string | null, token: string | Tok) {
  const { data: integ, error } = await adm.from("lojas_integracoes")
    .upsert({ parceiro_id: parceiro, plataforma, loja_externa: loja, loja_url: url, status: "ativa", conectado_em: new Date().toISOString(), ultimo_erro: null }, { onConflict: "parceiro_id,plataforma" })
    .select().single();
  if (error) throw error;
  await guardarToken(integ.id, typeof token === "string" ? { access_token: token } : token);
  return integ;
}
// Token válido da loja. Shopify: o token dura 1 h; renova com o refresh_token (que também se renova).
async function tokenDe(integracaoId: string) {
  const { data } = await adm.from("lojas_tokens").select("access_token, refresh_token, expira_em, lojas_integracoes(plataforma, loja_externa)")
    .eq("integracao_id", integracaoId).maybeSingle();
  if (!data) return undefined;
  const venceLogo = data.expira_em && new Date(data.expira_em).getTime() - Date.now() < 5 * 60 * 1000;
  const integ = (data as any).lojas_integracoes;
  if (!venceLogo || !data.refresh_token || integ?.plataforma !== "shopify") return data.access_token as string;
  const r = await fetch(`https://${integ.loja_externa}/admin/oauth/access_token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ client_id: Deno.env.get("SHOPIFY_CLIENT_ID") ?? "", client_secret: Deno.env.get("SHOPIFY_CLIENT_SECRET") ?? "", grant_type: "refresh_token", refresh_token: data.refresh_token }),
  });
  const t = await r.json().catch(() => ({}));
  if (!t.access_token) {
    await adm.from("lojas_integracoes").update({ status: "erro", ultimo_erro: "A Shopify pediu nova autorização. Clique em Conectar de novo." }).eq("id", integracaoId);
    return undefined;
  }
  await guardarToken(integracaoId, t);
  return t.access_token as string;
}

/* ---------- Venda: liga o pedido ao clique da vitrine ---------- */
async function registrarVenda(integ: { parceiro_id: string; plataforma: string }, p: {
  id: string; numero?: string; valor: number | null; textos: string[]; cupons: string[]; pago: boolean; cancelado: boolean; quando?: string;
}) {
  if (p.cancelado) {
    await adm.from("vendas_rastreadas").update({ status: "cancelado", cancelado_em: new Date().toISOString() })
      .eq("parceiro_id", integ.parceiro_id).eq("plataforma", integ.plataforma).eq("pedido_externo", p.id);
    return "cancelado";
  }
  if (!p.pago || p.valor == null) return "ignorado";
  let clique: string | null = null, atrib: string | null = null;
  for (const t of p.textos) {
    const m = /abb_clique=([0-9a-f-]{36})/i.exec(t ?? "");
    if (m) {
      const { data } = await adm.from("vitrine_cliques").select("id, criado_em").eq("id", m[1]).eq("parceiro_id", integ.parceiro_id).maybeSingle();
      if (data && Date.now() - new Date(data.criado_em).getTime() <= 30 * 864e5) { clique = data.id; atrib = "clique"; break; }
    }
    if (!atrib && /utm_source=airsoftbasebrasil/i.test(t ?? "")) atrib = "utm";
  }
  if (!atrib && p.cupons.length) {
    const { data: par } = await adm.from("parceiros").select("cupom").eq("id", integ.parceiro_id).maybeSingle();
    if (par?.cupom && p.cupons.some((c) => c.toUpperCase() === String(par.cupom).toUpperCase())) atrib = "cupom";
  }
  if (!atrib) return "sem origem";
  await adm.from("vendas_rastreadas").upsert({
    parceiro_id: integ.parceiro_id, plataforma: integ.plataforma, pedido_externo: p.id, pedido_numero: p.numero ?? null,
    clique_id: clique, atribuicao: atrib, valor_centavos: p.valor, status: "pago", pago_em: p.quando ?? new Date().toISOString(),
  }, { onConflict: "parceiro_id,plataforma,pedido_externo" });
  return atrib;
}

/* ---------- Produtos ---------- */
async function recontar(integ: { id: string; parceiro_id: string; plataforma: string }) {
  const { count } = await adm.from("produtos").select("id", { count: "exact", head: true })
    .eq("parceiro_id", integ.parceiro_id).eq("origem", integ.plataforma).eq("oculto", false);
  await adm.from("lojas_integracoes").update({ produtos_importados: count ?? 0, ultima_sinc: new Date().toISOString() }).eq("id", integ.id);
}
async function gravarProdutos(parceiro: string, origem: string, itens: Record<string, unknown>[], completo: boolean) {
  const vistos: string[] = [];
  for (const it of itens) {
    vistos.push(String(it.externo_id));
    const { data: atual } = await adm.from("produtos").select("id, oculto").eq("parceiro_id", parceiro).eq("origem", origem).eq("externo_id", it.externo_id).maybeSingle();
    if (atual) await adm.from("produtos").update({ ...it, oculto: false, updated_at: new Date().toISOString() }).eq("id", atual.id);
    else {
      // Entra fora da vitrine: o lojista escolhe na página Minha loja quais aparecem, até o limite do pacote
      const { error } = await adm.from("produtos").insert({ ...it, parceiro_id: parceiro, origem, ativo: false, oculto: false });
      if (error) console.error("produto", error.message);
    }
  }
  if (completo) {
    const { data: todos } = await adm.from("produtos").select("id, externo_id").eq("parceiro_id", parceiro).eq("origem", origem);
    const sumiram = (todos ?? []).filter((x) => !vistos.includes(String(x.externo_id))).map((x) => x.id);
    if (sumiram.length) await adm.from("produtos").update({ disponivel: false, ativo: false, oculto: true }).in("id", sumiram); // saiu da loja online
  }
  return vistos.length;
}

/* ---------- Nuvemshop ---------- */
const nsApi = (loja: string, token: string, caminho: string, init: RequestInit = {}) =>
  fetch(`https://api.tiendanube.com/v1/${loja}${caminho}`, { ...init, headers: { Authentication: `bearer ${token}`, "User-Agent": UA, "Content-Type": "application/json", ...(init.headers ?? {}) } });
const nsTexto = (v: unknown) => (typeof v === "object" && v ? ((v as Record<string, string>).pt ?? Object.values(v as Record<string, string>)[0]) : v) as string;
function nsProduto(p: Record<string, any>) {
  const v = (p.variants ?? [])[0] ?? {};
  const estoque = (p.variants ?? []).some((x: any) => x.stock == null || Number(x.stock) > 0);
  const img = (p.images ?? [])[0]?.src;
  const link = p.canonical_url;
  if (!link || !/^https:\/\//.test(link)) return null;
  const preco = centavos(v.price), promo = centavos(v.promotional_price);
  return {
    externo_id: String(p.id), nome: String(nsTexto(p.name) ?? "").slice(0, 160),
    descricao: String(nsTexto(p.description) ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000) || null,
    categoria: String(nsTexto((p.categories ?? [])[0]?.name) ?? "").trim().slice(0, 60) || null,
    preco_centavos: preco, preco_promo_centavos: promo && preco && promo < preco ? promo : null,
    imagem_url: img && /^https:\/\//.test(img) ? String(img).slice(0, 800) : null, link: String(link).slice(0, 800),
    disponivel: !!p.published && estoque,
  };
}
async function nsSincronizar(integ: any, token: string) {
  const itens: Record<string, unknown>[] = [];
  for (let pag = 1; pag <= 20; pag++) {
    const r = await nsApi(integ.loja_externa, token, `/products?per_page=200&page=${pag}&published=true`);
    if (r.status === 404) break;
    if (!r.ok) throw new Error(`Nuvemshop respondeu ${r.status} ao listar produtos`);
    const lista = await r.json();
    for (const p of lista) { const x = nsProduto(p); if (x && x.nome.length >= 2) itens.push(x); }
    if (lista.length < 200) break;
  }
  const n = await gravarProdutos(integ.parceiro_id, "nuvemshop", itens, true);
  await adm.from("lojas_integracoes").update({ ultima_sinc: new Date().toISOString(), produtos_importados: n, status: "ativa", ultimo_erro: null }).eq("id", integ.id);
  return n;
}
async function nsCallback(url: URL) {
  const est = await usarEstado(url.searchParams.get("state"), "nuvemshop");
  const code = url.searchParams.get("code");
  if (!code) return voltar(false, "A Nuvemshop não enviou a autorização.");
  const r = await fetch("https://www.tiendanube.com/apps/authorize/token", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: NUVEMSHOP_APP_ID, client_secret: Deno.env.get("NUVEMSHOP_CLIENT_SECRET"), grant_type: "authorization_code", code }),
  });
  const t = await r.json().catch(() => ({}));
  if (!t.access_token) return voltar(false, "Não foi possível autorizar na Nuvemshop.");
  const loja = String(t.user_id);
  // Instalação feita pelo painel da Nuvemshop (sem state): liga à loja que já tinha essa conta
  let parceiro = est?.parceiro_id;
  if (!parceiro) {
    const { data } = await adm.from("lojas_integracoes").select("parceiro_id").eq("plataforma", "nuvemshop").eq("loja_externa", loja).maybeSingle();
    parceiro = data?.parceiro_id;
  }
  if (!parceiro) return voltar(false, "Comece a conexão pela página Minha loja, no site da Airsoft Base Brasil.");
  const info = await (await nsApi(loja, t.access_token, "/store")).json().catch(() => ({}));
  const integ = await salvarConexao(parceiro, "nuvemshop", loja, info?.url_with_protocol ?? null, t.access_token);
  for (const ev of ["order/paid", "order/cancelled", "product/created", "product/updated", "product/deleted"]) {
    await nsApi(loja, t.access_token, "/webhooks", { method: "POST", body: JSON.stringify({ event: ev, url: `${BASE}/nuvemshop/webhook` }) }).catch(() => {});
  }
  try { await nsSincronizar(integ, t.access_token); } catch (e) { await adm.from("lojas_integracoes").update({ ultimo_erro: String(e) }).eq("id", integ.id); }
  return voltar(true, "Nuvemshop conectada. Os produtos estão entrando na vitrine.");
}
async function nsWebhook(req: Request) {
  const corpo = await req.text();
  const assin = req.headers.get("x-linkedstore-hmac-sha256") ?? "";
  const { hex } = await hmacHex(Deno.env.get("NUVEMSHOP_CLIENT_SECRET") ?? "", corpo);
  if (!iguais(hex, assin)) return json({ erro: "assinatura inválida" }, 401);
  const ev = JSON.parse(corpo);
  const { data: integ } = await adm.from("lojas_integracoes").select("*").eq("plataforma", "nuvemshop").eq("loja_externa", String(ev.store_id)).eq("status", "ativa").maybeSingle();
  if (!integ) return json({ ok: true });
  const token = await tokenDe(integ.id); if (!token) return json({ ok: true });
  if (String(ev.event).startsWith("order/")) {
    const o = await (await nsApi(integ.loja_externa, token, `/orders/${ev.id}`)).json();
    const r = await registrarVenda(integ, {
      id: String(o.id), numero: String(o.number ?? ""), valor: centavos(o.total),
      textos: [o.landing_url, o.storefront, o.note].filter(Boolean), cupons: (o.coupon ?? []).map((c: any) => String(c.code ?? c)),
      pago: o.payment_status === "paid", cancelado: ev.event === "order/cancelled" || o.status === "cancelled", quando: o.paid_at ?? undefined,
    });
    return json({ ok: true, r });
  }
  if (ev.event === "product/deleted") {
    await adm.from("produtos").update({ ativo: false, disponivel: false, oculto: true }).eq("parceiro_id", integ.parceiro_id).eq("origem", "nuvemshop").eq("externo_id", String(ev.id));
  } else {
    const p = await (await nsApi(integ.loja_externa, token, `/products/${ev.id}`)).json();
    const x = nsProduto(p); if (x) await gravarProdutos(integ.parceiro_id, "nuvemshop", [x], false);
  }
  await recontar(integ);
  return json({ ok: true });
}

/* ---------- Shopify ---------- */
const shApi = (loja: string, token: string, caminho: string, init: RequestInit = {}) =>
  fetch(`https://${loja}/admin/api/${SHOPIFY_API}${caminho}`, { ...init, headers: { "X-Shopify-Access-Token": token, "Content-Type": "application/json", ...(init.headers ?? {}) } });
function shProduto(p: Record<string, any>, dominio: string) {
  const v = (p.variants ?? [])[0] ?? {};
  const preco = centavos(v.compare_at_price && Number(v.compare_at_price) > Number(v.price) ? v.compare_at_price : v.price);
  const promo = v.compare_at_price && Number(v.compare_at_price) > Number(v.price) ? centavos(v.price) : null;
  const img = p.image?.src ?? (p.images ?? [])[0]?.src;
  return {
    externo_id: String(p.id), nome: String(p.title ?? "").slice(0, 160),
    descricao: String(p.body_html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 2000) || null,
    categoria: String(p.product_type ?? "").trim().slice(0, 60) || null, preco_centavos: preco, preco_promo_centavos: promo,
    imagem_url: img && /^https:\/\//.test(img) ? String(img).slice(0, 800) : null,
    link: `https://${dominio}/products/${p.handle}`.slice(0, 800),
    disponivel: p.status === "active" && (p.variants ?? []).some((x: any) => x.inventory_management == null || x.inventory_policy === "continue" || Number(x.inventory_quantity) > 0),
  };
}
async function shSincronizar(integ: any, token: string) {
  const dominio = (integ.loja_url ?? `https://${integ.loja_externa}`).replace(/^https?:\/\//, "").replace(/\/$/, "");
  const itens: Record<string, unknown>[] = [];
  let caminho: string | null = `/products.json?limit=250&status=active`;
  for (let i = 0; caminho && i < 20; i++) {
    const r = await shApi(integ.loja_externa, token, caminho);
    if (!r.ok) throw new Error(`Shopify respondeu ${r.status} ao listar produtos`);
    for (const p of (await r.json()).products ?? []) { const x = shProduto(p, dominio); if (x.nome.length >= 2) itens.push(x); }
    const prox = /<[^>]*page_info=([^&>]+)[^>]*>;\s*rel="next"/.exec(r.headers.get("link") ?? "");
    caminho = prox ? `/products.json?limit=250&page_info=${prox[1]}` : null;
  }
  const n = await gravarProdutos(integ.parceiro_id, "shopify", itens, true);
  await adm.from("lojas_integracoes").update({ ultima_sinc: new Date().toISOString(), produtos_importados: n, status: "ativa", ultimo_erro: null }).eq("id", integ.id);
  return n;
}
async function shValidarRetorno(url: URL) {
  const hmac = url.searchParams.get("hmac") ?? "";
  const pares = [...url.searchParams.entries()].filter(([k]) => k !== "hmac" && k !== "signature").sort(([a], [b]) => a.localeCompare(b));
  const msg = pares.map(([k, v]) => `${k}=${v}`).join("&");
  return iguais((await hmacHex(Deno.env.get("SHOPIFY_CLIENT_SECRET") ?? "", msg)).hex, hmac);
}
async function shCallback(url: URL) {
  if (!(await shValidarRetorno(url))) return voltar(false, "Retorno da Shopify não confere.");
  const est = await usarEstado(url.searchParams.get("state"), "shopify");
  const loja = url.searchParams.get("shop") ?? "";
  if (!est || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(loja) || (est.loja_externa && est.loja_externa !== loja)) return voltar(false, "Conexão expirada. Tente de novo pela página Minha loja.");
  const r = await fetch(`https://${loja}/admin/oauth/access_token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ client_id: Deno.env.get("SHOPIFY_CLIENT_ID") ?? "", client_secret: Deno.env.get("SHOPIFY_CLIENT_SECRET") ?? "", code: url.searchParams.get("code") ?? "", expiring: "1" }),
  });
  const t = await r.json().catch(() => ({}));
  if (!t.access_token) return voltar(false, "Não foi possível autorizar na Shopify.");
  const shop = (await (await shApi(loja, t.access_token, "/shop.json")).json().catch(() => ({}))).shop ?? {};
  const integ = await salvarConexao(est.parceiro_id, "shopify", loja, shop.domain ? `https://${shop.domain}` : null, t);
  for (const topic of ["orders/paid", "orders/cancelled", "products/create", "products/update", "products/delete"]) {
    await shApi(loja, t.access_token, "/webhooks.json", { method: "POST", body: JSON.stringify({ webhook: { topic, address: `${BASE}/shopify/webhook`, format: "json" } }) }).catch(() => {});
  }
  try { await shSincronizar(integ, t.access_token); } catch (e) { await adm.from("lojas_integracoes").update({ ultimo_erro: String(e) }).eq("id", integ.id); }
  return voltar(true, "Shopify conectada. Os produtos estão entrando na vitrine.");
}
async function shWebhook(req: Request) {
  const corpo = await req.text();
  const { b64 } = await hmacHex(Deno.env.get("SHOPIFY_CLIENT_SECRET") ?? "", corpo);
  if (!iguais(b64, req.headers.get("x-shopify-hmac-sha256") ?? "")) return json({ erro: "assinatura inválida" }, 401);
  const topico = req.headers.get("x-shopify-topic") ?? "";
  const loja = req.headers.get("x-shopify-shop-domain") ?? "";
  // Pedidos de LGPD/GDPR obrigatórios: não guardamos dados de clientes das lojas
  if (/^(customers|shop)\//.test(topico)) return json({ ok: true });
  const { data: integ } = await adm.from("lojas_integracoes").select("*").eq("plataforma", "shopify").eq("loja_externa", loja).eq("status", "ativa").maybeSingle();
  if (!integ) return json({ ok: true });
  const o = JSON.parse(corpo);
  if (topico.startsWith("orders/")) {
    const r = await registrarVenda(integ, {
      id: String(o.id), numero: String(o.order_number ?? o.name ?? ""), valor: centavos(o.total_price),
      textos: [o.landing_site, o.referring_site, ...(o.note_attributes ?? []).map((a: any) => `${a.name}=${a.value}`)].filter(Boolean),
      cupons: (o.discount_codes ?? []).map((c: any) => String(c.code)), pago: o.financial_status === "paid" || topico === "orders/paid",
      cancelado: topico === "orders/cancelled" || !!o.cancelled_at, quando: o.processed_at ?? undefined,
    });
    return json({ ok: true, r });
  }
  if (topico === "products/delete") {
    await adm.from("produtos").update({ ativo: false, disponivel: false, oculto: true }).eq("parceiro_id", integ.parceiro_id).eq("origem", "shopify").eq("externo_id", String(o.id));
  } else {
    const dominio = (integ.loja_url ?? `https://${loja}`).replace(/^https?:\/\//, "");
    await gravarProdutos(integ.parceiro_id, "shopify", [shProduto(o, dominio)], false);
  }
  await recontar(integ);
  return json({ ok: true });
}

/* ---------- Ações do site (usuário logado) ---------- */
async function usuario(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const c = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data } = await c.auth.getUser(token);
  return data.user ? c : null;
}
async function acao(req: Request) {
  const c = await usuario(req); if (!c) return json({ erro: "Entre na sua conta." }, 401);
  const b = await req.json().catch(() => ({}));
  if (b.acao === "conectar") {
    const { data: state, error } = await c.rpc("iniciar_integracao", { p_parceiro: b.parceiro, p_plataforma: b.plataforma, p_loja: b.loja ?? null });
    if (error) return json({ erro: error.message }, 400);
    if (b.plataforma === "nuvemshop") return json({ url: `https://www.nuvemshop.com.br/apps/${NUVEMSHOP_APP_ID}/authorize?state=${state}` });
    if (b.plataforma === "shopify") {
      const id = Deno.env.get("SHOPIFY_CLIENT_ID"); if (!id) return json({ erro: "A conexão com a Shopify ainda não foi configurada." }, 400);
      return json({ url: `https://${String(b.loja).toLowerCase()}/admin/oauth/authorize?client_id=${id}&scope=${SHOPIFY_ESCOPOS}&redirect_uri=${encodeURIComponent(`${BASE}/shopify/callback`)}&state=${state}` });
    }
    return json({ erro: "Esta plataforma ainda não está disponível." }, 400);
  }
  if (b.acao === "sincronizar") {
    const { data: integ } = await c.from("lojas_integracoes").select("*").eq("parceiro_id", b.parceiro).eq("plataforma", b.plataforma).maybeSingle();
    if (!integ || integ.status !== "ativa") return json({ erro: "Integração não está ativa." }, 400);
    const token = await tokenDe(integ.id); if (!token) return json({ erro: "Conecte a loja de novo." }, 400);
    try {
      const n = integ.plataforma === "nuvemshop" ? await nsSincronizar(integ, token) : await shSincronizar(integ, token);
      return json({ ok: true, produtos: n });
    } catch (e) {
      await adm.from("lojas_integracoes").update({ ultimo_erro: String(e) }).eq("id", integ.id);
      return json({ erro: String(e) }, 502);
    }
  }
  return json({ erro: "Ação inválida." }, 400);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  const rota = url.pathname.replace(/^.*\/integracoes/, "");
  try {
    if (rota === "/nuvemshop/callback") return await nsCallback(url);
    if (rota === "/nuvemshop/webhook") return await nsWebhook(req);
    if (rota === "/nuvemshop/lgpd") return json({ ok: true }); // não guardamos dados de clientes das lojas
    if (rota === "/shopify/callback") return await shCallback(url);
    if (rota === "/shopify/webhook") return await shWebhook(req);
    if (rota === "" || rota === "/") return await acao(req);
    return json({ erro: "não encontrado" }, 404);
  } catch (e) {
    console.error(e);
    return rota.endsWith("/callback") ? voltar(false, "Erro ao conectar. Tente de novo.") : json({ erro: String(e) }, 500);
  }
});
