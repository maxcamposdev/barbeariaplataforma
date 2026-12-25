"use client";
import DashboardModule from "@/components/DashboardModule";
import CollaboratorsModule from "@/components/CollaboratorsModule";
import ClientsModule from "@/components/ClientsModule";
import ProductsModule from "@/components/ProductsModule";
import ServicesAndClubModule from "@/components/ServicesAndClubModule";
import AppointmentsModule from "@/components/AppointmentsModule";
import AdminNotificationsCenter from "@/components/AdminNotificationsCenter";

import { useEffect, useState } from "react";
import {
  Wallet, Calendar, Scissors, ShoppingBag, Users, Crown, ShieldCheck,
  Plus, Trash2, ArrowUpCircle, ArrowDownCircle, TrendingUp, DollarSign, Percent
} from "lucide-react";
import {
  DEFAULT_STORE, loadStore, saveStore, normalizePhone,
  StoreData, Appointment, BarberPermissions
} from "@/lib/store";
import AdminAuthGate from "@/components/AdminAuthGate";
import CashRegisterModule from "@/components/CashRegisterModule";
import { readAppSnapshot, writeAppSnapshot, subscribeAppSnapshot } from "@/lib/supabase/sync";

type AdminTab = "menu" | "dashboard" | "caixa" | "agendamentos" | "servicos" | "produtos" | "clientes" | "club" | "colaboradores";

const STATUS_STYLE: Record<Appointment["status"], string> = {
  Pendente: "bg-[#D4AF37]/15 text-[#F3D066] border-[#D4AF37]/40",
  Confirmado: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  Concluído: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
};

