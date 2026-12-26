/**
 * Invitations, one-time links, password reset and disabling of staff, checked on two temporary labs (A, B)
 * through the real Data API as signed-in users and through the same server helpers the app calls.
 *
 * Creates temporary labs and accounts in the project's database and removes them afterwards,
 * so it runs only on explicit request:
 *
 *   RUN_LAB_ISOLATION_TESTS=1 bunx vitest run src/test/account-links.test.ts
 *
 * Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the environment.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  acceptInvite, completeReset, createInviteLink, createOwnAdminResetLink, createResetLink, hashToken, issueOwnRecoveryCode, issueRecoveryCode, newToken, readLink, setMemberDisabled,
} from "@/lib/account-links.server";

const URL_ = process.env["SUPABASE_URL"] ?? "";
const ANON_KEY = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
const SERVICE_KEY = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
const enabled = process.env["RUN_LAB_ISOLATION_TESTS"] === "1" && !!URL_ && !!ANON_KEY && !!SERVICE_KEY;

type Db = SupabaseClient<Database>;
type Role = Database["public"]["Enums"]["app_role"];
const DENIED = "42501";

function client(key: string): Db {
  const isNewKey = key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");
  return createClient<Database>(URL_, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (isNewKey && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

function expectDenied(res: { error: { code?: string; message: string } | null }) {
  expect(res.error).not.toBeNull();
  expect(res.error?.code).toBe(DENIED);
}

describe.skipIf(!enabled)("invitations, password reset and disabling staff", () => {
  const tag = `p0acc${Date.now().toString(36)}`;
  let admin: Db;
  let anon: Db;
  const userIds: string[] = [];
  const ids: Record<string, string> = {};
  const as: Record<string, Db> = {};
  const passwords: Record<string, string> = {};
  let labA = "";
  let labB = "";

  const emailOf = (key: string) => `${tag}-${key.toLowerCase()}@ndt-lab.local`;
  const user = (key: string): Db => { const c = as[key]; if (!c) throw new Error(`no client for ${key}`); return c; };
  const uid = (key: string): string => { const id = ids[key]; if (!id) throw new Error(`no id for ${key}`); return id; };
  const canSignIn = async (email: string, password: string) => !(await client(ANON_KEY).auth.signInWithPassword({ email, password })).error;
  const invite = (key: string, role: Role = "specialist") =>
    createInviteLink(user(key), { name: `Invited ${tag}`, position: "", email: `${tag}@example.com`, role });
  const linkRow = async (token: string) =>
    (await admin.from("account_links").select("*").eq("token_hash", await hashToken(token)).single()).data;
  const profileCount = async (labId: string) => (await admin.from("profiles").select("id", { count: "exact", head: true }).eq("lab_id", labId)).count;
  const newPassword = () => `T!${crypto.randomUUID()}`;

  async function makeUser(key: string, labId: string, role: Role) {
    const login = `${tag}-${key.toLowerCase()}`;
    const password = newPassword();
    const { data, error } = await admin.auth.admin.createUser({ email: emailOf(key), password, email_confirm: true });
    if (error || !data.user) throw new Error(`createUser ${key}: ${error?.message ?? "no user"}`);
    const id = data.user.id;
    userIds.push(id); ids[key] = id; passwords[key] = password;
    const p = await admin.from("profiles").insert({ id, login, name: `Test ${key}`, lab_id: labId });
    if (p.error) throw new Error(`profile ${key}: ${p.error.message}`);
    const r = await admin.from("user_roles").insert({ user_id: id, lab_id: labId, role });
    if (r.error) throw new Error(`role ${key}: ${r.error.message}`);
    const c = client(ANON_KEY);
    const s = await c.auth.signInWithPassword({ email: emailOf(key), password });
    if (s.error) throw new Error(`signIn ${key}: ${s.error.message}`);
    as[key] = c;
  }

  beforeAll(async () => {
    admin = client(SERVICE_KEY);
    anon = client(ANON_KEY);
    const labs = await admin.from("labs").insert([
      { org_name: `Account test A ${tag}`, lab_name: `Lab A ${tag}`, head_name: "Test A" },
      { org_name: `Account test B ${tag}`, lab_name: `Lab B ${tag}`, head_name: "Test B" },
    ]).select("id, lab_name");
    if (labs.error) throw new Error(`labs: ${labs.error.message}`);
    labA = labs.data.find((l) => l.lab_name.startsWith("Lab A"))?.id ?? "";
    labB = labs.data.find((l) => l.lab_name.startsWith("Lab B"))?.id ?? "";
    if (!labA || !labB) throw new Error("labs not created");
    await makeUser("aHead", labA, "head");
    await makeUser("aHead2", labA, "head");
    await makeUser("aSpec", labA, "specialist");
    await makeUser("aAud", labA, "auditor");
    await makeUser("aPortal", labA, "specialist");
    await makeUser("bHead", labB, "head");
    await makeUser("bSpec", labB, "specialist");
    const pa = await admin.from("portal_admins").insert({ user_id: uid("aPortal") });
    if (pa.error) throw new Error(`portal admin: ${pa.error.message}`);
    const seed = await admin.from("lab_data").insert({ lab_id: labA, kind: "equipment", items: [{ id: "a" }] });
    if (seed.error) throw new Error(`seed: ${seed.error.message}`);
  }, 120_000);

  afterAll(async () => {
    const labIds = [labA, labB].filter(Boolean);
    if (labIds.length) {
      const joined = await admin.from("profiles").select("id").in("lab_id", labIds);
      for (const p of joined.data ?? []) if (!userIds.includes(p.id)) userIds.push(p.id);
      await admin.from("account_links").delete().in("lab_id", labIds);
    }
    if (userIds.length) {
      await admin.from("portal_admins").delete().in("user_id", userIds);
      await admin.from("user_roles").delete().in("user_id", userIds);
      await admin.from("profiles").delete().in("id", userIds);
    }
    if (labIds.length) {
      await admin.from("lab_data").delete().in("lab_id", labIds);
      await admin.from("labs").delete().in("id", labIds);
    }
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  }, 120_000);

  describe("invitation", () => {
    it("specialist and auditor cannot invite", async () => {
      await expect(invite("aSpec")).rejects.toThrow("только руководитель");
      await expect(invite("aAud")).rejects.toThrow("только руководитель");
    });

    it("head invites only into own lab: the lab comes from the caller, never from the request", async () => {
      const { token } = await invite("aHead", "auditor");
      const row = await linkRow(token);
      expect(row?.lab_id).toBe(labA);
      expect(row?.role).toBe("auditor");
      expect(row?.created_by).toBe(uid("aHead"));
      // A lab parameter does not exist, and the table itself is closed for writes.
      const withLab = await user("aHead").rpc("create_account_link", { _kind: "invite", _token_hash: await hashToken(newToken()), _email: "x@example.com", _name: "Xx", _role: "specialist", _lab_id: labB } as never);
      expect(withLab.error).not.toBeNull();
      expectDenied(await user("aHead").from("account_links").insert({ kind: "invite", lab_id: labB, token_hash: await hashToken(newToken()), role: "head", created_by: uid("aHead"), expires_at: new Date(Date.now() + 864e5).toISOString() }));
      expectDenied(await user("aHead").from("account_links").update({ lab_id: labB }).eq("id", row?.id ?? ""));
      expect((await admin.from("account_links").select("id").eq("lab_id", labB)).data).toEqual([]);
    });

    it("links are listed only to the head of their lab, and the secret's hash to nobody", async () => {
      const own = await user("aHead").from("account_links").select("id, lab_id");
      expect(own.error).toBeNull();
      expect((own.data ?? []).length).toBeGreaterThan(0);
      expect((own.data ?? []).every((l) => l.lab_id === labA)).toBe(true);
      expect((await user("bHead").from("account_links").select("id")).data).toEqual([]);
      expect((await user("aSpec").from("account_links").select("id")).data).toEqual([]);
      expectDenied(await user("aHead").from("account_links").select("token_hash"));
      expectDenied(await anon.from("account_links").select("id"));
    });

    it("anon cannot create or claim links, a signed-in user cannot claim them", async () => {
      const hash = await hashToken(newToken());
      expectDenied(await anon.rpc("create_account_link", { _kind: "invite", _token_hash: hash, _email: "x@example.com", _name: "Xx", _role: "head" }));
      expectDenied(await anon.rpc("claim_account_link", { _token_hash: hash, _kind: "invite" }));
      expectDenied(await user("aHead").rpc("claim_account_link", { _token_hash: hash, _kind: "invite" }));
    });

    it("accepting creates the account in the inviting lab with the chosen role and the invitee's own password", async () => {
      const { token } = await invite("aHead", "auditor");
      const info = await readLink(admin, token);
      expect(info).toMatchObject({ kind: "invite", role: "auditor", labName: `Lab A ${tag}` });
      const login = `${tag}-joined`;
      const password = newPassword();
      const accepted = await acceptInvite(admin, { token, login, password });
      expect(accepted).toMatchObject({ ok: true, login });
      // The new account gets its own recovery code, shown once; only its hash is stored.
      expect(accepted.ok && accepted.recoveryCode).toMatch(/^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/);
      const p = (await admin.from("profiles").select("id, lab_id").eq("login", login).single()).data;
      expect(p?.lab_id).toBe(labA);
      const r = (await admin.from("user_roles").select("role, lab_id").eq("user_id", p?.id ?? "").single()).data;
      expect(r).toEqual({ role: "auditor", lab_id: labA });
      expect(await canSignIn(`${login}@ndt-lab.local`, password)).toBe(true);
      const row = await linkRow(token);
      expect(row?.used_at).not.toBeNull();
      expect(row?.user_id).toBe(p?.id);
    });

    it("a used invitation is refused and creates nothing", async () => {
      const { token } = await invite("aHead");
      expect((await acceptInvite(admin, { token, login: `${tag}-once`, password: newPassword() })).ok).toBe(true);
      const before = await profileCount(labA);
      expect(await acceptInvite(admin, { token, login: `${tag}-twice`, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
      expect(await readLink(admin, token)).toBeNull();
      expect(await profileCount(labA)).toBe(before);
      expect((await admin.from("profiles").select("id").eq("login", `${tag}-twice`)).data).toEqual([]);
    });

    it("two simultaneous uses of one invitation create exactly one account", async () => {
      const { token } = await invite("aHead");
      const before = (await profileCount(labA)) ?? 0;
      const res = await Promise.all([
        acceptInvite(admin, { token, login: `${tag}-race1`, password: newPassword() }),
        acceptInvite(admin, { token, login: `${tag}-race2`, password: newPassword() }),
      ]);
      expect(res.filter((r) => r.ok)).toHaveLength(1);
      expect(await profileCount(labA)).toBe(before + 1);
    });

    it("an expired invitation is refused", async () => {
      const { token } = await invite("aHead");
      await admin.from("account_links").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("token_hash", await hashToken(token));
      expect(await readLink(admin, token)).toBeNull();
      expect(await acceptInvite(admin, { token, login: `${tag}-late`, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
    });

    it("a revoked invitation is refused; only the head of its lab can revoke it", async () => {
      const { token } = await invite("aHead");
      const id = (await linkRow(token))?.id ?? "";
      expectDenied(await user("bHead").rpc("revoke_account_link", { _id: id }));
      expectDenied(await user("aSpec").rpc("revoke_account_link", { _id: id }));
      expect((await linkRow(token))?.revoked_at).toBeNull();
      expect((await user("aHead").rpc("revoke_account_link", { _id: id })).error).toBeNull();
      expect(await acceptInvite(admin, { token, login: `${tag}-revoked`, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
    });

    it("a taken login does not burn the invitation", async () => {
      const { token } = await invite("aHead");
      expect(await acceptInvite(admin, { token, login: `${tag}-aspec`, password: newPassword() })).toEqual({ ok: false, error: "login_taken" });
      expect((await acceptInvite(admin, { token, login: `${tag}-free`, password: newPassword() })).ok).toBe(true);
    });

    it("an unknown link and a link of the other kind are refused", async () => {
      expect(await readLink(admin, newToken())).toBeNull();
      expect(await acceptInvite(admin, { token: newToken(), login: `${tag}-ghost`, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
      const { token } = await invite("aHead");
      expect(await completeReset(admin, { token, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
      expect((await linkRow(token))?.used_at).toBeNull();
    });
  });

  describe("password reset", () => {
    it("only the head of the user's lab or a portal admin can issue a reset link", async () => {
      await expect(createResetLink(user("aSpec"), uid("aAud"))).rejects.toThrow();
      await expect(createResetLink(user("aSpec"), uid("aSpec"))).rejects.toThrow();
      await expect(createResetLink(user("aHead"), uid("bSpec"))).rejects.toThrow("другой лаборатории");
      await expect(createResetLink(user("bHead"), uid("aSpec"))).rejects.toThrow("другой лаборатории");
      expect((await admin.from("account_links").select("id").eq("kind", "reset").in("user_id", [uid("aAud"), uid("aSpec"), uid("bSpec")])).data).toEqual([]);
    });

    it("a head cannot reset a portal admin; a portal admin can reset a user of another lab", async () => {
      await expect(createResetLink(user("aHead"), uid("aPortal"))).rejects.toThrow("только он сам");
      const { token } = await createResetLink(user("aPortal"), uid("bSpec"));
      expect((await linkRow(token))?.lab_id).toBe(labB);
      await admin.from("account_links").delete().eq("token_hash", await hashToken(token));
    });

    it("a link issued by a head does not change the password without the owner's recovery code", async () => {
      const { token } = await createResetLink(user("aHead"), uid("aAud"));
      expect(await readLink(admin, token)).toMatchObject({ kind: "reset", login: `${tag}-aaud`, needsCode: true });
      // The head holds the link but not the code: no code, a made-up code and another person's code all fail.
      const foreign = await issueRecoveryCode(admin, uid("aHead"));
      for (const recoveryCode of [undefined, "", "AAAAA-BBBBB-CCCCC-DDDDD", foreign]) {
        expect(await completeReset(admin, { token, password: newPassword(), recoveryCode }, client(ANON_KEY))).toEqual({ ok: false, error: "recovery_code" });
      }
      // Still refused while the account has no code at all.
      expect((await admin.from("account_recovery").select("user_id").eq("user_id", uid("aAud"))).data).toEqual([]);
      expect(await canSignIn(emailOf("aAud"), passwords["aAud"] ?? "")).toBe(true);
      // A wrong code does not burn the link.
      expect((await linkRow(token))?.used_at).toBeNull();
    });

    it("recovery codes are readable and writable by nobody, and issued only to the caller's own live account", async () => {
      for (const c of [user("aHead"), user("aAud"), anon]) {
        expectDenied(await c.from("account_recovery").select("user_id"));
        expectDenied(await c.from("account_recovery").upsert({ user_id: uid("aAud"), code_hash: "x" }));
        expectDenied(await c.from("account_recovery").delete().eq("user_id", uid("aAud")));
      }
      // The id is the caller's own: a session of someone else cannot vouch for it.
      await expect(issueOwnRecoveryCode(user("aHead"), admin, uid("aAud"))).rejects.toThrow("недоступен");
      await expect(issueOwnRecoveryCode(anon, admin, uid("aAud"))).rejects.toThrow("недоступен");
      expect((await admin.from("account_recovery").select("user_id").eq("user_id", uid("aAud"))).data).toEqual([]);
    });

    it("the user sets a new password by the link and their code: the old one stops working, the link works once", async () => {
      const { code } = await issueOwnRecoveryCode(user("aAud"), admin, uid("aAud"));
      const { token } = await createResetLink(user("aHead"), uid("aAud"));
      const next = newPassword();
      expect(await completeReset(admin, { token, password: next, recoveryCode: code.toLowerCase().replace(/-/g, " ") }, client(ANON_KEY))).toEqual({ ok: true, login: `${tag}-aaud`, sessionsEnded: true });
      expect(await canSignIn(emailOf("aAud"), passwords["aAud"] ?? "")).toBe(false);
      expect(await canSignIn(emailOf("aAud"), next)).toBe(true);
      const again = newPassword();
      expect(await completeReset(admin, { token, password: again, recoveryCode: code }, client(ANON_KEY))).toEqual({ ok: false, error: "invalid_link" });
      expect(await canSignIn(emailOf("aAud"), again)).toBe(false);
      expect(await canSignIn(emailOf("aAud"), next)).toBe(true);
      // A newly created code cancels the earlier one.
      const fresh = client(ANON_KEY);
      expect((await fresh.auth.signInWithPassword({ email: emailOf("aAud"), password: next })).error).toBeNull();
      const renewed = await issueOwnRecoveryCode(fresh, admin, uid("aAud"));
      const second = await createResetLink(user("aHead"), uid("aAud"));
      expect(await completeReset(admin, { token: second.token, password: newPassword(), recoveryCode: code }, client(ANON_KEY))).toEqual({ ok: false, error: "recovery_code" });
      expect(renewed.code).not.toBe(code);
      expect(await canSignIn(emailOf("aAud"), next)).toBe(true);
    });

    it("a portal admin's link for another account stays the last resort and needs no code", async () => {
      const { token } = await createResetLink(user("aPortal"), uid("bSpec"));
      expect(await readLink(admin, token)).toMatchObject({ kind: "reset", needsCode: false });
      const next = newPassword();
      expect(await completeReset(admin, { token, password: next }, client(ANON_KEY))).toMatchObject({ ok: true });
      expect(await canSignIn(emailOf("bSpec"), next)).toBe(true);
      passwords["bSpec"] = next;
    });

    it("a newer reset link cancels the earlier one; an expired one is refused", async () => {
      const first = await createResetLink(user("aHead"), uid("aAud"));
      const second = await createResetLink(user("aHead"), uid("aAud"));
      expect(await completeReset(admin, { token: first.token, password: newPassword() }, client(ANON_KEY))).toEqual({ ok: false, error: "invalid_link" });
      await admin.from("account_links").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("token_hash", await hashToken(second.token));
      expect(await completeReset(admin, { token: second.token, password: newPassword() }, client(ANON_KEY))).toEqual({ ok: false, error: "invalid_link" });
    });

    it("a reset link cannot be used as an invitation", async () => {
      const { token } = await createResetLink(user("aHead"), uid("aAud"));
      expect(await acceptInvite(admin, { token, login: `${tag}-viareset`, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
      expect((await linkRow(token))?.used_at).toBeNull();
    });
  });

  describe("disabling staff", () => {
    const disabledAt = async (key: string) => (await admin.from("profiles").select("disabled_at").eq("id", uid(key)).single()).data?.disabled_at ?? null;

    it("specialist cannot disable anyone; a head cannot disable staff of another lab", async () => {
      expectDenied(await user("aSpec").rpc("set_member_disabled", { _user_id: uid("aAud"), _disabled: true }));
      await expect(setMemberDisabled(user("aHead"), admin, uid("bSpec"), true)).rejects.toThrow("другой лаборатории");
      await expect(setMemberDisabled(user("bHead"), admin, uid("aSpec"), true)).rejects.toThrow("другой лаборатории");
      expect(await disabledAt("aAud")).toBeNull();
      expect(await disabledAt("bSpec")).toBeNull();
      expect(await disabledAt("aSpec")).toBeNull();
      expect(await canSignIn(emailOf("bSpec"), passwords["bSpec"] ?? "")).toBe(true);
    });

    it("a head cannot disable themselves or a portal admin", async () => {
      await expect(setMemberDisabled(user("aHead"), admin, uid("aHead"), true)).rejects.toThrow("собственную");
      await expect(setMemberDisabled(user("aHead"), admin, uid("aPortal"), true)).rejects.toThrow("администратора портала");
      expect(await disabledAt("aHead")).toBeNull();
      expect(await disabledAt("aPortal")).toBeNull();
    });

    it("nobody can change the disabled flag directly", async () => {
      expectDenied(await user("aHead").from("profiles").update({ disabled_at: new Date().toISOString() } as never).eq("id", uid("aSpec")));
      expectDenied(await user("aSpec").from("profiles").update({ disabled_at: null } as never).eq("id", uid("aSpec")));
    });

    it("a disabled specialist cannot sign in, read or write, and their records are kept", async () => {
      const spec = user("aSpec");
      const wrote = await spec.from("lab_data").update({ items: [{ id: "by-spec" }] }).eq("lab_id", labA).eq("kind", "equipment").select("lab_id");
      expect(wrote.data).toHaveLength(1);
      const pending = await createResetLink(user("aHead"), uid("aSpec"));

      await setMemberDisabled(user("aHead"), admin, uid("aSpec"), true);
      expect(await disabledAt("aSpec")).not.toBeNull();

      // The session opened before disabling is cut off by the database at once.
      expect((await spec.from("lab_data").select("lab_id")).data).toEqual([]);
      expect((await spec.from("lab_settings").select("lab_id")).data).toEqual([]);
      expect((await spec.from("labs").select("id")).data).toEqual([]);
      expect((await spec.from("lab_data").update({ items: [{ id: "after" }] }).eq("lab_id", labA).select("lab_id")).data ?? []).toEqual([]);
      expectDenied(await spec.from("lab_data").insert({ lab_id: labA, kind: "tests", items: [] }));
      expect((await spec.from("profiles").update({ last_seen_at: new Date().toISOString() }).eq("id", uid("aSpec")).select("id")).data ?? []).toEqual([]);
      expectDenied(await spec.rpc("set_member_disabled", { _user_id: uid("aSpec"), _disabled: false }));
      expect(await canSignIn(emailOf("aSpec"), passwords["aSpec"] ?? "")).toBe(false);

      // No way back through a password reset.
      expect(await completeReset(admin, { token: pending.token, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
      await expect(createResetLink(user("aHead"), uid("aSpec"))).rejects.toThrow("отключена");

      // Data and history stay.
      expect((await admin.from("lab_data").select("items").eq("lab_id", labA).eq("kind", "equipment").single()).data?.items).toEqual([{ id: "by-spec" }]);
      expect((await admin.from("user_roles").select("role, lab_id").eq("user_id", uid("aSpec")).single()).data).toEqual({ role: "specialist", lab_id: labA });
      expect((await user("aHead").from("profiles").select("id").eq("id", uid("aSpec"))).data).toHaveLength(1);
    });

    it("re-enabling restores sign-in and access to own lab", async () => {
      await setMemberDisabled(user("aHead"), admin, uid("aSpec"), false);
      expect(await disabledAt("aSpec")).toBeNull();
      const c = client(ANON_KEY);
      expect((await c.auth.signInWithPassword({ email: emailOf("aSpec"), password: passwords["aSpec"] ?? "" })).error).toBeNull();
      expect((await c.from("lab_data").select("lab_id")).data?.map((r) => r.lab_id)).toEqual([labA]);
    });

    it("invitations stop working when their issuer is disabled or is no longer a head", async () => {
      const byHead2 = await invite("aHead2", "head");
      const demoted = await invite("aHead2");
      // Loss of the head role: the pending invitation is refused while the issuer is not a head.
      await admin.from("user_roles").update({ role: "specialist" }).eq("user_id", uid("aHead2"));
      expect(await readLink(admin, demoted.token)).toBeNull();
      expect(await acceptInvite(admin, { token: demoted.token, login: `${tag}-stale1`, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
      await admin.from("user_roles").update({ role: "head" }).eq("user_id", uid("aHead2"));
      expect(await readLink(admin, byHead2.token)).not.toBeNull();
      // Disabling the issuer revokes what they issued, for good.
      await setMemberDisabled(user("aHead"), admin, uid("aHead2"), true);
      expect((await linkRow(byHead2.token))?.revoked_at).not.toBeNull();
      expect(await readLink(admin, byHead2.token)).toBeNull();
      expect(await acceptInvite(admin, { token: byHead2.token, login: `${tag}-stale2`, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
      await setMemberDisabled(user("aHead"), admin, uid("aHead2"), false);
      expect(await acceptInvite(admin, { token: byHead2.token, login: `${tag}-stale3`, password: newPassword() })).toEqual({ ok: false, error: "invalid_link" });
      expect((await admin.from("profiles").select("id").like("login", `${tag}-stale%`)).data).toEqual([]);
      // Another head's invitations are untouched.
      const other = await invite("aHead");
      expect(await readLink(admin, other.token)).not.toBeNull();
    });

    it("a disabled head loses head powers and cannot be the one who disables the remaining head", async () => {
      await setMemberDisabled(user("aHead"), admin, uid("aHead2"), true);
      await expect(invite("aHead2")).rejects.toThrow("только руководитель");
      expectDenied(await user("aHead2").rpc("set_member_disabled", { _user_id: uid("aHead"), _disabled: true }));
      expectDenied(await user("aHead2").rpc("set_member_disabled", { _user_id: uid("aHead2"), _disabled: false }));
      expect((await user("aHead2").from("account_links").select("id")).data).toEqual([]);
      expect((await user("aHead2").from("user_roles").update({ role: "head" }).eq("user_id", uid("aSpec")).select("user_id")).data ?? []).toEqual([]);
      expect(await disabledAt("aHead")).toBeNull();
    });
  });

  // Last: it changes the temporary portal admin's password and closes that account's sessions.
  describe("portal admin resets own password", () => {
    const ownLinks = async () =>
      (await admin.from("account_links").select("id, created_by, expires_at, used_at, revoked_at").eq("kind", "reset").eq("user_id", uid("aPortal")).order("created_at")).data ?? [];

    it("head, specialist and auditor cannot generate a portal admin's reset link", async () => {
      for (const key of ["aHead", "aSpec", "aAud", "bHead"]) {
        await expect(createOwnAdminResetLink(user(key), uid(key))).rejects.toThrow("Только для администратора портала");
        await expect(createOwnAdminResetLink(user(key), uid("aPortal"))).rejects.toThrow();
        await expect(createResetLink(user(key), uid("aPortal"))).rejects.toThrow();
      }
      expectDenied(await anon.rpc("create_account_link", { _kind: "reset", _token_hash: await hashToken(newToken()), _user_id: uid("aPortal") }));
      expect(await ownLinks()).toEqual([]);
    });

    it("the portal admin's link is for their own account and lives at most 24 hours", async () => {
      const before = Date.now();
      const { token } = await createOwnAdminResetLink(user("aPortal"), uid("aPortal"));
      const row = await linkRow(token);
      expect(row).toMatchObject({ kind: "reset", user_id: uid("aPortal"), created_by: uid("aPortal"), used_at: null, revoked_at: null });
      const ttl = new Date(row?.expires_at ?? 0).getTime() - before;
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(24 * 3600_000 + 60_000);
    });

    it("a new link revokes the unused earlier one; revoked and expired links are refused", async () => {
      const first = (await ownLinks())[0];
      const second = await createOwnAdminResetLink(user("aPortal"), uid("aPortal"));
      const rows = await ownLinks();
      expect(rows).toHaveLength(2);
      expect(rows.find((r) => r.id === first?.id)?.revoked_at).not.toBeNull();
      expect(rows.filter((r) => !r.revoked_at && !r.used_at)).toHaveLength(1);
      await admin.from("account_links").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("token_hash", await hashToken(second.token));
      expect(await readLink(admin, second.token)).toBeNull();
      expect(await completeReset(admin, { token: second.token, password: newPassword() }, client(ANON_KEY))).toEqual({ ok: false, error: "invalid_link" });
      expect(await canSignIn(emailOf("aPortal"), passwords["aPortal"] ?? "")).toBe(true);
    });

    it("the link works once, replaces the password and closes every earlier session", async () => {
      const other = client(ANON_KEY);
      expect((await other.auth.signInWithPassword({ email: emailOf("aPortal"), password: passwords["aPortal"] ?? "" })).error).toBeNull();
      const { token } = await createOwnAdminResetLink(user("aPortal"), uid("aPortal"));
      const next = newPassword();
      expect(await completeReset(admin, { token, password: next }, client(ANON_KEY))).toEqual({ ok: true, login: `${tag}-aportal`, sessionsEnded: true });
      expect(await canSignIn(emailOf("aPortal"), passwords["aPortal"] ?? "")).toBe(false);
      // The earlier sessions still hold unexpired access tokens: the database must refuse them at once.
      for (const stale of [user("aPortal"), other]) {
        expect((await stale.rpc("is_portal_admin", { _user_id: uid("aPortal") })).data).toBe(false);
        expect((await stale.from("lab_data").select("lab_id")).data).toEqual([]);
        await expect(createOwnAdminResetLink(stale, uid("aPortal"))).rejects.toThrow();
        await expect(createResetLink(stale, uid("aPortal"))).rejects.toThrow();
        await expect(createResetLink(stale, uid("bSpec"))).rejects.toThrow();
      }
      expect((await admin.from("account_links").select("id").eq("user_id", uid("aPortal")).is("used_at", null).is("revoked_at", null)).data).toEqual([]);
      const live = client(ANON_KEY);
      expect((await live.auth.signInWithPassword({ email: emailOf("aPortal"), password: next })).error).toBeNull();
      expect((await live.rpc("is_portal_admin", { _user_id: uid("aPortal") })).data).toBe(true);
      expect((await live.from("lab_data").select("lab_id")).data).toHaveLength(1);
      expect((await user("aPortal").auth.refreshSession()).error).not.toBeNull();
      expect((await other.auth.refreshSession()).error).not.toBeNull();
      expect(await completeReset(admin, { token, password: newPassword() }, client(ANON_KEY))).toEqual({ ok: false, error: "invalid_link" });
      expect(await readLink(admin, token)).toBeNull();
      expect(await canSignIn(emailOf("aPortal"), next)).toBe(true);
    });
  });
});
