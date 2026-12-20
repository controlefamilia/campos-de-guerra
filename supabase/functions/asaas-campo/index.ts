// Pix do ingresso direto na conta Asaas de cada campo (o Comando cola a própria chave; nada passa pela conta da plataforma).
// POST { acao: 'status' | 'conectar' | 'modo' | 'desconectar', campo_id }  → só quem gerencia a equipe do campo
// POST { acao: 'pagar' | 'consultar', ingresso_id, cpf? }                  → quem comprou o ingresso
// POST { acao: 'pagar_locacao' | 'consultar_locacao', locacao_id, metodo?, cpf? } → o operador paga o aluguel online
// POST /asaas-campo/webhook/<campo_id>                                     → aviso do Asaas do campo (cabeçalho asaas-access-token)
// A chave de API do campo fica criptografada na tabela campo_asaas (só o servidor lê e só esta função abre). Ela nunca volta para o navegador.
import { createClient } from "jsr:@supabase/supabase-js@2";
import QRCode from "npm:qrcode@1.5.4";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const adm = createClient(URL_SB, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const SITE = URL_SB.includes("cfofwpyaeotdecbractt") ? "https://airsoftbasebrasil.com.br" : "https://teste.airsoftbasebrasil.com.br";
const API: Record<string, string> = { producao: "https://api.asaas.com/v3", sandbox: "https://api-sandbox.asaas.com/v3" };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const erro = (m: string, s = 400) => json({ erro: m }, s);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const soDigitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const iguais = (a: string, b: string) => { if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const escH = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
// A chave de API do campo é guardada criptografada (AES-GCM). No banco fica só o texto embaralhado;
// só esta função, com o segredo do servidor, consegue abrir. Nem quem olha o banco vê a chave.
let cripto: CryptoKey | null = null;
async function chaveCripto() {
  if (cripto) return cripto;
  const base = new TextEncoder().encode(Deno.env.get("CHAVE_CRIPTO_CAMPOS") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const mat = await crypto.subtle.importKey("raw", base, "HKDF", false, ["deriveKey"]);
  cripto = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("airsoftbasebrasil-campo-asaas"), info: new Uint8Array() },
    mat, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return cripto;
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function cifrar(texto: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await chaveCripto(), new TextEncoder().encode(texto)));
  return `v1:${b64(iv)}:${b64(ct)}`;
}
async function decifrar(guardado: string) {
  const [v, iv, ct] = String(guardado).split(":");
  if (v !== "v1") throw new Error("Conexão antiga: conecte o Asaas de novo.");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(iv) }, await chaveCripto(), deB64(ct)));
}
// Lê a configuração do campo já com a chave aberta (só na memória da função)
async function configCampo(campo: string) {
  const { data } = await adm.from("campo_asaas").select("*").eq("campo_id", campo).maybeSingle();
  if (!data) return null;
  try { return { ...data, chave_api: await decifrar(data.chave_api) }; } catch { return null; }
}
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

async function asaas(ambiente: string, chave: string, caminho: string, metodo = "GET", corpo?: unknown) {
  const r = await fetch(API[ambiente] + caminho, {
    method: metodo, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(15000),
    headers: { access_token: chave, "Content-Type": "application/json", "User-Agent": "AirsoftBaseBrasil" },
  });
  const texto = await r.text();
  let dados: any = null; try { dados = texto ? JSON.parse(texto) : null; } catch { dados = null; }
  if (!r.ok) {
    const e = new Error(dados?.errors?.map((x: any) => x.description).join(" ") || `Asaas respondeu ${r.status}`) as Error & { status?: number };
    e.status = r.status; throw e;
  }
  return dados;
}

async function usuario(req: Request) {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await adm.auth.getUser(jwt);
  if (!data?.user) return null;
  const doUsuario = createClient(URL_SB, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false } });
  return { user: data.user, sb: doUsuario };
}

async function podeConfigurar(u: any, campo: string) {
  const { data } = await u.sb.rpc("gerente_do_campo", { p_campo: campo });
  if (data === true) return true;
  const { data: p } = await adm.from("profiles").select("papel").eq("id", u.user.id).maybeSingle();
  return p?.papel === "admin";
}

