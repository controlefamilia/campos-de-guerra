// Recuperação de senha pelo próprio cliente: confere e-mail, telefone e data de nascimento e grava a senha nova.
// Só vale para contas de cliente; equipe (gerente, colaborador, admin) recupera pelo Admin Master.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corpo: unknown) =>
  new Response(JSON.stringify(corpo), { headers: { ...cors, "Content-Type": "application/json" } });
const digitos = (t: unknown) => String(t ?? "").replace(/\D/g, "");
const NAO_CONFERE = "Os dados não conferem com o cadastro. Confira e tente de novo.";
const EQUIPE = { erro: "Contas da equipe recuperam a senha com a administração.", pedir: true };

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido." });
  try {
    const b = await req.json();
    const email = String(b.email ?? "").trim().toLowerCase();
    const telefone = digitos(b.telefone);
    const nascimento = String(b.data_nascimento ?? "");
    const senha = String(b.nova_senha ?? "");
    if (!email.includes("@") || telefone.length < 8 || !/^\d{4}-\d{2}-\d{2}$/.test(nascimento)) return json({ erro: "Preencha e-mail, telefone e data de nascimento." });
    if (senha.length < 8) return json({ erro: "A nova senha precisa ter pelo menos 8 caracteres." });

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const umaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count: doEmail } = await admin.from("recuperacao_tentativas").select("id", { count: "exact", head: true }).eq("email", email).gte("quando", umaHora);
    if ((doEmail ?? 0) >= 3) return json({ erro: "Muitas tentativas para este e-mail. Tente de novo em uma hora ou peça a senha à administração.", bloqueado: true });
    const { count: geral } = await admin.from("recuperacao_tentativas").select("id", { count: "exact", head: true }).gte("quando", umaHora);
    if ((geral ?? 0) >= 60) return json({ erro: "Recuperação indisponível no momento. Tente mais tarde.", bloqueado: true });

    const falhou = async () => { await admin.from("recuperacao_tentativas").insert({ email }); return json({ erro: NAO_CONFERE }); };

    const { data: perfil } = await admin.from("profiles").select("id, papel, telefone, data_nascimento").ilike("email", email).maybeSingle();
    if (!perfil) return await falhou();
    if (perfil.papel !== "cliente") return json(EQUIPE);
    const { count: escalas } = await admin.from("evento_colaboradores").select("evento_id", { count: "exact", head: true }).eq("user_id", perfil.id);
    if ((escalas ?? 0) > 0) return json(EQUIPE);
    const { count: grants } = await admin.from("permissoes").select("chave", { count: "exact", head: true }).eq("user_id", perfil.id);
    if ((grants ?? 0) > 0) return json(EQUIPE);
    if (!perfil.data_nascimento) return json({ erro: "Este cadastro é antigo e não tem data de nascimento. Peça a nova senha à administração.", pedir: true });

    const telCadastro = digitos(perfil.telefone);
    const confere = telCadastro.length >= 8 && telCadastro.slice(-8) === telefone.slice(-8) && perfil.data_nascimento === nascimento;
    if (!confere) return await falhou();

    const { error } = await admin.auth.admin.updateUserById(perfil.id, { password: senha });
    if (error) return json({ erro: /weak|pwned|password/i.test(error.message) ? "Escolha uma senha mais forte." : error.message });
    await admin.from("profiles").update({ precisa_trocar_senha: false }).eq("id", perfil.id);
    await admin.from("auditoria").insert({ quem: perfil.id, acao: "recuperou a senha", tabela: "profiles", registro_id: perfil.id });
    return json({ ok: true });
  } catch (e) {
    return json({ erro: (e as Error).message ?? "Erro inesperado." });
  }
});
