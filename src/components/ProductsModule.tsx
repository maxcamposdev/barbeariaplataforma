"use client";

import { useMemo, useState } from "react";
import {
  ShoppingBag, Plus, Search, AlertTriangle, Edit3, Trash2,
  ArrowUpCircle, ArrowDownCircle, History, CheckCircle2
} from "lucide-react";
import { StoreData, Product } from "@/lib/store";

type ExtProduct = Product & {
  minStock?: number;
  category?: string;
};

type StockMove = {
  id: number;
  productName: string;
  type: "entrada" | "saida" | "exclusao";
  qty: number;
  note: string;
  date: string;
};

const MOVES_KEY = "barbearia_product_moves_v1";

function loadMoves(): StockMove[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MOVES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function ProductsModule({
  store,
  update,
}: {
  store: StoreData;
  update: (next: StoreData) => void;
}) {
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [moves, setMoves] = useState<StockMove[]>(() => loadMoves());
  const [msg, setMsg] = useState("");

  // Form produto
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Cabelo");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [minStock, setMinStock] = useState("2");
  const [commPct, setCommPct] = useState("10");

  // Movimento rápido
  const [moveTarget, setMoveTarget] = useState<ExtProduct | null>(null);
  const [moveType, setMoveType] = useState<"entrada" | "saida">("entrada");
  const [moveQty, setMoveQty] = useState("1");
  const [moveNote, setMoveNote] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ExtProduct | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  function persistMoves(next: StockMove[]) {
    setMoves(next);
    if (typeof window !== "undefined") window.localStorage.setItem(MOVES_KEY, JSON.stringify(next));
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (store.products as ExtProduct[]).filter(
      (p) => !q || p.name.toLowerCase().includes(q) || (p.category ?? "").toLowerCase().includes(q)
    );
  }, [store.products, query]);

  const lowStockCount = useMemo(
    () => (store.products as ExtProduct[]).filter((p) => p.stock <= (p.minStock ?? 2)).length,
    [store.products]
  );

  function saveProduct() {
    if (!name.trim() || price === "") return;
    const payload: ExtProduct = {
      id: editingId ?? Date.now(),
      name: name.trim(),
      category: category.trim() || "Geral",
      price: Number(price),
      stock: Number(stock || 0),
      minStock: Number(minStock || 2),
      commissionPct: Number(commPct || 10),
    };
    const nextProducts = editingId
      ? store.products.map((p) => (p.id === editingId ? payload : p))
      : [...store.products, payload];
    update({ ...store, products: nextProducts });
    setShowForm(false);
    setEditingId(null);
    setName(""); setPrice(""); setStock(""); setMinStock("2"); setCommPct("10");
    setMsg("Produto salvo com sucesso!");
  }

  function editProduct(p: ExtProduct) {
    setEditingId(p.id);
    setName(p.name);
    setCategory(p.category ?? "Cabelo");
    setPrice(String(p.price));
    setStock(String(p.stock));
    setMinStock(String(p.minStock ?? 2));
    setCommPct(String(p.commissionPct));
    setShowForm(true);
  }

  function confirmDelete() {
    if (!deleteTarget || !deleteReason.trim()) return;
    update({ ...store, products: store.products.filter((x) => x.id !== deleteTarget.id) });
    persistMoves([
      {
        id: Date.now(),
        productName: deleteTarget.name,
        type: "exclusao",
        qty: deleteTarget.stock,
        note: `Excluído — Motivo: ${deleteReason.trim()}`,
        date: new Date().toLocaleString("pt-BR"),
      },
      ...moves,
    ]);
    setMsg(`Produto "${deleteTarget.name}" excluído e registrado no relatório.`);
    setDeleteTarget(null);
    setDeleteReason("");
  }

  function confirmMove() {
    if (!moveTarget) return;
    const qty = Math.max(1, Number(moveQty || 1));
    const nextStock = moveType === "entrada" ? moveTarget.stock + qty : Math.max(0, moveTarget.stock - qty);
    update({
      ...store,
      products: store.products.map((p) => (p.id === moveTarget.id ? { ...p, stock: nextStock } : p)),
    });
    persistMoves([
      {
        id: Date.now(),
        productName: moveTarget.name,
        type: moveType,
        qty,
        note: moveNote.trim() || (moveType === "entrada" ? "Reposição de estoque" : "Uso interno na barbearia"),
        date: new Date().toLocaleString("pt-BR"),
      },
      ...moves,
    ]);
    setMsg(`${moveType === "entrada" ? "Entrada" : "Saída"} de ${qty}x ${moveTarget.name} registrada.`);
    setMoveTarget(null);
    setMoveQty("1");
    setMoveNote("");
  }

  return (
    <div className="space-y-4">
      {/* Topo com busca e ações */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#D4AF37]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Consultar produto por nome ou categoria..."
            className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#D4AF37]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowHistory((h) => !h)}
            className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-4 h-4" /> Movimentações ({moves.length})
          </button>
          <button
            onClick={() => { setEditingId(null); setName(""); setPrice(""); setStock(""); setMinStock("2"); setCommPct("10"); setShowForm(true); }}
            className="bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Adicionar Produto
          </button>
        </div>
      </div>

      {/* Aviso de estoque baixo */}
      {lowStockCount > 0 && (
        <div className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/40 text-red-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span><strong>Atenção:</strong> {lowStockCount} produto(s) com estoque baixo ou zerado!</span>
        </div>
      )}

      {msg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}

      {/* Formulário (só abre ao clicar em Adicionar ou Editar) */}
      {showForm && (
        <div className="bg-zinc-900/90 border border-[#D4AF37]/30 rounded-2xl p-5 space-y-3">
          <h3 className="font-bold text-base text-[#E5C158]">{editingId ? "Editar Produto" : "Novo Produto"}</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="block">
              <span className="text-zinc-400">Nome do produto</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Pomada Modeladora" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">Categoria</span>
              <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Ex: Cabelo" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">Preço de venda (R$)</span>
              <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" type="number" step="0.01" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">Estoque atual (un.)</span>
              <input value={stock} onChange={(e) => setStock(e.target.value)} placeholder="0" type="number" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">Estoque mínimo (aviso)</span>
              <input value={minStock} onChange={(e) => setMinStock(e.target.value)} placeholder="2" type="number" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">Comissão (%)</span>
              <input value={commPct} onChange={(e) => setCommPct(e.target.value)} placeholder="10" type="number" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="flex gap-2">
            <button onClick={saveProduct} className="bg-[#D4AF37] text-zinc-950 font-bold px-5 py-2 rounded-xl text-xs cursor-pointer">Salvar</button>
            <button onClick={() => { setShowForm(false); setEditingId(null); }} className="px-4 py-2 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
          </div>
        </div>
      )}

      {/* Lista / Tabela de Produtos */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left min-w-[640px]">
          <thead className="text-xs text-zinc-400 border-b border-zinc-800 bg-black/40">
            <tr>
              <th className="py-3 px-4">Produto</th>
              <th className="py-3 px-4">Categoria</th>
              <th className="py-3 px-4">Preço</th>
              <th className="py-3 px-4">Estoque</th>
              <th className="py-3 px-4">Comissão</th>
              <th className="py-3 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => {
              const low = p.stock <= (p.minStock ?? 2);
              return (
                <tr key={p.id} className="border-b border-zinc-800/60 hover:bg-zinc-800/30">
                  <td className="py-3 px-4 font-semibold flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-[#D4AF37]" /> {p.name}
                  </td>
                  <td className="py-3 px-4 text-xs text-zinc-400">{p.category ?? "Geral"}</td>
                  <td className="py-3 px-4 font-bold text-[#E5C158]">R$ {p.price.toFixed(2)}</td>
                  <td className="py-3 px-4">
                    <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border ${low ? "bg-red-500/15 text-red-300 border-red-500/40" : "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"}`}>
                      {low && <AlertTriangle className="w-3 h-3" />} {p.stock} un.{p.stock === 0 ? " (Zerado)" : low ? " (Estoque baixo)" : ""}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={p.commissionPct}
                        onChange={(e) =>
                          update({
                            ...store,
                            products: store.products.map((x) =>
                              x.id === p.id ? { ...x, commissionPct: Number(e.target.value) } : x
                            ),
                          })
                        }
                        className="w-16 bg-zinc-950 border border-zinc-700 focus:border-[#D4AF37] rounded-lg px-2 py-1 text-xs text-right text-[#F3D066] font-semibold"
                      />
                      <span className="text-xs text-zinc-400">%</span>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex justify-end gap-1.5">
                      <button onClick={() => { setMoveTarget(p); setMoveType("entrada"); setMoveQty("1"); }} title="Reposição de estoque" className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 text-[11px] font-semibold cursor-pointer">+ Repor</button>
                      <button onClick={() => { setMoveTarget(p); setMoveType("saida"); setMoveQty("1"); }} title="Saída para uso em loja" className="px-2 py-1 rounded-lg bg-red-500/15 text-red-300 hover:bg-red-500/25 text-[11px] font-semibold cursor-pointer">- Uso loja</button>
                      <button onClick={() => editProduct(p)} title="Editar" className="p-1.5 rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 cursor-pointer"><Edit3 className="w-4 h-4" /></button>
                      <button onClick={() => { setDeleteTarget(p); setDeleteReason(""); }} title="Excluir" className="p-1.5 rounded-lg bg-zinc-800 text-red-400 hover:bg-zinc-700 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Histórico de movimentações */}
      {showHistory && (
        <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 space-y-2">
          <h4 className="font-bold text-sm text-[#E5C158]">Histórico de Entradas e Saídas</h4>
          {moves.length === 0 ? (
            <p className="text-xs text-zinc-500">Nenhuma movimentação registrada ainda.</p>
          ) : (
            moves.map((m) => (
              <div key={m.id} className="flex justify-between items-center text-xs bg-zinc-950/60 border border-zinc-800 px-3 py-2 rounded-lg">
                <span><strong className={m.type === "entrada" ? "text-emerald-400" : m.type === "exclusao" ? "text-amber-400" : "text-red-400"}>{m.type === "entrada" ? "+" : m.type === "exclusao" ? "EXCLUÍDO " : "-"}{m.qty}x</strong> {m.productName} · {m.note}</span>
                <span className="text-zinc-500">{m.date}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal Entrada / Saída */}
      {moveTarget && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-5 max-w-sm w-full space-y-3">
            <h4 className="font-bold text-base text-[#E5C158]">
              {moveType === "entrada" ? "Entrada de Estoque" : "Saída (Uso em Loja)"} — {moveTarget.name}
            </h4>
            <input value={moveQty} onChange={(e) => setMoveQty(e.target.value)} type="number" min="1" placeholder="Quantidade" className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            <input value={moveNote} onChange={(e) => setMoveNote(e.target.value)} placeholder="Observação (opcional)" className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" />
            <div className="flex gap-2">
              <button onClick={() => setMoveTarget(null)} className="px-4 py-2 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
              <button onClick={confirmMove} className={`flex-1 py-2 rounded-xl font-bold text-xs text-zinc-950 cursor-pointer ${moveType === "entrada" ? "bg-emerald-500" : "bg-red-500"}`}>
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Exclusão com motivo */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-red-500/40 rounded-2xl p-5 max-w-sm w-full space-y-3">
            <h4 className="font-bold text-base text-red-400">Excluir Produto — {deleteTarget.name}</h4>
            <p className="text-xs text-zinc-400">Informe o motivo da exclusão. Ele ficará salvo no relatório de movimentações.</p>
            <input
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Motivo obrigatório (ex: produto descontinuado)"
              className="w-full bg-zinc-950 border border-red-500/40 rounded-xl px-3 py-2 text-xs"
            />
            <div className="flex gap-2">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
              <button onClick={confirmDelete} disabled={!deleteReason.trim()} className="flex-1 py-2 rounded-xl bg-red-500 disabled:opacity-40 text-zinc-950 font-bold text-xs cursor-pointer">
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