/* ---------------- Configuração pelo Comando ---------------- */
async function status(campo: string) {
  const [{ data: c }, { data: cf }, { data: ult }] = await Promise.all([
    adm.from("campo_asaas").select("ambiente, conta_nome, conta_documento, ativo, conectado_em, webhook_id").eq("campo_id", campo).maybeSingle(),
    adm.from("campos").select("pix_automatico").eq("id", campo).maybeSingle(),
    adm.from("ingresso_cobrancas").select("divisao_ok").eq("campo_id", campo).not("divisao_ok", "is", null).order("criado_em", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!c) return { conectado: false, automatico: false };
  const doc = String(c.conta_documento ?? "");
  return { conectado: true, ambiente: c.ambiente, conta_nome: c.conta_nome, conta_documento: doc ? `${doc.length > 11 ? "CNPJ" : "CPF"} final ${doc.slice(-4)}` : null,
    conectado_em: c.conectado_em, aviso_ligado: !!c.webhook_id, automatico: !!cf?.pix_automatico, split: ult ? ult.divisao_ok : null };
}

async function conectar(u: any, campo: string, chaveBruta: string) {
  const chave = String(chaveBruta ?? "").trim();
  if (chave.length < 30 || /\s/.test(chave)) return erro("Cole a chave de API completa do Asaas (começa com $aact_).");
  const ambientes = chave.startsWith("$aact_prod_") ? ["producao"] : chave.startsWith("$aact_hmlg_") ? ["sandbox"] : ["producao", "sandbox"];
  let ambiente = "", conta: any = null;
  for (const amb of ambientes) {
    try { await asaas(amb, chave, "/finance/balance"); ambiente = amb; break; } catch (e) { if ((e as any).status !== 401) return erro("O Asaas não aceitou a chave: " + (e as Error).message); }
  }
  if (!ambiente) return erro("O Asaas não reconheceu esta chave. Gere uma nova em Integrações > Chaves de API e cole de novo.");
  try { conta = await asaas(ambiente, chave, "/myAccount/commercialInfo"); } catch { conta = null; }
  const { data: antigo } = await adm.from("campo_asaas").select("aviso_token").eq("campo_id", campo).maybeSingle();
  const { data: novo, error } = await adm.from("campo_asaas").upsert({ campo_id: campo, chave_api: await cifrar(chave), ambiente, conta_nome: conta?.companyName || conta?.name || null,
    conta_documento: soDigitos(conta?.cpfCnpj) || null, ativo: true, conectado_por: u.user.id, atualizado_em: new Date().toISOString(),
    ...(antigo ? {} : { conectado_em: new Date().toISOString() }) }).select("aviso_token").single();
  if (error) return erro("Não foi possível salvar a conexão: " + error.message, 500);
  // Aviso automático de pagamento: o Asaas do campo avisa esta função quando o Pix cai
  let webhookId: string | null = null, avisoErro: string | null = null;
  const destino = `${URL_SB}/functions/v1/asaas-campo/webhook/${campo}`;
  const corpo = { name: "Airsoft Base Brasil (ingressos)", url: destino, email: u.user.email, enabled: true, interrupted: false, apiVersion: 3,
    authToken: novo.aviso_token, sendType: "SEQUENTIALLY", events: ["PAYMENT_RECEIVED", "PAYMENT_CONFIRMED", "PAYMENT_REFUNDED", "PAYMENT_DELETED"] };
  try {
    const lista = await asaas(ambiente, chave, "/webhooks?limit=100");
    const ja = (lista?.data ?? []).find((w: any) => w.url === destino);
    const w = ja ? await asaas(ambiente, chave, `/webhooks/${ja.id}`, "PUT", corpo) : await asaas(ambiente, chave, "/webhooks", "POST", corpo);
    webhookId = w?.id ?? ja?.id ?? null;
  } catch (e) { avisoErro = (e as Error).message; }
  await adm.from("campo_asaas").update({ webhook_id: webhookId }).eq("campo_id", campo);
  await adm.from("campos").update({ pix_automatico: true }).eq("id", campo);
  return json({ ...(await status(campo)), aviso_erro: avisoErro });
}

async function desconectar(campo: string) {
  const c = await configCampo(campo);
  if (c?.webhook_id) { try { await asaas(c.ambiente, c.chave_api, `/webhooks/${c.webhook_id}`, "DELETE"); } catch { /* a chave pode ter sido apagada lá */ } }
  await adm.from("campo_asaas").delete().eq("campo_id", campo);
  await adm.from("campos").update({ pix_automatico: false }).eq("id", campo);
  return json(await status(campo));
}

/* ---------------- Pagamento do ingresso ---------------- */
async function compraDoUsuario(uid: string, ingressoId: string) {
  const { data: i } = await adm.from("ingressos").select("id, compra_id, cliente_id, comprador_id, evento_id, evento:eventos(titulo, data_inicio, status, campo_id)").eq("id", ingressoId).maybeSingle();
  if (!i || (i.comprador_id || i.cliente_id) !== uid) return null;
  const chave = i.compra_id || i.id;
  const sel = adm.from("ingressos").select("id, valor_centavos, status, forma_pagamento, cliente_id, comprador_id, participante_nome, codigo");
  const { data: todos } = await (i.compra_id ? sel.eq("compra_id", i.compra_id) : sel.eq("id", i.id));
  const meus = (todos ?? []).filter((x: any) => (x.comprador_id || x.cliente_id) === uid);
  return { i, chave, meus, pendentes: meus.filter((x: any) => x.status === "aguardando_pagamento" && x.forma_pagamento === "pix") };
}

const STATUS_PAGO = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];

// Taxa Administrativa do Site: o que o Asaas desconta de cada forma de pagamento.
// O operador paga ingresso + taxa; depois do desconto do Asaas, o campo fica com o valor do ingresso.
const TAXAS: Record<string, { fixo: number; pct: number }> = { pix: { fixo: 215, pct: 0 }, debito: { fixo: 35, pct: 0.0189 }, credito: { fixo: 49, pct: 0.0299 } };
// Taxa da plataforma por ingresso (ou por aluguel), dentro da "Taxa Administrativa do Site". Desligada por enquanto (decisão de 20/12/2026);
// quando voltar, entra pela divisão automática do Asaas para a carteira da plataforma.
const TAXA_PLATAFORMA = 0;
function comTaxa(centavos: number, metodo: string, qtd = 1) {
  const t = TAXAS[metodo] ?? TAXAS.pix;
  const plataforma = TAXA_PLATAFORMA * Math.max(1, qtd);
  const total = Math.ceil((centavos + t.fixo + plataforma) / (1 - t.pct));
  return { ingressos: centavos, taxa: total - centavos, total, plataforma };
}
// Carteira da plataforma no mesmo ambiente do campo (sandbox ou produção). Sem carteira, a cobrança sai sem divisão.
let carteiras: Record<string, string> | null = null;
async function carteiraPlataforma(ambiente: string) {
  if (!carteiras) { const { data } = await adm.from("asaas_config").select("wallet_sandbox, wallet_producao").eq("id", 1).maybeSingle(); carteiras = { sandbox: data?.wallet_sandbox ?? "", producao: data?.wallet_producao ?? "" }; }
  return carteiras[ambiente === "producao" ? "producao" : "sandbox"] || "";
}
// Cria a cobrança com a divisão; se o Asaas recusar só por causa da divisão, cria sem ela para não perder a venda.
// Devolve o pagamento e se a divisão entrou (fica registrado na cobrança para o Admin acompanhar).
async function cobrarComDivisao(cfg: any, corpo: any, plataforma: number) {
  const carteira = await carteiraPlataforma(cfg.ambiente);
  if (carteira && plataforma > 0) {
    try { const p = await asaas(cfg.ambiente, cfg.chave_api, "/payments", "POST", { ...corpo, split: [{ walletId: carteira, fixedValue: plataforma / 100 }] }); return { ...p, _dividiu: true }; }
    catch (e) { if (!/split|wallet|carteira|divis/i.test((e as Error).message)) throw e; console.error("divisão recusada", (e as Error).message); }
  }
  const p = await asaas(cfg.ambiente, cfg.chave_api, "/payments", "POST", corpo);
  return { ...p, _dividiu: false };
}
const NOMES_METODO: Record<string, string> = { pix: "Pix", debito: "cartão de débito", credito: "cartão de crédito" };

async function pagar(u: any, d: any) {
  if (!UUID.test(String(d?.ingresso_id ?? ""))) return erro("Ingresso inválido.");
  const c = await compraDoUsuario(u.user.id, d.ingresso_id);
  if (!c) return erro("Ingresso não encontrado.", 404);
  if (c.i.evento?.status === "cancelado") return erro("Este jogo foi cancelado.");
  const campo = c.i.evento.campo_id;
  const [{ data: cfg }, { data: cp }] = await Promise.all([
    configCampo(campo).then((data) => ({ data })),
    adm.from("campos").select("nome, pix_automatico").eq("id", campo).maybeSingle(),
  ]);
  if (!cfg || !cp?.pix_automatico) return erro("Este campo não usa o pagamento automático. Pague pela chave Pix do campo e envie o comprovante.");
  const metodo = ["pix", "debito", "credito"].includes(d?.metodo) ? d.metodo : "pix";
  // Cobrança já criada para esta compra: devolve a mesma (e confere se já foi paga)
  const { data: ja } = await adm.from("ingresso_cobrancas").select("*").eq("compra_id", c.chave).eq("status", "pendente").order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (ja) {
    const r = await conferir(ja, cfg);
    if (r.status !== "pendente") return json(await resposta(r));
    const soma = c.pendentes.reduce((s: number, x: any) => s + x.valor_centavos, 0);
    if (comTaxa(soma, metodo, c.pendentes.length).total === ja.valor_centavos && (ja.metodo || "pix") === metodo) return json(await resposta(r));
    try { await asaas(cfg.ambiente, cfg.chave_api, `/payments/${ja.asaas_pagamento_id}`, "DELETE"); } catch { /* segue */ }
    await adm.from("ingresso_cobrancas").update({ status: "cancelado" }).eq("id", ja.id);
  }
  if (!c.pendentes.length) return erro("Não há ingresso aguardando pagamento nesta compra.");
  const soma = c.pendentes.reduce((s: number, x: any) => s + x.valor_centavos, 0);
  if (soma < 500) return erro("O valor mínimo para pagamento online é R$ 5,00. Pague pela chave Pix do campo.");
  const conta = comTaxa(soma, metodo, c.pendentes.length), total = conta.total;
  const cpf = soDigitos(d?.cpf);
  if (cpf.length !== 11 && cpf.length !== 14) return erro(`Informe o CPF de quem está pagando (o Asaas exige para gerar o pagamento por ${NOMES_METODO[metodo]}).`, 422);
  const { data: perfil } = await adm.from("profiles").select("nome, email, telefone").eq("id", u.user.id).maybeSingle();
  try {
    const busca = await asaas(cfg.ambiente, cfg.chave_api, `/customers?cpfCnpj=${cpf}&limit=1`);
    const cliente = busca?.data?.[0] ?? await asaas(cfg.ambiente, cfg.chave_api, "/customers", "POST", {
      name: perfil?.nome || u.user.email, cpfCnpj: cpf, email: perfil?.email || u.user.email, mobilePhone: soDigitos(perfil?.telefone) || undefined, notificationDisabled: true });
    const n = c.pendentes.length;
    const reais = (x: number) => "R$ " + (x / 100).toFixed(2).replace(".", ",");
    const p = await cobrarComDivisao(cfg, {
      customer: cliente.id, billingType: metodo === "pix" ? "PIX" : "CREDIT_CARD", value: total / 100, dueDate: hoje(), externalReference: c.chave,
      description: `${n} ${n > 1 ? "ingressos" : "ingresso"} ${reais(conta.ingressos)} + Taxa Administrativa do Site ${reais(conta.taxa)} · ${c.i.evento.titulo} · Airsoft Base Brasil`.slice(0, 500) }, conta.plataforma);
    const q = metodo === "pix" ? await asaas(cfg.ambiente, cfg.chave_api, `/payments/${p.id}/pixQrCode`) : null;
    const { data: nova, error } = await adm.from("ingresso_cobrancas").insert({ compra_id: c.chave, campo_id: campo, evento_id: c.i.evento_id, asaas_pagamento_id: p.id,
      valor_centavos: total, ingressos_centavos: conta.ingressos, taxa_centavos: conta.taxa, plataforma_centavos: conta.plataforma, divisao_ok: p._dividiu, metodo,
      pix_copiaecola: q?.payload ?? null, pix_imagem: q?.encodedImage ?? null, invoice_url: p.invoiceUrl ?? null, ambiente: cfg.ambiente, criado_por: u.user.id }).select().single();
    if (error) throw new Error(error.message);
    return json(await resposta(nova));
  } catch (e) {
    return erro(`O Asaas do campo recusou o pagamento por ${NOMES_METODO[metodo]}: ` + (e as Error).message, 502);
  }
}

async function resposta(cob: any) {
  return { status: cob.status, valor_centavos: cob.valor_centavos, ingressos_centavos: cob.ingressos_centavos ?? cob.valor_centavos, taxa_centavos: cob.taxa_centavos ?? 0,
    metodo: cob.metodo || "pix", pix: cob.pix_copiaecola ? { copiaecola: cob.pix_copiaecola, imagem: cob.pix_imagem } : null,
    teste: cob.ambiente === "sandbox", pagina: cob.invoice_url };
}

// Confere no Asaas do campo e, se foi pago, libera os ingressos e manda o e-mail
async function conferir(cob: any, cfg?: any) {
  if (cob.status !== "pendente") return cob;
  const conf = cfg ?? await configCampo(cob.campo_id);
  if (!conf) return cob;
  try {
    const p = await asaas(conf.ambiente, conf.chave_api, `/payments/${cob.asaas_pagamento_id}`);
    if (STATUS_PAGO.includes(p?.status)) return await liberar(cob);
    if (p?.deleted) { await adm.from("ingresso_cobrancas").update({ status: "cancelado" }).eq("id", cob.id); return { ...cob, status: "cancelado" }; }
  } catch { /* mantém pendente */ }
  return cob;
}

async function liberar(cob: any) {
  // Marca a cobrança como paga uma vez só (evita e-mail repetido quando o aviso e a consulta chegam juntos)
  const { data: virou } = await adm.from("ingresso_cobrancas").update({ status: "pago", pago_em: new Date().toISOString() }).eq("id", cob.id).eq("status", "pendente").select().maybeSingle();
  if (!virou) return { ...cob, status: "pago" };
  await adm.rpc("confirmar_compra_asaas", { p_compra: cob.compra_id });
  await emailIngressos(cob.compra_id).catch((e) => console.error("e-mail do ingresso", e));
  return virou;
}

async function emailIngressos(chave: string) {
  const chaveResend = Deno.env.get("RESEND_API_KEY");
  if (!chaveResend) return;
  const sel = "id, codigo, status, participante_nome, cliente_id, comprador_id, valor_centavos, evento:eventos(titulo, data_inicio, campo:campos(nome, endereco, cidade, uf))";
  // Marca antes de enviar: quem chega primeiro (aviso do Asaas, confirmação manual, portaria) envia; os outros não repetem
  const { data: marcados } = await adm.from("ingressos").update({ email_enviado_em: new Date().toISOString() })
    .or(`compra_id.eq.${chave},id.eq.${chave}`).eq("status", "pago").is("email_enviado_em", null).select("id");
  if (!marcados?.length) return;
  const { data: lista } = await adm.from("ingressos").select(sel).in("id", marcados.map((x: any) => x.id));
  if (!lista?.length) return;
  const ids = [...new Set(lista.flatMap((x: any) => [x.comprador_id || x.cliente_id, x.cliente_id]))];
  const { data: pessoas } = await adm.from("profiles").select("id, nome, email").in("id", ids);
  const pessoa = (id: string) => (pessoas ?? []).find((p: any) => p.id === id);
  // Quem comprou recebe todos; cada titular com outro e-mail recebe o próprio
  const envios = new Map<string, any[]>();
  for (const x of lista) for (const id of new Set([x.comprador_id || x.cliente_id, x.cliente_id])) {
    const em = pessoa(id)?.email; if (!em) continue;
    if (!envios.has(em)) envios.set(em, []);
    if (id === (x.comprador_id || x.cliente_id) || !envios.get(em)!.includes(x)) envios.get(em)!.push(x);
  }
  const ev = lista[0].evento, campo = ev.campo;
  const quando = new Date(ev.data_inicio).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const de = ((Deno.env.get("EMAIL_REMETENTE") ?? "").includes("@airsoftbasebrasil.com.br") ? Deno.env.get("EMAIL_REMETENTE")! : "Airsoft Base Brasil <comando@airsoftbasebrasil.com.br>");
  for (const [para, itens] of envios) {
    const unicos = [...new Map(itens.map((x) => [x.id, x])).values()];
    const anexos = [], blocos = [];
    for (const [k, x] of unicos.entries()) {
      const png = await QRCode.toDataURL(String(x.codigo), { margin: 2, width: 320, errorCorrectionLevel: "M" });
      anexos.push({ filename: `qr-${k + 1}.png`, content: png.split(",")[1], content_id: `qr${k + 1}` });
      blocos.push(`<tr><td style="padding:14px;border:1px solid #3A4234;border-radius:10px;text-align:center">
        <img src="cid:qr${k + 1}" width="200" height="200" alt="QR Code de entrada" style="background:#fff;border-radius:8px;padding:6px">
        <p style="margin:8px 0 0;color:#E0D6C4;font-weight:bold">${escH(x.participante_nome || pessoa(x.cliente_id)?.nome || "Participante")}</p>
        <p style="margin:2px 0 0;color:#A09D90;font-size:12px">Código ${String(x.codigo).slice(0, 8).toUpperCase()}</p></td></tr>`);
    }
    const html = `<div style="font-family:Arial,sans-serif;background:#10120F;color:#E8E1D2;padding:28px"><div style="max-width:560px;margin:auto;background:#191C17;border:1px solid #3A4234;border-radius:14px;padding:26px">
      <h1 style="font-size:22px;margin:0 0 6px;color:#E0D6C4">Pagamento confirmado. Sua vaga está garantida!</h1>
      <p style="margin:0 0 16px;color:#A09D90">${escH(ev.titulo)} · ${escH(campo?.nome)}</p>
      <p style="margin:0 0 4px"><b>Quando:</b> ${escH(quando)}</p>
      ${campo?.endereco ? `<p style="margin:0 0 16px"><b>Onde:</b> ${escH(campo.endereco)}${campo.cidade ? ` · ${escH(campo.cidade)}${campo.uf ? "/" + escH(campo.uf) : ""}` : ""}</p>` : ""}
      <p>Mostre ${unicos.length > 1 ? "cada QR Code" : "este QR Code"} na portaria do campo. Cada participante tem o seu.</p>
      <table style="width:100%;border-collapse:separate;border-spacing:0 10px">${blocos.join("")}</table>
      <p style="text-align:center;margin:20px 0 6px"><a href="${SITE}/#/ingressos" style="background:#B5A181;color:#10120F;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;display:inline-block">Ver meus ingressos no site</a></p>
      <p style="font-size:12px;color:#A09D90;margin-top:16px">O pagamento caiu direto na conta do campo pelo Asaas. Dúvidas sobre o jogo: fale com a organização do campo.</p></div></div>`;
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${chaveResend}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: de, to: [para], subject: `Ingresso confirmado: ${ev.titulo}`, html, attachments: anexos }) });
    if (!r.ok) console.error("Resend", r.status, await r.text());
  }
}

