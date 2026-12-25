"use client";

import { useEffect, useState } from "react";
import { loadStore, saveStore } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";

type ClubRequest = {
  id: string;
  clientId: number | null;
  clientName: string;
  phone: string;
  whatsapp: string;
  email: string;
  cpf?: string;
  planId: string;
  planName: string;
  monthlyPrice: number;
  monthsCovered: number;
  totalAmount: number;
  paymentMethod: string;
  status: string;
  createdAt: string;
  termsAcceptedAt?: string;
  termsVersion?: string;
};

function mapRequest(row: any): ClubRequest {
  return {
    id: row.id,
    clientId: row.client_id ?? null,
    clientName: row.client_name ?? "",
    phone: row.phone ?? "",
    whatsapp: row.whatsapp ?? "",
    email: row.email ?? "",
    cpf: row.cpf ?? "",
    planId: row.plan_id ?? "",
    planName: row.plan_name ?? "",
    monthlyPrice: Number(row.monthly_price ?? 0),
    monthsCovered: Number(row.months_covered ?? 1),
    totalAmount: Number(row.total_amount ?? 0),
    paymentMethod: row.payment_method ?? "",
    status: row.status ?? "aguardando_pagamento",
    createdAt: row.created_at ?? "",
    termsAcceptedAt: row.terms_accepted_at ?? "",
    termsVersion: row.terms_version ?? "",
  };
}

