import { tx } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type AppSettings = {
  labName: string;
  labCode: string;
  accreditation: string;
  verifyWarnDays: number;
  certWarnDays: number;
  blockOverdue: boolean;
  protocolPrefix: string;
  requireSecondSign: boolean;
  lockApproved: boolean;
  defaultTheme: "light" | "dark";
  dateFormat: "dd.mm.yyyy" | "yyyy-mm-dd";
  exportSeparator: ";" | ",";
  sessionTimeoutMin: number;
  minPasswordLen: number;
  aiEnabled: boolean;
  notifyEmail: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  labName: "",
  labCode: "",
  accreditation: "",
  verifyWarnDays: 30,
  certWarnDays: 60,
  blockOverdue: true,
  protocolPrefix: "",
  requireSecondSign: true,
  lockApproved: true,
  defaultTheme: "light",
  dateFormat: "dd.mm.yyyy",
  exportSeparator: ";",
  sessionTimeoutMin: 60,
  minPasswordLen: 8,
  aiEnabled: false,
  notifyEmail: false,
};

// Per-lab settings are stored in the database; localStorage is only a lab-scoped startup cache.
const KEY_PREFIX = "ndt-settings-v2:";
const EVT = "ndt-settings";
const loaded = new Map<string, Promise<AppSettings>>();

function cache(labId: string, s: AppSettings) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY_PREFIX + labId, JSON.stringify(s));
  window.dispatchEvent(new Event(EVT));
}

export function readSettings(labId: string | null): AppSettings {
  if (!labId || typeof window === "undefined") return DEFAULT_SETTINGS;
  try { return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(KEY_PREFIX + labId) ?? "{}") as Partial<AppSettings>) }; }
  catch { return DEFAULT_SETTINGS; }
}

export function fetchSettings(labId: string | null, force = false): Promise<AppSettings> {
  if (!labId) return Promise.resolve(DEFAULT_SETTINGS);
  if (!loaded.has(labId) || force) {
    const request = (async () => {
      const { data, error } = await supabase.from("lab_settings").select("data").eq("lab_id", labId).maybeSingle();
      if (error) throw error;
      const s = { ...DEFAULT_SETTINGS, ...((data?.data ?? {}) as Partial<AppSettings>) };
      if (data) cache(labId, s);
      return data ? s : readSettings(labId);
    })().catch(() => readSettings(labId));
    loaded.set(labId, request);
  }
  return loaded.get(labId) ?? Promise.resolve(readSettings(labId));
}

export async function saveSettings(s: AppSettings, labId: string | null): Promise<string | null> {
  if (!labId) return tx("Лаборатория не определена");
  const { data: u } = await supabase.auth.getUser();
  const { error } = await supabase.from("lab_settings").upsert({ lab_id: labId, data: s, updated_at: new Date().toISOString(), updated_by: u.user?.id ?? null });
  if (error) return tx("Не удалось сохранить настройки на сервере");
  loaded.set(labId, Promise.resolve(s));
  cache(labId, s);
  return null;
}

export function useSettings(labId: string | null) {
  const [s, setS] = useState<AppSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    let alive = true;
    const up = () => { if (alive) setS(readSettings(labId)); };
    up();
    void fetchSettings(labId).then((v) => { if (alive) setS(v); });
    window.addEventListener(EVT, up);
    return () => { alive = false; window.removeEventListener(EVT, up); };
  }, [labId]);
  return s;
}
