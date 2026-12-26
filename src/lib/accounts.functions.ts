import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const LOGIN_DOMAIN = "ndt-lab.local";

async function assertHead(supabase: SupabaseClient<Database>, userId: string): Promise<string> {
  const { data: me, error } = await supabase.from("profiles").select("lab_id").eq("id", userId).single();
  const labId = me?.lab_id ?? null;
  if (error || !labId) throw new Error("Профиль руководителя не привязан к лаборатории");
  const { data } = await supabase.rpc("has_lab_role", { _user_id: userId, _lab_id: labId, _role: "head" });
  if (!data) throw new Error("Недостаточно прав: только руководитель ЛНК управляет учётными записями");
  return labId;
}

const loginRe = /^[a-z0-9._-]{3,32}$/;

export const createAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    login: z.string().trim().toLowerCase().regex(loginRe, "Логин: 3–32 латинских символа, цифры, . _ -"),
    password: z.string().min(8, "Пароль не короче 8 символов").max(72),
    name: z.string().trim().min(2).max(80),
    position: z.string().trim().max(120),
    role: z.enum(["head", "specialist", "auditor"]),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const labId = await assertHead(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: u, error } = await supabaseAdmin.auth.admin.createUser({ email: `${data.login}@${LOGIN_DOMAIN}`, password: data.password, email_confirm: true });
    if (error || !u.user) throw new Error(error?.message.includes("already") ? "Такой логин уже существует" : error?.message.includes("weak") || error?.message.includes("pwned") ? "Пароль слишком простой или найден в утечках" : "Не удалось создать учётную запись");
    const initials = data.name.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();
    const { error: pe } = await supabaseAdmin.from("profiles").insert({ lab_id: labId, id: u.user.id, login: data.login, name: data.name, position: data.position, initials });
    if (pe) { await supabaseAdmin.auth.admin.deleteUser(u.user.id); throw new Error("Не удалось сохранить профиль"); }
    await supabaseAdmin.from("user_roles").insert({ user_id: u.user.id, role: data.role, lab_id: labId });
    return { ok: true };
  });

export const resetPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid(), password: z.string().min(8, "Пароль не короче 8 символов").max(72) }).parse(d))
  .handler(async ({ data, context }) => {
    const labId = await assertHead(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: target } = await supabaseAdmin.from("profiles").select("id, lab_id").eq("id", data.userId).maybeSingle();
    if (!target || target.lab_id !== labId) throw new Error("Сотрудник другой лаборатории");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, { password: data.password });
    if (error) throw new Error(error.message.includes("weak") || error.message.includes("pwned") ? "Пароль слишком простой или найден в утечках" : "Не удалось сменить пароль");
    return { ok: true };
  });