async function emailReserva(chave: string) {
  const chaveResend = Deno.env.get("RESEND_API_KEY");
  if (!chaveResend) return;
  const { data: marcados } = await adm.from("ingressos").update({ email_reserva_em: new Date().toISOString() })
    .or(`compra_id.eq.${chave},id.eq.${chave}`).eq("status", "aguardando_pagamento").is("email_reserva_em", null).select("id");
  if (!marcados?.length) return;
  const { data: lista } = await adm.from("ingressos").select("id, participante_nome, cliente_id, comprador_id, valor_centavos, forma_pagamento, expira_em, evento:eventos(titulo, data_inicio, campo:campos(nome, cidade, uf))").in("id", marcados.map((x: any) => x.id));
  if (!lista?.length) return;
  const dono = lista[0].comprador_id || lista[0].cliente_id;
  const { data: pessoas } = await adm.from("profiles").select("id, nome, email").in("id", [...new Set(lista.flatMap((x: any) => [dono, x.cliente_id]))]);
  const nomeDe = (id: string) => (pessoas ?? []).find((p: any) => p.id === id)?.nome;
  const para = (pessoas ?? []).find((p: any) => p.id === dono)?.email;
  if (!para) return;
  const ev = lista[0].evento, campo = ev.campo;
  const quando = new Date(ev.data_inicio).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const total = lista.reduce((t: number, x: any) => t + (x.valor_centavos || 0), 0);
  const forma = ({ pix: "Pix", dinheiro: "Dinheiro na portaria", debito: "Cartão de débito", credito: "Cartão de crédito" } as Record<string, string>)[lista[0].forma_pagamento] || lista[0].forma_pagamento;
  const nomes = lista.map((x: any) => `<li>${escH(x.participante_nome || nomeDe(x.cliente_id) || "Participante")}</li>`).join("");
  const de = ((Deno.env.get("EMAIL_REMETENTE") ?? "").includes("@airsoftbasebrasil.com.br") ? Deno.env.get("EMAIL_REMETENTE")! : "Airsoft Base Brasil <comando@airsoftbasebrasil.com.br>");
  const html = `<div style="font-family:Arial,sans-serif;background:#10120F;color:#E8E1D2;padding:28px"><div style="max-width:560px;margin:auto;background:#191C17;border:1px solid #3A4234;border-radius:14px;padding:26px">
    <h1 style="font-size:22px;margin:0 0 6px;color:#E0D6C4">Recebemos a sua reserva</h1>
    <p style="margin:0 0 16px;color:#A09D90">${escH(ev.titulo)} · ${escH(campo?.nome)}</p>
    <p style="margin:0 0 4px"><b>Quando:</b> ${escH(quando)}</p>
    <p style="margin:0 0 4px"><b>Pagamento:</b> ${escH(forma)} · ${(total / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
    <p style="margin:12px 0 4px"><b>Participantes:</b></p><ul style="margin:0 0 12px">${nomes}</ul>
    <p>${lista[0].forma_pagamento === "dinheiro" ? "Pague na portaria no dia do jogo. Assim que o campo confirmar, o ingresso com o QR Code chega no site, no app e aqui no seu e-mail." : "Assim que o pagamento for confirmado, o ingresso com o QR Code chega no site, no app e aqui no seu e-mail."}</p>
    <p style="text-align:center;margin:20px 0 6px"><a href="${SITE}/#/ingressos" style="background:#B5A181;color:#10120F;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;display:inline-block">Ver meus ingressos</a></p></div></div>`;
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${chaveResend}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: de, to: [para], subject: `Reserva recebida: ${ev.titulo}`, html }) });
  if (!r.ok) console.error("Resend", r.status, await r.text());
}

