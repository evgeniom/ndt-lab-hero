import { tx } from "@/lib/i18n";
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useAccess } from "@/lib/roles";

export type RowTable = "equipment" | "calibrations" | "personnel" | "certificates" | "tests" | "protocols" | "reminders";
export type Equipment = Tables<"equipment">;
export type Calibration = Tables<"calibrations">;
export type Personnel = Tables<"personnel">;
export type Certificate = Tables<"certificates">;
export type TestRow = Tables<"tests">;
export type Protocol = Tables<"protocols">;
export type Reminder = Tables<"reminders">;

/** Row-table access with the table name chosen at run time (row security still applies). */
export const db = supabase as unknown as SupabaseClient;

const PAGE = 1000;
async function fetchAll(table: RowTable, labId: string, withDeleted: boolean): Promise<unknown[]> {
  const out: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = db.from(table).select("*").eq("lab_id", labId);
    if (!withDeleted) q = q.is("deleted_at", null);
    const { data, error } = await q.order("created_at").order("id").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

/** Live rows of one table of the signed-in user's lab. */
export function useRows<T extends RowTable>(table: T): { rows: Tables<T>[]; ready: boolean; failed: boolean; reload: () => Promise<void> } {
  const { labId } = useAccess();
  const [rows, setRows] = useState<Tables<T>[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (!labId) { setRows([]); setReady(true); return; }
    try { setRows((await fetchAll(table, labId, false)) as Tables<T>[]); setFailed(false); }
    catch { setFailed(true); }
    setReady(true);
  }, [labId, table]);
  useEffect(() => { void reload(); }, [reload]);
  return { rows, ready, failed, reload };
}

/** What the signed-in user may do with row data. The database enforces the same. */
export function useRowAccess() {
  const { user, labId } = useAccess();
  const canWrite = !!labId && user.login !== "demo" && (user.role === "head" || user.role === "specialist");
  return { canWrite, isHead: canWrite && user.role === "head", labId, userId: user.id };
}

type DbError = { code?: string; message: string } | null;
/** A database refusal in the user's words. */
export function dbErrorText(error: DbError): string | null {
  if (!error) return null;
  const m = error.message;
  if (m.includes("no valid calibration")) return tx("У оборудования нет действующей калибровки на дату испытания");
  if (m.includes("not in service")) return tx("Оборудование не в эксплуатации");
  if (m.includes("no valid certificate")) return tx("У исполнителя нет действующего сертификата этого метода на дату испытания");
  if (m.includes("performer and equipment")) return tx("Укажите исполнителя и оборудование");
  if (m.includes("Only the head")) return tx("Утверждать протокол может только руководитель лаборатории");
  if (m.includes("test result before")) return tx("Сначала внесите результат испытания");
  if (m.includes("approved test cannot")) return tx("Утверждённое испытание изменить нельзя");
  if (m.includes("approved protocol cannot")) return tx("Утверждённый протокол изменить нельзя — создайте новую версию с причиной исправления");
  if (m.includes("correct the current approved")) return tx("Исправить можно только действующий утверждённый протокол");
  if (m.includes("another laboratory")) return tx("Запись относится к другой лаборатории");
  if (error.code === "23505") return tx("Такой номер уже есть в лаборатории");
  if (error.code === "23514") return tx("Данные не прошли проверку: проверьте даты и значения");
  if (error.code === "23502") return tx("Заполните обязательные поля");
  if (error.code === "42501") return tx("Недостаточно прав для этого действия");
  return tx("Не удалось сохранить изменения");
}

/** Asks the database to create due reminders, at most once every few minutes per lab. */
const refreshed = new Map<string, number>();
export async function refreshReminders(labId: string | null, force = false): Promise<void> {
  if (!labId) return;
  const last = refreshed.get(labId) ?? 0;
  if (!force && Date.now() - last < 5 * 60_000) return;
  refreshed.set(labId, Date.now());
  await supabase.rpc("refresh_reminders");
}
