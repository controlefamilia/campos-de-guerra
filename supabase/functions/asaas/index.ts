// Recebimentos da plataforma pelo Asaas (só o Admin Master cria cobranças).
// POST { acao: 'status' | 'criar' | 'sincronizar' | 'cancelar' | 'ligar_avisos' } → exige login de Admin Master
// POST { acao: 'checkout', token }                                  → público: dados da página de pagamento
// POST { acao: 'assinar' | 'convite' | 'ativar' }                     → público: compra de plano (Comando, Evento e lojista) e cadastro liberado
// POST { acao: 'usuario_extra' | 'cancelar_extra' }                  → Comando logado: usuário extra (todo mês ou só por 1 mês)
// POST /asaas/webhook                                               → avisos do Asaas (cabeçalho asaas-access-token)
// Segredos: ASAAS_API_KEY e ASAAS_AMBIENTE (sandbox | producao; sem ele, sandbox). O token dos avisos fica em asaas_config (só o servidor lê).
// O número do cartão nunca passa por aqui: crédito e débito são pagos na página segura do Asaas.
import { createClient } from "jsr:@supabase/supabase-js@2";

const AMBIENTE = (Deno.env.get("ASAAS_AMBIENTE") ?? "sandbox") === "producao" ? "producao" : "sandbox";
const API = AMBIENTE === "producao" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";
const CHAVE = Deno.env.get("ASAAS_API_KEY") ?? "";
const SITE = AMBIENTE === "producao" ? "https://airsoftbasebrasil.com.br" : "https://teste.airsoftbasebrasil.com.br";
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

// Liga o aviso de cobrança por WhatsApp (além do e-mail) para um cliente do Asaas. Tarifa do Asaas por envio.
async function ligarWhatsapp(clienteId: string) {
  try {
    const n = await asaas(`/customers/${clienteId}/notifications`);
    const lista = (n?.data ?? []).map((x: any) => ({ id: x.id, enabled: true, emailEnabledForCustomer: true, whatsappEnabledForCustomer: true }));
    if (lista.length) await asaas("/notifications/batch", "PUT", { customer: clienteId, notifications: lista });
  } catch (e) { console.error("WhatsApp", (e as Error).message); }
}
const BILLING: Record<string, string> = { pix: "PIX", boleto: "BOLETO", cartao: "CREDIT_CARD" };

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
  // Assinatura: ativa, estende o prazo e, no primeiro pagamento, manda o e-mail com o cadastro liberado
  if (cob.assinatura_id && pago && cob.status !== "pago") {
    const { data: r } = await adm.rpc("assinatura_paga", { p_cobranca: cob.id });
    if (r?.primeira) {
      const { data: as } = await adm.from("assinaturas").select("forma_pagamento").eq("id", cob.assinatura_id).maybeSingle();
      r.forma = as?.forma_pagamento ?? null;
    }
    if (r?.primeira && r.publico !== "adicional") await boasVindas(r).catch((e) => console.error("e-mail de boas-vindas", e));
    if (r?.publico === "comando") await encerrarPlanoAnterior(cob.assinatura_id).catch((e) => console.error("troca de plano", e));
  }
  if (cob.assinatura_id && status === "vencido" && cob.status !== "vencido") await adm.rpc("assinatura_atrasada", { p_cobranca: cob.id });
  // Estorno: desfaz a baixa que o próprio Asaas tinha dado
  if (status === "estornado" && cob.status === "pago") {
    if (cob.plataforma_cobranca_id) await adm.from("plataforma_cobrancas").update({ pago_em: null, forma: null }).eq("id", cob.plataforma_cobranca_id);
    if (cob.loja_fatura_id) await adm.from("loja_faturas").update({ pago_em: null, forma: null }).eq("id", cob.loja_fatura_id);
  }
  return { ...cob, ...mud };
}

