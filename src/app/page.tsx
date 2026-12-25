"use client";
import { createClient } from "@/lib/supabase/client";
import { replaceSchedule } from "@/lib/supabase/sync";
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
  const [waCodeSent, setWaCodeSent] = useState(false);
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

  function handleStep1(e: React.FormEvent) {
    e.preventDefault();
    if (!clientName.trim() || !whatsapp.trim()) return;
    setFeedback("");
    setWaCodeSent(false);
    setWaCode("");
    setStep(2);
  }

  function handleSendWaCode() {
    setWaCodeSent(true);
    fetch("http://localhost:4000/whatsapp/send-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ whatsapp }),
    }).catch(() => {});
  }

  function handleConfirmWaCode(e: React.FormEvent) {
    e.preventDefault();
    if (!waCode.trim()) return;
    setAuthMethod("WhatsApp (Código)");
    setStep(3);
  }

  function chooseAuth(method: string) {
    setAuthMethod(method);
    setStep(3);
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
      });
      window.localStorage.setItem("barbearia_appointments_v1", JSON.stringify(list));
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

            {/* Card do formulário */}
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 shadow-2xl">
              {/* Indicador visual de etapas */}
              <div className="flex items-center justify-between mb-6">
                {[
                  { n: 1, label: "Seus dados" },
                  { n: 2, label: "Confirmação" },
                  { n: 3, label: "Horário" },
                ].map((s, idx) => (
                  <div key={s.n} className="flex items-center flex-1 last:flex-none">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border transition-all ${
                          step === s.n
                            ? "bg-[#D4AF37] text-zinc-950 border-[#E5C158] shadow shadow-[#D4AF37]/30"
                            : step > s.n
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/50"
                            : "bg-zinc-800 text-zinc-500 border-zinc-700"
                        }`}
                      >
                        {step > s.n ? "✓" : s.n}
                      </span>
                      <span className={`text-xs font-medium hidden sm:inline ${step >= s.n ? "text-zinc-200" : "text-zinc-500"}`}>
                        {s.label}
                      </span>
                    </div>
                    {idx < 2 && (
                      <div className={`flex-1 h-0.5 mx-3 rounded ${step > s.n ? "bg-emerald-500/50" : "bg-zinc-800"}`} />
                    )}
                  </div>
                ))}
              </div>

              {/* ETAPA 1 */}
              {step === 1 && (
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

              {/* ETAPA 2 */}
              {step === 2 && (
                <div className="space-y-5">
                  <div className="p-5 rounded-xl bg-zinc-950/60 border border-zinc-800 space-y-4">
                    <div>
                      <h3 className="text-lg font-bold">Confirme seu WhatsApp</h3>
                      <p className="text-zinc-400 text-sm mt-0.5">
                        Enviaremos um código de confirmação para <strong className="text-zinc-200">{whatsapp}</strong>.
                      </p>
                    </div>

                    {!waCodeSent ? (
                      <button
                        type="button"
                        onClick={handleSendWaCode}
                        className="w-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold py-3.5 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer"
                      >
                        <MessageCircle className="w-5 h-5" /> Enviar código para WhatsApp
                      </button>
                    ) : (
                      <form onSubmit={handleConfirmWaCode} className="space-y-3">
                        <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                          Modo teste (sem API ainda): digite qualquer código, ex.: <strong>123456</strong>.
                        </p>
                        <input
                          required
                          value={waCode}
                          onChange={(e) => setWaCode(e.target.value)}
                          placeholder="Digite o código recebido"
                          className="w-full bg-zinc-900 border border-emerald-500/60 rounded-xl px-4 py-3 text-center tracking-widest text-base font-bold focus:outline-none focus:border-emerald-400"
                        />
                        <button
                          type="submit"
                          className="w-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold py-3 rounded-xl transition cursor-pointer"
                        >
                          Confirmar código
                        </button>
                      </form>
                    )}

                    <div className="pt-4 border-t border-zinc-800">
                      <p className="text-xs text-zinc-400 text-center mb-3">Ou cadastre-se com:</p>
                      <div className="flex items-center justify-center gap-5">
                        <button
                          type="button"
                          title="Cadastrar com Google"
                          aria-label="Cadastrar com Google"
                          onClick={() => chooseAuth("Google")}
                          className="w-12 h-12 rounded-full bg-white hover:scale-105 flex items-center justify-center transition cursor-pointer shadow-md"
                        >
                          <svg viewBox="0 0 24 24" className="w-6 h-6">
                            <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.83z" />
                            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
                            <path fill="#FBBC05" d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4.01-3.1z" />
                            <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4.01 3.1c.94-2.84 3.59-4.95 6.71-4.95z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          title="Cadastrar com Apple"
                          aria-label="Cadastrar com Apple"
                          onClick={() => chooseAuth("Apple")}
                          className="w-12 h-12 rounded-full bg-black border border-zinc-600 hover:scale-105 text-white flex items-center justify-center transition cursor-pointer shadow-md"
                        >
                          <svg viewBox="0 0 24 24" className="w-6 h-6 fill-current">
                            <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          title="Cadastrar com E-mail"
                          aria-label="Cadastrar com E-mail"
                          onClick={() => chooseAuth("E-mail")}
                          className="w-12 h-12 rounded-full bg-[#D4AF37] hover:scale-105 text-zinc-950 flex items-center justify-center transition cursor-pointer shadow-md"
                        >
                          <Mail className="w-6 h-6" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <button type="button" onClick={() => setStep(1)} className="text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer">
                      ← Voltar
                    </button>
                    <button type="button" onClick={() => chooseAuth("Sem cadastro")} className="text-[11px] text-zinc-500 hover:text-zinc-300 underline cursor-pointer">
                      seguir sem cadastro
                    </button>
                  </div>
                </div>
              )}

              {/* ETAPA 3 */}
              {step === 3 && (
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
                      <span className="text-xs text-zinc-500">Agenda aberta: {todayIso()} até {maxBookingIso()}</span>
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