// Chamado pelo banco quando um ingresso é reservado ou confirmado (cabeçalho x-segredo = config_privada.segredo_interno)
async function interno(req: Request) {
  const { data: cfg } = await adm.from("config_privada").select("valor").eq("chave", "segredo_interno").maybeSingle();
  if (!cfg?.valor || !iguais(req.headers.get("x-segredo") ?? "", cfg.valor)) return erro("não autorizado", 401);
  const d = await req.json().catch(() => ({}));
  if (!UUID.test(String(d?.chave ?? ""))) return erro("Compra inválida.");
  if (d.tipo === "pago") await emailIngressos(d.chave);
  else if (d.tipo === "reserva") await emailReserva(d.chave);
  return json({ ok: true });
}

async function consultar(u: any, d: any) {
  if (!UUID.test(String(d?.ingresso_id ?? ""))) return erro("Ingresso inválido.");
  const c = await compraDoUsuario(u.user.id, d.ingresso_id);
  if (!c) return erro("Ingresso não encontrado.", 404);
  const { data: cob } = await adm.from("ingresso_cobrancas").select("*").eq("compra_id", c.chave).in("status", ["pendente", "pago"]).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (!cob) return json({ status: "sem_cobranca" });
  return json(await resposta(await conferir(cob)));
}

