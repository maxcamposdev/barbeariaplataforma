"use client";
import MiniCalendarPicker from "@/components/MiniCalendarPicker";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, DollarSign, Bell, Lock, Clock, Scissors, LogOut, ChevronLeft, ChevronRight } from "lucide-react";
import { loadStore, saveStore, DEFAULT_STORE, type StoreData } from "@/lib/store";
import { replaceSchedule } from "@/lib/supabase/sync";
import { createClient } from "@/lib/supabase/client";

type Appt = {
  id: number;
  kind?: "agendamento" | "bloqueio";
  date: string;
  startTime: string;
  duration: number;
  clientName: string;
  barber: string;
  services: { name: string; price: number; duration: number }[];
  products?: { name: string; price: number; qty?: number }[];
  status: string;
  comandaCobrada?: boolean;
};

type Comm = {
  id: number;
  barber: string;
  clientName: string;
  service: string;
  origin: string;
  amount: number;
  dateLabel: string;
  paid: boolean;
};

type FolhaReportP = {
  label: string;
  sentAt: string;
  conf: { name: string; usos: number; comms: number; esperado: number; registrado: number; dif: number; ok: boolean }[];
  clubRows: { d: string; cli: string; svc: string; bar: string; val: number }[];
  atendRows?: { d: string; cli: string; svc: string; bar: string; val: number; st?: string }[];
  svcRows?: { d: string; cli: string; svc: string; bar: string; val: number; st?: string }[];
  prodRows: { d: string; cli: string; svc: string; bar: string; val: number; st?: string }[];
  totals: { club: number; avulso?: number; atend?: number; svc?: number; prod: number; geral: number };
};

type Vale = {
  id: number;
  collaborator?: string;
  description?: string;
  amount?: number;
  date?: string;
};

const APPT_KEY = "barbearia_appointments_v1";
const CLUB_KEY = "barbearia_club_fixed_v3";
const VALES_KEY = "barbearia_vales_v1";
const STORE_PURCHASES_KEY = "barbearia_collab_store_purchases_v1";
const FOLHA_KEY = "barbearia_club_folha_v1";
const SESSION_KEY = "barbearia_collab_session";