// Troca de pacote: quando o novo pacote do Comando é pago, a assinatura antiga da mesma organização para de cobrar
async function encerrarPlanoAnterior(novaId: string) {
  const { data: nova } = await adm.from("assinaturas").select("id, organizacao_id").eq("id", novaId).maybeSingle();
  if (!nova?.organizacao_id) return;
  const { data: codigos } = await adm.from("planos_venda").select("codigo").eq("publico", "comando");
  const { data: antigas } = await adm.from("assinaturas").select("id, asaas_assinatura_id").eq("organizacao_id", nova.organizacao_id).neq("id", nova.id)
    .in("plano_codigo", (codigos ?? []).map((c: any) => c.codigo)).in("status", ["ativa", "atrasada", "aguardando"]);
  for (const a of antigas ?? []) {
    if (a.asaas_assinatura_id) await asaas(`/subscriptions/${a.asaas_assinatura_id}`, "DELETE").catch((e) => console.error("cancelar assinatura antiga", e));
    await adm.from("asaas_cobrancas").update({ status: "cancelado", atualizado_em: new Date().toISOString() }).eq("assinatura_id", a.id).in("status", ["pendente", "vencido"]);
    await adm.from("assinaturas").update({ status: "cancelada", atualizado_em: new Date().toISOString() }).eq("id", a.id);
  }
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
  let { data: cob } = await adm.from("asaas_cobrancas").select("*").eq("asaas_pagamento_id", p.id).maybeSingle();
  if (!cob && p.subscription) {
    const { data: idNova } = await adm.rpc("assinatura_cobranca", { p_assinatura_asaas: p.subscription, p_pagamento_id: p.id, p_valor: p.value, p_vencimento: p.dueDate, p_invoice: p.invoiceUrl ?? null, p_boleto: p.bankSlipUrl ?? null });
    if (idNova) ({ data: cob } = await adm.from("asaas_cobrancas").select("*").eq("id", idNova).maybeSingle());
  }
  if (cob) await aplicar(cob, p, corpo.event === "PAYMENT_DELETED");
  return json({ ok: true });
}

// Pagamento de plano confirmado e cadastro ainda não feito: a própria tela de pagamento já mostra o botão de cadastro
async function linkCadastro(cob: any) {
  if (!cob.assinatura_id || cob.status !== "pago") return null;
  const { data: a } = await adm.from("assinaturas").select("convite_token, convite_usado_em, status").eq("id", cob.assinatura_id).maybeSingle();
  return a && !a.convite_usado_em && ["ativa", "atrasada"].includes(a.status) ? a.convite_token : null;
}

