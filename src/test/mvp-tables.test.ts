/**
 * P0 "MVP data row by row": equipment, calibrations, personnel, certificates, tests, protocols, reminders, audit_log.
 * Two temporary labs (A, B) with head / specialist / auditor accounts, checked through the real Data API
 * as signed-in users and as anon. Everything created here is removed afterwards.
 *
 *   RUN_LAB_ISOLATION_TESTS=1 bunx vitest run src/test/mvp-tables.test.ts
 *
 * Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the environment.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_ = process.env["SUPABASE_URL"] ?? "";
const ANON_KEY = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
const SERVICE_KEY = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
const enabled = process.env["RUN_LAB_ISOLATION_TESTS"] === "1" && !!URL_ && !!ANON_KEY && !!SERVICE_KEY;

type Db = SupabaseClient;
type Role = "head" | "specialist" | "auditor";
type Res = { data: unknown; error: { code?: string; message: string } | null };
type Row = Record<string, any>;

const DENIED = "42501";
const CHECK = "23514";
const FK = "23503";
const NOT_NULL = "23502";
const UNIQUE = "23505";
const ROW_TABLES = ["equipment", "calibrations", "personnel", "certificates", "tests", "protocols", "reminders"] as const;
/** Tables staff write directly; reminders are written only by database functions. */
const WRITE_TABLES = ["equipment", "calibrations", "personnel", "certificates", "tests", "protocols"] as const;
const ALL_TABLES = [...ROW_TABLES, "audit_log"] as const;

