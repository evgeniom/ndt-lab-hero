/**
 * P1 "First pain and VT/RT journals": imports, blocking of expired equipment and certificates, head-only approval,
 * reminders with their journal, demo reset and the closed block storage. Real Data API, temporary labs and accounts,
 * everything removed afterwards.
 *
 *   RUN_LAB_ISOLATION_TESTS=1 bunx vitest run src/test/p1-journals.test.ts
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_ = process.env["SUPABASE_URL"] ?? "";
const ANON_KEY = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
const SERVICE_KEY = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
const enabled = process.env["RUN_LAB_ISOLATION_TESTS"] === "1" && !!URL_ && !!ANON_KEY && !!SERVICE_KEY;

type Db = SupabaseClient;
type Res = { data: unknown; error: { code?: string; message: string } | null };
type Row = Record<string, any>;
const DENIED = "42501", CHECK = "23514", NOT_NULL = "23502";
const TABLES = ["equipment", "calibrations", "personnel", "certificates", "tests", "protocols", "reminders", "audit_log"] as const;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function client(key: string): Db {
  const isNewKey = key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");
  return createClient(URL_, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (isNewKey && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    } },
  });
}
const rows = (res: Res): Row[] => { expect(res.error).toBeNull(); return (res.data as Row[] | null) ?? []; };
const expectCode = (res: Res, code: string) => { expect(res.error).not.toBeNull(); expect(res.error?.code).toBe(code); };

describe.skipIf(!enabled)("P1: deadlines, journals, reminders, demo", () => {
  const tag = `p1j${Date.now().toString(36)}`;
  let admin: Db;
  let anon: Db;
  const userIds: string[] = [];
  const ids: Record<string, string> = {};
  const as: Record<string, Db> = {};
  const lab = { A: "", B: "", D: "" };
  const user = (k: string): Db => as[k]!;
  const uid = (k: string): string => ids[k]!;
  const count = async (table: string, labId: string) => (await admin.from(table).select("id", { count: "exact", head: true }).eq("lab_id", labId)).count ?? -1;

  async function makeUser(key: string, labId: string, role: string) {
    const login = `${tag}-${key.toLowerCase()}`;
    const email = `${login}@ndt-lab.local`;
    const password = `T!${crypto.randomUUID()}`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new Error(`createUser ${key}: ${error?.message ?? "no user"}`);
    userIds.push(data.user.id);
    ids[key] = data.user.id;
    for (const r of [
      await admin.from("profiles").insert({ id: data.user.id, login, name: `Test ${key}`, lab_id: labId }),
      await admin.from("user_roles").insert({ user_id: data.user.id, lab_id: labId, role }),
    ]) if (r.error) throw new Error(`${key}: ${r.error.message}`);
    const c = client(ANON_KEY);
    const s = await c.auth.signInWithPassword({ email, password });
    if (s.error) throw new Error(`signIn ${key}: ${s.error.message}`);
    as[key] = c;
  }
  async function ins(who: string, table: string, row: Row): Promise<Row> {
    const res = await user(who).from(table).insert({ lab_id: lab.A, ...row }).select().single();
    if (res.error) throw new Error(`${who} insert ${table}: ${res.error.message}`);
    return res.data as Row;
  }
  /** Equipment with one calibration valid from `from` to `to` (days from today). */
  async function device(name: string, from: number | null, to = 0, extra: Row = {}) {
    const e = await ins("aHead", "equipment", { name, method: "VT", ...extra });
    const c = from === null ? null : await ins("aHead", "calibrations", { equipment_id: e["id"], calibrated_on: day(from), next_due_on: day(to) });
    return { id: e["id"] as string, cal: c?.["id"] as string | undefined };
  }
  /** Person with one certificate. */
  async function person(name: string, method: string | null, from = -100, to = 1000, extra: Row = {}) {
    const p = await ins("aHead", "personnel", { full_name: name, ...extra });
    const c = method ? await ins("aHead", "certificates", { personnel_id: p["id"], method, level: 2, certificate_number: `${name}-${method}`, issued_on: day(from), expires_on: day(to) }) : null;
    return { id: p["id"] as string, cert: c?.["id"] as string | undefined };
  }

  beforeAll(async () => {
    admin = client(SERVICE_KEY);
    anon = client(ANON_KEY);
    const labs = await admin.from("labs").insert([
      { org_name: `P1 test A ${tag}`, lab_name: `Lab A ${tag}`, head_name: "Test A", is_demo: false },
      { org_name: `P1 test B ${tag}`, lab_name: `Lab B ${tag}`, head_name: "Test B", is_demo: false },
      { org_name: `P1 test D ${tag}`, lab_name: `Lab D ${tag}`, head_name: "Test D", is_demo: true },
    ]).select("id, lab_name");
    if (labs.error) throw new Error(`labs: ${labs.error.message}`);
    for (const k of ["A", "B", "D"] as const) lab[k] = (labs.data as Row[]).find((l) => l["lab_name"].startsWith(`Lab ${k}`))?.["id"] ?? "";
    await makeUser("aHead", lab.A, "head");
    await makeUser("aSpec", lab.A, "specialist");
    await makeUser("aAud", lab.A, "auditor");
    await makeUser("bHead", lab.B, "head");
    await makeUser("dAdminHead", lab.D, "head");
    await makeUser("bAdminSpec", lab.B, "specialist");
    const pa = await admin.from("portal_admins").insert([{ user_id: ids["dAdminHead"] }, { user_id: ids["bAdminSpec"] }]);
    if (pa.error) throw new Error(`portal admins: ${pa.error.message}`);
  }, 180_000);

  afterAll(async () => {
    const labIds = Object.values(lab).filter(Boolean);
    const errors: string[] = [];
    const must = (what: string, res: { error: { message: string } | null }) => { if (res.error) errors.push(`${what}: ${res.error.message}`); };
    if (userIds.length) {
      must("portal admins", await admin.from("portal_admins").delete().in("user_id", userIds));
      must("roles", await admin.from("user_roles").delete().in("user_id", userIds));
      must("profiles", await admin.from("profiles").delete().in("id", userIds));
    }
    if (labIds.length) {
      must("lab_data", await admin.from("lab_data").delete().in("lab_id", labIds));
      must("lab_settings", await admin.from("lab_settings").delete().in("lab_id", labIds));
      must("labs", await admin.from("labs").delete().in("id", labIds));
      for (const t of TABLES) {
        const left = await admin.from(t).select("id", { count: "exact", head: true }).in("lab_id", labIds);
        if (left.error || left.count) errors.push(`${t}: ${left.error?.message ?? `${left.count} rows left`}`);
      }
    }
    for (const id of userIds) must("auth user", await admin.auth.admin.deleteUser(id));
    if (errors.length) throw new Error(`cleanup failed: ${errors.join("; ")}`);
  }, 180_000);

  describe("imports", () => {
    const eq = (n: number, extra: Row = {}) => ({ name: `Imported ${n}`, model: "M", equipment_type: "Gauge", method: "VT", serial_number: `IS-${n}`, inventory_number: `II-${n}`, status: "", location: "", calibrated_on: day(-10), next_due_on: day(355), calibration_organization: "Org", calibration_certificate: `C-${n}`, ...extra });

    it("equipment with calibrations is saved in one operation by a specialist, into the caller's lab only", async () => {
      const res = await user("aSpec").rpc("import_equipment", { _rows: [eq(1), eq(2), eq(3, { calibrated_on: "", next_due_on: "", method: "" })] });
      expect(res.error).toBeNull();
      expect(res.data).toBe(3);
      const saved = rows(await admin.from("equipment").select("id, lab_id, name, method, status, created_by").like("name", "Imported %").order("name"));
      expect(saved.map((r) => [r["lab_id"], r["name"], r["method"], r["status"], r["created_by"]])).toEqual([
        [lab.A, "Imported 1", "VT", "in_service", uid("aSpec")], [lab.A, "Imported 2", "VT", "in_service", uid("aSpec")], [lab.A, "Imported 3", null, "in_service", uid("aSpec")],
      ]);
      expect(rows(await admin.from("calibrations").select("id").in("equipment_id", saved.map((r) => r["id"])))).toHaveLength(2);
      expect(rows(await user("bHead").from("equipment").select("id").like("name", "Imported %"))).toEqual([]);
    });

    it("one bad row cancels the whole equipment import", async () => {
      const before = await count("equipment", lab.A);
      expectCode(await user("aHead").rpc("import_equipment", { _rows: [eq(10), eq(11, { next_due_on: day(-20) })] }), CHECK);
      expectCode(await user("aHead").rpc("import_equipment", { _rows: [eq(12), eq(13, { method: "XX" })] }), CHECK);
      expectCode(await user("aHead").rpc("import_equipment", { _rows: [eq(14), eq(15, { name: "" })] }), CHECK);
      expect(await count("equipment", lab.A)).toBe(before);
    });

    it("auditor and anon cannot import", async () => {
      expectCode(await user("aAud").rpc("import_equipment", { _rows: [eq(20)] }), DENIED);
      expectCode(await user("aAud").rpc("import_personnel", { _rows: [{ full_name: "X Y" }] }), DENIED);
      expectCode(await anon.rpc("import_equipment", { _rows: [eq(21)] }), DENIED);
      expectCode(await anon.rpc("import_personnel", { _rows: [{ full_name: "X Y" }] }), DENIED);
    });

    it("personnel with several certificates; a repeated name adds no second person; a bad row cancels everything", async () => {
      const c = (name: string, method: string, extra: Row = {}) => ({ full_name: name, position: "Tech", method, level: "2", sector: "Welds", certificate_number: `${name}-${method}`, issued_on: day(-100), expires_on: day(900), certification_body: "Body", ...extra });
      const res = await user("aSpec").rpc("import_personnel", { _rows: [c("Imp One", "VT"), c("imp one ", "RT"), { full_name: "Imp Two", position: "QM", method: "" }] });
      expect(res.error).toBeNull();
      expect(res.data).toEqual({ personnel: 2, certificates: 2 });
      const again = await user("aHead").rpc("import_personnel", { _rows: [c("Imp One", "MT")] });
      expect(again.data).toEqual({ personnel: 0, certificates: 1 });
      const one = rows(await admin.from("personnel").select("id").eq("lab_id", lab.A).eq("full_name", "Imp One"));
      expect(one).toHaveLength(1);
      expect(rows(await admin.from("certificates").select("method").eq("personnel_id", one[0]!["id"]).order("method")).map((r) => r["method"])).toEqual(["MT", "RT", "VT"]);
      const before = await count("personnel", lab.A);
      expectCode(await user("aHead").rpc("import_personnel", { _rows: [c("Imp Three", "VT"), c("Imp Four", "UT", { expires_on: day(-200) })] }), CHECK);
      expectCode(await user("aHead").rpc("import_personnel", { _rows: [c("Imp Five", "VT", { level: "7" })] }), CHECK);
      expect(await count("personnel", lab.A)).toBe(before);
    });
  });

  describe("tests: only valid equipment and performers", () => {
    let ok: { id: string }, expired: { id: string }, none: { id: string }, away: { id: string };
    let vt: { id: string }, vtExpired: { id: string }, rtOnly: { id: string };
    const test = (extra: Row) => ({ lab_id: lab.A, method: "VT", object: "Weld", tested_on: day(0), personnel_id: vt.id, equipment_id: ok.id, ...extra });

    beforeAll(async () => {
      ok = await device("Valid", -30, 300);
      expired = await device("Expired", -400, -5);
      none = await device("No calibration", null);
      away = await device("In calibration", -30, 300, { status: "in_calibration" });
      vt = await person("VT ok", "VT");
      vtExpired = await person("VT expired", "VT", -2000, -3);
      rtOnly = await person("RT only", "RT");
    }, 120_000);

    it("a test with valid equipment and a certified performer is saved (control)", async () => {
      for (const who of ["aHead", "aSpec"]) expect((await ins(who, "tests", test({})))["status"]).toBe("draft");
    });
    it("expired, missing or withdrawn calibration blocks the test", async () => {
      for (const id of [expired.id, none.id, away.id]) for (const who of ["aHead", "aSpec"]) {
        const res = await user(who).from("tests").insert(test({ equipment_id: id }));
        expectCode(res, CHECK);
      }
      expect((await user("aHead").from("tests").insert(test({ equipment_id: expired.id }))).error?.message).toContain("no valid calibration");
      expect((await user("aHead").from("tests").insert(test({ equipment_id: away.id }))).error?.message).toContain("not in service");
    });
    it("a test dated while the calibration was still valid is accepted, a later date is not", async () => {
      expect((await ins("aSpec", "tests", test({ equipment_id: expired.id, tested_on: day(-10) })))["equipment_id"]).toBe(expired.id);
      expectCode(await user("aSpec").from("tests").insert(test({ equipment_id: ok.id, tested_on: day(301) })), CHECK);
    });
    it("an expired certificate or a certificate of another method blocks the performer", async () => {
      for (const id of [vtExpired.id, rtOnly.id]) for (const who of ["aHead", "aSpec"]) expectCode(await user(who).from("tests").insert(test({ personnel_id: id })), CHECK);
      expect((await user("aHead").from("tests").insert(test({ personnel_id: vtExpired.id }))).error?.message).toContain("no valid certificate");
      expect((await ins("aSpec", "tests", test({ personnel_id: rtOnly.id, method: "RT" })))["method"]).toBe("RT");
    });
    it("performer and equipment are required", async () => {
      expectCode(await user("aHead").from("tests").insert(test({ personnel_id: null })), NOT_NULL);
      expectCode(await user("aHead").from("tests").insert(test({ equipment_id: null })), NOT_NULL);
    });
    it("an existing test cannot be switched to expired equipment or an uncertified performer", async () => {
      const t = await ins("aSpec", "tests", test({}));
      expectCode(await user("aSpec").from("tests").update({ equipment_id: expired.id }).eq("id", t["id"]), CHECK);
      expectCode(await user("aHead").from("tests").update({ personnel_id: vtExpired.id }).eq("id", t["id"]), CHECK);
      expectCode(await user("aHead").from("tests").update({ method: "RT" }).eq("id", t["id"]), CHECK);
      const kept = rows(await admin.from("tests").select("equipment_id, personnel_id, method").eq("id", t["id"]))[0]!;
      expect(kept).toEqual({ equipment_id: ok.id, personnel_id: vt.id, method: "VT" });
    });

    describe("protocol approval", () => {
      let t: Row, p: Row;
      it("specialist and auditor cannot approve, by update or by insert", async () => {
        t = await ins("aSpec", "tests", test({ result: null }));
        p = await ins("aSpec", "protocols", { test_id: t["id"], protocol_number: `P1-${tag}` });
        expectCode(await user("aSpec").from("protocols").update({ status: "approved" }).eq("id", p["id"]), DENIED);
        expect(rows(await user("aAud").from("protocols").update({ status: "approved" }).eq("id", p["id"]).select("id"))).toEqual([]);
        expectCode(await user("aSpec").from("protocols").insert({ lab_id: lab.A, test_id: t["id"], protocol_number: `P1x-${tag}`, status: "approved" }), DENIED);
        expectCode(await user("aSpec").from("tests").update({ status: "approved", result: "accept" }).eq("id", t["id"]), DENIED);
        expectCode(await user("aHead").from("tests").update({ status: "approved", result: "accept" }).eq("id", t["id"]), DENIED);
        expect(rows(await admin.from("protocols").select("status, approved_by").eq("id", p["id"]))[0]).toEqual({ status: "draft", approved_by: null });
      });
      it("the head cannot approve before the result is entered", async () => {
        expectCode(await user("aHead").from("protocols").update({ status: "approved" }).eq("id", p["id"]), CHECK);
      });
      it("the head approves: name and time are recorded, the test is approved and frozen", async () => {
        rows(await user("aSpec").from("tests").update({ result: "accept" }).eq("id", t["id"]).select("id"));
        const a = rows(await user("aHead").from("protocols").update({ status: "approved", approved_by_name: "Forged" }).eq("id", p["id"]).select())[0]!;
        expect([a["status"], a["approved_by"], a["approved_by_name"]]).toEqual(["approved", uid("aHead"), "Test aHead"]);
        expect(Math.abs(Date.now() - new Date(a["approved_at"]).getTime())).toBeLessThan(120_000);
        expect(rows(await admin.from("tests").select("status").eq("id", t["id"]))[0]!["status"]).toBe("approved");
        for (const who of ["aHead", "aSpec"]) {
          expectCode(await user(who).from("tests").update({ object: "Changed" }).eq("id", t["id"]), DENIED);
          expectCode(await user(who).from("tests").update({ deleted_at: new Date().toISOString() }).eq("id", t["id"]), DENIED);
        }
        expect(rows(await admin.from("tests").select("object, deleted_at").eq("id", t["id"]))[0]).toEqual({ object: "Weld", deleted_at: null });
      });
      it("a correction by a specialist stays a draft until the head approves it", async () => {
        const v2 = await ins("aSpec", "protocols", { test_id: t["id"], protocol_number: `P1-${tag}`, version: 2, previous_version_id: p["id"], correction_reason: "Typo" });
        expectCode(await user("aSpec").from("protocols").update({ status: "approved" }).eq("id", v2["id"]), DENIED);
        expect(rows(await admin.from("protocols").select("status").eq("id", p["id"]))[0]!["status"]).toBe("approved");
        rows(await user("aHead").from("protocols").update({ status: "approved" }).eq("id", v2["id"]).select("id"));
        expect(rows(await admin.from("protocols").select("version, status").eq("test_id", t["id"]).order("version"))).toEqual([{ version: 1, status: "superseded" }, { version: 2, status: "approved" }]);
      });
    });
  });

  describe("reminders and their journal", () => {
    let soon: { id: string; cal?: string | undefined }, late: { id: string; cal?: string | undefined };
    let cert40: { id: string; cert?: string | undefined };
    const journal = async () => rows(await admin.from("reminders").select("*").eq("lab_id", lab.A).order("due_on"));

    beforeAll(async () => {
      const must = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
      must(await admin.from("reminders").delete().eq("lab_id", lab.A));
      must(await admin.from("lab_settings").upsert({ lab_id: lab.A, data: { verifyWarnDays: 5, certWarnDays: 60 } }));
      const mine = await ins("aHead", "personnel", { full_name: "Responsible Spec", user_id: uid("aSpec") });
      soon = await device("Due in 10 days", -355, 10, { responsible_personnel_id: mine["id"] });
      late = await device("Overdue 3 days", -368, -3);
      await device("Far away", -10, 200);
      await device("Retired overdue", -500, -100, { status: "retired" });
      cert40 = await person("Cert in 40 days", "PT", -1000, 40);
      await person("Cert far", "MT", -10, 800);
    }, 120_000);

    it("are created from the lab's own warning days, once per deadline", async () => {
      const made = await user("aAud").rpc("refresh_reminders");
      expect(made.error).toBeNull();
      const j = await journal();
      const mineOnly = j.filter((r) => [late.cal, cert40.cert].includes(r["calibration_id"] ?? r["certificate_id"]));
      expect(mineOnly.map((r) => [r["kind"], r["due_on"], r["status"], r["shown_at"], r["read_at"]])).toEqual([
        ["calibration", day(-3), "pending", null, null], ["certificate", day(40), "pending", null, null],
      ]);
      expect(j.some((r) => r["calibration_id"] === soon.cal)).toBe(false);
      expect(j.some((r) => String(r["title"]).includes("Far away") || String(r["title"]).includes("Retired") || String(r["title"]).includes("Cert far"))).toBe(false);
      expect((await user("aHead").rpc("refresh_reminders")).data).toBe(0);
      expect(await journal()).toHaveLength(j.length);
    });

    it("a longer warning period in the lab's settings brings the next deadline in, for its responsible person", async () => {
      rows(await user("aHead").from("lab_settings").update({ data: { verifyWarnDays: 30, certWarnDays: 60 } }).eq("lab_id", lab.A).select("lab_id"));
      expect((await user("aSpec").rpc("refresh_reminders")).data).toBe(1);
      const r = (await journal()).find((x) => x["calibration_id"] === soon.cal)!;
      expect([r["kind"], r["due_on"], r["remind_on"], r["responsible_user_id"], r["status"]]).toEqual(["calibration", day(10), day(-20), uid("aSpec"), "pending"]);
      expect(String(r["title"])).toContain("Due in 10 days");
    });

    it("shown and read marks: the responsible person for own reminders, the head for all, nobody else", async () => {
      const all = (await journal()).map((r) => r["id"] as string);
      const own = (await journal()).find((x) => x["calibration_id"] === soon.cal)!["id"] as string;
      expect((await user("aAud").rpc("mark_reminders", { _ids: all, _read: false })).data).toBe(0);
      expect((await user("bHead").rpc("mark_reminders", { _ids: all, _read: true })).data).toBe(0);
      expectCode(await anon.rpc("mark_reminders", { _ids: all, _read: true }), DENIED);
      expectCode(await anon.rpc("refresh_reminders"), DENIED);
      expect((await user("aSpec").rpc("mark_reminders", { _ids: all, _read: false })).data).toBe(1);
      let j = await journal();
      const shown = j.find((r) => r["id"] === own)!;
      expect(shown["status"]).toBe("sent");
      expect(shown["shown_at"]).not.toBeNull();
      expect(j.filter((r) => r["id"] !== own).every((r) => r["status"] === "pending" && r["shown_at"] === null)).toBe(true);
      expect((await user("aSpec").rpc("mark_reminders", { _ids: [own], _read: true })).data).toBe(1);
      expect((await user("aHead").rpc("mark_reminders", { _ids: all, _read: true })).data).toBe(all.length - 1);
      j = await journal();
      expect(j.every((r) => r["status"] === "dismissed" && r["read_at"] !== null && r["shown_at"] !== null)).toBe(true);
      expect(j.find((r) => r["id"] === own)!["read_by"]).toBe(uid("aSpec"));
      expect(j.filter((r) => r["id"] !== own).every((r) => r["read_by"] === uid("aHead"))).toBe(true);
      expect(rows(await user("bHead").from("reminders").select("id").eq("lab_id", lab.A))).toEqual([]);
      const first = (await journal())[0]!;
      for (const who of ["aSpec", "aHead"]) expectCode(await user(who).from("reminders").update({ status: "pending", read_at: null, read_by: null }).eq("id", first["id"]), DENIED);
      expect((await journal())[0]).toEqual(first);
      expect(rows(await user("aAud").from("reminders").select("id")).length).toBe(all.length);
    });

    it("a renewed calibration closes the old reminder and a read one is not raised again", async () => {
      const e = await device("Renewed", -370, -2);
      expect((await user("aHead").rpc("refresh_reminders")).data).toBe(1);
      await ins("aSpec", "calibrations", { equipment_id: e.id, calibrated_on: day(-1), next_due_on: day(364) });
      expect((await user("aHead").rpc("refresh_reminders")).data).toBe(0);
      const r = (await journal()).find((x) => x["calibration_id"] === e.cal)!;
      expect([r["status"], r["read_by"]]).toEqual(["dismissed", null]);
    });

    it("an export is written to the audit log with its author", async () => {
      expect((await user("aAud").rpc("log_export", { _entity_type: "equipment", _count: 7 })).error).toBeNull();
      const l = rows(await admin.from("audit_log").select("actor_id, entity_type, new_values").eq("lab_id", lab.A).eq("action", "export"));
      expect(l).toEqual([{ actor_id: uid("aAud"), entity_type: "equipment", new_values: { rows: 7 } }]);
      expect((await user("aAud").rpc("log_export", { _entity_type: "passwords", _count: 1 })).error?.code).toBe("22023");
      expectCode(await anon.rpc("log_export", { _entity_type: "equipment", _count: 1 }), DENIED);
    });
  });

  describe("demo laboratory", () => {
    const state = async () => {
      const out: Record<string, number> = {};
      for (const t of ["equipment", "calibrations", "personnel", "certificates", "tests", "protocols", "reminders"]) out[t] = await count(t, lab.D);
      return out;
    };
    const INITIAL = { equipment: 8, calibrations: 9, personnel: 4, certificates: 8, tests: 6, protocols: 5, reminders: 6 };

    it("is filled with fictional records only", async () => {
      expect((await admin.rpc("reset_demo_lab", { _lab_id: lab.D })).error).toBeNull();
      expect(await state()).toEqual(INITIAL);
      const eq = rows(await admin.from("equipment").select("serial_number, inventory_number, model").eq("lab_id", lab.D));
      expect(eq.every((e) => /^DEMO-\d{4}$/.test(e["serial_number"]) && /^LM-/.test(e["inventory_number"]) && /^(Examplo|Fictiva) /.test(e["model"]))).toBe(true);
      const cals = rows(await admin.from("calibrations").select("organization").eq("lab_id", lab.D));
      expect(new Set(cals.map((c) => c["organization"]))).toEqual(new Set(["Demo Calibration Centre (fictional)"]));
      expect(rows(await admin.from("lab_data").select("kind").eq("lab_id", lab.D).order("kind")).map((r) => r["kind"])).toEqual(["quality", "tasks"]);
    });

    it("reset removes every change and restores the initial state, approved protocols and audit log included", async () => {
      const e = rows(await admin.from("equipment").insert({ lab_id: lab.D, name: "Added by a visitor" }).select("id"))[0]!;
      rows(await admin.from("equipment").update({ name: "Renamed" }).eq("lab_id", lab.D).eq("serial_number", "DEMO-0001").select("id"));
      rows(await admin.from("personnel").update({ deleted_at: new Date().toISOString() }).eq("lab_id", lab.D).eq("full_name", "Ewa Demowa").select("id"));
      expect(e["id"]).toBeTruthy();
      expect((await admin.rpc("reset_demo_lab", { _lab_id: lab.D })).error).toBeNull();
      expect(await state()).toEqual(INITIAL);
      expect(rows(await admin.from("equipment").select("name").eq("lab_id", lab.D).eq("serial_number", "DEMO-0001"))[0]!["name"]).toBe("Videoscope");
      expect(rows(await admin.from("equipment").select("id").eq("lab_id", lab.D).eq("name", "Added by a visitor"))).toEqual([]);
      expect(rows(await admin.from("personnel").select("deleted_at").eq("lab_id", lab.D).eq("full_name", "Ewa Demowa"))[0]!["deleted_at"]).toBeNull();
      expect(rows(await admin.from("audit_log").select("action").eq("lab_id", lab.D)).every((r) => ["create", "supersede", "approve"].includes(r["action"]))).toBe(true);
    });

    it.each(["dAdminHead", "bAdminSpec"])("a signed-in portal admin (%s) resets it and the approvals stay fictional", async (who) => {
      rows(await admin.from("equipment").insert({ lab_id: lab.D, name: "Left by a visitor" }).select("id"));
      expect((await user(who).rpc("reset_demo_lab", { _lab_id: lab.D })).error).toBeNull();
      expect(await state()).toEqual(INITIAL);
      const approved = rows(await admin.from("protocols").select("status, approved_by, approved_by_name, approved_at").eq("lab_id", lab.D).neq("status", "draft"));
      expect(approved).toHaveLength(4);
      expect(approved.every((p) => p["approved_by"] === null && p["approved_by_name"] === "Demo Head (fictional)" && Date.now() - new Date(p["approved_at"]).getTime() > 3 * 86_400_000)).toBe(true);
      expect(rows(await admin.from("tests").select("id").eq("lab_id", lab.D).eq("status", "approved"))).toHaveLength(3);
    });

    it("a portal admin who is head of the demo lab still approves there only as head, stamped by the database", async () => {
      const draft = rows(await admin.from("protocols").select("id").eq("lab_id", lab.D).eq("status", "draft"))[0]!;
      expect(rows(await user("bAdminSpec").from("protocols").update({ status: "approved" }).eq("id", draft["id"]).select("id"))).toEqual([]);
      const a = rows(await user("dAdminHead").from("protocols").update({ status: "approved", approved_by_name: "Forged" }).eq("id", draft["id"]).select())[0]!;
      expect([a["approved_by"], a["approved_by_name"]]).toEqual([uid("dAdminHead"), "Test dAdminHead"]);
    });

    it("only the portal admin may reset, only a demo lab, and other labs are untouched", async () => {
      const before = await count("equipment", lab.A);
      for (const who of ["aHead", "aSpec", "aAud", "bHead"]) expectCode(await user(who).rpc("reset_demo_lab", { _lab_id: lab.D }), DENIED);
      expectCode(await anon.rpc("reset_demo_lab", { _lab_id: lab.D }), DENIED);
      expectCode(await admin.rpc("reset_demo_lab", { _lab_id: lab.A }), DENIED);
      expect(await count("equipment", lab.A)).toBe(before);
      expect(before).toBeGreaterThan(0);
    });
  });

  it("the old block storage accepts only quality and tasks", async () => {
    for (const kind of ["equipment", "tests"]) for (const who of ["aHead", "aSpec"]) expectCode(await user(who).from("lab_data").insert({ lab_id: lab.A, kind, items: [] }), DENIED);
    expect((await user("aSpec").from("lab_data").insert({ lab_id: lab.A, kind: "tasks", items: [{ id: 1 }] })).error).toBeNull();
    expect((await user("aAud").from("lab_data").insert({ lab_id: lab.A, kind: "quality", items: {} })).error).toBeNull();
    expectCode(await user("aAud").from("lab_data").update({ items: [] }).eq("lab_id", lab.A).eq("kind", "tasks").select("kind").then((r) => (r.data?.length === 0 ? { data: null, error: { code: DENIED, message: "no rows" } } : r)), DENIED);
  });
});
