// Contas de menores de idade, sempre pelo responsável (pai, mãe ou responsável legal).
// acao "criar":   cria o login do menor (usuário e senha definidos pelo responsável), bloqueado até o responsável liberar
// acao "liberar": libera ou bloqueia o login do menor
// acao "senha":   o responsável troca a senha do menor
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corpo: unknown) => new Response(JSON.stringify(corpo), { headers: { ...cors, "Content-Type": "application/json" } });
const DOMINIO = "dependentes.campo-de-batalha.pages.dev";
const BLOQUEIO = "876000h"; // cerca de 100 anos: login parado até o responsável liberar

const idade = (nasc: string) => {
  const n = new Date(nasc + "T00:00:00Z"), h = new Date();
  let a = h.getUTCFullYear() - n.getUTCFullYear();
  if (h.getUTCMonth() < n.getUTCMonth() || (h.getUTCMonth() === n.getUTCMonth() && h.getUTCDate() < n.getUTCDate())) a--;
  return a;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido." });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    const { data: quem, error: erroLogin } = await admin.auth.getUser(token);
    if (erroLogin || !quem?.user) return json({ erro: "Sessão expirada. Entre de novo." });
    const { data: resp } = await admin.from("profiles").select("id, nome, data_nascimento, responsavel_id, perfil_suspenso").eq("id", quem.user.id).single();
    if (!resp) return json({ erro: "Conta não encontrada." });
    if (resp.responsavel_id) return json({ erro: "Conta de menor não pode cadastrar dependentes." });
    if (resp.perfil_suspenso) return json({ erro: "Sua conta está suspensa." });
    if (!resp.data_nascimento || idade(resp.data_nascimento) < 18) return json({ erro: "Só um operador maior de idade, com data de nascimento no cadastro, pode cadastrar um menor." });

    const b = await req.json();
    const acao = String(b.acao ?? "");

    if (acao === "criar") {
      const nome = String(b.nome ?? "").trim();
      const nasc = String(b.data_nascimento ?? "");
      const usuario = String(b.usuario ?? "").trim().toLowerCase();
      const senha = String(b.senha ?? "");
      const parentesco = String(b.parentesco ?? "");
      const frente = String(b.frente_path ?? ""), verso = b.verso_path ? String(b.verso_path) : null;
      if (nome.length < 3 || nome.length > 120) return json({ erro: "Informe o nome completo do menor." });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nasc) || idade(nasc) >= 18 || idade(nasc) < 0) return json({ erro: "A data de nascimento precisa ser de alguém com menos de 18 anos." });
      if (!/^[a-z0-9._]{4,20}$/.test(usuario)) return json({ erro: "Usuário: de 4 a 20 letras minúsculas, números, ponto ou sublinhado, sem espaços." });
      if (senha.length < 8) return json({ erro: "A senha precisa ter pelo menos 8 caracteres." });
      if (!["pai", "mae", "responsavel_legal"].includes(parentesco)) return json({ erro: "Informe o parentesco." });
      if (b.consentimento !== true) return json({ erro: "É preciso confirmar a autorização do responsável." });
      if (!frente.startsWith(resp.id + "/") || (verso && !verso.startsWith(resp.id + "/"))) return json({ erro: "Envie as fotos do seu documento pela tela de dependentes." });
      const { data: existe } = await admin.from("profiles").select("id").eq("usuario", usuario).maybeSingle();
      if (existe) return json({ erro: "Este usuário já existe. Escolha outro." });

      const { data, error } = await admin.auth.admin.createUser({ email: `${usuario}@${DOMINIO}`, password: senha, email_confirm: true, user_metadata: { nome }, ban_duration: BLOQUEIO });
      if (error || !data?.user) {
        const m = error?.message ?? "";
        return json({ erro: /already|registered|exists/i.test(m) ? "Este usuário já existe. Escolha outro." : /weak|pwned|password/i.test(m) ? "Escolha uma senha mais forte." : m || "Não foi possível criar a conta." });
      }
      const id = data.user.id;
      const { error: e1 } = await admin.from("profiles").update({ nome, data_nascimento: nasc, responsavel_id: resp.id, parentesco, menor_status: "pendente", login_liberado: false, usuario, telefone: null, aceite_termos_em: new Date().toISOString() }).eq("id", id);
      const { error: e2 } = e1 ? { error: null } : await admin.from("dependente_documentos").insert({ dependente_id: id, responsavel_id: resp.id, frente_path: frente, verso_path: verso });
      if (e1 || e2) { await admin.auth.admin.deleteUser(id); return json({ erro: "Não foi possível concluir o cadastro: " + (e1 ?? e2)!.message }); }
      await admin.from("auditoria").insert({ quem: resp.id, acao: "cadastrou dependente menor", tabela: "profiles", registro_id: id });
      return json({ id, usuario });
    }

    const id = String(b.dependente_id ?? "");
    const { data: dep } = await admin.from("profiles").select("id, nome, responsavel_id").eq("id", id).maybeSingle();
    if (!dep || dep.responsavel_id !== resp.id) return json({ erro: "Dependente não encontrado." });

    if (acao === "liberar") {
      const liberar = b.liberar === true;
      const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: liberar ? "none" : BLOQUEIO });
      if (error) return json({ erro: error.message });
      await admin.from("profiles").update({ login_liberado: liberar }).eq("id", id);
      await admin.from("auditoria").insert({ quem: resp.id, acao: liberar ? "liberou o login do dependente" : "bloqueou o login do dependente", tabela: "profiles", registro_id: id });
      return json({ ok: true, liberado: liberar });
    }

    if (acao === "senha") {
      const senha = String(b.senha ?? "");
      if (senha.length < 8) return json({ erro: "A senha precisa ter pelo menos 8 caracteres." });
      const { error } = await admin.auth.admin.updateUserById(id, { password: senha });
      if (error) return json({ erro: /weak|pwned|password/i.test(error.message) ? "Escolha uma senha mais forte." : error.message });
      await admin.from("auditoria").insert({ quem: resp.id, acao: "trocou a senha do dependente", tabela: "profiles", registro_id: id });
      return json({ ok: true });
    }
    return json({ erro: "Ação inválida." });
  } catch (e) {
    return json({ erro: (e as Error).message ?? "Erro inesperado." });
  }
});