/* ---------------- Pagamento online do aluguel de equipamentos ---------------- */
async function locacaoDoUsuario(uid: string, id: string) {
  const { data } = await adm.from("locacoes").select("id, campo_id, cliente_id, total_centavos, pago, status, pagamento_modo, expira_em, campo:campos(nome, pix_automatico)").eq("id", id).maybeSingle();
  return data && data.cliente_id === uid ? data : null;
}
const respostaLoc = (cob: any) => ({ status: cob.status, valor_centavos: cob.valor_centavos, aluguel_centavos: cob.aluguel_centavos, taxa_centavos: cob.taxa_centavos ?? 0,
  metodo: cob.metodo || "pix", pix: cob.pix_copiaecola ? { copiaecola: cob.pix_copiaecola, imagem: cob.pix_imagem } : null, teste: cob.ambiente === "sandbox", pagina: cob.invoice_url });

async function conferirLoc(cob: any, cfg?: any) {
  if (cob.status !== "pendente") return cob;
  const conf = cfg ?? await configCampo(cob.campo_id);
  if (!conf) return cob;
  try {
    const p = await asaas(conf.ambiente, conf.chave_api, `/payments/${cob.asaas_pagamento_id}`);
    if (STATUS_PAGO.includes(p?.status)) return await liberarLoc(cob);
    if (p?.deleted) { await adm.from("locacao_cobrancas").update({ status: "cancelado" }).eq("id", cob.id); return { ...cob, status: "cancelado" }; }
  } catch { /* mantém pendente */ }
  return cob;
}
async function liberarLoc(cob: any) {
  const { data: virou } = await adm.from("locacao_cobrancas").update({ status: "pago", pago_em: new Date().toISOString() }).eq("id", cob.id).eq("status", "pendente").select().maybeSingle();
  if (!virou) return { ...cob, status: "pago" };
  await adm.rpc("confirmar_locacao_asaas", { p_locacao: cob.locacao_id, p_metodo: cob.metodo || "pix" });
  return virou;
}

