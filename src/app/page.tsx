"use client";
import { createClient } from "@/lib/supabase/client";
import { replaceSchedule } from "@/lib/supabase/sync";
import { getClienteSession, setClienteSession, clienteLogin, clienteSignup, clienteEsqueci, clienteTrocarSenha, type ClienteSession } from "@/lib/clienteAuth";
import PWAInstallButton from "@/components/PWAInstallButton";
import MiniCalendarPicker from "@/components/MiniCalendarPicker";
import { loadStore, saveStore, normalizePhone } from "@/lib/store";

import { useEffect, useState } from "react";
import {
  Calendar, Scissors, ShoppingBag, Settings, Users, CheckCircle2,
  Plus, Trash2, Edit3, Mail, UserCheck, MessageCircle, Clock, Sparkles, DollarSign
} from "lucide-react";

type Service = { id: number; name: string; price: number; duration: number; commissionPct: number };
type Product = { id: number; name: string; price: number; stock: number; commissionPct: number };
type Appointment = {
  id: number;
  clientName: string;
  whatsapp: string;
  service: string;
  barber: string;
  dateTime: string;
  status: "Pendente" | "Confirmado" | "Concluído";
  authMethod: string;
};

const STATUS_STYLE: Record<Appointment["status"], string> = {
  Pendente: "bg-[#D4AF37]/15 text-[#F3D066] border-[#D4AF37]/40",
  Confirmado: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  Concluído: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
};

function maskPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return "(" + d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

const ALL_SLOTS: string[] = (() => {
  const arr: string[] = [];
  for (let m = 8 * 60; m <= 20 * 60; m += 30) arr.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return arr;
})();

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function maxBookingIso() {
  const d = new Date(); d.setDate(d.getDate() + 6); return d.toISOString().slice(0, 10);
}

