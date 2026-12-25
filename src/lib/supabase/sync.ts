import { createClient } from "@/lib/supabase/client";

export type SyncStatus = "connecting" | "online" | "offline";

/** Central snapshot for the existing StoreData modules. Supabase is authoritative;
 * localStorage is retained only as an offline cache. */
export async function readAppSnapshot<T>(fallback: T): Promise<T> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("barbearia_app_state")
    .select("payload")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return (data?.payload as T | undefined) ?? fallback;
}

export async function writeAppSnapshot<T>(payload: T): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from("barbearia_app_state").upsert({
    id: 1,
    payload,
    updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) throw error;
}

export function subscribeAppSnapshot<T>(onPayload: (payload: T) => void) {
  const supabase = createClient();
  const channel = supabase
    .channel("barbearia-app-state")
    .on("postgres_changes", {
      event: "UPDATE",
      schema: "public",
      table: "barbearia_app_state",
      filter: "id=eq.1",
    }, (event) => {
      const payload = event.new?.payload as T | undefined;
      if (payload) onPayload(payload);
    })
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}

export async function readSchedule<T>(): Promise<T[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("barbearia_schedule_items")
    .select("payload")
    .order("starts_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => row.payload as T);
}

export async function replaceSchedule<T extends { id: number; date: string; startTime: string; duration: number; barber: string }>(items: T[], previousItems: T[] = []): Promise<void> {
  const supabase = createClient();
  const rows = items.map((item) => {
    const start = new Date(`${item.date}T${item.startTime}:00`);
    return {
      id: String(item.id), barber_name: item.barber,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + item.duration * 60000).toISOString(),
      payload: item, updated_at: new Date().toISOString(),
    };
  });
  if (rows.length) {
    const { error } = await supabase.from("barbearia_schedule_items").upsert(rows, { onConflict: "id" });
    if (error) throw error;
  }
  const retained = new Set(items.map((item) => String(item.id)));
  const removed = previousItems.map((item) => String(item.id)).filter((id) => !retained.has(id));
  if (removed.length) {
    const { error } = await supabase.from("barbearia_schedule_items").delete().in("id", removed);
    if (error) throw error;
  }
}

export function subscribeSchedule<T>(onItems: () => void) {
  const supabase = createClient();
  const channel = supabase.channel("barbearia-schedule")
    .on("postgres_changes", { event: "*", schema: "public", table: "barbearia_schedule_items" }, onItems)
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}