export default function AdminPage() {
  const [store, setStore] = useState<StoreData>(DEFAULT_STORE);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<AdminTab>(() => {
    if (typeof window !== "undefined") {
      const saved = window.sessionStorage.getItem("barbearia_admin_active_tab");
      if (saved) return saved as AdminTab;
    }
    return "menu";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("barbearia_admin_active_tab", tab);
    }
  }, [tab]);

  // Caixa
  const [cashDesc, setCashDesc] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const [cashType, setCashType] = useState<"entrada" | "saida">("entrada");

  // Serviços
  const [svcName, setSvcName] = useState("");
  const [svcPrice, setSvcPrice] = useState("");
  const [svcPct, setSvcPct] = useState("50");

  // Produtos & Venda
  const [prodName, setProdName] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodStock, setProdStock] = useState("");
  const [saleProdId, setSaleProdId] = useState("");
  const [saleBarber, setSaleBarber] = useState("");
  const [saleQty, setSaleQty] = useState("1");

  // Clientes
  const [cliName, setCliName] = useState("");
  const [cliPhone, setCliPhone] = useState("");
  const [cliMsg, setCliMsg] = useState("");

  // Colaboradores & Comissões
  const [barberName, setBarberName] = useState("");
  const [barberSvcPct, setBarberSvcPct] = useState("50");
  const [barberProdPct, setBarberProdPct] = useState("10");
  const [commissionView, setCommissionView] = useState<"admin" | string>("admin");

  useEffect(() => {
    let active = true;
    const cached = loadStore();
    setStore(cached);
    setSaleProdId(String(cached.products[0]?.id ?? ""));
    setSaleBarber(cached.barbers[0]?.name ?? "");
    const unsubscribe = subscribeAppSnapshot<StoreData>((remote) => {
      if (!active) return;
      setStore(remote);
      saveStore(remote);
    });
    readAppSnapshot<StoreData>(cached)
      .then((remote) => {
        if (!active) return;
        setStore(remote);
        saveStore(remote);
        setSaleProdId(String(remote.products[0]?.id ?? ""));
        setSaleBarber(remote.barbers[0]?.name ?? "");
      })
      .catch((error) => console.error("Falha ao carregar dados sincronizados do Supabase:", error))
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; unsubscribe(); };
  }, []);

  function update(next: StoreData) {
    setStore(next);
    saveStore(next); // cache local para continuidade temporária se a rede cair
    void writeAppSnapshot(next).catch((error) => {
      console.error("Falha ao sincronizar alterações com o Supabase:", error);
      alert("Não foi possível sincronizar esta alteração. Verifique a conexão e as permissões do Supabase.");
    });
  }

  function addCash() {
    const val = Number(cashAmount);
    if (!cashDesc.trim() || val <= 0) return;
    update({
      ...store,
      cashEntries: [
        { id: Date.now(), type: cashType, description: cashDesc.trim(), amount: val, date: new Date().toLocaleString("pt-BR") },
        ...store.cashEntries,
      ],
    });
    setCashDesc("");
    setCashAmount("");
  }

  function addService() {
    if (!svcName.trim() || !svcPrice) return;
    update({
      ...store,
      services: [...store.services, { id: Date.now(), name: svcName.trim(), price: Number(svcPrice), duration: 30, commissionPct: Number(svcPct || 50) }],
    });
    setSvcName("");
    setSvcPrice("");
  }

  function addProduct() {
    if (!prodName.trim() || !prodPrice) return;
    update({
      ...store,
      products: [...store.products, { id: Date.now(), name: prodName.trim(), price: Number(prodPrice), stock: Number(prodStock || 0), commissionPct: 10 }],
    });
    setProdName("");
    setProdPrice("");
    setProdStock("");
  }

  function registerSale() {
    const prod = store.products.find((p) => String(p.id) === saleProdId);
    const qty = Number(saleQty || 0);
    if (!prod || qty <= 0 || prod.stock < qty || !saleBarber) return;
    const b = store.barbers.find((x) => x.name === saleBarber);
    const pct = b?.productCommissionPct ?? prod.commissionPct;
    const total = prod.price * qty;
    const commission = (total * pct) / 100;

    update({
      ...store,
      products: store.products.map((p) => (p.id === prod.id ? { ...p, stock: p.stock - qty } : p)),
      productSales: [
        { id: Date.now(), productName: prod.name, barber: saleBarber, qty, unitPrice: prod.price, commission, date: new Date().toLocaleString("pt-BR") },
        ...store.productSales,
      ],
      cashEntries: [
        { id: Date.now() + 1, type: "entrada", description: `Venda ${qty}x ${prod.name} (${saleBarber})`, amount: total, date: new Date().toLocaleString("pt-BR") },
        ...store.cashEntries,
      ],
    });
    setSaleQty("1");
  }

  function addClient() {
    const norm = normalizePhone(cliPhone);
    if (!cliName.trim() || norm.length < 8) {
      setCliMsg("Informe nome e um WhatsApp válido.");
      return;
    }
    if (store.clients.some((c) => normalizePhone(c.whatsapp) === norm)) {
      setCliMsg("Já existe um cliente cadastrado com este WhatsApp.");
      return;
    }
    update({
      ...store,
      clients: [
        { id: Date.now(), name: cliName.trim(), whatsapp: cliPhone.trim(), isSubscriber: false, planName: "Não assinante", active: true },
        ...store.clients,
      ],
    });
    setCliName("");
    setCliPhone("");
    setCliMsg("Cliente cadastrado com sucesso!");
  }

  function toggleClub(id: number, planName = "Club Mensal") {
    update({
      ...store,
      clients: store.clients.map((c) =>
        c.id === id ? { ...c, isSubscriber: !c.isSubscriber, planName: !c.isSubscriber ? planName : "Não assinante" } : c
      ),
    });
  }

  function addBarber() {
    if (!barberName.trim()) return;
    update({
      ...store,
      barbers: [
        ...store.barbers,
        {
          id: Date.now(),
          name: barberName.trim(),
          serviceCommissionPct: Number(barberSvcPct || 50),
          productCommissionPct: Number(barberProdPct || 10),
          permissions: { viewAgenda: true, viewCommissions: true, sellProducts: false, manageClients: false },
        },
      ],
    });
    setBarberName("");
  }

  function togglePerm(id: number, key: keyof BarberPermissions) {
    update({
      ...store,
      barbers: store.barbers.map((b) =>
        b.id === id ? { ...b, permissions: { ...b.permissions, [key]: !b.permissions[key] } } : b
      ),
    });
  }

  const serviceRevenue = store.appointments
    .filter((a) => a.status === "Concluído")
    .reduce((sum, a) => {
      const s = store.services.find((x) => x.name === a.service);
      return sum + (s ? s.price : 0);
    }, 0);
  const productRevenue = store.productSales.reduce((sum, s) => sum + s.unitPrice * s.qty, 0);
  const cashIn = store.cashEntries.filter((c) => c.type === "entrada").reduce((s, c) => s + c.amount, 0);
  const cashOut = store.cashEntries.filter((c) => c.type === "saida").reduce((s, c) => s + c.amount, 0);
  const cashBalance = cashIn - cashOut;
  const subscribers = store.clients.filter((c) => c.isSubscriber && c.active);

  const menu: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: "caixa", label: "Caixa", icon: <Wallet className="w-4 h-4" /> },
    { id: "agendamentos", label: "Agendamentos", icon: <Calendar className="w-4 h-4" /> },
    { id: "servicos", label: "Serviços", icon: <Scissors className="w-4 h-4" /> },
    { id: "produtos", label: "Produtos (Estoque)", icon: <ShoppingBag className="w-4 h-4" /> },
    { id: "clientes", label: "Clientes", icon: <Users className="w-4 h-4" /> },
    { id: "club", label: "Club", icon: <Crown className="w-4 h-4" /> },
    { id: "colaboradores", label: "Colaboradores", icon: <ShieldCheck className="w-4 h-4" /> },
    { id: "dashboard", label: "Dashboard", icon: <TrendingUp className="w-4 h-4" /> },
  ];

  const visibleBarbers = commissionView === "admin"
    ? store.barbers
    : store.barbers.filter((b) => b.name === commissionView);

  if (!loaded) {
    return (
      <AdminAuthGate>
        <div className="min-h-screen bg-black text-zinc-400 flex items-center justify-center">
          Carregando painel...
        </div>
      </AdminAuthGate>
    );
  }

  return (
    <AdminAuthGate>
      <AdminNotificationsCenter onOpenTab={(t) => setTab(t as AdminTab)} />
      <div className="min-h-screen bg-gradient-to-b from-black via-zinc-950 to-zinc-900 text-zinc-100">
        {/* Cabeçalho com a logo e menu em uma única linha */}
        <header className="border-b border-[#D4AF37]/20 bg-black">
          <div className="max-w-7xl mx-auto px-4 py-5 flex items-center justify-center">
            <img src="/logo.jpg" alt={store.businessName} className="h-24 h-24 h-24 w-auto object-contain rounded-lg" />
          </div>

        </header>

        <main className="max-w-6xl mx-auto px-4 py-8 space-y-6">
          {tab !== "menu" && (
            <button
              onClick={() => setTab("menu")}
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#E5C158] hover:text-[#F3D066] bg-zinc-900 border border-[#D4AF37]/30 hover:border-[#D4AF37] px-4 py-2 rounded-xl transition cursor-pointer"
            >
              ← Voltar ao menu
            </button>
          )}

          {tab === "menu" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {menu.map((item, idx) => {
                const subtitles: Record<string, string> = {
                  dashboard: `Inteligência gerencial e relatórios`,
                  caixa: `Saldo: R$ ${cashBalance.toFixed(2)} · Abertura e fechamento`,
                  agendamentos: `${(() => {
                    try {
                      const raw = typeof window !== "undefined" ? window.localStorage.getItem("barbearia_appointments_v1") : null;
                      const list = raw ? JSON.parse(raw) : [];
                      if (!Array.isArray(list)) return 0;
                      return list.filter((a) => a && a.kind !== "bloqueio" && !["pago", "cancelado", "nao_compareceu", "finalizado", "concluido"].includes(String(a.status || "").toLowerCase())).length;
                    } catch {
                      return 0;
                    }
                  })()} agendamento(s) ativo(s)`,
                  servicos: `${store.services.length} serviço(s) cadastrado(s)`,
                  produtos: `${store.products.length} produto(s) no estoque`,
                  clientes: `${store.clients.length} cliente(s) cadastrado(s)`,
                  club: `${subscribers.length} assinante(s) ativo(s)`,
                  colaboradores: `${store.barbers.length} colaborador(es) · Comissões`,
                };
                return (
                  <button
                    key={item.id}
                    onClick={() => setTab(item.id)}
                    className="group text-left bg-zinc-900/90 hover:bg-zinc-900 border border-[#D4AF37]/25 hover:border-[#D4AF37] rounded-2xl p-6 transition-all hover:-translate-y-0.5 hover:shadow-xl hover:shadow-[#D4AF37]/10 cursor-pointer"
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#B8860B] via-[#D4AF37] to-[#F3D066] text-zinc-950 flex items-center justify-center shadow-lg shadow-[#D4AF37]/20">
                        {item.icon}
                      </div>
                      <span className="text-xs font-bold text-zinc-600 group-hover:text-[#E5C158]">0{idx + 1}</span>
                    </div>
                    <h3 className="text-lg font-extrabold text-white group-hover:text-[#F3D066] transition">
                      {item.label}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1">{subtitles[item.id]}</p>
                  </button>
                );
              })}
            </div>
          )}
          {/* 1. CAIXA (com Dashboard integrado) */}
          {tab === "dashboard" && <DashboardModule store={store} />}
          {tab === "caixa" && <CashRegisterModule store={store} update={update} />}

          {/* 2. AGENDAMENTOS */}
          {tab === "agendamentos" && <AppointmentsModule store={store} update={update} />}

          {/* 3. SERVIÇOS */}
          {tab === "servicos" && <ServicesAndClubModule store={store} update={update} initialTab="servicos" />}

          {/* 4. PRODUTOS (ESTOQUE) */}
          {tab === "produtos" && <ProductsModule store={store} update={update} />}

          {/* 5. CLIENTES */}
          {tab === "clientes" && <ClientsModule store={store} update={update} onNewAppointment={() => setTab("agendamentos")} />}

          {/* 6. CLUB (ASSINATURAS) */}
          {tab === "club" && <ServicesAndClubModule store={store} update={update} initialTab="planos" />}

          {/* 7. COLABORADORES (com Comissões: Admin geral x Colaborador individual) */}
          {tab === "colaboradores" && (
            <div className="space-y-6">
              <CollaboratorsModule store={store} update={update} />

              {/* Comissões (movidas para Colaboradores) */}
              <div className="bg-zinc-900/90 border border-[#D4AF37]/25 rounded-2xl p-6 space-y-4">
                <h2 className="font-bold text-xl text-[#E5C158] flex items-center gap-2"><Percent className="w-5 h-5" /> Comissões</h2>
                <ServicesAndClubModule store={store} update={update} initialTab="comissoes" onlyCommissions />
              </div>
            </div>
          )}
        </main>
      </div>
    </AdminAuthGate>
  );
}
