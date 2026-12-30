import { tk } from "@/lib/i18n";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { inviteSchema, loginSchema, passwordSchema, recoveryCodeSchema, tokenSchema } from "@/lib/account-links";

// Who may invite, reset or disable whom is decided by the database (create_account_link, set_member_disabled):
// the caller's own lab is taken from their profile there, never from the request.

export const inviteMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => inviteSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { createInviteLink } = await import("./account-links.server");
    return createInviteLink(context.supabase, data);
  });

export const createPasswordResetLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { createResetLink } = await import("./account-links.server");
    return createResetLink(context.supabase, data.userId);
  });

/** Portal admin: reset link for any account by login (for a lab head who lost access). */
export const createPasswordResetLinkByLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ login: loginSchema }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_portal_admin", { _user_id: context.userId });
    if (!isAdmin) throw new Error(tk("Только для администратора портала"));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: p } = await supabaseAdmin.from("profiles").select("id").eq("login", data.login).maybeSingle();
    if (!p) throw new Error(tk("Учётная запись с таким логином не найдена"));
    const { createResetLink } = await import("./account-links.server");
    return createResetLink(context.supabase, p.id);
  });

/** Portal admin: one-time link to reset the caller's own password. Takes no input, so it cannot target anyone else. */
export const createOwnPasswordResetLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { createOwnAdminResetLink } = await import("./account-links.server");
    return createOwnAdminResetLink(context.supabase, context.userId);
  });

/** Any signed-in member: a new personal recovery code for the caller's own account. Takes no input. */
export const createRecoveryCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { issueOwnRecoveryCode } = await import("./account-links.server");
    return issueOwnRecoveryCode(context.supabase, supabaseAdmin, context.userId);
  });

export const setMemberDisabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid(), disabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { setMemberDisabled: run } = await import("./account-links.server");
    await run(context.supabase, supabaseAdmin, data.userId, data.disabled);
    return { ok: true };
  });

// Public: the one-time token in the link is the credential.

export const getAccountLink = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token: tokenSchema }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { readLink } = await import("./account-links.server");
    return readLink(supabaseAdmin, data.token);
  });

export const acceptInvite = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token: tokenSchema, login: loginSchema, password: passwordSchema }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { acceptInvite: run } = await import("./account-links.server");
    return run(supabaseAdmin, data);
  });

export const completePasswordReset = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token: tokenSchema, password: passwordSchema, recoveryCode: recoveryCodeSchema.optional() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { completeReset } = await import("./account-links.server");
    return completeReset(supabaseAdmin, data);
  });
