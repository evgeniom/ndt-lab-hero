import { tx } from "@/lib/i18n";
/** Reading CSV / Excel tables and checking every row before anything is saved. */
import { EQUIPMENT_STATES, METHODS, type EquipmentState, type Method } from "@/lib/deadlines";

export type Matrix = unknown[][];
export type ImportRow<T> = { line: number; values: T; errors: string[] };

/** CSV with ; , or tab as separator, quoted fields and an optional BOM. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const count = (ch: string) => first.split(ch).length - 1;
  const sep = count(";") >= count(",") && count(";") >= count("\t") ? (count(";") ? ";" : ",") : count("\t") > count(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Any accepted date notation -> YYYY-MM-DD, "" for empty, null when it is not a real date. */
export function normalizeDate(value: unknown): string | null {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const s = String(value).trim();
  if (!s) return "";
  let y = 0, m = 0, d = 0;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (r) { y = Number(r[1]); m = Number(r[2]); d = Number(r[3]); }
  else {
    r = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s);
    if (!r) return null;
    d = Number(r[1]); m = Number(r[2]); y = Number(r[3]);
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || y < 1950 || y > 2100) return null;
  return dt.toISOString().slice(0, 10);
}

const key = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/[\s_.№#]+/g, " ").trim();
const text = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "").trim());

function columns<F extends string>(header: unknown[], aliases: Record<F, string[]>): { index: Partial<Record<F, number>>; unknown: string[] } {
  const index: Partial<Record<F, number>> = {};
  const unknown: string[] = [];
  header.forEach((h, i) => {
    const k = key(h);
    if (!k) return;
    const field = (Object.keys(aliases) as F[]).find((f) => aliases[f].includes(k));
    if (field && index[field] === undefined) index[field] = i;
    else if (!field) unknown.push(String(h));
  });
  return { index, unknown };
}

const METHOD_ALIASES: Record<string, Method> = { vt: "VT", "вик": "VT", rt: "RT", "рк": "RT", pt: "PT", "пвк": "PT", mt: "MT", "мпк": "MT", ut: "UT", "узк": "UT" };
const STATE_ALIASES: Record<string, EquipmentState> = {
  "": "in_service", "in service": "in_service", "в эксплуатации": "in_service", "действует": "in_service",
  "out of service": "out_of_service", "не используется": "out_of_service",
  "in calibration": "in_calibration", "на калибровке": "in_calibration", "на поверке": "in_calibration",
  retired: "retired", "выведено": "retired", "списано": "retired",
};
for (const s of EQUIPMENT_STATES) STATE_ALIASES[key(s)] = s;

export const EQUIPMENT_COLUMNS = {
  name: ["name", "название", "наименование"],
  model: ["model", "модель"],
  equipment_type: ["type", "equipment type", "тип"],
  method: ["method", "метод"],
  serial_number: ["serial number", "serial", "серийный номер", "заводской номер", "зав"],
  inventory_number: ["inventory number", "inventory", "инвентарный номер", "инв"],
  status: ["status", "статус"],
  location: ["location", "место", "расположение"],
  calibrated_on: ["calibrated on", "calibration date", "дата калибровки", "дата поверки"],
  next_due_on: ["next due on", "next due", "due date", "срок следующей", "следующая калибровка", "следующая поверка", "действует до"],
  calibration_organization: ["calibration organization", "organization", "организация"],
  calibration_certificate: ["calibration certificate", "certificate", "номер сертификата", "сертификат", "свидетельство"],
} satisfies Record<string, string[]>;
export type EquipmentImport = Record<keyof typeof EQUIPMENT_COLUMNS, string>;

export const PERSONNEL_COLUMNS = {
  full_name: ["full name", "name", "фио", "сотрудник"],
  position: ["position", "должность"],
  method: ["method", "метод"],
  level: ["level", "уровень"],
  sector: ["sector", "сектор"],
  certificate_number: ["certificate number", "certificate", "номер сертификата", "сертификат", "удостоверение"],
  issued_on: ["issued on", "issue date", "дата выдачи", "выдан"],
  expires_on: ["expires on", "expiry date", "valid until", "дата окончания", "действует до"],
  certification_body: ["certification body", "body", "орган сертификации", "орган"],
} satisfies Record<string, string[]>;
export type PersonnelImport = Record<keyof typeof PERSONNEL_COLUMNS, string>;

