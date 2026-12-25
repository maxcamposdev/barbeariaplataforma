"use client";
import MiniCalendarPicker from "@/components/MiniCalendarPicker";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, ChevronRight, Plus, Clock, Edit3, XCircle,
  CreditCard, CheckCircle2, AlertTriangle, Trash2
} from "lucide-react";
import { StoreData, PaymentMethod, PaymentSplit, CashMovement } from "@/lib/store";

export type TimelineStatus =
  | "agendado"
  | "confirmado"
  | "em_andamento"
  | "aguardando_pagamento"
  | "pago"
  | "cancelado";

export type TimelineEvent = {
  id: number;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  duration: number; // minutos
  clientName: string;
  barber: string;
  service: string;
  servicePrice: number;
  status: TimelineStatus;
  notes?: string;
  cancelReason?: string;
  extraServices?: { name: string; price: number }[];
  products: { name: string; price: number; qty: number }[];
  discount: number;
  paidAmount?: number;
};

const START_HOUR = 8;
const END_HOUR = 20;
const SLOT_MIN = 15;
const PX_PER_SLOT = 18; // 72px por hora
const TOTAL_SLOTS = ((END_HOUR - START_HOUR) * 60) / SLOT_MIN;
const TOTAL_HEIGHT = TOTAL_SLOTS * PX_PER_SLOT;

const STATUS_STYLE: Record<TimelineStatus, { label: string; card: string; badge: string }> = {
  agendado: {
    label: "Agendado",
    card: "bg-zinc-900 border-l-4 border-[#D4AF37] text-zinc-100",
    badge: "bg-[#D4AF37]/20 text-[#F3D066]",
  },
  confirmado: {
    label: "Confirmado",
    card: "bg-sky-950/70 border-l-4 border-sky-400 text-zinc-100",
    badge: "bg-sky-500/20 text-sky-300",
  },
  em_andamento: {
    label: "Em andamento",
    card: "bg-amber-950/70 border-l-4 border-[#F3D066] text-zinc-100",
    badge: "bg-[#F3D066] text-zinc-950",
  },
  aguardando_pagamento: {
    label: "Aguard. pagto",
    card: "bg-orange-950/70 border-l-4 border-orange-400 text-zinc-100",
    badge: "bg-orange-500/20 text-orange-300",
  },
  pago: {
    label: "Concluído e Pago",
    card: "bg-emerald-950/70 border-l-4 border-emerald-400 text-zinc-100",
    badge: "bg-emerald-500/20 text-emerald-300",
  },
  cancelado: {
    label: "Cancelado",
    card: "bg-red-950/40 border-l-4 border-red-500 text-zinc-400 line-through",
    badge: "bg-red-500/20 text-red-300",
  },
};