export default function ClubRequestsAdminPanel({
  onActivate,
}: {
  onActivate?: (req: ClubRequest) => void;
}) {
  const [requests, setRequests] = useState<ClubRequest[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<ClubRequest>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadRequests() {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("club_requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError("Não foi possível carregar as solicitações: " + error.message);
      return;
    }

    setRequests((data ?? []).map(mapRequest));
    setError("");
  }

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    async function initialize() {
      const { data, error } = await supabase
        .from("club_requests")
        .select("*")
        .order("created_at", { ascending: false });

      if (!active) return;

      if (error) {
        setError("Não foi possível carregar as solicitações: " + error.message);
      } else {
        setRequests((data ?? []).map(mapRequest));
      }

      setLoading(false);
    }

    initialize();

    const channel = supabase
      .channel("club-requests-admin-live")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "club_requests",
        },
        () => {
          if (active) loadRequests();
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  function startEdit(r: ClubRequest) {
    setEditingId(r.id);
    setForm({ ...r });
    setError("");
  }

  async function confirmEdit() {
    if (!editingId || saving) return;

    setSaving(true);
    setError("");

    const supabase = createClient();
    const { data, error } = await supabase
      .from("club_requests")
      .update({
        client_name: form.clientName,
        phone: form.phone || null,
        whatsapp: form.whatsapp || "",
        email: form.email || null,
        cpf: form.cpf || null,
        status: form.status,
      })
      .eq("id", editingId)
      .select()
      .single();

    setSaving(false);

    if (error) {
      setError("Erro ao salvar os dados: " + error.message);
      return;
    }

    const updated = mapRequest(data);
    setRequests((current) =>
      current.map((r) => (r.id === editingId ? updated : r))
    );

    if (updated.clientId) {
      const store = loadStore();
      const nextClients = store.clients.map((c: any) =>
        c.id === updated.clientId
          ? {
              ...c,
              name: updated.clientName,
              phone: updated.phone,
              whatsapp: updated.whatsapp,
              email: updated.email,
              cpf: updated.cpf,
            }
          : c
      );
      saveStore({ ...store, clients: nextClients });
    }

    setEditingId(null);
    setForm({});
  }

  async function activateRequest(r: ClubRequest) {
    if (saving) return;

    setSaving(true);
    setError("");

    const supabase = createClient();
    const { data, error } = await supabase
      .from("club_requests")
      .update({ status: "ativa" })
      .eq("id", r.id)
      .select()
      .single();

    setSaving(false);

    if (error) {
      setError("Erro ao ativar a assinatura: " + error.message);
      return;
    }

    const updated = mapRequest(data);
    setRequests((current) =>
      current.map((item) => (item.id === r.id ? updated : item))
    );

    onActivate?.(updated);
  }

  async function removeRequest(id: string) {
    if (saving) return;

    const confirmed = window.confirm(
      "Deseja realmente excluir esta solicitação?"
    );
    if (!confirmed) return;

    setSaving(true);
    setError("");

    const supabase = createClient();
    const { error } = await supabase
      .from("club_requests")
      .delete()
      .eq("id", id);

    setSaving(false);

    if (error) {
      setError("Erro ao excluir a solicitação: " + error.message);
      return;
    }

    setRequests((current) => current.filter((r) => r.id !== id));
  }

  if (loading) {
    return (
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4 text-sm text-zinc-400">
        Carregando solicitações do Clube...
      </div>
    );
  }

  if (requests.length === 0 && !error) return null;

  return (
    <div className="bg-zinc-900/80 border border-[#D4AF37]/30 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-bold text-sm text-[#E5C158]">
          Assinaturas recebidas pelo link público /club ({requests.length})
        </h4>
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg p-3 text-xs">
          {error}
        </div>
      )}

      <div className="space-y-2.5">
        {requests.map((r) => (
          <div
            key={r.id}
            className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 text-xs space-y-2"
          >
            {editingId === r.id ? (
              <div className="space-y-2.5">
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  <label className="block">
                    <span className="text-zinc-400">Nome completo</span>
                    <input
                      value={form.clientName || ""}
                      onChange={(e) =>
                        setForm({ ...form, clientName: e.target.value })
                      }
                      className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5"
                    />
                  </label>

                  <label className="block">
                    <span className="text-zinc-400">CPF</span>
                    <input
                      value={form.cpf || ""}
                      onChange={(e) =>
                        setForm({ ...form, cpf: e.target.value })
                      }
                      className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5"
                    />
                  </label>

                  <label className="block">
                    <span className="text-zinc-400">WhatsApp</span>
                    <input
                      value={form.whatsapp || ""}
                      onChange={(e) =>
                        setForm({ ...form, whatsapp: e.target.value })
                      }
                      className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5"
                    />
                  </label>

                  <label className="block">
                    <span className="text-zinc-400">Telefone</span>
                    <input
                      value={form.phone || ""}
                      onChange={(e) =>
                        setForm({ ...form, phone: e.target.value })
                      }
                      className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5"
                    />
                  </label>

                  <label className="block">
                    <span className="text-zinc-400">E-mail</span>
                    <input
                      value={form.email || ""}
                      onChange={(e) =>
                        setForm({ ...form, email: e.target.value })
                      }
                      className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5"
                    />
                  </label>

                  <label className="block">
                    <span className="text-zinc-400">Status</span>
                    <select
                      value={form.status || "aguardando_pagamento"}
                      onChange={(e) =>
                        setForm({ ...form, status: e.target.value })
                      }
                      className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5"
                    >
                      <option value="aguardando_pagamento">Aguardando pagamento</option>
                      <option value="pagamento_confirmado">Pagamento confirmado</option>
                      <option value="ativa">Ativa</option>
                      <option value="pendente_renovacao">Pendente de renovação</option>
                      <option value="cancelada">Cancelada</option>
                      <option value="vencida">Vencida</option>
                      <option value="suspensa">Suspensa</option>
                    </select>
                  </label>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    disabled={saving}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={confirmEdit}
                    disabled={saving}
                    className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-black font-bold cursor-pointer disabled:opacity-50"
                  >
                    {saving ? "Salvando..." : "Salvar dados"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-white">
                      {r.status === "ativa" && (
                        <span className="text-amber-400 mr-1">⭐</span>
                      )}
                      {r.clientName}
                    </span>
                    <span className="text-[#E5C158] font-semibold">
                      • {r.planName}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        r.status === "ativa"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>

                  <p className="text-zinc-400">
                    WhatsApp: {r.whatsapp || "—"} • Tel: {r.phone || "—"} •
                    E-mail: {r.email || "—"} • CPF: {r.cpf || "—"}
                  </p>

                  <p className="text-zinc-500 text-[11px]">
                    Valor: R$ {Number(r.totalAmount || 0).toFixed(2)} (
                    {r.monthsCovered} mês(es)) • Pagamento: {r.paymentMethod} •
                    Termos: {r.termsVersion || "v1.0"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {r.status !== "ativa" && (
                    <button
                      type="button"
                      onClick={() => activateRequest(r)}
                      disabled={saving}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                    >
                      Ativar Assinatura
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => startEdit(r)}
                    disabled={saving}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[#E5C158] font-semibold cursor-pointer"
                  >
                    Editar dados
                  </button>

                  <button
                    type="button"
                    onClick={() => removeRequest(r.id)}
                    disabled={saving}
                    className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Excluir
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
