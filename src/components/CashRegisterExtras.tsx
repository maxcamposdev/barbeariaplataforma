"use client";

import { useEffect, useState } from "react";
import { loadStore } from "@/lib/store";

export type ValeItem = {
  id: number;
  collaborator: string;
  amount: number;
  date: string;
  description: string;
  responsible: string;
  status: "pendente" | "descontado" | "cancelado";
};

const VALES_KEY = "barbearia_vales_v1";

export default function CashRegisterExtras({
  openingBalance = 0,
  responsible = "Admin",
  movements = [],
}: {
  openingBalance?: number;
  responsible?: string;
  movements?: Array<{
    id?: number | string;
    description?: string;
    amount?: number;
    type?: string;
    paymentMethod?: string;
    createdAt?: string;
  }>;
}) {
  const [openSection, setOpenSection] = useState<"none" | "verdia" | "vales">("none");
  const [barbers, setBarbers] = useState<string[]>([]);
  const [vales, setVales] = useState<ValeItem[]>([]);
  const [vCollab, setVCollab] = useState("");
  const [vAmount, setVAmount] = useState("");
  const [vDesc, setVDesc] = useState("");

  useEffect(() => {
    const store = loadStore();
    const names = store.barbers.map((b) => b.name);
    setBarbers(names);
    if (names.length > 0) setVCollab(names[0]);
    try {
      const raw = localStorage.getItem(VALES_KEY);
      if (raw) setVales(JSON.parse(raw));
    } catch {
      // ignora
    }
  }, []);

  function saveVales(next: ValeItem[]) {
    setVales(next);
    localStorage.setItem(VALES_KEY, JSON.stringify(next));
  }

  function addVale() {
    const amt = Math.max(0, Number(vAmount.replace(",", ".")) || 0);
    if (!vCollab || amt <= 0 || !vDesc.trim()) return;
    saveVales([
      {
        id: Date.now(),
        collaborator: vCollab,
        amount: amt,
        date: new Date().toLocaleString("pt-BR"),
        description: vDesc.trim(),
        responsible,
        status: "pendente",
      },
      ...vales,
    ]);
    setVAmount("");
    setVDesc("");
  }

  function updateValeStatus(id: number, status: ValeItem["status"]) {
    saveVales(vales.map((v) => (v.id === id ? { ...v, status } : v)));
  }

  const toggle = (sec: "verdia" | "vales") =>
    setOpenSection((cur) => (cur === sec ? "none" : sec));

  return (
    <div className="space-y-3">
      {/* Barra minimalista de botões */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => toggle("verdia")}
          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
            openSection === "verdia"
              ? "bg-blue-500 text-black border-blue-400"
              : "bg-zinc-950 text-zinc-200 border-zinc-800 hover:border-blue-500/50"
          }`}
        >
          Ver Dia
        </button>
        <button
          type="button"
          onClick={() => toggle("vales")}
          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
            openSection === "vales"
              ? "bg-[#D4AF37] text-black border-[#E5C158]"
              : "bg-zinc-950 text-zinc-200 border-zinc-800 hover:border-[#D4AF37]/50"
          }`}
        >
          Vales ({vales.filter((v) => v.status === "pendente").length})
        </button>
      </div>

      {/* Seção inline: VER DIA */}
      {openSection === "verdia" && (
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-blue-300">Conferência do Dia (somente leitura)</p>
            <button type="button" onClick={() => setOpenSection("none")} className="text-[11px] text-zinc-500 hover:text-zinc-200 cursor-pointer">Fechar</button>
          </div>
          <div className="flex flex-wrap gap-2 text-[10px]">
            <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300">Azul: inicial</span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">Verde: entrada (dinheiro)</span>
            <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-300">Vermelho: saída (dinheiro)</span>
            <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">Cinza: eletrônico</span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between rounded-lg bg-blue-500/10 border border-blue-500/20 px-3 py-2 text-blue-200">
              <span>Valor inicial</span>
              <span className="font-bold">R$ {Number(openingBalance || 0).toFixed(2)}</span>
            </div>
            {movements.length === 0 ? (
              <p className="text-zinc-500 text-center py-3">Nenhuma movimentação neste expediente.</p>
            ) : (
              movements.map((m, idx) => {
                const pm = String(m.paymentMethod || "").toLowerCase();
                const isCash = pm.includes("dinheiro") || pm === "cash";
                const isOut = /out|saida|sangria/i.test(String(m.type || ""));
                const cls = !isCash
                  ? "bg-zinc-900 border-zinc-800 text-zinc-300"
                  : isOut
                  ? "bg-red-500/10 border-red-500/20 text-red-300"
                  : "bg-emerald-500/10 border-emerald-500/20 text-emerald-300";
                return (
                  <div key={m.id ?? idx} className={`flex justify-between rounded-lg border px-3 py-2 ${cls}`}>
                    <span className="truncate">{m.description || "Movimentação"} <span className="opacity-60">• {m.paymentMethod || "—"}</span></span>
                    <span className="font-bold whitespace-nowrap">{isOut ? "-" : ""}R$ {Math.abs(Number(m.amount || 0)).toFixed(2)}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Seção inline: Vales */}
      {openSection === "vales" && (
        <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-[#E5C158]">Vales de Colaboradores</p>
            <button type="button" onClick={() => setOpenSection("none")} className="text-[11px] text-zinc-500 hover:text-zinc-200 cursor-pointer">Fechar</button>
          </div>
          <div className="grid sm:grid-cols-3 gap-2 text-xs">
            <label className="block">
              <span className="text-zinc-400">Colaborador</span>
              <select value={vCollab} onChange={(e) => setVCollab(e.target.value)} className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5">
                {barbers.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-zinc-400">Valor (R$)</span>
              <input type="number" step="0.01" min="0" value={vAmount} onChange={(e) => setVAmount(e.target.value)} placeholder="50.00" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5" />
            </label>
            <label className="block">
              <span className="text-zinc-400">Motivo *</span>
              <input value={vDesc} onChange={(e) => setVDesc(e.target.value)} placeholder="Adiantamento" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5" />
            </label>
          </div>
          <button type="button" onClick={addVale} className="px-4 py-1.5 rounded-lg bg-[#D4AF37] text-black text-xs font-bold cursor-pointer">
            + Lançar Vale
          </button>

          {vales.length > 0 && (
            <div className="space-y-1.5 pt-2">
              {vales.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-2 rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-white">{v.collaborator}</span> — R$ {v.amount.toFixed(2)}
                    <span className="text-zinc-400"> • {v.description}</span>
                  </div>
                  <select
                    value={v.status}
                    onChange={(e) => updateValeStatus(v.id, e.target.value as ValeItem["status"])}
                    className="bg-zinc-950 border border-zinc-700 rounded px-2 py-0.5 text-[11px]"
                  >
                    <option value="pendente">Pendente</option>
                    <option value="descontado">Descontado</option>
                    <option value="cancelado">Cancelado</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
