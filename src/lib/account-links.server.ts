import { tk } from "@/lib/i18n";
/**
 * One-time account links: staff invitations and password resets.
 * The database decides who may create a link and makes it single-use (create_account_link, claim_account_link);
 * this module only generates the secret, hashes it and performs the account change once a link is claimed.
 * `user` clients act as the signed-in caller (RLS applies); `admin` is the service-role client.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { LOGIN_DOMAIN, normalizeRecoveryCode, type InviteInput, type LinkInfo, type LinkResult } from "./account-links";

type Db = SupabaseClient<Database>;
type DbError = { code?: string; message: string };

const BAN_FOREVER = "876000h";

export function newToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** 20 unambiguous characters (about 99 bits), grouped by five. */
export function newRecoveryCode(): string {
  let out = "";
  while (out.length < 20) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < 248 && out.length < 20) out += CODE_ALPHABET[b % 31] ?? "";
    }
  }
  return out.replace(/(.{5})(?=.)/g, "$1-");
}

/** Replaces the account's recovery code and returns the new one; only its hash is stored. */
export async function issueRecoveryCode(admin: Db, userId: string): Promise<string> {
  const code = newRecoveryCode();
  const { error } = await admin.from("account_recovery").upsert({
    user_id: userId, code_hash: await hashToken(normalizeRecoveryCode(code)), created_at: new Date().toISOString(),
  });
  if (error) throw new Error(tk("Не удалось создать код восстановления"));
  return code;
}

/**
 * For the signed-in caller only. Refreshing presence succeeds solely for the caller's own profile with a live,
 * enabled session (row-level rules), so it proves that `userId` is the caller and not someone they can merely see.
 */
export async function issueOwnRecoveryCode(user: Db, admin: Db, userId: string): Promise<{ code: string }> {
  const { data } = await user.from("profiles").update({ last_seen_at: new Date().toISOString() }).eq("id", userId).select("login");
  const own = data?.[0];
  if (!own || own.login === "demo") throw new Error(tk("Код восстановления недоступен для этой учётной записи"));
  return { code: await issueRecoveryCode(admin, userId) };
}

async function recoveryCodeMatches(admin: Db, userId: string, code: string | undefined): Promise<boolean> {
  const normalized = normalizeRecoveryCode(code ?? "");
  if (normalized.length !== 20) return false;
  const { data } = await admin.from("account_recovery").select("code_hash").eq("user_id", userId).maybeSingle();
  return !!data && data.code_hash === (await hashToken(normalized));
}

/**
 * A reset link is seen by whoever issued it. Unless that is the account owner or a portal admin (the last resort),
 * the link alone must not change the password: the owner's recovery code is required as well.
 */
async function resetNeedsCode(admin: Db, link: { created_by: string; user_id: string | null }): Promise<boolean> {
  if (link.created_by === link.user_id) return false;
  const { data } = await admin.rpc("is_portal_admin", { _user_id: link.created_by });
  return data !== true;
}

/** Refusals raised by the database carry a message written for the user; anything else stays generic. */
function refusal(error: DbError, fallback: string): Error {
  return new Error(error.code === "42501" || error.code === "22023" ? error.message : fallback);
}

function authError(message: string | undefined): "login_taken" | "weak_password" | "failed" {
  const m = (message ?? "").toLowerCase();
  if (m.includes("already")) return "login_taken";
  if (m.includes("weak") || m.includes("pwned") || m.includes("password")) return "weak_password";
  return "failed";
}

export async function createInviteLink(user: Db, input: InviteInput): Promise<{ token: string }> {
  const token = newToken();
  const { error } = await user.rpc("create_account_link", {
    _kind: "invite", _token_hash: await hashToken(token),
    _email: input.email, _name: input.name, _position: input.position, _role: input.role,
  });
  if (error) throw refusal(error, tk("Не удалось создать приглашение"));
  return { token };
}

export async function createResetLink(user: Db, userId: string): Promise<{ token: string }> {
  const token = newToken();
  const { error } = await user.rpc("create_account_link", { _kind: "reset", _token_hash: await hashToken(token), _user_id: userId });
  if (error) throw refusal(error, tk("Не удалось создать ссылку для сброса пароля"));
  return { token };
}

/** Portal admin only: a reset link for the caller's own account, never for anyone named in the request. */
export async function createOwnAdminResetLink(user: Db, userId: string): Promise<{ token: string }> {
  const { data: isAdmin, error } = await user.rpc("is_portal_admin", { _user_id: userId });
  if (error || !isAdmin) throw new Error(tk("Только для администратора портала"));
  return createResetLink(user, userId);
}

