// Cadastro de usuários pelo Admin Master, com senha provisória.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
// Sempre responde 200 com { erro } ou { id }, para o site mostrar a mensagem certa.
const json = (corpo: unknown) =>
  new Response(JSON.stringify(corpo), { headers: { ...cors, "Content-Type": "application/json" } });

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
    if (perfil?.papel !== "admin") return json({ erro: "Apenas o Admin Master pode cadastrar usuários." });

    const b = await req.json();
    const nome = String(b.nome ?? "").trim();
    const email = String(b.email ?? "").trim().toLowerCase();
    const telefone = String(b.telefone ?? "").trim() || null;
    const senha = String(b.senha ?? "");
    const papel = String(b.papel ?? "cliente");
    if (!nome || !email.includes("@")) return json({ erro: "Informe nome e e-mail válidos." });
    if (senha.length < 6) return json({ erro: "A senha provisória precisa ter pelo menos 6 caracteres." });
    if (!["cliente", "gerente", "admin"].includes(papel)) return json({ erro: "Papel inválido." });

    const { data, error } = await admin.auth.admin.createUser({
      email, password: senha, email_confirm: true, user_metadata: { nome, telefone },
    });
    if (error || !data?.user) {
      const m = error?.message ?? "";
      return json({ erro: /already|registered|exists/i.test(m) ? "Já existe um cadastro com este e-mail." : m || "Não foi possível criar o usuário." });
    }
    const { error: erroPerfil } = await admin.from("profiles")
      .update({ nome, telefone, papel, precisa_trocar_senha: true }).eq("id", data.user.id);
    if (erroPerfil) return json({ erro: "Usuário criado, mas o papel não foi salvo: " + erroPerfil.message });
    return json({ id: data.user.id });
  } catch (e) {
    return json({ erro: (e as Error).message ?? "Erro inesperado." });
  }
});
