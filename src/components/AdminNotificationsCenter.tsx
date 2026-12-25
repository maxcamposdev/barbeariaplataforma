"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bell, Calendar, Crown, DollarSign, CheckCheck, Trash2, X
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export type AdminNotificationType =
  | "agendamento"
  | "assinatura"
  | "pagamento"
  | "sistema";

export interface AdminNotification {
  id: string;
  type: AdminNotificationType;
  title: string;
  message: string;
  createdAtISO: string;
  read: boolean;
  targetTab?: string;
}

// Compatibilidade temporária com chamadas antigas.
// As notificações agora são criadas pelo banco de dados.
export function pushAdminNotification(
  _input: Omit<AdminNotification, "id" | "createdAtISO" | "read">
) {
  // A criação é realizada por triggers do Supabase.
}

function playAlertChime() {
  if (typeof window === "undefined") return;
  try {
    const audio = new Audio("/notificacao.mp3");
    audio.volume = 0.85;
    audio.play().catch(() => playFallbackChime());
  } catch {
    playFallbackChime();
  }
}

function playFallbackChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {
        webkitAudioContext: typeof AudioContext;
      }).webkitAudioContext;

    if (!AudioCtx) return;

    const ctx = new AudioCtx();

    [880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.value = freq;

      const start = ctx.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  } catch {}
}

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  message: string;
  created_at: string;
  read: boolean;
  target_tab: string | null;
};

function mapNotification(row: NotificationRow): AdminNotification {
  const allowedTypes: AdminNotificationType[] = [
    "agendamento", "assinatura", "pagamento", "sistema"
  ];

  return {
    id: row.id,
    type: allowedTypes.includes(row.type as AdminNotificationType)
      ? (row.type as AdminNotificationType)
      : "sistema",
    title: row.title,
    message: row.message,
    createdAtISO: row.created_at,
    read: row.read,
    targetTab: row.target_tab ?? undefined,
  };
}

