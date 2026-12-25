"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  Users, Search, Plus, Edit3, Trash2, Star, Calendar, CheckCircle2,
  AlertTriangle, Eye, Power, X, Crown
} from "lucide-react";
import { StoreData, Client, normalizePhone } from "@/lib/store";

type ExtClient = Client & {
  phone?: string;
  email?: string;
  cpf?: string;
  birthDate?: string;
  notes?: string;
  createdAt?: string;
};

type ClubSubLite = {
  id: string | number;
  clientName: string;
  planId: "barba" | "corte" | "combo";
  status: "ativo" | "suspenso" | "cancelado";
  lastClubUseISO?: string;
  usages: { id: number; service: string; barber: string; dateLabel: string; origin: string }[];
};

const CLUB_KEY = "barbearia_club_fixed_v3";
const PLAN_LABEL: Record<string, string> = {
  barba: "Barba Club (R$ 89,90)",
  corte: "Corte Club (R$ 89,90)",
  combo: "Corte Barba Club (R$ 129,90)",
};

function loadClubSubs(): ClubSubLite[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CLUB_KEY);
    if (!raw) return [];
    return JSON.parse(raw).subs ?? [];
  } catch {
    return [];
  }
}

export default function ClientsModule({
  store,
  update,
  onNewAppointment,
}: {
  store: StoreData;
  update: (next: StoreData) => void;
  onNewAppointment?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"todos" | "ativos" | "inativos" | "club">("todos");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [profileId, setProfileId] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string; existingId?: number } | null>(null);
  const [clubRequests, setClubRequests] = useState<any[]>([]);

  useEffect(() => {
    const supabase = createClient();

    async function loadRequests() {
      const { data, error } = await supabase
        .from("club_requests")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Erro ao carregar solicitações do Clube:", error.message);
        return;
      }

      setClubRequests(data || []);
    }

    loadRequests();

    const channel = supabase
      .channel("clients-club-requests")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "club_requests" },
        () => loadRequests()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Form
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [notes, setNotes] = useState("");

  const clubSubs = useMemo(() => loadClubSubs(), [store.clients.length, profileId]);

  function getActiveSub(clientName: string, clientPhone?: string, clientEmail?: string, clientCpf?: string): ClubSubLite | undefined {
    const onlyDigits = (v?: string) => String(v || "").replace(/\\D/g, "");
    const n = clientName.trim().toLowerCase();
    const ph = onlyDigits(clientPhone);
    const em = String(clientEmail || "").trim().toLowerCase();
    const doc = onlyDigits(clientCpf);

    const direct = clubSubs.find((sub) => sub.clientName.trim().toLowerCase() === n && sub.status === "ativo");
    if (direct) return direct;

    const hit = clubRequests.find((r) => {
      if (String(r.status || "").toLowerCase() !== "ativa") return false;

      const rName = String(r.client_name || "").trim().toLowerCase();
      const rWa = onlyDigits(r.whatsapp);
      const rTel = onlyDigits(r.phone);
      const rEm = String(r.email || "").trim().toLowerCase();
      const rCpf = onlyDigits(r.cpf);

      if (ph && ph.length >= 8 && (
        (rWa && (rWa === ph || rWa.endsWith(ph.slice(-9)) || ph.endsWith(rWa.slice(-9)))) ||
        (rTel && (rTel === ph || rTel.endsWith(ph.slice(-9)) || ph.endsWith(rTel.slice(-9))))
      )) return true;
      if (doc && doc.length >= 11 && rCpf === doc) return true;
      if (em && rEm === em) return true;
      if (n && rName === n) return true;
      return false;
    });

    if (!hit) return undefined;

    return {
      id: hit.id,
      clientName: hit.client_name || clientName,
      planId: (["barba", "corte", "combo"].includes(String(hit.plan_id)) ? String(hit.plan_id) : "combo") as "barba" | "corte" | "combo",
      status: "ativo",
      usages: [],
    };
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (store.clients as ExtClient[]).filter((c) => {
      const sub = getActiveSub(c.name, c.whatsapp || c.phone, c.email, (c as ExtClient).cpf);
      if (filter === "ativos" && !c.active) return false;
      if (filter === "inativos" && c.active) return false;
      if (filter === "club" && !sub) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.whatsapp.toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q)
      );
    });
  }, [store.clients, query, filter, clubSubs, clubRequests]);

  function openNew() {
    setEditingId(null);
    setName(""); setPhone(""); setWhatsapp(""); setEmail(""); setCpf(""); setBirthDate(""); setNotes("");
    setMsg(null);
    setShowForm(true);
  }

  function findClubRequestForClient(c: ExtClient) {
    const onlyDigits = (v?: string) => String(v || "").replace(/\\D/g, "");
    const n = c.name.trim().toLowerCase();
    const ph = onlyDigits(c.whatsapp || c.phone);
    const em = String(c.email || "").trim().toLowerCase();
    const doc = onlyDigits(c.cpf);

    return clubRequests.find((r) => {
      if (!r) return false;

      const rName = String(r.client_name || "").trim().toLowerCase();
      const rWa = onlyDigits(r.whatsapp);
      const rTel = onlyDigits(r.phone);
      const rEm = String(r.email || "").trim().toLowerCase();
      const rCpf = onlyDigits(r.cpf);

      if (ph && ph.length >= 8 && (
        (rWa && (rWa === ph || rWa.endsWith(ph.slice(-9)) || ph.endsWith(rWa.slice(-9)))) ||
        (rTel && (rTel === ph || rTel.endsWith(ph.slice(-9)) || ph.endsWith(rTel.slice(-9))))
      )) return true;
      if (doc && doc.length >= 11 && rCpf === doc) return true;
      if (em && rEm === em) return true;
      if (n && rName === n) return true;
      return false;
    }) || null;
  }

  function deleteClient(c: ExtClient) {
    if (!window.confirm(`Deseja realmente excluir o cliente "${c.name}"?`)) return;
    update({
      ...store,
      clients: store.clients.filter((x) => x.id !== c.id),
    });
    if (profileId === c.id) setProfileId(null);
    if (editingId === c.id) setShowForm(false);
    setMsg({ type: "ok", text: `Cliente "${c.name}" excluído com sucesso.` });
  }

  function openEdit(c: ExtClient) {
    const req = findClubRequestForClient(c);
    setEditingId(c.id);
    setName(c.name);
    setPhone(c.phone || req?.phone || req?.phone || "");
    setWhatsapp(c.whatsapp || req?.whatsapp || "");
    setEmail(c.email || req?.email || "");
    setCpf(c.cpf || req?.cpf || "");
    setBirthDate(c.birthDate || req?.birth_date || req?.birthDate || "");
    setNotes(c.notes ?? "");
    setMsg(null);
    setShowForm(true);
  }

  function saveClient() {
    if (!name.trim() || !whatsapp.trim()) {
      setMsg({ type: "err", text: "Informe pelo menos Nome completo e WhatsApp." });
      return;
    }
    const normWa = normalizePhone(whatsapp);
    const normEmail = email.trim().toLowerCase();

    const duplicate = (store.clients as ExtClient[]).find((c) => {
      if (editingId && c.id === editingId) return false;
      const sameWa = normWa.length >= 8 && normalizePhone(c.whatsapp) === normWa;
      const sameEmail = normEmail && (c.email ?? "").trim().toLowerCase() === normEmail;
      return sameWa || sameEmail;
    });

    if (duplicate) {
      setMsg({
        type: "err",
        text: `Já existe um cliente cadastrado com esses dados: ${duplicate.name}.`,
        existingId: duplicate.id,
      });
      return;
    }

    const payload: ExtClient = {
      id: editingId ?? Date.now(),
      name: name.trim(),
      phone: phone.trim() || undefined,
      whatsapp: whatsapp.trim(),
      email: email.trim() || undefined,
      cpf: cpf.trim() || undefined,
      birthDate: birthDate || undefined,
      notes: notes.trim() || undefined,
      createdAt: editingId
        ? ((store.clients.find((c) => c.id === editingId) as ExtClient | undefined)?.createdAt ?? new Date().toLocaleDateString("pt-BR"))
        : new Date().toLocaleDateString("pt-BR"),
      isSubscriber: Boolean(getActiveSub(name, phone, email, cpf)),
      planName: getActiveSub(name, phone, email, cpf) ? PLAN_LABEL[getActiveSub(name, phone, email, cpf)!.planId] : "Não assinante",
      active: editingId ? (store.clients.find((c) => c.id === editingId)?.active ?? true) : true,
    };

    const nextClients = editingId
      ? store.clients.map((c) => (c.id === editingId ? payload : c))
      : [payload, ...store.clients];

    update({ ...store, clients: nextClients });
    setShowForm(false);
    setEditingId(null);
    setMsg({ type: "ok", text: editingId ? "Cadastro atualizado com sucesso!" : "Cliente cadastrado com sucesso!" });
  }

  function toggleActive(id: number) {
    update({
      ...store,
      clients: store.clients.map((c) => (c.id === id ? { ...c, active: !c.active } : c)),
    });
  }

  const profileClient = (store.clients as ExtClient[]).find((c) => c.id === profileId) ?? null;
  const profileSub = profileClient ? getActiveSub(profileClient.name, profileClient.whatsapp || profileClient.phone, profileClient.email, (profileClient as ExtClient).cpf) : undefined;
  const profileAppts = profileClient
    ? store.appointments.filter((a) => a.clientName.trim().toLowerCase() === profileClient.name.trim().toLowerCase())
    : [];
  const profileMovs = profileClient
    ? store.cashMovements.filter((m) => m.description.toLowerCase().includes(profileClient.name.trim().toLowerCase()))
    : [];

  return (
    <div className="space-y-4">
      {/* Barra superior */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#D4AF37]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar por nome, telefone ou e-mail..."
            className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#D4AF37]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["todos", "ativos", "inativos", "club"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                filter === f ? "bg-[#D4AF37] text-zinc-950 border-[#F3D066]" : "bg-zinc-950 text-zinc-300 border-zinc-800"
              }`}
            >
              {f === "todos" ? "Todos" : f === "ativos" ? "Ativos" : f === "inativos" ? "Inativos" : "⭐ Clientes Club"}
            </button>
          ))}
          <button
            onClick={openNew}
            className="bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Novo Cliente
          </button>
        </div>
      </div>

      {msg && (
        <div className={`px-4 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${msg.type === "ok" ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-300" : "bg-red-500/10 border-red-500/40 text-red-300"}`}>
          <span className="flex items-center gap-2">
            {msg.type === "ok" ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {msg.text}
          </span>
          {msg.existingId && (
            <button onClick={() => setProfileId(msg.existingId!)} className="underline font-bold cursor-pointer">
              Abrir cadastro existente
            </button>
          )}
        </div>
      )}

      {/* Formulário */}
      {showForm && (
        <div className="bg-zinc-900/90 border border-[#D4AF37]/30 rounded-2xl p-5 space-y-3">
          <h3 className="font-bold text-base text-[#E5C158]">{editingId ? "Editar Cliente" : "Cadastrar Novo Cliente"}</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="block"><span className="text-zinc-400">Nome completo *</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Carlos Silva" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" /></label>
            <label className="block"><span className="text-zinc-400">WhatsApp *</span><input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(11) 99999-9999" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" /></label>
            <label className="block"><span className="text-zinc-400">Telefone celular (opc.)</span><input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-9999" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" /></label>
            <label className="block"><span className="text-zinc-400">E-mail (opc.)</span><input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemplo.com" type="email" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" /></label>
            <label className="block"><span className="text-zinc-400">CPF (opc.)</span><input value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="000.000.000-00" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" /></label>
            <label className="block"><span className="text-zinc-400">Data de nascimento (opc.)</span><input value={birthDate} onChange={(e) => setBirthDate(e.target.value)} type="date" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm" /></label>
          </div>
          <label className="block text-xs"><span className="text-zinc-400">Observações internas (opc.)</span><input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Preferências ou observações" className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-xs" /></label>
          <div className="flex gap-2">
            <button onClick={saveClient} className="bg-[#D4AF37] text-zinc-950 font-bold px-5 py-2 rounded-xl text-xs cursor-pointer">Salvar</button>
            <button onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
          </div>
        </div>
      )}

      {/* Lista de Clientes */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl overflow-x-auto">
        {filtered.length === 0 ? (
          <p className="p-6 text-sm text-zinc-500 flex items-center gap-2"><Users className="w-4 h-4" /> Nenhum cliente encontrado.</p>
        ) : (
          <table className="w-full text-sm text-left min-w-[640px]">
            <thead className="text-xs text-zinc-400 border-b border-zinc-800 bg-black/40">
              <tr>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">WhatsApp</th>
                <th className="py-3 px-4">E-mail</th>
                <th className="py-3 px-4">Plano / Status</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const sub = getActiveSub(c.name, c.whatsapp || c.phone, c.email, (c as ExtClient).cpf);
                const req = findClubRequestForClient(c as ExtClient);
                const displayEmail = c.email || req?.email || "—";
                const bdayRaw = String((c as ExtClient).birthDate || req?.birth_date || req?.birthDate || "");
                const today = new Date();
                const todayMD = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
                const isBirthdayToday = Boolean(bdayRaw && bdayRaw.length >= 10 && bdayRaw.slice(5, 10) === todayMD);
                return (
                  <tr key={c.id} className="border-b border-zinc-800/60 hover:bg-zinc-800/30">
                    <td className="py-3 px-4 font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        {sub && <Star className="w-4 h-4 fill-[#F3D066] text-[#F3D066]" />}
                        {c.name}{isBirthdayToday && <span className="ml-2 px-2 py-0.5 rounded-full bg-pink-500/20 border border-pink-400/40 text-pink-300 text-[10px] font-bold">🎂 Aniversário hoje!</span>}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs">{c.whatsapp}</td>
                    <td className="py-3 px-4 text-xs text-zinc-400">{displayEmail}</td>
                    <td className="py-3 px-4 text-xs">
                      {sub ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#F3D066] border border-[#D4AF37]/40 font-semibold">
                          {PLAN_LABEL[sub.planId]}
                        </span>
                      ) : (
                        <span className={`px-2 py-0.5 rounded-full border ${c.active ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30" : "bg-zinc-800 text-zinc-400 border-zinc-700"}`}>
                          {c.active ? "Ativo" : "Inativo"}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex justify-end gap-1.5">
                        <button onClick={() => setProfileId(c.id)} title="Ver perfil" className="p-1.5 rounded-lg bg-zinc-800 text-[#E5C158] hover:bg-zinc-700 cursor-pointer"><Eye className="w-4 h-4" /></button>
                        <button onClick={() => openEdit(c)} title="Editar" className="p-1.5 rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 cursor-pointer"><Edit3 className="w-4 h-4" /></button>
                        <button onClick={() => toggleActive(c.id)} title="Ativar/Inativar" className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 cursor-pointer"><Power className={`w-4 h-4 ${c.active ? "text-emerald-400" : "text-red-400"}`} /></button>
                        <button onClick={() => deleteClient(c as ExtClient)} title="Excluir" className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal Perfil Completo */}
      {profileClient && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-[#D4AF37]/40 rounded-2xl p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-extrabold text-lg text-[#E5C158] flex items-center gap-1.5">
                  {profileSub && <Star className="w-5 h-5 fill-[#F3D066] text-[#F3D066]" />}
                  {profileClient.name}
                </h4>
                <p className="text-xs text-zinc-400">Cadastro: {profileClient.createdAt ?? "—"} · {profileClient.active ? "Ativo" : "Inativo"}</p>
              </div>
              <button onClick={() => setProfileId(null)} className="text-zinc-400 hover:text-white cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3 text-xs space-y-1">
              <p><strong>WhatsApp:</strong> {profileClient.whatsapp} {profileClient.phone ? `· Cel: ${profileClient.phone}` : ""}</p>
              <p><strong>E-mail:</strong> {profileClient.email ?? "—"}</p>
              {profileClient.cpf && <p><strong>CPF:</strong> {profileClient.cpf}</p>}
              {profileClient.birthDate && <p><strong>Nascimento:</strong> {profileClient.birthDate}</p>}
              {profileClient.notes && <p><strong>Obs.:</strong> {profileClient.notes}</p>}
            </div>

            <div className="bg-zinc-950/70 border border-[#D4AF37]/30 rounded-xl p-3 text-xs space-y-1">
              <p className="font-bold text-[#E5C158] flex items-center gap-1"><Crown className="w-3.5 h-3.5" /> Clube de Assinatura</p>
              {profileSub ? (
                <>
                  <p>Plano: <strong>{PLAN_LABEL[profileSub.planId]}</strong> · Status: <span className="text-emerald-400">Ativo</span></p>
                  <p>Utilizações registradas: {profileSub.usages.length}</p>
                </>
              ) : (
                <p className="text-zinc-500">Não possui assinatura Club ativa.</p>
              )}
            </div>

            <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3 text-xs space-y-1">
              <p className="font-bold text-zinc-200">Histórico de Agendamentos ({profileAppts.length})</p>
              {profileAppts.length === 0 ? <p className="text-zinc-500">Sem agendamentos.</p> : profileAppts.map((a) => (
                <p key={a.id} className="text-zinc-300">{a.dateTime.replace("T", " ")} · {a.service} ({a.barber}) — {a.status}</p>
              ))}
            </div>

            <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3 text-xs space-y-1">
              <p className="font-bold text-zinc-200">Histórico Financeiro ({profileMovs.length})</p>
              {profileMovs.length === 0 ? <p className="text-zinc-500">Sem movimentações registradas.</p> : profileMovs.map((m) => (
                <p key={m.id} className="flex justify-between"><span>{m.date} · {m.description}</span><strong className="text-emerald-400">R$ {m.amount.toFixed(2)}</strong></p>
              ))}
            </div>

            {onNewAppointment && (
              <button onClick={() => { setProfileId(null); onNewAppointment(); }} className="w-full py-2.5 rounded-xl bg-[#D4AF37] text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                <Calendar className="w-4 h-4" /> Novo Agendamento
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
