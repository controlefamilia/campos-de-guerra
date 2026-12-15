// Contas de menores de idade, sempre pelo responsável (pai, mãe ou responsável legal).
// acao "criar":   cria o login do menor (usuário e senha definidos pelo responsável), bloqueado até o responsável liberar
// acao "liberar": libera ou bloqueia o login do menor
// acao "senha":   o responsável troca a senha do menor
// acao "conferir": lê de novo os documentos (depois de reenviar as fotos)
// Conferência automática: lê o documento do responsável e o do menor (API do Claude, segredo ANTHROPIC_API_KEY)
// e aprova quando o nome do pai ou da mãe que fez o cadastro aparece na filiação do documento do menor.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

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

const MODELO = Deno.env.get("ANTHROPIC_MODELO") ?? "claude-sonnet-5-5";
const PEQUENAS = new Set(["de", "da", "do", "das", "dos", "e"]);
const partes = (n: unknown) => String(n ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !PEQUENAS.has(w));
// Mesmo nome: primeiro nome igual e, se os dois tiverem sobrenome, pelo menos um sobrenome em comum
function mesmoNome(a: unknown, b: unknown) {
  const x = partes(a), y = partes(b);
  if (!x.length || !y.length || x[0] !== y[0]) return false;
  if (x.length === 1 || y.length === 1) return true;
  return x.slice(1).some((w) => y.slice(1).includes(w));
}
const PROMPT = `Você confere documentos brasileiros (RG, CNH, certidão de nascimento ou documento de identidade) para o cadastro de um menor de idade em um site de airsoft.
Imagens 1 e 2: documento do RESPONSÁVEL (frente e verso). Imagens 3 e 4: documento do MENOR (frente e verso).
Leia com atenção e responda SOMENTE com um JSON, sem texto antes ou depois, neste formato:
{"legivel_responsavel": true|false, "legivel_menor": true|false, "nome_responsavel": "nome completo como está no documento ou null",
 "nome_menor": "nome completo como está no documento ou null", "nascimento_menor": "AAAA-MM-DD ou null",
 "filiacao_menor": ["nomes do pai e da mãe que aparecem no documento do menor"], "tipo_doc_menor": "RG, certidão, CNH... ou null", "observacao": "frase curta"}
Não invente nada: o que não der para ler fica null (ou lista vazia). "legivel" é false se a foto estiver cortada, borrada, escura ou não for um documento.`;

async function lerImagem(admin: any, caminho: string | null) {
  if (!caminho) return null;
  const { data, error } = await admin.storage.from("documentos").download(caminho);
  if (error || !data) return null;
  return encodeBase64(new Uint8Array(await data.arrayBuffer()));
}

