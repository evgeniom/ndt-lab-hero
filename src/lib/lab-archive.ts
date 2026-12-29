import { tx } from "@/lib/i18n";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { toCsv } from "@/lib/table-import";

/** One laboratory as a single ZIP: a manifest with checksums, and every table as JSON (used for restore) and CSV (for reading). */
export const ARCHIVE_FORMAT = "lab-master-archive";
export const ARCHIVE_VERSION = 1;
export const ARCHIVE_TABLES = ["equipment", "calibrations", "personnel", "certificates", "tests", "protocols", "reminders", "audit_log", "lab_data", "lab_settings", "staff"] as const;

type Row = Record<string, unknown>;
export type LabArchive = {
  format: string; format_version: number; exported_at: string; exported_by: string | null;
  lab: Row; tables: Record<string, Row[]>;
};
export type ArchiveFile = { path: string; table: string; rows: number; bytes: number; sha256: string };
export type ArchiveManifest = {
  format: string; format_version: number; exported_at: string; exported_by: string | null;
  lab: { id: string; lab_name: string; org_name: string; accreditation_number: string };
  files: ArchiveFile[];
};
export class ArchiveError extends Error {}

const isRow = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v : "");

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice().buffer as ArrayBuffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Checks the shape of what the database returned or what a ZIP contained. */
export function parseArchive(value: unknown): LabArchive {
  if (!isRow(value) || value["format"] !== ARCHIVE_FORMAT) throw new ArchiveError(tx("Это не архив Lab Master"));
  if (value["format_version"] !== ARCHIVE_VERSION) throw new ArchiveError(tx("Версия формата архива не поддерживается"));
  const lab = value["lab"], tables = value["tables"];
  if (!isRow(lab) || !isRow(tables)) throw new ArchiveError(tx("В архиве нет данных лаборатории"));
  const out: Record<string, Row[]> = {};
  for (const t of ARCHIVE_TABLES) {
    const rows = tables[t] ?? [];
    if (!Array.isArray(rows) || !rows.every(isRow)) throw new ArchiveError(tx("Таблица {0} в архиве повреждена", t));
    out[t] = rows;
  }
  return { format: ARCHIVE_FORMAT, format_version: ARCHIVE_VERSION, exported_at: text(value["exported_at"]), exported_by: text(value["exported_by"]) || null, lab, tables: out };
}

function csvOf(rows: Row[]): string {
  const columns: string[] = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!columns.includes(k)) columns.push(k);
  const cell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return toCsv(columns, rows.map((r) => columns.map((c) => cell(r[c]))), ",");
}

export async function buildArchiveZip(archive: LabArchive): Promise<{ bytes: Uint8Array; manifest: ArchiveManifest }> {
  const entries: Record<string, Uint8Array> = {};
  const files: ArchiveFile[] = [];
  for (const table of ARCHIVE_TABLES) {
    const rows = archive.tables[table] ?? [];
    for (const [ext, body] of [["json", JSON.stringify(rows, null, 1)], ["csv", csvOf(rows)]] as const) {
      const path = `data/${table}.${ext}`;
      const bytes = strToU8(body);
      entries[path] = bytes;
      files.push({ path, table, rows: rows.length, bytes: bytes.length, sha256: await sha256(bytes) });
    }
  }
  const manifest: ArchiveManifest = {
    format: ARCHIVE_FORMAT, format_version: ARCHIVE_VERSION, exported_at: archive.exported_at, exported_by: archive.exported_by,
    lab: { id: text(archive.lab["id"]), lab_name: text(archive.lab["lab_name"]), org_name: text(archive.lab["org_name"]), accreditation_number: text(archive.lab["accreditation_number"]) },
    files,
  };
  entries["manifest.json"] = strToU8(JSON.stringify({ ...manifest, lab_record: archive.lab }, null, 1));
  entries["README.txt"] = strToU8([
    "Lab Master laboratory archive",
    `Laboratory: ${manifest.lab.lab_name}`, `Exported at: ${manifest.exported_at}`, `Format version: ${ARCHIVE_VERSION}`, "",
    "manifest.json lists every file with its row count and SHA-256 checksum.",
    "data/*.json is the complete data and is what a restore reads. data/*.csv is the same data for spreadsheets.",
    "Records marked as deleted and the change log are included. Passwords are never part of an archive: after a restore staff are invited again.",
    "Keep this file in a safe place: it contains personal data of the laboratory staff.", "",
  ].join("\r\n"));
  return { bytes: zipSync(entries, { level: 6 }), manifest };
}

/** Reads a ZIP made by buildArchiveZip and refuses it when a file is missing or does not match its checksum. */
export async function readArchiveZip(bytes: Uint8Array): Promise<{ archive: LabArchive; manifest: ArchiveManifest }> {
  let entries: Record<string, Uint8Array>;
  try { entries = unzipSync(bytes); } catch { throw new ArchiveError(tx("Файл не является ZIP-архивом")); }
  const rawManifest = entries["manifest.json"];
  if (!rawManifest) throw new ArchiveError(tx("В архиве нет манифеста"));
  let manifest: unknown;
  try { manifest = JSON.parse(strFromU8(rawManifest)); } catch { throw new ArchiveError(tx("Манифест архива повреждён")); }
  if (!isRow(manifest) || manifest["format"] !== ARCHIVE_FORMAT) throw new ArchiveError(tx("Это не архив Lab Master"));
  if (manifest["format_version"] !== ARCHIVE_VERSION) throw new ArchiveError(tx("Версия формата архива не поддерживается"));
  const files = Array.isArray(manifest["files"]) ? (manifest["files"] as ArchiveFile[]) : [];
  const tables: Record<string, unknown> = {};
  for (const table of ARCHIVE_TABLES) {
    const path = `data/${table}.json`;
    const listed = files.find((f) => f.path === path);
    const body = entries[path];
    if (!listed || !body) throw new ArchiveError(tx("В архиве нет файла {0}", path));
    if ((await sha256(body)) !== listed.sha256) throw new ArchiveError(tx("Файл {0} не совпадает с контрольной суммой — архив повреждён", path));
    try { tables[table] = JSON.parse(strFromU8(body)); } catch { throw new ArchiveError(tx("Файл {0} повреждён", path)); }
  }
  const archive = parseArchive({ format: ARCHIVE_FORMAT, format_version: ARCHIVE_VERSION, exported_at: manifest["exported_at"], exported_by: manifest["exported_by"], lab: manifest["lab_record"] ?? manifest["lab"], tables });
  for (const f of files) if (f.path.endsWith(".json") && (archive.tables[f.table]?.length ?? -1) !== f.rows) throw new ArchiveError(tx("Число записей в {0} не совпадает с манифестом", f.path));
  return { archive, manifest: manifest as unknown as ArchiveManifest };
}

export function archiveFileName(labName: string, exportedAt: string): string {
  const slug = labName.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "laboratory";
  return `lab-master-${slug}-${exportedAt.slice(0, 10)}.zip`;
}
