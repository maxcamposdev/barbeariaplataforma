"use client";

import { useEffect } from "react";
import { createClient } from "@supabase/supabase-js";

const SYNC_PREFIX = "barbearia_";
const EXCLUDED_KEYS = new Set([
  "barbearia_admin_active_tab",
  "barbearia_collab_session",
]);

function shouldSync(key: string) {
  return key.startsWith(SYNC_PREFIX) && !EXCLUDED_KEYS.has(key);
}

export default function CloudSyncProvider() {
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return;

    const supabase = createClient(url, anonKey);
    const originalSetItem = window.localStorage.setItem.bind(window.localStorage);
    let applyingRemote = false;

    const pushKey = (key: string, rawValue: string) => {
      try {
        const parsed = JSON.parse(rawValue);
        supabase
          .from("barbearia_sync")
          .upsert(
            { key, value: parsed, updated_at: new Date().toISOString() },
            { onConflict: "key" }
          )
          .then(() => {});
      } catch {
        supabase
          .from("barbearia_sync")
          .upsert(
            { key, value: rawValue, updated_at: new Date().toISOString() },
            { onConflict: "key" }
          )
          .then(() => {});
      }
    };

    const applyRemote = (key: string, value: unknown) => {
      if (!shouldSync(key)) return;
      const serialized = typeof value === "string" ? value : JSON.stringify(value);
      if (window.localStorage.getItem(key) === serialized) return;
      applyingRemote = true;
      try {
        originalSetItem(key, serialized);
        window.dispatchEvent(new Event("storage"));
      } finally {
        applyingRemote = false;
      }
    };

    // 1) Intercepta gravações locais barbearia_* e envia pro Supabase
    window.localStorage.setItem = (key: string, value: string) => {
      originalSetItem(key, value);
      if (!applyingRemote && shouldSync(key)) {
        pushKey(key, value);
      }
    };

    // 2) Carga inicial da nuvem
    supabase
      .from("barbearia_sync")
      .select("key, value")
      .then(({ data }) => {
        if (!Array.isArray(data)) return;
        for (const row of data) {
          applyRemote(row.key, row.value);
        }
      });

    // 3) Assina alterações em tempo real (PC ↔ Celular ↔ PWA)
    const channel = supabase
      .channel("barbearia-realtime-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "barbearia_sync" },
        (payload) => {
          const row = payload.new as { key?: string; value?: unknown } | null;
          if (row && typeof row.key === "string") {
            applyRemote(row.key, row.value);
          }
        }
      )
      .subscribe();

    return () => {
      window.localStorage.setItem = originalSetItem;
      supabase.removeChannel(channel);
    };
  }, []);

  return null;
}
