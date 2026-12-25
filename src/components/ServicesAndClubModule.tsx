"use client";
import { createClient } from "@/lib/supabase/client";
import ClubRequestsAdminPanel from "./ClubRequestsAdminPanel";

import { useMemo, useState } from "react";
import {
  Scissors, Crown, Users, Percent, Plus, Edit3, Power, CheckCircle2, Trash2, AlertTriangle
} from "lucide-react";
import { StoreData, Service } from "@/lib/store";

type ExtService = Service & {
  description?: string;
  category?: string;
  commissionType?: "percent" | "fixed";
  active?: boolean;
};

type ClubPlan = {
  id: string;
  name: string;
  description: string;
  monthlyPrice: number;
  includedServices: string[];
  commissionPct?: number;
  active: boolean;
};

type ClubSettings = {
  corteFixedCommission: number;
  barbaFixedCommission: number;
  minIntervalDays: number;
  monthlyLimit?: number;
  clubCommissionPct?: number;
};

type ClubUsage = {
  id: number;
  service: string;
  barber: string;
  dateISO: string; // YYYY-MM-DDTHH:mm
  dateLabel: string;
  origin: "Club" | "Avulso" | "Produto";
  commissionValue: number;
};

type ClubSubscription = {
  id: number;
  clientName: string;
  planId: string;
  status: "ativo" | "suspenso" | "cancelado";
  lastClubUseISO?: string;
  usages: ClubUsage[];
};

type FolhaReport = {
  label: string;
  sentAt: string;
  conf: { name: string; usos: number; comms: number; esperado: number; registrado: number; dif: number; ok: boolean }[];
  clubRows: { d: string; cli: string; svc: string; bar: string; val: number }[];
  avulsoRows: { d: string; cli: string; svc: string; bar: string; val: number; st?: string }[];
  prodRows: { d: string; cli: string; svc: string; bar: string; val: number; st?: string }[];
  totals: { club: number; avulso: number; prod: number; geral: number };
};

type CommissionRecord = {
  id: number;
  barber: string;
  clientName: string;
  service: string;
  origin: "Club" | "Avulso" | "Produto";
  amount: number;
  dateLabel: string;
  paid: boolean;
};

const CLUB_KEY = "barbearia_club_fixed_v3";

const MESES_FOLHA = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const ANOS_FOLHA = (() => {
  const y = new Date().getFullYear();
  return [y - 2, y - 1, y, y + 1];
})();

const DEFAULT_PLANS: ClubPlan[] = [
  { id: "barba", name: "Barba Club", description: "Serviço de barba (4 atendimentos por mês; R$ 10,00/extra).", monthlyPrice: 89.9, includedServices: ["Barba"], active: true },
  { id: "corte", name: "Corte Club", description: "Corte de cabelo (4 atendimentos por mês; R$ 10,00/extra).", monthlyPrice: 89.9, includedServices: ["Corte"], active: true },
  { id: "combo", name: "Corte Barba Club", description: "Corte e barba (4 atendimentos por mês; R$ 10,00/extra).", monthlyPrice: 129.9, includedServices: ["Corte", "Barba"], active: true },
];

const DEFAULT_SETTINGS: ClubSettings = {
  corteFixedCommission: 20,
  barbaFixedCommission: 12,
  clubCommissionPct: 40,
  minIntervalDays: 7,
};

function loadState(): {
  plans: ClubPlan[];
  settings: ClubSettings;
  subs: ClubSubscription[];
  commissions: CommissionRecord[];
} {
  if (typeof window === "undefined") {
    return { plans: DEFAULT_PLANS, settings: DEFAULT_SETTINGS, subs: [], commissions: [] };
  }
  try {
    const raw = window.localStorage.getItem(CLUB_KEY);
    if (!raw) return { plans: DEFAULT_PLANS, settings: DEFAULT_SETTINGS, subs: [], commissions: [] };
    const p = JSON.parse(raw);
    return {
      plans: p.plans ?? DEFAULT_PLANS,
      settings: p.settings ?? DEFAULT_SETTINGS,
      subs: p.subs ?? [],
      commissions: p.commissions ?? [],
    };
  } catch {
    return { plans: DEFAULT_PLANS, settings: DEFAULT_SETTINGS, subs: [], commissions: [] };
  }
}

function daysSince(iso?: string): number {
  if (!iso) return 999;
  const diff = Date.now() - new Date(iso).getTime();
  return diff / (1000 * 60 * 60 * 24);
}