async function pagarLocacao(u: any, d: any) {
  if (!UUID.test(String(d?.locacao_id ?? ""))) return erro("Aluguel inválido.");
  const l: any = await locacaoDoUsuario(u.user.id, d.locacao_id);
  if (!l) return erro("Aluguel não encontrado.", 404);
  if (l.status === "cancelado") return erro("Esta reserva foi cancelada.");
  const cfg = await configCampo(l.campo_id);
  if (!cfg || !l.campo?.pix_automatico) return erro("Este campo não recebe pagamento online. Pague na loja do campo.");
  const metodo = ["pix", "debito", "credito"].includes(d?.metodo) ? d.metodo : "pix";
  const { data: ja } = await adm.from("locacao_cobrancas").select("*").eq("locacao_id", l.id).in("status", ["pendente", "pago"]).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (ja) {
    const r = await conferirLoc(ja, cfg);
    if (r.status === "pago") return json(respostaLoc(r));
    if (r.status === "pendente" && (ja.metodo || "pix") === metodo && ja.aluguel_centavos === l.total_centavos) return json(respostaLoc(r));
    if (r.status === "pendente") {
      try { await asaas(cfg.ambiente, cfg.chave_api, `/payments/${ja.asaas_pagamento_id}`, "DELETE"); } catch { /* segue */ }
      await adm.from("locacao_cobrancas").update({ status: "cancelado" }).eq("id", ja.id);
    }
  }
  if (l.pago) return erro("Este aluguel já está pago.");
  if (l.expira_em && new Date(l.expira_em).getTime() < Date.now()) {
    await adm.rpc("expirar_reservas_pendentes", { p_campo: l.campo_id });
    return erro("O prazo de 30 minutos para pagar acabou e a reserva caiu. Faça uma nova reserva na página do campo.");
  }
  if (l.total_centavos < 500) return erro("O valor mínimo para pagamento online é R$ 5,00. Pague na loja do campo.");
  const conta = comTaxa(l.total_centavos, metodo);
  const cpf = soDigitos(d?.cpf);
  if (cpf.length !== 11 && cpf.length !== 14) return erro(`Informe o CPF de quem está pagando (o Asaas exige para gerar o pagamento por ${NOMES_METODO[metodo]}).`, 422);
  const { data: perfil } = await adm.from("profiles").select("nome, email, telefone").eq("id", u.user.id).maybeSingle();
  const reais = (x: number) => "R$ " + (x / 100).toFixed(2).replace(".", ",");
  try {
    const busca = await asaas(cfg.ambiente, cfg.chave_api, `/customers?cpfCnpj=${cpf}&limit=1`);
    const cliente = busca?.data?.[0] ?? await asaas(cfg.ambiente, cfg.chave_api, "/customers", "POST", {
      name: perfil?.nome || u.user.email, cpfCnpj: cpf, email: perfil?.email || u.user.email, mobilePhone: soDigitos(perfil?.telefone) || undefined, notificationDisabled: true });
    const p = await cobrarComDivisao(cfg, {
      customer: cliente.id, billingType: metodo === "pix" ? "PIX" : "CREDIT_CARD", value: conta.total / 100, dueDate: hoje(), externalReference: "aluguel:" + l.id,
      description: `Aluguel de equipamentos ${reais(conta.ingressos)} + Taxa Administrativa do Site ${reais(conta.taxa)} · ${l.campo?.nome ?? ""} · Airsoft Base Brasil`.slice(0, 500) }, conta.plataforma);
    const q = metodo === "pix" ? await asaas(cfg.ambiente, cfg.chave_api, `/payments/${p.id}/pixQrCode`) : null;
    const { data: nova, error } = await adm.from("locacao_cobrancas").insert({ locacao_id: l.id, campo_id: l.campo_id, asaas_pagamento_id: p.id,
      valor_centavos: conta.total, aluguel_centavos: conta.ingressos, taxa_centavos: conta.taxa, plataforma_centavos: conta.plataforma, divisao_ok: p._dividiu, metodo,
      pix_copiaecola: q?.payload ?? null, pix_imagem: q?.encodedImage ?? null, invoice_url: p.invoiceUrl ?? null, ambiente: cfg.ambiente, criado_por: u.user.id }).select().single();
    if (error) throw new Error(error.message);
    return json(respostaLoc(nova));
  } catch (e) {
    return erro(`O Asaas do campo recusou o pagamento por ${NOMES_METODO[metodo]}: ` + (e as Error).message, 502);
  }
}

