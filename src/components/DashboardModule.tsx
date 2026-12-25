"use client";

import { useMemo, useState } from "react";
import {
  TrendingUp, Wallet, Scissors, ShoppingBag, Users, Crown,
  AlertTriangle, Download, Calendar, CheckCircle2, Sparkles
} from "lucide-react";
import { StoreData } from "@/lib/store";

type Period = "hoje" | "7d" | "30d" | "mes" | "ano" | "tudo";
type DashTab = "geral" | "financeiro" | "operacao" | "club" | "alertas";

const CLUB_KEY = "barbearia_club_fixed_v3";
const APPT_KEY = "barbearia_appointments_v1";

function loadClub() {
  if (typeof window === "undefined") return { subs: [], commissions: [] };
  try {
    const raw = window.localStorage.getItem(CLUB_KEY);
    return raw ? JSON.parse(raw) : { subs: [], commissions: [] };
  } catch {
    return { subs: [], commissions: [] };
  }
}

function loadSchedule() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(APPT_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function DashboardModule({ store }: { store: StoreData }) {
  const [period, setPeriod] = useState<Period>("30d");
  const [tab, setTab] = useState<DashTab>("geral");

  const club = useMemo(() => loadClub(), [store]);
  const schedule = useMemo(() => loadSchedule(), [store]);

  const metrics = useMemo(() => {
    const entradas = store.cashMovements
      .filter((m) => m.type === "entrada")
      .reduce((s, m) => s + m.amount, 0);
    const saidas = store.cashMovements
      .filter((m) => m.type === "saida")
      .reduce((s, m) => s + m.amount, 0);
    const resultado = entradas - saidas;

    const byMethod = { dinheiro: 0, pix: 0, debito: 0, credito: 0, outro: 0 };
    for (const m of store.cashMovements) {
      if (m.type === "entrada") {
        for (const p of m.payments) byMethod[p.method] += p.amount;
      }
    }

    const totalAppts = schedule.filter((x: { kind?: string }) => x.kind === "agendamento").length;
    const cancelados = schedule.filter((x: { status?: string }) => x.status === "cancelado").length;
    const ausentes = schedule.filter((x: { status?: string }) => x.status === "nao_compareceu").length;
    const pagos = schedule.filter((x: { status?: string }) => x.status === "pago").length;

    const ticketMedio = pagos > 0 ? entradas / pagos : 0;

    const activeSubs = (club.subs ?? []).filter((s: { status?: string }) => s.status === "ativo");
    const mrr = activeSubs.reduce((sum: number, s: { planId?: string }) => {
      return sum + (s.planId === "combo" ? 129.9 : 89.9);
    }, 0);

    const commClub = (club.commissions ?? [])
      .filter((c: { origin?: string }) => c.origin === "Club")
      .reduce((s: number, c: { amount?: number }) => s + (c.amount ?? 0), 0);
    const commAvulso = (club.commissions ?? [])
      .filter((c: { origin?: string }) => c.origin === "Avulso")
      .reduce((s: number, c: { amount?: number }) => s + (c.amount ?? 0), 0);

    const lowStock = store.products.filter((p) => p.stock <= 2);
    const diffSessions = store.cashSessions.filter((s) => s.difference && Math.abs(s.difference) > 0.009);

    return {
      entradas, saidas, resultado, byMethod,
      totalAppts, cancelados, ausentes, pagos, ticketMedio,
      activeSubs: activeSubs.length, mrr,
      commClub, commAvulso, commTotal: commClub + commAvulso,
      lowStock, diffSessions,
    };
  }, [store, club, schedule, period]);

  function exportCSV() {
    const rows = [
      ["Indicador", "Valor"],
      ["Periodo", period],
      ["Receita Recebida (R$)", metrics.entradas.toFixed(2)],
      ["Despesas/Saidas (R$)", metrics.saidas.toFixed(2)],
      ["Resultado Operacional (R$)", metrics.resultado.toFixed(2)],
      ["Ticket Medio (R$)", metrics.ticketMedio.toFixed(2)],
      ["Agendamentos", String(metrics.totalAppts)],
      ["Pagos", String(metrics.pagos)],
      ["Cancelados", String(metrics.cancelados)],
      ["Nao compareceu", String(metrics.ausentes)],
      ["Assinantes Club Ativos", String(metrics.activeSubs)],
      ["MRR Estimado (R$)", metrics.mrr.toFixed(2)],
      ["Comissoes Club (R$)", metrics.commClub.toFixed(2)],
      ["Comissoes Avulsas (R$)", metrics.commAvulso.toFixed(2)],
      ["Total Comissoes (R$)", metrics.commTotal.toFixed(2)],
    ];
    const csv = rows.map((r) => r.join(";")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dashboard-barbearia-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Topo com filtros e exportação */}
      <div className="bg-zinc-900/90 border border-[#D4AF37]/25 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-[#D4AF37]" />
          <div>
            <h2 className="text-lg font-extrabold text-[#E5C158]">Dashboard Gerencial</h2>
            <p className="text-[11px] text-zinc-400">Indicadores calculados a partir dos dados reais registrados.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(["hoje", "7d", "30d", "mes", "ano", "tudo"] as Period[]).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                period === p ? "bg-[#D4AF37] text-zinc-950 border-[#F3D066]" : "bg-zinc-950 text-zinc-300 border-zinc-800"
              }`}
            >
              {p === "hoje" ? "Hoje" : p === "7d" ? "7 dias" : p === "30d" ? "30 dias" : p === "mes" ? "Este mês" : p === "ano" ? "Este ano" : "Tudo"}
            </button>
          ))}
          <button
            onClick={exportCSV}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#E5C158]" /> Exportar CSV
          </button>
        </div>
      </div>

      {/* Sub-abas */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "geral", label: "Visão Geral", icon: <TrendingUp className="w-3.5 h-3.5" /> },
          { id: "financeiro", label: "Financeiro & Caixa", icon: <Wallet className="w-3.5 h-3.5" /> },
          { id: "operacao", label: "Serviços & Produtos", icon: <Scissors className="w-3.5 h-3.5" /> },
          { id: "club", label: "Club & Clientes", icon: <Crown className="w-3.5 h-3.5" /> },
          { id: "alertas", label: "Alertas", icon: <AlertTriangle className="w-3.5 h-3.5" /> },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as DashTab)}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
              tab === t.id ? "bg-[#D4AF37] text-zinc-950 border-[#F3D066]" : "bg-zinc-900 text-zinc-300 border-zinc-800"
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* VISÃO GERAL */}
      {tab === "geral" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4"><p className="text-xs text-zinc-400">Receita recebida</p><p className="text-xl font-extrabold text-emerald-400 mt-1">R$ {metrics.entradas.toFixed(2)}</p></div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4"><p className="text-xs text-zinc-400">Despesas / Saídas</p><p className="text-xl font-extrabold text-red-400 mt-1">R$ {metrics.saidas.toFixed(2)}</p></div>
          <div className="bg-zinc-900/90 border border-[#D4AF37]/30 rounded-2xl p-4"><p className="text-xs text-[#F3D066]">Resultado</p><p className={`text-xl font-extrabold mt-1 ${metrics.resultado >= 0 ? "text-[#E5C158]" : "text-red-400"}`}>R$ {metrics.resultado.toFixed(2)}</p></div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4"><p className="text-xs text-zinc-400">Ticket médio</p><p className="text-xl font-extrabold mt-1">R$ {metrics.ticketMedio.toFixed(2)}</p></div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4"><p className="text-xs text-zinc-400 flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> Agendamentos</p><p className="text-xl font-extrabold mt-1">{metrics.totalAppts}</p></div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4"><p className="text-xs text-zinc-400 flex items-center gap-1"><Users className="w-3.5 h-3.5" /> Clientes</p><p className="text-xl font-extrabold mt-1">{store.clients.length}</p></div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4"><p className="text-xs text-zinc-400 flex items-center gap-1"><Crown className="w-3.5 h-3.5 text-[#D4AF37]" /> Assinantes Club</p><p className="text-xl font-extrabold text-[#F3D066] mt-1">{metrics.activeSubs}</p></div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4"><p className="text-xs text-zinc-400">Comissões geradas</p><p className="text-xl font-extrabold text-[#E5C158] mt-1">R$ {metrics.commTotal.toFixed(2)}</p></div>
        </div>
      )}

      {/* FINANCEIRO */}
      {tab === "financeiro" && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2 text-sm">
            <h3 className="font-bold text-[#E5C158] mb-2">Recebimentos por Forma de Pagamento</h3>
            {Object.entries(metrics.byMethod).map(([k, v]) => (
              <div key={k} className="flex justify-between py-1.5 border-b border-zinc-800/60 capitalize">
                <span className="text-zinc-300">{k}</span>
                <strong className="text-emerald-400">R$ {v.toFixed(2)}</strong>
              </div>
            ))}
          </div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2 text-sm">
            <h3 className="font-bold text-[#E5C158] mb-2">Resumo de Caixas</h3>
            <p className="flex justify-between py-1.5 border-b border-zinc-800/60"><span>Caixas registrados</span><strong>{store.cashSessions.length}</strong></p>
            <p className="flex justify-between py-1.5 border-b border-zinc-800/60"><span>Caixas abertos agora</span><strong>{store.cashSessions.filter((s) => s.status === "aberto").length}</strong></p>
            <p className="flex justify-between py-1.5 border-b border-zinc-800/60"><span>Fechamentos com divergência</span><strong className={metrics.diffSessions.length ? "text-red-400" : "text-emerald-400"}>{metrics.diffSessions.length}</strong></p>
          </div>
        </div>
      )}

      {/* SERVIÇOS & PRODUTOS */}
      {tab === "operacao" && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2 text-xs">
            <h3 className="font-bold text-base text-[#E5C158] flex items-center gap-1.5"><Scissors className="w-4 h-4" /> Serviços Cadastrados ({store.services.length})</h3>
            <p className="text-zinc-400">Total de agendamentos pagos: <strong className="text-emerald-400">{metrics.pagos}</strong></p>
            <p className="text-zinc-400">Cancelamentos: <strong className="text-red-400">{metrics.cancelados}</strong> · Ausências: <strong>{metrics.ausentes}</strong></p>
          </div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2 text-xs">
            <h3 className="font-bold text-base text-[#E5C158] flex items-center gap-1.5"><ShoppingBag className="w-4 h-4" /> Produtos & Estoque ({store.products.length})</h3>
            <p className="text-zinc-400">Produtos com estoque baixo (≤ 2 un.): <strong className={metrics.lowStock.length ? "text-red-400" : "text-emerald-400"}>{metrics.lowStock.length}</strong></p>
            {metrics.lowStock.map((p) => (
              <p key={p.id} className="text-red-300">• {p.name}: {p.stock} un.</p>
            ))}
          </div>
        </div>
      )}

      {/* CLUB & CLIENTES */}
      {tab === "club" && (
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="bg-zinc-900/90 border border-[#D4AF37]/30 rounded-2xl p-5">
            <p className="text-xs text-zinc-400">Assinantes Club Ativos</p>
            <p className="text-2xl font-extrabold text-[#F3D066] mt-1">{metrics.activeSubs}</p>
          </div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
            <p className="text-xs text-zinc-400">Receita Recorrente (MRR est.)</p>
            <p className="text-2xl font-extrabold text-emerald-400 mt-1">R$ {metrics.mrr.toFixed(2)}</p>
          </div>
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5">
            <p className="text-xs text-zinc-400">Comissões Club Geradas</p>
            <p className="text-2xl font-extrabold text-[#E5C158] mt-1">R$ {metrics.commClub.toFixed(2)}</p>
          </div>
        </div>
      )}

      {/* ALERTAS */}
      {tab === "alertas" && (
        <div className="space-y-3">
          {metrics.lowStock.length === 0 && metrics.diffSessions.length === 0 && metrics.cancelados === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> Nenhum alerta crítico detectado com os dados atuais.
            </div>
          ) : (
            <>
              {metrics.lowStock.length > 0 && (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/40 text-red-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{metrics.lowStock.length} produto(s) com estoque baixo (≤ 2 un.). Recomendado repor no card Produtos.</span>
                </div>
              )}
              {metrics.diffSessions.length > 0 && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{metrics.diffSessions.length} fechamento(s) de caixa com diferença registrada. Confira no Histórico do Caixa.</span>
                </div>
              )}
              {metrics.cancelados > 0 && (
                <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-300 text-xs flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#D4AF37] shrink-0" />
                  <span>{metrics.cancelados} agendamento(s) cancelado(s) no histórico. Vale acompanhar o motivo no card Agendamentos.</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
