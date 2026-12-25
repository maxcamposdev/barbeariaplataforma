"use client";
import { createClient } from "@/lib/supabase/client";

const DEFAULT_CLUB_PLANS = [
  { id: "barba", name: "Barba Club", monthlyPrice: 89.9, description: "Serviço de barba (4 atendimentos por mês; R$ 10,00/extra).", includedServices: ["Barba"], active: true },
  { id: "corte", name: "Corte Club", monthlyPrice: 89.9, description: "Corte de cabelo (4 atendimentos por mês; R$ 10,00/extra).", includedServices: ["Corte"], active: true },
  { id: "combo", name: "Corte & Barba Club", monthlyPrice: 129.9, description: "Corte e barba (4 atendimentos por mês; R$ 10,00/extra).", includedServices: ["Corte", "Barba"], active: true },
];

import MiniCalendarPicker from "@/components/MiniCalendarPicker";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { loadStore, saveStore } from "@/lib/store";
import { getClienteSession } from "@/lib/clienteAuth";

type ClubPlan = {
  id: string;
  name: string;
  description: string;
  monthlyPrice: number;
  includedServices: string[];
  active: boolean;
};

type ClubState = {
  plans: ClubPlan[];
  settings?: { minIntervalDays?: number };
};

type PaymentMethod = "credito_recorrente" | "pix_debito_2_meses";

type ClubRequest = {
  id: string;
  clientId: number | null;
  clientName: string;
  phone: string;
  whatsapp: string;
  email: string;
  cpf?: string;
  birthDate?: string;
  planId: string;
  planName: string;
  monthlyPrice: number;
  monthsCovered: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  status: "aguardando_pagamento" | "pagamento_confirmado" | "ativa" | "pendente_renovacao" | "cancelada" | "vencida" | "suspensa";
  createdAt: string;
  termsAcceptedAt: string;
  termsVersion: string;
};

const CLUB_KEY = "barbearia_club_fixed_v3";
const TERMS_VERSION = "v1.0";

function normalizeDigits(v: string) {
  return v.replace(/\D/g, "");
}

