// Avisos no celular (Web Push).
// - Chamada pelo banco a cada aviso novo em notificacoes ({ id }): entrega nos aparelhos inscritos da pessoa, uma vez só.
// - { acao: "chave" }: devolve a chave pública para o aparelho se inscrever.
// - { acao: "testar" } (logado): cria o aviso "Avisos ligados" para conferir que chegou.
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const adm = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

let config: Record<string, string> | null = null;
async function cfg() {
  if (config) return config;
  const { data } = await adm.from("config_privada").select("chave, valor").in("chave", ["vapid_publica", "vapid_privada", "vapid_contato"]);
  config = Object.fromEntries((data || []).map((r: { chave: string; valor: string }) => [r.chave, r.valor]));
  return config;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const corpo = await req.json().catch(() => ({}));
  const c = await cfg();
  if (corpo.acao === "chave") return json({ chave: c.vapid_publica });

  if (corpo.acao === "testar") {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await adm.auth.getUser(token);
    if (!u?.user) return json({ erro: "Entre na sua conta." }, 401);
    const { count } = await adm.from("notificacoes").select("id", { count: "exact", head: true })
      .eq("user_id", u.user.id).eq("tipo", "sistema").like("titulo", "Avisos ligados%").gt("created_at", new Date(Date.now() - 10 * 60000).toISOString());
    if ((count || 0) >= 3) return json({ ok: true });
    await adm.from("notificacoes").insert({ user_id: u.user.id, tipo: "sistema", titulo: "Avisos ligados neste aparelho", texto: "Pronto, operador. Vaga liberada, jogo de amanhã e pagamentos chegam aqui.", link: "#/avisos" });
    return json({ ok: true });
  }

  if (!corpo.id || !/^[0-9a-f-]{36}$/i.test(String(corpo.id))) return json({ erro: "Pedido inválido." }, 400);
  // Marca como enviado antes de mandar: cada aviso sai uma vez só, e só se for recente
  const { data: n } = await adm.from("notificacoes").update({ push_em: new Date().toISOString() })
    .eq("id", corpo.id).is("push_em", null).gt("created_at", new Date(Date.now() - 10 * 60000).toISOString())
    .select("id, user_id, tipo, titulo, texto, link").maybeSingle();
  if (!n) return json({ enviados: 0 });
  const { data: subs } = await adm.from("push_inscricoes").select("id, endpoint, p256dh, auth").eq("user_id", n.user_id);
  if (!subs?.length) return json({ enviados: 0 });
  webpush.setVapidDetails(c.vapid_contato || "mailto:contato@airsoftbasebrasil.com.br", c.vapid_publica, c.vapid_privada);
  const carga = JSON.stringify({ id: n.id, tipo: n.tipo, titulo: n.titulo, texto: n.texto || "", link: n.link || "#/avisos" });
  let enviados = 0;
  await Promise.all(subs.map(async (s: { id: string; endpoint: string; p256dh: string; auth: string }) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { TTL: 86400, urgency: "high" });
      enviados++;
    } catch (e) {
      const st = (e as { statusCode?: number }).statusCode;
      if (st === 404 || st === 410) await adm.from("push_inscricoes").delete().eq("id", s.id); // aparelho saiu ou desinstalou
      else console.error("push", st, String((e as Error).message || e).slice(0, 200));
    }
  }));
  return json({ enviados });
});
