import { createClient } from "@/lib/supabase/client";
"use client";

const STORE_PURCHASES_KEY = "barbearia_collab_store_purchases_v1";

function saveCollabStorePurchase(collaborator: string, description: string, amount: number): boolean {
  try {
    const raw = localStorage.getItem(STORE_PURCHASES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const arr = Array.isArray(list) ? list : [];
    const d = new Date();
    arr.unshift({
      id: Date.now(),
      collaborator: collaborator.trim(),
      description: description.trim(),
      amount: Number(amount),
      date: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`,
    });
    localStorage.setItem(STORE_PURCHASES_KEY, JSON.stringify(arr));
    window.dispatchEvent(new Event("storage"));
    return true;
  } catch {
    return false;
  }
}

import { useEffect, useMemo, useState } from "react";
import { loadStore, saveStore } from "@/lib/store";
import { replaceSchedule } from "@/lib/supabase/sync";

type PayMethod = "Dinheiro" | "PIX" | "Débito" | "Crédito" | "Teste";
type MovKind =
  | "entrada"
  | "suprimento"
  | "comanda"
  | "saida"
  | "sangria"
  | "proximo_caixa"
  | "vale";

type CashMov = {
  id: number;
  sessionId: number;
  kind: MovKind;
  description: string;
  amount: number;
  payment: PayMethod;
  category?: string;
  note?: string;
  createdAt: string;
  responsible: string;
  collaborator?: string;
};

type CashSession = {
  id: number;
  status: "aberto" | "encerrado";
  responsible: string;
  openedAt: string;
  openingBalance: number;
  openingNote?: string;
  closedAt?: string;
  countedCash?: number;
  difference?: number;
  closeNote?: string;
  nextCashReserved?: number;
};

type CashState = {
  sessions: CashSession[];
  movements: CashMov[];
  reservedForNext: number;
};

const CASH_KEY = "barbearia_cash_appbarber_v1";
const VALES_KEY = "barbearia_vales_v1";

function loadCash(): CashState {
  if (typeof window === "undefined") return { sessions: [], movements: [], reservedForNext: 0 };
  try {
    const raw = localStorage.getItem(CASH_KEY);
    if (raw) return JSON.parse(raw) as CashState;
  } catch {
    // ignore
  }
  return { sessions: [], movements: [], reservedForNext: 0 };
}

function money(v: number) {
  return `R$ ${v.toFixed(2).replace(".", ",")}`;
}

export default function CashRegisterModule({ store: propStore, onStoreChange }: any) {
  const [cash, setCash] = useState<CashState>({ sessions: [], movements: [], reservedForNext: 0 });
  const [search, setSearch] = useState("");
  const [histStart, setHistStart] = useState("");
  const [histEnd, setHistEnd] = useState("");
  const [histType, setHistType] = useState<"todos" | "entrada" | "saida">("todos");
  const [histQuery, setHistQuery] = useState("");
  const [activePanel, setActivePanel] = useState<"none" | "entrada" | "saida" | "comanda" | "vale" | "verdia" | "encerrar" | "historico">("none");
  const [detailMov, setDetailMov] = useState<CashMov | null>(null);

  // Abertura
  const [openResp, setOpenResp] = useState("Admin");
  const [openVal, setOpenVal] = useState("");
  const [openNote, setOpenNote] = useState("");

  // Entrada / Saída
  const [mDesc, setMDesc] = useState("");
  const [mVal, setMVal] = useState("");
  const [mCat, setMCat] = useState("Geral");
  const [mPay, setMPay] = useState<PayMethod>("Dinheiro");
  const [mNote, setMNote] = useState("");
  const [entryType, setEntryType] = useState<"entrada" | "suprimento">("entrada");
  const [exitType, setExitType] = useState<"saida" | "sangria" | "proximo_caixa">("saida");
  const [sangriaProofName, setSangriaProofName] = useState("");
  const [sangriaProofUrl, setSangriaProofUrl] = useState("");
  const [sangriaMethod, setSangriaMethod] = useState<"Depósito em espécie" | "Troca por PIX">("Depósito em espécie");

  // Comanda
  const [cmdBuyerType, setCmdBuyerType] = useState<"cliente" | "colaborador">("cliente");
  const [cmdCollaborator, setCmdCollaborator] = useState("");
  const [cmdClient, setCmdClient] = useState("");
  const [cmdItemType, setCmdItemType] = useState<"servico" | "produto">("servico");
  const [cmdItemName, setCmdItemName] = useState("");
  const [cmdPay, setCmdPay] = useState<PayMethod>("Dinheiro");
  const [cmdItems, setCmdItems] = useState<{ name: string; price: number; type: "servico" | "produto" }[]>([]);
  const [cmdApptId, setCmdApptId] = useState<number | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("barbearia_appointments_v1");
      const list: unknown[] = raw ? JSON.parse(raw) : [];
      const pref: Record<string, number> = { aguardando_pagamento: 0, em_andamento: 1, pago: 2, agendado: 3, pendente: 4, cancelado: 9, nao_compareceu: 9 };
      const g: Record<string, Record<string, unknown>> = {};
      for (const x of list) {
        const it = x as Record<string, unknown>;
        if (!it || (!it.date && !it.clientName)) continue;
        const k = String(it.date || "") + "T" + String(it.startTime || "") + "|" + String(it.clientName || "") + "|" + String(it.barber || "");
        const rank = pref[String(it.status || "").toLowerCase()] ?? 8;
        if (!g[k] || rank < (pref[String(g[k].status || "").toLowerCase()] ?? 8)) g[k] = it;
      }
      const keep = Object.values(g).slice(0, 80);
      if (keep.length !== list.length) {
        window.localStorage.setItem("barbearia_appointments_v1", JSON.stringify(keep));
        void replaceSchedule(keep as unknown as Parameters<typeof replaceSchedule>[0]).catch(() => {});
      }
    } catch {}
  }, []);

  // Vale
  const [valeCollab, setValeCollab] = useState("");
  const [valeVal, setValeVal] = useState("");
  const [valeDesc, setValeDesc] = useState("");

  // Encerramento
  const [countedCash, setCountedCash] = useState("");
  const [closeNote, setCloseNote] = useState("");

  const store = propStore || loadStore();

  useEffect(() => {
    const loaded = loadCash();
    setCash(loaded);
    const lastClosed = loaded.sessions.find((x) => x.status === "encerrado" && typeof x.countedCash === "number");
    const carryBalance = loaded.reservedForNext > 0 ? loaded.reservedForNext : (lastClosed?.countedCash ?? 0);
    if (carryBalance > 0) setOpenVal(carryBalance.toFixed(2));
    if (store.barbers?.[0]?.name) setValeCollab(store.barbers[0].name);
  }, []);

  function persist(next: CashState) {
    setCash(next);
    if (typeof window !== "undefined") localStorage.setItem(CASH_KEY, JSON.stringify(next));
  }

  const openSession = useMemo(() => cash.sessions.find((s) => s.status === "aberto"), [cash.sessions]);
  const sessionMovs = useMemo(
    () => (openSession ? cash.movements.filter((m) => m.sessionId === openSession.id) : []),
    [cash.movements, openSession]
  );
  const filteredMovs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sessionMovs;
    return sessionMovs.filter(
      (m) =>
        m.description.toLowerCase().includes(q) ||
        m.payment.toLowerCase().includes(q) ||
        m.kind.toLowerCase().includes(q)
    );
  }, [sessionMovs, search]);

  const summary = useMemo(() => {
    const sum = {
      inDinheiro: 0,
      inPix: 0,
      inDebito: 0,
      inCredito: 0,
      suprimento: 0,
      outDinheiro: 0,
      outOutros: 0,
      sangria: 0,
      proximoCaixa: 0,
      vale: 0,
    };
    for (const m of sessionMovs) {
      if (m.kind === "entrada" || m.kind === "comanda") {
        if (m.payment === "Dinheiro") sum.inDinheiro += m.amount;
        else if (m.payment === "PIX") sum.inPix += m.amount;
        else if (m.payment === "Débito") sum.inDebito += m.amount;
        else if (m.payment === "Crédito") sum.inCredito += m.amount;
      } else if (m.kind === "suprimento") {
        sum.suprimento += m.amount;
      } else if (m.kind === "sangria") {
        sum.sangria += m.amount;
      } else if (m.kind === "proximo_caixa") {
        sum.proximoCaixa += m.amount;
      } else if (m.kind === "vale") {
        sum.vale += m.amount;
      } else if (m.kind === "saida") {
        if (m.payment === "Dinheiro") sum.outDinheiro += m.amount;
        else sum.outOutros += m.amount;
      }
    }
    const init = openSession?.openingBalance || 0;
    const saldoFisico = init + sum.inDinheiro + sum.suprimento - sum.outDinheiro - sum.sangria - sum.proximoCaixa - sum.vale;
    return { ...sum, init, saldoFisico };
  }, [sessionMovs, openSession]);

  function openNewCash() {
    const val = Math.max(0, Number(openVal.replace(",", ".")) || 0);
    const s: CashSession = {
      id: Date.now(),
      status: "aberto",
      responsible: openResp.trim() || "Admin",
      openedAt: new Date().toLocaleString("pt-BR"),
      openingBalance: val,
      openingNote: openNote.trim() || undefined,
    };
    persist({ ...cash, sessions: [s, ...cash.sessions], reservedForNext: 0 });
    setOpenNote("");
  }

  function addMovement(kind: MovKind, description: string, amount: number, payment: PayMethod, category?: string, note?: string, collaborator?: string) {
    if (!openSession || amount <= 0) return;
    const mov: CashMov = {
      id: Date.now(),
      sessionId: openSession.id,
      kind,
      description,
      amount,
      payment,
      category,
      note,
      createdAt: new Date().toLocaleString("pt-BR"),
      responsible: openSession.responsible,
      collaborator,
    };
    const nextReserved = kind === "proximo_caixa" ? cash.reservedForNext + amount : cash.reservedForNext;
    persist({ ...cash, movements: [mov, ...cash.movements], reservedForNext: nextReserved });
  }

  function saveEntrada() {
    const amt = Math.max(0, Number(mVal.replace(",", ".")) || 0);
    if (!amt) return;
    const desc = mDesc.trim() || (entryType === "suprimento" ? "Suprimento de Caixa" : "Entrada manual");
    addMovement(entryType, desc, amt, entryType === "suprimento" ? "Dinheiro" : mPay, mCat, mNote);
    setMDesc(""); setMVal(""); setMNote(""); setActivePanel("none");
  }

  function saveSaida() {
    const amt = Math.max(0, Number(mVal.replace(",", ".")) || 0);
    if (!amt) return;
    const defaultDesc = exitType === "sangria" ? "Sangria de Caixa" : exitType === "proximo_caixa" ? "Para o Próximo Caixa" : "Despesa";
    addMovement(exitType, mDesc.trim() || defaultDesc, amt, exitType === "saida" ? mPay : "Dinheiro", mCat, mNote);
    setMDesc(""); setMVal(""); setMNote(""); setActivePanel("none");
  }

  function addCmdItem() {
    const list = cmdItemType === "servico" ? store.services : store.products;
    const found = list.find((x: any) => x.name === cmdItemName);
    if (!found) return;
    setCmdItems((prev) => [...prev, { name: found.name, price: Number(found.price) || 0, type: cmdItemType }]);
  }

  function loadCarregaveis(): { id: number; clientName?: string; startTime?: string; services?: { name: string; price: number }[]; products?: { name: string; price: number; qty?: number }[] }[] {
    try {
      const raw = localStorage.getItem("barbearia_appointments_v1");
      const l = raw ? JSON.parse(raw) : [];
      return (Array.isArray(l) ? l : []).filter((a: { kind?: string; status?: string; comandaCobrada?: boolean }) => a.kind !== "bloqueio" && ["agendado", "pendente", "confirmado", "em_andamento", "aguardando_pagamento"].includes(String(a.status || "").toLowerCase()) && !a.comandaCobrada);
    } catch {
      return [];
    }
  }

  function finishComanda() {
    const total = cmdItems.reduce((a, b) => a + (b.price || 0), 0);
    if (total <= 0) return;

    if (cmdBuyerType === "colaborador") {
      if (!cmdCollaborator || !store.barbers.some((b: any) => b.name === cmdCollaborator)) {
        alert("Selecione um colaborador cadastrado.");
        return;
      }
      if (cmdItems.some((item) => item.type !== "produto")) {
        alert("Compras de colaboradores permitem somente produtos.");
        return;
      }

      const quantities = new Map<string, number>();
      cmdItems.forEach((item) => quantities.set(item.name, (quantities.get(item.name) || 0) + 1));

      for (const [name, quantity] of quantities) {
        const product = store.products.find((p: any) => p.name === name);
        if (!product || Number(product.stock || 0) < quantity) {
          alert(`Estoque insuficiente para o produto: ${name}.`);
          return;
        }
      }

      const description = `Compra loja (${cmdItems.map((item) => item.name).join(", ")})`;
      if (!saveCollabStorePurchase(cmdCollaborator, description, total)) {
        alert("Não foi possível registrar a compra. Nenhuma baixa de estoque foi realizada.");
        return;
      }
    } else {
      const desc = `Comanda${cmdClient.trim() ? ` — ${cmdClient.trim()}` : ""} (${cmdItems.map((i) => i.name).join(", ")})`;
      if (cmdPay !== "Teste") {
        addMovement("comanda", desc, total, cmdPay, "Comanda");
      }
    }

    const soldProds = cmdItems.filter((i) => i.type === "produto");
    if (soldProds.length > 0) {
      const nextProducts = store.products.map((p: any) => {
        const qty = soldProds.filter((sp) => sp.name === p.name).length;
        return qty > 0 ? { ...p, stock: Math.max(0, (p.stock || 0) - qty) } : p;
      });
      const updated = { ...store, products: nextProducts };
      saveStore(updated);
      if (onStoreChange) onStoreChange(updated);
    }

    if (cmdApptId) {
      try {
        const raw = localStorage.getItem("barbearia_appointments_v1");
        const l = raw ? JSON.parse(raw) : [];
        const next = l.map((a: { id: number }) => (a.id === cmdApptId ? { ...a, comandaCobrada: true, status: "pago" } : a));
        localStorage.setItem("barbearia_appointments_v1", JSON.stringify(next));
        window.dispatchEvent(new Event("storage"));
        void replaceSchedule(next).catch(() => {});
      } catch {}
    }

    setCmdItems([]);
    setCmdClient("");
    setCmdCollaborator("");
    setCmdBuyerType("cliente");
    setCmdApptId(null);
    setActivePanel("none");
  }

  function saveVale() {
    const amt = Math.max(0, Number(valeVal.replace(",", ".")) || 0);
    if (!valeCollab || amt <= 0) return;
    const desc = valeDesc.trim() || `Vale — ${valeCollab}`;
    addMovement("vale", desc, amt, "Dinheiro", "Vale", undefined, valeCollab);
    try {
      const raw = localStorage.getItem(VALES_KEY);
      const list = raw ? JSON.parse(raw) : [];
      list.unshift({
        id: Date.now(),
        collaborator: valeCollab,
        amount: amt,
        date: new Date().toLocaleString("pt-BR"),
        description: desc,
        responsible: openSession?.responsible || "Admin",
        status: "pendente",
      });
      localStorage.setItem(VALES_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
    setValeVal(""); setValeDesc(""); setActivePanel("none");
  }

  function confirmCloseCash() {
    if (!openSession) return;
    const counted = Number(countedCash.replace(",", ".")) || 0;
    const diff = counted - summary.saldoFisico;
    if (Math.abs(diff) > 0.01 && !closeNote.trim()) return;
    const nextSessions = cash.sessions.map((s) =>
      s.id === openSession.id
        ? {
            ...s,
            status: "encerrado" as const,
            closedAt: new Date().toLocaleString("pt-BR"),
            countedCash: counted,
            difference: diff,
            closeNote: closeNote.trim() || undefined,
            nextCashReserved: summary.proximoCaixa,
          }
        : s
    );
    persist({ ...cash, sessions: nextSessions });
    setCountedCash(""); setCloseNote(""); setActivePanel("none");
  }

  const isExit = (k: MovKind) => k === "saida" || k === "sangria" || k === "proximo_caixa" || k === "vale";

  // Tela de abertura quando não há caixa aberto
  if (!openSession) {
    return (
      <div className="max-w-lg mx-auto bg-zinc-900 border border-emerald-500/40 rounded-2xl p-6 space-y-4">
        <h3 className="text-xl font-extrabold text-emerald-400">Abrir Caixa</h3>
        {cash.reservedForNext > 0 && (
          <div className="rounded-xl bg-blue-500/10 border border-blue-500/30 px-3 py-2 text-xs text-blue-300">
            Valor reservado do caixa anterior: <strong>{money(cash.reservedForNext)}</strong>
          </div>
        )}
        <div className="space-y-3 text-xs">
          <label className="block">
            <span className="text-zinc-400">Usuário responsável</span>
            <input value={openResp} onChange={(e) => setOpenResp(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-zinc-400">Valor inicial em dinheiro (troco)</span>
            <input type="number" step="0.01" min="0" value={openVal} onChange={(e) => setOpenVal(e.target.value)} placeholder="0.00" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-zinc-400">Observação (opc.)</span>
            <input value={openNote} onChange={(e) => setOpenNote(e.target.value)} placeholder="Ex: Troco conferido" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
          </label>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={openNewCash} className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer">
            Abrir Caixa
          </button>
          <button type="button" onClick={() => setActivePanel(activePanel === "historico" ? "none" : "historico")} className="px-4 py-3 rounded-xl bg-zinc-800 text-zinc-200 font-semibold text-xs cursor-pointer">
            Histórico ({cash.sessions.length})
          </button>
        </div>
        {activePanel === "historico" && (
          <div className="space-y-2 pt-2 border-t border-zinc-800">
            {cash.sessions.length === 0 ? (
              <p className="text-xs text-zinc-500">Nenhum caixa anterior.</p>
            ) : (
              cash.sessions.map((s) => (
                <div key={s.id} className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-xs space-y-1">
                  <div className="flex justify-between font-bold text-zinc-200">
                    <span>{s.openedAt}</span>
                    <span className="text-emerald-400">{s.status}</span>
                  </div>
                  <p className="text-zinc-400">Resp.: {s.responsible} • Inicial: {money(s.openingBalance)}</p>
                  {s.closedAt && <p className="text-zinc-400">Fechado: {s.closedAt} • Contado: {money(s.countedCash || 0)}</p>}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. CABEÇALHO VERDE ESTILO APPBARBER */}
      <div className="rounded-2xl bg-emerald-700 text-white p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shadow-lg">
        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <div>
            <p className="opacity-80 uppercase text-[10px]">Usuário</p>
            <p className="font-bold text-sm">{openSession.responsible}</p>
          </div>
          <div>
            <p className="opacity-80 uppercase text-[10px]">Data de início</p>
            <p className="font-bold text-sm">{openSession.openedAt}</p>
          </div>
          <div>
            <p className="opacity-80 uppercase text-[10px]">Valor inicial</p>
            <p className="font-extrabold text-sm">{money(openSession.openingBalance)}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setActivePanel(activePanel === "verdia" ? "none" : "verdia")} className="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-white font-bold text-xs cursor-pointer">
            Ver Dia
          </button>
          <button type="button" onClick={() => window.print()} className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs cursor-pointer">
            Imprimir
          </button>
          <button type="button" onClick={() => setActivePanel(activePanel === "historico" ? "none" : "historico")} className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/20 text-white font-bold text-xs cursor-pointer">
            Histórico Geral
          </button>
          <button type="button" onClick={() => setActivePanel(activePanel === "encerrar" ? "none" : "encerrar")} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer">
            Encerrar Caixa
          </button>
        </div>
      </div>

      {/* PAINÉIS INLINE (abrem sem sair da tela) */}
      {activePanel === "entrada" && (
        <div className="bg-zinc-900 border border-emerald-500/50 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <h4 className="font-bold text-emerald-400 text-sm">↑ Registrar Entrada</h4>
            <button type="button" onClick={() => setActivePanel("none")} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <label className="block"><span className="text-zinc-400">Tipo</span><select value={entryType} onChange={(e) => setEntryType(e.target.value as any)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2"><option value="entrada">Recebimento / Entrada</option><option value="suprimento">Suprimento de Caixa (troco)</option></select></label>
            <label className="block"><span className="text-zinc-400">Valor (R$) *</span><input type="number" step="0.01" min="0" value={mVal} onChange={(e) => setMVal(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
            <label className="block"><span className="text-zinc-400">Forma de pagamento</span><select value={entryType === "suprimento" ? "Dinheiro" : mPay} disabled={entryType === "suprimento"} onChange={(e) => setMPay(e.target.value as PayMethod)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2"><option>Dinheiro</option><option>PIX</option><option>Débito</option><option>Crédito</option></select></label>
            <label className="block"><span className="text-zinc-400">Descrição</span><input value={mDesc} onChange={(e) => setMDesc(e.target.value)} placeholder="Ex: Recebimento extra" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setActivePanel("none")} className="px-3 py-2 rounded-lg bg-zinc-800 cursor-pointer">Cancelar</button>
            <button type="button" onClick={saveEntrada} className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">Salvar Entrada</button>
          </div>
        </div>
      )}

      {activePanel === "saida" && (
        <div className="bg-zinc-900 border border-red-500/50 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <h4 className="font-bold text-red-400 text-sm">↓ Registrar Saída</h4>
            <button type="button" onClick={() => setActivePanel("none")} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <label className="block"><span className="text-zinc-400">Tipo</span><select value={exitType} onChange={(e) => setExitType(e.target.value as any)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2"><option value="saida">Despesa</option><option value="sangria">Sangria de Caixa</option></select></label>
            <label className="block"><span className="text-zinc-400">Valor (R$) *</span><input type="number" step="0.01" min="0" value={mVal} onChange={(e) => setMVal(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
            {exitType !== "sangria" && (
            <label className="block"><span className="text-zinc-400">Pagamento</span><select value={exitType === "saida" ? mPay : "Dinheiro"} disabled={exitType !== "saida"} onChange={(e) => setMPay(e.target.value as PayMethod)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2"><option>Dinheiro</option><option>PIX</option><option>Débito</option><option>Crédito</option></select></label>
          )}
            <label className="block"><span className="text-zinc-400">Descrição / destino</span><input value={mDesc} onChange={(e) => setMDesc(e.target.value)} placeholder="Motivo ou destino" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
          </div>
          {exitType === "sangria" && (
            <div className="bg-zinc-950 border border-amber-500/40 rounded-xl p-3 grid sm:grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-amber-300 font-semibold">Modalidade da Sangria</span>
                <select
                  value={sangriaMethod}
                  onChange={(e) => setSangriaMethod(e.target.value as "Depósito em espécie" | "Troca por PIX")}
                  className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-2"
                >
                  <option value="Depósito em espécie">Depósito em espécie</option>
                  <option value="Troca por PIX">Transferência / Troca por PIX</option>
                </select>
              </label>
              <label className="block">
                <span className="text-amber-300 font-semibold">Comprovante (Imagem ou PDF)</span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setSangriaProofName(f.name);
                    setMNote((prev) => `${sangriaMethod} — Comprovante: ${f.name}${prev ? " | " + prev : ""}`);
                    const reader = new FileReader();
                    reader.onload = () => setSangriaProofUrl(String(reader.result || ""));
                    reader.readAsDataURL(f);
                  }}
                  className="w-full mt-1 text-xs text-zinc-300 file:mr-3 file:py-1.5 file:px-3.5 file:rounded-lg file:border file:border-amber-400/50 file:text-xs file:font-bold file:bg-amber-500 file:text-zinc-950 hover:file:bg-amber-400 file:cursor-pointer cursor-pointer"
                />
                {sangriaProofName && (
                  <p className="text-[10px] text-emerald-400 mt-1">📎 Anexado: {sangriaProofName}</p>
                )}
              </label>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setActivePanel("none")} className="px-3 py-2 rounded-lg bg-zinc-800 cursor-pointer">Cancelar</button>
            <button type="button" onClick={saveSaida} className="px-4 py-2 rounded-lg bg-red-600 text-white font-bold cursor-pointer">Salvar Saída</button>
          </div>
        </div>
      )}

      {activePanel === "comanda" && (
        <div className="bg-zinc-900 border border-emerald-800 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <h4 className="font-bold text-emerald-300 text-sm">+ Nova Comanda / Fechar Agendamento</h4>
            <button type="button" onClick={() => setActivePanel("none")} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
          </div>
          {(() => {
            let openAppts: { id: number; date: string; startTime: string; clientName: string; barber: string; services: { name: string; price: number }[]; products: { name: string; price: number; qty: number }[]; discount?: number; status: string; kind?: string }[] = [];
            try {
              const raw = typeof window !== "undefined" ? window.localStorage.getItem("barbearia_appointments_v1") : null;
              const parsed = raw ? JSON.parse(raw) : [];
              if (Array.isArray(parsed)) {
                openAppts = parsed.filter(
                  (a) =>
                    a &&
                    a.kind !== "bloqueio" &&
                    a.status !== "pago" &&
                    a.status !== "cancelado" &&
                    a.status !== "nao_compareceu"
                );
              }
            } catch {}
            if (openAppts.length === 0) return null;
            return (
              <div className="bg-zinc-950 border border-[#D4AF37]/30 rounded-xl p-3 space-y-2">
                <p className="text-[11px] font-bold text-[#F3D066]">
                  Comandas abertas na Linha do Tempo ({openAppts.length}) — clique para carregar:
                </p>
                <div className="grid sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                  {openAppts.map((ap) => {
                    const tot =
                      (ap.services || []).reduce((acc, x) => acc + Number(x.price || 0), 0) +
                      (ap.products || []).reduce((acc, x) => acc + Number(x.price || 0) * Number(x.qty || 1), 0) -
                      Number(ap.discount || 0);
                    return (
                      <button
                        key={ap.id}
                        type="button"
                        onClick={() => {
                          setCmdClient(ap.clientName || "");
                          const loaded: { name: string; price: number; type: "servico" | "produto" }[] = [
                            ...(ap.services || []).map((x) => ({ name: x.name, price: Number(x.price || 0), type: "servico" as const })),
                            ...(ap.products || []).map((x) => ({ name: `${x.name} (x${x.qty || 1})`, price: Number(x.price || 0) * Number(x.qty || 1), type: "produto" as const })),
                          ];
                          setCmdItems(loaded);
                        }}
                        className="text-left bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-[#D4AF37] rounded-lg px-3 py-2 cursor-pointer transition"
                      >
                        <div className="flex justify-between items-center gap-2">
                          <span className="font-bold text-white truncate">{ap.clientName}</span>
                          <span className="font-bold text-emerald-400 shrink-0">{money(Math.max(0, tot))}</span>
                        </div>
                        <p className="text-[10px] text-zinc-400">
                          {ap.date} • {ap.startTime} • {ap.barber}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
          <div className="grid sm:grid-cols-5 gap-2">
            <label className="block">
              <span className="text-zinc-400">Comprador</span>
              <select
                value={cmdBuyerType}
                onChange={(e) => {
                  const type = e.target.value as "cliente" | "colaborador";
                  setCmdBuyerType(type);
                  if (type === "colaborador") {
                    setCmdItemType("produto");
                    setCmdItemName("");
                    setCmdCollaborator(store.barbers[0]?.name || "");
                  }
                }}
                className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2"
              >
                <option value="cliente">Cliente</option>
                <option value="colaborador">Colaborador</option>
              </select>
            </label>
            <label className="block">
              <span className="text-zinc-400">Carregar comanda de atendimento (em aberto)</span>
              <select
                value={cmdApptId ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) { setCmdApptId(null); return; }
                  const appt = loadCarregaveis().find((x) => String(x.id) === v);
                  if (!appt) return;
                  setCmdApptId(appt.id);
                  setCmdItems([
                    ...(appt.services || []).map((s) => ({ name: s.name, price: Number(s.price || 0), type: "servico" as const })),
                    ...(appt.products || []).flatMap((p) => Array.from({ length: Math.max(1, Number(p.qty || 1)) }, () => ({ name: p.name, price: Number(p.price || 0), type: "produto" as const }))),
                  ]);
                  setCmdBuyerType("cliente");
                  setCmdClient(appt.clientName || "");
                }}
                className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2"
              >
                <option value="">— nenhuma —</option>
                {loadCarregaveis().map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.startTime} · {a.clientName} — {money((a.services || []).reduce((x: number, s: { price: number }) => x + Number(s.price || 0), 0) + (a.products || []).reduce((x: number, p: { price: number; qty?: number }) => x + Number(p.price || 0) * Number(p.qty || 1), 0))}
                  </option>
                ))}
              </select>
            </label>
            {cmdApptId !== null && (
              <div className="flex gap-2">
                <button type="button" onClick={() => { try { const raw = window.localStorage.getItem("barbearia_appointments_v1"); const l = raw ? JSON.parse(raw) : []; const alvo = l.find((a: { id: number }) => a.id === cmdApptId); const next = l.map((a: { id: number }) => (a.id === cmdApptId ? { ...a, status: "cancelado" } : a)); window.localStorage.setItem("barbearia_appointments_v1", JSON.stringify(next)); void replaceSchedule(next).catch(() => {}); void Promise.resolve(createClient().from("admin_notifications").insert({ type: "cancelamento", title: "Comanda cancelada no caixa", message: (alvo?.clientName || "Cliente") + " - atendimento devolvido como cancelado." })).catch(() => {}); } catch {} setCmdApptId(null); setCmdItems([]); setCmdClient(""); }} className="flex-1 py-2 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-semibold cursor-pointer">✕ Cancelar comanda</button>
                <button type="button" onClick={() => setCmdItems([])} className="flex-1 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs cursor-pointer">✎ Zerar itens (editar)</button>
              </div>
            )}
            {cmdBuyerType === "cliente" ? (
              <label className="block">
                <span className="text-zinc-400">Cliente (opc.)</span>
                <input value={cmdClient} onChange={(e) => setCmdClient(e.target.value)} placeholder="Nome do cliente" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" />
              </label>
            ) : (
              <label className="block">
                <span className="text-zinc-400">Colaborador</span>
                <select value={cmdCollaborator} onChange={(e) => setCmdCollaborator(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2">
                  <option value="">Selecione...</option>
                  {store.barbers.map((b: any) => <option key={b.id} value={b.name}>{b.name}</option>)}
                </select>
              </label>
            )}
            <label className="block"><span className="text-zinc-400">Tipo</span>{cmdBuyerType === "cliente" ? (<select value={cmdItemType} onChange={(e) => { setCmdItemType(e.target.value as any); setCmdItemName(""); }} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2"><option value="servico">Serviço</option><option value="produto">Produto</option></select>) : (<div className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2 text-zinc-300">Produto</div>)}</label>
            <label className="block"><span className="text-zinc-400">Item</span><select value={cmdItemName} onChange={(e) => setCmdItemName(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2"><option value="">Selecione...</option>{(cmdItemType === "servico" ? store.services : store.products).map((x: any) => <option key={x.id} value={x.name}>{x.name} ({money(Number(x.price || 0))})</option>)}</select></label>
            <div className="flex items-end"><button type="button" onClick={addCmdItem} className="w-full py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 font-bold cursor-pointer">+ Adicionar item</button></div>
          </div>
          {cmdItems.length > 0 && (
            <div className="space-y-1">
              {cmdItems.map((it, idx) => (
                <div key={idx} className="flex justify-between bg-zinc-950 rounded-lg px-3 py-1.5 border border-zinc-800">
                  <span>{it.name} ({it.type})</span>
                  <div className="flex gap-2">
                    <span className="font-bold">{money(it.price)}</span>
                    <button type="button" onClick={() => setCmdItems((p) => p.filter((_, i) => i !== idx))} className="text-red-400 cursor-pointer">✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <select value={cmdPay} onChange={(e) => setCmdPay(e.target.value as PayMethod)} className="bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2">
            <option value="Teste">Teste (sem lancamento)</option>
              <option>Dinheiro</option><option>PIX</option><option>Débito</option><option>Crédito</option>
            </select>
            <div className="flex items-center gap-3">
              <span className="font-extrabold text-sm text-emerald-300">Total: {money(cmdItems.reduce((a, b) => a + (b.price || 0), 0))}</span>
              <button type="button" onClick={finishComanda} className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer">Finalizar Comanda</button>
            </div>
          </div>
        </div>
      )}

      {activePanel === "vale" && (
        <div className="bg-zinc-900 border border-orange-500/50 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <h4 className="font-bold text-orange-400 text-sm">Registrar Vale de Colaborador</h4>
            <button type="button" onClick={() => setActivePanel("none")} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
          </div>
          <div className="grid sm:grid-cols-3 gap-2.5">
            <label className="block"><span className="text-zinc-400">Colaborador</span><select value={valeCollab} onChange={(e) => setValeCollab(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2">{store.barbers.map((b: any) => <option key={b.id} value={b.name}>{b.name}</option>)}</select></label>
            <label className="block"><span className="text-zinc-400">Valor (R$) *</span><input type="number" step="0.01" min="0" value={valeVal} onChange={(e) => setValeVal(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
            <label className="block"><span className="text-zinc-400">Motivo / descrição</span><input value={valeDesc} onChange={(e) => setValeDesc(e.target.value)} placeholder="Adiantamento" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setActivePanel("none")} className="px-3 py-2 rounded-lg bg-zinc-800 cursor-pointer">Cancelar</button>
            <button type="button" onClick={saveVale} className="px-4 py-2 rounded-lg bg-orange-500 text-white font-bold cursor-pointer">Confirmar Vale</button>
          </div>
        </div>
      )}

      {activePanel === "verdia" && (
        <div className="bg-zinc-900 border border-orange-500/40 rounded-2xl p-4 space-y-2 text-xs">
          <div className="flex justify-between items-center">
            <h4 className="font-bold text-orange-400 text-sm">Ver Dia — Conferência (somente leitura)</h4>
            <button type="button" onClick={() => setActivePanel("none")} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
          </div>
          <div className="grid sm:grid-cols-4 gap-2">
            <div className="rounded-lg bg-blue-500/10 border border-blue-500/30 p-2 text-blue-300">Inicial: <strong>{money(summary.init)}</strong></div>
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2 text-emerald-300">Dinheiro (Entr.): <strong>{money(summary.inDinheiro)}</strong></div>
            <div className="rounded-lg bg-zinc-800 border border-zinc-700 p-2 text-zinc-200">PIX + Cartões: <strong>{money(summary.inPix + summary.inDebito + summary.inCredito)}</strong></div>
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-2 text-red-300">Saídas Físicas: <strong>{money(summary.outDinheiro + summary.sangria + summary.proximoCaixa + summary.vale)}</strong></div>
          </div>
        </div>
      )}

      {activePanel === "historico" && (() => {
        const allMoves = (cash.movements || []).map((m) => {
          const sess = cash.sessions.find((s) => s.id === (m as { sessionId?: number }).sessionId);
          return {
            ...m,
            sessionOpenedAt: sess?.openedAt || (m as { time?: string }).time || "—",
            sessionStatus: sess?.status || "—",
            responsible: sess?.responsible || "—",
          };
        });
        const filteredMoves = allMoves.filter((m) => {
          const iso = String((m as { dateISO?: string; createdAt?: string }).dateISO || (m as { createdAt?: string }).createdAt || "").slice(0, 10);
          if (histStart && iso && iso < histStart) return false;
          if (histEnd && iso && iso > histEnd) return false;
          if (histType === "entrada" && !["entrada", "suprimento", "comanda"].includes(m.kind)) return false;
          if (histType === "saida" && ["entrada", "suprimento", "comanda"].includes(m.kind)) return false;
          if (histQuery.trim()) {
            const q = histQuery.trim().toLowerCase();
            if (!String(m.description || "").toLowerCase().includes(q) && !String(m.payment || "").toLowerCase().includes(q)) return false;
          }
          return true;
        });
        const totalIn = filteredMoves.filter((m) => ["entrada", "suprimento", "comanda"].includes(m.kind)).reduce((a, b) => a + Number(b.amount || 0), 0);
        const totalOut = filteredMoves.filter((m) => !["entrada", "suprimento", "comanda"].includes(m.kind)).reduce((a, b) => a + Number(b.amount || 0), 0);
        return (
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex justify-between items-center">
              <h4 className="font-bold text-[#F3D066] text-sm">Histórico Financeiro Completo (Todos os Períodos)</h4>
              <button type="button" onClick={() => setActivePanel("none")} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <label className="block">
                <span className="text-zinc-400">Data inicial</span>
                <input type="date" value={histStart} onChange={(e) => setHistStart(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5" />
              </label>
              <label className="block">
                <span className="text-zinc-400">Data final</span>
                <input type="date" value={histEnd} onChange={(e) => setHistEnd(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5" />
              </label>
              <label className="block">
                <span className="text-zinc-400">Tipo</span>
                <select value={histType} onChange={(e) => setHistType(e.target.value as "todos" | "entrada" | "saida")} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5">
                  <option value="todos">Todos</option>
                  <option value="entrada">Entradas</option>
                  <option value="saida">Saídas</option>
                </select>
              </label>
              <label className="block">
                <span className="text-zinc-400">Pesquisar</span>
                <input value={histQuery} onChange={(e) => setHistQuery(e.target.value)} placeholder="Descrição ou pagamento..." className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5" />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-zinc-950 border border-emerald-500/30 rounded-xl p-2.5"><p className="text-[10px] text-zinc-400">Entradas</p><p className="font-bold text-emerald-400">{money(totalIn)}</p></div>
              <div className="bg-zinc-950 border border-red-500/30 rounded-xl p-2.5"><p className="text-[10px] text-zinc-400">Saídas</p><p className="font-bold text-red-400">{money(totalOut)}</p></div>
              <div className="bg-zinc-950 border border-[#D4AF37]/40 rounded-xl p-2.5"><p className="text-[10px] text-zinc-400">Saldo do período</p><p className="font-bold text-[#F3D066]">{money(totalIn - totalOut)}</p></div>
            </div>
            <div className="max-h-72 overflow-y-auto border border-zinc-800 rounded-xl">
              {filteredMoves.length === 0 ? (
                <p className="p-4 text-center text-zinc-500">Nenhuma movimentação encontrada para este filtro.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="bg-black/60 text-zinc-400 border-b border-zinc-800">
                    <tr>
                      <th className="py-2 px-3">Sessão</th>
                      <th className="py-2 px-3">Descrição</th>
                      <th className="py-2 px-3">Pagamento</th>
                      <th className="py-2 px-3 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {filteredMoves.map((m, idx) => (
                      <tr key={`${m.id || idx}`}>
                        <td className="py-2 px-3 text-zinc-400">{m.sessionOpenedAt}</td>
                        <td className="py-2 px-3 text-white">{m.description}</td>
                        <td className="py-2 px-3 text-zinc-300">{m.payment}</td>
                        <td className={`py-2 px-3 text-right font-bold ${["entrada", "suprimento", "comanda"].includes(m.kind) ? "text-emerald-400" : "text-red-400"}`}>
                          {["entrada", "suprimento", "comanda"].includes(m.kind) ? "+" : "-"} {money(Number(m.amount || 0))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        );
      })()}

      {activePanel === "encerrar" && (
        <div className="bg-zinc-900 border border-blue-500/50 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex justify-between items-center">
            <h4 className="font-bold text-blue-400 text-sm">Encerrar Caixa — Conferência</h4>
            <button type="button" onClick={() => setActivePanel("none")} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
          </div>
          <p className="text-zinc-300">Saldo físico esperado: <strong className="text-emerald-400">{money(summary.saldoFisico)}</strong></p>
          <div className="grid sm:grid-cols-2 gap-2.5">
            <label className="block"><span className="text-zinc-400">Dinheiro contado (R$) *</span><input type="number" step="0.01" min="0" value={countedCash} onChange={(e) => setCountedCash(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
            <label className="block"><span className="text-zinc-400">Justificativa (obrigatória se houver diferença)</span><input value={closeNote} onChange={(e) => setCloseNote(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
          </div>
          {countedCash !== "" && (
            <p className="text-xs">Diferença: <strong className={Math.abs((Number(countedCash.replace(",", ".")) || 0) - summary.saldoFisico) > 0.01 ? "text-red-400" : "text-emerald-400"}>{money((Number(countedCash.replace(",", ".")) || 0) - summary.saldoFisico)}</strong></p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setActivePanel("none")} className="px-3 py-2 rounded-lg bg-zinc-800 cursor-pointer">Cancelar</button>
            <button type="button" onClick={confirmCloseCash} className="px-4 py-2 rounded-lg bg-blue-600 text-white font-bold cursor-pointer">Confirmar Encerramento</button>
          </div>
        </div>
      )}

      {/* 2. TABELA CENTRAL DE MOVIMENTAÇÕES */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h4 className="font-bold text-sm text-zinc-200">Movimentações do Expediente ({filteredMovs.length})</h4>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar movimentação..."
            className="sm:w-64 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-1.5 text-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="py-2 pr-2">Descrição</th>
                <th className="py-2 pr-2">Valor</th>
                <th className="py-2 pr-2">Pagamento</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {filteredMovs.length === 0 ? (
                <tr><td colSpan={4} className="py-6 text-center text-zinc-500">Nenhuma movimentação registrada ainda.</td></tr>
              ) : (
                filteredMovs.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-2 font-medium text-zinc-200">{m.description}</td>
                    <td className={`py-2.5 pr-2 font-bold ${isExit(m.kind) ? "text-red-400" : "text-emerald-400"}`}>
                      {isExit(m.kind) ? "-" : ""}{money(m.amount)}
                    </td>
                    <td className="py-2.5 pr-2 text-zinc-300">{m.payment}</td>
                    <td className="py-2.5 text-right">
                      <button type="button" onClick={() => setDetailMov(m)} className="px-2.5 py-1 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 font-semibold cursor-pointer">
                        Detalhes
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. DETALHES INLINE */}
      {detailMov && (
        <div className="bg-zinc-950 border border-blue-500/40 rounded-2xl p-4 text-xs space-y-1">
          <div className="flex justify-between items-center">
            <p className="font-bold text-blue-300">Detalhes da Movimentação</p>
            <button type="button" onClick={() => setDetailMov(null)} className="text-zinc-400 hover:text-white cursor-pointer">✕</button>
          </div>
          <p><strong>Descrição:</strong> {detailMov.description}</p>
          <p><strong>Valor:</strong> {isExit(detailMov.kind) ? "-" : ""}{money(detailMov.amount)} ({detailMov.payment})</p>
          <p><strong>Tipo:</strong> {detailMov.kind} • <strong>Data:</strong> {detailMov.createdAt} • <strong>Resp.:</strong> {detailMov.responsible}</p>
          {detailMov.note && <p><strong>Obs.:</strong> {detailMov.note}</p>}
        </div>
      )}

      {summary.saldoFisico > 100 && new Date().getHours() >= 18 && (
        <div className="bg-amber-500/10 border border-amber-400/40 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
          <span>⚠️ Saldo em espécie acima do mínimo de <strong>R$ 100,00</strong> ({money(summary.saldoFisico)}). Faltam menos de 2h para o fechamento (20h) — realize sangria (depósito ou troca por PIX) e anexe o comprovante.</span>
          <button
            type="button"
            onClick={() => { setExitType("sangria"); setActivePanel("saida"); }}
            className="px-3 py-1 rounded-lg bg-amber-500 text-zinc-950 font-bold cursor-pointer"
          >
            Registrar Sangria
          </button>
        </div>
      )}
      {/* 4. RODAPÉ: COLUNA DE 4 BOTÕES À ESQUERDA + RESUMO FINANCEIRO À DIREITA */}
      <div className="grid md:grid-cols-[200px_1fr] gap-4">
        {/* Coluna vertical de botões estilo AppBarber */}
        <div className="flex flex-col gap-2.5">
          <button type="button" onClick={() => setActivePanel(activePanel === "entrada" ? "none" : "entrada")} className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm cursor-pointer shadow">
            ↑ Entrada
          </button>
          <button type="button" onClick={() => setActivePanel(activePanel === "saida" ? "none" : "saida")} className="w-full py-3.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-sm cursor-pointer shadow">
            ↓ Saída
          </button>
          <button type="button" onClick={() => setActivePanel(activePanel === "comanda" ? "none" : "comanda")} className="w-full py-3.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 border border-emerald-700 text-white font-extrabold text-sm cursor-pointer shadow">
            + Comanda
          </button>
          <button type="button" onClick={() => setActivePanel(activePanel === "vale" ? "none" : "vale")} className="w-full py-3.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-white font-extrabold text-sm cursor-pointer shadow">
            Vale
          </button>
        </div>

        {/* Resumo Entradas, Saídas e SALDO em destaque */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col justify-between gap-4">
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-bold text-emerald-400 uppercase tracking-wide mb-1.5">Entradas</p>
              <div className="flex justify-between"><span>Valor inicial</span><span className="font-semibold">{money(summary.init)}</span></div>
              <div className="flex justify-between"><span>Dinheiro</span><span className="font-semibold text-emerald-400">{money(summary.inDinheiro)}</span></div>
              <div className="flex justify-between"><span>Suprimentos</span><span className="font-semibold text-emerald-300">{money(summary.suprimento)}</span></div>
              <div className="flex justify-between text-zinc-400"><span>PIX (eletrônico)</span><span>{money(summary.inPix)}</span></div>
              <div className="flex justify-between text-zinc-400"><span>Débito (eletrônico)</span><span>{money(summary.inDebito)}</span></div>
              <div className="flex justify-between text-zinc-400"><span>Crédito (eletrônico)</span><span>{money(summary.inCredito)}</span></div>
            </div>
            <div className="space-y-1">
              <p className="font-bold text-red-400 uppercase tracking-wide mb-1.5">Saídas</p>
              <div className="flex justify-between"><span>Despesas (Dinheiro)</span><span className="font-semibold text-red-400">{money(summary.outDinheiro)}</span></div>
              <div className="flex justify-between"><span>Sangrias</span><span className="font-semibold text-red-400">{money(summary.sangria)}</span></div>
              <div className="flex justify-between"><span>Próximo caixa</span><span className="font-semibold text-red-300">{money(summary.proximoCaixa)}</span></div>
              <div className="flex justify-between"><span>Vales</span><span className="font-semibold text-orange-300">{money(summary.vale)}</span></div>
              <div className="flex justify-between text-zinc-400"><span>Outras (eletrôn.)</span><span>{money(summary.outOutros)}</span></div>
            </div>
          </div>

          <div className="border-t border-zinc-800 pt-3 flex items-center justify-between">
            <span className="text-xs text-zinc-400">Saldo físico disponível (dinheiro)</span>
            <span className="text-2xl sm:text-3xl font-extrabold text-emerald-400">
              {money(summary.saldoFisico)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
