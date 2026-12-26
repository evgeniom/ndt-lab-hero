/**
 * P0 lab isolation tests: two labs (A, B) with head / specialist / auditor accounts,
 * checked through the real Data API as signed-in users (auth.uid() from a real session) and as anon.
 *
 * They create temporary labs and accounts in the project's database and remove them afterwards,
 * so they run only on explicit request:
 *
 *   RUN_LAB_ISOLATION_TESTS=1 bunx vitest run src/test/lab-isolation.test.ts
 *
 * Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the environment.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const URL_ = process.env["SUPABASE_URL"] ?? "";
const ANON_KEY = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
const SERVICE_KEY = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
const enabled = process.env["RUN_LAB_ISOLATION_TESTS"] === "1" && !!URL_ && !!ANON_KEY && !!SERVICE_KEY;

type Db = SupabaseClient<Database>;
type Role = Database["public"]["Enums"]["app_role"];
type Result<T> = { data: T[] | null; error: { code?: string; message: string } | null };

const DEMO_LAB = "00000000-0000-0000-0000-000000000017";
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

/** Rows of a request that must succeed. */
function rows<T>(res: Result<T>): T[] {
  expect(res.error).toBeNull();
  return res.data ?? [];
}

/** A request the database must refuse outright. */
function expectDenied(res: { error: { code?: string; message: string } | null }) {
  expect(res.error).not.toBeNull();
  expect(res.error?.code).toBe(DENIED);
}

