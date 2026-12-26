"use client";

import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";


export default function AdminAuthGate({ children }: { children: React.ReactNode }) {
  const [authorized, setAuthorized] = useState(false);
  const [checked, setChecked] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [remember, setRemember] = useState(true);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [info, setInfo] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [newPass, setNewPass] = useState("");
  const [confPass, setConfPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [passOpen, setPassOpen] = useState(false);
  const [curPass, setCurPass] = useState("");
  const [passMsg, setPassMsg] = useState("");
  const [passOk, setPassOk] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    const saved = window.localStorage.getItem("barbearia_admin_email");
    if (saved) {
      setEmail(saved);
      setRemember(true);
    }
    if (window.location.search.includes("recovery=1")) setRecoveryMode(true);
    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
    });
    const checkTimer = window.setTimeout(() => setChecked(true), 6000);
    void recheckMembership().catch(() => setChecked(true)).finally(() => { window.clearTimeout(checkTimer); });
    return () => {
      authSub.subscription.unsubscribe();
      window.clearTimeout(checkTimer);
    };
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const supabase = createClient();
    const { error: authError, data } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(), password,
    });
    if (authError || !data.user) {
      setError(("Não foi possível autenticar: " + (authError ? authError.message + " (código " + (authError.status || "?") + ")" : "confira e-mail e senha")));
      return;
    }
    const { data: membership, error: memberError } = await supabase
      .from("barbearia_members")
      .select("role, active")
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (memberError || !membership?.active || !["owner", "technical", "admin"].includes(membership.role)) {
      await supabase.auth.signOut();
      setError("Usuário sem permissão administrativa ativa. Solicite ao proprietário a liberação do acesso.");
      return;
    }
    setAuthorized(true);
    setPassword("");
    if (remember) {
      window.localStorage.setItem("barbearia_admin_email", email.trim().toLowerCase());
    } else {
      window.localStorage.removeItem("barbearia_admin_email");
    }
  }

  async function recheckMembership() {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const { data: membership } = await supabase
        .from("barbearia_members")
        .select("role, active")
        .eq("user_id", data.user.id)
        .maybeSingle();
      setAuthorized(Boolean(membership?.active && ["owner", "technical", "admin"].includes(membership.role)));
    } else {
      setAuthorized(false);
    }
    setChecked(true);
  }

  async function handleForgot() {
    if (!forgotEmail.trim()) {
      setError("Digite o e-mail cadastrado para recuperar o acesso.");
      return;
    }
    setError("");
    setInfo("");
    setBusy(true);
    const supabase = createClient();
    const { error: fpError } = await supabase.auth.resetPasswordForEmail(forgotEmail.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/admin?recovery=1`,
    });
    setBusy(false);
    if (fpError) {
      setInfo("");
      setError("Não foi possível enviar o e-mail de recuperação. Tente novamente.");
      return;
    }
    setError("");
    setInfo("Se este e-mail estiver cadastrado, você receberá um link para definir uma nova senha. Verifique a caixa de entrada e o spam.");
    setForgotOpen(false);
  }

  async function handleNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPass.length < 6) {
      setError("A nova senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    if (newPass !== confPass) {
      setError("A confirmação não confere com a nova senha.");
      return;
    }
    setError("");
    setBusy(true);
    const supabase = createClient();
    const { error: upError } = await supabase.auth.updateUser({ password: newPass });
    setBusy(false);
    if (upError) {
      setError("Não foi possível salvar a nova senha. Abra o link do e-mail novamente.");
      return;
    }
    window.history.replaceState(null, "", "/admin");
    setRecoveryMode(false);
    setNewPass("");
    setConfPass("");
    await recheckMembership();
  }
  async function changeOwnPassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPass.length < 6) {
      setPassOk(false);
      setPassMsg("A nova senha precisa ter pelo menos 6 caracteres.");
      return;
    }
    if (newPass !== confPass) {
      setPassOk(false);
      setPassMsg("A confirmação não confere com a nova senha.");
      return;
    }
    setPassMsg("");
    setBusy(true);
    const supabase = createClient();
    const { data: userData } = await supabase.auth.getUser();
    const emailNow = userData.user?.email || email;
    const { error: checkError } = await supabase.auth.signInWithPassword({ email: emailNow, password: curPass });
    if (checkError) {
      setBusy(false);
      setPassOk(false);
      setPassMsg("Senha atual incorreta.");
      return;
    }
    const { error: upError } = await supabase.auth.updateUser({ password: newPass });
    setBusy(false);
    if (upError) {
      setPassOk(false);
      setPassMsg("Não foi possível salvar a nova senha. Tente novamente.");
      return;
    }
    setPassOk(true);
    setPassMsg("Senha alterada com sucesso! Use a nova no próximo login.");
    setCurPass("");
    setNewPass("");
    setConfPass("");
    setTimeout(() => { setPassOpen(false); setPassMsg(""); }, 2500);
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    setAuthorized(false);
    setPassword("");
    const savedEmail = window.localStorage.getItem("barbearia_admin_email");
    if (savedEmail) {
      setEmail(savedEmail);
      setRemember(true);
    } else {
      setEmail("");
    }
  }

  if (!checked) return null;

  if (!authorized || recoveryMode) {
    return (
      <div className="min-h-screen bg-black text-zinc-100 flex items-center justify-center px-4">
        <div className="w-full max-w-md bg-black border border-[#D4AF37]/30 rounded-2xl p-8 shadow-2xl shadow-[#D4AF37]/10">
          <div className="flex flex-col items-center mb-6">
            <img src="/logo.jpg" alt="Barbearia" className="h-24 h-24 w-auto object-contain rounded-lg mb-4" />
            <div className="flex items-center gap-2 text-[#E5C158] text-sm font-semibold">
              <Lock className="w-4 h-4" /> Acesso Administrativo
            </div>
          </div>

          {recoveryMode && (
            <form onSubmit={handleNewPassword} className="space-y-4 mb-6">
              <p className="text-xs text-zinc-400 bg-zinc-950 border border-[#D4AF37]/30 rounded-xl px-3 py-2">
                Defina uma nova senha para o acesso administrativo.
              </p>
              <div>
                <label className="block text-sm text-zinc-300 mb-1">Nova senha</label>
                <input
                  required
                  type="password"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="block text-sm text-zinc-300 mb-1">Confirmar nova senha</label>
                <input
                  required
                  type="password"
                  value={confPass}
                  onChange={(e) => setConfPass(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              {error && <p className="text-xs text-red-400">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold py-3 rounded-xl cursor-pointer disabled:opacity-50"
              >
                {busy ? "Salvando..." : "Salvar nova senha"}
              </button>
            </form>
          )}

          <form onSubmit={handleLogin} className={recoveryMode ? "hidden" : "space-y-4"}>
            <div>
              <label className="block text-sm text-zinc-300 mb-1">E-mail</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@barbearia.com"
                className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block text-sm text-zinc-300 mb-1">Senha</label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            {error && <p className="text-xs text-red-400">{error}</p>}
            <button
              type="submit"
              className="w-full bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold py-3 rounded-xl cursor-pointer"
            >
              Entrar
            </button>
            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="accent-[#D4AF37] cursor-pointer"
                />
                Lembrar acesso
              </label>
              <button
                type="button"
                onClick={() => { setForgotOpen((v) => !v); setInfo(""); setError(""); }}
                className="text-[#D4AF37] hover:text-[#F3D066] font-semibold cursor-pointer"
              >
                Esqueci minha senha
              </button>
            </div>
            {forgotOpen && (
              <div className="border border-zinc-700 rounded-xl p-3 space-y-2 bg-zinc-950">
                <label className="block text-xs text-zinc-300">E-mail cadastrado</label>
                <input
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="admin@barbearia.com"
                  className="w-full bg-black border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#D4AF37]"
                />
                <button
                  type="button"
                  onClick={handleForgot}
                  disabled={busy}
                  className="w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold py-2 rounded-lg text-xs cursor-pointer disabled:opacity-50"
                >
                  {busy ? "Enviando..." : "Enviar link de recuperação"}
                </button>
              </div>
            )}
            {info && <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">{info}</p>}
          </form>

          <p className="text-[11px] text-zinc-500 text-center mt-4">
            Acesso protegido pela autenticação e pelas permissões da barbearia.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2">
        <button
          onClick={() => { setPassOpen((v) => !v); setPassMsg(""); }}
          className="bg-zinc-900 border border-zinc-700 hover:border-[#D4AF37]/60 text-zinc-300 hover:text-[#F3D066] text-xs font-semibold px-3 py-2 rounded-lg shadow-lg cursor-pointer"
        >
          Alterar senha
        </button>
        <button
          onClick={handleLogout}
          className="bg-zinc-900 border border-zinc-700 hover:border-red-500/60 text-zinc-300 hover:text-red-300 text-xs font-semibold px-3 py-2 rounded-lg shadow-lg cursor-pointer"
        >
          Sair do Admin
        </button>
      </div>
      {passOpen && (
        <form onSubmit={changeOwnPassword} className="fixed bottom-16 right-4 z-50 w-72 bg-zinc-950 border border-[#D4AF37]/40 rounded-2xl p-4 space-y-3 shadow-2xl">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-[#F3D066]">Alterar minha senha</h3>
            <button type="button" onClick={() => setPassOpen(false)} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
          </div>
          <input type="password" required value={curPass} onChange={(e) => setCurPass(e.target.value)} placeholder="Senha atual" className="w-full bg-black border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
          <input type="password" required value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="Nova senha (mín. 6 caracteres)" className="w-full bg-black border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
          <input type="password" required value={confPass} onChange={(e) => setConfPass(e.target.value)} placeholder="Confirmar nova senha" className="w-full bg-black border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
          {passMsg && <p className={`text-[11px] ${passOk ? "text-emerald-300" : "text-red-300"}`}>{passMsg}</p>}
          <button type="submit" disabled={busy} className="w-full py-2 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold text-xs cursor-pointer disabled:opacity-50">
            {busy ? "Salvando..." : "Salvar nova senha"}
          </button>
        </form>
      )}
    </div>
  );
}