export default function AdminNotificationsCenter({
  onOpenTab,
}: {
  onOpenTab?: (tab: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<AdminNotification | null>(null);
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const lastUnreadRef = useRef<number>(0);
  const initializedRef = useRef(false);

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    async function syncNotifications(allowSound: boolean) {
      const { data, error } = await supabase
        .from("admin_notifications")
        .select("id,type,title,message,created_at,read,target_tab")
        .order("created_at", { ascending: false })
        .limit(50);

      if (!active) return;

      if (error) {
        setDbError("Não foi possível carregar as notificações.");
        setLoading(false);
        return;
      }

      const list = (data ?? []).map((row) =>
        mapNotification(row as NotificationRow)
      );

      const nextUnread = list.filter((item) => !item.read).length;

      if (
        allowSound &&
        initializedRef.current &&
        nextUnread > lastUnreadRef.current
      ) {
        playAlertChime();
        if (list[0] && !list[0].read) {
          setToast(list[0]);
          window.setTimeout(() => setToast(null), 6000);
        }
      }

      lastUnreadRef.current = nextUnread;
      initializedRef.current = true;

      setItems(list);
      setDbError("");
      setLoading(false);
    }

    void syncNotifications(false);

    const channel = supabase
      .channel("admin-notifications-live")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "admin_notifications",
        },
        () => {
          void syncNotifications(true);
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    if (open) document.addEventListener("mousedown", onDocClick);

    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const unread = items.filter((item) => !item.read).length;

  async function markAllRead() {
    if (unread === 0) return;

    const supabase = createClient();

    const { error } = await supabase
      .from("admin_notifications")
      .update({ read: true })
      .eq("read", false);

    if (error) {
      setDbError("Não foi possível marcar as notificações como lidas.");
      return;
    }

    setItems((current) =>
      current.map((item) => ({ ...item, read: true }))
    );
    lastUnreadRef.current = 0;
    setDbError("");
  }

  async function clearAll() {
    if (items.length === 0) return;

    const supabase = createClient();
    const ids = items.map((item) => item.id);

    const { error } = await supabase
      .from("admin_notifications")
      .delete()
      .in("id", ids);

    if (error) {
      setDbError("Não foi possível excluir as notificações.");
      return;
    }

    setItems([]);
    lastUnreadRef.current = 0;
    setDbError("");
  }

  async function handleClickItem(n: AdminNotification) {
    if (!n.read) {
      const supabase = createClient();

      const { error } = await supabase
        .from("admin_notifications")
        .update({ read: true })
        .eq("id", n.id);

      if (error) {
        setDbError("Não foi possível atualizar esta notificação.");
        return;
      }

      setItems((current) =>
        current.map((item) =>
          item.id === n.id ? { ...item, read: true } : item
        )
      );
      lastUnreadRef.current = Math.max(0, lastUnreadRef.current - 1);
    }

    if (n.targetTab && onOpenTab) onOpenTab(n.targetTab);
    setOpen(false);
  }

  function iconFor(type: AdminNotificationType) {
    if (type === "agendamento") {
      return <Calendar className="w-4 h-4 text-sky-400" />;
    }
    if (type === "assinatura") {
      return <Crown className="w-4 h-4 text-[#F3D066]" />;
    }
    if (type === "pagamento") {
      return <DollarSign className="w-4 h-4 text-emerald-400" />;
    }
    return <Bell className="w-4 h-4 text-zinc-400" />;
  }

  return (
    <div ref={ref} className="fixed top-4 right-4 z-[9999]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        title="Central de notificações"
        className="relative flex items-center justify-center w-11 h-11 rounded-full bg-zinc-950 border border-[#D4AF37]/40 hover:border-[#F3D066] text-[#F3D066] shadow-lg shadow-black/60 cursor-pointer transition"
      >
        <Bell className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-red-500 text-white text-[11px] font-extrabold flex items-center justify-center shadow">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {toast && !open && (
        <button
          type="button"
          onClick={() => {
            setToast(null);
            setOpen(true);
          }}
          className="absolute right-0 mt-2 w-72 sm:w-80 text-left bg-zinc-950 border border-[#F3D066]/70 rounded-2xl p-3 shadow-2xl shadow-black/90 cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
            <p className="text-xs font-bold text-[#F3D066] truncate">{toast.title}</p>
          </div>
          <p className="text-[11px] text-zinc-200 mt-1 line-clamp-2">{toast.message}</p>
        </button>
      )}

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 max-h-[75vh] flex flex-col bg-zinc-950 border border-[#D4AF37]/40 rounded-2xl shadow-2xl shadow-black/80 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-black/60">
            <div>
              <p className="text-sm font-bold text-[#F3D066]">
                Notificações
              </p>
              <p className="text-[11px] text-zinc-400">
                {unread > 0 ? `${unread} não lida(s)` : "Tudo em dia"}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {items.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={markAllRead}
                    title="Marcar todas como lidas"
                    className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-emerald-400 cursor-pointer"
                  >
                    <CheckCheck className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={clearAll}
                    title="Limpar notificações carregadas"
                    className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {dbError && (
            <p className="px-4 py-2 text-[11px] text-red-400">{dbError}</p>
          )}

          <div className="overflow-y-auto divide-y divide-zinc-800/80">
            {loading ? (
              <p className="p-6 text-center text-xs text-zinc-500">
                Carregando notificações...
              </p>
            ) : items.length === 0 ? (
              <p className="p-6 text-center text-xs text-zinc-500">
                Nenhuma notificação recebida ainda.
              </p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void handleClickItem(n)}
                  className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-zinc-900/90 transition cursor-pointer ${
                    n.read ? "opacity-70" : "bg-[#D4AF37]/5"
                  }`}
                >
                  <div className="mt-0.5 shrink-0">{iconFor(n.type)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-white truncate">
                        {n.title}
                      </p>
                      {!n.read && (
                        <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-300 mt-0.5">
                      {n.message}
                    </p>
                    <p className="text-[10px] text-zinc-500 mt-1">
                      {new Date(n.createdAtISO).toLocaleString("pt-BR")}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
