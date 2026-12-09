// O Admin Master gera uma senha provisória para um usuário. No próximo login o site exige a troca.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corpo: unknown) =>
  new Response(JSON.stringify(corpo), { headers: { ...cors, "Content-Type": "application/json" } });

function senhaProvisoria(): string {
  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem caracteres que se confundem
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => letras[b % letras.length]).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido." });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    const { data: quem, error: erroLogin } = await admin.auth.getUser(token);
    if (erroLogin || !quem?.user) return json({ erro: "Sessão expirada. Entre de novo." });
    const { data: perfil } = await admin.from("profiles").select("papel").eq("id", quem.user.id).single();
    if (perfil?.papel !== "admin") return json({ erro: "Apenas o Admin Master pode redefinir senhas." });

    const { user_id } = await req.json();
    if (typeof user_id !== "string" || !/^[0-9a-f-]{36}$/i.test(user_id)) return json({ erro: "Usuário inválido." });
    if (user_id === quem.user.id) return json({ erro: "Para a sua própria senha, use o menu Senha." });
    const { data: alvo } = await admin.from("profiles").select("email").eq("id", user_id).single();
    if (!alvo) return json({ erro: "Usuário não encontrado." });

    const senha = senhaProvisoria();
    const { error } = await admin.auth.admin.updateUserById(user_id, { password: senha });
    if (error) return json({ erro: error.message });
    await admin.from("profiles").update({ precisa_trocar_senha: true }).eq("id", user_id);
    if (alvo.email) {
      await admin.from("pedidos_senha").update({ atendido: true, atendido_em: new Date().toISOString() })
        .eq("email", alvo.email.toLowerCase()).eq("atendido", false);
    }
    return json({ senha });
  } catch (e) {
    return json({ erro: (e as Error).message ?? "Erro inesperado." });
  }
});
