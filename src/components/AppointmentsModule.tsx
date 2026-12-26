"use client";
import { createClient } from "@/lib/supabase/client";
import MiniCalendarPicker from "@/components/MiniCalendarPicker";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, ChevronRight, Plus, Clock, Edit3, XCircle,
  Play, CreditCard, UserX, CheckCircle2, AlertTriangle, Trash2, BarChart3, Lock
} from "lucide-react";
import { StoreData, PaymentMethod, PaymentSplit, CashMovement } from "@/lib/store";
import { readSchedule, replaceSchedule, subscribeSchedule } from "@/lib/supabase/sync";

export type ApptStatus =
  | "agendado"
  | "confirmado"
  | "em_andamento"
  | "aguardando_pagamento"
  | "pago"
  | "cancelado"
  | "nao_compareceu";

export type ScheduleItem = {
  id: number;
  kind: "agendamento" | "bloqueio";
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  duration: number; // min
  clientName: string;
  barber: string;
  services: { name: string; price: number; duration: number }[];
  products: { name: string; price: number; qty: number }[];
  discount: number;
  status: ApptStatus;
  notes?: string;
  cancelReason?: string;
  paidAmount?: number;
};

const START_HOUR = 8;
const END_HOUR = 20;
const SLOT_MIN = 15;
const PX_PER_SLOT = 18;
const TOTAL_SLOTS = ((END_HOUR - START_HOUR) * 60) / SLOT_MIN;
const TOTAL_HEIGHT = TOTAL_SLOTS * PX_PER_SLOT;

const STATUS_META: Record<string, { label: string; card: string; badge: string }> = {
  Pendente: { label: "Agendado", card: "bg-[#0A1E33]/90 border-l-4 border-[#00E5FF] text-[#9AEAFF]", badge: "bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40" },
  agendado: { label: "Agendado", card: "bg-[#0A1E33]/90 border-l-4 border-[#00E5FF] text-[#9AEAFF]", badge: "bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40" },
  Confirmado: { label: "Confirmado", card: "bg-[#06251A]/90 border-l-4 border-[#00FF9C] text-[#9FFFCB]", badge: "bg-[#00FF9C]/15 text-[#00FF9C] border border-[#00FF9C]/40" },
  confirmado: { label: "Confirmado", card: "bg-[#06251A]/90 border-l-4 border-[#00FF9C] text-[#9FFFCB]", badge: "bg-[#00FF9C]/15 text-[#00FF9C] border border-[#00FF9C]/40" },
  em_andamento: { label: "Em atendimento", card: "bg-[#06251A]/90 border-l-4 border-[#00FF9C] text-[#9FFFCB]", badge: "bg-[#00FF9C]/20 text-[#00FF9C] border border-[#00FF9C]/50" },
  aguardando_pagamento: { label: "Aguardando caixa", card: "bg-[#06251A]/90 border-l-4 border-[#00FF9C] text-[#9FFFCB]", badge: "bg-[#00FF9C]/20 text-[#00FF9C] border border-[#00FF9C]/50" },
  pago: { label: "Finalizado", card: "bg-[#06251A]/90 border-l-4 border-[#00FF9C] text-[#9FFFCB]", badge: "bg-[#00FF9C]/25 text-[#00FF9C] border border-[#00FF9C]/60" },
  "Concluído": { label: "Finalizado", card: "bg-[#06251A]/90 border-l-4 border-[#00FF9C] text-[#9FFFCB]", badge: "bg-[#00FF9C]/25 text-[#00FF9C] border border-[#00FF9C]/60" },
  nao_compareceu: { label: "Cliente faltou", card: "bg-[#2A1606]/90 border-l-4 border-[#FF9E00] text-[#FFC96B]", badge: "bg-[#FF9E00]/15 text-[#FF9E00] border border-[#FF9E00]/40" },
  cancelado: { label: "Cancelado", card: "bg-zinc-800/80 border-l-4 border-zinc-500 text-zinc-400", badge: "bg-zinc-500/20 text-zinc-400 border border-zinc-500/40" },
};

