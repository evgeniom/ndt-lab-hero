import { tx } from "@/lib/i18n";
/** Deadline rules shared by the equipment, personnel, test and dashboard screens. The database enforces the same rules. */
export const METHODS = ["VT", "RT", "PT", "MT", "UT"] as const;
export type Method = (typeof METHODS)[number];
export const TEST_METHODS = ["VT", "RT"] as const;
export type TestMethod = (typeof TEST_METHODS)[number];

export const METHOD_TITLE: Record<Method, string> = {
  VT: tx("Визуальный контроль (VT)"),
  RT: tx("Радиографический контроль (RT)"),
  PT: tx("Капиллярный контроль (PT)"),
  MT: tx("Магнитопорошковый контроль (MT)"),
  UT: tx("Ультразвуковой контроль (UT)"),
};

export const EQUIPMENT_STATES = ["in_service", "out_of_service", "in_calibration", "retired"] as const;
export type EquipmentState = (typeof EQUIPMENT_STATES)[number];
export const EQUIPMENT_STATE_TITLE: Record<EquipmentState, string> = {
  in_service: tx("В эксплуатации"),
  out_of_service: tx("Не используется"),
  in_calibration: tx("На калибровке"),
  retired: tx("Выведено"),
};

export type Due = "valid" | "soon" | "overdue" | "none" | "out";
export const DUE_TITLE: Record<Due, string> = {
  valid: tx("Действует"),
  soon: tx("Скоро истекает"),
  overdue: tx("Просрочено"),
  none: tx("Нет калибровки"),
  out: tx("Выведено"),
};
export const DUE_TONE: Record<Due, string> = {
  valid: "bg-green/15 text-green",
  soon: "bg-yellow/20 text-yellow",
  overdue: "bg-red/15 text-red",
  none: "bg-red/15 text-red",
  out: "bg-muted text-muted-foreground",
};

export const todayIso = () => new Date().toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
/** 2026-03-09 -> 09.03.2026 */
export const showDate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join(".") : "—");

export type CalibrationLike = { equipment_id: string; calibrated_on: string; next_due_on: string | null; result: string };
export type CertificateLike = { personnel_id: string; method: string; issued_on: string; expires_on: string };

export function latestCalibration<T extends CalibrationLike>(cals: T[], equipmentId: string): T | undefined {
  let best: T | undefined;
  for (const c of cals) if (c.equipment_id === equipmentId && (!best || c.calibrated_on > best.calibrated_on)) best = c;
  return best;
}

export function dueOf(date: string | null | undefined, warnDays: number, on = todayIso()): Exclude<Due, "out"> {
  if (!date) return "none";
  const left = daysBetween(on, date);
  if (left < 0) return "overdue";
  return left <= warnDays ? "soon" : "valid";
}

/** Register status of a piece of equipment: withdrawn first, then by its latest calibration. */
export function equipmentDue(state: string, latest: CalibrationLike | undefined, warnDays: number, on = todayIso()): Due {
  if (state === "retired") return "out";
  return dueOf(latest?.next_due_on, warnDays, on);
}

/** May this equipment be used for a test on that date? Same rule as the database. */
export function equipmentUsableOn(eq: { id: string; status: string }, cals: CalibrationLike[], date: string): boolean {
  if (eq.status !== "in_service") return false;
  return cals.some((c) => c.equipment_id === eq.id && c.result === "pass" && c.calibrated_on <= date && !!c.next_due_on && c.next_due_on >= date);
}

/** May this person perform a test of that method on that date? Same rule as the database. */
export function personUsableOn(personId: string, certs: CertificateLike[], method: string, date: string): boolean {
  return certs.some((c) => c.personnel_id === personId && c.method === method && c.issued_on <= date && c.expires_on >= date);
}

/** Certificates that still matter: the latest one per person and method. */
export function currentCertificates<T extends CertificateLike>(certs: T[]): T[] {
  const best = new Map<string, T>();
  for (const c of certs) {
    const k = `${c.personnel_id}:${c.method}`;
    const b = best.get(k);
    if (!b || c.expires_on > b.expires_on) best.set(k, c);
  }
  return [...best.values()];
}

/** Next free protocol number of a method for the year, e.g. VT-0003/26. */
export function nextProtocolNumber(method: string, existing: string[], on = todayIso()): string {
  const yy = on.slice(2, 4);
  const re = new RegExp(`^${method.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)/${yy}$`);
  let max = 0;
  for (const n of existing) {
    const m = re.exec(n);
    if (m?.[1]) max = Math.max(max, Number(m[1]));
  }
  return `${method}-${String(max + 1).padStart(4, "0")}/${yy}`;
}
