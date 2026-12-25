"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type ClubRequest = {
  id: string;
  planId: string;
  planName: string;
  clientName: string;
  totalAmount: number;
  paymentMethod: string;
  monthsCovered: number;
};

export default function ClubPagamentoPage() {
  const [req, setReq] = useState<ClubRequest | null>(null);
  const [subMethod, setSubMethod] = useState<"pix" | "debito">("pix");

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("barbearia_last_club_request");
      if (raw) setReq(JSON.parse(raw) as ClubRequest);
    } catch {
      setReq(null);
    }
  }, []);

  useEffect(() => {
    if (!req || req.paymentMethod !== "credito_recorrente") return;

    const url = process.env.NEXT_PUBLIC_CHECKOUT_CREDITO_URL;
    if (url) {
      window.location.href = `${url}?req=${encodeURIComponent(req.id)}&plan=${encodeURIComponent(req.planId)}&amount=${encodeURIComponent(String(req.totalAmount))}`;
    }
  }, [req]);

  function proceedPrepaid(kind: "pix" | "debito") {
    setSubMethod(kind);
    if (!req) return;

    const url =
      kind === "pix"
        ? process.env.NEXT_PUBLIC_CHECKOUT_PIX_URL
        : process.env.NEXT_PUBLIC_CHECKOUT_DEBITO_URL;

    if (url) {
      window.location.href = `${url}?req=${encodeURIComponent(req.id)}&plan=${encodeURIComponent(req.planId)}&amount=${encodeURIComponent(String(req.totalAmount))}`;
    }
  }

  return (
    <main className="min-h-screen bg-black text-zinc-100 flex flex-col">
      <header className="border-b border-zinc-900 bg-black/95">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-center">
          <img src="/logo.jpg" alt="Barbearia" className="h-16 w-auto object-contain rounded" />
        </div>
      </header>

      <div className="flex-1 max-w-lg w-full mx-auto px-4 py-10 space-y-5">
        {!req ? (
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm text-zinc-400">
              Nenhuma solicitação de assinatura encontrada neste navegador.
            </p>
            <Link href="/club" className="inline-block px-5 py-2.5 rounded-xl bg-[#D4AF37] text-black font-bold text-xs">
              Voltar para os Planos
            </Link>
          </div>
        ) : (
          <div className="bg-zinc-950 border border-[#D4AF37]/40 rounded-2xl p-6 space-y-5">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#F3D066] font-semibold">
                Finalizar pagamento
              </p>
              <h1 className="text-xl font-extrabold text-white">{req.planName}</h1>
              <p className="text-xs text-zinc-400 mt-0.5">Cliente: {req.clientName}</p>
              <p className="text-[10px] text-zinc-500 mt-1">Solicitação: {req.id}</p>
            </div>

            <div className="rounded-xl bg-black border border-zinc-800 p-4 flex items-center justify-between text-sm">
              <span className="text-zinc-400">
                {req.paymentMethod === "credito_recorrente"
                  ? "Assinatura mensal (Cartão de Crédito)"
                  : `Pagamento antecipado (${req.monthsCovered} meses)`}
              </span>
              <span className="font-extrabold text-[#F3D066]">
                R$ {Number(req.totalAmount || 0).toFixed(2)}
              </span>
            </div>

            {req.paymentMethod === "credito_recorrente" ? (
              <div className="space-y-3 text-xs text-zinc-300">
                <p>
                  Tudo pronto! Assim que a integração de pagamento recorrente estiver ativa, você será redirecionado automaticamente para cadastrar seu cartão de crédito com segurança.
                </p>
                <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 text-[11px] text-zinc-400">
                  Status atual: <strong className="text-[#F3D066]">Aguardando pagamento</strong>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-zinc-300 font-semibold">
                  Escolha como deseja finalizar agora:
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => proceedPrepaid("pix")}
                    className={`py-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      subMethod === "pix"
                        ? "border-[#F3D066] bg-[#D4AF37]/15 text-[#F3D066] shadow-[0_0_20px_rgba(243,208,102,0.35)]"
                        : "border-zinc-800 bg-black text-zinc-300 hover:border-[#F3D066]/60"
                    }`}
                  >
                    PIX (QR Code / Chave)
                  </button>
                  <button
                    type="button"
                    onClick={() => proceedPrepaid("debito")}
                    className={`py-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      subMethod === "debito"
                        ? "border-[#F3D066] bg-[#D4AF37]/15 text-[#F3D066] shadow-[0_0_20px_rgba(243,208,102,0.35)]"
                        : "border-zinc-800 bg-black text-zinc-300 hover:border-[#F3D066]/60"
                    }`}
                  >
                    Cartão de Débito
                  </button>
                </div>
                <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 text-[11px] text-zinc-400">
                  {subMethod === "pix"
                    ? "Estrutura pronta para gerar QR Code e chave PIX copia e cola automaticamente ao conectar o provedor."
                    : "Estrutura pronta para redirecionar ao checkout seguro de cartão de débito ao conectar o provedor."}
                </div>
              </div>
            )}

            <a href="/club" className="block w-full text-center py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#F3D066] hover:shadow-[0_0_24px_rgba(243,208,102,0.75)] text-black font-bold text-xs transition duration-300 mb-2">
              Club de Assinatura
            </a>
            <Link href="/" className="block text-center w-full py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 hover:border-[#F3D066]/50 text-xs font-semibold text-zinc-200">
              Agendamento Online
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