const STORAGE_KEY = "barbearia_appointments_v1";

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}
function toMin(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
function addMin(hhmm: string, mins: number) {
  const t = toMin(hhmm) + mins;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
function loadItems(): ScheduleItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function AppointmentsModule({
  store,
  update,
}: {
  store: StoreData;
  update: (next: StoreData) => void;
}) {
  const [items, setItems] = useState<ScheduleItem[]>(() => loadItems());
  const [scheduleSyncReady, setScheduleSyncReady] = useState(false);
  const [view, setView] = useState<"diaria" | "semanal" | "mensal" | "historico" | "relatorios">("diaria");
  const [histFilter, setHistFilter] = useState<"todos" | ApptStatus>("todos");
  const [histQuery, setHistQuery] = useState("");
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [nowMin, setNowMin] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void readSchedule<ScheduleItem>()
        .then((remote) => {
          if (!active) return;
          setItems(remote);
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(remote));
          setScheduleSyncReady(true);
        })
        .catch((error) => console.error("Falha ao carregar agenda sincronizada:", error));
    };
    refresh();
    const unsubscribe = subscribeSchedule<ScheduleItem>(refresh);
    return () => { active = false; unsubscribe(); };
  }, []);

  // Modais
  const [activeId, setActiveId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [isBlock, setIsBlock] = useState(false);
  const [blockDates, setBlockDates] = useState<string[]>([]);
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());

  function toggleBlockDate(iso: string) {
    setBlockDates((prev) =>
      prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso].sort()
    );
  }
  const [dragBarber, setDragBarber] = useState<string | null>(null);
  const [dragStartSlot, setDragStartSlot] = useState<number | null>(null);
  const [dragEndSlot, setDragEndSlot] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [showCheckout, setShowCheckout] = useState(false);

  // Form
  const [formClient, setFormClient] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formBarber, setFormBarber] = useState(store.barbers[0]?.name ?? "João");
  const [formDate, setFormDate] = useState(selectedDate);
  const [formTime, setFormTime] = useState("10:00");
  const [formSvcNames, setFormSvcNames] = useState<string[]>([store.services[0]?.name ?? ""]);
  const [formBlockDur, setFormBlockDur] = useState("30");
  const [formNotes, setFormNotes] = useState("");

  // Checkout
  const [extraSvcId, setExtraSvcId] = useState("");
  const [extraProdId, setExtraProdId] = useState(String(store.products[0]?.id ?? ""));
  const [discount, setDiscount] = useState("0");
  const [splits, setSplits] = useState<PaymentSplit[]>([{ method: "dinheiro", amount: 0 }]);

  useEffect(() => {
    const t = setInterval(() => {
      const d = new Date();
      setNowMin(d.getHours() * 60 + d.getMinutes());
    }, 30000);
    return () => clearInterval(t);
  }, []);

  function persist(next: ScheduleItem[]) {
    const previous = items;
    setItems(next);
    if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    if (scheduleSyncReady) {
      void replaceSchedule(next, previous).catch((error) => {
        console.error("Falha ao sincronizar agenda:", error);
        setMsg({ type: "err", text: "Não foi possível sincronizar a agenda. A alteração ficou apenas neste dispositivo; verifique conexão e permissões." });
      });
    }
  }

  function shiftDate(days: number) {
    const d = new Date(selectedDate + "T12:00:00");
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().slice(0, 10));
  }

  const activeItem = items.find((i) => i.id === activeId) ?? null;
  const openSession = store.cashSessions.find((s) => s.status === "aberto");
  const [showLunch, setShowLunch] = useState(false);
  const [lunchDraft, setLunchDraft] = useState<Record<string, { start: string; end: string }>>({});

  function saveLunches() {
    update({ ...store, lunchBreaks: lunchDraft });
    setShowLunch(false);
    setMsg({ type: "ok", text: "Intervalos salvos! A agenda pública já esconde esses horários." });
  }


  function hasConflict(date: string, barber: string, start: string, duration: number, ignoreId?: number) {
    const s1 = toMin(start);
    const e1 = s1 + duration;
    return items.some((it) => {
      if (it.id === ignoreId) return false;
      if (it.date !== date || it.barber !== barber) return false;
      if (it.status === "cancelado" || it.status === "nao_compareceu") return false;
      const s2 = toMin(it.startTime);
      const e2 = s2 + it.duration;
      return s1 < e2 && s2 < e1;
    });
  }

  function openNew(barber?: string, time?: string, block = false) {
    setFormClient(block ? "Horário bloqueado" : "");
    setFormPhone("");
    setFormBarber(barber ?? store.barbers[0]?.name ?? "João");
    setFormDate(selectedDate);
    setFormTime(time ?? "10:00");
    setFormSvcNames(store.services[0] ? [store.services[0].name] : []);
    setFormBlockDur("30");
    setFormNotes("");
    setIsBlock(block);
    setEditing(false);
    setShowForm(true);
  }

  function openEdit(it: ScheduleItem) {
    setFormClient(it.clientName);
    setFormBarber(it.barber);
    setFormDate(it.date);
    setFormTime(it.startTime);
    setFormSvcNames(it.services.map((s) => s.name));
    setFormBlockDur(String(it.duration));
    setFormNotes(it.notes ?? "");
    setIsBlock(it.kind === "bloqueio");
    setEditing(true);
    setShowForm(true);
  }

  const selectedSvcs = store.services.filter((s) => formSvcNames.includes(s.name));
  const formTotalDur = isBlock
    ? Number(formBlockDur || 30)
    : selectedSvcs.reduce((a, b) => a + b.duration, 0) || 30;
  const formTotalPrice = isBlock ? 0 : selectedSvcs.reduce((a, b) => a + (b.price || 0), 0);

  function toggleFormSvc(name: string) {
    setFormSvcNames((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  }

  function saveItem() {
    const wasNewAppt = !activeId;
    if (!isBlock && (!formClient.trim() || selectedSvcs.length === 0)) {
      setMsg({ type: "err", text: "Informe o cliente e selecione pelo menos um serviço." });
      return;
    }
    if (hasConflict(formDate, formBarber, formTime, formTotalDur, editing ? activeItem?.id : undefined)) {
      setMsg({ type: "err", text: `Conflito de horário! ${formBarber} já possui atendimento/bloqueio nesse período.` });
      return;
    }

    // Cadastro rápido de cliente se informou telefone e não existe ainda
    if (!isBlock && formPhone.trim()) {
      const digits = formPhone.replace(/\D/g, "");
      const exists = store.clients.some((c) => c.whatsapp.replace(/\D/g, "") === digits);
      if (!exists && digits.length >= 8) {
        update({
          ...store,
          clients: [
            { id: Date.now(), name: formClient.trim(), whatsapp: formPhone.trim(), isSubscriber: false, planName: "Não assinante", active: true },
            ...store.clients,
          ],
        });
      }
    }

    if (editing && activeItem) {
      persist(
        items.map((x) =>
          x.id === activeItem.id
            ? {
                ...x,
                date: formDate,
                startTime: formTime,
                duration: formTotalDur,
                clientName: formClient.trim(),
                barber: formBarber,
                services: isBlock ? [] : selectedSvcs.map((s) => ({ name: s.name, price: s.price, duration: s.duration })),
                notes: formNotes.trim() || undefined,
              }
            : x
        )
      );
      setMsg({ type: "ok", text: "Agendamento atualizado." });
    } else {
      const novo: ScheduleItem = {
        id: Date.now(),
        kind: isBlock ? "bloqueio" : "agendamento",
        date: formDate,
        startTime: formTime,
        duration: formTotalDur,
        clientName: isBlock ? "Horário bloqueado" : formClient.trim(),
        barber: formBarber,
        services: isBlock ? [] : selectedSvcs.map((s) => ({ name: s.name, price: s.price, duration: s.duration })),
        products: [],
        discount: 0,
        status: "agendado",
        notes: formNotes.trim() || undefined,
      };
      if (isBlock && blockDates.length > 0) {
        const novos = blockDates.map((d, idx) => ({
          ...novo,
          id: Date.now() + idx,
          date: d,
          startTime: "06:00",
          duration: 1080,
        }));
        persist([...items, ...novos]);
        setBlockDates([]);
      } else {
        persist([...items, novo]);
      }
      setSelectedDate(formDate);
      setMsg({ type: "ok", text: isBlock ? "Horário bloqueado." : `Agendamento de ${novo.clientName} salvo (${formTotalDur} min).` });
      if (!isBlock && wasNewAppt) {
        try {
          void createClient().from("admin_notifications").insert({
            type: "agendamento",
            title: "Novo agendamento (admin)",
            message: `${novo.clientName || "Cliente"} · ${novo.date || ""} ${novo.startTime || ""} (${novo.barber || ""})`,
            read: false,
            target_tab: "agendamentos",
          });
        } catch {}
      }
    }
    setShowForm(false);
    setActiveId(null);
  }

  function setStatus(id: number, status: ApptStatus, reason?: string) {
    persist(items.map((x) => (x.id === id ? { ...x, status, ...(reason ? { cancelReason: reason } : {}) } : x)));
    if (status === "cancelado") {
      const it = items.find((x) => x.id === id);
      if (it) void Promise.resolve(createClient().from("admin_notifications").insert({ type: "cancelamento", title: "Atendimento cancelado (admin)", message: (it.clientName || "Cliente") + " - " + (it.date || "") + " " + (it.startTime || "") + (reason ? ". Motivo: " + reason : "") })).catch(() => {});
    }
  }

  function openCheckout(it: ScheduleItem) {
    const svcT = (it.services || []).reduce((a, b) => a + (b.price || 0), 0);
    const prodT = (it.products || []).reduce((a, b) => a + b.price * b.qty, 0);
    const total = Math.max(0, svcT + prodT - it.discount);
    setDiscount(String(it.discount || 0));
    setSplits([{ method: "dinheiro", amount: total }]);
    setShowCheckout(true);
  }

  function addService() {
    if (!activeItem) return;
    const svc = store.services.find((sv) => String(sv.id) === extraSvcId);
    if (!svc) return;
    persist(items.map((x) => x.id === activeItem.id ? { ...x, services: [...x.services, { name: svc.name, price: Number(svc.price || 0), duration: Number(svc.duration || 30) }] } : x));
    setExtraSvcId("");
  }

  function addProduct() {
    if (!activeItem) return;
    const prod = store.products.find((p) => String(p.id) === extraProdId);
    if (!prod) return;
    persist(items.map((x) => x.id === activeItem.id ? { ...x, products: [...x.products, { name: prod.name, price: prod.price, qty: 1 }] } : x));
  }

  function confirmPayment() {
    if (!activeItem) return;
    const valid = splits.filter((s) => Number(s.amount) > 0).map((s) => ({ ...s, amount: Number(s.amount) }));
    const paid = valid.reduce((a, b) => a + b.amount, 0);
    const svcT = (activeItem.services || []).reduce((a, b) => a + (b.price || 0), 0);
    const prodT = (activeItem.products || []).reduce((a, b) => a + b.price * b.qty, 0);
    const total = Math.max(0, svcT + prodT - Number(discount || 0));
    if (total > 0 && !openSession) {
      setMsg({ type: "err", text: "Abra o caixa antes de confirmar o pagamento." });
      return;
    }
    if (total > 0 && (paid <= 0 || Math.abs(paid - total) > 0.01)) {
      setMsg({ type: "err", text: `Soma dos pagamentos (R$ ${paid.toFixed(2)}) deve ser igual ao total (R$ ${total.toFixed(2)}).` });
      return;
    }
    if (paid > 0 && openSession) {
      const now = new Date();
      const mov: CashMovement = {
        id: Date.now(),
        sessionId: openSession.id,
        type: "entrada",
        origin: "servico",
        description: `${activeItem.services.map((s) => s.name).join(" + ")} (${activeItem.clientName})`,
        amount: paid,
        payments: valid,
        referenceId: `AG-${activeItem.id}`,
        performedBy: activeItem.barber,
        recordedBy: "Agenda",
        date: now.toLocaleDateString("pt-BR"),
        time: now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
      };
      update({ ...store, cashMovements: [mov, ...store.cashMovements] });
    }
    persist(items.map((x) => x.id === activeItem.id ? { ...x, discount: Number(discount || 0), paidAmount: paid, status: "pago" } : x));
    setShowCheckout(false);
    setActiveId(null);
    setMsg({ type: "ok", text: total === 0 ? "Comanda Club (R$ 0,00) finalizada com sucesso!" : `Pagamento de R$ ${paid.toFixed(2)} confirmado e lançado no caixa aberto!` });
  }

  // Dados das visualizações
  const dayItems = useMemo(
    () => items.filter((i) => i.date === selectedDate && i.status !== "cancelado"),
    [items, selectedDate]
  );

  const weekDays = useMemo(() => {
    const base = new Date(selectedDate + "T12:00:00");
    const day = base.getDay();
    const monday = new Date(base);
    monday.setDate(base.getDate() - ((day + 6) % 7));
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return { iso: d.toISOString().slice(0, 10), label: d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }) };
    });
  }, [selectedDate]);

  const monthDays = useMemo(() => {
    const [y, m] = selectedDate.split("-").map(Number);
    const total = new Date(y, m, 0).getDate();
    return Array.from({ length: total }).map((_, i) => {
      const iso = `${y}-${String(m).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
      const count = items.filter((x) => x.date === iso && x.kind === "agendamento" && x.status !== "cancelado").length;
      return { day: i + 1, iso, count };
    });
  }, [selectedDate, items]);

  const report = useMemo(() => {
    const appts = items.filter((i) => i.kind === "agendamento");
    const svcCount: Record<string, number> = {};
    const barberCount: Record<string, number> = {};
    for (const a of appts) {
      if (a.status !== "cancelado") {
        barberCount[a.barber] = (barberCount[a.barber] ?? 0) + 1;
        for (const s of a.services) svcCount[s.name] = (svcCount[s.name] ?? 0) + 1;
      }
    }
    return {
      total: appts.length,
      pagos: appts.filter((a) => a.status === "pago").length,
      cancelados: appts.filter((a) => a.status === "cancelado").length,
      ausentes: appts.filter((a) => a.status === "nao_compareceu").length,
      svcCount: Object.entries(svcCount).sort((a, b) => b[1] - a[1]),
      barberCount: Object.entries(barberCount).sort((a, b) => b[1] - a[1]),
    };
  }, [items]);

  const dynStartHour = useMemo(() => {
    const earliest = dayItems.reduce((min, e) => Math.min(min, Math.floor(toMin(e.startTime) / 60)), START_HOUR);
    return Math.max(6, Math.min(START_HOUR, earliest));
  }, [dayItems]);
  const dynEndHour = useMemo(() => {
    const latest = dayItems.reduce((max, e) => Math.max(max, Math.ceil((toMin(e.startTime) + e.duration) / 60)), END_HOUR);
    return Math.min(24, Math.max(END_HOUR, latest));
  }, [dayItems]);
  const dynTotalSlots = ((dynEndHour - dynStartHour) * 60) / SLOT_MIN;
  const dynTotalHeight = dynTotalSlots * PX_PER_SLOT;
  const nowTopPx = ((nowMin - dynStartHour * 60) / SLOT_MIN) * PX_PER_SLOT;
  const showNowLine = selectedDate === todayISO() && nowMin >= dynStartHour * 60 && nowMin <= dynEndHour * 60;
  const checkoutTotal = activeItem
    ? Math.max(0, (activeItem.services || []).reduce((a, b) => a + (b.price || 0), 0) + (activeItem.products || []).reduce((a, b) => a + b.price * b.qty, 0) - Number(discount || 0))
    : 0;

  return (
    <div className="space-y-4">
      {/* Barra superior */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => shiftDate(-1)} className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 cursor-pointer"><ChevronLeft className="w-4 h-4" /></button>
          <MiniCalendarPicker value={selectedDate} onChange={setSelectedDate} />
          <button onClick={() => shiftDate(1)} className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 cursor-pointer"><ChevronRight className="w-4 h-4" /></button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["diaria", "semanal", "mensal", "historico", "relatorios"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize border cursor-pointer ${view === v ? "bg-[#D4AF37] text-zinc-950 border-[#F3D066]" : "bg-zinc-950 text-zinc-300 border-zinc-800"}`}>
              {v === "diaria" ? "Diária" : v === "semanal" ? "Semanal" : v === "mensal" ? "Mensal" : v === "historico" ? "Histórico" : "Relatórios"}
            </button>
          ))}
          <button onClick={() => {
              if (dragBarber && dragStartSlot !== null && dragEndSlot !== null) {
                const sIdx = Math.min(dragStartSlot, dragEndSlot);
                const eIdx = Math.max(dragStartSlot, dragEndSlot);
                const tm = dynStartHour * 60 + sIdx * SLOT_MIN;
                const startT = `${String(Math.floor(tm / 60)).padStart(2, "0")}:${String(tm % 60).padStart(2, "0")}`;
                const dur = (eIdx - sIdx + 1) * SLOT_MIN;
                const novo: ScheduleItem = {
                  id: Date.now(),
                  kind: "bloqueio",
                  date: selectedDate,
                  startTime: startT,
                  duration: dur,
                  clientName: "Bloqueio",
                  barber: dragBarber,
                  services: [],
                  products: [],
                  discount: 0,
                  status: "agendado",
                  notes: "Bloqueio rápido por seleção",
                };
                persist([...items, novo]);
                setMsg({ type: "ok", text: `Bloqueado: ${dragBarber} às ${startT} (${dur} min).` });
                setDragBarber(null);
                setDragStartSlot(null);
                setDragEndSlot(null);
                setIsDragging(false);
              } else {
                openNew(undefined, undefined, true);
              }
            }} className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold flex items-center gap-1 cursor-pointer">
            <Lock className="w-3.5 h-3.5" /> {dragBarber && dragStartSlot !== null && dragEndSlot !== null ? "Bloquear seleção" : "Bloquear"}
          </button>
          <button onClick={() => { const lb = store.lunchBreaks || {}; const draft: Record<string, { start: string; end: string }> = {}; store.barbers.forEach((b) => { draft[b.name] = lb[b.name] || { start: "", end: "" }; }); setLunchDraft(draft); setShowLunch(true); }} className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold flex items-center gap-1 cursor-pointer">
            Intervalos
          </button>
          <button onClick={() => openNew()} className="bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Novo Agendamento
          </button>
        </div>
      </div>
      {showLunch && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-6 max-w-md w-full space-y-4">
            <h4 className="font-bold text-lg text-[#E5C158]">Intervalo por colaborador</h4>
            <p className="text-xs text-zinc-400">Esses horários ficam ocultos na agenda pública e fixos enquanto a agenda estiver aberta. Deixe em branco se o colaborador não tiver intervalo.</p>
            {store.barbers.map((b) => (
              <div key={b.id} className="flex items-center gap-2">
                <span className="w-24 text-sm font-semibold text-zinc-200">{b.name}</span>
                <input type="time" step={1800} value={lunchDraft[b.name]?.start || ""} onChange={(e) => setLunchDraft({ ...lunchDraft, [b.name]: { start: e.target.value, end: lunchDraft[b.name]?.end || "" } })} className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs" />
                <span className="text-zinc-500 text-xs">até</span>
                <input type="time" step={1800} value={lunchDraft[b.name]?.end || ""} onChange={(e) => setLunchDraft({ ...lunchDraft, [b.name]: { start: lunchDraft[b.name]?.start || "", end: e.target.value } })} className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs" />
              </div>
            ))}
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowLunch(false)} className="px-3 py-2 rounded-lg bg-zinc-800 text-xs font-bold cursor-pointer">Cancelar</button>
              <button onClick={saveLunches} className="px-3 py-2 rounded-lg bg-[#D4AF37] text-zinc-950 text-xs font-bold cursor-pointer">Salvar intervalos</button>
            </div>
          </div>
        </div>
      )}

      {msg && (
        <div className={`px-4 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${msg.type === "ok" ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300" : "bg-red-500/10 border-red-500/40 text-red-300"}`}>
          {msg.type === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{msg.text}</span>
        </div>
      )}

      {/* DIÁRIA */}
      {view === "diaria" && (
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="flex border-b border-zinc-800 bg-black">
              <div className="w-16 shrink-0 border-r border-zinc-800" />
              {store.barbers.map((b) => (
                <div key={b.id} className="flex-1 py-3 px-2 flex flex-col items-center border-r border-zinc-800 last:border-r-0">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#B8860B] to-[#F3D066] text-zinc-950 font-extrabold text-xs flex items-center justify-center">{b.name.slice(0, 2).toUpperCase()}</div>
                  <span className="text-xs font-bold mt-1">{b.name}</span>
                </div>
              ))}
            </div>
            <div className="relative flex" style={{ height: dynTotalHeight }}>
              <div className="w-16 shrink-0 border-r border-zinc-800">
                {Array.from({ length: dynTotalSlots }).map((_, i) => {
                  const tm = dynStartHour * 60 + i * SLOT_MIN;
                  return (
                    <div key={i} style={{ height: PX_PER_SLOT }} className={`pr-2 text-right leading-none flex items-start justify-end ${tm % 60 === 0 ? "text-[11px] font-bold text-zinc-300" : "text-[9px] text-zinc-600"}`}>
                      {String(Math.floor(tm / 60)).padStart(2, "0")}:{String(tm % 60).padStart(2, "0")}
                    </div>
                  );
                })}
              </div>
              {store.barbers.map((b) => (
                <div key={b.id} className="flex-1 relative border-r border-zinc-800/80 last:border-r-0">
                  {Array.from({ length: dynTotalSlots }).map((_, i) => {
                    const tm = dynStartHour * 60 + i * SLOT_MIN;
                    const slotTime = `${String(Math.floor(tm / 60)).padStart(2, "0")}:${String(tm % 60).padStart(2, "0")}`;
                    const isSelected =
                      dragBarber === b.name &&
                      dragStartSlot !== null &&
                      dragEndSlot !== null &&
                      i >= Math.min(dragStartSlot, dragEndSlot) &&
                      i <= Math.max(dragStartSlot, dragEndSlot);
                    return (
                      <button
                        key={i}
                        type="button"
                        onMouseDown={() => {
                          setIsDragging(true);
                          setDragBarber(b.name);
                          setDragStartSlot(i);
                          setDragEndSlot(i);
                        }}
                        onMouseEnter={() => {
                          if (isDragging && dragBarber === b.name && dragStartSlot !== null) {
                            setDragEndSlot(i);
                          }
                        }}
                        onMouseUp={() => {
                          setIsDragging(false);
                          if (dragBarber === b.name && dragStartSlot !== null) {
                            setDragEndSlot(i);
                          }
                        }}
                        onDoubleClick={() => openNew(b.name, slotTime)}
                        style={{ height: PX_PER_SLOT }}
                        className={`w-full block border-b transition cursor-pointer select-none ${
                          isSelected
                            ? "bg-amber-500/35 border-amber-400/60"
                            : i % 4 === 0
                            ? "border-zinc-800 hover:bg-[#D4AF37]/10"
                            : "border-zinc-900 hover:bg-[#D4AF37]/10"
                        }`}
                      />
                    );
                  })}
                  {dayItems.filter((e) => e.barber === b.name && e.status !== "cancelado").map((ev) => {
                    const top = ((toMin(ev.startTime) - dynStartHour * 60) / SLOT_MIN) * PX_PER_SLOT;
                    const height = Math.max(PX_PER_SLOT * 2, (ev.duration / SLOT_MIN) * PX_PER_SLOT);
                    const st = ((STATUS_META as unknown as Record<string, { label: string; card: string; badge: string }>)[String(ev.status || "")] || Object.values(STATUS_META)[0]);
                    const total = (ev.services || []).reduce((a, s) => a + (s.price || 0), 0) + (ev.products || []).reduce((a, p) => a + p.price * p.qty, 0);
                    return (
                      <button key={ev.id} type="button" onClick={() => { setActiveId(ev.id); setCanceling(false); }} style={{ top: top + 1, height: height - 2 }} className={`absolute left-1 right-1 rounded-xl px-2.5 py-1 text-left overflow-hidden shadow-md cursor-pointer ${ev.kind === "bloqueio" ? "bg-zinc-800/90 border-l-4 border-zinc-500 text-zinc-300" : st.card}`}>
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[11px] font-bold truncate">{ev.kind === "bloqueio" ? `🔒 ${ev.clientName}` : ev.services.map((s) => s.name).join(" + ")}</span>
                          {ev.kind !== "bloqueio" && <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded-full ${st.badge}`}>{st.label}</span>}
                        </div>
                        <p className="text-[10px] text-zinc-300 flex items-center gap-1"><Clock className="w-2.5 h-2.5" /> {ev.startTime}–{addMin(ev.startTime, ev.duration)} {ev.kind !== "bloqueio" ? `· R$ ${total.toFixed(2)}` : ""}</p>
                        {ev.kind !== "bloqueio" && <p className="text-[10px] font-medium truncate">{ev.clientName}</p>}
                      </button>
                    );
                  })}
                </div>
              ))}
              {showNowLine && (
                <div style={{ top: nowTopPx }} className="absolute left-0 right-0 z-20 pointer-events-none flex items-center">
                  <div className="w-2.5 h-2.5 rounded-full bg-red-500 -ml-1" />
                  <div className="flex-1 h-[2px] bg-red-500" />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SEMANAL */}
      {view === "semanal" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((d) => {
            const list = items.filter((i) => i.date === d.iso && i.status !== "cancelado");
            return (
              <div key={d.iso} className={`bg-zinc-900/90 border rounded-2xl p-3 space-y-2 ${d.iso === selectedDate ? "border-[#D4AF37]" : "border-zinc-800"}`}>
                <button onClick={() => { setSelectedDate(d.iso); setView("diaria"); }} className="w-full text-left text-xs font-bold capitalize text-[#E5C158] cursor-pointer">{d.label}</button>
                {list.length === 0 ? <p className="text-[11px] text-zinc-600">Sem reservas</p> : list.map((it) => (
                  <div key={it.id} className="bg-zinc-950/80 border border-zinc-800 rounded-lg p-2 text-[11px]">
                    <p className="font-bold">{it.startTime} · {it.clientName}</p>
                    <p className="text-zinc-400 truncate">{it.barber}</p>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {/* MENSAL */}
      {view === "mensal" && (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
          <div className="grid grid-cols-7 gap-2">
            {monthDays.map((d) => (
              <button key={d.iso} onClick={() => { setSelectedDate(d.iso); setView("diaria"); }} className={`p-3 rounded-xl border text-left transition cursor-pointer ${d.iso === selectedDate ? "border-[#D4AF37] bg-[#D4AF37]/10" : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-600"}`}>
                <p className="text-sm font-bold">{d.day}</p>
                {d.count > 0 && <p className="text-[10px] text-[#E5C158] font-semibold mt-1">{d.count} agend.</p>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* HISTÓRICO GERAL */}
      {view === "historico" && (() => {
        const list = items
          .filter((i) => i.kind === "agendamento")
          .filter((i) => (histFilter === "todos" ? true : i.status === histFilter))
          .filter((i) => {
            const q = histQuery.trim().toLowerCase();
            if (!q) return true;
            return (
              i.clientName.toLowerCase().includes(q) ||
              i.barber.toLowerCase().includes(q) ||
              i.date.includes(q) ||
              (i.cancelReason || "").toLowerCase().includes(q)
            );
          })
          .sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));

        return (
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-sm text-[#E5C158]">
                Histórico Geral de Agendamentos ({list.length})
              </h4>
              <div className="flex flex-wrap gap-2">
                <input
                  value={histQuery}
                  onChange={(e) => setHistQuery(e.target.value)}
                  placeholder="Buscar cliente, barbeiro, data ou motivo..."
                  className="bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs"
                />
                <select
                  value={histFilter}
                  onChange={(e) => setHistFilter(e.target.value as "todos" | ApptStatus)}
                  className="bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs"
                >
                  <option value="todos">Todos os status</option>
                  <option value="agendado">Agendado</option>
                  <option value="confirmado">Confirmado</option>
                  <option value="em_andamento">Em andamento</option>
                  <option value="aguardando_pagamento">Aguard. pagto</option>
                  <option value="pago">Concluído e Pago</option>
                  <option value="cancelado">Cancelado</option>
                  <option value="nao_compareceu">Não compareceu</option>
                </select>
              </div>
            </div>
            {list.length === 0 ? (
              <p className="text-zinc-500 py-4 text-center">Nenhum registro encontrado.</p>
            ) : (
              <div className="overflow-x-auto border border-zinc-800 rounded-xl">
                <table className="w-full text-left min-w-[680px]">
                  <thead className="bg-black/50 text-zinc-400 border-b border-zinc-800">
                    <tr>
                      <th className="py-2.5 px-3">Data / Hora</th>
                      <th className="py-2.5 px-3">Cliente</th>
                      <th className="py-2.5 px-3">Profissional</th>
                      <th className="py-2.5 px-3">Serviços</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Motivo / Obs.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {list.map((it) => {
                      const st = ((STATUS_META as unknown as Record<string, { label: string; card: string; badge: string }>)[String(it.status || "")] || Object.values(STATUS_META)[0]);
                      return (
                        <tr key={it.id} className="hover:bg-zinc-800/40">
                          <td className="py-2.5 px-3 whitespace-nowrap text-zinc-300">{it.date} · {it.startTime}</td>
                          <td className="py-2.5 px-3 font-bold text-white">{it.clientName}</td>
                          <td className="py-2.5 px-3 text-zinc-300">{it.barber}</td>
                          <td className="py-2.5 px-3 text-zinc-300">{it.services.map((x) => x.name).join(" + ") || "—"}</td>
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.badge}`}>{st.label}</span>
                          </td>
                          <td className="py-2.5 px-3 text-zinc-400 max-w-xs truncate">
                            {it.cancelReason ? <span className="text-red-300">{it.cancelReason}</span> : (it.notes || "—")}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* RELATÓRIOS */}
      {view === "relatorios" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-4"><p className="text-xs text-zinc-400">Total agendamentos</p><p className="text-2xl font-extrabold">{report.total}</p></div>
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-4"><p className="text-xs text-zinc-400">Concluídos e pagos</p><p className="text-2xl font-extrabold text-emerald-400">{report.pagos}</p></div>
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-4"><p className="text-xs text-zinc-400">Cancelamentos</p><p className="text-2xl font-extrabold text-red-400">{report.cancelados}</p></div>
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-4"><p className="text-xs text-zinc-400">Não compareceu</p><p className="text-2xl font-extrabold text-zinc-300">{report.ausentes}</p></div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
              <h4 className="font-bold text-sm text-[#E5C158] flex items-center gap-2 mb-3"><BarChart3 className="w-4 h-4" /> Serviços mais agendados</h4>
              {report.svcCount.length === 0 ? <p className="text-xs text-zinc-500">Sem dados ainda.</p> : report.svcCount.map(([k, v]) => (
                <div key={k} className="flex justify-between text-xs py-1.5 border-b border-zinc-800/60"><span>{k}</span><span className="font-bold text-[#F3D066]">{v}</span></div>
              ))}
            </div>
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
              <h4 className="font-bold text-sm text-[#E5C158] mb-3">Atendimentos por profissional</h4>
              {report.barberCount.length === 0 ? <p className="text-xs text-zinc-500">Sem dados ainda.</p> : report.barberCount.map(([k, v]) => (
                <div key={k} className="flex justify-between text-xs py-1.5 border-b border-zinc-800/60"><span>{k}</span><span className="font-bold text-[#F3D066]">{v}</span></div>
              ))}
            </div>
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 md:col-span-2">
              <h4 className="font-bold text-sm text-[#E5C158] mb-3">Motivos de cancelamento</h4>
              {items.filter((x) => x.status === "cancelado").length === 0 ? <p className="text-xs text-zinc-500">Sem cancelamentos.</p> : items.filter((x) => x.status === "cancelado").slice(0, 12).map((x) => (
                <div key={x.id} className="flex justify-between gap-3 text-xs py-1.5 border-b border-zinc-800/60"><span>{(x.date || "").split("-").reverse().join("/")} {x.startTime} · {x.clientName} ({x.barber})</span><span className="text-red-300 text-right">{x.cancelReason || "sem motivo registrado"}</span></div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MENU DO CARTÃO */}
      {activeItem && !showForm && !showCheckout && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-5 max-w-sm w-full space-y-3">
            <div>
              <h4 className="font-bold text-lg text-[#E5C158]">{activeItem.kind === "bloqueio" ? "Bloqueio de Horário" : activeItem.clientName}</h4>
              <p className="text-xs text-zinc-400">{activeItem.barber} · {activeItem.date} · {activeItem.startTime}–{addMin(activeItem.startTime, activeItem.duration)}</p>
            </div>
            {!canceling ? (
              <div className="space-y-2">
                <button onClick={() => openEdit(activeItem)} className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"><Edit3 className="w-4 h-4 text-[#E5C158]" /> Editar</button>
                <button onClick={() => openEdit(activeItem)} className="w-full py-2.5 rounded-xl bg-sky-500/15 border border-sky-500/40 hover:bg-sky-500/25 text-sky-300 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"><Clock className="w-4 h-4" /> Reagendar horário</button>
                {activeItem.kind !== "bloqueio" && (
                  <>
                    <button onClick={() => { setStatus(activeItem.id, "em_andamento"); setActiveId(null); }} className="w-full py-2.5 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#F3D066] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"><Play className="w-4 h-4" /> Iniciar atendimento</button>
                    <button onClick={() => openCheckout(activeItem)} className="w-full py-2.5 rounded-xl bg-emerald-500 text-zinc-950 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"><CreditCard className="w-4 h-4" /> Finalizar / Pagar</button>
                    <button onClick={() => { setStatus(activeItem.id, "nao_compareceu"); setActiveId(null); }} className="w-full py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs flex items-center justify-center gap-2 cursor-pointer"><UserX className="w-4 h-4" /> Não compareceu</button>
                  </>
                )}
                <button onClick={() => setCanceling(true)} className="w-full py-2 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"><XCircle className="w-4 h-4" /> Cancelar</button>
                <button onClick={() => setActiveId(null)} className="w-full py-1.5 text-xs text-zinc-400 cursor-pointer">Fechar</button>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="block text-xs">
                  <span className="text-red-300 font-semibold">Motivo do cancelamento * (obrigatório)</span>
                  <textarea
                    required
                    rows={3}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Descreva o motivo do cancelamento para ficar registrado..."
                    className={`w-full mt-1 bg-zinc-950 border rounded-xl px-3 py-2 text-xs resize-none ${!cancelReason.trim() ? "border-red-500/70" : "border-emerald-500/50"}`}
                  />
                </label>
                {!cancelReason.trim() && (
                  <p className="text-[11px] text-red-400">
                    Informe a descrição do motivo para confirmar o cancelamento.
                  </p>
                )}
                <div className="flex gap-2">
                  <button onClick={() => { setCanceling(false); setCancelReason(""); }} className="px-3 py-2 rounded-xl bg-zinc-800 text-xs cursor-pointer">Voltar</button>
                  <button
                    disabled={!cancelReason.trim()}
                    onClick={() => {
                      if (!cancelReason.trim()) return;
                      setStatus(activeItem.id, "cancelado", cancelReason.trim());
                      setCanceling(false);
                      setCancelReason("");
                      setActiveId(null);
                    }}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold ${!cancelReason.trim() ? "bg-red-500/30 text-red-200/60 cursor-not-allowed" : "bg-red-500 text-zinc-950 cursor-pointer"}`}
                  >
                    Confirmar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL NOVO / EDITAR / BLOQUEIO */}
      {showForm && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-6 max-w-md w-full space-y-3 max-h-[90vh] overflow-y-auto">
            <h4 className="font-bold text-lg text-[#E5C158]">{isBlock ? "Bloquear Horário" : editing ? "Editar Agendamento" : "Novo Agendamento"}</h4>
            {!isBlock && (
              <input value={formClient} onChange={(e) => setFormClient(e.target.value)} placeholder={isBlock ? "Motivo do bloqueio" : "Nome do cliente"} className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            )}
            {!isBlock && !editing && <input value={formPhone} onChange={(e) => setFormPhone(e.target.value)} placeholder="WhatsApp (opcional — cadastra cliente)" className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" />}
            <div className={`grid gap-2 text-xs ${isBlock ? "grid-cols-1" : "grid-cols-3"}`}>
              <label className="block"><span className="text-zinc-400">Profissional</span><select value={formBarber} onChange={(e) => setFormBarber(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs">{store.barbers.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}</select></label>
              {!isBlock && <label className="block"><span className="text-zinc-400">Data</span><input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs" /></label>}
              {!isBlock && <label className="block"><span className="text-zinc-400">Horário</span><input type="time" value={formTime} onChange={(e) => setFormTime(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs" /></label>}
            </div>
            {isBlock ? (
              <div className="space-y-3">
              
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-300 font-semibold">Selecionar datas no calendário</span>
                <span className="text-amber-400 text-[11px]">{blockDates.length} dia(s)</span>
              </div>
              <div className="flex items-center justify-between bg-zinc-900 rounded-lg px-2 py-1">
                <button type="button" onClick={() => { if (calMonth === 0) { setCalMonth(11); setCalYear((y) => y - 1); } else setCalMonth((m) => m - 1); }} className="px-2 py-0.5 text-zinc-300 hover:text-white cursor-pointer">◀</button>
                <span className="font-semibold capitalize">{new Date(calYear, calMonth, 1).toLocaleString("pt-BR", { month: "long", year: "numeric" })}</span>
                <button type="button" onClick={() => { if (calMonth === 11) { setCalMonth(0); setCalYear((y) => y + 1); } else setCalMonth((m) => m + 1); }} className="px-2 py-0.5 text-zinc-300 hover:text-white cursor-pointer">▶</button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-zinc-500">
                {["D", "S", "T", "Q", "Q", "S", "S"].map((w, idx) => <span key={idx}>{w}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {Array.from({ length: new Date(calYear, calMonth, 1).getDay() }).map((_, i) => <span key={"e" + i} />)}
                {Array.from({ length: new Date(calYear, calMonth + 1, 0).getDate() }).map((_, i) => {
                  const day = i + 1;
                  const iso = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const active = blockDates.includes(iso);
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => toggleBlockDate(iso)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                        active
                          ? "bg-amber-500 text-black"
                          : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
              {blockDates.length > 0 && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-zinc-400 truncate max-w-[200px]">{blockDates.join(", ")}</span>
                  <button type="button" onClick={() => setBlockDates([])} className="text-[10px] text-red-400 hover:underline cursor-pointer">Limpar</button>
                </div>
              )}
            </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="text-xs text-zinc-400">Serviços (duração e valor somados automaticamente):</p>
                <div className="space-y-1 max-h-36 overflow-y-auto bg-zinc-950/60 p-2 rounded-xl border border-zinc-800">
                  {store.services.map((s) => (
                    <label key={s.id} className="flex items-center justify-between text-xs py-1 px-1.5 cursor-pointer">
                      <span className="flex items-center gap-2"><input type="checkbox" checked={formSvcNames.includes(s.name)} onChange={() => toggleFormSvc(s.name)} /> {s.name} ({s.duration}m)</span>
                      <span className="text-[#E5C158]">R$ {s.price.toFixed(2)}</span>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-zinc-300 flex justify-between"><span>Duração total: <strong>{formTotalDur} min</strong></span><span>Valor: <strong className="text-[#E5C158]">R$ {formTotalPrice.toFixed(2)}</strong></span></p>
              </div>
            )}
            <label className="block text-xs"><span className="text-zinc-400">Observações (opc.)</span><input value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder="Detalhes adicionais" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" /></label>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setShowForm(false)} className="px-4 py-2.5 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
              <button onClick={saveItem} className="flex-1 bg-[#D4AF37] text-zinc-950 font-bold py-2.5 rounded-xl text-sm cursor-pointer">Salvar</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CHECKOUT */}
      {showCheckout && activeItem && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-6 max-w-md w-full space-y-3">
            <h4 className="font-bold text-lg text-[#E5C158]">Cobrança — {activeItem.clientName}</h4>
            <div className="text-xs space-y-1 bg-zinc-950/70 p-3 rounded-xl border border-zinc-800">
              {activeItem.services.map((s, i) => <p key={i} className="flex justify-between"><span>{s.name}</span><span>R$ {s.price.toFixed(2)}</span></p>)}
              {activeItem.products.map((p, i) => <p key={`p${i}`} className="flex justify-between text-emerald-300"><span>{p.qty}x {p.name}</span><span>R$ {(p.price * p.qty).toFixed(2)}</span></p>)}
            </div>
            <div className="flex gap-2">
                <select value={extraSvcId} onChange={(e) => setExtraSvcId(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2 text-xs">
                  <option value="">Adicionar serviço...</option>
                  {store.services.map((sv) => (
                    <option key={sv.id} value={String(sv.id)}>{sv.name} (R$ {Number(sv.price || 0).toFixed(2)})</option>
                  ))}
                </select>
                <button type="button" onClick={addService} className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold cursor-pointer">+ Serviço</button>
              </div>
              <div className="flex gap-2">
              <select value={extraProdId} onChange={(e) => setExtraProdId(e.target.value)} className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-2 py-2 text-xs">
                {store.products.map((p) => <option key={p.id} value={p.id}>{p.name} (R$ {p.price.toFixed(2)})</option>)}
              </select>
              <button onClick={addProduct} className="px-3 py-2 rounded-xl bg-zinc-800 text-xs font-semibold cursor-pointer">+ Produto</button>
            </div>
            <div className="flex justify-between items-center text-xs"><span className="text-zinc-400">Desconto (R$)</span><input value={discount} onChange={(e) => setDiscount(e.target.value)} type="number" min="0" className="w-24 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-right" /></div>
            <div className="flex justify-between font-extrabold text-base border-t border-zinc-800 pt-2"><span>Total</span><span className="text-[#E5C158]">R$ {checkoutTotal.toFixed(2)}</span></div>
            <div className="space-y-2">
              <div className="flex justify-between text-xs"><span className="text-zinc-400">Pagamento</span><button type="button" onClick={() => setSplits([...splits, { method: "pix", amount: 0 }])} className="text-[#E5C158] cursor-pointer">+ Dividir</button></div>
              {splits.map((sp, i) => (
                <div key={i} className="flex gap-2">
                  <select value={sp.method} onChange={(e) => setSplits(splits.map((x, idx) => idx === i ? { ...x, method: e.target.value as PaymentMethod } : x))} className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs">
                    <option value="dinheiro">Dinheiro</option><option value="pix">PIX</option><option value="debito">Débito</option><option value="credito">Crédito</option><option value="outro">Outro</option>
                  </select>
                  <input value={sp.amount || ""} onChange={(e) => setSplits(splits.map((x, idx) => idx === i ? { ...x, amount: Number(e.target.value) } : x))} type="number" step="0.01" className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs" />
                  {splits.length > 1 && <button onClick={() => setSplits(splits.filter((_, idx) => idx !== i))} className="text-red-400 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                </div>
              ))}
            </div>
            {msg && (
              <p className={`text-xs rounded-lg px-3 py-2 border ${msg.type === "err" ? "bg-red-500/10 border-red-500/40 text-red-300" : "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"}`}>
                {msg.text}
              </p>
            )}
                        <div className="flex gap-2 pt-2">
              <button onClick={() => setShowCheckout(false)} className="px-4 py-2.5 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
              <button onClick={confirmPayment} className="flex-1 bg-emerald-500 text-zinc-950 font-bold py-2.5 rounded-xl text-sm cursor-pointer">Confirmar Pagamento</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