export default function ServicesAndClubModule({
  store,
  update,
  initialTab = "servicos",
  onlyCommissions = false,
}: {
  store: StoreData;
  update: (next: StoreData) => void;
  initialTab?: "servicos" | "planos" | "assinantes" | "comissoes";
  onlyCommissions?: boolean;
}) {
  const [subTab, setSubTab] = useState<"servicos" | "planos" | "assinantes" | "comissoes">(initialTab === "planos" ? "assinantes" : initialTab);
  const [state, setState] = useState(() => loadState());
  const [msg, setMsg] = useState<{ type: "ok" | "warn"; text: string } | null>(null);
  const [perBarberOpen, setPerBarberOpen] = useState(false);

  // Form Serviço (abre somente ao clicar em {initialTab === "planos" ? "Adicionar Club" : "Adicionar Serviço"} ou Editar)
  const [editingSvcId, setEditingSvcId] = useState<number | null>(null);
  const [showSvcForm, setShowSvcForm] = useState(false);
  const [svcName, setSvcName] = useState("");
  const [svcDesc, setSvcDesc] = useState("");
  const [svcCat, setSvcCat] = useState("Cabelo");
  const [svcPrice, setSvcPrice] = useState("");
  const [svcDur, setSvcDur] = useState("30");
  const [svcCommType, setSvcCommType] = useState<"percent" | "fixed">("percent");
  const [svcCommVal, setSvcCommVal] = useState("50");

  // Form Assinante & Registro de atendimento
  const [subClient, setSubClient] = useState("");
  const [subPlanId, setSubPlanId] = useState<string>("combo");
  const [usageBarber, setUsageBarber] = useState(store.barbers[0]?.name ?? "João");
  const [usageService, setUsageService] = useState<"Corte" | "Barba" | "Corte e Barba">("Corte");
  const [usageBarber2, setUsageBarber2] = useState(store.barbers[1]?.name ?? store.barbers[0]?.name ?? "Pedro");

  function persist(next: typeof state) {
    setState(next);
    if (typeof window !== "undefined") window.localStorage.setItem(CLUB_KEY, JSON.stringify(next));
  }

  const clubMonthlyLimit = state.settings.monthlyLimit ?? state.settings.minIntervalDays ?? 4;

  function setClubMonthlyLimit(v: number) {
    persist({ ...state, settings: { ...state.settings, monthlyLimit: Math.max(1, Math.round(v)) } });
  }

  function barberClubPct(barberName: string, plano: typeof state.plans[number]) {
    const bb = store.barbers.find((x) => x.name === barberName);
    return bb?.clubCommissionPct ?? plano.commissionPct ?? state.settings.clubCommissionPct ?? 40;
  }

  function barberClubLine(b: typeof store.barbers[number]) {
    const ativos = state.plans.filter((p) => p.active !== false);
    const base = state.settings.clubCommissionPct ?? 40;
    const pctTxt = b.clubCommissionPct != null ? `${b.clubCommissionPct}% (personalizado)` : `padrão ${base}%`;
    if (!ativos.length) return `Comissão Club: ${pctTxt} — sem planos ativos`;
    return `Comissão Club (${pctTxt}) — por uso: ${ativos.map((p) => `${p.name}: R$ ${((p.monthlyPrice * (b.clubCommissionPct ?? p.commissionPct ?? base)) / 100 / clubMonthlyLimit).toFixed(2)}`).join(" · ")}`;
  }

  function planPerUseCommission(pp: typeof state.plans[number]) {
    const pct = pp.commissionPct ?? state.settings.clubCommissionPct ?? 40;
    return Math.round(((pp.monthlyPrice * pct) / 100 / clubMonthlyLimit) * 100) / 100;
  }

  function planCommissionText(pp: typeof state.plans[number]) {
    if (!(pp.includedServices || []).length) return "Edite o plano para definir os serviços incluídos";
    const pct = pp.commissionPct ?? state.settings.clubCommissionPct ?? 40;
    return `Por atendimento: R$ ${planPerUseCommission(pp).toFixed(2)} (${pct}% de R$ ${pp.monthlyPrice.toFixed(2)} ÷ ${clubMonthlyLimit} usos/mês)`;
  }

  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planDraftId, setPlanDraftId] = useState<string | null>(null);
  const [planName, setPlanName] = useState("");
  const [planDesc, setPlanDesc] = useState("");
  const [planPrice, setPlanPrice] = useState("");
  const [planIncluded, setPlanIncluded] = useState<string[]>([]);
  const [planActive, setPlanActive] = useState(true);
  const [planPct, setPlanPct] = useState("");

  function openPlanModal(pp?: typeof state.plans[number]) {
    if (pp) {
      setPlanDraftId(pp.id); setPlanName(pp.name); setPlanDesc(pp.description);
      setPlanPrice(String(pp.monthlyPrice)); setPlanIncluded([...(pp.includedServices || [])]);
      setPlanActive(pp.active !== false);
      setPlanPct(pp.commissionPct != null ? String(pp.commissionPct) : "");
    } else {
      setPlanDraftId(null); setPlanName(""); setPlanDesc(""); setPlanPrice(""); setPlanIncluded([]); setPlanActive(true); setPlanPct("");
    }
    setPlanModalOpen(true);
  }

  function savePlan() {
    const price = Number(planPrice);
    if (!planName.trim() || Number.isNaN(price) || price <= 0) {
      setMsg({ type: "warn", text: "Informe nome e preço válidos para o plano." });
      return;
    }
    const plano = {
      id: planDraftId ?? `plano-${Date.now()}`,
      name: planName.trim(),
      description: planDesc.trim() || `${planName.trim()} — assinatura mensal do Clube.`,
      monthlyPrice: price,
      includedServices: [...planIncluded],
      commissionPct: planPct.trim() === "" ? undefined : Math.max(0, Number(planPct) || 0),
      active: planActive,
    };
    const plans = planDraftId ? state.plans.map((x) => (x.id === planDraftId ? plano : x)) : [...state.plans, plano];
    persist({ ...state, plans });
    setPlanModalOpen(false);
    setMsg({ type: "ok", text: `Plano "${plano.name}" salvo! Ele já aparece na página /club ao recarregar.` });
  }

  function deletePlan(id: string) {
    if (!window.confirm("Excluir este plano? Ele deixa de aparecer na página /club.")) return;
    persist({ ...state, plans: state.plans.filter((x) => x.id !== id) });
    setMsg({ type: "ok", text: "Plano removido." });
  }

  function saveService() {
    if (!svcName.trim() || svcPrice === "") return;
    const payload: ExtService = {
      id: editingSvcId ?? Date.now(),
      name: svcName.trim(),
      description: svcDesc.trim() || undefined,
      category: svcCat.trim() || "Geral",
      price: Number(svcPrice),
      duration: Number(svcDur || 30),
      commissionPct: Number(svcCommVal || 0),
      commissionType: svcCommType,
      active: true,
    };
    const nextServices = editingSvcId
      ? store.services.map((s) => (s.id === editingSvcId ? payload : s))
      : [...store.services, payload];
    update({ ...store, services: nextServices });
    setEditingSvcId(null);
    setShowSvcForm(false);
    setSvcName(""); setSvcDesc(""); setSvcPrice(""); setSvcDur("30"); setSvcCommVal("50");
    setMsg({ type: "ok", text: "Serviço salvo com sucesso!" });
  }

  function editService(s: ExtService) {
    setEditingSvcId(s.id);
    setShowSvcForm(true);
    setSvcName(s.name);
    setSvcDesc(s.description ?? "");
    setSvcCat(s.category ?? "Cabelo");
    setSvcPrice(String(s.price));
    setSvcDur(String(s.duration));
    setSvcCommType(s.commissionType ?? "percent");
    setSvcCommVal(String(s.commissionPct));
  }

  function toggleServiceActive(id: number) {
    update({
      ...store,
      services: store.services.map((s) => (s.id === id ? { ...(s as ExtService), active: (s as ExtService).active === false } : s)),
    });
  }

  function addSubscription() {
    if (!subClient.trim()) return;
    const sub: ClubSubscription = {
      id: Date.now(),
      clientName: subClient.trim(),
      planId: subPlanId,
      status: "ativo",
      usages: [],
    };
    persist({ ...state, subs: [sub, ...state.subs] });
    setSubClient("");
    setMsg({ type: "ok", text: `Assinatura ativada para ${sub.clientName}.` });
  }

  function getAvulsoCommission(name: string): number {
    const s = store.services.find((x) => x.name.toLowerCase() === name.toLowerCase()) as ExtService | undefined;
    if (!s) return 0;
    return s.commissionType === "fixed" ? s.commissionPct : (s.price * s.commissionPct) / 100;
  }

  function registerUsage(subId: number) {
    const sub = state.subs.find((s) => s.id === subId);
    if (!sub) return;
    const now = new Date();
    const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const usesThisMonth = sub.usages.filter((u) => {
      if (u.origin !== "Club") return false;
      const d = new Date(u.dateISO);
      if (Number.isNaN(d.getTime())) return false;
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` === currentYM;
    }).length;
    const monthlyLimit = state.settings.monthlyLimit ?? state.settings.minIntervalDays ?? 4;
    const eligible = sub.status === "ativo";
    const nowISO = new Date().toISOString();
    const nowLabel = new Date().toLocaleString("pt-BR");

    const isExtraVisit = eligible && usesThisMonth >= monthlyLimit;

    const servicesToRun: { name: string; barber: string }[] =
      usageService === "Corte e Barba"
        ? [
            { name: "Corte", barber: usageBarber },
            { name: "Barba", barber: usageBarber2 },
          ]
        : [{ name: usageService, barber: usageBarber }];

    const plano = state.plans.find((x) => x.id === sub.planId);
    const planIncludes = (svc: string) => Boolean(plano && (plano.includedServices || []).includes(svc));
    const coveredItems = servicesToRun.filter((it) => planIncludes(it.name));

    const newUsages: ClubUsage[] = [];
    const newComms: CommissionRecord[] = [];
    let anyClubUsed = false;

    for (const item of servicesToRun) {
      const covered = eligible && !isExtraVisit && planIncludes(item.name);

      const extraServiceName =
        item.name === "Corte"
          ? "Corte Club Extra"
          : item.name === "Barba"
            ? "Barba Club Extra"
            : `${item.name} Club Extra`;

      const registeredServiceName = isExtraVisit ? extraServiceName : item.name;
      const origin: "Club" | "Avulso" = covered ? "Club" : "Avulso";
      let amount: number;
      if (covered && !plano) {
        amount = item.name === "Corte" ? state.settings.corteFixedCommission : state.settings.barbaFixedCommission;
        anyClubUsed = true;
      } else if (covered && plano) {
        const sumPct = coveredItems.reduce((acc, ci) => acc + barberClubPct(ci.barber, plano), 0);
        const denom = sumPct > 0 ? sumPct : 1;
        const potCents = Math.round(((plano.monthlyPrice * (sumPct / Math.max(1, coveredItems.length))) / 100 / clubMonthlyLimit) * 100);
        const idxC = coveredItems.findIndex((ci) => ci.name === item.name);
        const myCents =
          idxC === 0
            ? potCents - coveredItems.slice(1).reduce((acc, ci) => acc + Math.round((potCents * barberClubPct(ci.barber, plano)) / denom), 0)
            : Math.round((potCents * barberClubPct(item.barber, plano)) / denom);
        amount = Math.max(0, myCents) / 100;
        anyClubUsed = true;
      } else {
        amount = getAvulsoCommission(registeredServiceName);
      }

      newUsages.push({
        id: Date.now() + Math.floor(Math.random() * 1000),
        service: registeredServiceName,
        barber: item.barber,
        dateISO: nowISO,
        dateLabel: nowLabel,
        origin,
        commissionValue: amount,
      });

      newComms.push({
        id: Date.now() + Math.floor(Math.random() * 10000) + newComms.length,
        barber: item.barber,
        clientName: sub.clientName,
        service: registeredServiceName,
        origin,
        amount,
        dateLabel: nowLabel,
        paid: false,
      });
    }

    persist({
      ...state,
      subs: state.subs.map((s) =>
        s.id === subId
          ? {
              ...s,
              lastClubUseISO: anyClubUsed ? nowISO : s.lastClubUseISO,
              usages: [...newUsages, ...s.usages],
            }
          : s
      ),
      commissions: [...newComms, ...state.commissions],
    });

    if (sub.status !== "ativo") {
      setMsg({
        type: "warn",
        text: `Assinatura de ${sub.clientName} não está ativa. Cobrado como Avulso com comissão percentual normal.`,
      });
    } else if (usesThisMonth >= monthlyLimit) {
      setMsg({
        type: "warn",
        text: `Limite mensal atingido (${usesThisMonth}/${monthlyLimit} no mês). Registrado como ${usageService} Club Extra com valor e comissão cadastrados.`,
      });
    } else {
      const totalApos = usesThisMonth + (anyClubUsed ? 1 : 0);
      const porProf = newComms.reduce<Record<string, number>>((acc, c) => {
        acc[c.barber] = (acc[c.barber] ?? 0) + c.amount;
        return acc;
      }, {});
      const recebTxt = Object.entries(porProf).map(([n, v]) => `${n}: R$ ${v.toFixed(2)}`).join(" · ") || "—";
      setMsg({
        type: "ok",
        text: `Atendimento Club registrado para ${sub.clientName} (${totalApos}/${monthlyLimit} no mês). A receber — ${recebTxt}.`,
      });
    }
  }

  function markPaid(id: number) {
    persist({
      ...state,
      commissions: state.commissions.map((c) => (c.id === id ? { ...c, paid: true } : c)),
    });
  }

  const [folhaMonth, setFolhaMonth] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [folha, setFolha] = useState<{ released: Record<string, { releasedAt: string; report?: FolhaReport }> }>(() => {
    try {
      if (typeof window === "undefined") return { released: {} };
      const raw = window.localStorage.getItem("barbearia_club_folha_v1");
      const p = raw ? JSON.parse(raw) : null;
      return p && p.released ? p : { released: {} };
    } catch {
      return { released: {} };
    }
  });

  function monthLabel(my: string) {
    const parts = my.split("-");
    return `${parts[1]}/${parts[0]}`;
  }

  function releaseFolha(reenviar?: boolean) {
    const my = folhaMonth;
    if (!my) return;
    const label = monthLabel(my);
    const yr = Number(my.slice(0, 4));
    const mo = Number(my.slice(5, 7));
    const inMonthISO = (iso: string) => {
      const d = new Date(iso);
      return !Number.isNaN(d.getTime()) && d.getFullYear() === yr && d.getMonth() + 1 === mo;
    };
    const inMonthLabel = (dl: string) => {
      const s = String(dl || "");
      const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
      if (m) return m[2] + "/" + m[3] === label;
      return s.includes(label);
    };
    const clubRows: { d: string; cli: string; svc: string; bar: string; val: number }[] = [];
    for (const sub of state.subs) {
      for (const u of sub.usages || []) {
        if (u.origin === "Club" && inMonthISO(u.dateISO)) {
          clubRows.push({ d: u.dateLabel, cli: sub.clientName, svc: u.service, bar: u.barber, val: Number(u.commissionValue || 0) });
        }
      }
    }
    const clubComms = state.commissions.filter((c) => c.origin === "Club" && inMonthLabel(c.dateLabel));
    const avulsoRows = state.commissions.filter((c) => c.origin === "Avulso" && inMonthLabel(c.dateLabel)).map((c) => ({ d: c.dateLabel, cli: c.clientName, svc: c.service, bar: c.barber, val: Number(c.amount || 0), st: c.paid ? "Pago" : "Pendente" }));
    const prodRows = state.commissions.filter((c) => c.origin === "Produto" && inMonthLabel(c.dateLabel)).map((c) => ({ d: c.dateLabel, cli: c.clientName, svc: c.service, bar: c.barber, val: Number(c.amount || 0), st: c.paid ? "Pago" : "Pendente" }));
    const nomes = Array.from(new Set([...clubRows.map((u) => u.bar), ...clubComms.map((c) => c.barber)]));
    const conf = nomes.map((name) => {
      const usosB = clubRows.filter((u) => u.bar === name);
      const commsB = clubComms.filter((c) => c.barber === name);
      const esperado = usosB.reduce((a, b) => a + b.val, 0);
      const registrado = commsB.reduce((a, b) => a + Number(b.amount || 0), 0);
      const dif = Math.round((esperado - registrado) * 100) / 100;
      return { name, usos: usosB.length, comms: commsB.length, esperado, registrado, dif, ok: usosB.length === commsB.length && Math.abs(dif) < 0.005 };
    });
    const report = {
      label,
      sentAt: new Date().toISOString(),
      conf,
      clubRows,
      avulsoRows,
      prodRows,
      totals: {
        club: clubComms.reduce((a, b) => a + Number(b.amount || 0), 0),
        avulso: avulsoRows.reduce((a, b) => a + b.val, 0),
        prod: prodRows.reduce((a, b) => a + b.val, 0),
        geral: 0,
      },
    };
    report.totals.geral = report.totals.club + report.totals.avulso + report.totals.prod;
    const next = { ...folha, released: { ...folha.released, [my]: { releasedAt: folha.released[my]?.releasedAt || new Date().toISOString(), report } } };
    setFolha(next);
    try {
      window.localStorage.setItem("barbearia_club_folha_v1", JSON.stringify(next));
    } catch {}
    try {
      void createClient().from("admin_notifications").insert({
        type: "folha_club",
        title: reenviar ? "Relatório de comissões reenviado" : "Folha Club liberada",
        message: reenviar ? `Relatório de comissões de ${label} reenviado ao colaborador.` : `Folha Club de ${label} liberada \u2014 relat\u00f3rio de comiss\u00f5es dispon\u00edvel no portal.`,
        read: false,
        target_tab: "colaboradores",
      });
    } catch {}
  }

  function reopenFolha() {
    const my = folhaMonth;
    if (!my) return;
    const nextReleased = { ...folha.released };
    delete nextReleased[my];
    const next = { ...folha, released: nextReleased };
    setFolha(next);
    try {
      window.localStorage.setItem("barbearia_club_folha_v1", JSON.stringify(next));
    } catch {}
  }

  const summaryByBarber = useMemo(() => {
    const map: Record<string, { club: number; avulso: number; pendente: number }> = {};
    for (const c of state.commissions) {
      if (!map[c.barber]) map[c.barber] = { club: 0, avulso: 0, pendente: 0 };
      if (c.origin === "Club") map[c.barber].club += c.amount;
      else map[c.barber].avulso += c.amount;
      if (!c.paid) map[c.barber].pendente += c.amount;
    }
    return map;
  }, [state.commissions]);

  return (
    <div className="space-y-5">
      {!onlyCommissions && (
      <div className="flex flex-wrap gap-2">
        {[
          { id: "assinantes", label: "Assinantes (4/mês)", icon: <Users className="w-4 h-4" /> },
          { id: "planos", label: "Planos Club", icon: <Crown className="w-4 h-4" /> },
          { id: "servicos", label: `Serviços (${store.services.length})`, icon: <Scissors className="w-4 h-4" /> },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
              subTab === t.id ? "bg-[#D4AF37] text-zinc-950 border-[#F3D066]" : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-[#D4AF37]/50"
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      )}

      {msg && (
        <div className={`px-4 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${msg.type === "warn" ? "bg-amber-500/10 border-amber-500/40 text-amber-300" : "bg-emerald-500/10 border-emerald-500/40 text-emerald-300"}`}>
          {msg.type === "warn" ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{msg.text}</span>
        </div>
      )}

      {/* SERVIÇOS */}
      {subTab === "servicos" && (
        <div className="space-y-5">
          {!showSvcForm && (
            <button
              onClick={() => { setEditingSvcId(null); setSvcName(""); setSvcDesc(""); setSvcPrice(""); setSvcDur("30"); setSvcCommVal("50"); setShowSvcForm(true); }}
              className="bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold px-5 py-2.5 rounded-xl text-sm flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {initialTab === "planos" ? "Adicionar Club" : "Adicionar Serviço"}
            </button>
          )}

          {showSvcForm && (
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-3">
              <h3 className="font-bold text-lg text-[#E5C158]">{editingSvcId ? "Editar Serviço" : "Cadastrar Novo Serviço"}</h3>
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="text-zinc-400">Nome do serviço</span>
                  <input value={svcName} onChange={(e) => setSvcName(e.target.value)} placeholder="Ex: Corte" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-zinc-400">Valor cobrado (R$)</span>
                  <input value={svcPrice} onChange={(e) => setSvcPrice(e.target.value)} placeholder="0.00" type="number" step="0.01" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="text-zinc-400">Duração (min)</span>
                  <input value={svcDur} onChange={(e) => setSvcDur(e.target.value)} placeholder="30" type="number" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
                </label>
              </div>
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="text-zinc-400">Descrição (opcional)</span>
                  <input value={svcDesc} onChange={(e) => setSvcDesc(e.target.value)} placeholder="Detalhes do serviço" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" />
                </label>
                <label className="block">
                  <span className="text-zinc-400">Tipo de comissão</span>
                  <select value={svcCommType} onChange={(e) => setSvcCommType(e.target.value as "percent" | "fixed")} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs">
                    <option value="percent">Percentual (%)</option>
                    <option value="fixed">Valor Fixo (R$)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-zinc-400">{svcCommType === "percent" ? "Comissão (%)" : "Comissão fixa (R$)"}</span>
                  <input value={svcCommVal} onChange={(e) => setSvcCommVal(e.target.value)} type="number" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" />
                </label>
              </div>
              <div className="flex gap-2">
                <button onClick={saveService} className="bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold px-5 py-2.5 rounded-xl text-sm cursor-pointer">
                  {editingSvcId ? "Salvar Alterações" : "Salvar Serviço"}
                </button>
                <button onClick={() => { setEditingSvcId(null); setShowSvcForm(false); }} className="px-4 py-2.5 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[...store.services].filter((x) => initialTab === "planos" ? x.name.toLowerCase().includes("club") : true).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((raw) => {
              const s = raw as ExtService;
              const isFixed = s.commissionType === "fixed";
              const commReais = isFixed ? s.commissionPct : (s.price * s.commissionPct) / 100;
              const active = s.active !== false;
              return (
                <div key={s.id} className={`bg-zinc-900/90 border rounded-2xl p-4 space-y-2 ${active ? "border-zinc-800" : "border-red-500/30 opacity-60"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-sm">{s.name}</h4>
                      <p className="text-[11px] text-zinc-400">{s.duration} min</p>
                    </div>
                    <span className="text-base font-extrabold text-[#E5C158]">R$ {s.price.toFixed(2)}</span>
                  </div>
                  <p className="text-xs text-zinc-300">
                    Comissão: <strong className="text-emerald-400">{isFixed ? `R$ ${s.commissionPct.toFixed(2)} fixo` : `${s.commissionPct}% (R$ ${commReais.toFixed(2)})`}</strong>
                  </p>
                  <div className="flex gap-2 pt-2 border-t border-zinc-800">
                    <button onClick={() => editService(s)} className="flex-1 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs flex items-center justify-center gap-1 cursor-pointer"><Edit3 className="w-3.5 h-3.5" /> Editar</button>
                    <button onClick={() => toggleServiceActive(s.id)} className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs cursor-pointer"><Power className={`w-3.5 h-3.5 ${active ? "text-emerald-400" : "text-red-400"}`} /></button>
                    <button onClick={() => update({ ...store, services: store.services.filter((x) => x.id !== s.id) })} className="px-3 py-1.5 rounded-lg bg-zinc-800 text-red-400 text-xs cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PLANOS CLUB + CONFIGURAÇÃO DE COMISSÃO FIXA */}
      {subTab === "planos" && (
        <div className="space-y-5">
          <div className="bg-zinc-900/90 border border-[#D4AF37]/30 rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="font-bold text-base text-[#E5C158]">Comissão Club — por plano e uso</h3>
              <p className="text-xs text-zinc-400">Comissão por uso = preço do plano × % ÷ limite mensal. Vale para todos os planos, inclusive os criados depois. Alterações valem para os próximos lançamentos.</p>
            </div>
            <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3 space-y-2">
              <span className="text-xs text-zinc-400 font-semibold">Comissão Club (%) — padrão de todos os planos</span>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => persist({ ...state, settings: { ...state.settings, clubCommissionPct: Math.max(0, (state.settings.clubCommissionPct ?? 40) - 1) } })} className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-700 font-bold text-lg cursor-pointer hover:border-emerald-500/50">−</button>
                <span className="w-16 text-center text-2xl font-extrabold text-emerald-400">{state.settings.clubCommissionPct ?? 40}%</span>
                <button onClick={() => persist({ ...state, settings: { ...state.settings, clubCommissionPct: Math.min(100, (state.settings.clubCommissionPct ?? 40) + 1) } })} className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-700 font-bold text-lg cursor-pointer hover:border-emerald-500/50">+</button>
                {[30, 35, 40, 45, 50].map((v) => (
                  <button key={v} onClick={() => persist({ ...state, settings: { ...state.settings, clubCommissionPct: v } })} className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${(state.settings.clubCommissionPct ?? 40) === v ? "bg-emerald-500 text-black border-emerald-400" : "bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-emerald-500/40"}`}>{v}%</button>
                ))}
              </div>
              <p className="text-[11px] text-zinc-500">Ex.: Corte Barba Club R$ 129,90 × 40% ÷ 4 usos = R$ 12,99 por atendimento · Barba/Corte Club R$ 89,90 × 40% ÷ 4 = R$ 8,99. Cada plano pode ter % próprio no botão Editar. Colaborador com % próprio: defina em Colaboradores → Editar (o card mostra o valor).</p>
            </div>
            <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3 space-y-2">
              <span className="text-xs text-zinc-400 font-semibold">Limite mensal por assinante — a partir do uso seguinte, cobra Club Extra (valor configurável no cadastro do serviço)</span>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => setClubMonthlyLimit(clubMonthlyLimit - 1)} disabled={clubMonthlyLimit <= 1} className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-700 font-bold text-lg cursor-pointer hover:border-[#F3D066]/50 disabled:opacity-40">−</button>
                <span className="w-12 text-center text-2xl font-extrabold text-[#F3D066]">{clubMonthlyLimit}</span>
                <button onClick={() => setClubMonthlyLimit(clubMonthlyLimit + 1)} className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-700 font-bold text-lg cursor-pointer hover:border-[#F3D066]/50">+</button>
                <span className="text-[11px] text-zinc-500 ml-1">Atalhos:</span>
                {[4, 5, 6, 8].map((v) => (
                  <button key={v} onClick={() => setClubMonthlyLimit(v)} className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${clubMonthlyLimit === v ? "bg-[#D4AF37] text-zinc-950 border-[#F3D066]" : "bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-[#D4AF37]/50"}`}>{v}/mês</button>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3 space-y-2">
            <button onClick={() => setPerBarberOpen((v) => !v)} className="w-full flex items-center justify-between gap-2 text-xs text-zinc-400 font-semibold cursor-pointer hover:text-zinc-200">
              <span>Comissão Club por colaborador (opcional) — % diferenciado para quem você escolher</span>
              <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold shrink-0 ${perBarberOpen ? "border-emerald-500/50 text-emerald-300" : "border-zinc-700 text-zinc-400"}`}>{perBarberOpen ? "Fechar ▲" : "Abrir ▼"}</span>
            </button>
            {perBarberOpen && (
            <>
            <div className="space-y-2">
              {store.barbers.map((bb) => {
                const pct = bb.clubCommissionPct;
                const de = pct ?? state.settings.clubCommissionPct ?? 40;
                return (
                  <div key={bb.id} className="bg-zinc-900/60 border border-zinc-800 rounded-lg px-3 py-2 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white w-28">{bb.name}</span>
                      <span className={`text-xs font-bold ${pct != null ? "text-emerald-400" : "text-zinc-500"}`}>{pct != null ? `${pct}% próprio` : "padrão"}</span>
                      <button onClick={() => update({ ...store, barbers: store.barbers.map((x) => (x.id === bb.id ? { ...x, clubCommissionPct: Math.max(0, de - 1) } : x)) })} className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-700 font-bold text-lg cursor-pointer hover:border-emerald-500/50">−</button>
                      <button onClick={() => update({ ...store, barbers: store.barbers.map((x) => (x.id === bb.id ? { ...x, clubCommissionPct: Math.min(100, de + 1) } : x)) })} className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-700 font-bold text-lg cursor-pointer hover:border-emerald-500/50">+</button>
                      {[30, 35, 40, 45, 50].map((v) => (
                        <button key={v} onClick={() => update({ ...store, barbers: store.barbers.map((x) => (x.id === bb.id ? { ...x, clubCommissionPct: v } : x)) })} className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${pct === v ? "bg-emerald-500 text-black border-emerald-400" : "bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-emerald-500/40"}`}>{v}%</button>
                      ))}
                      <button onClick={() => update({ ...store, barbers: store.barbers.map((x) => (x.id === bb.id ? { ...x, clubCommissionPct: undefined } : x)) })} className="px-2.5 py-1 rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-400 text-[11px] font-semibold cursor-pointer hover:text-zinc-200">Usar padrão</button>
                    </div>
                    <p className="text-[10px] text-zinc-500">{barberClubLine(bb)}</p>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-zinc-500">Sem % próprio, vale o % do plano (ou o geral). Salva na hora no cadastro — o card em Colaboradores e a comissão dos próximos lançamentos acompanham.</p>
            </>
            )}
          </div>
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base text-[#E5C158]">Planos do Clube</h3>
            <button onClick={() => openPlanModal()} className="bg-[#D4AF37] text-zinc-950 font-bold px-4 py-2 rounded-xl text-xs cursor-pointer">+ Novo Plano</button>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {state.plans.map((p) => (
              <div key={p.id} className={`bg-zinc-900/90 border rounded-2xl p-5 space-y-2 ${p.active === false ? "border-zinc-800 opacity-60" : "border-[#D4AF37]/25"}`}>
                <div className="flex items-center justify-between">
                  <h4 className="font-extrabold text-lg text-[#E5C158] flex items-center gap-2"><Crown className="w-5 h-5" /> {p.name}</h4>
                  <span className="text-xl font-extrabold text-white">R$ {p.monthlyPrice.toFixed(2)}<span className="text-xs text-zinc-400">/mês</span></span>
                </div>
                <p className="text-xs text-zinc-400">{p.description.replace(/\(limite de 1 uso a cada 7 dias\)/i, "(4 atendimentos por mês; R$ 10,00/extra)")}</p>
                <p className="text-xs text-emerald-400">{planCommissionText(p)}</p>
                {p.active === false && <span className="inline-block text-[10px] font-bold uppercase bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded">Inativo — oculto no /club</span>}
                <div className="flex gap-2 pt-1">
                  <button onClick={() => openPlanModal(p)} className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold cursor-pointer">✏️ Editar</button>
                  <button onClick={() => deletePlan(p.id)} className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-red-900/40 text-red-300 text-xs font-semibold cursor-pointer">🗑️ Excluir</button>
                </div>
              </div>
            ))}
          </div>

          {planModalOpen && (
            <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
              <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-6 max-w-md w-full space-y-3">
                <h4 className="font-bold text-lg text-[#E5C158]">{planDraftId ? "Editar Plano" : "Novo Plano Club"}</h4>
                <label className="block text-xs"><span className="text-zinc-400">Nome do plano *</span><input value={planName} onChange={(e) => setPlanName(e.target.value)} placeholder="Ex: Combo Premium" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2" /></label>
                <label className="block text-xs"><span className="text-zinc-400">Preço mensal (R$) *</span><input value={planPrice} onChange={(e) => setPlanPrice(e.target.value)} type="number" step="0.01" min="0" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2" /></label>
                <label className="block text-xs"><span className="text-zinc-400">Descrição (aparece no /club)</span><textarea value={planDesc} onChange={(e) => setPlanDesc(e.target.value)} rows={2} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2" /></label>
                <div className="text-xs space-y-1.5">
                  <span className="text-zinc-400">Serviços incluídos (o que o plano cobre por mês)</span>
                  <div className="flex gap-2">
                    {["Corte", "Barba"].map((s) => (
                      <button key={s} type="button" onClick={() => setPlanIncluded(planIncluded.includes(s) ? planIncluded.filter((x) => x !== s) : [...planIncluded, s])} className={`px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer ${planIncluded.includes(s) ? "bg-emerald-500 text-black border-emerald-400" : "bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-emerald-500/40"}`}>{s}</button>
                    ))}
                  </div>
                </div>
                <label className="block text-xs"><span className="text-zinc-400">Comissão (%) deste plano — vazio = usa o padrão</span><input value={planPct} onChange={(e) => setPlanPct(e.target.value)} type="number" min="0" max="100" placeholder="Ex: 40" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2" /></label>
                <label className="flex items-center gap-2 text-xs cursor-pointer"><input type="checkbox" checked={planActive} onChange={(e) => setPlanActive(e.target.checked)} /> Ativo (visível na página /club)</label>
                <div className="flex gap-2 justify-end pt-1">
                  <button onClick={() => setPlanModalOpen(false)} className="px-3 py-2 rounded-lg bg-zinc-800 text-xs font-bold cursor-pointer">Cancelar</button>
                  <button onClick={savePlan} className="px-3 py-2 rounded-lg bg-[#D4AF37] text-zinc-950 text-xs font-bold cursor-pointer">Salvar plano</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ASSINANTES & REGRA DOS 7 DIAS */}
      {subTab === "assinantes" && (
        <div className="space-y-4">
          <ClubRequestsAdminPanel />
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 flex flex-wrap gap-2 items-center">
            <input value={subClient} onChange={(e) => setSubClient(e.target.value)} placeholder="Nome do assinante" className="flex-1 min-w-[160px] bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            <select value={subPlanId} onChange={(e) => setSubPlanId(e.target.value as "barba" | "corte" | "combo")} className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs">
              {state.plans.map((p) => <option key={p.id} value={p.id}>{p.name} (R$ {p.monthlyPrice.toFixed(2)})</option>)}
            </select>
            <button onClick={addSubscription} className="bg-[#D4AF37] text-zinc-950 font-bold px-4 py-2 rounded-xl text-xs cursor-pointer">+ Ativar Assinatura</button>
          </div>

          <div className="flex flex-wrap gap-2 items-center text-xs bg-zinc-950/60 border border-zinc-800 p-3 rounded-xl">
            <span className="text-zinc-400">Serviço:</span>
            <select value={usageService} onChange={(e) => setUsageService(e.target.value as typeof usageService)} className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1">
              <option value="Corte">Corte</option>
              <option value="Barba">Barba</option>
              <option value="Corte e Barba">Corte e Barba</option>
            </select>
            <select value={usageBarber} onChange={(e) => setUsageBarber(e.target.value)} className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1">
              {store.barbers.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
            </select>
            {usageService === "Corte e Barba" && (
              <select value={usageBarber2} onChange={(e) => setUsageBarber2(e.target.value)} className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1">
                {store.barbers.map((b) => <option key={b.id} value={b.name}>Barba: {b.name}</option>)}
              </select>
            )}
          </div>

          {state.subs.map((sub) => {
            const now = new Date();
            const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
            const usesThisMonth = sub.usages.filter((u) => {
              if (u.origin !== "Club") return false;
              const d = new Date(u.dateISO);
              if (Number.isNaN(d.getTime())) return false;
              return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` === currentYM;
            }).length;
            const blocked = usesThisMonth >= clubMonthlyLimit;
            const restam = Math.max(0, clubMonthlyLimit - usesThisMonth);
            return (
              <div key={sub.id} className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <p className="font-bold text-sm">{sub.clientName} <span className="text-xs text-[#E5C158]">· {state.plans.find((x) => x.id === sub.planId)?.name ?? "Plano removido"}</span></p>
                    <p className={`text-[11px] ${blocked ? "text-amber-300" : "text-emerald-400"}`}>
                      {blocked ? `Limite mensal atingido (${usesThisMonth}/${clubMonthlyLimit} no mês) — próximo uso será cobrado como ${sub.planId === "barba" ? "Barba Club Extra" : sub.planId === "corte" ? "Corte Club Extra" : "Corte e Barba Club Extra"}` : `Benefício Club disponível (${usesThisMonth}/${clubMonthlyLimit} no mês)`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={(sub as any).status || "ativa"}
                      onChange={(e) => persist({ ...state, subs: state.subs.map((x) => x.id === sub.id ? { ...x, status: e.target.value } as any : x) })}
                      className="bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs text-zinc-200 cursor-pointer"
                    >
                      <option value="ativa">Ativo</option>
                      <option value="pendente">Pendente</option>
                      <option value="atraso">Em atraso</option>
                      <option value="suspensa">Suspenso</option>
                      <option value="cancelada">Cancelado</option>
                    </select>
                    <button onClick={() => registerUsage(sub.id)} className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer ${blocked ? "bg-amber-500 text-zinc-950" : "bg-emerald-500 text-zinc-950"}`}>
                      {blocked ? "Registrar Uso Extra (R$ 10,00)" : "Registrar Uso Club"}
                    </button>
                    <button
                      type="button"
                      onClick={() => persist({ ...state, subs: state.subs.filter((x) => x.id !== sub.id) })}
                      className="px-2.5 py-1.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-400 text-xs font-semibold hover:bg-red-500/25 cursor-pointer"
                    >
                      Remover
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* COMISSÕES */}
      {subTab === "comissoes" && (() => {
        const totalAvulso = state.commissions.filter((c) => c.origin === "Avulso").reduce((a, b) => a + b.amount, 0);
        const totalClub = state.commissions.filter((c) => c.origin === "Club").reduce((a, b) => a + b.amount, 0);
        const totalGeral = totalAvulso + totalClub;
        return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4">
              <p className="text-xs text-zinc-400">Total Comissões Avulsas</p>
              <p className="text-2xl font-extrabold text-zinc-100 mt-1">R$ {totalAvulso.toFixed(2)}</p>
            </div>
            <div className="bg-zinc-900/90 border border-emerald-500/30 rounded-2xl p-4">
              <p className="text-xs text-emerald-300">Total Comissões Club</p>
              <p className="text-2xl font-extrabold text-emerald-400 mt-1">R$ {totalClub.toFixed(2)}</p>
            </div>
            <div className="bg-zinc-900/90 border border-[#D4AF37]/40 rounded-2xl p-4">
              <p className="text-xs text-[#F3D066]">Total Geral do Período</p>
              <p className="text-2xl font-extrabold text-[#E5C158] mt-1">R$ {totalGeral.toFixed(2)}</p>
            </div>
          </div>
          <div className="bg-zinc-900/90 border border-[#D4AF37]/40 rounded-2xl p-4 space-y-3">
            <h4 className="font-bold text-sm text-[#E5C158]">{"Folha Club \u2014 Fechamento Mensal"}</h4>
            <p className="text-[11px] text-zinc-400">{"Contabilidade de comiss\u00f5es Club do m\u00eas. Ao liberar, os colaboradores passam a ver as comiss\u00f5es daquele m\u00eas no portal."}</p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={Number(folhaMonth.slice(5, 7))}
                onChange={(e) => setFolhaMonth(folhaMonth.slice(0, 4) + "-" + String(e.target.value).padStart(2, "0"))}
                className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-100 cursor-pointer"
              >
                {MESES_FOLHA.map((m, i) => (
                  <option key={m} value={i + 1}>{m}</option>
                ))}
              </select>
              <select
                value={Number(folhaMonth.slice(0, 4))}
                onChange={(e) => setFolhaMonth(String(e.target.value) + folhaMonth.slice(4))}
                className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-100 cursor-pointer"
              >
                {ANOS_FOLHA.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
              {folha.released[folhaMonth] ? (
                <span className="text-xs text-emerald-300 font-semibold">{"Liberada em " + new Date(folha.released[folhaMonth].releasedAt).toLocaleString("pt-BR")}</span>
              ) : (
                <span className="text-[11px] text-zinc-500">{"Confira a contagem e o relat\u00f3rio abaixo antes de liberar."}</span>
              )}
            </div>
            {(() => {
              const label = monthLabel(folhaMonth);
              const yr = Number(folhaMonth.slice(0, 4));
              const mo = Number(folhaMonth.slice(5, 7));
              const inMonthISO = (iso: string) => {
                const d = new Date(iso);
                return !Number.isNaN(d.getTime()) && d.getFullYear() === yr && d.getMonth() + 1 === mo;
              };
              const inMonthLabel = (dl: string) => {
                const s = String(dl || "");
                const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
                if (m) return m[2] + "/" + m[3] === label;
                return s.includes(label);
              };
              const clubUsages: { d: string; cli: string; svc: string; bar: string; val: number }[] = [];
              for (const sub of state.subs) {
                for (const u of sub.usages || []) {
                  if (u.origin === "Club" && inMonthISO(u.dateISO)) {
                    clubUsages.push({ d: u.dateLabel, cli: sub.clientName, svc: u.service, bar: u.barber, val: Number(u.commissionValue || 0) });
                  }
                }
              }
              const clubComms = state.commissions.filter((c) => c.origin === "Club" && inMonthLabel(c.dateLabel));
              const avulsoComms = state.commissions.filter((c) => c.origin === "Avulso" && inMonthLabel(c.dateLabel));
              const prodComms = state.commissions.filter((c) => c.origin === "Produto" && inMonthLabel(c.dateLabel));
              const comRow = (c: CommissionRecord) => ({ d: c.dateLabel, cli: c.clientName, svc: c.service, bar: c.barber, val: Number(c.amount || 0), st: c.paid ? "Pago" : "Pendente" });
              const avulsoRows = avulsoComms.map(comRow);
              const prodRows = prodComms.map(comRow);
              const nomes = Array.from(new Set([...clubUsages.map((u) => u.bar), ...clubComms.map((c) => c.barber), ...avulsoRows.map((r) => r.bar), ...prodRows.map((r) => r.bar)]));
              const conf = nomes.map((name) => {
                const usosB = clubUsages.filter((u) => u.bar === name);
                const commsB = clubComms.filter((c) => c.barber === name);
                const esperado = usosB.reduce((a, b) => a + b.val, 0);
                const registrado = commsB.reduce((a, b) => a + Number(b.amount || 0), 0);
                const dif = Math.round((esperado - registrado) * 100) / 100;
                return { name, usos: usosB.length, comms: commsB.length, esperado, registrado, dif, ok: usosB.length === commsB.length && Math.abs(dif) < 0.005 };
              });
              const naoBate = conf.filter((b) => !b.ok).length;
              const totalClubReg = clubComms.reduce((a, b) => a + Number(b.amount || 0), 0);
              const totalAvulso = avulsoRows.reduce((a, b) => a + b.val, 0);
              const totalProd = prodRows.reduce((a, b) => a + b.val, 0);
              const totalGeralF = totalClubReg + totalAvulso + totalProd;
              const listaDetalhe = (titulo: string, rows: { d: string; cli: string; svc: string; bar: string; val: number; st?: string }[], cor: string) => (
                <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3 space-y-1">
                  <h5 className="text-[11px] font-bold text-[#E5C158] uppercase tracking-wide">{titulo + " (" + rows.length + ")"}</h5>
                  {rows.length === 0 ? (
                    <p className="text-[11px] text-zinc-600">Nenhum registro no mês.</p>
                  ) : (
                    rows.map((r, i) => (
                      <div key={i} className="flex flex-wrap justify-between gap-2 text-[11px] border-b border-zinc-800/60 pb-1">
                        <span className="text-zinc-300">{String(r.d || "").slice(0, 10)} · {r.cli} · {r.svc} · <strong>{r.bar}</strong>{r.st ? " · " + r.st : ""}</span>
                        <strong className={cor}>R$ {r.val.toFixed(2)}</strong>
                      </div>
                    ))
                  )}
                </div>
              );
              const csvRows = () => {
                const rows: string[][] = [["Origem", "Data", "Cliente", "Serviço", "Barbeiro", "Valor (R$)", "Status"]];
                for (const u of clubUsages) rows.push(["Club", u.d, u.cli, u.svc, u.bar, u.val.toFixed(2), "Fechado na folha"]);
                for (const r of avulsoRows) rows.push(["Avulso", r.d, r.cli, r.svc, r.bar, r.val.toFixed(2), r.st || ""]);
                for (const r of prodRows) rows.push(["Produto", r.d, r.cli, r.svc, r.bar, r.val.toFixed(2), r.st || ""]);
                return rows;
              };
              const baixarCSV = () => {
                try {
                  const csv = csvRows().map((r) => r.map((cell) => '"' + String(cell).replace(/"/g, '""') + '"').join(";")).join("\n");
                  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(blob);
                  a.download = "folha_club_" + folhaMonth + ".csv";
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  URL.revokeObjectURL(a.href);
                } catch {}
              };
              const imprimir = () => {
                try {
                  const esc = (s: unknown) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                  const tr = (cells: string[], head = false) => "<tr>" + cells.map((c) => (head ? "<th>" + esc(c) + "</th>" : "<td>" + esc(c) + "</td>")).join("") + "</tr>";
                  const L: string[] = [];
                  L.push('<html><head><meta charset="utf-8"><title>Folha Club ' + esc(label) + '</title><style>body{font-family:Arial,Helvetica,sans-serif;margin:24px;color:#111}h1{font-size:18px}h2{font-size:13px;margin-top:16px}table{border-collapse:collapse;width:100%;margin-top:6px}th,td{border:1px solid #999;padding:4px 6px;font-size:11px;text-align:left}th{background:#eee}.tot{font-weight:bold;margin-top:14px}</style></head><body>');
                  L.push("<h1>Folha Club — " + esc(label) + "</h1>");
                  L.push("<h2>Conferência da contagem</h2>");
                  L.push("<table><tbody>");
                  L.push(tr(["Barbeiro", "Usos Club", "Comissões registradas", "Esperado (R$)", "Registrado (R$)", "Diferença (R$)", "Status"], true));
                  for (const b of conf) L.push(tr([b.name, String(b.usos), String(b.comms), b.esperado.toFixed(2), b.registrado.toFixed(2), b.dif.toFixed(2), b.ok ? "BATE ✓" : "NAO BATE ✗"]));
                  L.push("</tbody></table>");
                  L.push("<h2>Atendimentos Club (" + clubUsages.length + ")</h2>");
                  L.push("<table><tbody>");
                  L.push(tr(["Data", "Cliente", "Serviço", "Barbeiro", "Valor (R$)"], true));
                  for (const u of clubUsages) L.push(tr([u.d, u.cli, u.svc, u.bar, u.val.toFixed(2)]));
                  L.push("</tbody></table>");
                  L.push("<h2>Comissões Avulsas (" + avulsoRows.length + ")</h2>");
                  L.push("<table><tbody>");
                  L.push(tr(["Data", "Cliente", "Serviço", "Barbeiro", "Valor (R$)", "Status"], true));
                  for (const r of avulsoRows) L.push(tr([r.d, r.cli, r.svc, r.bar, r.val.toFixed(2), r.st || ""]));
                  L.push("</tbody></table>");
                  L.push("<h2>Produtos vendidos (" + prodRows.length + ")</h2>");
                  L.push("<table><tbody>");
                  L.push(tr(["Data", "Cliente", "Produto", "Barbeiro", "Valor (R$)", "Status"], true));
                  for (const r of prodRows) L.push(tr([r.d, r.cli, r.svc, r.bar, r.val.toFixed(2), r.st || ""]));
                  L.push("</tbody></table>");
                  L.push('<p class="tot">Totais de ' + esc(label) + " — Club: R$ " + totalClubReg.toFixed(2) + " | Avulso: R$ " + totalAvulso.toFixed(2) + " | Produtos: R$ " + totalProd.toFixed(2) + " | Geral: R$ " + totalGeralF.toFixed(2) + "</p>");
                  L.push("</body></html>");
                  const w = window.open("", "_blank");
                  if (!w) return;
                  w.document.write(L.join(""));
                  w.document.close();
                  w.focus();
                  w.print();
                } catch {}
              };
              return (
                <div className="space-y-3">
                  <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-3 space-y-1.5">
                    <h5 className="text-[11px] font-bold text-[#E5C158] uppercase tracking-wide">Conferência da contagem</h5>
                    {conf.length === 0 && (
                      <p className="text-[11px] text-zinc-500">Nenhuma movimentação registrada em {label} — você ainda pode liberar o mês vazio.</p>
                    )}
                    {conf.map((b) => (
                      <div key={b.name} className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-zinc-900 border border-zinc-800 px-3 py-2 rounded-lg">
                        <span className="font-bold text-white">{b.name}</span>
                        <div className="flex flex-wrap items-center gap-2 text-zinc-400">
                          <span>{b.usos} usos Club</span>
                          <span>Esperado R$ {b.esperado.toFixed(2)}</span>
                          <span>Registrado R$ {b.registrado.toFixed(2)} ({b.comms} comiss.)</span>
                          {b.ok ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold">Bate ✓</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-red-300 font-bold">Não bate ✗ (dif. R$ {Math.abs(b.dif).toFixed(2)})</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="grid sm:grid-cols-1 lg:grid-cols-3 gap-3">
                    {listaDetalhe("Atendimentos Club", clubUsages, "text-emerald-400")}
                    {listaDetalhe("Comissões Avulsas", avulsoRows, "text-amber-300")}
                    {listaDetalhe("Produtos Vendidos", prodRows, "text-sky-300")}
                  </div>
                  <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
                    <div className="flex flex-wrap gap-2 text-zinc-400">
                      <span>Club: <strong className="text-emerald-400">R$ {totalClubReg.toFixed(2)}</strong></span>
                      <span>Avulso: <strong className="text-amber-300">R$ {totalAvulso.toFixed(2)}</strong></span>
                      <span>Produtos: <strong className="text-sky-300">R$ {totalProd.toFixed(2)}</strong></span>
                      <span>Geral: <strong className="text-[#F3D066]">R$ {totalGeralF.toFixed(2)}</strong></span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={baixarCSV} className="px-3 py-1.5 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-bold cursor-pointer">Baixar CSV</button>
                      <button onClick={imprimir} className="px-3 py-1.5 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-bold cursor-pointer">Imprimir / PDF</button>
                    </div>
                  </div>
                  {folha.released[folhaMonth] ? (
                    <div className="pt-1 space-y-2">
                      <p className="text-[11px] text-emerald-300">{"Relatório de " + label + " enviado ao colaborador em " + new Date(folha.released[folhaMonth].releasedAt).toLocaleString("pt-BR") + "."}</p>
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => releaseFolha(true)} className="px-3 py-1.5 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-bold cursor-pointer">Reenviar relatório atualizado</button>
                        <button onClick={reopenFolha} className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-red-500/40 text-red-300 text-xs font-bold cursor-pointer">Reabrir mês</button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-1">
                      {naoBate > 0 && (
                        <p className="text-[11px] text-amber-300 mb-2">⚠ Contagem não bate para {naoBate} barbeiro(s) — revise antes de liberar.</p>
                      )}
                      <button onClick={() => releaseFolha()} className="px-4 py-2 rounded-xl bg-[#D4AF37] text-zinc-950 text-sm font-bold cursor-pointer">{"Liberar e enviar relatório de " + label + " ao colaborador ✓"}</button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {store.barbers.map((b) => {
              const data = summaryByBarber[b.name] ?? { club: 0, avulso: 0, pendente: 0 };
              const totalBarber = data.club + data.avulso;
              return (
                <div key={b.id} className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 space-y-1">
                  <h4 className="font-bold text-base text-white">{b.name}</h4>
                  <p className="text-[11px] text-zinc-500">{barberClubLine(b)}</p>
                  <p className="text-xs text-zinc-400">Club: <strong className="text-emerald-400">R$ {data.club.toFixed(2)}</strong></p>
                  <p className="text-xs text-zinc-400">Avulso: <strong className="text-zinc-200">R$ {data.avulso.toFixed(2)}</strong></p>
                  <p className="text-xs text-zinc-400">Total gerado: <strong className="text-[#F3D066]">R$ {totalBarber.toFixed(2)}</strong></p>
                  <p className="text-lg font-extrabold text-[#E5C158] pt-1 border-t border-zinc-800">Pendente: R$ {data.pendente.toFixed(2)}</p>
                </div>
              );
            })}
          </div>

          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 space-y-2">
            <h4 className="font-bold text-sm text-[#E5C158]">Histórico Individual de Comissões ({state.commissions.length})</h4>
            {state.commissions.map((c) => (
              <div key={c.id} className="flex flex-wrap justify-between items-center gap-2 text-xs bg-zinc-950/60 border border-zinc-800 px-3 py-2 rounded-lg">
                <span><strong>{c.barber}</strong> · {c.service} ({c.clientName}) · <span className={c.origin === "Club" ? "text-emerald-400" : "text-amber-300"}>{c.origin}</span> · {c.dateLabel}</span>
                <div className="flex items-center gap-2">
                  <strong className="text-[#E5C158]">R$ {c.amount.toFixed(2)}</strong>
                  {c.paid ? (
                    <span className="text-emerald-400 font-semibold">Pago</span>
                  ) : (
                    <button onClick={() => markPaid(c.id)} className="px-2 py-1 rounded bg-[#D4AF37] text-zinc-950 font-bold cursor-pointer">Pagar</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        );
      })()}
    </div>
  );
}