async function consultarLocacao(u: any, d: any) {
  if (!UUID.test(String(d?.locacao_id ?? ""))) return erro("Aluguel inválido.");
  const l: any = await locacaoDoUsuario(u.user.id, d.locacao_id);
  if (!l) return erro("Aluguel não encontrado.", 404);
  const { data: cob } = await adm.from("locacao_cobrancas").select("*").eq("locacao_id", l.id).in("status", ["pendente", "pago"]).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (!cob) return json({ status: l.pago ? "pago" : "nenhum" });
  return json(respostaLoc(await conferirLoc(cob)));
}

async function webhook(req: Request, campo: string) {
  if (!UUID.test(campo)) return erro("não encontrado", 404);
  const { data: cfg } = await adm.from("campo_asaas").select("aviso_token").eq("campo_id", campo).maybeSingle();
  if (!cfg || !iguais(req.headers.get("asaas-access-token") ?? "", cfg.aviso_token)) return erro("não autorizado", 401);
  const corpo = await req.json().catch(() => null);
  const p = corpo?.payment;
  if (!p?.id) return json({ ok: true });
  const { data: cob } = await adm.from("ingresso_cobrancas").select("*").eq("asaas_pagamento_id", p.id).eq("campo_id", campo).maybeSingle();
  if (!cob) {
    const { data: cl } = await adm.from("locacao_cobrancas").select("*").eq("asaas_pagamento_id", p.id).eq("campo_id", campo).maybeSingle();
    if (!cl) return json({ ok: true });
    if (STATUS_PAGO.includes(p.status) && cl.status === "pendente") await liberarLoc(cl);
    else if (corpo.event === "PAYMENT_REFUNDED" && cl.status === "pago") await adm.from("locacao_cobrancas").update({ status: "estornado" }).eq("id", cl.id);
    else if (corpo.event === "PAYMENT_DELETED" && cl.status === "pendente") await adm.from("locacao_cobrancas").update({ status: "cancelado" }).eq("id", cl.id);
    return json({ ok: true });
  }
  if (STATUS_PAGO.includes(p.status) && cob.status === "pendente") await liberar(cob);
  else if (corpo.event === "PAYMENT_REFUNDED" && cob.status === "pago") await adm.from("ingresso_cobrancas").update({ status: "estornado" }).eq("id", cob.id);
  else if (corpo.event === "PAYMENT_DELETED" && cob.status === "pendente") await adm.from("ingresso_cobrancas").update({ status: "cancelado" }).eq("id", cob.id);
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return erro("método não permitido", 405);
  try {
    const m = new URL(req.url).pathname.match(/\/webhook\/([^/]+)$/);
    if (m) return await webhook(req, m[1]);
    if (/\/interno$/.test(new URL(req.url).pathname)) return await interno(req);
    const u = await usuario(req);
    if (!u) return erro("Entre no sistema.", 401);
    const d = await req.json().catch(() => ({}));
    if (d?.acao === "pagar") return await pagar(u, d);
    if (d?.acao === "consultar") return await consultar(u, d);
    if (d?.acao === "pagar_locacao") return await pagarLocacao(u, d);
    if (d?.acao === "consultar_locacao") return await consultarLocacao(u, d);
    if (d?.acao === "carteira_plataforma") {
      // Admin Master: busca a carteira (walletId) da conta Asaas da plataforma e guarda para a divisão de R$ 0,40 por ingresso
      const { data: pf } = await adm.from("profiles").select("papel").eq("id", u.user.id).maybeSingle();
      if (pf?.papel !== "admin") return erro("Só o Admin Master pode fazer isso.", 403);
      const ambiente = (Deno.env.get("ASAAS_AMBIENTE") ?? "sandbox") === "producao" ? "producao" : "sandbox";
      let carteira = String(d?.carteira ?? "").trim();
      if (!carteira) {
        const chave = Deno.env.get("ASAAS_API_KEY") ?? "";
        if (!chave) return erro("A conta Asaas da plataforma ainda não está conectada.");
        const w = await asaas(ambiente, chave, "/wallets");
        carteira = w?.data?.[0]?.id ?? "";
        if (!carteira) return erro("O Asaas não devolveu a carteira da plataforma.");
      }
      if (!UUID.test(carteira)) return erro("Carteira inválida: confira o walletId.");
      await adm.from("asaas_config").update({ [ambiente === "producao" ? "wallet_producao" : "wallet_sandbox"]: carteira }).eq("id", 1);
      carteiras = null;
      return json({ ok: true, ambiente, carteira });
    }
    const campo = String(d?.campo_id ?? "");
    if (!UUID.test(campo)) return erro("Campo inválido.");
    if (!(await podeConfigurar(u, campo))) return erro("Só o Comando do campo pode mexer no recebimento.", 403);
    if (d.acao === "status") { const { data: lib } = await adm.rpc("campo_tem_recurso", { p_campo: campo, p_recurso: "pagamento_online" }); return json({ ...(await status(campo)), liberado: lib !== false }); }
    if (d.acao === "conectar" || (d.acao === "modo" && d.automatico)) {
      const { data: lib } = await adm.rpc("campo_tem_recurso", { p_campo: campo, p_recurso: "pagamento_online" });
      if (lib === false) return erro("O pagamento online automático faz parte do plano Sargento. Passe para o Sargento para liberar.", 403);
    }
    if (d.acao === "conectar") return await conectar(u, campo, d.chave);
    if (d.acao === "desconectar") return await desconectar(campo);
    if (d.acao === "modo") {
      const st = await status(campo);
      if (d.automatico && !st.conectado) return erro("Conecte a conta do Asaas antes.");
      await adm.from("campos").update({ pix_automatico: !!d.automatico }).eq("id", campo);
      return json(await status(campo));
    }
    if (d.acao === "simular_pago") {
      // Só no Sandbox: confirma o Pix de mentira, para testar a liberação e o e-mail
      const cfg = await configCampo(campo);
      if (cfg?.ambiente !== "sandbox") return erro("Simulação só existe com chave de Sandbox.");
      const { data: cob } = await adm.from("ingresso_cobrancas").select("*").eq("campo_id", campo).eq("status", "pendente").order("criado_em", { ascending: false }).limit(1).maybeSingle();
      const { data: cl } = await adm.from("locacao_cobrancas").select("*").eq("campo_id", campo).eq("status", "pendente").order("criado_em", { ascending: false }).limit(1).maybeSingle();
      if (cl && (!cob || cl.criado_em > cob.criado_em)) {
        await asaas("sandbox", cfg.chave_api, `/sandbox/payment/${cl.asaas_pagamento_id}/confirm`, "POST", {});
        return json(respostaLoc(await conferirLoc(cl, cfg)));
      }
      if (!cob) return erro("Nenhum Pix pendente neste campo.");
      await asaas("sandbox", cfg.chave_api, `/sandbox/payment/${cob.asaas_pagamento_id}/confirm`, "POST", {});
      return json(await resposta(await conferir(cob, cfg)));
    }
    return erro("Ação desconhecida.");
  } catch (e) {
    return erro((e as Error).message || "Falha inesperada.", 500);
  }
});