const START_HOUR = 8;
const END_HOUR = 20;
const SLOT_MIN = 30;
const PX_PER_SLOT = 38;

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function toMin(hhmm: string) {
  const [h, m] = (hhmm || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function money(v: number) {
  return `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
}

let lastChimeAt = 0;
function playCollabChime() {
  if (typeof window === "undefined") return;
  const nowT = Date.now();
  if (nowT - lastChimeAt < 60000) return;
  lastChimeAt = nowT;
  try {
    const audio = new Audio("/notificacao.mp3");
    audio.volume = 0.85;
    audio.play().catch(() => {});
  } catch {}
}

export default function ColaboradorPage() {
  const [store, setStore] = useState<StoreData>(DEFAULT_STORE);
  const [loggedBarber, setLoggedBarber] = useState<string | null>(null);
  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginErr, setLoginErr] = useState("");
  const [rememberLogin, setRememberLogin] = useState(true);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotUser, setForgotUser] = useState("");
  const [forgotMsg, setForgotMsg] = useState("");
  const [forgotErr, setForgotErr] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("barbearia_collab_remember");
    if (saved) {
      setLoginUser(saved);
      setRememberLogin(true);
    }
  }, []);

  const [selectedDate, setSelectedDate] = useState("");
  const [agendaView, setAgendaView] = useState<"diaria" | "semanal" | "mensal">("diaria");
  const [tab, setTab] = useState<"agenda" | "comissoes" | "vales">("agenda");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [appts, setAppts] = useState<Appt[]>([]);
  const [comms, setComms] = useState<Comm[]>([]);
  const [vales, setVales] = useState<Vale[]>([]);
  const [storePurchases, setStorePurchases] = useState<Vale[]>([]);
  const [folha, setFolha] = useState<{ released: Record<string, { releasedAt: string; report?: FolhaReportP }> }>({ released: {} });
  const [newAlertCount, setNewAlertCount] = useState(0);
  const lastIdsRef = useRef<Set<string>>(new Set());
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifInitRef = useRef(false);

  const [activeApptId, setActiveApptId] = useState<number | null>(null);
  const comandaRef = useRef<HTMLDivElement | null>(null);
  const [apptSvcSel, setApptSvcSel] = useState("");
  const [apptProdSel, setApptProdSel] = useState("");

  function syncAll(allowSound: boolean, activeBarber: string | null) {
    try {
      const s = loadStore();
      setStore(s);

      const rawAppt = localStorage.getItem(APPT_KEY);
      const listAppt: Appt[] = rawAppt ? JSON.parse(rawAppt) : [];
      if (Array.isArray(listAppt)) {
        const rankS: Record<string, number> = { aguardando_pagamento: 0, em_andamento: 1, pago: 2, confirmado: 3, agendado: 4, pendente: 4, nao_compareceu: 5, cancelado: 6 };
        const sigS = (a: Appt) => (a.date || "") + "T" + (a.startTime || "") + "|" + (a.clientName || "") + "|" + (a.barber || "");
        const bestS: Record<string, Appt> = {};
        for (const a of listAppt) { const k = sigS(a); const rk = rankS[String(a.status || "").toLowerCase()] ?? 7; if (!bestS[k] || rk < (rankS[String(bestS[k].status || "").toLowerCase()] ?? 7)) bestS[k] = a; }
        const cleanS = Object.values(bestS).slice(0, 80);
        if (cleanS.length !== listAppt.length) { persistAppts(cleanS); }
        const sigOf = (a: Appt) => [a.barber, a.date, a.startTime, a.kind || "", a.clientName || "", (a.services || []).length].join("|");
        const sigSet = new Set(cleanS.map(sigOf));
        if (allowSound && activeBarber) {
          const added = cleanS.filter(
            (a) =>
              a.kind !== "bloqueio" &&
              a.barber === activeBarber &&
              !lastIdsRef.current.has(sigOf(a))
          );
          if (added.length > 0) {
            setNewAlertCount((prev) => prev + added.length);
            playCollabChime();
          }
        }
        lastIdsRef.current = sigSet;
        setAppts(cleanS);
      }

      const rawClub = localStorage.getItem(CLUB_KEY);
      const parsedClub = rawClub ? JSON.parse(rawClub) : null;
      if (parsedClub && Array.isArray(parsedClub.commissions)) {
        setComms(parsedClub.commissions);
      }

      const rawVales = localStorage.getItem(VALES_KEY);
      const parsedVales = rawVales ? JSON.parse(rawVales) : [];
      if (Array.isArray(parsedVales)) setVales(parsedVales);

      const rawPurchases = localStorage.getItem(STORE_PURCHASES_KEY);
      const parsedPurchases = rawPurchases ? JSON.parse(rawPurchases) : [];
      if (Array.isArray(parsedPurchases)) setStorePurchases(parsedPurchases);
      const rawFolha = localStorage.getItem(FOLHA_KEY);
      const parsedFolha = rawFolha ? JSON.parse(rawFolha) : null;
      if (parsedFolha && parsedFolha.released) setFolha(parsedFolha);
    } catch {}
  }

  useEffect(() => {
    const saved = typeof window !== "undefined" ? window.sessionStorage.getItem(SESSION_KEY) : null;
    if (saved) setLoggedBarber(saved);
    const t = todayISO();
    setSelectedDate(t);
    setSelectedMonth(t.slice(0, 7));
    syncAll(false, saved);
  }, []);

  useEffect(() => {
    if (activeApptId !== null && comandaRef.current) {
      try { comandaRef.current.scrollIntoView({ behavior: "smooth", block: "center" }); } catch {}
    }
  }, [activeApptId]);

  useEffect(() => {
    if (!loggedBarber) return;
    const interval = window.setInterval(() => syncAll(true, loggedBarber), 2500);
    const onStorage = () => syncAll(true, loggedBarber);
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("storage", onStorage);
    };
  }, [loggedBarber]);

  async function sendForgotRequest() {
    const name = forgotUser.trim();
    if (!name) {
      setForgotErr("Digite seu nome ou e-mail cadastrado.");
      return;
    }
    setForgotErr("");
    setForgotBusy(true);
    try {
      const supabase = createClient();
      const { error: insError } = await supabase.from("admin_notifications").insert({
        type: "reset_senha",
        title: "Pedido de nova senha",
        message: `O colaborador "${name}" esqueceu a senha do portal. Defina uma nova no painel de Colaboradores.` ,
        target_tab: "colaboradores",
      });
      setForgotBusy(false);
      if (insError) {
        setForgotMsg("");
        setForgotErr("Não foi possível enviar o pedido. Avise o administrador por outro canal.");
        return;
      }
      setForgotMsg("Pedido enviado! O administrador vai receber o aviso no sino e definir uma nova senha.");
      setForgotUser("");
    } catch {
      setForgotBusy(false);
      setForgotMsg("");
      setForgotErr("Não foi possível enviar o pedido. Avise o administrador por outro canal.");
    }
  }

  function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    const u = loginUser.trim().toLowerCase();
    const found = store.barbers.find((b) => {
      const bExt = b as { name: string; email?: string; password?: string };
      return b.name.toLowerCase() === u || (bExt.email || "").toLowerCase() === u;
    });
    if (!found) {
      setLoginErr("Colaborador não encontrado. Verifique seu nome ou e-mail.");
      return;
    }
    if ((found as { portalAccess?: boolean }).portalAccess === false) {
      setLoginErr("Acesso não autorizado. Solicite liberação ao administrador.");
      return;
    }
    const expectedPass = (found as { password?: string }).password || "1234";
    if (loginPass !== expectedPass) {
      setLoginErr("Senha incorreta.");
      return;
    }
    setLoginErr("");
    setLoggedBarber(found.name);
    window.sessionStorage.setItem(SESSION_KEY, found.name);
    if (rememberLogin) {
      window.localStorage.setItem("barbearia_collab_remember", u);
    } else {
      window.localStorage.removeItem("barbearia_collab_remember");
    }
    syncAll(false, found.name);
  }

  const [passOpen, setPassOpen] = useState(false);
  const [curPass, setCurPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confPass, setConfPass] = useState("");
  const [passMsg, setPassMsg] = useState("");
  const [passOk, setPassOk] = useState(false);

  function saveNewPass() {
    const me = store.barbers.find((b) => b.name === loggedBarber);
    if (!me) return;
    const expected = (me as { password?: string }).password || "1234";
    if (curPass !== expected) { setPassOk(false); setPassMsg("Senha atual incorreta."); return; }
    if (newPass.length < 4) { setPassOk(false); setPassMsg("A nova senha precisa ter pelo menos 4 caracteres."); return; }
    if (newPass !== confPass) { setPassOk(false); setPassMsg("A confirmação não confere com a nova senha."); return; }
    const next = { ...store, barbers: store.barbers.map((b) => (b.name === loggedBarber ? { ...b, password: newPass } : b)) };
    try {
      saveStore(next);
      setStore(next);
      setPassOk(true);
      setPassMsg("Senha alterada com sucesso! Use a nova no próximo login.");
      setCurPass(""); setNewPass(""); setConfPass("");
    } catch {
      setPassOk(false);
      setPassMsg("Não foi possível salvar agora. Tente novamente.");
    }
  }

  function persistAppts(next: Appt[]) {
    try {
      window.localStorage.setItem(APPT_KEY, JSON.stringify(next));
      setAppts(next);
      window.dispatchEvent(new Event("storage"));
      void replaceSchedule(next as unknown as Parameters<typeof replaceSchedule>[0]).catch(() => {});
    } catch {}
  }

  function setApptStatus(id: number, status: string) {
    try {
      const raw = window.localStorage.getItem(APPT_KEY);
      const list: Appt[] = raw ? JSON.parse(raw) : [];
      persistAppts(list.map((a) => (a.id === id ? { ...a, status } : a)));
    } catch {}
  }

  function addApptItem(id: number, type: "servico" | "produto", name: string) {
    if (!name) return;
    try {
      const raw = window.localStorage.getItem(APPT_KEY);
      const list: Appt[] = raw ? JSON.parse(raw) : [];
      const it = (type === "servico" ? store.services : store.products).find((x) => x.name === name);
      if (!it) return;
      persistAppts(list.map((a) => {
        if (a.id !== id) return a;
        if (type === "servico") {
          return { ...a, services: [...(a.services || []), { name: it.name, price: Number(it.price) || 0, duration: Number((it as unknown as { duration?: number }).duration || 30) }] };
        }
        const prod = [...(a.products || [])];
        const ex = prod.findIndex((p) => p.name === it.name);
        if (ex >= 0) prod[ex] = { ...prod[ex], qty: (prod[ex].qty || 1) + 1 };
        else prod.push({ name: it.name, price: Number(it.price) || 0, qty: 1 });
        return { ...a, products: prod };
      }));
    } catch {}
  }

  function removeApptItem(id: number, type: "servico" | "produto", idx: number) {
    try {
      const raw = window.localStorage.getItem(APPT_KEY);
      const list: Appt[] = raw ? JSON.parse(raw) : [];
      persistAppts(list.map((a) => {
        if (a.id !== id) return a;
        if (type === "servico") return { ...a, services: (a.services || []).filter((_, k) => k !== idx) };
        const prod = [...(a.products || [])];
        if (idx >= prod.length) return a;
        if ((prod[idx].qty || 1) > 1) prod[idx] = { ...prod[idx], qty: (prod[idx].qty || 1) - 1 };
        else prod.splice(idx, 1);
        return { ...a, products: prod };
      }));
    } catch {}
  }

  useEffect(() => {
    if (!loggedBarber || typeof window === "undefined") return;
    const barberName: string = loggedBarber;
    const supabase = createClient();
    async function pollNotifs() {
      try {
        const { data } = await supabase
          .from("admin_notifications")
          .select("id, message, type, target_tab")
          .eq("read", false)
          .order("created_at", { ascending: false })
          .limit(30);
        if (!data) return;
        let added = 0;
        for (const n of data) {
          const id = String(n.id);
          if (seenNotifIdsRef.current.has(id)) continue;
          seenNotifIdsRef.current.add(id);
          if (!notifInitRef.current) continue;
          if (String(n.type || "") === "reset_senha") continue;
          const matches = String(n.message || "").includes(barberName) || String(n.target_tab || "") === "colaboradores";
          if (matches) added += 1;
        }
        notifInitRef.current = true;
        if (added > 0) {
          setNewAlertCount((prev) => prev + added);
          playCollabChime();
        }
      } catch {}
    }
    void pollNotifs();
    const notifInterval = window.setInterval(() => { void pollNotifs(); }, 20000);
    const channel = supabase
      .channel("colab-notificacoes-v2")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "admin_notifications" },
        (payload: any) => {
          const n = (payload as { new?: { id?: string; message?: string; type?: string; target_tab?: string; read?: boolean } }).new;
          if (!n || n.read === true) return;
          const id = String(n.id ?? "");
          if (id) {
            if (seenNotifIdsRef.current.has(id)) return;
            seenNotifIdsRef.current.add(id);
          }
          if (String(n.type || "") === "reset_senha") return;
          const matches = String(n.message || "").includes(loggedBarber) || String(n.target_tab || "") === "colaboradores";
          if (matches) {
            setNewAlertCount((prev) => prev + 1);
            playCollabChime();
          }
        }
      )
      .subscribe();
    return () => {
      window.clearInterval(notifInterval);
      void supabase.removeChannel(channel);
    };
  }, [loggedBarber]);
  function handleLogout() {
    window.sessionStorage.removeItem(SESSION_KEY);
    setLoggedBarber(null);
    setLoginPass("");
    setNewAlertCount(0);
  }

  function shiftDate(days: number) {
    const d = new Date(selectedDate + "T12:00:00");
    d.setDate(d.getDate() + days);
    setSelectedDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  }

  const myAllAppts = useMemo(
    () => appts.filter((a) => a.barber === loggedBarber && a.status !== "cancelado"),
    [appts, loggedBarber]
  );

  const dayAppts = useMemo(
    () => myAllAppts.filter((a) => a.date === selectedDate).sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [myAllAppts, selectedDate]
  );

  const weekDays = useMemo(() => {
    const base = new Date(selectedDate + "T12:00:00");
    const day = base.getDay();
    const start = new Date(base);
    start.setDate(base.getDate() - day);
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const label = d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
      return { iso, label };
    });
  }, [selectedDate]);

  const monthDays = useMemo(() => {
    const [y, m] = selectedDate.split("-").map(Number);
    const total = new Date(y, m, 0).getDate();
    return Array.from({ length: total }).map((_, i) => {
      const iso = `${y}-${String(m).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
      const count = myAllAppts.filter((x) => x.date === iso && x.kind !== "bloqueio").length;
      return { day: i + 1, iso, count };
    });
  }, [selectedDate, myAllAppts]);

  const myComms = useMemo(() => comms.filter((c) => c.barber === loggedBarber), [comms, loggedBarber]);
  const myVales = useMemo(
    () => vales.filter((v) => String(v.collaborator || "").toLowerCase() === (loggedBarber || "").toLowerCase()),
    [vales, loggedBarber]
  );
  const myStorePurchases = useMemo(
    () => storePurchases.filter((v) => String(v.collaborator || "").toLowerCase() === (loggedBarber || "").toLowerCase()),
    [storePurchases, loggedBarber]
  );

  const meBarber = store.barbers.find((b) => b.name === loggedBarber);
  const canComanda = Boolean(meBarber?.permissions?.comanda);
  const activeAppt = appts.find((a) => a.id === activeApptId) ?? null;
  const apptTotal = activeAppt
    ? (activeAppt.services || []).reduce((a, b) => a + Number(b.price || 0), 0) +
      (activeAppt.products || []).reduce((a, b) => a + Number(b.price || 0) * Number(b.qty || 1), 0)
    : 0;

  const totalComm = myComms.reduce((acc, c) => acc + Number(c.amount || 0), 0);
  const paidComm = myComms.filter((c) => c.paid).reduce((acc, c) => acc + Number(c.amount || 0), 0);
  const pendingComm = totalComm - paidComm;

  const slots = useMemo(() => {
    const arr: string[] = [];
    for (let m = START_HOUR * 60; m < END_HOUR * 60; m += SLOT_MIN) {
      arr.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
    }
    return arr;
  }, []);

  if (!loggedBarber) {
    return (
      <main className="min-h-screen bg-black text-white flex flex-col items-center justify-center px-4">
        <img src="/logo.jpg" alt="Barbearia" className="h-24 w-auto object-contain mb-6" />
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-zinc-950 border border-[#D4AF37]/40 rounded-2xl p-6 space-y-4"
        >
          <div className="text-center">
            <h1 className="text-lg font-extrabold text-[#F3D066]">Acesso do Colaborador</h1>
            <p className="text-xs text-zinc-400 mt-1">Consulte sua agenda e comissões particulares</p>
          </div>
          <label className="block text-xs">
            <span className="text-zinc-400">Nome ou E-mail</span>
            <input
              required
              value={loginUser}
              onChange={(e) => setLoginUser(e.target.value)}
              placeholder="Ex: João"
              className="w-full mt-1 bg-black border border-zinc-700 rounded-xl px-3 py-2.5 text-sm"
            />
          </label>
          <label className="block text-xs">
            <span className="text-zinc-400">Senha</span>
            <input
              required
              type="password"
              value={loginPass}
              onChange={(e) => setLoginPass(e.target.value)}
              placeholder="••••"
              className="w-full mt-1 bg-black border border-zinc-700 rounded-xl px-3 py-2.5 text-sm"
            />
          </label>
          {loginErr && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
              {loginErr}
            </p>
          )}
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#F3D066] text-black font-bold text-sm cursor-pointer transition"
          >
            Entrar
          </button>
          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberLogin}
                onChange={(e) => setRememberLogin(e.target.checked)}
                className="accent-[#D4AF37] cursor-pointer"
              />
              Lembrar acesso
            </label>
            <button
              type="button"
              onClick={() => { setForgotOpen((v) => !v); setForgotMsg(""); setForgotErr(""); }}
              className="text-[#D4AF37] hover:text-[#F3D066] font-semibold cursor-pointer"
            >
              Esqueci minha senha
            </button>
          </div>
          {forgotOpen && (
            <div className="border border-[#D4AF37]/30 rounded-xl p-3 space-y-2 bg-black">
              <span className="block text-xs text-zinc-400">Informe seu nome ou e-mail para avisar o administrador:</span>
              <input
                value={forgotUser}
                onChange={(e) => setForgotUser(e.target.value)}
                placeholder="Ex: João"
                className="w-full bg-black border border-zinc-700 rounded-xl px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={sendForgotRequest}
                disabled={forgotBusy}
                className="w-full py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold text-xs cursor-pointer disabled:opacity-50"
              >
                {forgotBusy ? "Enviando..." : "Avisar o administrador"}
              </button>
              {forgotMsg && <p className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-2 py-1.5">{forgotMsg}</p>}
              {forgotErr && <p className="text-[11px] text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-2 py-1.5">{forgotErr}</p>}
            </div>
          )}
          <p className="text-[10px] text-zinc-500 text-center">
            Primeiro acesso: senha definida pelo administrador (padrão: <strong>1234</strong>). Troque em Alterar senha.
          </p>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black text-white flex flex-col">
      <header className="border-b border-zinc-900 py-5 px-4 flex flex-col items-center gap-2 relative">
        <img src="/logo.jpg" alt="Barbearia" className="h-20 w-auto object-contain" />
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <Lock className="w-3.5 h-3.5 text-[#E5C158]" />
          <span><strong className="text-[#F3D066]">{loggedBarber}</strong>{canComanda ? " — Atendimento autorizado" : " — Somente Consulta"}</span>
            <button type="button" onClick={() => { setPassOpen(true); setPassMsg(""); }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-[#D4AF37]/50">
              <Lock className="w-3.5 h-3.5" /> Alterar senha
            </button>
            {passOpen && (
              <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setPassOpen(false)}>
                <div className="bg-zinc-950 border border-[#D4AF37]/40 rounded-2xl p-5 space-y-3 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-base text-[#F3D066]">Alterar minha senha</h3>
                    <button onClick={() => setPassOpen(false)} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
                  </div>
                  <label className="block text-xs"><span className="text-zinc-400">Senha atual</span><input type="password" value={curPass} onChange={(e) => setCurPass(e.target.value)} className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" /></label>
                  <label className="block text-xs"><span className="text-zinc-400">Nova senha (mín. 4 caracteres)</span><input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" /></label>
                  <label className="block text-xs"><span className="text-zinc-400">Confirmar nova senha</span><input type="password" value={confPass} onChange={(e) => setConfPass(e.target.value)} className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" /></label>
                  {passMsg && <p className={`text-[11px] ${passOk ? "text-emerald-300" : "text-red-300"}`}>{passMsg}</p>}
                  <button onClick={saveNewPass} className="w-full py-2 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold text-xs cursor-pointer">Salvar nova senha</button>
                </div>
              </div>
            )}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="absolute right-4 top-4 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-300 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" /> Sair
        </button>
      </header>

      <div className="max-w-5xl w-full mx-auto px-4 py-6 space-y-5 flex-1">
        {/* Notificação de novo agendamento */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab("agenda")}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                tab === "agenda" ? "bg-[#D4AF37] text-black border-[#F3D066]" : "bg-zinc-900 text-zinc-300 border-zinc-800"
              }`}
            >
              <Calendar className="w-4 h-4" /> Minha Agenda
            </button>
            <button
              type="button"
              onClick={() => setTab("comissoes")}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                tab === "comissoes" ? "bg-[#D4AF37] text-black border-[#F3D066]" : "bg-zinc-900 text-zinc-300 border-zinc-800"
              }`}
            >
              <DollarSign className="w-4 h-4" /> Minhas Comissões
            </button>
            <button
              type="button"
              onClick={() => setTab("vales")}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                tab === "vales" ? "bg-[#D4AF37] text-black border-[#F3D066]" : "bg-zinc-900 text-zinc-300 border-zinc-800"
              }`}
            >
              <Scissors className="w-4 h-4" /> Vales / Compras Loja
            </button>
          </div>

          <button
            type="button"
            onClick={() => setNewAlertCount(0)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
              newAlertCount > 0 ? "bg-red-500/20 border-red-500/50 text-red-300" : "bg-zinc-900 border-zinc-800 text-zinc-400"
            }`}
          >
            <Bell className="w-4 h-4" />
            {newAlertCount > 0 ? `${newAlertCount} novo(s) alerta(s)` : "Sem novos alertas"}
          </button>
        </div>

        {/* MINHA AGENDA — DIÁRIA (LINHA DO TEMPO), SEMANAL E MENSAL */}
        {tab === "agenda" && (
          <div className="space-y-4">
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => shiftDate(-1)} className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 cursor-pointer">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <MiniCalendarPicker value={selectedDate} onChange={setSelectedDate} />
                <button type="button" onClick={() => shiftDate(1)} className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 cursor-pointer">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="flex gap-1.5">
                {(["diaria", "semanal", "mensal"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAgendaView(v)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      agendaView === v ? "bg-[#D4AF37] text-black border-[#F3D066]" : "bg-zinc-900 text-zinc-300 border-zinc-800"
                    }`}
                  >
                    {v === "diaria" ? "Diária" : v === "semanal" ? "Semanal" : "Mensal"}
                  </button>
                ))}
              </div>
            </div>

            {agendaView === "diaria" && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 overflow-x-auto">
                <div className="grid grid-cols-[64px_1fr] relative min-w-[320px]">
                  {(() => {
                    const nowD = new Date();
                    const nowMin = nowD.getHours() * 60 + nowD.getMinutes();
                    const startMinL = START_HOUR * 60;
                    const endMinL = END_HOUR * 60;
                    if (nowMin < startMinL || nowMin > endMinL) return null;
                    const topPxL = ((nowMin - startMinL) / SLOT_MIN) * PX_PER_SLOT;
                    return (
                      <div className="absolute left-0 right-0 z-10 pointer-events-none flex items-center" style={{ top: topPxL }}>
                        <span className="w-2 h-2 rounded-full bg-red-500 shrink-0 -ml-1" />
                        <span className="h-0.5 flex-1 bg-red-500" />
                      </div>
                    );
                  })()}
                  <div>
                    {slots.map((t) => (
                      <div key={t} style={{ height: PX_PER_SLOT }} className="text-[11px] text-zinc-500 border-t border-zinc-900 pr-2 text-right">
                        {t}
                      </div>
                    ))}
                  </div>
                  <div className="relative border-l border-zinc-800" style={{ height: slots.length * PX_PER_SLOT }}>
                    {slots.map((t) => (
                      <div key={t} style={{ height: PX_PER_SLOT }} className="border-t border-zinc-900/80" />
                    ))}
                    {dayAppts.filter((ev) => ev.status !== "cancelado").map((ev) => {
                      const top = ((toMin(ev.startTime) - START_HOUR * 60) / SLOT_MIN) * PX_PER_SLOT;
                      const height = Math.max(PX_PER_SLOT, (ev.duration / SLOT_MIN) * PX_PER_SLOT);
                      return (
                        <div
                          key={ev.id}
                          onClick={ev.kind !== "bloqueio" && canComanda ? () => setActiveApptId((prev) => (prev === ev.id ? null : ev.id)) : undefined}
                          style={{ top: Math.max(0, top) + 1, height: height - 2 }}
                          className={`absolute left-1.5 right-1.5 rounded-xl px-3 py-1.5 overflow-hidden text-xs border-l-4 cursor-pointer ${ev.kind !== "bloqueio" && canComanda ? "hover:border-emerald-400 " : ""}${
                            ev.kind === "bloqueio"
                              ? "bg-zinc-800/90 border-zinc-500 text-zinc-300"
                              : ev.status === "em_andamento" || ev.status === "aguardando_pagamento" || ev.status === "pago" ? "bg-[#06251A]/90 border-[#00FF9C] text-[#9FFFCB]" : ev.status === "nao_compareceu" ? "bg-[#2A1606]/90 border-[#FF9E00] text-[#FFC96B]" : "bg-[#0A1E33]/90 border-[#00E5FF] text-[#9AEAFF]"
                          }`}
                        >
                          <p className="font-bold truncate">
                            {ev.kind === "bloqueio" ? `🔒 ${ev.clientName}` : `${ev.startTime} · ${ev.clientName}`}
                          </p>
                          {ev.kind !== "bloqueio" && (
                            <p className="text-[10px] text-zinc-400 truncate flex items-center gap-1">
                              <Clock className="w-2.5 h-2.5" /> {ev.services.map((s) => s.name).join(" + ")} · {ev.duration} min · {ev.status}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                    {activeAppt && canComanda && activeAppt.kind !== "bloqueio" && (() => {
                      const evAct = dayAppts.find((x) => x.id === activeAppt.id);
                      const topPx = evAct ? Math.max(0, ((toMin(evAct.startTime) - START_HOUR * 60) / SLOT_MIN) * PX_PER_SLOT) + 2 : 2;
                      return (
                        <div className="absolute left-2 right-2 z-20" style={{ top: topPx }}>
                          <div ref={comandaRef} className="bg-zinc-950 border border-[#D4AF37]/70 rounded-2xl p-4 space-y-3 text-xs shadow-2xl shadow-black/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-base text-[#F3D066]">Comanda — {activeAppt.startTime} · {activeAppt.clientName}</h3>
                  <button onClick={() => setActiveApptId(null)} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
                </div>
                {(activeAppt.services || []).length === 0 && (activeAppt.products || []).length === 0 && (
                  <p className="text-zinc-500">Nenhum item na comanda ainda — adicione conforme o consumo do cliente.</p>
                )}
                {(activeAppt.services || []).map((s, idx) => (
                  <div key={"s" + idx} className="flex justify-between items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2">
                    <span className="min-w-0 truncate">✂️ {s.name} <span className="text-zinc-500">({money(s.price)})</span></span>
                    <button onClick={() => removeApptItem(activeAppt.id, "servico", idx)} className="text-red-400 cursor-pointer">✕</button>
                  </div>
                ))}
                {(activeAppt.products || []).map((p, idx) => (
                  <div key={"p" + idx} className="flex justify-between items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2">
                    <span className="min-w-0 truncate">🛍️ {p.name} ×{p.qty || 1} <span className="text-zinc-500">({money(p.price)})</span></span>
                    <button onClick={() => removeApptItem(activeAppt.id, "produto", idx)} className="text-red-400 cursor-pointer">✕</button>
                  </div>
                ))}
                <p className="text-right font-extrabold text-sm text-emerald-300">Total: {money(apptTotal)}</p>
                {["agendado", "pendente", "confirmado", "em_andamento"].includes(String(activeAppt.status || "agendado").toLowerCase()) && (
                  <div className="grid sm:grid-cols-2 gap-2">
                    <label className="block"><span className="text-zinc-400">+ Serviço</span><select value={apptSvcSel} onChange={(e) => setApptSvcSel(e.target.value)} className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 cursor-pointer"><option value="">—</option>{(store.services || []).map((s) => <option key={s.id} value={s.name}>{s.name} — {money(s.price)}</option>)}</select><button onClick={() => { addApptItem(activeAppt.id, "servico", apptSvcSel); setApptSvcSel("") }} className="w-full mt-1.5 py-2 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold cursor-pointer">+ Adicionar serviço</button></label>
                    <label className="block"><span className="text-zinc-400">+ Produto</span><select value={apptProdSel} onChange={(e) => setApptProdSel(e.target.value)} className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 cursor-pointer"><option value="">—</option>{(store.products || []).map((p) => <option key={p.id} value={p.name}>{p.name} — {money(p.price)} ({p.stock} un)</option>)}</select><button onClick={() => { addApptItem(activeAppt.id, "produto", apptProdSel); setApptProdSel("") }} className="w-full mt-1.5 py-2 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold cursor-pointer">+ Adicionar produto</button></label>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {["agendado", "pendente", "confirmado"].includes(String(activeAppt.status || "agendado").toLowerCase()) && (
                    <button onClick={() => setApptStatus(activeAppt.id, "em_andamento")} className="flex-1 py-2.5 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold cursor-pointer">▶ Iniciar atendimento</button>
                  )}
                  {activeAppt.status === "em_andamento" && (
                    <>
                    <button onClick={() => setApptStatus(activeAppt.id, "aguardando_pagamento")} className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer">✓ Finalizar atendimento</button>
                    <button onClick={() => { const m = window.prompt("Motivo do cancelamento (obrigatorio):"); if (!m || !m.trim()) return; try { const raw = window.localStorage.getItem("barbearia_cancelamentos_v1"); const l = raw ? JSON.parse(raw) : []; l.unshift({ id: Date.now(), date: activeAppt.date, startTime: activeAppt.startTime, clientName: activeAppt.clientName, barber: activeAppt.barber, motivo: m.trim(), quando: new Date().toLocaleString("pt-BR"), origem: "portal" }); window.localStorage.setItem("barbearia_cancelamentos_v1", JSON.stringify(l.slice(0, 100))); } catch {} void Promise.resolve(createClient().from("admin_notifications").insert({ type: "cancelamento", title: "Atendimento cancelado no portal", message: activeAppt.clientName + " - " + activeAppt.date.split("-").reverse().join("/") + " " + activeAppt.startTime + " (" + activeAppt.barber + "). Motivo: " + m.trim() })).catch(() => {}); setApptStatus(activeAppt.id, "cancelado"); setActiveApptId(null); }} className="w-full py-2 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-semibold cursor-pointer">✕ Cancelar atendimento</button>
                    <button onClick={() => { setApptStatus(activeAppt.id, "nao_compareceu"); void Promise.resolve(createClient().from("admin_notifications").insert({ type: "falta_cliente", title: "Cliente faltou (portal)", message: activeAppt.clientName + " - " + activeAppt.date.split("-").reverse().join("/") + " " + activeAppt.startTime + " (" + activeAppt.barber + "). Avaliar multa." })).catch(() => {}); setActiveApptId(null); }} className="w-full py-2 rounded-xl bg-orange-500/15 border border-orange-500/40 text-orange-300 text-xs font-semibold cursor-pointer">🚫 Cliente faltou</button>
                    </>
                  )}
                  {activeAppt.status === "aguardando_pagamento" && (
                    <span className="flex-1 py-2.5 rounded-xl bg-orange-500/15 border border-orange-500/40 text-orange-300 font-bold text-center">Aguardando cobrança no caixa</span>
                  )}
                  {activeAppt.status === "pago" && (
                    <span className="flex-1 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold text-center">Concluído e Pago</span>
                  )}
                </div>
                <p className="text-[10px] text-zinc-500">Comanda flutuante do agendamento — a cobrança é feita pelo admin no Caixa (+ Comanda → Carregar comanda de atendimento).</p>
                          </div>
                        </div>
                      );
                    })()}

                </div>
              </div>
            )}


            {agendaView === "semanal" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
                {weekDays.map((d) => {
                  const list = myAllAppts.filter((i) => i.date === d.iso).sort((a, b) => a.startTime.localeCompare(b.startTime));
                  return (
                    <div key={d.iso} className={`bg-zinc-950 border rounded-2xl p-3 space-y-2 ${d.iso === selectedDate ? "border-[#D4AF37]" : "border-zinc-800"}`}>
                      <button type="button" onClick={() => { setSelectedDate(d.iso); setAgendaView("diaria"); }} className="w-full text-left text-xs font-bold capitalize text-[#E5C158] cursor-pointer">
                        {d.label}
                      </button>
                      {list.length === 0 ? (
                        <p className="text-[11px] text-zinc-600">Livre</p>
                      ) : (
                        list.map((it) => (
                          <div key={it.id} className="bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-[11px]">
                            <p className="font-bold">{it.startTime} · {it.clientName}</p>
                            <p className="text-zinc-400 truncate">{it.kind === "bloqueio" ? "Bloqueio" : it.services.map((s) => s.name).join(" + ")}</p>
                          </div>
                        ))
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {agendaView === "mensal" && (
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                {monthDays.map((d) => (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => { setSelectedDate(d.iso); setAgendaView("diaria"); }}
                    className={`p-3 rounded-xl border text-left cursor-pointer ${
                      d.iso === selectedDate ? "bg-[#D4AF37]/15 border-[#D4AF37]" : "bg-zinc-950 border-zinc-800 hover:border-zinc-700"
                    }`}
                  >
                    <p className="text-xs font-bold text-white">{d.day}</p>
                    <p className="text-[10px] text-zinc-400 mt-1">{d.count > 0 ? `${d.count} agend.` : "Livre"}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* MINHAS COMISSÕES (DETALHADO: AVULSOS, PRODUTOS E CLUB APÓS FECHAMENTO MENSAL) */}
        {tab === "comissoes" && (() => {
          const [sy, sm] = (selectedMonth || "2026-12").split("-");
          const currentMY = `${sm}/${sy}`;
          const monthComms = myComms.filter((c) => !selectedMonth || String(c.dateLabel || "").includes(currentMY));
          const isClub = (c: Comm) => String(c.origin || "").toLowerCase().includes("club");
          const isProduct = (c: Comm) => String(c.origin || "").toLowerCase().includes("prod");
          const folhaKey = currentMY ? `${currentMY.slice(3)}-${currentMY.slice(0, 2)}` : "";
          const folhaReleased = Boolean(folha.released?.[folhaKey]?.releasedAt);
          const isClosedClub = (c: Comm) => c.paid || folhaReleased;

          const isAtendSvcP = (c: Comm) => { const s = String(c.service || "").toLowerCase(); return s.includes("corte") || s.includes("barba"); };
          const atendAppts = monthComms.filter((c) => !isClub(c) && !isProduct(c) && isAtendSvcP(c));
          const outrosServs = monthComms.filter((c) => !isClub(c) && !isProduct(c) && !isAtendSvcP(c));
          const produtos = monthComms.filter((c) => isProduct(c));
          const clubFechadas = monthComms.filter((c) => isClub(c) && isClosedClub(c));
          const clubEmAberto = monthComms.filter((c) => isClub(c) && !isClosedClub(c));

          const sum = (arr: Comm[]) => arr.reduce((a, b) => a + Number(b.amount || 0), 0);

          const renderList = (title: string, arr: Comm[], emptyMsg: string) => (
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-2 text-xs">
              <div className="flex justify-between items-center pb-1 border-b border-zinc-800">
                <h3 className="font-bold text-[#E5C158]">{title}</h3>
                <span className="font-extrabold text-[#F3D066]">{money(sum(arr))}</span>
              </div>
              {arr.length === 0 ? (
                <p className="text-zinc-500 py-2">{emptyMsg}</p>
              ) : (
                arr.map((c) => (
                  <div key={c.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-white">{c.service} · {c.clientName}</p>
                      <p className="text-zinc-400">{c.dateLabel} · {c.origin}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-[#F3D066]">{money(c.amount)}</p>
                      <p className={`text-[10px] font-bold ${c.paid ? "text-emerald-400" : "text-amber-300"}`}>{c.paid ? "Pago" : "Pendente"}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          );

          return (
            <div className="space-y-3">
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#E5C158]">Registros Mensais</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-zinc-300 font-bold">Período:</span>
                  <select
                    value={Number((selectedMonth || "2026-12").slice(5, 7))}
                    onChange={(e) => setSelectedMonth((selectedMonth || "2026-12").slice(0, 4) + "-" + String(e.target.value).padStart(2, "0"))}
                    className="bg-zinc-900 border-2 border-[#D4AF37] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#F3D066] cursor-pointer"
                  >
                    {["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"].map((m, i) => (
                      <option key={m} value={i + 1}>{m}</option>
                    ))}
                  </select>
                  <select
                    value={Number((selectedMonth || "2026-12").slice(0, 4))}
                    onChange={(e) => setSelectedMonth(String(e.target.value) + (selectedMonth || "2026-12").slice(4))}
                    className="bg-zinc-900 border-2 border-[#D4AF37] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#F3D066] cursor-pointer"
                  >
                    {(() => {
                      const yA = new Date().getFullYear();
                      return [yA - 2, yA - 1, yA, yA + 1];
                    })().map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3"><p className="text-zinc-400">Atend. Avulsos</p><p className="text-base font-extrabold text-[#F3D066]">{money(sum(atendAppts))}</p></div>
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3"><p className="text-zinc-400">Serviços Avulsos</p><p className="text-base font-extrabold text-orange-400">{money(sum(outrosServs))}</p></div>
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3"><p className="text-zinc-400">Produtos</p><p className="text-base font-extrabold text-sky-400">{money(sum(produtos))}</p></div>
                <div className="bg-zinc-950 border border-amber-500/30 rounded-xl p-3"><p className="text-zinc-400">Club (Fechado)</p><p className="text-base font-extrabold text-emerald-400">{money(sum(clubFechadas))}</p></div>
              </div>

              {renderList("Atendimentos Avulsos", atendAppts, "Nenhuma comissão de atendimento avulso registrada.")}
              {renderList("Outros Serviços Avulsos", outrosServs, "Nenhum outro serviço avulso comissionado.")}
              {renderList("Produtos", produtos, "Nenhuma comissão de produto registrada.")}

              {clubEmAberto.length > 0 && (
                <div className="bg-zinc-950 border border-amber-500/30 rounded-2xl p-4 text-xs text-amber-200 flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>
                    Existem <strong>{clubEmAberto.length}</strong> atendimento(s) Club em andamento no mês atual ({currentMY}). Valor a receber (liberado após o <strong>fechamento mensal</strong>): <strong className="text-emerald-300">{money(sum(clubEmAberto))}</strong>.
                  </span>
                </div>
              )}

              {(() => {
                const rep = folha.released?.[folhaKey]?.report;
                if (!rep) return null;
                const meuNome = String(loggedBarber || "");
                const minhaConf = rep.conf.find((b) => b.name === meuNome);
                const meusClubRows = rep.clubRows.filter((r) => r.bar === meuNome);
                const totalClubMeu = meusClubRows.reduce((a, b) => a + Number(b.val || 0), 0);
                return (
                  <div className="bg-zinc-950 border border-emerald-500/30 rounded-2xl p-4 space-y-2">
                    <div className="flex flex-wrap justify-between items-center gap-2 pb-1 border-b border-zinc-800">
                      <h3 className="font-bold text-emerald-300">Relatório da Folha Club — {rep.label}</h3>
                      <span className="text-[10px] text-zinc-500">Enviado em {new Date(rep.sentAt).toLocaleString("pt-BR")}</span>
                    </div>
                    {minhaConf ? (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] bg-zinc-900 border border-zinc-800 px-3 py-2 rounded-lg">
                        <span className="font-bold text-white">{minhaConf.name}</span>
                        <span className="text-zinc-400">{minhaConf.usos} usos Club</span>
                        <span className="text-zinc-400">Esperado R$ {minhaConf.esperado.toFixed(2)}</span>
                        <span className="text-zinc-400">Registrado R$ {minhaConf.registrado.toFixed(2)}</span>
                        {minhaConf.ok ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold">Conferido ✓</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold">Verificar (dif. R$ {Math.abs(minhaConf.dif).toFixed(2)})</span>
                        )}
                      </div>
                    ) : null}
                    <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-3 space-y-1">
                      <h5 className="text-[11px] font-bold text-[#E5C158] uppercase tracking-wide">Meus atendimentos Club ({meusClubRows.length})</h5>
                      {meusClubRows.length === 0 ? (
                        <p className="text-[11px] text-zinc-600">Nenhum atendimento Club no mês.</p>
                      ) : (
                        meusClubRows.map((r, i) => (
                          <div key={i} className="flex flex-wrap justify-between gap-2 text-[11px] border-b border-zinc-800/60 pb-1">
                            <span className="text-zinc-300">{String(r.d || "").slice(0, 10)} · {r.cli} · {r.svc}</span>
                            <strong className="text-emerald-400">R$ {Number(r.val || 0).toFixed(2)}</strong>
                          </div>
                        ))
                      )}
                      <div className="flex justify-between pt-1 font-bold text-[11px] text-emerald-300">
                        <span>Total Club do mês</span>
                        <span>R$ {totalClubMeu.toFixed(2)}</span>
                      </div>
                    </div>
                    <p className="text-[10px] text-zinc-500">Relatório enviado pelo admin — Avulsos e Produtos continuam em tempo real abaixo.</p>
                  </div>
                );
              })()}
              {renderList("Club (Fechamento Mensal)", clubFechadas, "Nenhuma comissão de Club fechada disponível ainda.")}
            </div>
          );
        })()}

        {/* MEUS VALES & COMPRAS NA LOJA (PARTICULAR / SOMENTE LEITURA) */}
        {tab === "vales" && (() => {
          const totalVales = myVales.reduce((a, b) => a + Number(b.amount || 0), 0);
          const totalCompras = myStorePurchases.reduce((a, b) => a + Number(b.amount || 0), 0);
          return (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                  <p className="text-zinc-400">Meus Vales</p>
                  <p className="text-base font-extrabold text-orange-400">{money(totalVales)}</p>
                </div>
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                  <p className="text-zinc-400">Compras Loja</p>
                  <p className="text-base font-extrabold text-sky-400">{money(totalCompras)}</p>
                </div>
                <div className="bg-zinc-950 border border-red-500/30 rounded-xl p-3">
                  <p className="text-zinc-400">Total Descontos</p>
                  <p className="text-base font-extrabold text-red-400">{money(totalVales + totalCompras)}</p>
                </div>
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center pb-1 border-b border-zinc-800">
                  <h3 className="font-bold text-orange-300">Meus Vales</h3>
                  <span className="font-extrabold text-orange-400">{money(totalVales)}</span>
                </div>
                {myVales.length === 0 ? (
                  <p className="text-zinc-500 py-3 text-center">Nenhum vale registrado.</p>
                ) : (
                  myVales.map((v) => (
                    <div key={v.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex justify-between items-center">
                      <div>
                        <p className="font-bold text-white">{v.description || "Vale"}</p>
                        <p className="text-zinc-400">{v.date || "—"}</p>
                      </div>
                      <p className="font-bold text-orange-400">{money(Number(v.amount || 0))}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="bg-zinc-950 border border-sky-500/30 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center pb-1 border-b border-zinc-800">
                  <h3 className="font-bold text-sky-300">Compras Loja (Desconto no Pagamento)</h3>
                  <span className="font-extrabold text-sky-400">{money(totalCompras)}</span>
                </div>
                {myStorePurchases.length === 0 ? (
                  <p className="text-zinc-500 py-3 text-center">Nenhuma compra na loja registrada.</p>
                ) : (
                  myStorePurchases.map((v) => (
                    <div key={v.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex justify-between items-center">
                      <div>
                        <p className="font-bold text-white">{v.description || "Produto"}</p>
                        <p className="text-zinc-400">{v.date || "—"}</p>
                      </div>
                      <p className="font-bold text-sky-400">{money(Number(v.amount || 0))}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })()}
      </div>

      <footer className="border-t border-zinc-900 py-5 text-center text-xs text-zinc-500">
        Barbearia — Área do Colaborador (Consulta)
      </footer>
    </main>
  );
}