export type Checked<T> = { rows: ImportRow<T>[]; problems: string[] };

function read<F extends string>(matrix: Matrix, aliases: Record<F, string[]>, required: F[], titles: Record<F, string>) {
  const problems: string[] = [];
  const [header, ...body] = matrix;
  const { index, unknown } = columns(header ?? [], aliases);
  for (const f of required) if (index[f] === undefined) problems.push(tx("Нет обязательного столбца «{0}»", titles[f]));
  if (unknown.length) problems.push(tx("Столбцы не распознаны и будут пропущены: {0}", unknown.join(", ")));
  const lines = body
    .map((cells, i) => ({ line: i + 2, cells }))
    .filter(({ cells }) => cells.some((c) => text(c) !== ""));
  const get = (cells: unknown[], f: F) => { const i = index[f]; return i === undefined ? "" : text(cells[i]); };
  const raw = (cells: unknown[], f: F) => { const i = index[f]; return i === undefined ? "" : cells[i]; };
  return { problems, lines, get, raw, fatal: required.some((f) => index[f] === undefined) };
}

function date(value: unknown, title: string, errors: string[], required = false): string {
  const d = normalizeDate(value);
  if (d === null) { errors.push(tx("{0}: дата не распознана (нужно ГГГГ-ММ-ДД или ДД.ММ.ГГГГ)", title)); return ""; }
  if (!d && required) errors.push(tx("{0}: не заполнено", title));
  return d;
}

const EQ_TITLES: Record<keyof EquipmentImport, string> = {
  name: "name", model: "model", equipment_type: "type", method: "method", serial_number: "serial_number", inventory_number: "inventory_number",
  status: "status", location: "location", calibrated_on: "calibrated_on", next_due_on: "next_due_on",
  calibration_organization: "calibration_organization", calibration_certificate: "calibration_certificate",
};

/** Equipment rows with every problem listed per row; `existing` are inventory and serial numbers already in the register. */
export function checkEquipment(matrix: Matrix, existing: { inventory: string[]; serial: string[] } = { inventory: [], serial: [] }): Checked<EquipmentImport> {
  const { problems, lines, get, raw, fatal } = read<keyof EquipmentImport>(matrix, EQUIPMENT_COLUMNS, ["name"], EQ_TITLES);
  if (fatal) return { rows: [], problems };
  const seenInv = new Set(existing.inventory.map(key).filter(Boolean));
  const seenSer = new Set(existing.serial.map(key).filter(Boolean));
  const rows = lines.map(({ line, cells }) => {
    const errors: string[] = [];
    const name = get(cells, "name");
    if (!name) errors.push(tx("Название: не заполнено"));
    const m = get(cells, "method");
    const method = m ? METHOD_ALIASES[key(m)] : undefined;
    if (m && !method) errors.push(tx("Метод «{0}»: допустимо {1}", m, METHODS.join(", ")));
    const st = get(cells, "status");
    const status = STATE_ALIASES[key(st)];
    if (!status) errors.push(tx("Статус «{0}»: допустимо {1}", st, EQUIPMENT_STATES.join(", ")));
    const calibrated_on = date(raw(cells, "calibrated_on"), tx("Дата калибровки"), errors);
    const next_due_on = date(raw(cells, "next_due_on"), tx("Срок следующей"), errors);
    if (next_due_on && !calibrated_on) errors.push(tx("Срок следующей указан без даты калибровки"));
    if (calibrated_on && next_due_on && next_due_on < calibrated_on) errors.push(tx("Срок следующей раньше даты калибровки"));
    const inventory_number = get(cells, "inventory_number");
    const serial_number = get(cells, "serial_number");
    if (inventory_number) {
      if (seenInv.has(key(inventory_number))) errors.push(tx("Инвентарный номер «{0}» уже есть в реестре или повторяется в файле", inventory_number));
      seenInv.add(key(inventory_number));
    }
    if (serial_number) {
      if (seenSer.has(key(serial_number))) errors.push(tx("Серийный номер «{0}» уже есть в реестре или повторяется в файле", serial_number));
      seenSer.add(key(serial_number));
    }
    const values: EquipmentImport = {
      name, model: get(cells, "model"), equipment_type: get(cells, "equipment_type"), method: method ?? "", serial_number, inventory_number,
      status: status ?? "", location: get(cells, "location"), calibrated_on, next_due_on,
      calibration_organization: get(cells, "calibration_organization"), calibration_certificate: get(cells, "calibration_certificate"),
    };
    return { line, values, errors };
  });
  return { rows, problems };
}