function client(key: string): Db {
  const isNewKey = key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");
  return createClient(URL_, key, {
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

function rows(res: Res): Row[] {
  expect(res.error).toBeNull();
  return (res.data as Row[] | null) ?? [];
}
function one(res: Res): Row {
  const r = rows(res);
  expect(r).toHaveLength(1);
  return r[0]!;
}
function expectCode(res: Res, code: string) {
  expect(res.error).not.toBeNull();
  expect(res.error?.code).toBe(code);
}

describe.skipIf(!enabled)("P0: MVP row tables", () => {
  const tag = `p0mvp${Date.now().toString(36)}`;
  let admin: Db;
  let anon: Db;
  const userIds: string[] = [];
  const ids: Record<string, string> = {};
  const as: Record<string, Db> = {};
  const lab: Record<"A" | "B", string> = { A: "", B: "" };
  /** Seed rows of each lab: seed[lab][table] = id. */
  const seed: Record<"A" | "B", Record<string, string>> = { A: {}, B: {} };

  async function makeUser(key: string, labId: string, role: Role) {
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
    const r = await admin.from("user_roles").insert({ user_id: id, lab_id: labId, role });
    if (r.error) throw new Error(`role ${key}: ${r.error.message}`);
    const c = client(ANON_KEY);
    const s = await c.auth.signInWithPassword({ email, password });
    if (s.error) throw new Error(`signIn ${key}: ${s.error.message}`);
    as[key] = c;
  }
  const user = (key: string): Db => as[key]!;
  const uid = (key: string): string => ids[key]!;

  async function ins(who: string, table: string, row: Row): Promise<Row> {
    const res = await user(who).from(table).insert(row).select().single();
    if (res.error) throw new Error(`${who} insert ${table}: ${res.error.message}`);
    return res.data as Row;
  }

  /** One row in every table of a lab, written by that lab's head through the API. */
  async function seedLab(l: "A" | "B", who: string) {
    const lab_id = lab[l];
    const eq = await ins(who, "equipment", { lab_id, name: `Illuminator ${l}`, method: "RT", serial_number: `SN-${l}` });
    const cal = await ins(who, "calibrations", { lab_id, equipment_id: eq["id"], calibrated_on: "2026-01-10", next_due_on: "2027-01-10", organization: "Cal Lab", certificate_number: `C-${l}` });
    const cal2 = await ins(who, "calibrations", { lab_id, equipment_id: eq["id"], calibrated_on: "2025-01-10", next_due_on: "2026-01-09" });
    const per = await ins(who, "personnel", { lab_id, full_name: `Inspector ${l}`, position: "NDT technician" });
    const cert = await ins(who, "certificates", { lab_id, personnel_id: per["id"], method: "VT", level: 2, sector: "Welds", certificate_number: `EN-${l}`, issued_on: "2025-03-01", expires_on: "2030-03-01", certification_body: "Cert Body" });
    const test = await ins(who, "tests", { lab_id, method: "VT", object: `Weld ${l}`, tested_on: "2026-05-05", personnel_id: per["id"], equipment_id: eq["id"], result: "accept" });
    const prot = await ins(who, "protocols", { lab_id, test_id: test["id"], protocol_number: `SEED-${l}`, content: { note: l } });
    const made = await admin.from("reminders").insert({ lab_id, kind: "calibration", calibration_id: cal["id"], remind_on: "2026-12-10" }).select().single();
    if (made.error) throw new Error(`reminder: ${made.error.message}`);
    const rem = made.data as Row;
    seed[l] = { equipment: eq["id"], calibrations: cal["id"], personnel: per["id"], certificates: cert["id"], tests: test["id"], protocols: prot["id"], reminders: rem["id"], calibration_free: cal2["id"] };
  }

  /** A valid row for each table that points only at rows of `target`'s lab. */
  function validRow(table: string, target: "A" | "B"): Row {
    const lab_id = lab[target];
    const s = seed[target];
    switch (table) {
      case "equipment": return { lab_id, name: "Intruder" };
      case "calibrations": return { lab_id, equipment_id: s["equipment"], calibrated_on: "2026-02-01" };
      case "personnel": return { lab_id, full_name: "Intruder" };
      case "certificates": return { lab_id, personnel_id: s["personnel"], method: "RT", level: 1, certificate_number: "X-1", issued_on: "2026-01-01", expires_on: "2027-01-01" };
      case "tests": return { lab_id, method: "VT", object: "Intruder", tested_on: "2026-06-01", personnel_id: s["personnel"], equipment_id: s["equipment"] };
      case "protocols": return { lab_id, test_id: s["tests"], protocol_number: `INTRUDER-${crypto.randomUUID()}` };
      default: return { lab_id, kind: "certificate", certificate_id: s["certificates"], remind_on: "2026-11-01" };
    }
  }

  beforeAll(async () => {
    admin = client(SERVICE_KEY);
    anon = client(ANON_KEY);
    const labs = await admin.from("labs").insert([
      { org_name: `MVP test A ${tag}`, lab_name: `Lab A ${tag}`, head_name: "Test A" },
      { org_name: `MVP test B ${tag}`, lab_name: `Lab B ${tag}`, head_name: "Test B" },
    ]).select("id, lab_name");
    if (labs.error) throw new Error(`labs: ${labs.error.message}`);
    lab.A = (labs.data as Row[]).find((l) => l["lab_name"].startsWith("Lab A"))?.["id"] ?? "";
    lab.B = (labs.data as Row[]).find((l) => l["lab_name"].startsWith("Lab B"))?.["id"] ?? "";
    if (!lab.A || !lab.B) throw new Error("labs not created");
    await makeUser("aHead", lab.A, "head");
    await makeUser("aSpec", lab.A, "specialist");
    await makeUser("aAud", lab.A, "auditor");
    await makeUser("bHead", lab.B, "head");
    await makeUser("bSpec", lab.B, "specialist");
    await seedLab("A", "aHead");
    await seedLab("B", "bHead");
  }, 180_000);

  afterAll(async () => {
    const labIds = [lab.A, lab.B].filter(Boolean);
    const errors: string[] = [];
    const must = (what: string, res: { error: { message: string } | null }) => { if (res.error) errors.push(`${what}: ${res.error.message}`); };
    if (userIds.length) {
      must("roles", await admin.from("user_roles").delete().in("user_id", userIds));
      must("profiles", await admin.from("profiles").delete().in("id", userIds));
    }
    if (labIds.length) {
      must("lab_data", await admin.from("lab_data").delete().in("lab_id", labIds));
      must("labs", await admin.from("labs").delete().in("id", labIds));
    }
    for (const id of userIds) must("auth user", await admin.auth.admin.deleteUser(id));
    if (labIds.length) {
      for (const t of ALL_TABLES) {
        const left = await admin.from(t).select("id", { count: "exact", head: true }).in("lab_id", labIds);
        if (left.error || left.count) errors.push(`${t}: ${left.error?.message ?? `${left.count} rows left`}`);
      }
    }
    if (errors.length) throw new Error(`cleanup failed: ${errors.join("; ")}`);
  }, 180_000);

  describe.each(["aHead", "aSpec", "aAud"])("%s reads only lab A", (who) => {
    it.each(ALL_TABLES)("%s: own lab rows only", async (t) => {
      const all = rows(await user(who).from(t).select("lab_id"));
      expect(all.length).toBeGreaterThan(0);
      expect(new Set(all.map((r) => r["lab_id"]))).toEqual(new Set([lab.A]));
      expect(rows(await user(who).from(t).select("lab_id").eq("lab_id", lab.B))).toEqual([]);
    });
  });

  describe.each(["aHead", "aSpec"])("%s cannot write into lab B", (who) => {
    it.each(WRITE_TABLES)("%s: insert and update refused, lab B row untouched", async (t) => {
      const before = one(await admin.from(t).select("*").eq("id", seed.B[t]!));
      expectCode(await user(who).from(t).insert(validRow(t, "B")), DENIED);
      expect(rows(await user(who).from(t).update({ deleted_at: new Date().toISOString() }).eq("id", seed.B[t]!).select("id"))).toEqual([]);
      expect(one(await admin.from(t).select("*").eq("id", seed.B[t]!))).toEqual(before);
    });
    it.each(WRITE_TABLES)("%s: own row cannot be moved to lab B", async (t) => {
      const res = await user(who).from(t).update({ lab_id: lab.B }).eq("id", seed.A[t]!).select("id");
      expect(res.error).not.toBeNull();
      expect(one(await admin.from(t).select("lab_id").eq("id", seed.A[t]!))["lab_id"]).toBe(lab.A);
    });
  });

  describe("auditor does not write", () => {
    it.each(WRITE_TABLES)("%s: insert and update refused in own lab", async (t) => {
      const before = one(await admin.from(t).select("*").eq("id", seed.A[t]!));
      expectCode(await user("aAud").from(t).insert(validRow(t, "A")), DENIED);
      expect(rows(await user("aAud").from(t).update({ deleted_at: new Date().toISOString() }).eq("id", seed.A[t]!).select("id"))).toEqual([]);
      expect(one(await admin.from(t).select("*").eq("id", seed.A[t]!))).toEqual(before);
    });
  });

  it.each(["aHead", "aSpec", "aAud", "bHead"])("%s cannot create or change reminders directly", async (who) => {
    const before = one(await admin.from("reminders").select("*").eq("id", seed.A["reminders"]!));
    expectCode(await user(who).from("reminders").insert({ lab_id: lab.A, kind: "certificate", certificate_id: seed.A["certificates"], remind_on: "2026-11-01" }), DENIED);
    expectCode(await user(who).from("reminders").update({ status: "dismissed", read_by: uid(who), responsible_user_id: uid(who) }).eq("id", seed.A["reminders"]!), DENIED);
    expectCode(await user(who).from("reminders").update({ deleted_at: new Date().toISOString() }).eq("id", seed.A["reminders"]!), DENIED);
    expect(one(await admin.from("reminders").select("*").eq("id", seed.A["reminders"]!))).toEqual(before);
  });

  describe("anon and hard delete", () => {
    it.each(ALL_TABLES)("anon cannot read or write %s", async (t) => {
      expectCode(await anon.from(t).select("id"), DENIED);
      expectCode(await anon.from(t).insert(t === "audit_log" ? { lab_id: lab.A, action: "create", entity_type: "x", entity_id: crypto.randomUUID() } : validRow(t, "A")), DENIED);
    });
    it.each(ALL_TABLES)("head cannot hard-delete from %s", async (t) => {
      expectCode(await user("aHead").from(t).delete().eq("lab_id", lab.A), DENIED);
    });
  });

  describe("validation by the database", () => {
    const bad: [string, string, () => Row, string][] = [
      ["certificate expiring before issue", "certificates", () => ({ ...validRow("certificates", "A"), issued_on: "2026-05-01", expires_on: "2026-04-30" }), CHECK],
      ["calibration due before its date", "calibrations", () => ({ ...validRow("calibrations", "A"), next_due_on: "2026-01-31" }), CHECK],
      ["test of a method other than VT/RT", "tests", () => ({ ...validRow("tests", "A"), method: "UT" }), CHECK],
      ["certificate of an unknown method", "certificates", () => ({ ...validRow("certificates", "A"), method: "ET" }), CHECK],
      ["certificate of level 4", "certificates", () => ({ ...validRow("certificates", "A"), level: 4 }), CHECK],
      ["equipment of an unknown status", "equipment", () => ({ lab_id: lab.A, name: "X", status: "lost" }), CHECK],
      ["test with an unknown result", "tests", () => ({ ...validRow("tests", "A"), result: "maybe" }), CHECK],
      ["test approved directly instead of through its protocol", "tests", () => ({ ...validRow("tests", "A"), status: "approved", result: "accept" }), DENIED],
      ["equipment without a name", "equipment", () => ({ lab_id: lab.A }), NOT_NULL],
      ["equipment with a blank name", "equipment", () => ({ lab_id: lab.A, name: "  " }), CHECK],
      ["certificate without an expiry date", "certificates", () => { const r = validRow("certificates", "A"); delete r["expires_on"]; return r; }, NOT_NULL],
      ["test without a date", "tests", () => { const r = validRow("tests", "A"); delete r["tested_on"]; return r; }, NOT_NULL],
      ["reminder whose target does not match its kind", "reminders", () => ({ lab_id: lab.A, kind: "calibration", certificate_id: seed.A["certificates"], remind_on: "2026-11-01" }), CHECK],
      ["protocol with an unknown status", "protocols", () => ({ ...validRow("protocols", "A"), status: "final" }), CHECK],
    ];
    it.each(bad)("refuses %s", async (_n, table, row, code) => {
      expectCode(await (table === "reminders" ? admin : user("aHead")).from(table).insert(row()), code);
    });
    it("accepts valid dates (control)", async () => {
      const r = await ins("aSpec", "certificates", { ...validRow("certificates", "A"), issued_on: "2026-05-01", expires_on: "2026-05-01" });
      expect(r["lab_id"]).toBe(lab.A);
    });
  });

  describe("links to another lab's records are refused", () => {
    const cross: [string, string, () => Row][] = [
      ["calibration of lab B equipment", "calibrations", () => ({ ...validRow("calibrations", "A"), equipment_id: seed.B["equipment"] })],
      ["certificate of lab B personnel", "certificates", () => ({ ...validRow("certificates", "A"), personnel_id: seed.B["personnel"] })],
      ["test by lab B personnel", "tests", () => ({ ...validRow("tests", "A"), personnel_id: seed.B["personnel"] })],
      ["test with lab B equipment", "tests", () => ({ ...validRow("tests", "A"), equipment_id: seed.B["equipment"] })],
      ["protocol of a lab B test", "protocols", () => ({ ...validRow("protocols", "A"), test_id: seed.B["tests"] })],
      ["reminder for a lab B calibration", "reminders", () => ({ lab_id: lab.A, kind: "calibration", calibration_id: seed.B["calibration_free"], remind_on: "2026-11-01" })],
      ["reminder for a lab B certificate", "reminders", () => ({ lab_id: lab.A, kind: "certificate", certificate_id: seed.B["certificates"], remind_on: "2026-11-01" })],
      ["personnel linked to a lab B account", "personnel", () => ({ lab_id: lab.A, full_name: "X", user_id: uid("bSpec") })],
    ];
    it.each(cross)("%s", async (_n, table, row) => {
      expectCode(await (table === "reminders" ? admin : user("aHead")).from(table).insert(row()), FK);
    });
    it("an existing test cannot be re-pointed at lab B equipment", async () => {
      expectCode(await user("aHead").from("tests").update({ equipment_id: seed.B["equipment"] }).eq("id", seed.A["tests"]!), FK);
    });
    it("personnel can be linked to an account of the same lab (control)", async () => {
      const r = await ins("aSpec", "personnel", { lab_id: lab.A, full_name: "Linked", user_id: uid("aSpec") });
      expect(r["user_id"]).toBe(uid("aSpec"));
    });
  });

  it("author and time are set by the database, not by the client", async () => {
    const r = await ins("aSpec", "equipment", { lab_id: lab.A, name: "Stamped", created_by: uid("bHead"), updated_by: uid("bHead"), created_at: "2001-01-01T00:00:00Z" });
    expect(r["created_by"]).toBe(uid("aSpec"));
    expect(r["updated_by"]).toBe(uid("aSpec"));
    expect(new Date(r["created_at"]).getFullYear()).toBeGreaterThan(2020);
    const u = one(await user("aHead").from("equipment").update({ name: "Stamped 2", created_by: uid("bHead"), created_at: "2001-01-01T00:00:00Z" }).eq("id", r["id"]).select());
    expect(u["created_by"]).toBe(uid("aSpec"));
    expect(u["created_at"]).toBe(r["created_at"]);
    expect(u["updated_by"]).toBe(uid("aHead"));
    expect(new Date(u["updated_at"]).getTime()).toBeGreaterThan(new Date(r["updated_at"]).getTime());
  });

  describe("protocols: approval, immutability, versions, numbers", () => {
    const num = `PR-${tag}`;
    let v1: Row;
    let v2: Row;
    const prot = (id: string) => admin.from("protocols").select("*").eq("id", id);

    it("a draft is editable and approval records who and when", async () => {
      v1 = await ins("aSpec", "protocols", { lab_id: lab.A, test_id: seed.A["tests"], protocol_number: num, content: { text: "v1" }, approved_by: uid("bHead"), approved_at: "2001-01-01T00:00:00Z" });
      expect(v1["status"]).toBe("draft");
      expect(v1["approved_by"]).toBeNull();
      expect(v1["approved_at"]).toBeNull();
      one(await user("aSpec").from("protocols").update({ content: { text: "v1 edited" } }).eq("id", v1["id"]).select("id"));
      const a = one(await user("aHead").from("protocols").update({ status: "approved", approved_by: uid("bHead") }).eq("id", v1["id"]).select());
      expect(a["status"]).toBe("approved");
      expect(a["approved_by"]).toBe(uid("aHead"));
      expect(Math.abs(Date.now() - new Date(a["approved_at"]).getTime())).toBeLessThan(120_000);
      v1 = a;
    });

    it.each(["aHead", "aSpec"])("%s cannot change, soft-delete, delete or supersede the approved protocol", async (who) => {
      expectCode(await user(who).from("protocols").update({ content: { text: "tampered" } }).eq("id", v1["id"]), DENIED);
      expectCode(await user(who).from("protocols").update({ status: "draft" }).eq("id", v1["id"]), DENIED);
      expectCode(await user(who).from("protocols").update({ deleted_at: new Date().toISOString() }).eq("id", v1["id"]), DENIED);
      expectCode(await user(who).from("protocols").update({ status: "superseded" }).eq("id", v1["id"]), DENIED);
      expectCode(await user(who).from("protocols").update({ protocol_number: `${num}-x` }).eq("id", v1["id"]), DENIED);
      expectCode(await user(who).from("protocols").delete().eq("id", v1["id"]), DENIED);
      expect(one(await prot(v1["id"]))).toEqual(v1);
    });

    it("server code with full rights cannot change or delete it either", async () => {
      expectCode(await admin.from("protocols").update({ content: { text: "tampered" } }).eq("id", v1["id"]), DENIED);
      expectCode(await admin.from("protocols").delete().eq("id", v1["id"]), DENIED);
      expect(one(await prot(v1["id"]))).toEqual(v1);
    });

    it("the protocol number is unique inside the lab, free in another lab", async () => {
      expectCode(await user("aHead").from("protocols").insert({ lab_id: lab.A, test_id: seed.A["tests"], protocol_number: num }), UNIQUE);
      const other = await ins("aHead", "tests", validRow("tests", "A"));
      expectCode(await user("aSpec").from("protocols").insert({ lab_id: lab.A, test_id: other["id"], protocol_number: num }), UNIQUE);
      const b = await ins("bHead", "protocols", { lab_id: lab.B, test_id: seed.B["tests"], protocol_number: num });
      expect(b["version"]).toBe(1);
    });

    it("a correction needs a reason, the previous version, the same number and the next version number", async () => {
      const base = { lab_id: lab.A, test_id: seed.A["tests"], protocol_number: num, version: 2, previous_version_id: v1["id"], content: { text: "v2" } };
      expectCode(await user("aHead").from("protocols").insert(base), CHECK);
      expectCode(await user("aHead").from("protocols").insert({ ...base, correction_reason: "   " }), CHECK);
      expectCode(await user("aHead").from("protocols").insert({ ...base, correction_reason: "Typo", previous_version_id: null }), CHECK);
      expectCode(await user("aHead").from("protocols").insert({ ...base, correction_reason: "Typo", protocol_number: `${num}-other` }), CHECK);
      expectCode(await user("aHead").from("protocols").insert({ ...base, correction_reason: "Typo", version: 3 }), CHECK);
      expectCode(await user("aHead").from("protocols").insert({ ...base, correction_reason: "Typo", previous_version_id: seed.A["protocols"] }), CHECK);
      expectCode(await user("aHead").from("protocols").insert({ ...base, correction_reason: "Typo", lab_id: lab.A, previous_version_id: seed.B["protocols"] }), FK);
      expectCode(await user("aHead").from("protocols").insert({ ...base, correction_reason: "Typo", status: "superseded" }), DENIED);
    });

    it("a new version with a reason is created; the old one is kept and marked superseded on approval", async () => {
      v2 = await ins("aSpec", "protocols", { lab_id: lab.A, test_id: seed.A["tests"], protocol_number: num, version: 2, previous_version_id: v1["id"], correction_reason: "Wrong weld number", content: { text: "v2" } });
      expect(v2["status"]).toBe("draft");
      expect(one(await prot(v1["id"]))["status"]).toBe("approved");
      expectCode(await user("aHead").from("protocols").insert({ lab_id: lab.A, test_id: seed.A["tests"], protocol_number: num, version: 2, previous_version_id: v1["id"], correction_reason: "Second chain" }), UNIQUE);
      expectCode(await user("aHead").from("protocols").update({ previous_version_id: seed.A["protocols"] }).eq("id", v2["id"]), DENIED);
      v2 = one(await user("aHead").from("protocols").update({ status: "approved" }).eq("id", v2["id"]).select());
      expect(v2["status"]).toBe("approved");
      const old = one(await prot(v1["id"]));
      expect(old["status"]).toBe("superseded");
      expect({ ...old, status: v1["status"], updated_at: v1["updated_at"], updated_by: v1["updated_by"] }).toEqual(v1);
      const chain = rows(await user("aAud").from("protocols").select("version, status, correction_reason").eq("protocol_number", num).order("version"));
      expect(chain).toEqual([
        { version: 1, status: "superseded", correction_reason: null },
        { version: 2, status: "approved", correction_reason: "Wrong weld number" },
      ]);
    });

    it("a superseded protocol is frozen and cannot be corrected again; only the current one can", async () => {
      expectCode(await user("aHead").from("protocols").update({ content: { text: "x" } }).eq("id", v1["id"]), DENIED);
      expectCode(await user("aHead").from("protocols").update({ status: "approved" }).eq("id", v1["id"]), DENIED);
      expectCode(await admin.from("protocols").update({ status: "approved" }).eq("id", v1["id"]), DENIED);
      expectCode(await user("aHead").from("protocols").insert({ lab_id: lab.A, test_id: seed.A["tests"], protocol_number: num, version: 2, previous_version_id: v1["id"], correction_reason: "Again" }), CHECK);
      const v3 = await ins("aHead", "protocols", { lab_id: lab.A, test_id: seed.A["tests"], protocol_number: num, version: 3, previous_version_id: v2["id"], correction_reason: "Third", status: "approved" });
      expect(v3["approved_by"]).toBe(uid("aHead"));
      expect(one(await prot(v2["id"]))["status"]).toBe("superseded");
    });
  });

  describe("audit log", () => {
    const log = (entity: string, id: string) => admin.from("audit_log").select("*").eq("entity_type", entity).eq("entity_id", id).order("created_at");

    it("records create, update, soft delete and restore with author and time", async () => {
      const t0 = Date.now() - 120_000;
      const eq = await ins("aSpec", "equipment", { lab_id: lab.A, name: "Audited" });
      one(await user("aHead").from("equipment").update({ name: "Audited 2", status: "in_calibration" }).eq("id", eq["id"]).select("id"));
      one(await user("aSpec").from("equipment").update({ deleted_at: new Date().toISOString() }).eq("id", eq["id"]).select("id"));
      one(await user("aHead").from("equipment").update({ deleted_at: null }).eq("id", eq["id"]).select("id"));
      const l = rows(await log("equipment", eq["id"]));
      expect(l.map((r) => [r["action"], r["actor_id"]])).toEqual([
        ["create", uid("aSpec")], ["update", uid("aHead")], ["delete", uid("aSpec")], ["restore", uid("aHead")],
      ]);
      expect(l[0]!["new_values"]["name"]).toBe("Audited");
      expect(l[1]!["old_values"]).toEqual({ name: "Audited", status: "in_service" });
      expect(l[1]!["new_values"]).toEqual({ name: "Audited 2", status: "in_calibration" });
      for (const r of l) {
        expect(r["lab_id"]).toBe(lab.A);
        expect(new Date(r["created_at"]).getTime()).toBeGreaterThan(t0);
      }
    });

    it("records approval and superseding of a protocol", async () => {
      const p = await ins("aSpec", "protocols", { lab_id: lab.A, test_id: seed.A["tests"], protocol_number: `AUD-${tag}` });
      one(await user("aHead").from("protocols").update({ status: "approved" }).eq("id", p["id"]).select("id"));
      await ins("aHead", "protocols", { lab_id: lab.A, test_id: seed.A["tests"], protocol_number: `AUD-${tag}`, version: 2, previous_version_id: p["id"], correction_reason: "Fix", status: "approved" });
      const l = rows(await log("protocols", p["id"]));
      expect(l.map((r) => [r["action"], r["actor_id"]])).toEqual([["create", uid("aSpec")], ["approve", uid("aHead")], ["supersede", uid("aHead")]]);
    });

    it.each(ROW_TABLES)("every table writes to it: %s", async (t) => {
      const l = rows(await log(t, seed.A[t]!));
      expect(l[0]?.["action"]).toBe("create");
      expect(l[0]?.["actor_id"]).toBe(t === "reminders" ? null : uid("aHead"));
    });

    it("is readable by own lab only and cannot be written, edited or deleted from the app", async () => {
      expect(rows(await user("aAud").from("audit_log").select("id").eq("lab_id", lab.A)).length).toBeGreaterThan(0);
      expect(rows(await user("bHead").from("audit_log").select("id").eq("lab_id", lab.A))).toEqual([]);
      for (const who of ["aHead", "aSpec", "aAud"]) {
        expectCode(await user(who).from("audit_log").insert({ lab_id: lab.A, action: "create", entity_type: "equipment", entity_id: crypto.randomUUID() }), DENIED);
        expectCode(await user(who).from("audit_log").update({ action: "export" }).eq("lab_id", lab.A), DENIED);
        expectCode(await user(who).from("audit_log").delete().eq("lab_id", lab.A), DENIED);
      }
    });

    it("cannot be edited or deleted even by server code with full rights", async () => {
      const before = rows(await admin.from("audit_log").select("id, action").eq("lab_id", lab.A).order("id"));
      expectCode(await admin.from("audit_log").update({ action: "export" }).eq("lab_id", lab.A), DENIED);
      expectCode(await admin.from("audit_log").delete().eq("lab_id", lab.A), DENIED);
      expect(rows(await admin.from("audit_log").select("id, action").eq("lab_id", lab.A).order("id"))).toEqual(before);
    });
  });

  describe("simultaneous editing", () => {
    it("two people editing different records at the same time lose nothing", async () => {
      const made = await Promise.all(Array.from({ length: 8 }, (_, i) => ins(i % 2 ? "aHead" : "aSpec", "equipment", { lab_id: lab.A, name: `Concurrent ${i}` })));
      const res = await Promise.all(made.map((r, i) =>
        user(i % 2 ? "aSpec" : "aHead").from("equipment").update({ serial_number: `S-${i}`, location: `Room ${i}` }).eq("id", r["id"]).select("id")));
      for (const r of res) one(r);
      const after = rows(await admin.from("equipment").select("id, name, serial_number, location, updated_by").in("id", made.map((r) => r["id"])));
      expect(after).toHaveLength(8);
      made.forEach((r, i) => {
        const a = after.find((x) => x["id"] === r["id"])!;
        expect([a["name"], a["serial_number"], a["location"], a["updated_by"]]).toEqual([`Concurrent ${i}`, `S-${i}`, `Room ${i}`, uid(i % 2 ? "aSpec" : "aHead")]);
      });
    });

    it("two people editing different fields of one record at the same time lose nothing", async () => {
      const r = await ins("aHead", "equipment", { lab_id: lab.A, name: "Shared" });
      const [a, b] = await Promise.all([
        user("aHead").from("equipment").update({ serial_number: "HEAD-1" }).eq("id", r["id"]).select("id"),
        user("aSpec").from("equipment").update({ location: "Bunker" }).eq("id", r["id"]).select("id"),
      ]);
      one(a); one(b);
      const after = one(await admin.from("equipment").select("name, serial_number, location").eq("id", r["id"]));
      expect(after).toEqual({ name: "Shared", serial_number: "HEAD-1", location: "Bunker" });
      expect(rows(await admin.from("audit_log").select("id").eq("entity_id", r["id"]).eq("action", "update"))).toHaveLength(2);
    });
  });

  describe("transfer of the old block data", () => {
    const eqItems = [
      { id: "e1", name: "UT flaw detector", model: "M1", method: "УЗК", serial: "S1", inv: "I1", location: "Lab", lastDate: "2026-02-01", nextDate: "2027-02-01", inService: true,
        history: [{ date: "2026-02-01", type: "Calibration", cert: "C1", org: "Org", result: "Годен" }, { date: "2026-03-01", type: "Sent", cert: "req", org: "Org", result: "В работе" }] },
      { id: "e2", name: "Gauge", method: "Образцы и калибры", inService: false, history: [] },
      { id: "", name: "No id" },
    ];
    const testItems = [
      { id: "t1", protocol: `LEG-1-${tag}`, method: "ВИК", object: "Pipe", date: "2026-04-01", status: "Утверждён", defects: [{ grade: "Недопустимый" }] },
      { id: "t2", protocol: `LEG-2-${tag}`, method: "РК", object: "Tank", date: "2026-04-02", status: "Черновик", defects: [] },
      { id: "t3", protocol: `LEG-3-${tag}`, method: "УЗК", object: "Beam", date: "2026-04-03", status: "Утверждён", defects: [] },
      { id: "t4", protocol: "", method: "ВИК", object: "Rail", date: "not a date", status: "Черновик" },
    ];

    it("only server code may run it", async () => {
      for (const who of ["aHead", "aSpec", "aAud"]) expectCode(await user(who).rpc("import_lab_data", { _lab_id: lab.A }), DENIED);
      expectCode(await anon.rpc("import_lab_data", { _lab_id: lab.A }), DENIED);
    });

    it("moves equipment, calibrations, VT/RT tests and protocols once, keeps the lab and the source", async () => {
      const src = await admin.from("lab_data").insert([
        { lab_id: lab.A, kind: "equipment", items: eqItems },
        { lab_id: lab.A, kind: "tests", items: testItems },
        { lab_id: lab.A, kind: "tasks", items: [{ id: 1, title: "x" }] },
      ]);
      expect(src.error).toBeNull();
      const first = await admin.rpc("import_lab_data", { _lab_id: lab.A });
      expect(first.error).toBeNull();
      expect(first.data).toEqual({ equipment: 2, calibrations: 1, tests: 2, protocols: 2, equipment_source: 3, tests_source: 4 });
      const again = await admin.rpc("import_lab_data", { _lab_id: lab.A });
      expect(again.data).toEqual({ equipment: 0, calibrations: 0, tests: 0, protocols: 0, equipment_source: 3, tests_source: 4 });

      const eq = rows(await user("aAud").from("equipment").select("id, lab_id, legacy_id, name, method, status, serial_number").not("legacy_id", "is", null).order("legacy_id"));
      expect(eq.map((r) => [r["lab_id"], r["legacy_id"], r["name"], r["method"], r["status"]])).toEqual([
        [lab.A, "e1", "UT flaw detector", "UT", "in_service"], [lab.A, "e2", "Gauge", null, "out_of_service"],
      ]);
      const cal = rows(await user("aAud").from("calibrations").select("equipment_id, calibrated_on, next_due_on, certificate_number, result").not("legacy_id", "is", null));
      expect(cal).toEqual([{ equipment_id: eq[0]!["id"], calibrated_on: "2026-02-01", next_due_on: "2027-02-01", certificate_number: "C1", result: "pass" }]);
      const tests = rows(await user("aAud").from("tests").select("legacy_id, method, object, tested_on, status, result").not("legacy_id", "is", null).order("legacy_id"));
      expect(tests).toEqual([
        { legacy_id: "t1", method: "VT", object: "Pipe", tested_on: "2026-04-01", status: "approved", result: "reject" },
        { legacy_id: "t2", method: "RT", object: "Tank", tested_on: "2026-04-02", status: "draft", result: null },
      ]);
      const prots = rows(await user("aAud").from("protocols").select("protocol_number, version, status").not("legacy_id", "is", null).order("protocol_number"));
      expect(prots).toEqual([
        { protocol_number: `LEG-1-${tag}`, version: 1, status: "approved" },
        { protocol_number: `LEG-2-${tag}`, version: 1, status: "draft" },
      ]);
      expect(rows(await admin.from("equipment").select("id").eq("lab_id", lab.B).not("legacy_id", "is", null))).toEqual([]);
      const kept = rows(await admin.from("lab_data").select("kind, items").eq("lab_id", lab.A).order("kind"));
      expect(kept).toEqual([{ kind: "equipment", items: eqItems }, { kind: "tasks", items: [{ id: 1, title: "x" }] }, { kind: "tests", items: testItems }]);
    });
  });
});
