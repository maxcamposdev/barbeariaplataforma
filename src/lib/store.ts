export type Service = { id: number; name: string; price: number; duration: number; commissionPct: number };
export type Product = { id: number; name: string; price: number; stock: number; commissionPct: number };
export type BarberPermissions = { viewAgenda: boolean; viewCommissions: boolean; comanda?: boolean; sellProducts?: boolean; manageClients?: boolean };
export type Barber = {
  id: number;
  name: string;
  serviceCommissionPct: number;
  productCommissionPct: number;
  permissions: BarberPermissions;
  workDays?: number[];
  workStart?: string;
  workEnd?: string;
  clubCommissionPct?: number;
  password?: string;
  portalAccess?: boolean;
};
export type ProductSale = { id: number; productName: string; barber: string; qty: number; unitPrice: number; commission: number; date: string };
export type Appointment = {
  id: number;
  clientName: string;
  whatsapp: string;
  phone?: string;
  email?: string;
  service: string;
  barber: string;
  dateTime: string;
  status: "Pendente" | "Confirmado" | "Concluído";
  authMethod: string;
};
export type CashEntry = { id: number; type: "entrada" | "saida"; description: string; amount: number; date: string };
export type Client = { id: number; name: string; whatsapp: string; isSubscriber: boolean; planName: string; active: boolean; phone?: string;
  email?: string;
};

// ---- Módulo completo de Abertura e Fechamento de Caixa ----
export type PaymentMethod = "dinheiro" | "pix" | "debito" | "credito" | "outro";
export type PaymentSplit = { method: PaymentMethod; amount: number };
export type CashOutCategory = "despesa" | "retirada" | "sangria";

export type CashMovement = {
  id: number;
  sessionId: number;
  type: "entrada" | "saida";
  origin: "servico" | "produto" | "pendente" | "outra_entrada" | "despesa" | "retirada" | "sangria";
  category?: CashOutCategory;
  description: string;
  amount: number;
  payments: PaymentSplit[]; // Permite pagamento dividido (ex.: Dinheiro + PIX)
  referenceId?: string;
  performedBy?: string; // Barbeiro que realizou o atendimento
  recordedBy: string; // Funcionário que registrou/recebeu
  notes?: string;
  date: string;
  time: string;
};

export type CashSession = {
  id: number;
  status: "aberto" | "fechado";
  openedAt: string;
  openedDate: string; // YYYY-MM-DD para filtro
  openedBy: string;
  openingFloat: number; // Troco inicial (não entra como faturamento)
  openingNotes?: string;
  closedAt?: string;
  closedBy?: string;
  expectedCash?: number;
  countedCash?: number;
  difference?: number;
  divergenceReason?: string;
  closingNotes?: string;
};

export type CashAuditLog = {
  id: number;
  sessionId: number;
  action: string;
  previousValue?: string;
  newValue?: string;
  reason: string;
  by: string;
  at: string;
};

export type StoreData = {
  businessName: string;
  services: Service[];
  products: Product[];
  barbers: Barber[];
  lunchBreaks?: Record<string, { start: string; end: string }>;
  appointments: Appointment[];
  productSales: ProductSale[];
  cashEntries: CashEntry[];
  clients: Client[];
  cashSessions: CashSession[];
  cashMovements: CashMovement[];
  cashAuditLogs: CashAuditLog[];
};

const KEY = "barbearia_barber_club_store_v6";

export const DEFAULT_STORE: StoreData = {
  businessName: "Barbearia",
  services: [
    { id: 1, name: "Barba Club", price: 0, duration: 30, commissionPct: 0 },
    { id: 2, name: "Barba", price: 35, duration: 10, commissionPct: 40 },
    { id: 3, name: "Barboterapia", price: 45, duration: 15, commissionPct: 40 },
    { id: 4, name: "Bigode", price: 10, duration: 10, commissionPct: 40 },
    { id: 5, name: "Camuflagem", price: 20, duration: 15, commissionPct: 40 },
    { id: 6, name: "Corte", price: 35, duration: 40, commissionPct: 40 },
    { id: 7, name: "Corte Club", price: 0, duration: 40, commissionPct: 0 },
    { id: 8, name: "Corte e Barba", price: 70, duration: 60, commissionPct: 40 },
    { id: 9, name: "Corte e Barba Club", price: 0, duration: 60, commissionPct: 0 },
    { id: 10, name: "Depilação Nariz/Orelha", price: 12, duration: 10, commissionPct: 40 },
    { id: 11, name: "Descoloração", price: 100, duration: 10, commissionPct: 40 },
    { id: 12, name: "Hidratação Cabelo/Barba", price: 20, duration: 10, commissionPct: 40 },
    { id: 13, name: "Limpeza de Pele", price: 20, duration: 15, commissionPct: 40 },
    { id: 14, name: "Relaxamento Americano", price: 100, duration: 15, commissionPct: 40 },
    { id: 15, name: "Risco ou Freestyle", price: 5, duration: 10, commissionPct: 40 },
    { id: 16, name: "Sobrancelha na Cera", price: 30, duration: 10, commissionPct: 40 },
    { id: 17, name: "Sobrancelha Navalha", price: 10, duration: 10, commissionPct: 40 },
    { id: 18, name: "Talento no Pezinho", price: 10, duration: 10, commissionPct: 40 },
    { id: 19, name: "Taxa Club Fim de Semana", price: 10, duration: 10, commissionPct: 40 },
  ],
  products: [
    { id: 1, name: "Pomada Modeladora", price: 40, stock: 12, commissionPct: 10 },
    { id: 2, name: "Óleo para Barba", price: 35, stock: 8, commissionPct: 10 },
  ],
  barbers: [
    { id: 1, name: "João", serviceCommissionPct: 50, productCommissionPct: 10, permissions: { viewAgenda: true, viewCommissions: true, sellProducts: true, manageClients: false } },
    { id: 2, name: "Pedro", serviceCommissionPct: 50, productCommissionPct: 10, permissions: { viewAgenda: true, viewCommissions: true, sellProducts: false, manageClients: false } },
    { id: 3, name: "Lucas", serviceCommissionPct: 50, productCommissionPct: 10, permissions: { viewAgenda: true, viewCommissions: true, sellProducts: false, manageClients: false } },
  ],
  appointments: [],
  productSales: [],
  cashEntries: [],
  clients: [],
  cashSessions: [],
  cashMovements: [],
  cashAuditLogs: [],
};

export function normalizePhone(v: string) {
  return v.replace(/\D/g, "");
}

function normalizePermissions(d: StoreData): StoreData {
  return {
    ...d,
    barbers: (d.barbers || []).map((b) => ({
      ...b,
      permissions: {
        viewAgenda: b.permissions?.viewAgenda ?? false,
        viewCommissions: b.permissions?.viewCommissions ?? false,
        comanda: b.permissions?.comanda ?? (b.permissions?.sellProducts === true || b.permissions?.manageClients === true),
      },
    })),
  };
}

export function loadStore(): StoreData {
  if (typeof window === "undefined") return DEFAULT_STORE;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_STORE;
    return normalizePermissions({ ...DEFAULT_STORE, ...JSON.parse(raw) });
  } catch {
    return DEFAULT_STORE;
  }
}

export function saveStore(data: StoreData) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(data));
}