/** A throwaway publishable-key client: signing in on it never touches a shared client. */
export function newPublicClient(): Db {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Backend is not configured");
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

/** Closes every sign-in of the account: signs in once with the password just set and signs out everywhere. */
async function endAllSessions(admin: Db, fresh: Db, userId: string, password: string): Promise<boolean> {
  try {
    const { data: u } = await admin.auth.admin.getUserById(userId);
    const email = u.user?.email;
    if (!email) return false;
    const { data, error } = await fresh.auth.signInWithPassword({ email, password });
    if (error || !data.session) return false;
    return !(await fresh.auth.signOut({ scope: "global" })).error;
  } catch {
    return false;
  }
}

export async function readLink(admin: Db, token: string): Promise<LinkInfo | null> {
  const { data: link } = await admin.from("account_links")
    .select("kind, lab_id, name, role, user_id, created_by, expires_at, used_at, revoked_at")
    .eq("token_hash", await hashToken(token)).maybeSingle();
  if (!link || link.used_at || link.revoked_at || new Date(link.expires_at).getTime() <= Date.now()) return null;
  const { data: lab } = await admin.from("labs").select("lab_name").eq("id", link.lab_id).maybeSingle();
  if (link.kind === "invite") {
    // An invitation dies with its issuer's authority: the issuer must still be an active head of that lab.
    const { data: stillHead } = await admin.rpc("has_lab_role", { _user_id: link.created_by, _lab_id: link.lab_id, _role: "head" });
    if (stillHead !== true) return null;
    return { kind: "invite", labName: lab?.lab_name ?? "", name: link.name, role: link.role, login: "", needsCode: false };
  }
  if (!link.user_id) return null;
  const { data: p } = await admin.from("profiles").select("login, name, disabled_at").eq("id", link.user_id).maybeSingle();
  if (!p || p.disabled_at) return null;
  return { kind: "reset", labName: lab?.lab_name ?? "", name: p.name, role: null, login: p.login, needsCode: await resetNeedsCode(admin, link) };
}

async function claim(admin: Db, token: string, kind: "invite" | "reset") {
  const { data } = await admin.rpc("claim_account_link", { _token_hash: await hashToken(token), _kind: kind });
  return data?.[0] ?? null;
}

/** Gives the link back after a failure that is not the link's fault (login taken, weak password). */
async function release(admin: Db, id: string) {
  await admin.from("account_links").update({ used_at: null }).eq("id", id);
}

export async function acceptInvite(admin: Db, input: { token: string; login: string; password: string }): Promise<LinkResult> {
  const link = await claim(admin, input.token, "invite");
  if (!link || !link.role) return { ok: false, error: "invalid_link" };
  const { data: u, error } = await admin.auth.admin.createUser({
    email: `${input.login}@${LOGIN_DOMAIN}`, password: input.password, email_confirm: true,
    user_metadata: { contact_email: link.email },
  });
  if (error || !u.user) { await release(admin, link.id); return { ok: false, error: authError(error?.message) }; }
  const id = u.user.id;
  const initials = link.name.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();
  const p = await admin.from("profiles").insert({ id, login: input.login, name: link.name, position: link.position, initials, lab_id: link.lab_id });
  const r = p.error ? p : await admin.from("user_roles").insert({ user_id: id, role: link.role, lab_id: link.lab_id });
  if (r.error) {
    await admin.from("profiles").delete().eq("id", id);
    await admin.auth.admin.deleteUser(id);
    await release(admin, link.id);
    return { ok: false, error: "failed" };
  }
  await admin.from("account_links").update({ user_id: id }).eq("id", link.id);
  try {
    return { ok: true, login: input.login, recoveryCode: await issueRecoveryCode(admin, id) };
  } catch {
    return { ok: true, login: input.login };
  }
}

export async function completeReset(admin: Db, input: { token: string; password: string; recoveryCode?: string | undefined }, fresh: Db = newPublicClient()): Promise<LinkResult> {
  const link = await claim(admin, input.token, "reset");
  if (!link || !link.user_id) return { ok: false, error: "invalid_link" };
  const { data: p } = await admin.from("profiles").select("login, disabled_at").eq("id", link.user_id).maybeSingle();
  if (!p) return { ok: false, error: "invalid_link" };
  if (p.disabled_at) return { ok: false, error: "disabled" };
  if ((await resetNeedsCode(admin, link)) && !(await recoveryCodeMatches(admin, link.user_id, input.recoveryCode))) {
    await release(admin, link.id);
    return { ok: false, error: "recovery_code" };
  }
  const { error } = await admin.auth.admin.updateUserById(link.user_id, { password: input.password });
  if (error) { await release(admin, link.id); return { ok: false, error: authError(error.message) === "weak_password" ? "weak_password" : "failed" }; }
  return { ok: true, login: p.login, sessionsEnded: await endAllSessions(admin, fresh, link.user_id, input.password) };
}

/** The database flag cuts access at once; the sign-in ban stops new sessions and token refresh. */
export async function setMemberDisabled(user: Db, admin: Db, userId: string, disabled: boolean): Promise<void> {
  const { error } = await user.rpc("set_member_disabled", { _user_id: userId, _disabled: disabled });
  if (error) throw refusal(error, tk("Не удалось изменить состояние учётной записи"));
  const { error: banError } = await admin.auth.admin.updateUserById(userId, { ban_duration: disabled ? BAN_FOREVER : "none" });
  if (banError) throw new Error(disabled ? tk("Доступ к данным закрыт, но запрет входа установить не удалось — повторите") : tk("Не удалось снять запрет входа — повторите"));
}
