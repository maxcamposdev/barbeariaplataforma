"use client";

import { useEffect, useState } from "react";
import { Download, Smartphone, Share, PlusSquare } from "lucide-react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export default function PWAInstallButton() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

    setIsIOS(ios);
    setIsMobile(mobile);
    setInstalled(standalone);

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };

    const handleInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
      setShowInstructions(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function handleInstall() {
    if (isIOS || !promptEvent) {
      setShowInstructions(true);
      return;
    }

    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;

    if (choice.outcome === "accepted") {
      setInstalled(true);
    }

    setPromptEvent(null);
  }

  if (!isMobile || installed) return null;

  return (
    <section className="mb-6">
      <button
        type="button"
        onClick={handleInstall}
        className="w-full rounded-2xl border-2 border-[#F3D066] bg-gradient-to-r from-[#B8860B] via-[#D4AF37] to-[#F3D066] px-4 py-3 text-zinc-950 shadow-xl shadow-[#D4AF37]/25 transition hover:brightness-110 active:scale-[0.98]"
      >
        <span className="flex items-center justify-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/15">
            <Smartphone className="h-6 w-6" />
          </span>
          <span className="text-left">
            <span className="block text-sm font-extrabold tracking-wide">
              BAIXE NOSSO APLICATIVO
            </span>
            <span className="mt-0.5 block text-xs font-semibold">
              Instale no celular e acesse facilmente
            </span>
          </span>
          <Download className="ml-auto h-5 w-5 shrink-0" />
        </span>
      </button>

      {showInstructions && (
        <div className="mt-3 rounded-2xl border border-[#D4AF37]/50 bg-zinc-900 p-5 text-zinc-100 shadow-lg">
          <h3 className="mb-3 text-lg font-bold text-[#F3D066]">
            Como instalar o aplicativo
          </h3>

          {isIOS ? (
            <div className="space-y-3 text-sm text-zinc-300">
              <p>1. Abra esta página pelo navegador Safari.</p>
              <p className="flex items-center gap-2">
                2. Toque em Compartilhar <Share className="h-5 w-5 text-[#F3D066]" />.
              </p>
              <p className="flex items-center gap-2">
                3. Escolha “Adicionar à Tela de Início” <PlusSquare className="h-5 w-5 text-[#F3D066]" />.
              </p>
              <p>4. Confirme em “Adicionar”. Pronto!</p>
            </div>
          ) : (
            <div className="space-y-2 text-sm text-zinc-300">
              <p>1. Toque no menu ⋮ do navegador.</p>
              <p>2. Escolha “Instalar aplicativo” ou “Adicionar à tela inicial”.</p>
              <p>3. Confirme a instalação.</p>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowInstructions(false)}
            className="mt-4 w-full rounded-xl bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700"
          >
            Entendi
          </button>
        </div>
      )}
    </section>
  );
}