describe.skipIf(!enabled)("P0: isolation of two labs", () => {
  const tag = `p0iso${Date.now().toString(36)}`;
  let admin: Db;
  let anon: Db;
  const userIds: string[] = [];
  let labA = "";
  let labB = "";
  const ids: Record<string, string> = {};
  const as: Record<string, Db> = {};

  async function makeUser(key: string, labId: string | null, role: Role | null) {
    const login = `${tag}-${key.toLowerCase()}`;
    const email = `${login}@ndt-lab.local`;
    const password = `T!${crypto.randomUUID()}`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new Error(`createUser ${key}: ${error?.message ?? "no user"}`);
    const id = data.user.id;
    userIds.push(id);
    ids[key] = id;
    const p = await admin.from("profiles").insert({ id, login, name: `Test ${key}`, lab_id: labId });
    if (p.error) throw new Error(`profile ${key}: ${p.error.message}`);
    if (role && labId) {
      const r = await admin.from("user_roles").insert({ user_id: id, lab_id: labId, role });
      if (r.error) throw new Error(`role ${key}: ${r.error.message}`);
    }
    const c = client(ANON_KEY);
    const s = await c.auth.signInWithPassword({ email, password });
    if (s.error) throw new Error(`signIn ${key}: ${s.error.message}`);
    as[key] = c;
  }

  const user = (key: string): Db => {
    const c = as[key];
    if (!c) throw new Error(`no client for ${key}`);
    return c;
  };
  const uid = (key: string): string => {
    const id = ids[key];
    if (!id) throw new Error(`no id for ${key}`);
    return id;
  };

  beforeAll(async () => {
    admin = client(SERVICE_KEY);
    anon = client(ANON_KEY);
    const labs = await admin.from("labs").insert([
      { org_name: `Isolation test A ${tag}`, lab_name: `Lab A ${tag}`, head_name: "Test A" },
      { org_name: `Isolation test B ${tag}`, lab_name: `Lab B ${tag}`, head_name: "Test B" },
    ]).select("id, lab_name");
    if (labs.error) throw new Error(`labs: ${labs.error.message}`);
    labA = labs.data.find((l) => l.lab_name.startsWith("Lab A"))?.id ?? "";
    labB = labs.data.find((l) => l.lab_name.startsWith("Lab B"))?.id ?? "";
    if (!labA || !labB) throw new Error("labs not created");

    await makeUser("aHead", labA, "head");
    await makeUser("aSpec", labA, "specialist");
    await makeUser("aAud", labA, "auditor");
    await makeUser("bHead", labB, "head");
    await makeUser("bSpec", labB, "specialist");
    await makeUser("bNoRole", labB, null);
    await makeUser("orphan", null, null);

    const seed = await Promise.all([
      admin.from("lab_settings").insert([{ lab_id: labA, data: { labCode: "A" } }, { lab_id: labB, data: { labCode: "B" } }]),
      admin.from("lab_data").insert([
        { lab_id: labA, kind: "equipment", items: [{ id: "a" }] },
        { lab_id: labB, kind: "equipment", items: [{ id: "b" }] },
      ]),
    ]);
    for (const s of seed) if (s.error) throw new Error(`seed: ${s.error.message}`);
  }, 120_000);

  afterAll(async () => {
    const labIds = [labA, labB].filter(Boolean);
    if (userIds.length) {
      await admin.from("user_roles").delete().in("user_id", userIds);
      await admin.from("profiles").delete().in("id", userIds);
    }
    if (labIds.length) {
      await admin.from("lab_data").delete().in("lab_id", labIds);
      await admin.from("lab_settings").delete().in("lab_id", labIds);
      await admin.from("labs").delete().in("id", labIds);
    }
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  }, 120_000);

  const settingsOf = async (labId: string) =>
    (await admin.from("lab_settings").select("data").eq("lab_id", labId).single()).data?.data;
  const roleOf = async (userId: string) =>
    (await admin.from("user_roles").select("role, lab_id").eq("user_id", userId).maybeSingle()).data;

  describe.each(["aHead", "aSpec", "aAud"])("%s cannot read lab B", (who) => {
    it("lab_data: only own lab rows, none of lab B", async () => {
      const all = rows(await user(who).from("lab_data").select("lab_id"));
      expect(all.map((r) => r.lab_id)).toEqual([labA]);
      expect(rows(await user(who).from("lab_data").select("lab_id").eq("lab_id", labB))).toEqual([]);
    });
    it("lab_settings: only own lab row, none of lab B", async () => {
      const all = rows(await user(who).from("lab_settings").select("lab_id"));
      expect(all.map((r) => r.lab_id)).toEqual([labA]);
      expect(rows(await user(who).from("lab_settings").select("lab_id").eq("lab_id", labB))).toEqual([]);
    });
    it("profiles: no profile of lab B", async () => {
      const all = rows(await user(who).from("profiles").select("id, lab_id"));
      expect(all.length).toBeGreaterThan(0);
      expect(all.every((p) => p.lab_id === labA)).toBe(true);
      expect(rows(await user(who).from("profiles").select("id").eq("id", uid("bSpec")))).toEqual([]);
    });
    it("user_roles: no role of lab B", async () => {
      const all = rows(await user(who).from("user_roles").select("user_id, lab_id"));
      expect(all.length).toBeGreaterThan(0);
      expect(all.every((r) => r.lab_id === labA)).toBe(true);
      expect(rows(await user(who).from("user_roles").select("user_id").eq("user_id", uid("bSpec")))).toEqual([]);
    });
    it("labs: lab B is not visible", async () => {
      expect(rows(await user(who).from("labs").select("id")).map((l) => l.id)).toEqual([labA]);
    });
  });

  it("head A sees all profiles and roles of lab A; specialist sees only own", async () => {
    const aIds = [uid("aHead"), uid("aSpec"), uid("aAud")].sort();
    expect(rows(await user("aHead").from("profiles").select("id")).map((p) => p.id).sort()).toEqual(aIds);
    expect(rows(await user("aHead").from("user_roles").select("user_id")).map((r) => r.user_id).sort()).toEqual(aIds);
    expect(rows(await user("aSpec").from("profiles").select("id")).map((p) => p.id)).toEqual([uid("aSpec")]);
    expect(rows(await user("aSpec").from("user_roles").select("user_id")).map((r) => r.user_id)).toEqual([uid("aSpec")]);
  });

  describe.each(["aHead", "aSpec"])("%s cannot write lab_data of lab B", (who) => {
    it("update, upsert and insert are refused and lab B data is unchanged", async () => {
      expect(rows(await user(who).from("lab_data").update({ items: [{ id: "hacked" }] }).eq("lab_id", labB).select("lab_id"))).toEqual([]);
      expectDenied(await user(who).from("lab_data").upsert({ lab_id: labB, kind: "equipment", items: [{ id: "hacked" }] }));
      expectDenied(await user(who).from("lab_data").insert({ lab_id: labB, kind: "tests", items: [{ id: "hacked" }] }));
      expectDenied(await user(who).from("lab_data").delete().eq("lab_id", labB));
      const b = rows(await admin.from("lab_data").select("kind, items").eq("lab_id", labB));
      expect(b).toEqual([{ kind: "equipment", items: [{ id: "b" }] }]);
    });
  });

  it("specialist A can write lab_data of own lab (control)", async () => {
    const res = await user("aSpec").from("lab_data").update({ items: [{ id: "a2" }] }).eq("lab_id", labA).eq("kind", "equipment").select("lab_id");
    expect(rows(res)).toHaveLength(1);
  });

  it("head A cannot change, insert or delete settings of lab B", async () => {
    expect(rows(await user("aHead").from("lab_settings").update({ data: { labCode: "hacked" } }).eq("lab_id", labB).select("lab_id"))).toEqual([]);
    expectDenied(await user("aHead").from("lab_settings").upsert({ lab_id: labB, data: { labCode: "hacked" } }));
    expectDenied(await user("aHead").from("lab_settings").delete().eq("lab_id", labB));
    expect(await settingsOf(labB)).toEqual({ labCode: "B" });
  });

  describe.each(["aSpec", "aAud"])("%s and settings of own lab", (who) => {
    it("reads them", async () => {
      expect(rows(await user(who).from("lab_settings").select("lab_id, data").eq("lab_id", labA))).toEqual([{ lab_id: labA, data: { labCode: "A" } }]);
    });
    it("cannot change them", async () => {
      expect(rows(await user(who).from("lab_settings").update({ data: { labCode: "hacked" } }).eq("lab_id", labA).select("lab_id"))).toEqual([]);
      expectDenied(await user(who).from("lab_settings").upsert({ lab_id: labA, data: { labCode: "hacked" } }));
      expect(await settingsOf(labA)).toEqual({ labCode: "A" });
    });
  });

  it("head A can change settings of own lab (control)", async () => {
    const res = await user("aHead").from("lab_settings").update({ data: { labCode: "A", verifyWarnDays: 10 } }).eq("lab_id", labA).select("lab_id");
    expect(rows(res)).toHaveLength(1);
    expect(await settingsOf(labA)).toEqual({ labCode: "A", verifyWarnDays: 10 });
    await admin.from("lab_settings").update({ data: { labCode: "A" } }).eq("lab_id", labA);
  });

  it("head A cannot change, delete or assign roles of lab B users", async () => {
    const h = user("aHead");
    expect(rows(await h.from("user_roles").update({ role: "auditor" }).eq("user_id", uid("bSpec")).select("id"))).toEqual([]);
    expect(rows(await h.from("user_roles").delete().eq("user_id", uid("bSpec")).select("id"))).toEqual([]);
    expectDenied(await h.from("user_roles").insert({ user_id: uid("bNoRole"), lab_id: labB, role: "head" }));
    expectDenied(await h.from("user_roles").insert({ user_id: uid("bNoRole"), lab_id: labA, role: "head" }));
    expectDenied(await h.from("user_roles").update({ lab_id: labA }).eq("user_id", uid("bSpec")));
    expect(await roleOf(uid("bSpec"))).toEqual({ role: "specialist", lab_id: labB });
    expect(await roleOf(uid("bHead"))).toEqual({ role: "head", lab_id: labB });
    expect(await roleOf(uid("bNoRole"))).toBeNull();
  });

  it("specialist and auditor A cannot change any role, including their own", async () => {
    for (const who of ["aSpec", "aAud"]) {
      expect(rows(await user(who).from("user_roles").update({ role: "head" }).eq("user_id", uid(who)).select("id"))).toEqual([]);
      expect(rows(await user(who).from("user_roles").delete().eq("user_id", uid("aHead")).select("id"))).toEqual([]);
    }
    expect(await roleOf(uid("aSpec"))).toEqual({ role: "specialist", lab_id: labA });
    expect(await roleOf(uid("aAud"))).toEqual({ role: "auditor", lab_id: labA });
    expect(await roleOf(uid("aHead"))).toEqual({ role: "head", lab_id: labA });
  });

  describe.each(["aHead", "aSpec", "aAud"])("%s cannot move own profile to lab B", (who) => {
    it("direct update of profiles.lab_id is refused", async () => {
      expectDenied(await user(who).from("profiles").update({ lab_id: labB }).eq("id", uid(who)));
      expectDenied(await user(who).from("profiles").update({ lab_id: null }).eq("id", uid(who)));
      expectDenied(await user(who).rpc("transfer_user_lab", { _user_id: uid(who), _lab_id: labB }));
      const p = await admin.from("profiles").select("lab_id").eq("id", uid(who)).single();
      expect(p.data?.lab_id).toBe(labA);
    });
  });

  it("presence update of own profile still works and keeps the lab (control)", async () => {
    const res = await user("aSpec").from("profiles").update({ last_seen_at: new Date().toISOString() }).eq("id", uid("aSpec")).select("lab_id");
    expect(rows(res)).toEqual([{ lab_id: labA }]);
  });

  it("a profile without a lab does not get into the demo lab or any other", async () => {
    const o = user("orphan");
    const p = await admin.from("profiles").select("lab_id").eq("id", uid("orphan")).single();
    expect(p.data?.lab_id).toBeNull();
    expect(rows(await o.from("labs").select("id"))).toEqual([]);
    expect(rows(await o.from("lab_data").select("lab_id"))).toEqual([]);
    expect(rows(await o.from("lab_settings").select("lab_id"))).toEqual([]);
    expect(rows(await o.from("lab_settings").select("lab_id").eq("lab_id", DEMO_LAB))).toEqual([]);
    expect(rows(await o.from("user_roles").select("id"))).toEqual([]);
    expectDenied(await o.from("lab_data").insert({ lab_id: DEMO_LAB, kind: "tasks", items: [] }));
  });

  it("signed-in users cannot read app_settings or portal_admins", async () => {
    expectDenied(await user("aHead").from("app_settings").select("id"));
    expectDenied(await user("aHead").from("portal_admins").select("user_id"));
  });

  it("lab staff cannot read registration requests or write portal news", async () => {
    for (const who of ["aHead", "aSpec", "aAud"]) {
      expect(rows(await user(who).from("lab_requests").select("id"))).toEqual([]);
      expectDenied(await user(who).from("news_posts").insert({ title: `${tag}-hacked` }));
    }
    expect(rows(await admin.from("news_posts").select("id").eq("title", `${tag}-hacked`))).toEqual([]);
  });

  describe("anon", () => {
    it("reads news_posts", async () => {
      expect((await anon.from("news_posts").select("id").limit(1)).error).toBeNull();
    });
    it.each(["app_settings", "lab_data", "lab_requests", "lab_settings", "labs", "portal_admins", "profiles", "user_roles"] as const)(
      "cannot read %s",
      async (table) => {
        expectDenied(await anon.from(table).select("*").limit(1));
      },
    );
    it("cannot write news_posts, lab_data, lab_settings or user_roles", async () => {
      expectDenied(await anon.from("news_posts").insert({ title: "hacked" }));
      expectDenied(await anon.from("news_posts").delete().eq("title", `${tag}-no-such-post`));
      expectDenied(await anon.from("lab_data").insert({ lab_id: labB, kind: "tasks", items: [] }));
      expectDenied(await anon.from("lab_settings").update({ data: {} }).eq("lab_id", labB));
      expectDenied(await anon.from("user_roles").delete().eq("lab_id", labB));
    });
  });
});
