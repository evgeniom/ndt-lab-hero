import { tk } from "@/lib/i18n";
import type { SupabaseClient } from "@supabase/supabase-js";

type Removed = { counts: Record<string, number>; accountsRemoved: number; accountsPending: number };

/**
 * Deletes a laboratory. The database decides who may do it and checks the typed laboratory name (delete_lab);
 * this only removes the sign-in accounts afterwards, which the database function cannot reach.
 */
export async function removeLab(sb: SupabaseClient, labId: string, confirm: string): Promise<Removed> {
  const { data, error } = await sb.rpc("delete_lab", { _lab_id: labId, _confirm: confirm });
  if (error) {
    if (error.code === "22023") throw new Error(tk("Название лаборатории введено неточно"));
    if (error.message.includes("demo")) throw new Error(tk("Демо-лаборатория не удаляется — её можно только сбросить"));
    if (error.message.includes("portal administrator cannot")) throw new Error(tk("Лабораторию администратора портала удалить нельзя"));
    if (error.code === "42501") throw new Error(tk("Удалить лабораторию может только её руководитель или администратор портала"));
    throw new Error(tk("Не удалось удалить лабораторию"));
  }
  const result = data as { log_id: string; counts: Record<string, number>; account_ids: string[] };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const left: string[] = [];
  for (const id of result.account_ids) {
    const r = await supabaseAdmin.auth.admin.deleteUser(id);
    if (r.error && r.error.status !== 404) left.push(id);
  }
  await supabaseAdmin.from("data_deletion_log").update({ pending_account_ids: left }).eq("id", result.log_id);
  return { counts: result.counts, accountsRemoved: result.account_ids.length - left.length, accountsPending: left.length };
}