const PER_TITLES: Record<keyof PersonnelImport, string> = {
  full_name: "full_name", position: "position", method: "method", level: "level", sector: "sector", certificate_number: "certificate_number",
  issued_on: "issued_on", expires_on: "expires_on", certification_body: "certification_body",
};

/** Personnel rows; a row may carry one certificate, several rows with the same name add several certificates to one person. */
/** Key of a certificate for duplicate checks: person, method and number. */
export const certificateKey = (fullName: string, method: string, number: string) => `${key(fullName)}|${method}|${key(number)}`;

export function checkPersonnel(matrix: Matrix, existing: string[] = []): Checked<PersonnelImport> {
  const { problems, lines, get, raw, fatal } = read<keyof PersonnelImport>(matrix, PERSONNEL_COLUMNS, ["full_name"], PER_TITLES);
  if (fatal) return { rows: [], problems };
  const seenCert = new Set<string>();
  const known = new Set(existing);
  const rows = lines.map(({ line, cells }) => {
    const errors: string[] = [];
    const full_name = get(cells, "full_name");
    if (full_name.length < 2) errors.push(tx("ФИО: не заполнено"));
    const m = get(cells, "method");
    const lv = get(cells, "level");
    const certificate_number = get(cells, "certificate_number");
    const hasCert = [m, lv, certificate_number, text(raw(cells, "issued_on")), text(raw(cells, "expires_on"))].some(Boolean);
    let method = "", level = "", issued_on = "", expires_on = "";
    if (hasCert) {
      method = METHOD_ALIASES[key(m)] ?? "";
      if (!method) errors.push(m ? tx("Метод «{0}»: допустимо {1}", m, METHODS.join(", ")) : tx("Метод: не заполнен"));
      level = /^[123]$/.test(lv) ? lv : "";
      if (!level) errors.push(lv ? tx("Уровень «{0}»: допустимо 1, 2, 3", lv) : tx("Уровень: не заполнен"));
      if (!certificate_number) errors.push(tx("Номер сертификата: не заполнен"));
      issued_on = date(raw(cells, "issued_on"), tx("Дата выдачи"), errors, true);
      expires_on = date(raw(cells, "expires_on"), tx("Дата окончания"), errors, true);
      if (issued_on && expires_on && expires_on < issued_on) errors.push(tx("Дата окончания раньше даты выдачи"));
      const k = certificateKey(full_name, method, certificate_number);
      if (certificate_number && known.has(k)) errors.push(tx("Такой сертификат уже есть в реестре"));
      else if (certificate_number && seenCert.has(k)) errors.push(tx("Сертификат повторяется в файле"));
      seenCert.add(k);
    }
    const values: PersonnelImport = {
      full_name, position: get(cells, "position"), method, level, sector: hasCert ? get(cells, "sector") : "",
      certificate_number: hasCert ? certificate_number : "", issued_on, expires_on, certification_body: hasCert ? get(cells, "certification_body") : "",
    };
    return { line, values, errors };
  });
  return { rows, problems };
}

/** CSV text for export: every value quoted when needed, BOM so that Excel reads UTF-8. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][], sep = ";"): string {
  const cell = (v: string | number | null | undefined) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /["\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `\uFEFF${[header, ...rows].map((r) => r.map(cell).join(sep)).join("\r\n")}\r\n`;
}