const STORAGE_KEY = "barbearia_timeline_events_v2";

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function loadEvents(): TimelineEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function DailyTimelineModule({
  store,
  update,
}: {
  store: StoreData;
  update: (next: StoreData) => void;
}) {
  const [events, setEvents] = useState<TimelineEvent[]>(() => loadEvents());
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [nowMin, setNowMin] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modais
  const [activeEventId, setActiveEventId] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);

  // Form Novo / Editar
  const [formClient, setFormClient] = useState("");
  const [formBarber, setFormBarber] = useState(store.barbers[0]?.name ?? "João");
  const [formService, setFormService] = useState(store.services[0]?.name ?? "Corte Masculino");
  const [formDate, setFormDate] = useState(selectedDate);
  const [formTime, setFormTime] = useState("10:00");
  const [formDuration, setFormDuration] = useState("30");
  const [formNotes, setFormNotes] = useState("");

  // Checkout
  const [extraProdId, setExtraProdId] = useState(String(store.products[0]?.id ?? ""));
  const [extraSvcName, setExtraSvcName] = useState(store.services[0]?.name ?? "");
  const [discount, setDiscount] = useState("0");
  const [splits, setSplits] = useState<PaymentSplit[]>([{ method: "dinheiro", amount: 0 }]);

  useEffect(() => {
    const t = setInterval(() => {
      const d = new Date();
      setNowMin(d.getHours() * 60 + d.getMinutes());
    }, 30000);
    return () => clearInterval(t);
  }, []);

  function persist(next: TimelineEvent[]) {
    setEvents(next);
    if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  function shiftDate(days: number) {
    const d = new Date(selectedDate + "T12:00:00");
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().slice(0, 10));
  }

  const dayEvents = useMemo(
    () => events.filter((e) => e.date === selectedDate && e.status !== "cancelado"),
    [events, selectedDate]
  );

  const activeEvent = events.find((e) => e.id === activeEventId) ?? null;
  const openSession = store.cashSessions.find((s) => s.status === "aberto");

  function openNewModal(defaultBarber?: string, defaultTime?: string) {
    setFormClient("");
    setFormBarber(defaultBarber ?? store.barbers[0]?.name ?? "João");
    const svc = store.services[0];
    setFormService(svc?.name ?? "Corte Masculino");
    setFormDate(selectedDate);
    setFormTime(defaultTime ?? "10:00");
    setFormDuration(String(svc?.duration ?? 30));
    setFormNotes("");
    setEditing(false);
    setShowNew(true);
  }

  function openEditModal(ev: TimelineEvent) {
    setFormClient(ev.clientName);
    setFormBarber(ev.barber);
    setFormService(ev.service);
    setFormDate(ev.date);
    setFormTime(ev.startTime);
    setFormDuration(String(ev.duration));
    setFormNotes(ev.notes ?? "");
    setEditing(true);
    setShowNew(true);
  }

  function saveEvent() {
    if (!formClient.trim()) return;
    const svc = store.services.find((s) => s.name === formService);
    if (editing && activeEvent) {
      persist(
        events.map((e) =>
          e.id === activeEvent.id
            ? {
                ...e,
                clientName: formClient.trim(),
                barber: formBarber,
                service: formService,
                servicePrice: svc?.price ?? e.servicePrice,
                date: formDate,
                startTime: formTime,
                duration: Number(formDuration || 30),
                notes: formNotes.trim() || undefined,
              }
            : e
        )
      );
      setMsg({ type: "ok", text: "Agendamento atualizado na linha do tempo." });
    } else {
      const ev: TimelineEvent = {
        id: Date.now(),
        date: formDate,
        startTime: formTime,
        duration: Number(formDuration || svc?.duration || 30),
        clientName: formClient.trim(),
        barber: formBarber,
        service: formService,
        servicePrice: svc?.price ?? 45,
        status: "agendado",
        notes: formNotes.trim() || undefined,
        products: [],
        discount: 0,
      };
      persist([...events, ev]);
      setSelectedDate(formDate);
      setMsg({ type: "ok", text: `Agendamento de ${ev.clientName} criado às ${ev.startTime}.` });
    }
    setShowNew(false);
    setActiveEventId(null);
  }

  function confirmCancel() {
    if (!activeEvent) return;
    persist(
      events.map((e) =>
        e.id === activeEvent.id
          ? { ...e, status: "cancelado", cancelReason: cancelReason.trim() || "Cancelado pelo admin" }
          : e
      )
    );
    setCanceling(false);
    setCancelReason("");
    setActiveEventId(null);
    setMsg({ type: "ok", text: "Agendamento cancelado. O horário voltou a ficar disponível." });
  }

  function openCheckoutModal(ev: TimelineEvent) {
    const prodT = ev.products.reduce((s, p) => s + p.price * p.qty, 0);
    const svcT = (ev.extraServices ?? []).reduce((s, x) => s + x.price, 0);
    const total = Math.max(0, ev.servicePrice + svcT + prodT - ev.discount);
    setDiscount(String(ev.discount || 0));
    setSplits([{ method: "dinheiro", amount: total }]);
    setShowCheckout(true);
  }

  function addServiceToEvent() {
    if (!activeEvent) return;
    const svc = store.services.find((x) => x.name === extraSvcName);
    if (!svc) return;
    persist(
      events.map((e) =>
        e.id === activeEvent.id
          ? { ...e, extraServices: [...(e.extraServices ?? []), { name: svc.name, price: svc.price }] }
          : e
      )
    );
  }

  function addProductToEvent() {
    if (!activeEvent) return;
    const prod = store.products.find((p) => String(p.id) === extraProdId);
    if (!prod) return;
    persist(
      events.map((e) =>
        e.id === activeEvent.id
          ? { ...e, products: [...e.products, { name: prod.name, price: prod.price, qty: 1 }] }
          : e
      )
    );
  }

  function confirmPayment() {
    if (!activeEvent) return;
    if (!openSession) {
      setMsg({ type: "err", text: "Abra o caixa antes de confirmar o pagamento." });
      return;
    }
    const valid = splits.filter((s) => Number(s.amount) > 0).map((s) => ({ ...s, amount: Number(s.amount) }));
    const paid = valid.reduce((s, p) => s + p.amount, 0);
    const prodT = activeEvent.products.reduce((s, p) => s + p.price * p.qty, 0);
    const svcT = (activeEvent.extraServices ?? []).reduce((s, x) => s + x.price, 0);
    const total = Math.max(0, activeEvent.servicePrice + svcT + prodT - Number(discount || 0));

    if (paid <= 0 || Math.abs(paid - total) > 0.01) {
      setMsg({ type: "err", text: `Soma dos pagamentos (R$ ${paid.toFixed(2)}) diferente do total (R$ ${total.toFixed(2)}).` });
      return;
    }

    const now = new Date();
    const mov: CashMovement = {
      id: Date.now(),
      sessionId: openSession.id,
      type: "entrada",
      origin: "servico",
      description: `${activeEvent.service}${activeEvent.products.length ? ` + ${activeEvent.products.map((p) => p.name).join(", ")}` : ""} (${activeEvent.clientName})`,
      amount: paid,
      payments: valid,
      referenceId: `AG-${activeEvent.id}`,
      performedBy: activeEvent.barber,
      recordedBy: "Caixa",
      date: now.toLocaleDateString("pt-BR"),
      time: now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    };

    update({ ...store, cashMovements: [mov, ...store.cashMovements] });
    persist(
      events.map((e) =>
        e.id === activeEvent.id ? { ...e, discount: Number(discount || 0), paidAmount: paid, status: "pago" } : e
      )
    );
    setShowCheckout(false);
    setActiveEventId(null);
    setMsg({ type: "ok", text: `Pagamento de R$ ${paid.toFixed(2)} confirmado e lançado no caixa!` });
  }

  const dynStartHour = useMemo(() => {
    const earliest = dayEvents.reduce((min, e) => Math.min(min, Math.floor(toMinutes(e.startTime) / 60)), START_HOUR);
    return Math.max(6, Math.min(START_HOUR, earliest));
  }, [dayEvents]);
  const dynEndHour = useMemo(() => {
    const latest = dayEvents.reduce((max, e) => Math.max(max, Math.ceil((toMinutes(e.startTime) + e.duration) / 60)), END_HOUR);
    return Math.min(24, Math.max(END_HOUR, latest));
  }, [dayEvents]);
  const dynTotalSlots = ((dynEndHour - dynStartHour) * 60) / SLOT_MIN;
  const dynTotalHeight = dynTotalSlots * PX_PER_SLOT;
  const nowTopPx = ((nowMin - dynStartHour * 60) / SLOT_MIN) * PX_PER_SLOT;
  const showNowLine = selectedDate === todayISO() && nowMin >= dynStartHour * 60 && nowMin <= dynEndHour * 60;
  const checkoutTotal = activeEvent
    ? Math.max(0, activeEvent.servicePrice + (activeEvent.extraServices ?? []).reduce((s, x) => s + x.price, 0) + activeEvent.products.reduce((s, p) => s + p.price * p.qty, 0) - Number(discount || 0))
    : 0;

  return (
    <div className="space-y-4">
      {/* Barra superior */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => shiftDate(-1)} className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
          <MiniCalendarPicker value={selectedDate} onChange={setSelectedDate} />
          <button onClick={() => shiftDate(1)} className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
        </div>

        <button
          onClick={() => openNewModal()}
          className="bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Novo Agendamento
        </button>
      </div>

      {msg && (
        <div className={`px-4 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${msg.type === "ok" ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300" : "bg-red-500/10 border-red-500/40 text-red-300"}`}>
          {msg.type === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Grade da Agenda Diária */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl overflow-x-auto">
        <div className="min-w-[680px]">
          {/* Cabeçalho com fotos e nomes dos barbeiros */}
          <div className="flex border-b border-zinc-800 bg-black sticky top-0 z-10">
            <div className="w-16 shrink-0 border-r border-zinc-800" />
            {store.barbers.map((b) => (
              <div key={b.id} className="flex-1 py-3 px-2 flex flex-col items-center border-r border-zinc-800 last:border-r-0">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#B8860B] to-[#F3D066] text-zinc-950 font-extrabold text-sm flex items-center justify-center shadow">
                  {b.name.slice(0, 2).toUpperCase()}
                </div>
                <span className="text-xs font-bold text-zinc-100 mt-1.5">{b.name}</span>
              </div>
            ))}
          </div>

          {/* Corpo com horários e colunas */}
          <div className="relative flex" style={{ height: dynTotalHeight }}>
            {/* Coluna de horários */}
            <div className="w-16 shrink-0 border-r border-zinc-800 relative">
              {Array.from({ length: dynTotalSlots }).map((_, i) => {
                const totalM = dynStartHour * 60 + i * SLOT_MIN;
                const h = Math.floor(totalM / 60);
                const m = totalM % 60;
                const isHour = m === 0;
                return (
                  <div
                    key={i}
                    style={{ height: PX_PER_SLOT }}
                    className={`pr-2 text-right leading-none flex items-start justify-end ${isHour ? "text-[11px] font-bold text-zinc-300" : "text-[9px] text-zinc-600"}`}
                  >
                    {String(h).padStart(2, "0")}:{String(m).padStart(2, "0")}
                  </div>
                );
              })}
            </div>

            {/* Colunas dos barbeiros */}
            {store.barbers.map((b) => {
              const colEvents = dayEvents.filter((e) => e.barber === b.name);
              return (
                <div key={b.id} className="flex-1 relative border-r border-zinc-800/80 last:border-r-0">
                  {Array.from({ length: dynTotalSlots }).map((_, i) => {
                    const totalM = dynStartHour * 60 + i * SLOT_MIN;
                    const slotTime = `${String(Math.floor(totalM / 60)).padStart(2, "0")}:${String(totalM % 60).padStart(2, "0")}`;
                    return (
                      <button
                        key={i}
                        type="button"
                        title={`Agendar com ${b.name} às ${slotTime}`}
                        onClick={() => openNewModal(b.name, slotTime)}
                        style={{ height: PX_PER_SLOT }}
                        className={`w-full block text-left border-b hover:bg-[#D4AF37]/10 transition cursor-pointer ${i % 4 === 0 ? "border-zinc-800" : "border-zinc-900"}`}
                      />
                    );
                  })}

                  {colEvents.map((ev) => {
                    const startM = toMinutes(ev.startTime);
                    const top = ((startM - dynStartHour * 60) / SLOT_MIN) * PX_PER_SLOT;
                    const height = Math.max(PX_PER_SLOT * 2, (ev.duration / SLOT_MIN) * PX_PER_SLOT);
                    const st = STATUS_STYLE[ev.status];
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => { setActiveEventId(ev.id); setCanceling(false); }}
                        style={{ top: top + 1, height: height - 2 }}
                        className={`absolute left-1 right-1 rounded-xl px-2.5 py-1.5 text-left overflow-hidden shadow-md hover:brightness-110 transition cursor-pointer ${st.card}`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-xs font-bold truncate">{ev.service}</span>
                          <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded-full ${st.badge}`}>{st.label}</span>
                        </div>
                        <p className="text-[10px] text-zinc-300 flex items-center gap-1 mt-0.5">
                          <Clock className="w-2.5 h-2.5" /> {ev.startTime} ({ev.duration} min)
                        </p>
                        <p className="text-[11px] font-medium truncate">{ev.clientName}</p>
                      </button>
                    );
                  })}
                </div>
              );
            })}

            {/* Linha horizontal de tempo real */}
            {showNowLine && (
              <div
                style={{ top: nowTopPx }}
                className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
              >
                <div className="w-2.5 h-2.5 rounded-full bg-red-500 -ml-1 shadow shadow-red-500/60" />
                <div className="flex-1 h-[2px] bg-red-500 shadow shadow-red-500/50" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Menu de ações ao clicar no agendamento */}
      {activeEvent && !showNew && !showCheckout && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-5 max-w-sm w-full space-y-4">
            <div>
              <h4 className="font-bold text-lg text-[#E5C158]">Comanda — {activeEvent.clientName}</h4>
              <p className="text-xs text-zinc-300">{activeEvent.service} · {activeEvent.barber} · {activeEvent.startTime} ({activeEvent.duration} min)</p>
              <div className="mt-2 text-xs bg-zinc-950/70 border border-zinc-800 rounded-xl p-2.5 space-y-1">
                <p className="flex justify-between"><span>{activeEvent.service}</span><span>R$ {activeEvent.servicePrice.toFixed(2)}</span></p>
              {(activeEvent.extraServices ?? []).map((x, i) => (
                <p key={`es-${i}`} className="flex justify-between text-[#F3D066]"><span>+ {x.name}</span><span>R$ {x.price.toFixed(2)}</span></p>
              ))}
                {(activeEvent.extraServices ?? []).map((x, i) => (
                  <p key={`s-${i}`} className="flex justify-between text-[#F3D066]"><span>+ {x.name}</span><span>R$ {x.price.toFixed(2)}</span></p>
                ))}
                {activeEvent.products.map((pr, i) => (
                  <p key={`p-${i}`} className="flex justify-between text-emerald-300"><span>+ {pr.qty}x {pr.name}</span><span>R$ {(pr.price * pr.qty).toFixed(2)}</span></p>
                ))}
              </div>
              <div className="mt-2 space-y-1.5">
                <div className="flex gap-1.5">
                  <select value={extraSvcName} onChange={(e) => setExtraSvcName(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-[11px]">
                    {store.services.map((sv) => <option key={sv.id} value={sv.name}>{sv.name} (R$ {sv.price.toFixed(2)})</option>)}
                  </select>
                  <button type="button" onClick={addServiceToEvent} className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37]/20 text-[#F3D066] border border-[#D4AF37]/40 text-[11px] font-semibold cursor-pointer">+ Serviço</button>
                </div>
                <div className="flex gap-1.5">
                  <select value={extraProdId} onChange={(e) => setExtraProdId(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-[11px]">
                    {store.products.map((pr) => <option key={pr.id} value={pr.id}>{pr.name} (R$ {pr.price.toFixed(2)})</option>)}
                  </select>
                  <button type="button" onClick={addProductToEvent} className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-[11px] font-semibold cursor-pointer">+ Produto</button>
                </div>
              </div>
            </div>

            {!canceling ? (
              <div className="space-y-2">
                <button onClick={() => openEditModal(activeEvent)} className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer">
                  <Edit3 className="w-4 h-4 text-[#E5C158]" /> Editar agendamento
                </button>
                <button onClick={() => openCheckoutModal(activeEvent)} className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer">
                  <CreditCard className="w-4 h-4" /> Fechar atendimento / Pagar
                </button>
                <button onClick={() => setCanceling(true)} className="w-full py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer">
                  <XCircle className="w-4 h-4" /> Cancelar agendamento
                </button>
                <button onClick={() => setActiveEventId(null)} className="w-full py-2 text-xs text-zinc-400 hover:text-white cursor-pointer">Fechar</button>
              </div>
            ) : (
              <div className="space-y-3">
                <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Motivo do cancelamento" className="w-full bg-zinc-950 border border-red-500/40 rounded-xl px-3 py-2 text-xs" />
                <div className="flex gap-2">
                  <button onClick={() => setCanceling(false)} className="px-4 py-2 rounded-xl bg-zinc-800 text-xs cursor-pointer">Voltar</button>
                  <button onClick={confirmCancel} className="flex-1 py-2 rounded-xl bg-red-500 text-zinc-950 text-xs font-bold cursor-pointer">Confirmar cancelamento</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Novo / Editar */}
      {showNew && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-6 max-w-md w-full space-y-3">
            <h4 className="font-bold text-lg text-[#E5C158]">{editing ? "Editar Agendamento" : "Novo Agendamento"}</h4>
            <div className="relative">
              <input value={formClient} onChange={(e) => setFormClient(e.target.value)} placeholder="Digite nome, CPF, telefone ou WhatsApp" className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
              {formClient.trim().length >= 2 && (() => {
                const q = formClient.trim().toLowerCase();
                const qDigits = q.replace(/\D/g, "");
                const matches = (store.clients as Array<typeof store.clients[number] & { cpf?: string; phone?: string }>).filter((c) => {
                  const byName = c.name.toLowerCase().includes(q);
                  const byWa = qDigits.length >= 2 && c.whatsapp.replace(/\D/g, "").includes(qDigits);
                  const byPhone = qDigits.length >= 2 && (c.phone ?? "").replace(/\D/g, "").includes(qDigits);
                  const byCpf = qDigits.length >= 2 && (c.cpf ?? "").replace(/\D/g, "").includes(qDigits);
                  return byName || byWa || byPhone || byCpf;
                }).slice(0, 5);
                if (matches.length === 0) return null;
                return (
                  <div className="absolute left-0 right-0 mt-1 z-50 bg-black border border-[#D4AF37]/40 rounded-xl shadow-2xl overflow-hidden">
                    {matches.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setFormClient(c.name)}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-zinc-900 border-b border-zinc-800/70 last:border-b-0 cursor-pointer"
                      >
                        <p className="font-bold text-[#F3D066]">{c.name}</p>
                        <p className="text-[10px] text-zinc-400">{c.whatsapp}{c.cpf ? ` · CPF: ${c.cpf}` : ""}</p>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={formBarber} onChange={(e) => setFormBarber(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs">
                {store.barbers.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
              </select>
              <select value={formService} onChange={(e) => setFormService(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs">
                {store.services.map((s) => <option key={s.id} value={s.name}>{s.name} (R$ {s.price.toFixed(2)})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs" />
              <input type="time" value={formTime} onChange={(e) => setFormTime(e.target.value)} className="bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs" />
              <input type="number" min="15" step="15" value={formDuration} onChange={(e) => setFormDuration(e.target.value)} placeholder="min" className="bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs" />
            </div>
            <input value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder="Observações (opcional)" className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" />
            <div className="flex gap-2 pt-2">
              <button onClick={() => setShowNew(false)} className="px-4 py-2.5 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
              <button onClick={saveEvent} className="flex-1 bg-[#D4AF37] text-zinc-950 font-bold py-2.5 rounded-xl text-sm cursor-pointer">Salvar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Fechar Atendimento / Cobrança */}
      {showCheckout && activeEvent && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-6 max-w-md w-full space-y-3">
            <h4 className="font-bold text-lg text-[#E5C158]">Fechar Atendimento — {activeEvent.clientName}</h4>
            <div className="text-xs space-y-1 bg-zinc-950/70 p-3 rounded-xl border border-zinc-800">
              <p className="flex justify-between"><span>{activeEvent.service}</span><span>R$ {activeEvent.servicePrice.toFixed(2)}</span></p>
              {activeEvent.products.map((p, i) => (
                <p key={i} className="flex justify-between text-zinc-300"><span>{p.qty}x {p.name}</span><span>R$ {(p.price * p.qty).toFixed(2)}</span></p>
              ))}
            </div>
            <div className="flex gap-2">
              <select value={extraProdId} onChange={(e) => setExtraProdId(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs">
                {store.products.map((p) => <option key={p.id} value={p.id}>{p.name} (R$ {p.price.toFixed(2)})</option>)}
              </select>
              <button onClick={addProductToEvent} className="px-3 py-2 rounded-xl bg-zinc-800 text-xs font-semibold cursor-pointer">+ Produto</button>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Desconto (R$)</span>
              <input value={discount} onChange={(e) => setDiscount(e.target.value)} type="number" min="0" className="w-24 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-right" />
            </div>
            <div className="flex justify-between font-extrabold text-base border-t border-zinc-800 pt-2">
              <span>Total</span>
              <span className="text-[#E5C158]">R$ {checkoutTotal.toFixed(2)}</span>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-zinc-400">Pagamento</span>
                <button type="button" onClick={() => setSplits([...splits, { method: "pix", amount: 0 }])} className="text-[#E5C158] cursor-pointer">+ Dividir</button>
              </div>
              {splits.map((sp, i) => (
                <div key={i} className="flex gap-2">
                  <select value={sp.method} onChange={(e) => setSplits(splits.map((x, idx) => idx === i ? { ...x, method: e.target.value as PaymentMethod } : x))} className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs">
                    <option value="dinheiro">Dinheiro</option>
                    <option value="pix">PIX</option>
                    <option value="debito">Débito</option>
                    <option value="credito">Crédito</option>
                    <option value="outro">Outro</option>
                  </select>
                  <input value={sp.amount || ""} onChange={(e) => setSplits(splits.map((x, idx) => idx === i ? { ...x, amount: Number(e.target.value) } : x))} type="number" step="0.01" className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs" />
                  {splits.length > 1 && <button onClick={() => setSplits(splits.filter((_, idx) => idx !== i))} className="text-red-400 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setShowCheckout(false)} className="px-4 py-2.5 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
              <button onClick={confirmPayment} className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold py-2.5 rounded-xl text-sm cursor-pointer">Confirmar Pagamento</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