export default function Home() {
  const [businessName, setBusinessName] = useState("Barbearia");
  const [editingName, setEditingName] = useState(false);
  const [tab, setTab] = useState<"agendar" | "servicos" | "produtos" | "colaborador" | "admin">("agendar");

  const [services, setServices] = useState<Service[]>([
    { id: 1, name: "Corte Masculino", price: 45, duration: 30, commissionPct: 50 },
    { id: 2, name: "Barba Completa", price: 35, duration: 30, commissionPct: 50 },
    { id: 3, name: "Combo Corte + Barba", price: 70, duration: 60, commissionPct: 50 },
  ]);

  const [products, setProducts] = useState<Product[]>([
    { id: 1, name: "Pomada Modeladora", price: 40, stock: 12, commissionPct: 10 },
    { id: 2, name: "Óleo para Barba", price: 35, stock: 8, commissionPct: 10 },
  ]);

  const [barbers] = useState(["João", "Pedro", "Lucas"]);
  const [activeBarber, setActiveBarber] = useState("João");
  const [appointments, setAppointments] = useState<Appointment[]>([]);

  // Fluxo em etapas do cliente
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [clientName, setClientName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [cliente, setCliente] = useState<ClienteSession | null>(null);
  const [authView, setAuthView] = useState<"login" | "signup">("login");
  const [authErr, setAuthErr] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [loginId, setLoginId] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [lembrarAcesso, setLembrarAcesso] = useState(false);
  const [cpOpen, setCpOpen] = useState(false);
  const [cpAtual, setCpAtual] = useState("");
  const [cpNova, setCpNova] = useState("");
  const [cpConf, setCpConf] = useState("");
  const [cpErr, setCpErr] = useState("");
  const [cpBusy, setCpBusy] = useState(false);
  const [suName, setSuName] = useState("");
  const [suWhats, setSuWhats] = useState("");
  const [suEmail, setSuEmail] = useState("");
  const [suPass, setSuPass] = useState("");
  const [minhaAgenda, setMinhaAgenda] = useState<{ id: string; data: string | null; hora: string | null; barbeiro: string | null; servico: string | null; status: string | null }[]>([]);
  const [waCodeSent, setWaCodeSent] = useState(false);
  type V1Appt = { id: number; date: string; startTime: string; duration: number; clientName?: string; whatsapp?: string; clientId?: string | null; rowId?: string | number; apptId?: string | number | null; barber: string; services: { name: string; price: number; duration: number }[]; status?: string };
  const [meuAtivo, setMeuAtivo] = useState<V1Appt | null>(null);
  const [edData, setEdData] = useState("");
  const [edHora, setEdHora] = useState("");
  const [edSvc, setEdSvc] = useState("");
  const [edBarber, setEdBarber] = useState("");
  const [edBusy, setEdBusy] = useState(false);
  type ClienteNotif = { id: string; title: string; message: string; read: boolean; criado_em: string };
  const [notifList, setNotifList] = useState<ClienteNotif[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifUnread = notifList.filter((n) => !n.read).length;
  type MeuClubRow = { id: string; plan_name: string; monthly_price: number; months_covered: number; payment_method: string; status: string; created_at: string };
  const [meuClub, setMeuClub] = useState<MeuClubRow | null>(null);
  const [clubCortes, setClubCortes] = useState(0);
  const [clubPanel, setClubPanel] = useState(false);
  const [conviteClub, setConviteClub] = useState(false);
  const [edProd, setEdProd] = useState("");
  const [waCode, setWaCode] = useState("");
  const [authMethod, setAuthMethod] = useState<string>("Sem cadastro");
  const [selectedService, setSelectedService] = useState("Corte Masculino");
  const [selectedBarber, setSelectedBarber] = useState("João");
  const [dateTime, setDateTime] = useState("");
  const [feedback, setFeedback] = useState("");

  // Novos itens (Admin)
  const [newServiceName, setNewServiceName] = useState("");
  const [newServicePrice, setNewServicePrice] = useState("");
  const [newProductName, setNewProductName] = useState("");
  const [newProductPrice, setNewProductPrice] = useState("");
  const [newProductStock, setNewProductStock] = useState("");

    useEffect(() => {
    const st = loadStore();
    if (st.services.length > 0) {
      setServices(st.services.map((x) => ({ id: x.id, name: x.name, price: x.price, duration: x.duration, commissionPct: x.commissionPct })));
      setSelectedService(st.services[0].name);
    }
    if (st.barbers.length > 0) {
      const names = st.barbers.map((b) => b.name);
      setSelectedBarber(names[0]);
    }
  }, []);

  useEffect(() => {
    let storedId = "";
    try { storedId = window.localStorage.getItem("barbearia_cliente_lembrar") || ""; } catch {}
    if (storedId) { setLoginId(storedId); setLembrarAcesso(true); }
    const s = getClienteSession();
    if (!s) return;
    setCliente(s);
    setClientName(s.nome);
    setWhatsapp(s.whatsapp);
    setClientEmail(s.email || "");
    void carregarMinhaAgenda(s.id);
  }, []);

  async function carregarMinhaAgenda(cid: string) {
    try {
      const { data } = await createClient()
        .from("barbearia_cliente_agendas")
        .select("id,data,hora,barbeiro,servico,status")
        .eq("cliente_id", cid)
        .order("criado_em", { ascending: false })
        .limit(20);
      if (data) setMinhaAgenda(data as { id: string; data: string | null; hora: string | null; barbeiro: string | null; servico: string | null; status: string | null }[]);
    } catch {}
  }

  async function carregarNotifs(cid: string) {
    try {
      const { data } = await createClient()
        .from("barbearia_cliente_notifs")
        .select("id,title,message,read,criado_em")
        .eq("cliente_id", cid)
        .order("criado_em", { ascending: false })
        .limit(30);
      if (data) setNotifList(data as ClienteNotif[]);
    } catch {}
  }

  async function marcarNotifsLidas() {
    const s = getClienteSession();
    if (!s) return;
    try {
      const unread = notifList.filter((n) => !n.read).map((n) => n.id);
      if (unread.length > 0) await createClient().from("barbearia_cliente_notifs").update({ read: true }).in("id", unread);
      void carregarNotifs(s.id);
    } catch {}
  }

  useEffect(() => {
    const s = getClienteSession();
    if (!s) return;
    void carregarNotifs(s.id);
    void carregarMeuClub();
    const t = setInterval(() => { void carregarNotifs(s.id); void carregarMeuClub(); }, 20000);
    try {
      const ch = createClient()
        .channel("cliente-notificacoes-v1")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "barbearia_cliente_notifs" }, (payload: { new: { cliente_id?: string } }) => {
          if (payload?.new?.cliente_id === s.id) void carregarNotifs(s.id);
        })
        .subscribe();
      return () => { try { void createClient().removeChannel(ch); } catch {} clearInterval(t); };
    } catch { return () => clearInterval(t); }
  }, [cliente]);

  async function carregarMeuClub() {
    const s = getClienteSession();
    if (!s) { setMeuClub(null); return; }
    try {
      const { data } = await createClient()
        .from("club_requests")
        .select("id,plan_name,monthly_price,months_covered,payment_method,status,created_at")
        .eq("cliente_id", s.id)
        .order("created_at", { ascending: false })
        .limit(1);
      const r = (data || [])[0] as MeuClubRow | undefined;
      if (r && !["cancelado", "recusado", "expirado", "inativo"].includes(String(r.status || "").toLowerCase())) setMeuClub(r);
      else setMeuClub(null);
      const agora = new Date();
      const pref = agora.getFullYear() + "-" + String(agora.getMonth() + 1).padStart(2, "0");
      const { data: ags } = await createClient()
        .from("barbearia_cliente_agendas")
        .select("status,data")
        .eq("cliente_id", s.id)
        .gte("data", pref + "-01")
        .lte("data", pref + "-31");
      const usados = (ags || []).filter((x) => ["pago", "nao_compareceu"].includes(String((x as { status?: string }).status || "").toLowerCase())).length;
      setClubCortes(usados);
    } catch { setMeuClub(null); }
  }

  function precoMulta(): number {
    const st = loadStore() as unknown as { services?: { name: string; price: number }[]; settings?: { multaFaltas?: number } };
    const override = st.settings?.multaFaltas;
    if (typeof override === "number" && override > 0) return override;
    const svcs = st.services || [];
    const base = svcs.find((x) => x.name === "Corte") || svcs.find((x) => x.name === "Barba");
    return base ? Math.round(base.price * 50) / 100 : 17.5;
  }

  useEffect(() => {
    if (!meuAtivo) return;
    const msA = new Date(meuAtivo.date + "T" + meuAtivo.startTime).getTime() - Date.now();
    if (msA <= 0) return;
    const s = getClienteSession();
    if (!s) return;
    const k2 = "barbearia_aviso2h_" + meuAtivo.id;
    if (msA <= 2 * 3600 * 1000 && !window.localStorage.getItem(k2)) {
      window.localStorage.setItem(k2, "1");
      void createClient().from("barbearia_cliente_notifs").insert({ cliente_id: s.id, title: "Lembrete: atendimento em menos de 2h", message: "Seu atendimento de " + meuAtivo.date.split("-").reverse().join("/") + " às " + meuAtivo.startTime + " está chegando. Se não puder ir, avise a barbearia.", read: false }).then(() => carregarNotifs(s.id));
    }
    const km = "barbearia_multa90_" + meuAtivo.id;
    if (meuClub && msA <= 90 * 60 * 1000 && !window.localStorage.getItem(km)) {
      window.localStorage.setItem(km, "1");
      void createClient().from("barbearia_cliente_notifs").insert({ cliente_id: s.id, title: "Aviso de multa por falta", message: "Faltam menos de 1h30 para seu atendimento. Se faltar sem justificativa, será aplicada multa de R$ " + precoMulta().toFixed(2).replace(".", ",") + " (50% do corte atual). Justifique com a recepção antes do horário.", read: false }).then(() => carregarNotifs(s.id));
    }
  }, [meuAtivo, meuClub]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (authBusy) return;
    setAuthErr("");
    setAuthBusy(true);
    const r = await clienteLogin(loginId, loginPass, lembrarAcesso);
    try {
      if (r.session && lembrarAcesso) window.localStorage.setItem("barbearia_cliente_lembrar", loginId.trim());
      else if (!lembrarAcesso) window.localStorage.removeItem("barbearia_cliente_lembrar");
    } catch {}
    setAuthBusy(false);
    if (r.error || !r.session) { setAuthErr(r.error || "Nao foi possivel entrar."); return; }
    setCliente(r.session);
    setClientName(r.session.nome);
    setWhatsapp(r.session.whatsapp);
    setClientEmail(r.session.email || "");
    void carregarMinhaAgenda(r.session.id);
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    if (authBusy) return;
    setAuthErr("");
    setAuthBusy(true);
    const r = await clienteSignup(suName, suWhats, suEmail, suPass, lembrarAcesso);
    try {
      if (r.session && lembrarAcesso) window.localStorage.setItem("barbearia_cliente_lembrar", suWhats.trim());
      else if (!lembrarAcesso) window.localStorage.removeItem("barbearia_cliente_lembrar");
    } catch {}
    setAuthBusy(false);
    if (r.error || !r.session) { setAuthErr(r.error || "Nao foi possivel criar a conta."); return; }
    setCliente(r.session);
    setClientName(r.session.nome);
    setWhatsapp(r.session.whatsapp);
    setClientEmail(r.session.email || "");
    void carregarMinhaAgenda(r.session.id);
  }

  async function handleEsqueci() {
    if (!loginId.trim()) { setAuthErr("Digite seu WhatsApp ou e-mail para o admin localizar sua conta."); return; }
    await clienteEsqueci(loginId.trim());
    setAuthErr("Pedido enviado — fale com o admin da barbearia para receber a nova senha.");
  }

  async function handleTrocarSenha(e: React.FormEvent) {
    e.preventDefault();
    if (cpBusy || !cliente) return;
    if (cpNova !== cpConf) { setCpErr("As novas senhas não conferem."); return; }
    setCpErr("");
    setCpBusy(true);
    const r = await clienteTrocarSenha(cliente.id, cpAtual, cpNova);
    setCpBusy(false);
    if (r.error) { setCpErr(r.error); return; }
    setCpOpen(false);
    setCpAtual(""); setCpNova(""); setCpConf("");
    setFeedback("Senha alterada com sucesso.");
  }

  function handleLogout() {
    setClienteSession(null);
    setCliente(null);
    setAuthView("login");
    setStep(1);
  }
  function handleStep1(e: React.FormEvent) {
    e.preventDefault();
    if (!cliente) return;
    if (!clientName.trim() || !whatsapp.trim()) return;
    setFeedback("");
    setStep(3);
  }

  useEffect(() => {
    void carregarMeusAppts();
    const t = setInterval(() => void carregarMeusAppts(), 15000);
    const onSt = () => void carregarMeusAppts();
    try { window.addEventListener("storage", onSt); } catch {}
    return () => { clearInterval(t); try { window.removeEventListener("storage", onSt); } catch {} };
  }, []);

  async function carregarMeusAppts() {
    const s = getClienteSession();
    if (!s) { setMeuAtivo(null); return; }
    try {
      const { data } = await createClient()
        .from("barbearia_cliente_agendas")
        .select("id,appt_id,data,hora,barbeiro,servico,status")
        .eq("cliente_id", s.id)
        .eq("status", "agendado")
        .order("data", { ascending: true })
        .order("hora", { ascending: true })
        .limit(1);
      if (!data || data.length === 0) { setMeuAtivo(null); return; }
      const r = data[0] as { id: string | number; appt_id: string | number | null; data: string; hora: string; barbeiro: string; servico: string };
      let aid = typeof r.appt_id === "number" ? r.appt_id : 0;
      if (!aid) {
        aid = Date.now();
        void createClient().from("barbearia_cliente_agendas").update({ appt_id: aid }).eq("id", r.id);
      }
      const stAny = loadStore() as unknown as { services?: { name: string; price: number; duration?: number }[] };
      const svc = (stAny.services || []).find((x) => x.name === r.servico);
      const dur = svc?.duration || 30;
      try {
        const raw1 = window.localStorage.getItem("barbearia_appointments_v1");
        const list1: V1Appt[] = raw1 ? JSON.parse(raw1) : [];
        const v1 = list1.find((x) => x.id === aid);
        const stl = String(v1?.status || "").toLowerCase();
        if (stl === "cancelado") {
          void createClient().from("barbearia_cliente_agendas").update({ status: "cancelado" }).eq("id", r.id);
          void createClient().from("barbearia_cliente_notifs").insert({ cliente_id: s.id, title: "Agendamento cancelado", message: "A barbearia cancelou o atendimento de " + r.data.split("-").reverse().join("/") + ". Você já pode agendar novamente.", read: false });
          setMeuAtivo(null);
          return;
        }
        if (stl.includes("pago")) {
          void createClient().from("barbearia_cliente_agendas").update({ status: "pago" }).eq("id", r.id);
          void createClient().from("barbearia_cliente_notifs").insert({ cliente_id: s.id, title: "Atendimento finalizado", message: "Obrigado pela visita! Atendimento de " + r.data.split("-").reverse().join("/") + " finalizado. Já pode agendar o próximo.", read: false });
          setMeuAtivo(null);
          return;
        }
      } catch {}
      const fim = new Date(r.data + "T" + (r.hora || "00:00").slice(0, 5) + ":00");
      const fimMs = isNaN(fim.getTime()) ? 0 : fim.getTime() + dur * 60000;
      if (fimMs && Date.now() > fimMs + 12 * 3600 * 1000) {
        void createClient().from("barbearia_cliente_agendas").update({ status: "nao_compareceu" }).eq("id", r.id);
        void createClient().from("admin_notifications").insert({ type: "falta_cliente", title: "Falta automatica", message: s.nome + " nao compareceu ao atendimento de " + r.data.split("-").reverse().join("/") + " as " + (r.hora || "").slice(0, 5) + " (" + r.servico + "). Avaliar multa/justificativa." });
        void createClient().from("barbearia_cliente_notifs").insert({ cliente_id: s.id, title: "Falta registrada", message: "O atendimento de " + r.data.split("-").reverse().join("/") + " foi encerrado automaticamente por nao comparecimento. Fale com a recepcao.", read: false });
        setMeuAtivo(null);
        return;
      }
      const at = { id: aid, rowId: r.id, apptId: r.appt_id, date: r.data, startTime: (r.hora || "").slice(0, 5), duration: dur, barber: r.barbeiro, services: [{ name: r.servico, price: svc?.price ?? 0, duration: dur }], clientName: s.nome, whatsapp: s.whatsapp, clientId: s.id, status: "agendado", products: [] } as V1Appt;
      try {
        const raw = window.localStorage.getItem("barbearia_appointments_v1");
        const rawList: V1Appt[] = raw ? JSON.parse(raw) : [];
        const vKey = (x: V1Appt) => (x.rowId !== undefined ? "r" + String(x.rowId) : "") + x.date + "T" + x.startTime + "|" + (x.clientName || "") + "|" + (x.barber || "");
        const vSeen = new Set<string>();
        const list = rawList.filter((x) => { const k = vKey(x); if (vSeen.has(k)) return false; vSeen.add(k); return true; }).slice(0, 80);
        if (list.length !== rawList.length) {
          window.localStorage.setItem("barbearia_appointments_v1", JSON.stringify(list));
          void replaceSchedule(list).catch(() => {});
        }
        const sameSig = list.find((x) => x.date === r.data && (x.startTime || "").slice(0, 5) === (r.hora || "").slice(0, 5) && (x.clientName || "") === s.nome && (x.barber || "") === r.barbeiro);
        if (sameSig) { setMeuAtivo(sameSig); return; }
        if (!list.some((x) => x.id === aid || (x.rowId !== undefined && String(x.rowId) === String(r.id)))) {
          list.unshift(at);
          window.localStorage.setItem("barbearia_appointments_v1", JSON.stringify(list));
          void replaceSchedule(list).catch(() => {});
        }
      } catch {}
      let exist: V1Appt | undefined;
      try {
        const raw2 = window.localStorage.getItem("barbearia_appointments_v1");
        const list2: V1Appt[] = raw2 ? JSON.parse(raw2) : [];
        exist = list2.find((x) => (x.rowId !== undefined && String(x.rowId) === String(r.id)) || x.id === aid);
      } catch {}
      setMeuAtivo(exist || at);
    } catch { setMeuAtivo(null); }
  }

  async function salvarEdicao(patch: { date?: string; startTime?: string; barber?: string; addService?: string; addProduct?: string }) {
    if (!meuAtivo || edBusy) return;
    const msAte = new Date(meuAtivo.date + "T" + meuAtivo.startTime).getTime() - Date.now();
    if (!(msAte > 3600000)) { setFeedback("Edições só até 1h antes do atendimento."); return; }
    const st = loadStore();
    const alvoDate = patch.date || meuAtivo.date;
    const alvoTime = patch.startTime || meuAtivo.startTime;
    const alvoBarber = patch.barber || meuAtivo.barber;
    if (patch.date || patch.startTime) {
      if (alvoDate < todayIso() || alvoDate > maxBookingIso()) { setFeedback("A agenda online fica aberta apenas para hoje e os próximos 6 dias."); return; }
      const bPub = st.barbers.find((x) => x.name === alvoBarber);
      const wd = new Date(alvoDate + "T12:00:00").getDay();
      if (Array.isArray(bPub?.workDays) && bPub.workDays.length > 0 && !bPub.workDays.includes(wd)) { setFeedback(alvoBarber + " não atende nesse dia da semana."); return; }
      if (bPub?.workStart && bPub?.workEnd && (alvoTime < bPub.workStart || alvoTime >= bPub.workEnd)) { setFeedback(alvoBarber + " atende de " + bPub.workStart + " às " + bPub.workEnd + "."); return; }
      const toMin = (t: string) => { const [hh, mm] = t.split(":").map(Number); return hh * 60 + mm; };
      const svc0 = st.services.find((x) => x.name === meuAtivo.services[0]?.name);
      const ns = toMin(alvoTime); const ne = ns + (svc0?.duration ?? 30);
      const rawC = window.localStorage.getItem("barbearia_appointments_v1");
      const allC: V1Appt[] = rawC ? JSON.parse(rawC) : [];
      const conflitou = allC.some((it) => it.id !== meuAtivo.id && it.date === alvoDate && it.barber === alvoBarber && !["cancelado", "nao_compareceu"].includes(String(it.status || "").toLowerCase()) && ns < toMin(String(it.startTime || "00:00")) + (it.duration || 30) && toMin(String(it.startTime || "00:00")) < ne);
      if (conflitou) { setFeedback("Esse horário já está ocupado para " + alvoBarber + ". Escolha outro."); return; }
    }
    setEdBusy(true);
    try {
      const raw = window.localStorage.getItem("barbearia_appointments_v1");
      const list: V1Appt[] = raw ? JSON.parse(raw) : [];
      const item = list.find((x) => x.id === meuAtivo.id);
      if (!item) { setFeedback("Agendamento não encontrado."); return; }
      if (patch.date) item.date = patch.date;
      if (patch.startTime) item.startTime = patch.startTime;
      if (patch.barber) item.barber = patch.barber;
      if (patch.addService) {
        const svc = st.services.find((x) => x.name === patch.addService);
        item.services = [...(item.services || []), { name: patch.addService, price: svc?.price ?? 0, duration: svc?.duration ?? 30 }];
        item.duration = (item.duration || 30) + (svc?.duration ?? 30);
      }
      if (patch.addProduct) {
        const prods = (st as unknown as { products?: { name: string; price: number }[] }).products || [];
        const pr = prods.find((x) => x.name === patch.addProduct);
        const it2 = item as unknown as { products?: { name: string; price: number; qty: number }[]; clientName?: string };
        it2.products = [...(it2.products || []), { name: patch.addProduct, price: pr?.price ?? 0, qty: 1 }];
        void createClient().from("admin_notifications").insert({ type: "pedido_produto", title: "Cliente pediu produto", message: (it2.clientName || "") + " adicionou " + patch.addProduct + " à comanda do atendimento de " + item.date.split("-").reverse().join("/") + ". Separar no estoque.", target_tab: "caixa" });
      }
      const listNorm = list.map((x) => ({ ...x, duration: x.duration || 30 }));
      window.localStorage.setItem("barbearia_appointments_v1", JSON.stringify(listNorm));
      void replaceSchedule(listNorm).catch(() => {});
      try {
        void createClient().from("barbearia_cliente_agendas").update({ data: item.date, hora: item.startTime, barbeiro: item.barber, servico: item.services.map((x) => x.name).join(" + ") }).eq("appt_id", item.id);
      } catch {}
      try {
        void createClient().from("admin_notifications").insert({ type: "agendamento_editado", title: "Agendamento editado pelo cliente", message: item.clientName + " · " + item.date + " " + item.startTime + " (" + item.barber + ")", read: false, target_tab: "agendamentos" });
      } catch {}
      setFeedback("Agendamento atualizado com sucesso.");
      setEdData(""); setEdHora(""); setEdSvc(""); setEdBarber(""); setEdProd("");
      void carregarMeusAppts();
    } finally { setEdBusy(false); }
  }

  function handleBook(e: React.FormEvent) {
    e.preventDefault();
    if (!dateTime) return;
    const [bookDate, bookTime] = dateTime.split("T");
    if (bookDate < todayIso() || bookDate > maxBookingIso()) {
      setFeedback("A agenda online fica aberta apenas para hoje e os próximos 6 dias.");
      return;
    }
    const stPre = loadStore();
    const bPub = stPre.barbers.find((x) => x.name === selectedBarber);
    const wdBook = new Date(bookDate + "T12:00:00").getDay();
    const wdc = bPub?.workDays;
    if (Array.isArray(wdc) && wdc.length > 0 && !wdc.includes(wdBook)) {
      setFeedback(`${selectedBarber} não atende nesse dia da semana. Escolha outra data ou outro profissional.`);
      return;
    }
    if (bPub?.workStart && bPub?.workEnd && ((bookTime || "") < bPub.workStart || (bookTime || "") >= bPub.workEnd)) {
      setFeedback(`${selectedBarber} atende de ${bPub.workStart} às ${bPub.workEnd}. Escolha um horário dentro da escala.`);
      return;
    }
    const normWaPre = normalizePhone(whatsapp);
    const nameNorm = clientName.trim().toLowerCase();
    const toMin = (t: string) => { const [hh, mm] = t.split(":").map(Number); return hh * 60 + mm; };
    const newStart = toMin(bookTime || "00:00");
    const bookSvc = stPre.services.find((x) => x.name === selectedService);
    const newEnd = newStart + (bookSvc?.duration ?? 30);
    const isOff = (s: unknown) => ["cancelado", "nao_compareceu"].includes(String(s ?? "").toLowerCase());
    let alreadyBooked = false;
    try {
      const raw = window.localStorage.getItem("barbearia_appointments_v1");
      const v1list = raw ? JSON.parse(raw) : [];
      alreadyBooked = v1list.some((it: { date?: string; startTime?: string; duration?: number; status?: string; clientName?: string; whatsapp?: string }) => {
        if (it.date !== bookDate || isOff(it.status)) return false;
        const samePhone = Boolean(it.whatsapp) && normalizePhone(String(it.whatsapp)) === normWaPre;
        const sameName = typeof it.clientName === "string" && it.clientName.trim().toLowerCase() === nameNorm;
        if (!samePhone && !sameName) return false;
        const s = toMin(it.startTime || "00:00");
        return newStart < s + (it.duration || 30) && s < newEnd;
      });
    } catch {}
    if (!alreadyBooked) {
      alreadyBooked = stPre.appointments.some((a) => {
        const parts = String(a.dateTime || "").split("T");
        if (parts[0] !== bookDate || isOff(a.status)) return false;
        const samePhone = Boolean(a.whatsapp) && normalizePhone(String(a.whatsapp)) === normWaPre;
        const sameName = typeof a.clientName === "string" && a.clientName.trim().toLowerCase() === nameNorm;
        if (!samePhone && !sameName) return false;
        const aSvc = stPre.services.find((x) => x.name === a.service);
        const s = toMin(parts[1] || "00:00");
        return newStart < s + (aSvc?.duration ?? 30) && s < newEnd;
      });
    }
    if (alreadyBooked) {
      setFeedback("Você já possui um agendamento nesse horário. Escolha outro horário ou cancele o existente.");
      return;
    }
    const newAppt: Appointment = {
      id: Date.now(),
      clientName,
      whatsapp,
      service: selectedService,
      barber: selectedBarber,
      dateTime,
      status: "Pendente",
      authMethod,
    };
    setAppointments([newAppt, ...appointments]);

    // Salva na base compartilhada com o /admin (sem duplicar cliente)
    const st = loadStore();
    const normWa = normalizePhone(whatsapp);
    const existsClient = st.clients.some((c) => normalizePhone(c.whatsapp) === normWa);
    const nextClients = existsClient
      ? st.clients
      : [
          {
            id: Date.now(),
            name: clientName.trim(),
            whatsapp: whatsapp.trim(),
            email: clientEmail.trim() || undefined,
            isSubscriber: false,
            planName: "Não assinante",
            active: true,
            createdAt: new Date().toLocaleDateString("pt-BR"),
          },
          ...st.clients,
        ];

    const sharedAppt = {
      id: newAppt.id,
      clientName: newAppt.clientName,
      whatsapp: newAppt.whatsapp,
      service: newAppt.service,
      barber: newAppt.barber,
      dateTime: newAppt.dateTime,
      status: "Pendente" as const,
      authMethod: newAppt.authMethod,
    };

    saveStore({
      ...st,
      clients: nextClients,
      appointments: [sharedAppt, ...st.appointments],
    });

    // Sincroniza também com a grade de Agendamentos (/admin -> Agendamentos)
    try {
      const [datePart, timePart] = dateTime.split("T");
      const svcObj = st.services.find((x) => x.name === selectedService);
      const raw = window.localStorage.getItem("barbearia_appointments_v1");
      const list = raw ? JSON.parse(raw) : [];
      list.push({
        id: newAppt.id,
        kind: "agendamento",
        date: datePart || new Date().toISOString().slice(0, 10),
        startTime: (timePart || "10:00").slice(0, 5),
        duration: svcObj?.duration ?? 30,
        clientName: clientName.trim(),
        barber: selectedBarber,
        services: [{ name: selectedService, price: svcObj?.price ?? 0, duration: svcObj?.duration ?? 30 }],
        products: [],
        discount: 0,
        status: "agendado",
        clientId: getClienteSession()?.id ?? null,
      });
      window.localStorage.setItem("barbearia_appointments_v1", JSON.stringify(list));
      try {
        const cs = getClienteSession();
        if (cs) {
          void createClient()
            .from("barbearia_cliente_agendas")
            .insert({ cliente_id: cs.id, cliente_nome: cs.nome, data: datePart || "", hora: (timePart || "").slice(0, 5), barbeiro: selectedBarber, servico: selectedService, status: "agendado", appt_id: newAppt.id })
            .then(() => {
              carregarMinhaAgenda(cs.id);
              void carregarMeusAppts();
              void createClient().from("barbearia_cliente_notifs").insert({ cliente_id: cs.id, title: "Agendamento confirmado", message: selectedService + " em " + (datePart || "").split("-").reverse().join("/") + " às " + (timePart || "").slice(0, 5) + " com " + selectedBarber, read: false }).then(() => carregarNotifs(cs.id));
            });
        }
      } catch {}
      void replaceSchedule(list).catch((err) => console.error("Erro ao sincronizar agenda:", err));
      try {
        const newest = list[list.length - 1] ?? list[0];
        if (newest) {
          void createClient().from("admin_notifications").insert({
            type: "agendamento",
            title: "Novo agendamento",
            message: `${newest.clientName || "Cliente"} · ${newest.date || ""} ${newest.startTime || ""} (${newest.barber || ""})`,
            read: false,
            target_tab: "agendamentos",
          }).then(({ error: notifErr }) => {
            if (notifErr) console.error("Falha ao notificar admin:", notifErr.message);
          });
        }
      } catch {}
    } catch {}

    // Notifica o simulador de API (localhost:4000) se estiver rodando
    fetch("http://localhost:4000/whatsapp/confirm-appointment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientName, whatsapp, service: selectedService, barber: selectedBarber, dateTime }),
    }).catch(() => {});
    setFeedback(
      authMethod === "Sem cadastro"
        ? `Agendamento realizado! Confirmação e lembrete 2h antes serão enviados no WhatsApp ${whatsapp}.`
        : `Cadastro via ${authMethod} iniciado! ${clientEmail ? `Confirme seu e-mail (${clientEmail}). ` : ""}Confirmação e lembrete 2h antes serão enviados no WhatsApp ${whatsapp}.`
    );
    setClientName("");
    setWhatsapp("");
    setClientEmail("");
    setWaCodeSent(false);
    setWaCode("");
    setDateTime("");
    setStep(1);
  }

  function addService() {
    if (!newServiceName || !newServicePrice) return;
    setServices([...services, { id: Date.now(), name: newServiceName, price: Number(newServicePrice), duration: 30, commissionPct: 50 }]);
    setNewServiceName("");
    setNewServicePrice("");
  }

  function addProduct() {
    if (!newProductName || !newProductPrice) return;
    setProducts([...products, { id: Date.now(), name: newProductName, price: Number(newProductPrice), stock: Number(newProductStock || 0), commissionPct: 10 }]);
    setNewProductName("");
    setNewProductPrice("");
    setNewProductStock("");
  }

  const barberAppointments = appointments.filter((a) => a.barber === activeBarber);
  const barberCommission = barberAppointments
    .filter((a) => a.status === "Concluído")
    .reduce((sum, a) => {
      const svc = services.find((s) => s.name === a.service);
      return sum + (svc ? (svc.price * svc.commissionPct) / 100 : 0);
    }, 0);

  const totalRevenue = appointments
    .filter((a) => a.status === "Concluído")
    .reduce((sum, a) => {
      const svc = services.find((s) => s.name === a.service);
      return sum + (svc ? svc.price : 0);
    }, 0);

  const navItems: { id: typeof tab; label: string; icon: React.ReactNode }[] = [
    { id: "agendar", label: "Agendar", icon: <Calendar className="w-4 h-4" /> },
    { id: "servicos", label: "Serviços", icon: <Scissors className="w-4 h-4" /> },
    { id: "produtos", label: "Produtos", icon: <ShoppingBag className="w-4 h-4" /> },
    { id: "colaborador", label: "Colaborador", icon: <UserCheck className="w-4 h-4" /> },
    { id: "admin", label: "Admin", icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-zinc-950 via-zinc-950 to-zinc-900 text-zinc-100">
      {/* Cabeçalho */}
      <header className="border-b border-zinc-800/80 bg-black sticky top-0 z-20">
        <div className={`max-w-6xl mx-auto px-4 py-5 flex flex-col items-center justify-center gap-3 ${tab !== "agendar" ? "sm:flex-row sm:justify-between" : "text-center"}`}>
          <div className={`flex items-center gap-3 ${tab === "agendar" ? "flex-col sm:flex-row" : ""}`}>
            <img
              src="/logo.jpg"
              alt={businessName}
              className={`${tab === "agendar" ? "h-24 max-w-full" : "h-14"} w-auto object-contain rounded-lg`}
            />
          </div>

          {tab !== "agendar" && (
          <nav className="flex flex-wrap gap-1.5 bg-zinc-900/90 p-1 rounded-xl border border-zinc-800">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                  tab === item.id
                    ? "bg-[#D4AF37] text-zinc-950 shadow shadow-[#D4AF37]/25 font-semibold"
                    : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
                }`}
              >
                {item.icon} {item.label}
              </button>
            ))}
          </nav>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8">
        {/* ABA AGENDAR */}
        {tab === "agendar" && (
          <div className="max-w-2xl mx-auto space-y-6">
            <PWAInstallButton />
            {/* Banner de boas-vindas */}
            <div className="rounded-2xl border border-[#D4AF37]/30 bg-gradient-to-r from-[#D4AF37]/15 via-zinc-900 to-zinc-900 p-6 flex items-center justify-center">
              <div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#E5C158] text-center">Agendamento Online</h2>
                
              </div>

            </div>

            {!cliente && (
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-4">
                <h2 className="text-xl font-extrabold tracking-tight text-[#E5C158] text-center">Entrar ou criar conta</h2>
                <p className="text-xs text-zinc-400 text-center">O agendamento exige conta — seus dados ficam salvos para as próximas visitas e para assinar o Clube.</p>
                <div className="flex items-center justify-center gap-2">
                  <button type="button" onClick={() => { setAuthView("login"); setAuthErr(""); }} className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${authView === "login" ? "bg-[#D4AF37] text-zinc-950 border-[#F3D066]" : "bg-zinc-900 text-zinc-300 border-zinc-800"}`}>Entrar</button>
                  <button type="button" onClick={() => { setAuthView("signup"); setAuthErr(""); }} className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${authView === "signup" ? "bg-[#D4AF37] text-zinc-950 border-[#F3D066]" : "bg-zinc-900 text-zinc-300 border-zinc-800"}`}>Criar conta</button>
                </div>
                {authErr && (
                  <div className="rounded-xl bg-red-500/10 border border-red-500/40 px-3 py-2 text-xs text-red-300">{authErr}</div>
                )}
                {authView === "login" ? (
                  <form onSubmit={handleLogin} className="space-y-3">
                    <label className="block">
                      <span className="text-sm text-zinc-300">WhatsApp ou e-mail</span>
                      <input required value={loginId} onChange={(e) => setLoginId(e.target.value)} placeholder="(11) 99999-9999 ou voce@email.com" className="w-full mt-1 bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/25 transition" />
                    </label>
                    <label className="block">
                      <span className="text-sm text-zinc-300">Senha</span>
                      <input required type="password" value={loginPass} onChange={(e) => setLoginPass(e.target.value)} placeholder="Sua senha" className="w-full mt-1 bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/25 transition" />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
                      <input type="checkbox" checked={lembrarAcesso} onChange={(e) => setLembrarAcesso(e.target.checked)} className="accent-[#D4AF37] w-4 h-4" />
                      Lembrar acesso neste dispositivo
                    </label>
                    <button type="submit" disabled={authBusy} className="w-full bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold py-3.5 rounded-xl transition shadow-lg shadow-[#D4AF37]/20 cursor-pointer disabled:opacity-60">
                      {authBusy ? "Entrando..." : "Entrar →"}
                    </button>
                    <button type="button" onClick={handleEsqueci} className="text-xs text-zinc-500 hover:text-zinc-300 underline cursor-pointer">Esqueci minha senha</button>
                  </form>
                ) : (
                  <form onSubmit={handleSignup} className="space-y-3">
                    <label className="block">
                      <span className="text-sm text-zinc-300">Nome completo *</span>
                      <input required pattern="[^0-9]*" title="O nome deve conter apenas letras" value={suName} onChange={(e) => setSuName(e.target.value.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ\s'-]/g, ""))} placeholder="Ex: Carlos Silva" className="w-full mt-1 bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37] transition" />
                    </label>
                    <label className="block">
                      <span className="text-sm text-zinc-300">WhatsApp *</span>
                      <input required inputMode="tel" maxLength={15} pattern="\(\d{2}\) \d{5}-\d{4}" title="Digite DDD + 9 dígitos: (00) 00000-0000" value={suWhats} onChange={(e) => setSuWhats(maskPhone(e.target.value))} placeholder="(11) 99999-9999" className="w-full mt-1 bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37] transition" />
                    </label>
                    <label className="block">
                      <span className="text-sm text-zinc-300">E-mail (opcional)</span>
                      <input type="email" value={suEmail} onChange={(e) => setSuEmail(e.target.value)} placeholder="voce@email.com" className="w-full mt-1 bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37] transition" />
                    </label>
                    <label className="block">
                      <span className="text-sm text-zinc-300">Senha *</span>
                      <input required type="password" value={suPass} onChange={(e) => setSuPass(e.target.value)} placeholder="Mínimo 4 caracteres" className="w-full mt-1 bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37] transition" />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
                      <input type="checkbox" checked={lembrarAcesso} onChange={(e) => setLembrarAcesso(e.target.checked)} className="accent-[#D4AF37] w-4 h-4" />
                      Lembrar acesso neste dispositivo
                    </label>
                    <button type="submit" disabled={authBusy} className="w-full bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold py-3.5 rounded-xl transition shadow-lg shadow-[#D4AF37]/20 cursor-pointer disabled:opacity-60">
                      {authBusy ? "Criando conta..." : "Criar conta e agendar →"}
                    </button>
                    <p className="text-[11px] text-zinc-500 text-center">Conta única: serve pra agenda e pra assinar o Clube depois.</p>
                  </form>
                )}
              </div>
            )}

            {cliente && (
              <div className="bg-zinc-950/60 border border-[#D4AF37]/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-zinc-200">Olá, <strong className="text-[#F3D066]">{cliente.nome}</strong> · {cliente.whatsapp}</p>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setNotifOpen((v) => !v)} className="relative w-9 h-9 rounded-full bg-zinc-900 border border-[#D4AF37]/50 flex items-center justify-center cursor-pointer" title="Notificações">
                    <span>🔔</span>
                    {notifUnread > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">{notifUnread}</span>
                    )}
                  </button>
                  {meuClub ? (
                    <button type="button" onClick={() => { setClubPanel((v) => !v); setConviteClub(false); }} className="text-xs font-bold bg-[#D4AF37] text-zinc-950 rounded-xl px-3 py-2 cursor-pointer">⭐ Meu Club</button>
                  ) : (
                    <button type="button" onClick={() => { setConviteClub((v) => !v); setClubPanel(false); }} className="text-xs font-bold bg-zinc-800 text-zinc-500 border border-zinc-700 rounded-xl px-3 py-2 cursor-pointer" title="Exclusivo para clientes Club">⭐ Cliente Club 🔒</button>
                  )}
                  <button type="button" onClick={() => { setCpOpen((v) => !v); setCpErr(""); }} className="text-xs text-zinc-400 hover:text-zinc-200 underline cursor-pointer">Alterar senha</button>
                  <button type="button" onClick={handleLogout} className="text-xs text-zinc-400 hover:text-zinc-200 underline cursor-pointer">Trocar conta</button>
                </div>
              </div>
            )}

            {cliente && notifOpen && (
              <div className="bg-zinc-900/90 border border-[#D4AF37]/40 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <h3 className="font-bold text-sm text-[#E5C158]">Notificações</h3>
                  <button type="button" onClick={marcarNotifsLidas} className="text-[11px] text-zinc-400 hover:text-zinc-200 underline cursor-pointer">Marcar todas como lidas</button>
                </div>
                {notifList.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-2">Nenhuma notificação ainda — agende um atendimento para ver as atualizações aqui.</p>
                ) : (
                  notifList.map((n) => (
                    <div key={n.id} className={`text-xs border rounded-xl px-3 py-2 ${n.read ? "border-zinc-800 bg-zinc-950/60 text-zinc-400" : "border-[#D4AF37]/40 bg-[#D4AF37]/10 text-zinc-100"}`}>
                      <p className="font-bold">{n.title}</p>
                      <p>{n.message}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {cliente && conviteClub && !meuClub && (
              <div className="bg-gradient-to-b from-[#D4AF37]/15 to-zinc-900 border border-[#D4AF37] rounded-2xl p-5 space-y-3 text-center">
                <p className="text-2xl">⭐</p>
                <h3 className="font-bold text-base text-[#E5C158]">Torne-se Cliente Club!</h3>
                <p className="text-xs text-zinc-300">Cortes já inclusos todo mês (4 usos), extras com condição especial, prioridade na agenda e a área exclusiva <strong>Meu Club</strong>: meses pagos, loja, controle de cortes e pendências. A função Cliente Club desbloqueia na hora da assinatura.</p>
                <a href="/club" className="inline-block bg-[#D4AF37] hover:bg-[#E5C158] text-zinc-950 font-bold text-sm rounded-xl px-5 py-2.5 cursor-pointer">Quero conhecer o Club →</a>
              </div>
            )}

            {cliente && clubPanel && meuClub && (() => {
              const criado = new Date(meuClub.created_at);
              const baseAno = criado.getFullYear();
              const baseMes = criado.getMonth();
              const hoje = new Date();
              const mesesPagos: string[] = [];
              for (let i = 0; i < (meuClub.months_covered || 0); i++) {
                const d = new Date(baseAno, baseMes + i, 1);
                mesesPagos.push(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"));
              }
              const mesAtualKey = hoje.getFullYear() + "-" + String(hoje.getMonth() + 1).padStart(2, "0");
              const mesEmDia = mesesPagos.includes(mesAtualKey);
              const mesesNome = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
              const pm = meuClub.payment_method || "";
              const pmTxt = /cart/.test(pm) ? "cartão — 1 cobrança por mês, automática" : /pix|debit/.test(pm) ? "PIX/débito — 2 mensalidades antecipadas" : pm;
              const prodsC = (loadStore() as unknown as { products?: { name: string; price: number; stock?: number; estoque?: number; quantity?: number; qty?: number }[] }).products || [];
              return (
                <div className="bg-gradient-to-b from-[#D4AF37]/10 to-zinc-900 border border-[#D4AF37] rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h3 className="font-bold text-base text-[#E5C158]">⭐ Meu Club</h3>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/50 text-[#F3D066] font-bold">{meuClub.plan_name}</span>
                  </div>
                  <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3 text-xs space-y-1">
                    <p className="text-zinc-300"><strong>Assinatura:</strong> R$ {Number(meuClub.monthly_price || 0).toFixed(2).replace(".", ",")}/mês · {pmTxt}</p>
                    <p className="text-zinc-300"><strong>Cortes usados neste mês:</strong> {clubCortes}/4{clubCortes >= 4 ? <span className="text-amber-300 font-bold"> — limite do plano atingido; próximos cortes entram como extra</span> : null}</p>
                    <p className="text-zinc-500"><strong>Política de faltas:</strong> multa de R$ {precoMulta().toFixed(2).replace(".", ",")} em falta sem justificativa a menos de 1h do horário. Justifique antes para não pagar.</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-zinc-300 mb-1.5">Meses pagos</p>
                    <div className="flex flex-wrap gap-1.5">
                      {mesesPagos.length === 0 ? <span className="text-xs text-zinc-500">Nenhum mês registrado ainda.</span> : mesesPagos.map((m) => (
                        <span key={m} className="text-[11px] px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold">{mesesNome[Number(m.slice(5, 7)) - 1]}/{m.slice(0, 4)} ✓</span>
                      ))}
                    </div>
                  </div>
                  {mesEmDia ? (
                    <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/40 rounded-xl px-3 py-2">Mensalidade do mês em dia ✓</p>
                  ) : (
                    <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/40 rounded-xl px-3 py-2 space-y-2">
                      <p><strong>Mensalidade pendente.</strong> Regularize para manter os benefícios do Club.</p>
                      <a href="/club/pagamento" className="inline-block bg-[#D4AF37] text-zinc-950 font-bold rounded-xl px-4 py-2 cursor-pointer">Atualizar pagamento →</a>
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-bold text-zinc-300 mb-1.5">Loja — comprar ou reservar</p>
                    <div className="space-y-1.5">
                      {prodsC.length === 0 ? <p className="text-xs text-zinc-500">Nenhum produto cadastrado na loja ainda.</p> : prodsC.map((p) => {
                        const est = typeof p.stock === "number" ? p.stock : typeof p.estoque === "number" ? p.estoque : typeof p.quantity === "number" ? p.quantity : typeof p.qty === "number" ? p.qty : null;
                        return (
                          <div key={p.name} className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950/60 border border-zinc-800 rounded-xl px-3 py-2">
                            <div className="text-xs">
                              <p className="text-zinc-200 font-bold">{p.name}</p>
                              <p className="text-zinc-500">R$ {Number(p.price || 0).toFixed(2).replace(".", ",")} · {est === null ? "consulte o estoque" : est > 0 ? est + " em estoque" : "esgotado"}</p>
                            </div>
                            <button type="button" disabled={est !== null && est <= 0} onClick={() => { const ss = getClienteSession(); if (!ss) return; void createClient().from("admin_notifications").insert({ type: "pedido_produto", title: "Pedido de produto", message: ss.nome + " quer comprar/reservar: " + p.name + " (R$ " + Number(p.price || 0).toFixed(2).replace(".", ",") + ").", target_tab: "caixa" }); void createClient().from("barbearia_cliente_notifs").insert({ cliente_id: ss.id, title: "Pedido enviado", message: p.name + ": a barbearia recebeu seu pedido e vai separar para retirada." }).then(() => carregarNotifs(ss.id)); }} className="text-[11px] font-bold bg-[#D4AF37] text-zinc-950 rounded-lg px-3 py-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">{est !== null && est <= 0 ? "Sem estoque" : "Comprar / reservar"}</button>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1">Retirada na barbearia — combine de levar no seu atendimento reservado.</p>
                  </div>
                </div>
              );
            })()}

            {cliente && (() => {
              const invLink = typeof window !== "undefined" ? window.location.origin : "";
              const invMsg = "Conheca e agende seu horario na Barbearia! " + invLink;
              return (
                <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4 space-y-2">
                  <h3 className="font-bold text-sm text-[#E5C158]">Convide um amigo</h3>
                  <p className="text-xs text-zinc-400">Compartilhe o link da agenda: quem abrir pode criar a conta e agendar direto.</p>
                  <div className="flex gap-2">
                    <a href={"https://wa.me/?text=" + encodeURIComponent(invMsg)} target="_blank" rel="noreferrer" className="flex-1 text-center bg-green-600 hover:bg-green-500 text-white text-xs font-bold rounded-xl px-3 py-2">Enviar pelo WhatsApp</a>
                    <button type="button" onClick={() => { try { void navigator.clipboard.writeText(invLink); } catch {} }} className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold rounded-xl px-3 py-2">Copiar link</button>
                  </div>
                </div>
              );
            })()}

            {cliente && cpOpen && (
              <form onSubmit={handleTrocarSenha} className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-3">
                <h3 className="font-bold text-sm text-[#E5C158]">Alterar minha senha</h3>
                {cpErr && <div className="rounded-xl bg-red-500/10 border border-red-500/40 px-3 py-2 text-xs text-red-300">{cpErr}</div>}
                <input required type="password" value={cpAtual} onChange={(e) => setCpAtual(e.target.value)} placeholder="Senha atual" className="w-full bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm" />
                <input required type="password" value={cpNova} onChange={(e) => setCpNova(e.target.value)} placeholder="Nova senha (mínimo 4 caracteres)" className="w-full bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm" />
                <input required type="password" value={cpConf} onChange={(e) => setCpConf(e.target.value)} placeholder="Confirmar nova senha" className="w-full bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm" />
                <button type="submit" disabled={cpBusy} className="w-full bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold py-3 rounded-xl cursor-pointer disabled:opacity-60">
                  {cpBusy ? "Salvando..." : "Salvar nova senha"}
                </button>
              </form>
            )}

            {cliente && minhaAgenda.length > 0 && (
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2">
                <h3 className="font-bold text-sm text-[#E5C158]">Meus agendamentos</h3>
                {minhaAgenda.slice(0, 6).map((a) => (
                  <div key={a.id} className="flex flex-wrap justify-between gap-2 text-xs bg-zinc-950/60 border border-zinc-800 px-3 py-2 rounded-lg">
                    <span className="text-zinc-200">{a.data ? a.data.split("-").reverse().join("/") : "—"} · {a.hora || "—"} · {a.servico || "—"}</span>
                    <span className="text-zinc-400">{a.barbeiro || "—"} · {a.status || "agendado"}</span>
                  </div>
                ))}
              </div>
            )}

            {cliente && meuAtivo && (() => {
              const agData = edData || meuAtivo.date;
              const agBarber = edBarber || meuAtivo.barber;
              const stNow = loadStore();
              const bSel = stNow.barbers.find((x) => x.name === agBarber);
              const ws = bSel?.workStart || "08:00";
              const we = bSel?.workEnd || "20:00";
              const toMinL = (t: string) => { const [hh, mm] = t.split(":").map(Number); return hh * 60 + mm; };
              const rawNow = typeof window !== "undefined" ? window.localStorage.getItem("barbearia_appointments_v1") : null;
              const allNow: V1Appt[] = rawNow ? JSON.parse(rawNow) : [];
              const dur0 = stNow.services.find((x) => x.name === meuAtivo.services[0]?.name)?.duration ?? 30;
              const ocupados = allNow.filter((it) => it.id !== meuAtivo.id && it.date === agData && it.barber === agBarber && !["cancelado", "nao_compareceu"].includes(String(it.status || "").toLowerCase()));
              const listaSlots: string[] = [];
              for (let m = toMinL(ws); m + dur0 <= toMinL(we); m += 30) {
                const tt = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
                const conflita = ocupados.some((it) => { const s0 = toMinL(String(it.startTime || "00:00")); return toMinL(tt) < s0 + (it.duration || 30) && s0 < toMinL(tt) + dur0; });
                if (!conflita) listaSlots.push(tt);
              }
              const msAte = new Date(meuAtivo.date + "T" + meuAtivo.startTime).getTime() - Date.now();
              const editavel = msAte > 3600000;
              return (
                <div className="bg-zinc-900/90 border border-emerald-500/40 rounded-2xl p-5 space-y-4 shadow-2xl">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h3 className="font-bold text-base text-emerald-300">Meu atendimento reservado</h3>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold capitalize">{String(meuAtivo.status || "agendado")}</span>
                  </div>
                  <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3 text-sm space-y-1">
                    <p className="text-zinc-200 font-bold">{meuAtivo.services.map((s) => s.name).join(" + ")}</p>
                    <p className="text-zinc-400 text-xs">{meuAtivo.date.split("-").reverse().join("/")} às {meuAtivo.startTime} · {meuAtivo.barber}</p>
                    <p className="text-zinc-500 text-[11px]">Duração: {meuAtivo.duration || 30} min</p>
                  </div>
                  {(() => {
                    const msA = new Date(meuAtivo.date + "T" + meuAtivo.startTime).getTime() - Date.now();
                    if (msA <= 0) return null;
                    if (msA <= 90 * 60 * 1000 && meuClub) {
                      return <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/40 rounded-xl px-3 py-2"><strong>Atenção — faltam menos de 1h30:</strong> se faltar sem justificativa, será aplicada multa de R$ {precoMulta().toFixed(2).replace(".", ",")} (50% do corte atual). Não pode vir? Justifique com a recepção antes do horário.</p>;
                    }
                    if (msA <= 2 * 3600 * 1000) {
                      return <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/40 rounded-xl px-3 py-2"><strong>Seu atendimento é em menos de 2 horas.</strong> Confirme presença ou avise a barbearia caso não possa ir.</p>;
                    }
                    return null;
                  })()}
                  {editavel ? (
                    <div className="space-y-3 text-xs">
                      <p className="text-zinc-400">Edite gratuitamente até <strong className="text-amber-300">1h antes</strong> do horário:</p>
                      <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3 space-y-2">
                        <p className="font-bold text-zinc-300">Reagendar</p>
                        <MiniCalendarPicker value={agData} onChange={(v: string) => { setEdData(v); setEdHora(""); }} />
                        <select value={edHora} onChange={(e) => setEdHora(e.target.value)} className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 cursor-pointer">
                          <option value="">Escolher novo horário</option>
                          {listaSlots.map((t) => (<option key={t} value={t}>{t}</option>))}
                        </select>
                        <button onClick={() => salvarEdicao({ date: agData, startTime: edHora })} disabled={!edHora || edBusy} className="w-full py-2 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold cursor-pointer disabled:opacity-50">Salvar reagendamento</button>
                      </div>
                      <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3 space-y-2">
                        <p className="font-bold text-zinc-300">Trocar profissional</p>
                        <select value={edBarber} onChange={(e) => setEdBarber(e.target.value)} className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 cursor-pointer">
                          <option value="">{meuAtivo.barber} (atual)</option>
                          {barbers.filter((b) => b !== meuAtivo.barber).map((b) => (<option key={b} value={b}>{b}</option>))}
                        </select>
                        <button onClick={() => salvarEdicao({ barber: edBarber })} disabled={!edBarber || edBusy} className="w-full py-2 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold cursor-pointer disabled:opacity-50">Salvar profissional</button>
                      </div>
                      <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3 space-y-2">
                        <p className="font-bold text-zinc-300">Adicionar serviço</p>
                        <select value={edSvc} onChange={(e) => setEdSvc(e.target.value)} className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 cursor-pointer">
                          <option value="">Escolher serviço</option>
                          {services.map((s) => (<option key={s.id} value={s.name}>{s.name} — R$ {s.price.toFixed(2)}</option>))}
                        </select>
                        <button onClick={() => salvarEdicao({ addService: edSvc })} disabled={!edSvc || edBusy} className="w-full py-2 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold cursor-pointer disabled:opacity-50">Adicionar à comanda</button></div>
                      <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3 space-y-2">
                        <p className="font-bold text-zinc-300">Adicionar produto</p>
                        <select value={edProd} onChange={(e) => setEdProd(e.target.value)} className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 cursor-pointer">
                          <option value="">Escolher produto</option>
                          {((loadStore() as unknown as { products?: { name: string; price: number }[] }).products || []).map((p) => (<option key={p.name} value={p.name}>{p.name} — R$ {Number(p.price || 0).toFixed(2).replace(".", ",")}</option>))}
                        </select>
                        <button onClick={() => salvarEdicao({ addProduct: edProd })} disabled={!edProd || edBusy} className="w-full py-2 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold cursor-pointer disabled:opacity-50">Adicionar produto à comanda</button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/40 rounded-xl px-3 py-2">Edições fecham 1h antes do atendimento. Para mudanças de última hora, fale com a barbearia.</p>
                  )}
                </div>
              );
            })()}

            {/* Card do formulário */}
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 shadow-2xl">
              {/* Indicador visual de etapas */}
              <div className="flex items-center justify-between mb-6">
                {[
                  { n: 1, label: "Seus dados" },
                  { n: 3, label: "Horário" },
                ].map((s, idx) => (
                  <div key={s.n} className="flex items-center flex-1 last:flex-none">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border transition-all ${
                          step >= s.n
                            ? "bg-[#D4AF37] text-zinc-950 border-[#E5C158] shadow shadow-[#D4AF37]/30"
                            : "bg-zinc-800 text-zinc-500 border-zinc-700"
                        }`}
                      >
                        {s.n}
                      </span>
                      <span className={`text-xs font-medium hidden sm:inline ${step >= s.n ? "text-zinc-200" : "text-zinc-500"}`}>
                        {s.label}
                      </span>
                    </div>
                    {idx < 1 && (
                      <div className={`flex-1 h-0.5 mx-3 rounded ${step > s.n ? "bg-emerald-500/50" : "bg-zinc-800"}`} />
                    )}
                  </div>
                ))}
              </div>
              {/* ETAPA 1 */}
              {cliente && step === 1 && !meuAtivo && (
                <form onSubmit={handleStep1} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-zinc-300 mb-1.5">Nome completo *</label>
                    <input
                      required
                      pattern="[^0-9]*"
                      title="O nome deve conter apenas letras"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ\s'-]/g, ""))}
                      placeholder="Ex: Carlos Silva"
                      className="w-full bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/25 transition"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-zinc-300 mb-1.5">WhatsApp *</label>
                    <input
                      required
                      inputMode="tel"
                      maxLength={15}
                      pattern="\(\d{2}\) \d{5}-\d{4}"
                      title="Digite DDD + 9 dígitos: (00) 00000-0000"
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(maskPhone(e.target.value))}
                      placeholder="(11) 99999-9999"
                      className="w-full bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/25 transition"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] hover:from-[#C9A227] hover:via-[#E5C158] hover:to-[#F8DF8A] text-zinc-950 font-bold py-3.5 rounded-xl transition shadow-lg shadow-[#D4AF37]/20 cursor-pointer"
                  >
                    Continuar →
                  </button>
                </form>
              )}

              {/* ETAPA 3 */}
              {cliente && step === 3 && !meuAtivo && (
                <form onSubmit={handleBook} className="space-y-4">
                  <div className="text-xs text-zinc-400 bg-zinc-950/60 border border-zinc-800 rounded-xl px-4 py-2.5 flex flex-wrap justify-between gap-2">
                    <span>Cliente: <strong className="text-zinc-200">{clientName}</strong></span>
                    <span>Acesso: <strong className="text-[#E5C158]">{authMethod}</strong></span>
                  </div>

                  {authMethod === "E-mail" && (
                    <div>
                      <label className="block text-sm font-medium text-zinc-300 mb-1.5">Seu E-mail (para confirmação)</label>
                      <input
                        required
                        type="email"
                        value={clientEmail}
                        onChange={(e) => setClientEmail(e.target.value)}
                        placeholder="seu@email.com"
                        className="w-full bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-zinc-300 mb-1.5">Serviço</label>
                      <select
                        value={selectedService}
                        onChange={(e) => setSelectedService(e.target.value)}
                        className="w-full bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37]"
                      >
                        {services.map((s) => (
                          <option key={s.id} value={s.name}>{s.name} — R$ {s.price.toFixed(2)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-zinc-300 mb-1.5">Profissional</label>
                      <select
                        value={selectedBarber}
                        onChange={(e) => setSelectedBarber(e.target.value)}
                        className="w-full bg-zinc-950/70 border border-zinc-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#D4AF37]"
                      >
                        {barbers.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <label className="block text-sm font-medium text-zinc-300">Data e Horário</label>
                    <div className="flex flex-wrap items-center gap-3">
                      <MiniCalendarPicker
                        value={dateTime.split("T")[0] || new Date().toISOString().slice(0, 10)}
                        onChange={(d) => {
                          if (d < todayIso() || d > maxBookingIso()) {
                            setFeedback("A agenda online fica aberta apenas para hoje e os próximos 6 dias.");
                            return;
                          }
                          const t = dateTime.split("T")[1] || "10:00";
                          setDateTime(`${d}T${t}`);
                        }}
                      />
                      <span className="text-xs text-zinc-400">
                        Horário selecionado: <strong className="text-[#F3D066]">{dateTime.split("T")[1] || "escolha abaixo"}</strong>
                      </span>
                      <span className="text-xs text-zinc-500">Agenda aberta: {todayIso().split("-").reverse().join("/")} até {maxBookingIso().split("-").reverse().join("/")}</span>
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 pt-1">
                      {(() => {
                        const stPub = loadStore();
                        const bPub = stPub.barbers.find((x) => x.name === selectedBarber);
                        const lb = stPub.lunchBreaks?.[selectedBarber];
                        const selD = dateTime.split("T")[0] || new Date().toISOString().slice(0, 10);
                        const wd = new Date(selD + "T12:00:00").getDay();
                        const wdc = bPub?.workDays;
                        if (Array.isArray(wdc) && wdc.length > 0 && !wdc.includes(wd)) {
                          return (
                            <p className="col-span-full text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                              {selectedBarber} não atende {selD.split("-").reverse().join("/")} ({["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"][wd]}). Escolha outra data ou outro profissional.
                            </p>
                          );
                        }
                        return ALL_SLOTS.filter((h) => {
                          if (lb && lb.start && lb.end && h >= lb.start && h < lb.end) return false;
                          if (bPub?.workStart && bPub?.workEnd && (h < bPub.workStart || h >= bPub.workEnd)) return false;
                          return true;
                        }).map((h) => {
                        const d = dateTime.split("T")[0] || new Date().toISOString().slice(0, 10);
                        const selected = dateTime.split("T")[1] === h;
                        let blocked = false;
                        try {
                          const raw = typeof window !== "undefined" ? window.localStorage.getItem("barbearia_appointments_v1") : null;
                          const list = raw ? JSON.parse(raw) : [];
                          const toM = (t: string) => { const [hh, mm] = t.split(":").map(Number); return hh * 60 + mm; };
                          const slotM = toM(h);
                          blocked = list.some((it: { date?: string; barber?: string; status?: string; startTime?: string; duration?: number }) => {
                            if (it.date !== d || it.barber !== selectedBarber) return false;
                            if (it.status === "cancelado" || it.status === "nao_compareceu") return false;
                            const s = toM(it.startTime || "00:00");
                            const e = s + (it.duration || 30);
                            return slotM >= s && slotM < e;
                          });
                        } catch {}
                        return (
                          <button
                            key={h}
                            type="button"
                            disabled={blocked}
                            title={blocked ? "Horário bloqueado ou indisponível" : `Selecionar ${h}`}
                            onClick={() => setDateTime(`${d}T${h}`)}
                            className={`py-2 rounded-lg text-xs font-semibold border transition ${
                              blocked
                                ? "bg-zinc-900/50 text-zinc-600 border-zinc-900 line-through cursor-not-allowed"
                                : selected
                                ? "bg-[#D4AF37] text-zinc-950 border-[#F3D066] cursor-pointer"
                                : "bg-zinc-950/70 text-zinc-300 border-zinc-800 hover:border-[#D4AF37]/50 cursor-pointer"
                            }`}
                          >
                            {h}
                          </button>
                        );
                        });
                      })()}
                    </div>
                  </div>

                  <div className="flex gap-2.5 pt-1">
                    <button type="button" onClick={() => setStep(2)} className="px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm cursor-pointer">
                      Voltar
                    </button>
                    <button type="submit" className="flex-1 bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] hover:from-[#C9A227] hover:via-[#E5C158] hover:to-[#F8DF8A] text-zinc-950 font-bold py-3 rounded-xl transition shadow-lg shadow-[#D4AF37]/20 cursor-pointer">
                      Confirmar Agendamento
                    </button>
                  </div>
                </form>
              )}

              {feedback && (
                <div className="mt-5 p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-sm flex gap-2.5">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{feedback}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ABA SERVIÇOS */}
        {tab === "servicos" && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-extrabold">Nossos Serviços</h2>
              <p className="text-zinc-400 text-sm">Escolha um serviço para ir direto ao agendamento.</p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {services.map((s) => (
                <div key={s.id} className="group bg-zinc-900/90 border border-zinc-800 hover:border-[#D4AF37]/50 rounded-2xl p-5 flex flex-col justify-between transition-all hover:-translate-y-0.5">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/10 text-[#E5C158] flex items-center justify-center mb-3">
                      <Scissors className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-bold">{s.name}</h3>
                    <p className="text-zinc-400 text-sm mt-1 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" /> {s.duration} min
                    </p>
                  </div>
                  <div className="mt-5 pt-4 border-t border-zinc-800 flex items-center justify-between">
                    <span className="text-xl font-extrabold text-[#E5C158]">R$ {s.price.toFixed(2)}</span>
                    <button
                      onClick={() => { setSelectedService(s.name); setTab("agendar"); }}
                      className="bg-[#D4AF37] hover:bg-[#E5C158] text-zinc-950 text-xs font-bold px-3.5 py-2 rounded-lg transition cursor-pointer"
                    >
                      Agendar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ABA PRODUTOS */}
        {tab === "agendar" && (
          <div className="w-full max-w-xl mx-auto mt-5">
            <a
              href="/club"
              className="group relative block w-full overflow-hidden rounded-2xl border border-[#D4AF37]/70 bg-gradient-to-r from-[#1a1405] via-zinc-950 to-[#1a1405] px-5 py-5 text-center shadow-[0_0_28px_rgba(212,175,55,0.35)] hover:shadow-[0_0_40px_rgba(243,208,102,0.55)] ring-1 ring-[#F3D066]/30 transition duration-300"
            >
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-[#F3D066]/15 to-transparent animate-pulse" />
              <div className="relative space-y-1.5">
                <p className="text-[11px] uppercase tracking-[0.22em] text-[#F3D066] font-semibold">
                  Clube de Assinatura
                </p>
                <p className="text-base sm:text-lg font-extrabold bg-gradient-to-r from-[#B8860B] via-[#F3D066] to-[#D4AF37] bg-clip-text text-transparent">
                  👑 Faça parte do nosso Club de Assinatura
                </p>
                <p className="text-xs text-zinc-400">
                  Conheça os planos disponíveis e economize todo mês →
                </p>
              </div>
            </a>
          </div>)}
        {tab === "produtos" && (
          <div className="space-y-5">
            <div>
              <h2 className="text-2xl font-extrabold">Produtos & Estoque</h2>
              <p className="text-zinc-400 text-sm">Controle rápido de itens disponíveis para venda.</p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {products.map((p) => (
                <div key={p.id} className="bg-zinc-900/90 border border-zinc-800 hover:border-[#D4AF37]/50 rounded-2xl p-5 transition-all">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-lg font-bold">{p.name}</h3>
                    <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${p.stock <= 3 ? "bg-red-500/15 text-red-300 border-red-500/40" : "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"}`}>
                      {p.stock} un.
                    </span>
                  </div>
                  <div className="mt-5 pt-4 border-t border-zinc-800 flex items-center justify-between">
                    <span className="text-xl font-extrabold text-[#E5C158]">R$ {p.price.toFixed(2)}</span>
                    <button
                      onClick={() => setProducts(products.map((x) => x.id === p.id && x.stock > 0 ? { ...x, stock: x.stock - 1 } : x))}
                      className="bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold px-3.5 py-2 rounded-lg border border-zinc-700 cursor-pointer"
                    >
                      Dar baixa (-1)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ABA COLABORADOR */}
        {tab === "colaborador" && (
          <div className="space-y-5">
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-extrabold">Área do Colaborador</h2>
                <p className="text-zinc-400 text-sm">Acesso restrito à agenda e comissões do profissional.</p>
              </div>
              <select
                value={activeBarber}
                onChange={(e) => setActiveBarber(e.target.value)}
                className="bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-2 text-sm font-medium"
              >
                {barbers.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
                <p className="text-sm text-zinc-400 flex items-center gap-1.5"><DollarSign className="w-4 h-4 text-[#E5C158]" /> Comissão acumulada</p>
                <p className="text-3xl font-extrabold text-[#E5C158] mt-1">R$ {barberCommission.toFixed(2)}</p>
              </div>
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
                <p className="text-sm text-zinc-400 flex items-center gap-1.5"><Calendar className="w-4 h-4 text-sky-400" /> Agendamentos na agenda</p>
                <p className="text-3xl font-extrabold text-white mt-1">{barberAppointments.length}</p>
              </div>
            </div>

            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
              <h3 className="font-bold text-lg mb-3">Agenda de {activeBarber}</h3>
              {barberAppointments.length === 0 ? (
                <p className="text-zinc-400 text-sm">Nenhum agendamento para este profissional.</p>
              ) : (
                <ul className="space-y-2.5 text-sm">
                  {barberAppointments.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950/60 border border-zinc-800 px-4 py-3 rounded-xl">
                      <span><strong>{a.clientName}</strong> · {a.service} · {a.dateTime.replace("T", " ")}</span>
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${STATUS_STYLE[a.status]}`}>{a.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* ABA PAINEL ADMIN */}
        {tab === "admin" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
              <div>
                <h2 className="text-2xl font-extrabold">Painel Administrativo</h2>
                <p className="text-zinc-400 text-sm">Gerencie nome da barbearia, serviços, estoque e agendamentos.</p>
              </div>
              <button onClick={() => setEditingName(true)} className="flex items-center gap-2 bg-[#D4AF37] hover:bg-[#E5C158] text-zinc-950 font-bold px-4 py-2.5 rounded-xl text-sm cursor-pointer">
                <Edit3 className="w-4 h-4" /> Editar Nome da Plataforma
              </button>
            </div>

            {/* Resumo */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Agendamentos</p>
                <p className="text-2xl font-extrabold mt-1">{appointments.length}</p>
              </div>
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Faturamento concluído</p>
                <p className="text-2xl font-extrabold text-[#E5C158] mt-1">R$ {totalRevenue.toFixed(2)}</p>
              </div>
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Serviços ativos</p>
                <p className="text-2xl font-extrabold mt-1">{services.length}</p>
              </div>
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4">
                <p className="text-xs text-zinc-400">Produtos no catálogo</p>
                <p className="text-2xl font-extrabold mt-1">{products.length}</p>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
                <h3 className="font-bold text-lg mb-3 flex items-center gap-2"><Scissors className="w-5 h-5 text-[#D4AF37]" /> Serviços</h3>
                <div className="flex gap-2 mb-4">
                  <input value={newServiceName} onChange={(e) => setNewServiceName(e.target.value)} placeholder="Nome do serviço" className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm" />
                  <input value={newServicePrice} onChange={(e) => setNewServicePrice(e.target.value)} placeholder="Preço" type="number" className="w-24 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm" />
                  <button onClick={addService} className="bg-[#D4AF37] hover:bg-[#E5C158] text-zinc-950 px-3 py-2 rounded-lg font-bold text-sm cursor-pointer"><Plus className="w-4 h-4" /></button>
                </div>
                <ul className="space-y-2 text-sm">
                  {services.map((s) => (
                    <li key={s.id} className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800 px-3 py-2.5 rounded-xl">
                      <span>{s.name} — <strong className="text-[#E5C158]">R$ {s.price.toFixed(2)}</strong></span>
                      <button onClick={() => setServices(services.filter((x) => x.id !== s.id))} className="text-red-400 hover:text-red-300 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
                <h3 className="font-bold text-lg mb-3 flex items-center gap-2"><ShoppingBag className="w-5 h-5 text-[#D4AF37]" /> Produtos / Estoque</h3>
                <div className="flex gap-2 mb-4">
                  <input value={newProductName} onChange={(e) => setNewProductName(e.target.value)} placeholder="Nome" className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm" />
                  <input value={newProductPrice} onChange={(e) => setNewProductPrice(e.target.value)} placeholder="Preço" type="number" className="w-20 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm" />
                  <input value={newProductStock} onChange={(e) => setNewProductStock(e.target.value)} placeholder="Qtd" type="number" className="w-16 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm" />
                  <button onClick={addProduct} className="bg-[#D4AF37] hover:bg-[#E5C158] text-zinc-950 px-3 py-2 rounded-lg font-bold text-sm cursor-pointer"><Plus className="w-4 h-4" /></button>
                </div>
                <ul className="space-y-2 text-sm">
                  {products.map((p) => (
                    <li key={p.id} className="flex items-center justify-between bg-zinc-950/60 border border-zinc-800 px-3 py-2.5 rounded-xl">
                      <span>{p.name} — R$ {p.price.toFixed(2)} ({p.stock} un.)</span>
                      <button onClick={() => setProducts(products.filter((x) => x.id !== p.id))} className="text-red-400 hover:text-red-300 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
              <h3 className="font-bold text-lg mb-3 flex items-center gap-2"><Users className="w-5 h-5 text-[#D4AF37]" /> Agendamentos ({appointments.length})</h3>
              {appointments.length === 0 ? (
                <p className="text-zinc-400 text-sm">Nenhum agendamento ainda.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="py-2.5">Cliente</th>
                        <th className="py-2.5">Acesso</th>
                        <th className="py-2.5">WhatsApp</th>
                        <th className="py-2.5">Serviço</th>
                        <th className="py-2.5">Barbeiro</th>
                        <th className="py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {appointments.map((a) => (
                        <tr key={a.id} className="border-b border-zinc-800/50 hover:bg-zinc-800/30">
                          <td className="py-2.5 font-medium">{a.clientName}</td>
                          <td className="py-2.5 text-xs text-zinc-400">{a.authMethod}</td>
                          <td className="py-2.5">{a.whatsapp}</td>
                          <td className="py-2.5">{a.service}</td>
                          <td className="py-2.5">{a.barber}</td>
                          <td className="py-2.5">
                            <select
                              value={a.status}
                              onChange={(e) => setAppointments(appointments.map((x) => x.id === a.id ? { ...x, status: e.target.value as Appointment["status"] } : x))}
                              className={`border rounded-lg px-2.5 py-1 text-xs font-semibold bg-zinc-950 ${STATUS_STYLE[a.status]}`}
                            >
                              <option value="Pendente">Pendente</option>
                              <option value="Confirmado">Confirmado</option>
                              <option value="Concluído">Concluído</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