async function checkout(token: string) {
  if (!UUID.test(token)) return erro("Link de pagamento inválido.", 404);
  let { data: cob } = await adm.from("asaas_cobrancas").select("*").eq("token", token).maybeSingle();
  if (!cob || !cob.asaas_pagamento_id) return erro("Cobrança não encontrada.", 404);
  // Confere a situação direto no Asaas (o aviso pode ainda não ter chegado)
  if (["pendente", "vencido"].includes(cob.status)) {
    try { cob = await aplicar(cob, await asaas(`/payments/${cob.asaas_pagamento_id}`)); } catch { /* mostra o que temos */ }
  }
  let pix = null, linhaBoleto = null, forma: string | null = null;
  if (cob.assinatura_id) { const { data: as } = await adm.from("assinaturas").select("forma_pagamento, cartao_automatico").eq("id", cob.assinatura_id).maybeSingle(); forma = as?.forma_pagamento ?? (as?.cartao_automatico ? "cartao" : null); }
  if (["pendente", "vencido"].includes(cob.status) && forma !== "cartao") {
    const [q, b] = await Promise.allSettled([forma === "boleto" ? Promise.reject() : asaas(`/payments/${cob.asaas_pagamento_id}/pixQrCode`), forma === "pix" ? Promise.reject() : asaas(`/payments/${cob.asaas_pagamento_id}/identificationField`)]);
    if (q.status === "fulfilled" && q.value?.payload) pix = { imagem: q.value.encodedImage, copiaecola: q.value.payload, expira: q.value.expirationDate };
    if (b.status === "fulfilled" && b.value?.identificationField) linhaBoleto = b.value.identificationField;
  }
  return json({
    descricao: cob.descricao, valor_centavos: cob.valor_centavos, vencimento: cob.vencimento, status: cob.status,
    cliente: String(cob.cliente_nome).split(" ")[0], forma_paga: cob.forma_paga, pago_em: cob.pago_em,
    pagina_segura: cob.invoice_url, boleto_url: cob.boleto_url, linha_boleto: linhaBoleto, pix, comprovante: cob.comprovante_url,
    teste: AMBIENTE === "sandbox", cadastro: await linkCadastro(cob), forma_assinatura: forma, cartao_automatico: forma === "cartao",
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
  const categoria = ["mensalidade", "patrocinio", "campo", "loja", "outro"].includes(dados?.categoria) ? dados.categoria : "outro";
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

/* ---------------- Planos: compra, e-mail e cadastro liberado ---------------- */
const escH = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
async function boasVindas(r: any) {
  const chave = Deno.env.get("RESEND_API_KEY");
  if (!chave || !r?.email) return;
  const link = `${SITE}/#/ativar/${r.token}`;
  const cmd = r.publico === "comando" || r.publico === "evento";
  if (r.ja_cadastrado && cmd) {
    const html1 = `<div style="font-family:Arial,sans-serif;background:#10120F;color:#E8E1D2;padding:32px"><div style="max-width:560px;margin:auto;background:#191C17;border:1px solid #3A4234;border-radius:14px;padding:28px">
      <h1 style="font-size:24px;margin:0 0 6px;color:#E0D6C4">Pagamento confirmado!</h1>
      <p style="margin:0 0 18px;color:#A09D90">Airsoft Base Brasil · Plano ${escH(r.plano)} (${r.ciclo === "anual" ? "anual" : "mensal"})</p>
      <p>Olá, ${escH(String(r.nome).split(" ")[0])}! O plano ${escH(r.plano)} já está liberado na sua conta. É só continuar usando o painel normalmente.</p>
      <p style="text-align:center;margin:26px 0"><a href="${SITE}/equipe/" style="background:#B5A181;color:#10120F;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:10px;display:inline-block">Abrir o painel</a></p>
      <p style="font-size:13px;color:#A09D90">O plano está pago até ${String(r.pago_ate).split("-").reverse().join("/")}. A próxima cobrança chega sozinha no vencimento. Para trocar a forma de pagamento ou cancelar, é só responder este e-mail.</p></div></div>`;
    const de1 = ((Deno.env.get("EMAIL_REMETENTE") ?? "").includes("@airsoftbasebrasil.com.br") ? Deno.env.get("EMAIL_REMETENTE")! : "Airsoft Base Brasil <comando@airsoftbasebrasil.com.br>");
    const r1 = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: de1, to: [r.email], subject: `Pagamento confirmado: plano ${r.plano} liberado`, html: html1 }) });
    if (!r1.ok) throw new Error(`Resend ${r1.status}: ${await r1.text()}`);
    return;
  }
  const oque = cmd ? "criar o seu login de Comando e cadastrar o seu campo" : "criar o seu login e a sua loja na vitrine";
  const html = `<div style="font-family:Arial,sans-serif;background:#10120F;color:#E8E1D2;padding:32px"><div style="max-width:560px;margin:auto;background:#191C17;border:1px solid #3A4234;border-radius:14px;padding:28px">
    <h1 style="font-size:24px;margin:0 0 6px;color:#E0D6C4">Pagamento confirmado!</h1>
    <p style="margin:0 0 18px;color:#A09D90">Airsoft Base Brasil · Plano ${escH(r.plano)} (${r.ciclo === "anual" ? "anual" : r.ciclo === "unico" ? "pagamento único" : "mensal"})</p>
    <p>Olá, ${escH(String(r.nome).split(" ")[0])}! Recebemos o seu pagamento. Agora é só ${oque}:</p>
    <p style="text-align:center;margin:26px 0"><a href="${link}" style="background:#B5A181;color:#10120F;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:10px;display:inline-block">Fazer meu cadastro</a></p>
    <p style="font-size:13px;color:#A09D90">Se o botão não abrir, copie este endereço: ${link}</p>
    <h2 style="font-size:18px;margin:26px 0 8px;color:#E0D6C4">Depois do cadastro, onde entrar</h2>
    ${cmd ? `<table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:10px;border:1px solid #3A4234;border-radius:8px"><b style="color:#E0D6C4">Comando e equipe do campo</b><br>Abra <a href="${SITE}/equipe/" style="color:#B5A181">${SITE.replace("https://", "")}/equipe</a> e entre com o seu e-mail e a sua senha. Portaria, árbitros, financeiro e suporte entram no mesmo endereço, cada um com o próprio login.</td></tr>
      <tr><td style="padding:10px;border:1px solid #3A4234"><b style="color:#E0D6C4">Primeiro passo</b><br>No painel da equipe, em "Cadastrar novo campo", digite o nome do campo. Ele já entra aprovado. Depois complete a página do campo e crie o primeiro jogo.</td></tr>
      <tr><td style="padding:10px;border:1px solid #3A4234"><b style="color:#E0D6C4">Folheto em anexo</b><br>Mandamos junto o Guia do Comando e da Equipe (PDF), com o passo a passo de tudo.</td></tr></table>`
    : `<table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:10px;border:1px solid #3A4234"><b style="color:#E0D6C4">Área do lojista</b><br>Abra <a href="${SITE}/" style="color:#B5A181">${SITE.replace("https://", "")}</a>, clique em <b>Login</b> no alto da tela e entre com o seu e-mail e a sua senha. Depois abra o menu ☰ → <b>Lojista</b> → <b>Minha loja</b>.</td></tr>
      <tr><td style="padding:10px;border:1px solid #3A4234"><b style="color:#E0D6C4">Primeiro passo</b><br>Em Minha loja, conecte a sua loja online (Nuvemshop ou Shopify) e escolha quais produtos vão para a vitrine.</td></tr></table>`}
    <p style="font-size:13px;color:#A09D90;margin-top:18px">${r.ciclo === "unico" ? `O acesso vale até ${String(r.pago_ate).split("-").reverse().join("/")}. Pagamento único: não há cobrança automática. Nossa equipe vai falar com você para combinar o suporte e o acompanhamento no dia do evento.` : `O plano está pago até ${String(r.pago_ate).split("-").reverse().join("/")}. ${({ cartao: "A próxima cobrança é feita sozinha no mesmo cartão de crédito, na data do vencimento.", pix: "Se você aceitou o Pix Automático no app do banco, a próxima mensalidade sai sozinha da sua conta no vencimento. Se não aceitou, o Pix da próxima chega por e-mail.", boleto: "O boleto da próxima mensalidade chega por e-mail e WhatsApp antes do vencimento." } as Record<string, string>)[r.forma] ?? "A próxima cobrança chega por e-mail antes do vencimento."} Para trocar a forma de pagamento ou cancelar, é só responder este e-mail.`}</p></div></div>`;
  const de = ((Deno.env.get("EMAIL_REMETENTE") ?? "").includes("@airsoftbasebrasil.com.br") ? Deno.env.get("EMAIL_REMETENTE")! : "Airsoft Base Brasil <comando@airsoftbasebrasil.com.br>");
  const resp = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: de, to: [r.email], subject: `Pagamento confirmado: plano ${r.plano} liberado`, html,
      ...(cmd ? { attachments: [{ path: `${SITE}/assets/guia-comando-equipe.pdf`, filename: "Guia do Comando e da Equipe - Airsoft Base Brasil.pdf" }] } : {}) }) });
  if (!resp.ok) throw new Error(`Resend ${resp.status}: ${await resp.text()}`);
}

