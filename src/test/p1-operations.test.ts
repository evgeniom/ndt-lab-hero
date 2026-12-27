/**
 * P1 "Operations and trust": laboratory archive (export, restore), erasure of personal data, deletion of a laboratory,
 * the deletion log, the waiting list and the client error log. Real Data API, temporary labs and accounts,
 * everything removed afterwards.
 *
 *   RUN_LAB_ISOLATION_TESTS=1 bunx vitest run src/test/p1-operations.test.ts
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { strFromU8, unzipSync } from "fflate";
import { ARCHIVE_TABLES, buildArchiveZip, parseArchive, readArchiveZip, type LabArchive } from "@/lib/lab-archive";

const URL_ = process.env["SUPABASE_URL"] ?? "";
const ANON_KEY = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
const SERVICE_KEY = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
const enabled = process.env["RUN_LAB_ISOLATION_TESTS"] === "1" && !!URL_ && !!ANON_KEY && !!SERVICE_KEY;

type Db = SupabaseClient;
type Res = { data: unknown; error: { code?: string; message: string } | null };
type Row = Record<string, any>;
const DENIED = "42501", CHECK = "23514", INVALID = "22023";
const ROW_TABLES = ["equipment", "calibrations", "personnel", "certificates", "tests", "protocols", "reminders", "audit_log"] as const;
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
async function sha256(bytes: Uint8Array) {
  const d = await crypto.subtle.digest("SHA-256", bytes.slice().buffer as ArrayBuffer);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe.skipIf(!enabled)("P1: archive, restore, deletion, waiting list, error log", () => {
  const tag = `p1o${Date.now().toString(36)}`;
  const eraseName = `Eraser ${tag}`;
  const mail = `${tag}@waitlist.example`;
  let admin: Db;
  let anon: Db;
  const userIds: string[] = [];
  const ids: Record<string, string> = {};
  const as: Record<string, Db> = {};
  const lab = { A: "", B: "", R: "", X: "" };
  const made: Record<string, string> = {};
  let archive: LabArchive;
  let before: Record<string, number> = {};
  const user = (k: string): Db => as[k]!;
  const count = async (table: string, labId: string) => (await admin.from(table).select("*", { count: "exact", head: true }).eq("lab_id", labId)).count ?? -1;
  const counts = async (labId: string) => Object.fromEntries(await Promise.all(ROW_TABLES.map(async (t) => [t, await count(t, labId)] as const)));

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
  async function ins(who: string, labId: string, table: string, row: Row): Promise<Row> {
    const res = await user(who).from(table).insert({ lab_id: labId, ...row }).select().single();
    if (res.error) throw new Error(`${who} insert ${table}: ${res.error.message}`);
    return res.data as Row;
  }
  /** A test with a protocol; approved by the head when asked. */
  async function journal(personId: string, n: number, approve: boolean) {
    const t = await ins("aSpec", lab.A, "tests", { method: "VT", object: `Weld ${n} ${tag}`, tested_on: day(0), personnel_id: personId, equipment_id: made["eq"], result: "accept" });
    const p = await ins("aSpec", lab.A, "protocols", { test_id: t["id"], protocol_number: `OP-${n}-${tag}`, content: { performer: n === 1 ? `Keeper ${tag}` : eraseName } });
    if (approve) rows(await user("aHead").from("protocols").update({ status: "approved" }).eq("id", p["id"]).select("id"));
    return p["id"] as string;
  }

  beforeAll(async () => {
    admin = client(SERVICE_KEY);
    anon = client(ANON_KEY);
    const labs = await admin.from("labs").insert((["A", "B", "R", "X"] as const).map((k) => (
      { org_name: `Ops test ${k} ${tag}`, lab_name: `Lab ${k} ${tag}`, head_name: `Test ${k}`, is_demo: false }))).select("id, lab_name");
    if (labs.error) throw new Error(`labs: ${labs.error.message}`);
    for (const k of ["A", "B", "R", "X"] as const) lab[k] = (labs.data as Row[]).find((l) => l["lab_name"].startsWith(`Lab ${k}`))?.["id"] ?? "";
    await makeUser("aHead", lab.A, "head");
    await makeUser("aSpec", lab.A, "specialist");
    await makeUser("aAud", lab.A, "auditor");
    await makeUser("bHead", lab.B, "head");
    await makeUser("bAdmin", lab.B, "specialist");
    await makeUser("xHead", lab.X, "head");
    await makeUser("xSpec", lab.X, "specialist");
    const pa = await admin.from("portal_admins").insert({ user_id: ids["bAdmin"] });
    if (pa.error) throw new Error(`portal admin: ${pa.error.message}`);

    const eq = await ins("aHead", lab.A, "equipment", { name: `Gauge ${tag}`, method: "VT" });
    made["eq"] = eq["id"];
    await ins("aHead", lab.A, "calibrations", { equipment_id: eq["id"], calibrated_on: day(-10), next_due_on: day(300) });
    for (const [key, name, to] of [["keep", `Keeper ${tag}`, 900], ["erase", eraseName, 10]] as const) {
      const p = await ins("aHead", lab.A, "personnel", { full_name: name, position: "Inspector" });
      made[key] = p["id"];
      const c = await ins("aHead", lab.A, "certificates", { personnel_id: p["id"], method: "VT", level: 2, certificate_number: `C-${key}-${tag}`, issued_on: day(-100), expires_on: day(to) });
      made[`${key}Cert`] = c["id"];
    }
    made["pKeep"] = await journal(made["keep"]!, 1, true);
    made["pEraseApproved"] = await journal(made["erase"]!, 2, true);
    made["pEraseDraft"] = await journal(made["erase"]!, 3, false);
    const r = await user("aHead").rpc("refresh_reminders");
    if (r.error) throw new Error(`reminders: ${r.error.message}`);
    const x = await ins("xHead", lab.X, "personnel", { full_name: `X person ${tag}`, position: "" });
    made["xPerson"] = x["id"];
  }, 240_000);

  afterAll(async () => {
    const labIds = Object.values(lab).filter(Boolean);
    const errors: string[] = [];
    const must = (what: string, res: { error: { message: string } | null }) => { if (res.error) errors.push(`${what}: ${res.error.message}`); };
    must("waitlist", await admin.from("waitlist_requests").delete().eq("email_key", mail));
    must("client errors", await admin.from("client_errors").delete().like("message", `%${tag}%`));
    if (userIds.length) {
      must("portal admins", await admin.from("portal_admins").delete().in("user_id", userIds));
      must("roles", await admin.from("user_roles").delete().in("user_id", userIds));
      must("profiles", await admin.from("profiles").delete().in("id", userIds));
    }
    if (labIds.length) {
      must("deletion log", await admin.from("data_deletion_log").delete().in("lab_id", labIds));
      must("lab_data", await admin.from("lab_data").delete().in("lab_id", labIds));
      must("lab_settings", await admin.from("lab_settings").delete().in("lab_id", labIds));
      must("labs", await admin.from("labs").delete().in("id", labIds));
      for (const t of ROW_TABLES) {
        const left = await admin.from(t).select("*", { count: "exact", head: true }).in("lab_id", labIds);
        if (left.error || left.count) errors.push(`${t}: ${left.error?.message ?? `${left.count} rows left`}`);
      }
    }
    for (const id of userIds) {
      const r = await admin.auth.admin.deleteUser(id);
      if (r.error && r.error.status !== 404) errors.push(`auth user: ${r.error.message}`);
    }
    if (errors.length) throw new Error(`cleanup failed: ${errors.join("; ")}`);
  }, 240_000);

  describe("export", () => {
    it.each(["aSpec", "aAud"])("%s of the same lab cannot export", async (who) => {
      expectCode(await user(who).rpc("export_lab_archive", {}), DENIED);
    });
    it("the head of another lab and a visitor cannot export this lab", async () => {
      expectCode(await user("bHead").rpc("export_lab_archive", { _lab_id: lab.A }), DENIED);
      expect((await anon.rpc("export_lab_archive", { _lab_id: lab.A })).error).not.toBeNull();
      expect(await count("audit_log", lab.A)).toBeGreaterThan(0);
      expect(rows(await admin.from("audit_log").select("id").eq("lab_id", lab.A).eq("action", "export"))).toEqual([]);
    });
    it("the head exports every table of the own lab, and the export is logged with the author", async () => {
      before = await counts(lab.A);
      const res = await user("aHead").rpc("export_lab_archive", {});
      expect(res.error).toBeNull();
      archive = parseArchive(res.data);
      expect(archive.lab["id"]).toBe(lab.A);
      for (const t of ROW_TABLES) expect([t, archive.tables[t]!.length]).toEqual([t, before[t]]);
      expect(before).toMatchObject({ equipment: 1, calibrations: 1, personnel: 2, certificates: 2, tests: 3, protocols: 3 });
      expect(before["reminders"]).toBeGreaterThan(0);
      expect(archive.tables["staff"]!.map((s) => s["role"]).sort()).toEqual(["auditor", "head", "specialist"]);
      expect(JSON.stringify(archive.tables["staff"])).not.toMatch(/password|token|hash|email/i);
      expect(ROW_TABLES.every((t) => archive.tables[t]!.every((r) => r["lab_id"] === lab.A))).toBe(true);
      const log = rows(await admin.from("audit_log").select("actor_id, entity_type, entity_id, new_values, created_at").eq("lab_id", lab.A).eq("action", "export"));
      expect(log).toHaveLength(1);
      expect(log[0]).toMatchObject({ actor_id: ids["aHead"], entity_type: "lab_archive", entity_id: lab.A });
      expect(log[0]!["new_values"]).toMatchObject({ equipment: 1, personnel: 2, tests: 3, protocols: 3, staff: 3 });
    });
    it("the ZIP holds a manifest, JSON and CSV for every table, and the checksums match the files", async () => {
      const { bytes, manifest } = await buildArchiveZip(archive);
      const files = unzipSync(bytes);
      expect(Object.keys(files).sort()).toEqual(["README.txt", "manifest.json", ...ARCHIVE_TABLES.flatMap((t) => [`data/${t}.csv`, `data/${t}.json`])].sort());
      const m = JSON.parse(strFromU8(files["manifest.json"]!)) as typeof manifest;
      expect(m).toMatchObject({ format: "lab-master-archive", format_version: 1, lab: { id: lab.A, lab_name: `Lab A ${tag}` } });
      expect(Number.isNaN(Date.parse(m.exported_at))).toBe(false);
      expect(m.files).toHaveLength(ARCHIVE_TABLES.length * 2);
      for (const f of m.files) expect([f.path, await sha256(files[f.path]!)]).toEqual([f.path, f.sha256]);
      for (const t of ROW_TABLES) expect(m.files.find((f) => f.path === `data/${t}.json`)?.rows).toBe(before[t]);
    });
  });

  describe("restore", () => {
    let fromZip: LabArchive;
    it("only the portal admin restores; a head cannot, even into the own lab", async () => {
      fromZip = (await readArchiveZip((await buildArchiveZip(archive)).bytes)).archive;
      expectCode(await user("aHead").rpc("restore_lab_archive", { _archive: fromZip, _lab_id: lab.R }), DENIED);
      expectCode(await user("bHead").rpc("restore_lab_archive", { _archive: fromZip, _lab_id: lab.B }), DENIED);
      expect((await anon.rpc("restore_lab_archive", { _archive: fromZip, _lab_id: lab.R })).error).not.toBeNull();
      expect(await counts(lab.R)).toEqual(Object.fromEntries(ROW_TABLES.map((t) => [t, 0])));
    });
    it("a damaged archive and a lab that already has records are refused", async () => {
      expectCode(await user("bAdmin").rpc("restore_lab_archive", { _archive: { ...fromZip, format: "other" }, _lab_id: lab.R }), INVALID);
      expectCode(await user("bAdmin").rpc("restore_lab_archive", { _archive: fromZip, _lab_id: lab.A }), CHECK);
      expect(await counts(lab.R)).toEqual(Object.fromEntries(ROW_TABLES.map((t) => [t, 0])));
    });
    it("the archive read from the ZIP is restored into an empty lab with the same numbers of records", async () => {
      const res = await user("bAdmin").rpc("restore_lab_archive", { _archive: fromZip, _lab_id: lab.R });
      expect(res.error).toBeNull();
      const got = res.data as Row;
      for (const t of ROW_TABLES) expect([t, got[t]]).toEqual([t, before[t]]);
      expect(got["new_ids"]).toBe(true);
      const after = await counts(lab.R);
      // One more log entry: the restore itself.
      expect(after).toEqual({ ...before, audit_log: before["audit_log"]! + 1 });
      const log = rows(await admin.from("audit_log").select("actor_id, new_values").eq("lab_id", lab.R).eq("action", "import_archive"));
      expect(log).toHaveLength(1);
      expect(log[0]).toMatchObject({ actor_id: ids["bAdmin"], new_values: { source_lab_id: lab.A, tests: 3 } });
    });
    it("links between restored records stay inside the new lab, and approved protocols stay approved", async () => {
      const get = async (t: string, cols: string) => rows(await admin.from(t).select(cols).eq("lab_id", lab.R));
      const eq = new Set((await get("equipment", "id")).map((r) => r["id"]));
      const people = new Set((await get("personnel", "id")).map((r) => r["id"]));
      const certs = new Set((await get("certificates", "id")).map((r) => r["id"]));
      const cals = await get("calibrations", "id, equipment_id");
      const tests = await get("tests", "id, personnel_id, equipment_id");
      const testIds = new Set(tests.map((r) => r["id"]));
      expect(cals.every((c) => eq.has(c["equipment_id"]))).toBe(true);
      expect((await get("certificates", "personnel_id")).every((c) => people.has(c["personnel_id"]))).toBe(true);
      expect(tests.every((t) => people.has(t["personnel_id"]) && eq.has(t["equipment_id"]))).toBe(true);
      const prot = await get("protocols", "test_id, status, approved_by_name, protocol_number");
      expect(prot.every((p) => testIds.has(p["test_id"]))).toBe(true);
      expect(prot.map((p) => p["status"]).sort()).toEqual(["approved", "approved", "draft"]);
      expect(prot.filter((p) => p["status"] === "approved").every((p) => p["approved_by_name"] === "Test aHead")).toBe(true);
      const rem = await get("reminders", "certificate_id, calibration_id");
      expect(rem.every((r) => (r["certificate_id"] ? certs.has(r["certificate_id"]) : cals.some((c) => c["id"] === r["calibration_id"])))).toBe(true);
      const srcIds = new Set(ROW_TABLES.flatMap((t) => archive.tables[t]!.map((r) => r["id"])));
      expect([...eq, ...people, ...testIds].some((id) => srcIds.has(id))).toBe(false);
    });
    it("the source lab is unchanged and the restored lab is closed to other labs", async () => {
      expect(await counts(lab.A)).toEqual({ ...before, audit_log: before["audit_log"]! + 1 });
      for (const who of ["aHead", "bHead"]) for (const t of ROW_TABLES) {
        expect([who, t, rows(await user(who).from(t).select("id").eq("lab_id", lab.R))]).toEqual([who, t, []]);
      }
      expectCode(await user("aHead").from("equipment").insert({ lab_id: lab.R, name: "Foreign", method: "VT" }), DENIED);
    });
    it("a second restore into the same lab is refused", async () => {
      expectCode(await user("bAdmin").rpc("restore_lab_archive", { _archive: fromZip, _lab_id: lab.R }), CHECK);
    });
  });

  describe("erasure of personal data", () => {
    it("is refused to a specialist, an auditor, another lab's head and with a wrong name", async () => {
      for (const who of ["aSpec", "aAud", "bHead"]) expectCode(await user(who).rpc("erase_personal_data", { _personnel_id: made["erase"], _confirm: eraseName }), DENIED);
      expectCode(await user("aHead").rpc("erase_personal_data", { _personnel_id: made["erase"], _confirm: `${eraseName}x` }), INVALID);
      expect(rows(await admin.from("personnel").select("full_name, deleted_at").eq("id", made["erase"]))[0]).toEqual({ full_name: eraseName, deleted_at: null });
    });
    it("the head erases the name, position and certificates; approved protocols are kept", async () => {
      const res = await user("aHead").rpc("erase_personal_data", { _personnel_id: made["erase"], _confirm: eraseName });
      expect(res.error).toBeNull();
      expect(res.data).toMatchObject({ certificates: 1, draft_protocols: 1, approved_protocols_kept: 1 });
      const p = rows(await admin.from("personnel").select("full_name, position, user_id, deleted_at").eq("id", made["erase"]))[0]!;
      expect(p["full_name"]).toMatch(/^Erased person /);
      expect([p["position"], p["user_id"]]).toEqual(["", null]);
      expect(p["deleted_at"]).not.toBeNull();
      const c = rows(await admin.from("certificates").select("certificate_number, certification_body, deleted_at").eq("id", made["eraseCert"]))[0]!;
      expect(c["certificate_number"]).toMatch(/^erased-/);
      expect(c["deleted_at"]).not.toBeNull();
      const draft = rows(await admin.from("protocols").select("content").eq("id", made["pEraseDraft"]))[0]!;
      expect(JSON.stringify(draft)).not.toContain(eraseName);
      const approved = rows(await admin.from("protocols").select("status, content").eq("id", made["pEraseApproved"]))[0]!;
      expect(approved).toMatchObject({ status: "approved", content: { performer: eraseName } });
      expect(rows(await admin.from("personnel").select("full_name, deleted_at").eq("id", made["keep"]))[0]).toEqual({ full_name: `Keeper ${tag}`, deleted_at: null });
    });
    it("the change log keeps who and when for the erased records, without their values", async () => {
      const log = rows(await admin.from("audit_log").select("action, actor_id, old_values, new_values, created_at").eq("lab_id", lab.A)
        .in("entity_id", [made["erase"], made["eraseCert"], made["pEraseDraft"]]));
      expect(log.length).toBeGreaterThanOrEqual(4);
      expect(log.every((l) => l["actor_id"] && l["created_at"])).toBe(true);
      expect(log.filter((l) => l["action"] !== "erase").every((l) => l["old_values"] === null && l["new_values"] === null)).toBe(true);
      expect(JSON.stringify(log)).not.toContain(eraseName);
      expect(JSON.stringify(log)).not.toContain(`C-erase-${tag}`);
      expect(log.filter((l) => l["action"] === "erase")).toHaveLength(1);
    });
  });

  describe("deletion of a laboratory", () => {
    it("is refused to staff, to another lab's head and with an inexact name", async () => {
      const name = `Lab X ${tag}`;
      for (const who of ["xSpec", "aHead", "bHead"]) expectCode(await user(who).rpc("delete_lab", { _lab_id: lab.X, _confirm: name }), DENIED);
      expect((await anon.rpc("delete_lab", { _lab_id: lab.X, _confirm: name })).error).not.toBeNull();
      expectCode(await user("xHead").rpc("delete_lab", { _lab_id: lab.X, _confirm: `Lab X` }), INVALID);
      expectCode(await user("xHead").rpc("delete_lab", { _lab_id: lab.X, _confirm: name.toLowerCase() }), INVALID);
      expect(rows(await admin.from("labs").select("id").eq("id", lab.X))).toHaveLength(1);
      expect(await count("personnel", lab.X)).toBe(1);
    });
    it("the lab of a portal admin cannot be deleted by its head", async () => {
      expectCode(await user("bHead").rpc("delete_lab", { _lab_id: lab.B, _confirm: `Lab B ${tag}` }), DENIED);
      expect(rows(await admin.from("labs").select("id").eq("id", lab.B))).toHaveLength(1);
    });
    it("the head deletes the own lab by its exact name: records, staff profiles and the lab are gone", async () => {
      const res = await user("xHead").rpc("delete_lab", { _lab_id: lab.X, _confirm: `Lab X ${tag}` });
      expect(res.error).toBeNull();
      const out = res.data as Row;
      expect(out["counts"]).toMatchObject({ personnel: 1, accounts: 2 });
      expect([...(out["account_ids"] as string[])].sort()).toEqual([ids["xHead"], ids["xSpec"]].sort());
      expect(rows(await admin.from("labs").select("id").eq("id", lab.X))).toEqual([]);
      expect(rows(await admin.from("profiles").select("id").in("id", [ids["xHead"], ids["xSpec"]]))).toEqual([]);
      expect(rows(await admin.from("user_roles").select("id").eq("lab_id", lab.X))).toEqual([]);
      expect(await counts(lab.X)).toEqual(Object.fromEntries(ROW_TABLES.map((t) => [t, 0])));
      expect(rows(await user("xHead").from("labs").select("id"))).toEqual([]);
      expect(await counts(lab.A)).toMatchObject({ equipment: 1, personnel: 2, tests: 3 });
    });
  });

  describe("deletion log", () => {
    it("records who, when and how many, without the deleted data", async () => {
      const log = rows(await admin.from("data_deletion_log").select("*").in("lab_id", [lab.A, lab.X]).order("requested_at"));
      expect(log.map((l) => [l["kind"], l["lab_id"], l["requested_by"], l["requested_as"]])).toEqual([
        ["person", lab.A, ids["aHead"], "head"], ["lab", lab.X, ids["xHead"], "head"]]);
      expect(log.every((l) => l["requested_at"] && l["completed_at"])).toBe(true);
      expect(log[0]!["entity_id"]).toBe(made["erase"]);
      const dump = JSON.stringify(log);
      for (const secret of [eraseName, `X person ${tag}`, `Lab X ${tag}`, `C-erase-${tag}`]) expect(dump).not.toContain(secret);
    });
    it("is read by the lab's head and the portal admin only, and nobody changes it from the app", async () => {
      const seen = async (who: string) => rows(await user(who).from("data_deletion_log").select("lab_id").in("lab_id", [lab.A, lab.X])).map((r) => r["lab_id"]).sort();
      expect(await seen("aHead")).toEqual([lab.A]);
      expect(await seen("aSpec")).toEqual([]);
      expect(await seen("aAud")).toEqual([]);
      expect(await seen("bHead")).toEqual([]);
      expect(await seen("bAdmin")).toEqual([lab.A, lab.X].sort());
      expect((await anon.from("data_deletion_log").select("id")).error).not.toBeNull();
      for (const who of ["aHead", "bAdmin"]) {
        expectCode(await user(who).from("data_deletion_log").insert({ kind: "lab", lab_id: lab.A, requested_as: "head" }), DENIED);
        expectCode(await user(who).from("data_deletion_log").update({ counts: {} }).eq("lab_id", lab.A), DENIED);
        expectCode(await user(who).from("data_deletion_log").delete().eq("lab_id", lab.A), DENIED);
      }
    });
  });

  describe("waiting list", () => {
    const req = (extra: Row = {}) => ({ _kind: "pilot", _name: "Test Person", _email: mail, _organisation: `Org ${tag}`, _country: "PL", _team_size: "1-5", _message: "", _consent: true, ...extra });
    it("a visitor leaves one request per email; consent and a valid email are required", async () => {
      expectCode(await anon.rpc("submit_waitlist_request", req({ _consent: false })), INVALID);
      expectCode(await anon.rpc("submit_waitlist_request", req({ _email: "not-an-email" })), INVALID);
      expectCode(await anon.rpc("submit_waitlist_request", req({ _name: "x" })), CHECK);
      expect((await anon.rpc("submit_waitlist_request", req())).data).toBe("ok");
      expect((await anon.rpc("submit_waitlist_request", req({ _email: ` ${mail.toUpperCase()} `, _kind: "demo", _name: "Someone Else" }))).data).toBe("ok");
      const saved = rows(await admin.from("waitlist_requests").select("kind, name, status, team_size").eq("email_key", mail));
      expect(saved).toEqual([{ kind: "pilot", name: "Test Person", status: "new", team_size: "1-5" }]);
    });
    it("is visible to the portal admin only; visitors and lab staff cannot read or write the table", async () => {
      expectCode(await anon.from("waitlist_requests").select("id"), DENIED);
      expectCode(await anon.from("waitlist_requests").insert({ kind: "pilot", name: "Direct", email: "d@x.example", email_key: "d@x.example", organisation: "Org" }), DENIED);
      for (const who of ["aHead", "aSpec", "aAud", "bHead"]) {
        expect([who, rows(await user(who).from("waitlist_requests").select("id"))]).toEqual([who, []]);
        expectCode(await user(who).from("waitlist_requests").insert({ kind: "pilot", name: "Direct", email: "d@x.example", email_key: "d@x.example", organisation: "Org" }), DENIED);
        expect(rows(await user(who).from("waitlist_requests").update({ status: "closed" }).eq("email_key", mail).select("id"))).toEqual([]);
        expect(rows(await user(who).from("waitlist_requests").delete().eq("email_key", mail).select("id"))).toEqual([]);
      }
      expect(rows(await user("bAdmin").from("waitlist_requests").select("email_key").eq("email_key", mail))).toHaveLength(1);
      expectCode(await user("bAdmin").from("waitlist_requests").update({ email: "changed@x.example" }).eq("email_key", mail), DENIED);
      expect(rows(await user("bAdmin").from("waitlist_requests").update({ status: "contacted" }).eq("email_key", mail).select("status"))).toEqual([{ status: "contacted" }]);
    });
  });

  describe("client error log", () => {
    const msg = `Test error ${tag}`;
    it("anyone reports an error; only the portal admin reads and clears the log", async () => {
      expect((await anon.rpc("log_client_error", { _source: "window", _message: msg, _stack: "", _url: "/", _user_agent: "test" })).error).toBeNull();
      expect((await user("aSpec").rpc("log_client_error", { _source: "boundary", _message: `${msg} staff`, _stack: "", _url: "/app", _user_agent: "test" })).error).toBeNull();
      expect((await anon.rpc("log_client_error", { _source: "other", _message: `${msg} bad`, _stack: "", _url: "/", _user_agent: "" })).error).toBeNull();
      const saved = rows(await admin.from("client_errors").select("source, user_id, lab_id").like("message", `${msg}%`).order("source"));
      expect(saved).toEqual([{ source: "boundary", user_id: ids["aSpec"], lab_id: lab.A }, { source: "window", user_id: null, lab_id: null }]);
      expectCode(await anon.from("client_errors").select("id"), DENIED);
      for (const who of ["aHead", "aSpec", "bHead"]) {
        expect([who, rows(await user(who).from("client_errors").select("id"))]).toEqual([who, []]);
        expectCode(await user(who).from("client_errors").insert({ source: "window", message: "direct" }), DENIED);
        expect(rows(await user(who).from("client_errors").delete().like("message", `${msg}%`).select("id"))).toEqual([]);
      }
      expectCode(await user("bAdmin").from("client_errors").update({ message: "x" }).like("message", `${msg}%`), DENIED);
      expect(rows(await user("bAdmin").from("client_errors").delete().like("message", `${msg}%`).select("id"))).toHaveLength(2);
    });
  });
});
