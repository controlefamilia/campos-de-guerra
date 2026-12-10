// Recebimentos da plataforma pelo Asaas (só o Admin Master cria cobranças).
// POST { acao: 'status' | 'criar' | 'sincronizar' | 'cancelar' | 'ligar_avisos' } → exige login de Admin Master
// POST { acao: 'checkout', token }                                  → público: dados da página de pagamento
// POST /asaas/webhook                                               → avisos do Asaas (cabeçalho asaas-access-token)
// Segredos: ASAAS_API_KEY e ASAAS_AMBIENTE (sandbox | producao; sem ele, sandbox). O token dos avisos fica em asaas_config (só o servidor lê).
// O número do cartão nunca passa por aqui: crédito e débito são pagos na página segura do Asaas.
import { createClient } from "jsr:@supabase/supabase-js@2";

const AMBIENTE = (Deno.env.get("ASAAS_AMBIENTE") ?? "sandbox") === "producao" ? "producao" : "sandbox";
const API = AMBIENTE === "producao" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";
const CHAVE = Deno.env.get("ASAAS_API_KEY") ?? "";
const adm = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const erro = (m: string, s = 400) => json({ erro: m }, s);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iguais = (a: string, b: string) => { if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
let tokenAviso = "";
async function TOKEN() { if (!tokenAviso) { const { data } = await adm.from("asaas_config").select("aviso_token").eq("id", 1).maybeSingle(); tokenAviso = data?.aviso_token ?? ""; } return tokenAviso; }
const soDigitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");

async function asaas(caminho: string, metodo = "GET", corpo?: unknown) {
  const r = await fetch(API + caminho, {
    method: metodo, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(15000),
    headers: { access_token: CHAVE, "Content-Type": "application/json", "User-Agent": "AirsoftBaseBrasil" },
  });
  const texto = await r.text();
  let dados: any = null; try { dados = texto ? JSON.parse(texto) : null; } catch { dados = null; }
  if (!r.ok) {
    const msg = dados?.errors?.map((e: any) => e.description).join(" ") || `Asaas respondeu ${r.status}`;
    throw new Error(msg);
  }
  return dados;
}

const STATUS: Record<string, string> = {
  PENDING: "pendente", AWAITING_RISK_ANALYSIS: "pendente", AUTHORIZED: "pendente",
  RECEIVED: "pago", CONFIRMED: "pago", RECEIVED_IN_CASH: "pago",
  OVERDUE: "vencido",
  REFUNDED: "estornado", REFUND_REQUESTED: "estornado", REFUND_IN_PROGRESS: "estornado", CHARGEBACK_REQUESTED: "estornado", CHARGEBACK_DISPUTE: "estornado", AWAITING_CHARGEBACK_REVERSAL: "estornado",
};
const FORMA: Record<string, string> = { PIX: "pix", BOLETO: "boleto", CREDIT_CARD: "cartao", DEBIT_CARD: "cartao" };

// Atualiza a cobrança com o que o Asaas diz e, se foi paga, dá baixa na origem (contrato ou fatura de loja)
async function aplicar(cob: any, p: any, apagado = false) {
  const status = apagado || p?.deleted ? "cancelado" : (STATUS[p?.status] ?? cob.status);
  const pago = status === "pago";
  const quando = pago ? (p.clientPaymentDate || p.paymentDate || p.confirmedDate ? new Date((p.clientPaymentDate || p.paymentDate || p.confirmedDate) + "T12:00:00-03:00").toISOString() : new Date().toISOString()) : null;
  const forma = pago ? (FORMA[p.billingType] ?? "outro") : null;
  const mud = {
    status, forma_paga: forma, pago_em: quando, atualizado_em: new Date().toISOString(),
    valor_liquido_centavos: pago && p.netValue != null ? Math.round(Number(p.netValue) * 100) : null,
    comprovante_url: p?.transactionReceiptUrl ?? cob.comprovante_url ?? null,
    invoice_url: p?.invoiceUrl ?? cob.invoice_url, boleto_url: p?.bankSlipUrl ?? cob.boleto_url,
  };
  await adm.from("asaas_cobrancas").update(mud).eq("id", cob.id);
  if (pago && cob.status !== "pago") {
    if (cob.plataforma_cobranca_id) await adm.from("plataforma_cobrancas").update({ pago_em: quando, forma }).eq("id", cob.plataforma_cobranca_id).is("pago_em", null);
    if (cob.loja_fatura_id) await adm.from("loja_faturas").update({ pago_em: quando, forma }).eq("id", cob.loja_fatura_id).is("pago_em", null);
  }
  // Estorno: desfaz a baixa que o próprio Asaas tinha dado
  if (status === "estornado" && cob.status === "pago") {
    if (cob.plataforma_cobranca_id) await adm.from("plataforma_cobrancas").update({ pago_em: null, forma: null }).eq("id", cob.plataforma_cobranca_id);
    if (cob.loja_fatura_id) await adm.from("loja_faturas").update({ pago_em: null, forma: null }).eq("id", cob.loja_fatura_id);
  }
  return { ...cob, ...mud };
}

async function ehAdmin(req: Request) {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await adm.auth.getUser(jwt);
  if (!data?.user) return null;
  const { data: p } = await adm.from("profiles").select("papel").eq("id", data.user.id).maybeSingle();
  return p?.papel === "admin" ? data.user : null;
}

async function webhook(req: Request) {
  const tk = await TOKEN();
  if (!tk || !iguais(req.headers.get("asaas-access-token") ?? "", tk)) return erro("não autorizado", 401);
  const corpo = await req.json().catch(() => null);
  const p = corpo?.payment;
  if (!corpo?.event || !p?.id) return json({ ok: true });
  // Mesmo aviso duas vezes: ignora
  const idEvento = String(corpo.id ?? `${corpo.event}:${p.id}:${p.status}`);
  const { error: dup } = await adm.from("asaas_eventos").insert({ id: idEvento, evento: corpo.event, pagamento_id: p.id, corpo });
  if (dup) return json({ ok: true, repetido: true });
  const { data: cob } = await adm.from("asaas_cobrancas").select("*").eq("asaas_pagamento_id", p.id).maybeSingle();
  if (cob) await aplicar(cob, p, corpo.event === "PAYMENT_DELETED");
  return json({ ok: true });
}

async function checkout(token: string) {
  if (!UUID.test(token)) return erro("Link de pagamento inválido.", 404);
  let { data: cob } = await adm.from("asaas_cobrancas").select("*").eq("token", token).maybeSingle();
  if (!cob || !cob.asaas_pagamento_id) return erro("Cobrança não encontrada.", 404);
  // Confere a situação direto no Asaas (o aviso pode ainda não ter chegado)
  if (["pendente", "vencido"].includes(cob.status)) {
    try { cob = await aplicar(cob, await asaas(`/payments/${cob.asaas_pagamento_id}`)); } catch { /* mostra o que temos */ }
  }
  let pix = null, linhaBoleto = null;
  if (["pendente", "vencido"].includes(cob.status)) {
    const [q, b] = await Promise.allSettled([asaas(`/payments/${cob.asaas_pagamento_id}/pixQrCode`), asaas(`/payments/${cob.asaas_pagamento_id}/identificationField`)]);
    if (q.status === "fulfilled" && q.value?.payload) pix = { imagem: q.value.encodedImage, copiaecola: q.value.payload, expira: q.value.expirationDate };
    if (b.status === "fulfilled" && b.value?.identificationField) linhaBoleto = b.value.identificationField;
  }
  return json({
    descricao: cob.descricao, valor_centavos: cob.valor_centavos, vencimento: cob.vencimento, status: cob.status,
    cliente: String(cob.cliente_nome).split(" ")[0], forma_paga: cob.forma_paga, pago_em: cob.pago_em,
    pagina_segura: cob.invoice_url, boleto_url: cob.boleto_url, linha_boleto: linhaBoleto, pix, comprovante: cob.comprovante_url,
    teste: AMBIENTE === "sandbox",
  });
}

async function criar(dados: any, user: any) {
  const doc = soDigitos(dados?.cliente?.documento);
  const nome = String(dados?.cliente?.nome ?? "").trim();
  const valor = Math.round(Number(dados?.valor_centavos));
  const venc = String(dados?.vencimento ?? "");
  const descricao = String(dados?.descricao ?? "").trim();
  if (nome.length < 3) return erro("Informe o nome de quem vai pagar.");
  if (doc.length !== 11 && doc.length !== 14) return erro("Informe um CPF (11 números) ou CNPJ (14 números) válido.");
  if (!Number.isFinite(valor) || valor < 500) return erro("O valor mínimo de uma cobrança no Asaas é R$ 5,00.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(venc) || venc < new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)) return erro("O vencimento precisa ser hoje ou uma data futura.");
  if (descricao.length < 3) return erro("Escreva uma descrição para a cobrança.");
  const origem = ["plataforma", "loja"].includes(dados?.origem) ? dados.origem : "avulsa";
  const idOrigem = UUID.test(String(dados?.id_origem ?? "")) ? dados.id_origem : null;
  if (origem !== "avulsa" && !idOrigem) return erro("Cobrança de origem não informada.");
  const categoria = ["mensalidade", "comissao", "patrocinio", "campo", "loja", "outro"].includes(dados?.categoria) ? dados.categoria : "outro";
  // Já existe link aberto para esta mesma origem: devolve o mesmo
  if (idOrigem) {
    const col = origem === "plataforma" ? "plataforma_cobranca_id" : "loja_fatura_id";
    const { data: ja } = await adm.from("asaas_cobrancas").select("*").eq(col, idOrigem).in("status", ["pendente", "vencido"]).maybeSingle();
    if (ja) return json({ cobranca: ja, reaproveitada: true });
  }
  const email = String(dados?.cliente?.email ?? "").trim() || null;
  const telefone = soDigitos(dados?.cliente?.telefone) || null;
  // Cliente no Asaas: reaproveita pelo CPF/CNPJ
  const busca = await asaas(`/customers?cpfCnpj=${doc}&limit=1`);
  let cliente = busca?.data?.[0];
  if (!cliente) cliente = await asaas("/customers", "POST", { name: nome, cpfCnpj: doc, email: email ?? undefined, mobilePhone: telefone ?? undefined, notificationDisabled: true });
  const { data: nova, error } = await adm.from("asaas_cobrancas").insert({
    origem, plataforma_cobranca_id: origem === "plataforma" ? idOrigem : null, loja_fatura_id: origem === "loja" ? idOrigem : null,
    categoria, descricao, valor_centavos: valor, vencimento: venc, cliente_nome: nome, cliente_documento: doc, cliente_email: email, cliente_telefone: telefone,
    asaas_cliente_id: cliente.id, ambiente: AMBIENTE, criado_por: user.id,
  }).select().single();
  if (error) return erro("Não foi possível registrar a cobrança: " + error.message, 500);
  try {
    const p = await asaas("/payments", "POST", {
      customer: cliente.id, billingType: "UNDEFINED", value: valor / 100, dueDate: venc,
      description: descricao.slice(0, 500), externalReference: nova.id,
    });
    const { data: pronta } = await adm.from("asaas_cobrancas").update({ asaas_pagamento_id: p.id, invoice_url: p.invoiceUrl, boleto_url: p.bankSlipUrl ?? null }).eq("id", nova.id).select().single();
    return json({ cobranca: pronta });
  } catch (e) {
    await adm.from("asaas_cobrancas").delete().eq("id", nova.id);
    return erro("O Asaas recusou a cobrança: " + (e as Error).message, 502);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return erro("método não permitido", 405);
  const url = new URL(req.url);
  try {
    if (url.pathname.endsWith("/webhook")) return await webhook(req);
    const dados = await req.json().catch(() => ({}));
    if (dados?.acao === "checkout") { if (!CHAVE) return erro("Pagamentos ainda não configurados.", 503); return await checkout(String(dados.token ?? "")); }
    const user = await ehAdmin(req);
    if (!user) return erro("Só o Admin Master pode fazer isso.", 403);
    if (dados?.acao === "status") {
      if (!CHAVE) return json({ conectado: false, ambiente: AMBIENTE, aviso_configurado: !!(await TOKEN()) });
      try { const s = await asaas("/finance/balance"); return json({ conectado: true, ambiente: AMBIENTE, saldo: s?.balance ?? null, aviso_configurado: !!(await TOKEN()) }); }
      catch (e) { return json({ conectado: false, ambiente: AMBIENTE, erro: (e as Error).message, aviso_configurado: !!(await TOKEN()) }); }
    }
    if (!CHAVE) return erro("Conecte a conta do Asaas antes (chave da API).", 503);
    if (dados?.acao === "criar") return await criar(dados, user);
    if (dados?.acao === "ligar_avisos") {
      // Cadastra (ou atualiza) no Asaas o aviso automático de pagamento apontando para esta função
      const destino = `${Deno.env.get("SUPABASE_URL")}/functions/v1/asaas/webhook`;
      const eventos = ["PAYMENT_CREATED", "PAYMENT_UPDATED", "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_DELETED", "PAYMENT_RESTORED", "PAYMENT_REFUNDED", "PAYMENT_REFUND_IN_PROGRESS", "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_RECEIVED_IN_CASH_UNDONE"];
      const corpo = { name: "Airsoft Base Brasil", url: destino, email: user.email, enabled: true, interrupted: false, apiVersion: 3, authToken: await TOKEN(), sendType: "SEQUENTIALLY", events: eventos };
      const lista = await asaas("/webhooks?limit=100");
      const ja = (lista?.data ?? []).find((w: any) => w.url === destino);
      const w = ja ? await asaas(`/webhooks/${ja.id}`, "PUT", corpo) : await asaas("/webhooks", "POST", corpo);
      return json({ ok: true, id: w?.id, atualizado: !!ja });
    }
    if (dados?.acao === "simular_pago") {
      // Só no Sandbox: escolhe a forma (Pix ou boleto) e confirma o pagamento de mentira, para testar o aviso e a baixa
      if (AMBIENTE !== "sandbox") return erro("Simulação só existe no ambiente de teste.");
      const { data: cob } = await adm.from("asaas_cobrancas").select("*").eq("id", String(dados.id ?? "")).maybeSingle();
      if (!cob?.asaas_pagamento_id) return erro("Cobrança não encontrada.", 404);
      const forma = dados.forma === "BOLETO" ? "BOLETO" : "PIX";
      await asaas(`/payments/${cob.asaas_pagamento_id}`, "PUT", { billingType: forma });
      await asaas(`/sandbox/payment/${cob.asaas_pagamento_id}/confirm`, "POST", {});
      return json({ cobranca: await aplicar(cob, await asaas(`/payments/${cob.asaas_pagamento_id}`)) });
    }
    if (["sincronizar", "cancelar"].includes(dados?.acao)) {
      if (!UUID.test(String(dados.id ?? ""))) return erro("Cobrança inválida.");
      const { data: cob } = await adm.from("asaas_cobrancas").select("*").eq("id", dados.id).maybeSingle();
      if (!cob?.asaas_pagamento_id) return erro("Cobrança não encontrada.", 404);
      if (dados.acao === "cancelar") {
        if (cob.status === "pago") return erro("Esta cobrança já foi paga. Para devolver o dinheiro, faça o estorno no Asaas.");
        await asaas(`/payments/${cob.asaas_pagamento_id}`, "DELETE");
        return json({ cobranca: await aplicar(cob, null, true) });
      }
      return json({ cobranca: await aplicar(cob, await asaas(`/payments/${cob.asaas_pagamento_id}`)) });
    }
    return erro("Ação desconhecida.");
  } catch (e) {
    return erro((e as Error).message || "Falha inesperada.", 500);
  }
});