const gerarSenha = () => { const c = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789"; const v = crypto.getRandomValues(new Uint32Array(10)); return Array.from(v, (x) => c[x % c.length]).join(""); };
// E-mail com o acesso: onde entrar, o e-mail e a senha provisória
async function emailAcesso(publico: string, nome: string, email: string, senha: string) {
  const chave = Deno.env.get("RESEND_API_KEY");
  if (!chave) return;
  const cmd = publico === "comando" || publico === "evento";
  const area = cmd ? `${SITE}/equipe/` : `${SITE}/#/entrar`;
  const html = `<div style="font-family:Arial,sans-serif;background:#10120F;color:#E8E1D2;padding:32px"><div style="max-width:560px;margin:auto;background:#191C17;border:1px solid #3A4234;border-radius:14px;padding:28px">
    <h1 style="font-size:22px;margin:0 0 10px;color:#E0D6C4">Seu acesso está pronto</h1>
    <p>Olá, ${escH(nome.split(" ")[0])}! Entre na ${cmd ? "área do Comando" : "área do Lojista"} com os dados abaixo. No primeiro acesso o site pede para você criar a sua senha.</p>
    <table style="width:100%;border-collapse:collapse;font-size:15px;margin:16px 0"><tr><td style="padding:8px;border:1px solid #3A4234;color:#A09D90">E-mail</td><td style="padding:8px;border:1px solid #3A4234"><b>${escH(email)}</b></td></tr>
      <tr><td style="padding:8px;border:1px solid #3A4234;color:#A09D90">Senha provisória</td><td style="padding:8px;border:1px solid #3A4234"><b>${escH(senha)}</b></td></tr></table>
    <p style="text-align:center;margin:22px 0"><a href="${area}" style="background:#B5A181;color:#10120F;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:10px;display:inline-block">Entrar agora</a></p>
    <p style="font-size:13px;color:#A09D90">Se você não fez esta compra, responda este e-mail.</p></div></div>`;
  const de = ((Deno.env.get("EMAIL_REMETENTE") ?? "").includes("@airsoftbasebrasil.com.br") ? Deno.env.get("EMAIL_REMETENTE")! : "Airsoft Base Brasil <comando@airsoftbasebrasil.com.br>");
  await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: de, to: [email], subject: "Seu acesso ao Airsoft Base Brasil", html }) });
}

