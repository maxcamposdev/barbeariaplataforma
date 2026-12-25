"use client";
import { createClient } from "@/lib/supabase/client";

export const CLIENTE_SESSION_KEY = "barbearia_cliente_session";
export const CLIENTE_SESSION_P_KEY = "barbearia_cliente_session_p";
export const CLIENTE_LEMBRAR_KEY = "barbearia_cliente_lembrar";

export type ClienteSession = { id: string; nome: string; whatsapp: string; email?: string | null };
export type ClienteAuthResult = { error?: string; session?: ClienteSession };

export function normalizeDigits(v: string) {
  return (v || "").replace(/\D/g, "");
}

export async function hashSenha(s: string): Promise<string> {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("barbearia::" + s));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return "plain::" + s;
  }
}

export function getClienteSession(): ClienteSession | null {
  if (typeof window === "undefined") return null;
  try {
    const rp = window.localStorage.getItem(CLIENTE_SESSION_P_KEY);
    if (rp) return JSON.parse(rp);
  } catch {}
  try {
    const raw = window.sessionStorage.getItem(CLIENTE_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setClienteSession(c: ClienteSession | null, lembrar?: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (c && lembrar) {
      window.localStorage.setItem(CLIENTE_SESSION_P_KEY, JSON.stringify(c));
      window.sessionStorage.removeItem(CLIENTE_SESSION_KEY);
    } else if (c) {
      window.sessionStorage.setItem(CLIENTE_SESSION_KEY, JSON.stringify(c));
    } else {
      window.localStorage.removeItem(CLIENTE_SESSION_P_KEY);
      window.sessionStorage.removeItem(CLIENTE_SESSION_KEY);
    }
  } catch {}
}

export async function clienteSignup(nome: string, whatsapp: string, email: string, senha: string, lembrar?: boolean): Promise<ClienteAuthResult> {
  const supabase = createClient();
  const wNorm = normalizeDigits(whatsapp);
  if (nome.trim().length < 3 || /[0-9]/.test(nome.trim())) return { error: "Digite seu nome completo (apenas letras)." };
  if (wNorm.length !== 11) return { error: "WhatsApp inválido — digite DDD + 9 dígitos: (00) 00000-0000." };
  if ((senha || "").length < 4) return { error: "A senha precisa ter pelo menos 4 caracteres." };
  const { data: dup } = await supabase.from("barbearia_clientes").select("id").eq("whatsapp_norm", wNorm).maybeSingle();
  if (dup) return { error: "Já existe conta com esse WhatsApp — use Entrar com ele e sua senha." };
  const senhaHash = await hashSenha(senha);
  const { data, error } = await supabase
    .from("barbearia_clientes")
    .insert({ nome: nome.trim(), whatsapp: whatsapp.trim(), whatsapp_norm: wNorm, email: email.trim().toLowerCase() || null, senha: senhaHash })
    .select()
    .single();
  if (error) return { error: "Falha ao criar conta: " + error.message };
  const c = data as { id: string; nome: string; whatsapp: string; email: string | null };
  const session: ClienteSession = { id: c.id, nome: c.nome, whatsapp: c.whatsapp, email: c.email };
  setClienteSession(session, lembrar);
  return { session };
}

export async function clienteLogin(identificador: string, senha: string, lembrar?: boolean): Promise<ClienteAuthResult> {
  const supabase = createClient();
  const id = (identificador || "").trim();
  const digits = normalizeDigits(id);
  if (!id || !(senha || "")) return { error: "Preencha WhatsApp/e-mail e a senha." };
  let q = supabase.from("barbearia_clientes").select("*");
  if (!id.includes("@") && digits.length >= 10) q = q.eq("whatsapp_norm", digits);
  else q = q.eq("email", id.toLowerCase());
  const { data, error } = await q.maybeSingle();
  if (error || !data) return { error: "Conta não encontrada — confira WhatsApp/e-mail ou crie a conta." };
  const hash = await hashSenha(senha);
  const row = data as { id: string; nome: string; whatsapp: string; email: string | null; senha: string };
  if (row.senha !== hash && row.senha !== "plain::" + senha) return { error: "Senha incorreta." };
  const session: ClienteSession = { id: row.id, nome: row.nome, whatsapp: row.whatsapp, email: row.email };
  setClienteSession(session, lembrar);
  return { session };
}

export async function clienteEsqueci(identificador: string) {
  try {
    await createClient().from("admin_notifications").insert({
      type: "reset_senha_cliente",
      title: "Cliente pediu reset de senha",
      message: `Cliente ${identificador} pediu redefinição de senha — resetar no painel de Clientes.`,
      read: false,
      target_tab: "clientes",
    });
  } catch {}
  return { ok: true };
}

export async function clienteTrocarSenha(id: string, atual: string, nova: string): Promise<ClienteAuthResult> {
  const supabase = createClient();
  if ((nova || "").length < 4) return { error: "A nova senha precisa ter pelo menos 4 caracteres." };
  const { data, error } = await supabase.from("barbearia_clientes").select("senha").eq("id", id).maybeSingle();
  if (error || !data) return { error: "Conta não encontrada." };
  const hAtual = await hashSenha(atual);
  if (data.senha !== hAtual && data.senha !== "plain::" + atual) return { error: "Senha atual incorreta." };
  const hNova = await hashSenha(nova);
  const { error: upErr } = await supabase.from("barbearia_clientes").update({ senha: hNova }).eq("id", id);
  if (upErr) return { error: "Falha ao atualizar: " + upErr.message };
  return {};
}
