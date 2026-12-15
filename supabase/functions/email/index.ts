// Envio de e-mails pelo Resend. A chave fica no segredo RESEND_API_KEY.
// Remetente sempre do domínio verificado airsoftbasebrasil.com.br (o resend.dev só entrega no dono da conta).
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });

const REMETENTE = ((Deno.env.get("EMAIL_REMETENTE") ?? "").includes("@airsoftbasebrasil.com.br") ? Deno.env.get("EMAIL_REMETENTE")! : "Airsoft Base Brasil <comando@airsoftbasebrasil.com.br>");

export async function enviarEmail(para: string, assunto: string, html: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: REMETENTE, to: [para], subject: assunto, html }),
  });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo?.message ?? `Resend respondeu ${r.status}`);
  return corpo;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ erro: "Entre no sistema." }, 401);
    const { data: p } = await admin.from("profiles").select("papel").eq("id", u.user.id).maybeSingle();
    if (p?.papel !== "admin") return json({ erro: "Só o Admin Master." }, 403);

    const b = await req.json().catch(() => ({}));
    if (b.acao !== "teste") return json({ erro: "Ação desconhecida." }, 400);
    const r = await enviarEmail(u.user.email!, "Teste de e-mail · Airsoft Base Brasil",
      `<div style="font-family:Arial,sans-serif;font-size:16px;color:#222">
        <h2 style="color:#4a5d23">Airsoft Base Brasil</h2>
        <p>Este é um e-mail de teste. Se chegou, o envio pelo Resend está funcionando.</p></div>`);
    return json({ ok: true, id: r.id });
  } catch (e) {
    return json({ erro: (e as Error).message ?? "Erro inesperado." }, 500);
  }
});