async function assinar(d: any, req?: Request) {
  const { data: plano } = await adm.from("planos_venda").select("*").eq("codigo", String(d?.plano ?? "")).eq("ativo", true).in("publico", ["comando", "loja", "evento"]).maybeSingle();
  if (!plano) return erro("Plano não encontrado.");
  // Comando logado (teste grátis ou troca de plano): a assinatura já nasce ligada à organização dele, sem e-mail de cadastro
  let orgLogado: any = null, uidLogado: string | null = null;
  const jwtA = (req?.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (jwtA && (plano.publico === "comando")) {
    const { data: u } = await adm.auth.getUser(jwtA);
    uidLogado = u?.user?.id ?? null;
    if (uidLogado) { const { data: o } = await adm.from("organizacoes").select("id, nome, plano, vitalicio").eq("titular_id", uidLogado).order("created_at").limit(1).maybeSingle(); orgLogado = o; }
    if (orgLogado?.vitalicio) return erro("A sua conta tem cortesia vitalícia: não precisa assinar.");
  }
  // Plano de pagamento único (Campeonato ou Evento): uma cobrança só, sem renovação
  const ciclo = plano.cobranca === "unica" ? "unico" : d?.ciclo === "anual" ? "anual" : "mensal";
  const valor = ciclo === "anual" ? plano.preco_mensal_centavos * (12 - plano.meses_gratis_anual) : plano.preco_mensal_centavos;
  const nome = String(d?.cliente?.nome ?? "").trim(), doc = soDigitos(d?.cliente?.documento), email = String(d?.cliente?.email ?? "").trim().toLowerCase();
  const telefone = soDigitos(d?.cliente?.telefone) || null;
  const forma = ["pix", "boleto", "cartao"].includes(d?.forma) ? d.forma : "pix";
  const { data: fp } = await adm.from("formas_pagamento_planos").select("ativo").eq("forma", forma).maybeSingle();
  if (fp && !fp.ativo) return erro("Esta forma de pagamento não está disponível agora. Escolha outra.");
  if (nome.length < 3) return erro("Informe o seu nome completo ou a razão social.");
  if (doc.length !== 11 && doc.length !== 14) return erro("Informe um CPF (11 números) ou CNPJ (14 números) válido.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return erro("Informe um e-mail válido: é por ele que chega o seu cadastro.");
  if (!telefone || telefone.length < 10) return erro("Informe um WhatsApp com DDD.");
  const busca = await asaas(`/customers?cpfCnpj=${doc}&limit=1`);
  let cliente = busca?.data?.[0];
  if (!cliente) cliente = await asaas("/customers", "POST", { name: nome, cpfCnpj: doc, email, mobilePhone: telefone, notificationDisabled: false });
  const { data: a, error } = await adm.from("assinaturas").insert({ plano_codigo: plano.codigo, ciclo, valor_centavos: valor, cliente_nome: nome, cliente_documento: doc, cliente_email: email,
    cliente_telefone: telefone, asaas_cliente_id: cliente.id, ambiente: AMBIENTE, forma_pagamento: forma, cartao_automatico: forma === "cartao" && ciclo !== "unico",
    ...(orgLogado ? { organizacao_id: orgLogado.id, user_id: uidLogado, convite_usado_em: new Date().toISOString() } : {}) }).select().single();
  if (error) return erro("Não foi possível registrar a compra: " + error.message, 500);
  if (ciclo === "unico") return await cobrancaUnica(a, cliente.id, forma, valor, `Airsoft Base Brasil · ${plano.nome} (${plano.meses_validade ?? 1} meses de uso)`);
  try {
    const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
    const sub = await asaas("/subscriptions", "POST", { customer: cliente.id, billingType: BILLING[forma], value: valor / 100, nextDueDate: hoje, cycle: ciclo === "anual" ? "YEARLY" : "MONTHLY",
      description: `Airsoft Base Brasil · Plano ${plano.nome} (${ciclo})`, externalReference: a.id });
    await adm.from("assinaturas").update({ asaas_assinatura_id: sub.id }).eq("id", a.id);
    if (forma === "boleto") await ligarWhatsapp(cliente.id);
    const pg = await asaas(`/subscriptions/${sub.id}/payments?limit=1`);
    const p = pg?.data?.[0];
    if (!p) return erro("O Asaas ainda não gerou a primeira cobrança. Tente de novo em instantes.", 502);
    await adm.rpc("assinatura_cobranca", { p_assinatura_asaas: sub.id, p_pagamento_id: p.id, p_valor: p.value, p_vencimento: p.dueDate, p_invoice: p.invoiceUrl ?? null, p_boleto: p.bankSlipUrl ?? null });
    const { data: cob } = await adm.from("asaas_cobrancas").select("token").eq("asaas_pagamento_id", p.id).single();
    return json({ token: cob.token });
  } catch (e) {
    await adm.from("assinaturas").update({ status: "cancelada" }).eq("id", a.id);
    return erro("O Asaas recusou a compra: " + (e as Error).message, 502);
  }
}

// Cobrança de pagamento único (evento ou usuário extra por 1 mês)
async function cobrancaUnica(a: any, cliente: string, forma: string, valor: number, descricao: string) {
  try {
    const venc = new Date(Date.now() - 3 * 3600e3 + (forma === "boleto" ? 3 : 0) * 86400e3).toISOString().slice(0, 10);
    const p = await asaas("/payments", "POST", { customer: cliente, billingType: BILLING[forma], value: valor / 100, dueDate: venc, description: descricao.slice(0, 500), externalReference: a.id });
    if (forma === "boleto") await ligarWhatsapp(cliente);
    const { data: idCob, error } = await adm.rpc("assinatura_cobranca_unica", { p_assinatura: a.id, p_pagamento_id: p.id, p_valor: p.value, p_vencimento: p.dueDate, p_invoice: p.invoiceUrl ?? null, p_boleto: p.bankSlipUrl ?? null });
    if (error || !idCob) throw new Error(error?.message ?? "cobrança não registrada");
    const { data: cob } = await adm.from("asaas_cobrancas").select("token").eq("id", idCob).single();
    return json({ token: cob.token });
  } catch (e) {
    await adm.from("assinaturas").update({ status: "cancelada" }).eq("id", a.id);
    return erro("O Asaas recusou a compra: " + (e as Error).message, 502);
  }
}

// Quem pode contratar usuário extra para a organização: o titular ou quem gerencia a equipe de um campo dela
async function donoDaOrg(req: Request, org: string) {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt || !UUID.test(org)) return null;
  const { data } = await adm.auth.getUser(jwt);
  const uid = data?.user?.id;
  if (!uid) return null;
  const { data: o } = await adm.from("organizacoes").select("id, nome, plano, titular_id").eq("id", org).maybeSingle();
  if (!o) return null;
  if (o.titular_id === uid) return { uid, org: o };
  const { data: cps } = await adm.from("campos").select("id").eq("organizacao_id", org);
  const ids = (cps ?? []).map((c: any) => c.id);
  if (!ids.length) return null;
  const { data: pm } = await adm.from("permissoes").select("campo_id").eq("user_id", uid).eq("chave", "equipe.gerenciar").in("campo_id", ids).limit(1);
  return pm?.length ? { uid, org: o } : null;
}

async function usuarioExtra(req: Request, d: any) {
  const dono = await donoDaOrg(req, String(d?.organizacao ?? ""));
  if (!dono) return erro("Só o Comando da organização pode contratar usuários.", 403);
  const { data: base } = await adm.from("planos_venda").select("usuarios_inclusos").eq("codigo", dono.org.plano ?? "").maybeSingle();
  if (!base?.usuarios_inclusos) return erro("A sua organização não tem limite de usuários: não precisa contratar.");
  const { data: extra } = await adm.from("planos_venda").select("*").eq("codigo", "usuario_extra").eq("ativo", true).maybeSingle();
  if (!extra) return erro("Usuário extra indisponível no momento.");
  const qtd = Math.round(Number(d?.quantidade));
  if (!Number.isFinite(qtd) || qtd < 1 || qtd > 20) return erro("Escolha de 1 a 20 usuários.");
  const modo = d?.modo === "mes" ? "unico" : "mensal";
  const forma = ["pix", "boleto", "cartao"].includes(d?.forma) ? d.forma : "pix";
  const { data: fp } = await adm.from("formas_pagamento_planos").select("ativo").eq("forma", forma).maybeSingle();
  if (fp && !fp.ativo) return erro("Esta forma de pagamento não está disponível agora. Escolha outra.");
  // Quem paga é o mesmo cliente do plano da organização
  const { data: plano } = await adm.from("assinaturas").select("*").eq("organizacao_id", dono.org.id).not("asaas_cliente_id", "is", null).neq("plano_codigo", "usuario_extra")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!plano) return erro("Não encontramos o plano da sua organização. Fale com o suporte.");
  const valor = extra.preco_mensal_centavos * qtd;
  const agora = new Date().toISOString();
  const { data: a, error } = await adm.from("assinaturas").insert({ plano_codigo: "usuario_extra", ciclo: modo, quantidade: qtd, valor_centavos: valor,
    cliente_nome: plano.cliente_nome, cliente_documento: plano.cliente_documento, cliente_email: plano.cliente_email, cliente_telefone: plano.cliente_telefone,
    asaas_cliente_id: plano.asaas_cliente_id, ambiente: AMBIENTE, forma_pagamento: forma, cartao_automatico: forma === "cartao" && modo === "mensal",
    organizacao_id: dono.org.id, user_id: dono.uid, convite_enviado_em: agora, convite_usado_em: agora }).select().single();
  if (error) return erro("Não foi possível registrar a compra: " + error.message, 500);
  const desc = `Airsoft Base Brasil · ${qtd} usuário${qtd > 1 ? "s extras" : " extra"} · ${dono.org.nome}`;
  if (modo === "unico") return await cobrancaUnica(a, plano.asaas_cliente_id, forma, valor, desc + " (só por 1 mês)");
  try {
    const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
    const sub = await asaas("/subscriptions", "POST", { customer: plano.asaas_cliente_id, billingType: BILLING[forma], value: valor / 100, nextDueDate: hoje, cycle: "MONTHLY", description: desc + " (todo mês)", externalReference: a.id });
    await adm.from("assinaturas").update({ asaas_assinatura_id: sub.id }).eq("id", a.id);
    const pg = await asaas(`/subscriptions/${sub.id}/payments?limit=1`);
    const p = pg?.data?.[0];
    if (!p) return erro("O Asaas ainda não gerou a primeira cobrança. Tente de novo em instantes.", 502);
    await adm.rpc("assinatura_cobranca", { p_assinatura_asaas: sub.id, p_pagamento_id: p.id, p_valor: p.value, p_vencimento: p.dueDate, p_invoice: p.invoiceUrl ?? null, p_boleto: p.bankSlipUrl ?? null });
    const { data: cob } = await adm.from("asaas_cobrancas").select("token").eq("asaas_pagamento_id", p.id).single();
    return json({ token: cob.token });
  } catch (e) {
    await adm.from("assinaturas").update({ status: "cancelada" }).eq("id", a.id);
    return erro("O Asaas recusou a compra: " + (e as Error).message, 502);
  }
}