// Lê os documentos, decide e grava. Sem chave ou com falha na leitura: fica na fila de conferência do Suporte.
async function conferir(admin: any, depId: string) {
  const chave = Deno.env.get("ANTHROPIC_API_KEY");
  const { data: dep } = await admin.from("profiles").select("id, nome, data_nascimento, parentesco, responsavel_id").eq("id", depId).single();
  const { data: resp } = await admin.from("profiles").select("id, nome").eq("id", dep.responsavel_id).single();
  const { data: doc } = await admin.from("dependente_documentos").select("*").eq("dependente_id", depId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!chave || !doc?.menor_frente_path) return { status: "pendente" };
  const fotos = await Promise.all([doc.frente_path, doc.verso_path, doc.menor_frente_path, doc.menor_verso_path].map((c) => lerImagem(admin, c)));
  if (fotos.some((f) => !f)) return { status: "pendente" };
  let analise: any = null;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: AbortSignal.timeout(60000),
      headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODELO, max_tokens: 700, messages: [{ role: "user", content: [
        ...fotos.map((f) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: f } })),
        { type: "text", text: PROMPT }] }] }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j?.error?.message ?? `API ${r.status}`);
    const texto = (j.content ?? []).map((c: any) => c.text ?? "").join("");
    analise = JSON.parse(texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1));
  } catch (e) {
    await admin.from("dependente_documentos").update({ analise: { erro: (e as Error).message }, analisado_em: new Date().toISOString() }).eq("id", doc.id);
    return { status: "pendente" };
  }
  // Decisão
  let motivo = "";
  if (!analise.legivel_responsavel || !analise.legivel_menor) motivo = "Não foi possível ler as fotos dos documentos. Envie fotos nítidas, inteiras e sem reflexo, de frente e verso.";
  else if (!mesmoNome(analise.nome_responsavel, resp.nome)) motivo = "O nome no documento do responsável é diferente do nome desta conta. Quem faz o cadastro precisa enviar o próprio documento.";
  else if (!mesmoNome(analise.nome_menor, dep.nome)) motivo = "O nome no documento do menor é diferente do nome cadastrado. Confira o nome completo do menor.";
  else if (analise.nascimento_menor && dep.data_nascimento && analise.nascimento_menor !== dep.data_nascimento) motivo = "A data de nascimento no documento do menor é diferente da cadastrada.";
  else if (!(analise.filiacao_menor ?? []).some((n: string) => mesmoNome(n, analise.nome_responsavel))) motivo = "O nome de quem fez o cadastro não aparece como pai ou mãe no documento do menor. O pai ou a mãe que consta no documento do menor precisa fazer o cadastro dele.";
  await admin.from("dependente_documentos").update({ analise, analisado_em: new Date().toISOString() }).eq("id", doc.id);
  // Responsável legal (tutor) não aparece na filiação: vai para a conferência do Suporte, com a leitura já feita
  if (dep.parentesco === "responsavel_legal" && !motivo.startsWith("Não foi") && motivo.includes("pai ou mãe")) return { status: "pendente" };
  const aprovado = !motivo;
  await admin.from("profiles").update({ menor_status: aprovado ? "aprovado" : "recusado", menor_motivo: aprovado ? null : motivo, menor_conferido_em: new Date().toISOString(), menor_conferido_por: null }).eq("id", depId);
  await admin.rpc("notificar", { p_user: resp.id, p_tipo: "sistema", p_titulo: aprovado ? "Cadastro do menor aprovado" : "Cadastro do menor cancelado",
    p_texto: aprovado ? `${dep.nome} já pode receber ingressos. Na portaria, leve seu documento.` : `Motivo: ${motivo}`, p_link: "#/dependentes" });
  await admin.from("auditoria").insert({ quem: null, acao: aprovado ? "aprovou cadastro de menor (conferência automática)" : "cancelou cadastro de menor (conferência automática)", tabela: "profiles", registro_id: depId });
  return { status: aprovado ? "aprovado" : "recusado", motivo: motivo || undefined };
}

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
      const mFrente = String(b.menor_frente_path ?? ""), mVerso = String(b.menor_verso_path ?? "");
      if (nome.length < 3 || nome.length > 120) return json({ erro: "Informe o nome completo do menor." });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nasc) || idade(nasc) >= 18 || idade(nasc) < 0) return json({ erro: "A data de nascimento precisa ser de alguém com menos de 18 anos." });
      if (!/^[a-z0-9._]{4,20}$/.test(usuario)) return json({ erro: "Usuário: de 4 a 20 letras minúsculas, números, ponto ou sublinhado, sem espaços." });
      if (senha.length < 8) return json({ erro: "A senha precisa ter pelo menos 8 caracteres." });
      if (!["pai", "mae", "responsavel_legal"].includes(parentesco)) return json({ erro: "Informe o parentesco." });
      if (b.consentimento !== true) return json({ erro: "É preciso confirmar a autorização do responsável." });
      if (!frente.startsWith(resp.id + "/") || !verso || !verso.startsWith(resp.id + "/")) return json({ erro: "Envie a frente e o verso do seu documento." });
      if (!mFrente.startsWith(resp.id + "/") || !mVerso.startsWith(resp.id + "/")) return json({ erro: "Envie a frente e o verso do documento do menor." });
      const { data: existe } = await admin.from("profiles").select("id").eq("usuario", usuario).maybeSingle();
      if (existe) return json({ erro: "Este usuário já existe. Escolha outro." });

      const { data, error } = await admin.auth.admin.createUser({ email: `${usuario}@${DOMINIO}`, password: senha, email_confirm: true, user_metadata: { nome }, ban_duration: BLOQUEIO });
      if (error || !data?.user) {
        const m = error?.message ?? "";
        return json({ erro: /already|registered|exists/i.test(m) ? "Este usuário já existe. Escolha outro." : /weak|pwned|password/i.test(m) ? "Escolha uma senha mais forte." : m || "Não foi possível criar a conta." });
      }
      const id = data.user.id;
      const { error: e1 } = await admin.from("profiles").update({ nome, data_nascimento: nasc, responsavel_id: resp.id, parentesco, menor_status: "pendente", login_liberado: false, usuario, telefone: null, aceite_termos_em: new Date().toISOString() }).eq("id", id);
      const { error: e2 } = e1 ? { error: null } : await admin.from("dependente_documentos").insert({ dependente_id: id, responsavel_id: resp.id, frente_path: frente, verso_path: verso, menor_frente_path: mFrente, menor_verso_path: mVerso });
      if (e1 || e2) { await admin.auth.admin.deleteUser(id); return json({ erro: "Não foi possível concluir o cadastro: " + (e1 ?? e2)!.message }); }
      await admin.from("auditoria").insert({ quem: resp.id, acao: "cadastrou dependente menor", tabela: "profiles", registro_id: id });
      const c = await conferir(admin, id).catch(() => ({ status: "pendente" }));
      return json({ id, usuario, conferencia: c.status, motivo: (c as any).motivo });
    }

    const id = String(b.dependente_id ?? "");
    const { data: dep } = await admin.from("profiles").select("id, nome, responsavel_id, menor_status").eq("id", id).maybeSingle();
    if (!dep || dep.responsavel_id !== resp.id) return json({ erro: "Dependente não encontrado." });

    if (acao === "liberar") {
      const liberar = b.liberar === true;
      const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: liberar ? "none" : BLOQUEIO });
      if (error) return json({ erro: error.message });
      await admin.from("profiles").update({ login_liberado: liberar }).eq("id", id);
      await admin.from("auditoria").insert({ quem: resp.id, acao: liberar ? "liberou o login do dependente" : "bloqueou o login do dependente", tabela: "profiles", registro_id: id });
      return json({ ok: true, liberado: liberar });
    }

    if (acao === "conferir") {
      if (dep.menor_status !== "pendente") return json({ conferencia: dep.menor_status });
      const c = await conferir(admin, id).catch(() => ({ status: "pendente" }));
      return json({ conferencia: c.status, motivo: (c as any).motivo });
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