function maskPhone(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return "(" + d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function maskCpf(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export default function PublicClubPage() {
  const [plans, setPlans] = useState<ClubPlan[]>([]);
  const [minIntervalDays, setMinIntervalDays] = useState(7);
  const [businessName, setBusinessName] = useState("Barbearia");

  const [selectedPlan, setSelectedPlan] = useState<ClubPlan | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [cep, setCep] = useState("");
  const [endereco, setEndereco] = useState("");
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [formErr, setFormErr] = useState("");

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("credito_recorrente");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<ClubRequest | null>(null);
  const [existingClientMatched, setExistingClientMatched] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const s = getClienteSession();
    if (!s) return;
    setClienteId(s.id);
    if (!fullName.trim()) setFullName(s.nome);
    if (!whatsapp.trim()) setWhatsapp(s.whatsapp);
    if (!email.trim() && s.email) setEmail(s.email);
  }, []);

  useEffect(() => {
    try {
      const store = loadStore();
      if (store?.businessName) setBusinessName(store.businessName);
      const raw = localStorage.getItem(CLUB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ClubState;
        if (Array.isArray(parsed.plans)) {
          setPlans(parsed.plans.filter((p) => p.active !== false));
        }
        if (parsed.settings?.minIntervalDays) {
          setMinIntervalDays(parsed.settings.minIntervalDays);
        }
      }
    } catch {
      // Mantém estado vazio se ainda não houver configuração local
    }
    try {
      const raw = localStorage.getItem("barbearia_club_fixed_v3");
      const parsed = raw ? JSON.parse(raw) : null;
      if (!parsed || !Array.isArray(parsed.plans) || parsed.plans.length === 0) {
        setPlans(DEFAULT_CLUB_PLANS as never);
      }
    } catch {
      setPlans(DEFAULT_CLUB_PLANS as never);
    }
  }, []);

  const totalAmount = useMemo(() => {
    if (!selectedPlan) return 0;
    return paymentMethod === "pix_debito_2_meses" ? selectedPlan.monthlyPrice * 2 : selectedPlan.monthlyPrice;
  }, [selectedPlan, paymentMethod]);

  function startContract(plan: ClubPlan) {
    if (plan.active === false) return;
    setSelectedPlan(plan);
    setStep(1);
    setError(null);
    setSubmittedRequest(null);
    setTermsAccepted(false);
    setExistingClientMatched(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleStep1Next() {
    if (!fullName.trim() || !whatsapp.trim()) {
      setError("Informe seu nome completo e WhatsApp para continuar.");
      return;
    }
    if (/[0-9]/.test(fullName.trim())) {
      setError("O nome deve conter apenas letras.");
      return;
    }
    if (whatsapp.replace(/\D/g, "").length !== 11) {
      setError("WhatsApp inválido — digite DDD + 9 dígitos: (00) 00000-0000.");
      return;
    }
    setError(null);
    const store = loadStore();
    const wNorm = normalizeDigits(whatsapp);
    const eNorm = email.trim().toLowerCase();
    const found = store.clients.find(
      (c) =>
        (wNorm && normalizeDigits(c.whatsapp || c.phone || "") === wNorm) ||
        (eNorm && (c.email || "").trim().toLowerCase() === eNorm)
    );
    setExistingClientMatched(Boolean(found));
    setStep(2);
  }

  async function handleConfirmRequest() {
    if (!selectedPlan || submitting) return;
    if (!termsAccepted) {
      setError("Você precisa ler e aceitar os termos do Clube para prosseguir.");
      return;
    }
    if (/[0-9]/.test(fullName.trim())) {
      setError("O nome deve conter apenas letras.");
      return;
    }
    if (whatsapp.replace(/\D/g, "").length !== 11) {
      setError("WhatsApp inválido — digite DDD + 9 dígitos: (00) 00000-0000.");
      return;
    }
    if (cpf.replace(/\D/g, "").length !== 11) {
      setError("CPF inválido — digite os 11 dígitos do CPF.");
      return;
    }
    if (cep.replace(/\D/g, "").length !== 8) {
      setError("CEP inválido — digite os 8 dígitos do CEP.");
      return;
    }
    if (endereco.trim().length < 5) {
      setError("Informe o endereço completo (rua, número, bairro, cidade).");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const store = loadStore();
      const wNorm = normalizeDigits(whatsapp);
      const eNorm = email.trim().toLowerCase();

      let client = store.clients.find(
        (c) =>
          (wNorm && normalizeDigits(c.whatsapp || c.phone || "") === wNorm) ||
          (eNorm && (c.email || "").trim().toLowerCase() === eNorm)
      );

      if (!client) {
        const nextId = store.clients.reduce((m, c) => Math.max(m, c.id), 0) + 1;
        client = {
          id: nextId,
          name: fullName.trim(),
          phone: phone.trim() || whatsapp.trim(),
          whatsapp: whatsapp.trim(),
          email: email.trim() || undefined,
          isSubscriber: false,
          planName: "Não assinante",
          active: true,
        };
        saveStore({ ...store, clients: [...store.clients, client] });
      }

      const nowIso = new Date().toISOString();
      const monthsCovered = paymentMethod === "pix_debito_2_meses" ? 2 : 1;
      const supabase = createClient();

      const { data, error: insertError } = await supabase
        .from("club_requests")
        .insert({
          cliente_id: clienteId || null,
          client_id: client?.id ?? null,
          client_name: client?.name ?? fullName.trim(),
          phone: phone.trim() || whatsapp.trim(),
          whatsapp: whatsapp.trim(),
          email: email.trim() || null,
          cpf: cpf.trim() || null,
          birth_date: birthDate.trim() || null,
          cep: cep.trim() || null,
          endereco: endereco.trim() || null,
          plan_id: selectedPlan.id,
          plan_name: selectedPlan.name,
          monthly_price: selectedPlan.monthlyPrice,
          months_covered: monthsCovered,
          total_amount: totalAmount,
          payment_method: paymentMethod,
          status: "aguardando_pagamento",
          terms_accepted_at: nowIso,
          terms_version: TERMS_VERSION,
        })
        .select()
        .single();

      if (insertError) throw new Error(insertError.message);
      if (!data) throw new Error("O banco não retornou a solicitação criada.");

      const req: ClubRequest = {
        id: data.id,
        clientId: data.client_id,
        clientName: data.client_name,
        phone: data.phone || "",
        whatsapp: data.whatsapp,
        email: data.email || "",
        cpf: data.cpf || undefined,
        birthDate: data.birth_date || undefined,
        planId: data.plan_id,
        planName: data.plan_name,
        monthlyPrice: Number(data.monthly_price),
        monthsCovered: data.months_covered,
        totalAmount: Number(data.total_amount),
        paymentMethod: data.payment_method,
        status: data.status,
        createdAt: data.created_at,
        termsAcceptedAt: data.terms_accepted_at,
        termsVersion: data.terms_version,
      };

      sessionStorage.setItem(
        "barbearia_last_club_request",
        JSON.stringify({
          id: req.id,
          planId: req.planId,
          planName: req.planName,
          clientName: req.clientName,
          totalAmount: req.totalAmount,
          paymentMethod: req.paymentMethod,
          monthsCovered: req.monthsCovered,
        })
      );

      void supabase.from("admin_notifications").insert({
        type: "assinatura",
        title: "Nova assinatura Club",
        message: `${req.clientName} · ${req.planName} · R$ ${req.totalAmount.toFixed(2)}`,
        read: false,
        target_tab: "club",
      }).then(({ error: notifErr }) => {
        if (notifErr) console.error("Falha ao notificar admin:", notifErr.message);
      });

      setSubmittedRequest(req);
      window.location.href = "/club/pagamento";
    } catch (err) {
      const message = err instanceof Error ? err.message : "Não foi possível registrar sua solicitação.";
      setError(`Falha ao salvar a solicitação: ${message}`);
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-black text-zinc-100">
      {/* Cabeçalho */}
      <header className="border-b border-zinc-900 bg-black/95 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-center">
          <img src="/logo.jpg" alt="Barbearia" className="h-16 sm:h-20 w-auto object-contain rounded" />
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-8 sm:py-12 space-y-12">
        {/* Fluxo de contratação quando um plano é selecionado */}
        {selectedPlan ? (
          <section className="max-w-xl mx-auto bg-zinc-950 border border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#E5C158] font-semibold">
                  Contratação do Clube
                </p>
                <h1 className="text-xl font-extrabold text-white">{selectedPlan.name}</h1>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedPlan(null);
                  setSubmittedRequest(null);
                }}
                className="text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                ← Trocar plano
              </button>
            </div>

            {step < 4 && (
              <div className="grid grid-cols-3 gap-1.5 text-[10px] font-semibold text-center">
                <div className={`py-1.5 rounded-lg ${step >= 1 ? "bg-[#D4AF37] text-black" : "bg-zinc-900 text-zinc-500"}`}>1. Seus dados</div>
                <div className={`py-1.5 rounded-lg ${step >= 2 ? "bg-[#D4AF37] text-black" : "bg-zinc-900 text-zinc-500"}`}>2. Plano</div>
                <div className={`py-1.5 rounded-lg ${step >= 3 ? "bg-[#D4AF37] text-black" : "bg-zinc-900 text-zinc-500"}`}>3. Pagamento</div>
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/40 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            {step === 1 && (
              <div className="space-y-3 text-xs">
                <label className="block">
                  <span className="text-zinc-400">Nome completo *</span>
                  <input pattern="[^0-9]*" title="O nome deve conter apenas letras" value={fullName} onChange={(e) => setFullName(e.target.value.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ\s'-]/g, ""))} placeholder="Seu nome completo" className="w-full mt-1 bg-black border border-zinc-700 rounded-xl px-3 py-2.5 text-sm" />
                </label>
                <label className="block">
                  <span className="text-zinc-400">WhatsApp *</span>
                  <input inputMode="tel" maxLength={15} pattern="\(\d{2}\) \d{5}-\d{4}" title="Digite DDD + 9 dígitos: (00) 00000-0000" value={whatsapp} onChange={(e) => setWhatsapp(maskPhone(e.target.value))} placeholder="(11) 99999-9999" className="w-full mt-1 bg-black border border-zinc-700 rounded-xl px-3 py-2.5 text-sm" />
                </label>
                <label className="block">
                  <span className="text-zinc-400">Telefone celular</span>
                  <input inputMode="tel" maxLength={15} pattern="\(\d{2}\) \d{5}-\d{4}" title="Digite DDD + 9 dígitos: (00) 00000-0000" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} placeholder="(11) 99999-9999" className="w-full mt-1 bg-black border border-zinc-700 rounded-xl px-3 py-2.5 text-sm" />
                </label>
                <label className="block">
                  <span className="text-zinc-400">E-mail</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seuemail@exemplo.com" className="w-full mt-1 bg-black border border-zinc-700 rounded-xl px-3 py-2.5 text-sm" />
                </label>
                <label className="block">
                  <span className="text-zinc-400">CEP *</span>
                  <input required value={cep} inputMode="numeric" maxLength={9} onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 8); setCep(d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d); }} placeholder="00000-000" className="w-full mt-1 bg-black border border-zinc-700 rounded-xl px-3 py-2.5 text-sm" />
                </label>
                <label className="block">
                  <span className="text-zinc-400">Endereço completo *</span>
                  <input required value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Rua, número, bairro, cidade" className="w-full mt-1 bg-black border border-zinc-700 rounded-xl px-3 py-2.5 text-sm" />
                </label>
                <label className="block">
                  <span className="text-zinc-400">CPF *</span>
                  <input required value={cpf} inputMode="numeric" maxLength={14} pattern="\d{3}\.\d{3}\.\d{3}-\d{2}" title="Digite os 11 dígitos do CPF" onChange={(e) => { setCpf(maskCpf(e.target.value)); setFormErr(""); }} placeholder="000.000.000-00" className={`w-full mt-1 bg-black border rounded-xl px-3 py-2.5 text-sm ${formErr && !cpf.trim() ? "border-red-500" : "border-zinc-700"}`} />
                </label>
                <div className="block">
                  <span className="text-zinc-400">Data de nascimento *</span>
                  <div className={`mt-1 rounded-xl ${formErr && !birthDate.trim() ? "ring-1 ring-red-500" : ""}`}>
                    <MiniCalendarPicker value={birthDate} onChange={(v: string) => { setBirthDate(v); setFormErr(""); }} />
                  </div>
                </div>
                {formErr && (
                  <p className="text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
                    {formErr}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleStep1Next}
                  className="w-full py-3 rounded-xl bg-[#D4AF37] hover:bg-[#F3D066] hover:shadow-[0_0_24px_rgba(243,208,102,0.75)] text-black font-bold transition duration-300 text-sm cursor-pointer"
                >
                  Continuar
                </button>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4 text-xs">
                {existingClientMatched && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-amber-200">
                    Localizamos seu cadastro existente! Sua contratação será vinculada a ele sem duplicar dados.
                  </div>
                )}
                {plans.length > 1 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-zinc-400">Quer mudar de plano? Selecione abaixo:</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {plans.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => setSelectedPlan(pl)}
                          className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                            selectedPlan.id === pl.id
                              ? "border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3D066]"
                              : "border-zinc-800 bg-black text-zinc-300 hover:border-[#F3D066]/60"
                          }`}
                        >
                          <p className="font-bold text-[11px] truncate">{pl.name}</p>
                          <p className="text-[10px] opacity-80">R$ {pl.monthlyPrice.toFixed(2)}/mês</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="rounded-xl bg-black border border-zinc-800 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-base font-extrabold text-[#E5C158]">{selectedPlan.name}</span>
                    <span className="text-base font-extrabold text-white">R$ {selectedPlan.monthlyPrice.toFixed(2)}/mês</span>
                  </div>
                  <p className="text-zinc-400">{selectedPlan.description.replace('(limite de 1 uso a cada 7 dias)', '(4 atendimentos por mês; R$ 10,00/extra)')}</p>
                  <p className="text-zinc-300 font-semibold pt-1">Serviços incluídos:</p>
                  <ul className="list-disc list-inside text-zinc-400 space-y-1">
                    {selectedPlan.includedServices.map((svc) => (
                      <li key={svc}>{svc}</li>
                    ))}
                    <li>4 atendimentos por mês (R$ 10,00 por atendimento extra a partir do 5º uso).</li>
                  </ul>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setStep(1)} className="flex-1 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 font-semibold cursor-pointer">
                    Voltar
                  </button>
                  <button type="button" onClick={() => {
                    setFormErr("");
                    setStep(3);
                  }} className="flex-1 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#F3D066] hover:shadow-[0_0_24px_rgba(243,208,102,0.75)] text-black font-bold transition duration-300 cursor-pointer">
                    Confirmar plano
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4 text-xs">
                <p className="text-zinc-300 font-semibold">Escolha a forma de pagamento:</p>
                <div className="space-y-2.5">
                  {/* Opção principal em destaque: Cartão de Crédito recorrente */}
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("credito_recorrente")}
                    className={`w-full text-left p-4 rounded-xl border-2 transition cursor-pointer ${
                      paymentMethod === "credito_recorrente"
                        ? "border-[#F3D066] bg-gradient-to-r from-[#D4AF37]/20 via-[#F3D066]/10 to-[#D4AF37]/20 shadow-[0_0_24px_rgba(243,208,102,0.35)]"
                        : "border-[#D4AF37]/50 bg-[#D4AF37]/5 hover:border-[#F3D066]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="inline-block text-[10px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-full bg-[#D4AF37] text-black mb-1">
                          Recomendado
                        </span>
                        <p className="font-extrabold text-sm text-white">Cartão de Crédito — Recorrente</p>
                      </div>
                      <span className="font-extrabold text-base text-[#F3D066] whitespace-nowrap">
                        R$ {selectedPlan.monthlyPrice.toFixed(2)}<span className="text-[11px] font-normal text-zinc-300">/mês</span>
                      </span>
                    </div>
                    <p className="text-zinc-300 mt-1">
                      Assinatura mensal prática e automática. Seus benefícios são liberados após a confirmação do pagamento.
                    </p>
                  </button>

                  {/* Opção secundária e mais discreta: PIX ou Débito antecipado */}
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("pix_debito_2_meses")}
                    className={`w-full text-left p-3 rounded-xl border transition duration-300 cursor-pointer ${
                      paymentMethod === "pix_debito_2_meses"
                        ? "border-[#F3D066] bg-[#D4AF37]/10 shadow-[0_0_24px_rgba(243,208,102,0.45)]"
                        : "border-zinc-800 bg-black/60 hover:border-[#F3D066]/80 hover:shadow-[0_0_20px_rgba(243,208,102,0.35)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs text-zinc-200">PIX ou Cartão de Débito (2 meses antecipados)</span>
                      <span className="font-bold text-xs text-zinc-300 whitespace-nowrap">
                        R$ {(selectedPlan.monthlyPrice * 2).toFixed(2)}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1">
                      R$ {selectedPlan.monthlyPrice.toFixed(2)} × 2 meses de cobertura. Você escolhe PIX ou débito na hora de pagar.
                    </p>
                  </button>
                </div>

                <label className="flex items-start gap-2 cursor-pointer text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Li e concordo com os termos do Clube ({TERMS_VERSION}): benefícios e serviços do plano, limite de <strong>4 atendimentos por mês</strong> (a partir do 5º uso no mesmo mês, taxa de R$ 10,00 por atendimento extra, independente do profissional), período de cobertura, condições de pagamento e política de privacidade.
                  </span>
                </label>

                <div className="flex gap-2">
                  <button type="button" onClick={() => setStep(2)} className="flex-1 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 font-semibold cursor-pointer">
                    Voltar
                  </button>
                  <button type="button" onClick={handleConfirmRequest} disabled={submitting} className="flex-1 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#F3D066] hover:shadow-[0_0_24px_rgba(243,208,102,0.75)] text-black font-bold transition duration-300 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                    Solicitar assinatura
                  </button>
                </div>
              </div>
            )}

            {step === 4 && submittedRequest && (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-4 space-y-1">
                  <h2 className="text-base font-extrabold text-[#E5C158]">Solicitação registrada — Aguardando pagamento</h2>
                  <p className="text-zinc-300">
                    Os benefícios do plano só serão ativados após a confirmação real do pagamento.
                  </p>
                </div>
                <div className="rounded-xl bg-black border border-zinc-800 p-4 space-y-1.5 text-zinc-300">
                  <p><strong>Cliente:</strong> {submittedRequest.clientName}</p>
                  <p><strong>Plano:</strong> {submittedRequest.planName}</p>
                  <p><strong>Forma de pagamento:</strong> {submittedRequest.paymentMethod === "pix_debito_2_meses" ? "PIX ou Débito (2 meses antecipados)" : "Cartão de Crédito (recorrente)"}</p>
                  <p><strong>Valor total:</strong> R$ {submittedRequest.totalAmount.toFixed(2)}</p>
                  <p><strong>Cobertura:</strong> {submittedRequest.monthsCovered} mês(es)</p>
                  <p><strong>Status:</strong> Aguardando pagamento</p>
                  <p><strong>Termos aceitos:</strong> {submittedRequest.termsVersion}</p>
                </div>
                <Link
                  href="/"
                  className="block text-center w-full py-3 rounded-xl bg-[#D4AF37] hover:bg-[#F3D066] hover:shadow-[0_0_24px_rgba(243,208,102,0.75)] text-black font-bold transition duration-300 text-sm"
                >
                  Ir para o Agendamento Online
                </Link>
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Hero */}
            <section className="text-center space-y-4 max-w-2xl mx-auto">
              <p className="text-2xl sm:text-3xl uppercase tracking-[0.25em] text-[#E5C158] font-extrabold">
                Clube de Assinatura
              </p>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-white leading-tight">
                Mantenha seu visual sempre em dia com economia e praticidade
              </h1>
              <p className="text-sm text-zinc-400">
                Escolha o plano ideal para sua rotina e aproveite atendimento com prioridade, sem surpresas no valor mensal.
              </p>
            </section>

            {/* Planos carregados dinamicamente do Admin */}
            <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {plans.length === 0 ? (
                <div className="sm:col-span-2 lg:col-span-3 text-center rounded-2xl border border-zinc-800 bg-zinc-950 p-8 text-sm text-zinc-400">
                  Nenhum plano ativo encontrado neste dispositivo. Configure os planos no painel administrativo para exibi-los aqui.
                </div>
              ) : (
                plans.map((p) => (
                  <div
                    key={p.id}
                    className="bg-zinc-950 border border-zinc-800 hover:border-[#F3D066] hover:shadow-[0_0_28px_rgba(243,208,102,0.55)] hover:-translate-y-0.5 rounded-2xl p-5 flex flex-col justify-between gap-5 transition duration-300"
                  >
                    <div className="space-y-3">
                      <h2 className="text-lg font-extrabold text-[#E5C158]">{p.name}</h2>
                      <div>
                        <span className="text-3xl font-extrabold text-white">R$ {p.monthlyPrice.toFixed(2)}</span>
                        <span className="text-xs text-zinc-400"> / mês</span>
                      </div>
                      <p className="text-xs text-zinc-400">{p.description.replace('(limite de 1 uso a cada 7 dias)', '(4 atendimentos por mês; R$ 10,00/extra)')}</p>
                      <ul className="space-y-1.5 text-xs text-zinc-300 pt-1">
                        {p.includedServices.map((svc) => (
                          <li key={svc}>✓ {svc}</li>
                        ))}
                        <li>✓ 4 atendimentos por mês (R$ 10,00 a partir do 5º uso)</li>
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={() => startContract(p)}
                      className="w-full py-3 rounded-xl bg-[#D4AF37] hover:bg-[#F3D066] hover:shadow-[0_0_24px_rgba(243,208,102,0.75)] text-black font-bold transition duration-300 text-sm cursor-pointer transition"
                    >
                      Assinar este plano
                    </button>
                  </div>
                ))
              )}
            </section>

            {/* Regras e formas de pagamento */}
            <section className="grid md:grid-cols-2 gap-4">
              <div className="bg-zinc-950 border border-zinc-800 hover:border-[#F3D066]/80 hover:shadow-[0_0_24px_rgba(243,208,102,0.4)] rounded-2xl p-5 space-y-2.5 text-xs text-zinc-300 transition duration-300">
                <h3 className="text-sm font-bold text-[#E5C158]">Regras de utilização</h3>
                <p>• Seu plano inclui 4 atendimentos por mês. Se quiser aproveitar mais, a partir do 5º uso no mesmo mês, você paga apenas uma taxa de R$ 10,00 por atendimento extra.</p>
                <p>• A regra vale independentemente do profissional escolhido.</p>
                <p>• Os benefícios só são ativados após a confirmação real do pagamento.</p>
              </div>
              <div className="bg-zinc-950 border border-zinc-800 hover:border-[#F3D066]/80 hover:shadow-[0_0_24px_rgba(243,208,102,0.4)] rounded-2xl p-5 space-y-2.5 text-xs text-zinc-300 transition duration-300">
                <h3 className="text-sm font-bold text-[#E5C158]">Formas de pagamento</h3>
                <p>• <strong>Cartão de Crédito:</strong> pagamento recorrente</p>
                <p>• <strong>PIX ou Cartão de débito:</strong> pagamento antecipado de 2 meses de cobertura.</p>
              </div>
            </section>

            {/* Perguntas frequentes */}
            <section className="bg-zinc-950 border border-zinc-800 hover:border-[#F3D066]/80 hover:shadow-[0_0_24px_rgba(243,208,102,0.4)] rounded-2xl p-5 space-y-3 text-xs text-zinc-300 transition duration-300">
              <h3 className="text-sm font-bold text-[#E5C158]">Perguntas frequentes</h3>
              <div>
                <p className="font-semibold text-white">Quando minha assinatura fica ativa?</p>
                <p className="text-zinc-400">Somente após a confirmação real do pagamento (Crédito recorrente).</p>
              </div>
              <div>
                <p className="font-semibold text-white">Posso agendar com qualquer barbeiro?</p>
                <p className="text-zinc-400">Sim! Você pode escolher qualquer profissional disponível, respeitando o limite de 4 atendimentos incluídos no seu plano por mês (a partir do 5º uso no mesmo mês, taxa de R$ 10,00 por atendimento extra).</p>
              </div>
              <div>
                <p className="font-semibold text-white">Já sou cliente. Preciso fazer outro cadastro?</p>
                <p className="text-zinc-400">Não! Ao informar seu WhatsApp ou e-mail, o sistema localiza e vincula ao seu cadastro existente após assinatura.</p>
              </div>
            </section>
          </>
        )}
      </div>

      <footer className="border-t border-zinc-900 py-6 text-center text-xs text-zinc-500">
        Barbearia — Clube de Assinatura
      </footer>
    </main>
  );
}