// Cancela o usuário extra mensal: para de cobrar; o que já foi pago vale até o fim do mês pago
async function cancelarExtra(req: Request, d: any) {
  const id = String(d?.id ?? "");
  if (!UUID.test(id)) return erro("Contratação não encontrada.", 404);
  const { data: a } = await adm.from("assinaturas").select("*").eq("id", id).eq("plano_codigo", "usuario_extra").maybeSingle();
  if (!a?.organizacao_id || !(await donoDaOrg(req, a.organizacao_id))) return erro("Contratação não encontrada.", 404);
  if (a.status === "cancelada") return json({ ok: true });
  try {
    if (a.asaas_assinatura_id) await asaas(`/subscriptions/${a.asaas_assinatura_id}`, "DELETE");
    else {
      const { data: abertas } = await adm.from("asaas_cobrancas").select("asaas_pagamento_id").eq("assinatura_id", a.id).in("status", ["pendente", "vencido"]);
      for (const c of abertas ?? []) if (c.asaas_pagamento_id) await asaas(`/payments/${c.asaas_pagamento_id}`, "DELETE").catch(() => {});
    }
  } catch (e) { return erro("O Asaas não cancelou: " + (e as Error).message, 502); }
  await adm.from("asaas_cobrancas").update({ status: "cancelado", atualizado_em: new Date().toISOString() }).eq("assinatura_id", a.id).in("status", ["pendente", "vencido"]);
  await adm.from("assinaturas").update({ status: "cancelada", atualizado_em: new Date().toISOString() }).eq("id", a.id);
  return json({ ok: true });
}

