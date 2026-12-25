"use client";

import { useEffect, useState } from "react";
import {
  UserCheck, Plus, Edit3, Trash2, History, CheckCircle2, ShieldCheck, X
} from "lucide-react";
import { StoreData, Barber, BarberPermissions } from "@/lib/store";

const INTERVAL_SLOTS: string[] = (() => {
  const a: string[] = [];
  for (let m = 8 * 60; m <= 20 * 60; m += 30) a.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return a;
})();

function maskCep(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

function maskCnpj(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

type ExtBarber = Barber & {
  phone?: string;
  email?: string;
  role?: string;
  hiredAt?: string;
  notes?: string;
  active?: boolean;
  cep?: string;
  address?: string;
  addressNum?: string;
  neighborhood?: string;
  city?: string;
  uf?: string;
  meiCnpj?: string;
};

type CollabLog = {
  id: number;
  barberName: string;
  action: "cadastro" | "edicao" | "permissao" | "exclusao";
  detail: string;
  at: string;
};

type ClubPlanLite = { name: string; monthlyPrice: number; includedServices?: string[]; commissionPct?: number; active?: boolean };

function loadClubInfo(): { plans: ClubPlanLite[]; globalPct: number; limit: number } {
  if (typeof window === "undefined") return { plans: [], globalPct: 40, limit: 4 };
  try {
    const raw = window.localStorage.getItem("barbearia_club_fixed_v3");
    if (!raw) return { plans: [], globalPct: 40, limit: 4 };
    const s = JSON.parse(raw);
    return {
      plans: Array.isArray(s?.plans) ? s.plans : [],
      globalPct: Number(s?.settings?.clubCommissionPct) || 40,
      limit: Math.max(1, Number(s?.settings?.monthlyLimit) || 4),
    };
  } catch {
    return { plans: [], globalPct: 40, limit: 4 };
  }
}

function clubCommissionLine(b: ExtBarber): string {
  const info = loadClubInfo();
  const ativos = info.plans.filter((p) => p.active !== false);
  const pctTxt = b.clubCommissionPct != null ? `${b.clubCommissionPct}% (personalizado)` : `padrão ${info.globalPct}%`;
  if (!ativos.length) return `Comissão Club: ${pctTxt} — sem planos ativos`;
  return `Comissão Club (${pctTxt}) — por uso: ${ativos.map((p) => `${p.name}: R$ ${((p.monthlyPrice * (b.clubCommissionPct ?? p.commissionPct ?? info.globalPct)) / 100 / info.limit).toFixed(2)}`).join(" · ")}`;
}

const LOG_KEY = "barbearia_collab_logs_v1";

function loadLogs(): CollabLog[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function CollaboratorsModule({
  store,
  update,
}: {
  store: StoreData;
  update: (next: StoreData) => void;
}) {
  const [logs, setLogs] = useState<CollabLog[]>(() => loadLogs());
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showLogs, setShowLogs] = useState(false);
  const [msg, setMsg] = useState("");
  const [escalaBarber, setEscalaBarber] = useState<ExtBarber | null>(null);
  const [escDays, setEscDays] = useState<number[]>([]);
  const [escStart, setEscStart] = useState("09:00");
  const [escEnd, setEscEnd] = useState("19:00");
  const [escLunchStart, setEscLunchStart] = useState("");
  const [escLunchEnd, setEscLunchEnd] = useState("");
  const [escFolga, setEscFolga] = useState<number | null>(null);

  // Form completo
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Barbeiro");
  const [hiredAt, setHiredAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [cep, setCep] = useState("");
  const [address, setAddress] = useState("");
  const [addressNum, setAddressNum] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState("");
  const [uf, setUf] = useState("");
  const [meiCnpj, setMeiCnpj] = useState("");
  const [clubPct, setClubPct] = useState("");
  const [portalAccess, setPortalAccess] = useState(true);
  const [portalPass, setPortalPass] = useState("");

  const [cepStatus, setCepStatus] = useState<"idle" | "loading" | "ok" | "erro">("idle");

  useEffect(() => {
    const d = cep.replace(/\D/g, "");
    if (d.length !== 8) {
      setCepStatus("idle");
      return;
    }
    let active = true;
    setCepStatus("loading");
    fetch(`https://viacep.com.br/ws/${d}/json/`)
      .then((r) => r.json())
      .then((data: { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string }) => {
        if (!active) return;
        if (data.erro) {
          setCepStatus("erro");
          return;
        }
        if (data.logradouro) setAddress(data.logradouro);
        if (data.bairro) setNeighborhood(data.bairro);
        setCity(data.localidade || "");
        setUf(data.uf || "");
        setCepStatus("ok");
      })
      .catch(() => {
        if (active) setCepStatus("erro");
      });
    return () => {
      active = false;
    };
  }, [cep]);

  // Modal de exclusão com motivo obrigatório
  const [deleteTarget, setDeleteTarget] = useState<ExtBarber | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  function addLog(barberName: string, action: CollabLog["action"], detail: string) {
    const next: CollabLog[] = [
      { id: Date.now() + Math.floor(Math.random() * 1000), barberName, action, detail, at: new Date().toLocaleString("pt-BR") },
      ...logs,
    ];
    setLogs(next);
    if (typeof window !== "undefined") window.localStorage.setItem(LOG_KEY, JSON.stringify(next));
  }

  function openNew() {
    setEditingId(null);
    setName(""); setPhone(""); setEmail(""); setRole("Barbeiro");
    setHiredAt(new Date().toISOString().slice(0, 10));
    setNotes("");
    setCep(""); setAddress(""); setAddressNum(""); setNeighborhood(""); setCity(""); setUf(""); setMeiCnpj("");
    setShowForm(true);
  }

  function openEdit(b: ExtBarber) {
    setEditingId(b.id);
    setName(b.name);
    setPhone(b.phone ?? "");
    setEmail(b.email ?? "");
    setRole(b.role ?? "Barbeiro");
    setHiredAt(b.hiredAt ?? new Date().toISOString().slice(0, 10));
    setNotes(b.notes ?? "");
    setCep(b.cep ?? ""); setAddress(b.address ?? ""); setAddressNum(b.addressNum ?? ""); setNeighborhood(b.neighborhood ?? ""); setCity(b.city ?? ""); setUf(b.uf ?? ""); setMeiCnpj(b.meiCnpj ?? ""); setClubPct(b.clubCommissionPct != null ? String(b.clubCommissionPct) : "");
    setPortalAccess(b.portalAccess !== false);
    setPortalPass("");
    setShowForm(true);
  }

  function saveBarber() {
    if (!name.trim()) return;
    if (editingId) {
      update({
        ...store,
        barbers: store.barbers.map((b) =>
          b.id === editingId
            ? { ...(b as ExtBarber), name: name.trim(), phone: phone.trim() || undefined, email: email.trim() || undefined, role: role.trim() || "Barbeiro", hiredAt, notes: notes.trim() || undefined, cep: cep.trim() || undefined, address: address.trim() || undefined, addressNum: addressNum.trim() || undefined, neighborhood: neighborhood.trim() || undefined, city: city.trim() || undefined, uf: uf.trim() || undefined, meiCnpj: meiCnpj.trim() || undefined, clubCommissionPct: clubPct.trim() === "" ? undefined : Math.max(0, Number(clubPct) || 0), password: portalPass.trim() ? portalPass.trim() : (b as ExtBarber).password, portalAccess }
            : b
        ),
      });
      addLog(name.trim(), "edicao", `Cadastro atualizado (cargo: ${role})`);
      setMsg(`Colaborador "${name.trim()}" atualizado.`);
    } else {
      const novo: ExtBarber = {
        id: Date.now(),
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        role: role.trim() || "Barbeiro",
        hiredAt,
        notes: notes.trim() || undefined,
        active: true,
        cep: cep.trim() || undefined,
        address: address.trim() || undefined,
        addressNum: addressNum.trim() || undefined,
        neighborhood: neighborhood.trim() || undefined,
        city: city.trim() || undefined,
        uf: uf.trim() || undefined,
        meiCnpj: meiCnpj.trim() || undefined,
        serviceCommissionPct: 0,
        productCommissionPct: 0,
        clubCommissionPct: clubPct.trim() === "" ? undefined : Math.max(0, Number(clubPct) || 0),
        portalAccess,
        password: portalPass.trim() || "1234",
        permissions: { viewAgenda: true, viewCommissions: true, comanda: false },
      };
      update({ ...store, barbers: [...store.barbers, novo] });
      addLog(novo.name, "cadastro", `Novo colaborador cadastrado (cargo: ${role})`);
      setMsg(`Colaborador "${novo.name}" cadastrado.`);
    }
    setShowForm(false);
    setEditingId(null);
    setPortalPass("");
    setPortalAccess(true);
    setClubPct("");
  }

  function openEscala(b: ExtBarber) {
    setEscalaBarber(b);
    const wd = b.workDays;
    setEscDays(Array.isArray(wd) && wd.length > 0 ? [...wd] : [1, 2, 3, 4, 5, 6]);
    setEscStart(b.workStart || "09:00");
    setEscEnd(b.workEnd || "19:00");
    const lb = store.lunchBreaks?.[b.name];
    setEscLunchStart(lb?.start || "");
    setEscLunchEnd(lb?.end || "");
    let folga: number | null = null;
    try {
      const raw = localStorage.getItem("barbearia_appointments_v1");
      const evs: any[] = raw ? JSON.parse(raw) : [];
      const ev = evs.find((x: any) => x.kind === "bloqueio" && x.barber === b.name && x.clientName === "Folga" && String(x.notes || "").includes("Folga fixa semanal"));
      if (ev) {
        const m = String(ev.notes).match(/Folga fixa semanal \(([^)]+)\)/);
        const nome = (m?.[1] || "").trim().toLowerCase();
        const par = Object.entries(diasNomeCompleto).find(([, v]) => v === nome);
        if (par) folga = Number(par[0]);
      }
    } catch {}
    setEscFolga(folga);
  }

  function saveEscala() {
    if (!escalaBarber) return;
    if ((escLunchStart && !escLunchEnd) || (!escLunchStart && escLunchEnd)) {
      setMsg("Intervalo incompleto — preencha início e fim (ou deixe os dois vazios).");
      return;
    }
    if (escLunchStart && escLunchEnd && escLunchEnd <= escLunchStart) {
      setMsg("O fim do intervalo deve ser depois do início.");
      return;
    }
    const nomeBarber = escalaBarber.name;
    update({
      ...store,
      barbers: store.barbers.map((b) =>
        b.id === escalaBarber.id ? { ...b, workDays: [...escDays], workStart: escStart || undefined, workEnd: escEnd || undefined } : b
      ),
      lunchBreaks: { ...(store.lunchBreaks || {}), [nomeBarber]: { start: escLunchStart, end: escLunchEnd } },
    });

    // Folga fixa semanal: substitui bloqueios antigos e recria nos próximos 6 meses
    const raw = localStorage.getItem("barbearia_appointments_v1");
    const existing: any[] = raw ? JSON.parse(raw) : [];
    const isFolga = (ev: any) => ev.kind === "bloqueio" && ev.barber === nomeBarber && ev.clientName === "Folga" && String(ev.notes || "").includes("Folga fixa semanal");
    const semFolga = existing.filter((ev: any) => !isFolga(ev));
    let folgaMsg = "sem folga fixa";
    if (escFolga === null) {
      if (semFolga.length !== existing.length) {
        localStorage.setItem("barbearia_appointments_v1", JSON.stringify(semFolga));
        addLog(nomeBarber, "edicao", "Folgas fixas removidas da agenda");
      }
    } else {
      const novos: any[] = [];
      const cur = new Date(new Date().toISOString().slice(0, 10) + "T12:00:00");
      const end = new Date(cur.getTime() + 180 * 86400000);
      let idx = 0;
      while (cur <= end) {
        if (cur.getDay() === escFolga) {
          novos.push({
            id: Date.now() + idx,
            kind: "bloqueio",
            date: cur.toISOString().slice(0, 10),
            startTime: "06:00",
            duration: 1080,
            clientName: "Folga",
            barber: nomeBarber,
            services: [],
            products: [],
            discount: 0,
            status: "agendado",
            notes: `Folga fixa semanal (${diasNomeCompleto[escFolga]}) — Colaboradores`,
          });
          idx++;
        }
        cur.setDate(cur.getDate() + 1);
      }
      localStorage.setItem("barbearia_appointments_v1", JSON.stringify([...semFolga, ...novos]));
      folgaMsg = "folga fixa toda " + diasNomeCompleto[escFolga] + " (" + novos.length + " datas nos próximos 6 meses)";
    }
    addLog(nomeBarber, "edicao", "Escala atualizada: " + escDays.length + " dias (" + escStart + "–" + escEnd + "), intervalo " + (escLunchStart || "—") + " às " + (escLunchEnd || "—") + ", " + folgaMsg);
    setMsg("Escala de \"" + nomeBarber + "\" salva (" + folgaMsg + ").");
    setEscalaBarber(null);
  }

  function togglePerm(b: ExtBarber, key: keyof BarberPermissions, label: string) {
    const nextVal = !b.permissions[key];
    update({
      ...store,
      barbers: store.barbers.map((x) =>
        x.id === b.id ? { ...x, permissions: { ...x.permissions, [key]: nextVal } } : x
      ),
    });
    addLog(b.name, "permissao", `Permissão "${label}" ${nextVal ? "ativada" : "desativada"}`);
  }

  function confirmDelete() {
    if (!deleteTarget || !deleteReason.trim()) return;
    update({ ...store, barbers: store.barbers.filter((x) => x.id !== deleteTarget.id) });
    addLog(deleteTarget.name, "exclusao", `Excluído — Motivo: ${deleteReason.trim()}`);
    setMsg(`Colaborador "${deleteTarget.name}" excluído e registrado no relatório.`);
    setDeleteTarget(null);
    setDeleteReason("");
  }

  const diasNomeCompleto: Record<number, string> = { 0: "domingo", 1: "segunda", 2: "terça", 3: "quarta", 4: "quinta", 5: "sexta", 6: "sábado" };


  return (
    <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-xl text-[#E5C158] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5" /> Colaboradores & Permissões
          </h2>
          <p className="text-xs text-zinc-400">As comissões são definidas individualmente em cada Serviço e Produto.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowLogs((v) => !v)}
            className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-4 h-4" /> Relatório ({logs.length})
          </button>
          <button
            onClick={openNew}
            className="bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Adicionar Colaborador
          </button>
        </div>
      </div>

      {msg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}

      {/* Formulário completo */}
      {showForm && (
        <div className="bg-zinc-950/70 border border-[#D4AF37]/30 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base text-[#E5C158]">{editingId ? "Editar Colaborador" : "Novo Colaborador"}</h3>
            <button onClick={() => setShowForm(false)} className="text-zinc-400 hover:text-white cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="block">
              <span className="text-zinc-400">Nome completo *</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: João Silva" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">WhatsApp / Telefone</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-9999" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">E-mail</span>
              <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="colaborador@email.com" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">Cargo / Função</span>
              <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Barbeiro, Recepção..." className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">Data de admissão</span>
              <input value={hiredAt} onChange={(e) => setHiredAt(e.target.value)} type="date" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="text-zinc-400">Observações internas</span>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="border border-zinc-800 rounded-xl p-3.5 space-y-3">
            <p className="text-[11px] uppercase tracking-wider text-[#E5C158] font-bold">Endereço</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="block">
                <span className="text-zinc-400">CEP</span>
                <input value={cep} onChange={(e) => setCep(maskCep(e.target.value))} placeholder="00000-000" inputMode="numeric" maxLength={9} className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
              </label>
              {cepStatus === "loading" && <p className="col-span-full text-[11px] text-sky-300">Buscando endereço pelo CEP…</p>}
              {cepStatus === "ok" && <p className="col-span-full text-[11px] text-emerald-300">Endereço preenchido automaticamente ✓ (ainda pode ajustar se quiser)</p>}
              {cepStatus === "erro" && <p className="col-span-full text-[11px] text-red-300">CEP não encontrado — preencha o endereço manualmente.</p>}
              <label className="block">
                <span className="text-zinc-400">Endereço (rua)</span>
                <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Rua das Flores" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-zinc-400">Número</span>
                <input value={addressNum} onChange={(e) => setAddressNum(e.target.value)} placeholder="123" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-zinc-400">Bairro</span>
                <input value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} placeholder="Centro" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-zinc-400">Cidade</span>
                <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="São Paulo" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-zinc-400">UF</span>
                <select value={uf} onChange={(e) => setUf(e.target.value)} className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm cursor-pointer">
                  <option value="">—</option>
                  {["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <p className="text-[11px] uppercase tracking-wider text-[#E5C158] font-bold">MEI</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="block">
                <span className="text-zinc-400">CNPJ do MEI</span>
                <input value={meiCnpj} onChange={(e) => setMeiCnpj(maskCnpj(e.target.value))} placeholder="00.000.000/0000-00" inputMode="numeric" maxLength={18} className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
              </label>
            </div>
            <p className="text-[11px] uppercase tracking-wider text-[#E5C158] font-bold">Comissão Club</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="block">
                <span className="text-zinc-400">Comissão Club (%) — vazio = usa o padrão dos planos</span>
                <input value={clubPct} onChange={(e) => setClubPct(e.target.value)} type="number" min="0" max="100" placeholder="Ex: 45" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
              </label>
            </div>
            <p className="text-[11px] uppercase tracking-wider text-[#E5C158] font-bold">Acesso do portal</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={portalAccess} onChange={(e) => setPortalAccess(e.target.checked)} /> Autorizar acesso ao portal (login/senha)</label>
              <label className="block">
                <span className="text-zinc-400">Senha (vazio = mantém a atual; colaborador novo sem senha = 1234)</span>
                <input value={portalPass} onChange={(e) => setPortalPass(e.target.value)} placeholder="Senha inicial ou reset" className="w-full mt-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm" />
              </label>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={saveBarber} className="bg-[#D4AF37] text-zinc-950 font-bold px-5 py-2 rounded-xl text-xs cursor-pointer">Salvar</button>
            <button onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl bg-zinc-800 text-xs cursor-pointer">Cancelar</button>
          </div>
        </div>
      )}

      {/* Lista de colaboradores */}
      <div className="space-y-2.5">
        {(store.barbers as ExtBarber[]).map((b) => (
          <div key={b.id} className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#B8860B] to-[#F3D066] text-zinc-950 font-extrabold text-xs flex items-center justify-center">
                {b.name.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <p className="font-bold flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" /> {b.name}
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">{b.role ?? "Barbeiro"}</span>
                  {b.portalAccess === false ? <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/40 text-red-300">Portal bloqueado</span> : <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">Portal OK</span>}
                </p>
                <p className="text-[11px] text-zinc-400">
                  {b.phone ?? "Sem telefone"} {b.email ? `· ${b.email}` : ""} {b.hiredAt ? `· Desde ${b.hiredAt}` : ""}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-zinc-400 w-full">{clubCommissionLine(b)}</p>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={b.permissions.viewAgenda} onChange={() => togglePerm(b, "viewAgenda", "Agenda")} /> Agenda</label>
              <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={b.permissions.viewCommissions} onChange={() => togglePerm(b, "viewCommissions", "Comissões")} /> Comissões</label>
              <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={Boolean(b.permissions.comanda)} onChange={() => togglePerm(b, "comanda", "Comanda")} /> Comanda</label>
              <button type="button" onClick={() => openEscala(b)} title="Escala, intervalo e folga" className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[11px] font-semibold hover:bg-sky-500/25 whitespace-nowrap cursor-pointer">Escala</button>
              <button onClick={() => openEdit(b)} title="Editar" className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"><Edit3 className="w-4 h-4" /></button>
              <button onClick={() => { setDeleteTarget(b); setDeleteReason(""); }} title="Excluir" className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-red-400 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        ))}
      </div>

      {/* Relatório de movimentações */}
      {showLogs && (
        <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-4 space-y-2">
          <h4 className="font-bold text-sm text-[#E5C158]">Relatório de Movimentações ({logs.length})</h4>
          {logs.length === 0 ? (
            <p className="text-xs text-zinc-500">Nenhuma movimentação registrada ainda.</p>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="flex flex-wrap justify-between items-center gap-2 text-xs bg-zinc-900/70 border border-zinc-800 px-3 py-2 rounded-lg">
                <span>
                  <strong className={l.action === "exclusao" ? "text-red-400" : l.action === "cadastro" ? "text-emerald-400" : "text-[#F3D066]"}>[{l.action.toUpperCase()}]</strong>{" "}
                  <strong>{l.barberName}</strong> — {l.detail}
                </span>
                <span className="text-zinc-500">{l.at}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal de exclusão */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-red-500/40 rounded-2xl p-5 max-w-sm w-full space-y-3">
            <h4 className="font-bold text-base text-red-400">Excluir Colaborador — {deleteTarget.name}</h4>
            <p className="text-xs text-zinc-400">Informe o motivo obrigatório. Ele ficará registrado no relatório.</p>
            <input
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Ex: desligamento, cadastro duplicado..."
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

      {escalaBarber && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-sky-500/40 rounded-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-sky-300">Escala semanal</h3>
                <p className="text-xs text-zinc-400">Colaborador: {escalaBarber.name}</p>
              </div>
              <button type="button" onClick={() => setEscalaBarber(null)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <div className="space-y-2.5 text-xs">
              <span className="text-zinc-400">Dias de trabalho</span>
              <div className="grid grid-cols-7 gap-1.5">
                {([
                  { d: 1, label: "Seg" }, { d: 2, label: "Ter" }, { d: 3, label: "Qua" }, { d: 4, label: "Qui" },
                  { d: 5, label: "Sex" }, { d: 6, label: "Sáb" }, { d: 0, label: "Dom" },
                ] as const).map((item) => (
                  <button key={item.d} type="button" onClick={() => setEscDays(escDays.includes(item.d) ? escDays.filter((x) => x !== item.d) : [...escDays, item.d])} className={`py-2 rounded-lg border font-semibold cursor-pointer ${escDays.includes(item.d) ? "bg-sky-500 text-black border-sky-400" : "bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-sky-500/40"}`}>{item.label}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block"><span className="text-zinc-400">Entrada</span><input type="time" step={1800} value={escStart} onChange={(e) => setEscStart(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
                <label className="block"><span className="text-zinc-400">Saída</span><input type="time" step={1800} value={escEnd} onChange={(e) => setEscEnd(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2" /></label>
              </div>
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="text-zinc-400">Intervalo início</span>
                    <select value={escLunchStart} onChange={(e) => setEscLunchStart(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2 cursor-pointer">
                      <option value="">— sem intervalo —</option>
                      {INTERVAL_SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-zinc-400">Intervalo fim</span>
                    <select value={escLunchEnd} onChange={(e) => setEscLunchEnd(e.target.value)} className="w-full mt-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-2 cursor-pointer">
                      <option value="">— escolha —</option>
                      {INTERVAL_SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-zinc-500">Atalhos comuns:</span>
                  {([["12:00", "13:00"], ["12:00", "14:00"], ["11:30", "13:00"], ["13:00", "14:00"]] as const).map(([s, e]) => (
                    <button key={s + "-" + e} type="button" onClick={() => { setEscLunchStart(s); setEscLunchEnd(e); }} className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${escLunchStart === s && escLunchEnd === e ? "bg-sky-500 text-black border-sky-400" : "bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-sky-500/40"}`}>{s}–{e}</button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-zinc-500">Fora da escala e no intervalo os horários ficam ocultos na agenda pública. Dias desmarcados ficam indisponíveis para o cliente.</p>
              <div className="pt-1 space-y-1.5">
                <span className="text-zinc-400">Folga fixa semanal</span>
                <p className="text-[11px] text-zinc-500">Padrão Segunda a Quarta; use a exceção se precisar. Salvar recria os bloqueios de folga dos próximos 6 meses.</p>
                <div className="grid grid-cols-3 gap-2">
                  {([{ d: 1, label: "Segunda" }, { d: 2, label: "Terça" }, { d: 3, label: "Quarta" }] as const).map((item) => (
                    <button key={item.d} type="button" onClick={() => setEscFolga(item.d)} className={`py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${escFolga === item.d ? "bg-amber-500 text-black border-amber-400" : "bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-amber-500/40"}`}>{item.label}</button>
                  ))}
                </div>
                <p className="text-[11px] text-zinc-500">Folga excepcional (se precisar):</p>
                <div className="grid grid-cols-3 gap-2">
                  {([{ d: 4, label: "Quinta" }, { d: 5, label: "Sexta" }, { d: 6, label: "Sábado" }] as const).map((item) => (
                    <button key={item.d} type="button" onClick={() => setEscFolga(item.d)} className={`py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${escFolga === item.d ? "bg-amber-500 text-black border-amber-400" : "bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-amber-500/40"}`}>{item.label}</button>
                  ))}
                </div>
                <button type="button" onClick={() => setEscFolga(null)} className={`text-[11px] underline cursor-pointer ${escFolga === null ? "text-red-300" : "text-zinc-400 hover:text-red-300"}`}>Sem folga fixa (remove os bloqueios de folga deste colaborador)</button>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setEscalaBarber(null)} className="px-3 py-2 rounded-lg bg-zinc-800 text-xs font-bold cursor-pointer">Cancelar</button>
              <button type="button" onClick={saveEscala} className="px-3 py-2 rounded-lg bg-sky-500 text-black text-xs font-bold cursor-pointer">Salvar escala</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
