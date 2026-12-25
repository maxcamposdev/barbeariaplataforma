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

  useEffect(() => {
    const supabase = createClient();
    void supabase.auth.getUser().then(async ({ data }) => {
      if (data.user) {
        const { data: membership } = await supabase
          .from("barbearia_members")
          .select("role, active")
          .eq("user_id", data.user.id)
          .maybeSingle();
        setAuthorized(Boolean(membership?.active && ["owner", "technical", "admin"].includes(membership.role)));
      }
      setChecked(true);
    }).catch(() => setChecked(true));
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const supabase = createClient();
    const { error: authError, data } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(), password,
    });
    if (authError || !data.user) {
      setError("Não foi possível autenticar. Confira seu e-mail e senha.");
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
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    setAuthorized(false);
    setEmail("");
    setPassword("");
  }

  if (!checked) return null;

  if (!authorized) {
    return (
      <div className="min-h-screen bg-black text-zinc-100 flex items-center justify-center px-4">
        <div className="w-full max-w-md bg-black border border-[#D4AF37]/30 rounded-2xl p-8 shadow-2xl shadow-[#D4AF37]/10">
          <div className="flex flex-col items-center mb-6">
            <img src="/logo.jpg" alt="Barbearia" className="h-24 h-24 w-auto object-contain rounded-lg mb-4" />
            <div className="flex items-center gap-2 text-[#E5C158] text-sm font-semibold">
              <Lock className="w-4 h-4" /> Acesso Administrativo
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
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
      <div className="fixed bottom-4 right-4 z-50">
        <button
          onClick={handleLogout}
          className="bg-zinc-900 border border-zinc-700 hover:border-red-500/60 text-zinc-300 hover:text-red-300 text-xs font-semibold px-3 py-2 rounded-lg shadow-lg cursor-pointer"
        >
          Sair do Admin
        </button>
      </div>
    </div>
  );
}