async function convite(token: string) {
  if (!UUID.test(token)) return null;
  const { data: a } = await adm.from("assinaturas").select("*, plano:planos_venda(nome, publico, loja_plano)").eq("convite_token", token).maybeSingle();
  return a;
}

async function ativar(req: Request, d: any) {
  const a = await convite(String(d?.token ?? ""));
  if (!a) return erro("Link de cadastro inválido.", 404);
  if (a.convite_usado_em) return erro("Este cadastro já foi feito. Entre com o seu login.");
  if (!["ativa", "atrasada"].includes(a.status)) return erro("O pagamento ainda não foi confirmado. Assim que o Asaas confirmar, o cadastro libera.");
  const negocio = String(d?.negocio ?? "").trim();
  const cmd = a.plano.publico === "comando" || a.plano.publico === "evento";
  if (negocio.length < 2 || negocio.length > 80) return erro(cmd ? "Informe o nome da sua organização (o nome do campo ou da empresa)." : "Informe o nome da loja.");
  let site = String(d?.site ?? "").trim();
  if (a.plano.publico === "loja") { if (site && !/^https?:\/\//i.test(site)) site = "https://" + site; site = site.replace(/^http:/i, "https:"); if (!/^https:\/\/[^\s]+\.[^\s]+$/.test(site)) return erro("Informe o endereço do site da loja."); }
  // Quem já está logado ativa no próprio login; quem não tem conta cria agora, com o e-mail da compra
  let uid: string | null = null;
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (jwt) { const { data } = await adm.auth.getUser(jwt); uid = data?.user?.id ?? null; }
  // Sem conta: o site gera uma senha provisória, mostra na tela e manda por e-mail. No 1º login a pessoa troca.
  let senhaProvisoria = "";
  if (!uid) {
    const nome = String(d?.nome ?? a.cliente_nome).trim();
    if (nome.length < 3) return erro("Informe o seu nome.");
    if (!d?.aceite) return erro("É preciso aceitar os termos de uso e a política de privacidade.");
    senhaProvisoria = gerarSenha();
    const { data: novo, error } = await adm.auth.admin.createUser({ email: a.cliente_email, password: senhaProvisoria, email_confirm: true,
      user_metadata: { nome, telefone: a.cliente_telefone, aceite_termos: "true" } });
    if (error) return erro(/already|registered|exists/i.test(error.message) ? "Já existe uma conta com este e-mail. Entre com ela e abra este link de novo." : error.message);
    uid = novo.user.id;
    await adm.from("profiles").update({ nome, telefone: a.cliente_telefone, precisa_trocar_senha: true }).eq("id", uid);
  }
  const mud: Record<string, unknown> = { user_id: uid, convite_usado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() };
  if (cmd) {
    const { data: perfil } = await adm.from("profiles").select("papel").eq("id", uid).maybeSingle();
    if (perfil?.papel !== "admin") await adm.from("profiles").update({ papel: "gerente" }).eq("id", uid);
    const { data: org, error } = await adm.from("organizacoes").insert({ nome: negocio, documento: a.cliente_documento, contato: a.cliente_email, plano: a.plano_codigo,
      assinatura_status: "ativa", titular_id: uid, criado_por: uid }).select("id").single();
    if (error) return erro("Não foi possível criar a organização: " + error.message, 500);
    mud.organizacao_id = org.id;
  } else {
    const { data: loja, error } = await adm.from("parceiros").insert({ nome: negocio, tipo: "loja", site_url: site, plano: a.plano.loja_plano,
      plano_ate: a.pago_ate ? new Date(new Date(a.pago_ate).getTime() + 5 * 86400e3).toISOString().slice(0, 10) : null, ativo: true, criado_por: uid }).select("id").single();
    if (error) return erro("Não foi possível criar a loja: " + error.message, 500);
    await adm.from("parceiro_usuarios").insert({ parceiro_id: loja.id, user_id: uid, criado_por: uid });
    mud.parceiro_id = loja.id;
  }
  await adm.from("assinaturas").update(mud).eq("id", a.id);
  if (senhaProvisoria) await emailAcesso(a.plano.publico, String(d?.nome ?? a.cliente_nome), a.cliente_email, senhaProvisoria).catch(() => {});
  return json({ ok: true, publico: cmd ? "comando" : a.plano.publico, email: a.cliente_email, novo_login: !!senhaProvisoria, senha: senhaProvisoria || undefined });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return erro("método não permitido", 405);
  const url = new URL(req.url);
  try {
    if (url.pathname.endsWith("/webhook")) return await webhook(req);
    const dados = await req.json().catch(() => ({}));
    if (dados?.acao === "assinar") { if (!CHAVE) return erro("Pagamentos ainda não configurados.", 503); return await assinar(dados, req); }
    if (dados?.acao === "convite") {
      const a = await convite(String(dados.token ?? ""));
      if (!a) return erro("Link de cadastro inválido.", 404);
      return json({ plano: a.plano.nome, publico: a.plano.publico === "evento" ? "comando" : a.plano.publico, nome: a.cliente_nome, email: a.cliente_email, pago: ["ativa", "atrasada"].includes(a.status), usado: !!a.convite_usado_em });
    }
    if (dados?.acao === "ativar") return await ativar(req, dados);
    if (dados?.acao === "usuario_extra") { if (!CHAVE) return erro("Pagamentos ainda não configurados.", 503); return await usuarioExtra(req, dados); }
    if (dados?.acao === "cancelar_extra") { if (!CHAVE) return erro("Pagamentos ainda não configurados.", 503); return await cancelarExtra(req, dados); }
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
