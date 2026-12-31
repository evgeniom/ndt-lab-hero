import { describe, expect, it } from "vitest";
import { certificateKey, checkEquipment, checkPersonnel, normalizeDate, parseCsv, toCsv } from "./table-import";
import { setCurrentLang } from "./i18n";

// Messages are checked in the source language (Russian), so a change of the default interface language does not affect these tests.
setCurrentLang("ru");

describe("reading tables", () => {
  it("reads ; and , separated CSV with quotes and a BOM", () => {
    expect(parseCsv('\uFEFFname;model\r\n"Gauge; set";"A ""B"""\r\n\r\n')).toEqual([["name", "model"], ["Gauge; set", 'A "B"']]);
    expect(parseCsv("name,model\nX,Y")).toEqual([["name", "model"], ["X", "Y"]]);
  });
  it("accepts ISO and day-first dates and Excel dates, refuses impossible ones", () => {
    expect(normalizeDate("2026-03-09")).toBe("2026-03-09");
    expect(normalizeDate("09.03.2026")).toBe("2026-03-09");
    expect(normalizeDate("9/3/2026")).toBe("2026-03-09");
    expect(normalizeDate(new Date(Date.UTC(2026, 2, 9)))).toBe("2026-03-09");
    expect(normalizeDate("")).toBe("");
    expect(normalizeDate("31.02.2026")).toBeNull();
    expect(normalizeDate("soon")).toBeNull();
  });
});

describe("equipment import", () => {
  const header = ["name", "model", "method", "serial_number", "inventory_number", "status", "calibrated_on", "next_due_on"];
  it("valid rows are normalized", () => {
    const r = checkEquipment([header, ["Gauge", "G-1", "вик", "S1", "I1", "", "01.02.2026", "2027-02-01"]]);
    expect(r.problems).toEqual([]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]?.errors).toEqual([]);
    expect(r.rows[0]?.values).toMatchObject({ name: "Gauge", method: "VT", status: "in_service", calibrated_on: "2026-02-01", next_due_on: "2027-02-01" });
  });
  it("every bad row carries its file line and all of its errors", () => {
    const r = checkEquipment([header,
      ["", "G-1", "VT", "S1", "I1", "", "", ""],
      ["Meter", "", "XX", "S2", "I2", "broken", "2026-13-01", ""],
      ["Viewer", "", "RT", "S3", "I3", "retired", "2026-05-01", "2026-04-01"],
      ["", "", "", "", "", "", "", ""],
      ["Yoke", "", "MT", "S3", "I0", "", "", "2026-04-01"],
      ["Good", "", "", "S9", "I9", "in_calibration", "", ""],
    ], { inventory: ["i0"], serial: [] });
    expect(r.rows.map((x) => x.line)).toEqual([2, 3, 4, 6, 7]);
    expect(r.rows.map((x) => x.errors.length)).toEqual([1, 3, 1, 3, 0]);
    expect(r.rows[0]?.errors[0]).toContain("Название");
    expect(r.rows[1]?.errors.join(" | ")).toMatch(/Метод «XX».*Статус «broken».*Дата калибровки/);
    expect(r.rows[2]?.errors[0]).toBe("Срок следующей раньше даты калибровки");
    expect(r.rows[3]?.errors.join(" | ")).toMatch(/без даты калибровки.*Инвентарный номер «I0».*Серийный номер «S3»/);
    expect(r.rows[4]?.values.status).toBe("in_calibration");
  });
  it("a file without the name column is refused as a whole", () => {
    const r = checkEquipment([["model", "serial"], ["A", "B"]]);
    expect(r.rows).toEqual([]);
    expect(r.problems[0]).toContain("name");
  });
});

describe("personnel import", () => {
  const header = ["full_name", "position", "method", "level", "certificate_number", "issued_on", "expires_on"];
  it("a person with and without a certificate", () => {
    const r = checkPersonnel([header, ["Jan Nowy", "Technician", "rt", "2", "C-1", "2025-01-01", "01.01.2030"], ["Ewa Nowa", "Manager", "", "", "", "", ""]]);
    expect(r.rows.map((x) => x.errors)).toEqual([[], []]);
    expect(r.rows[0]?.values).toMatchObject({ method: "RT", level: "2", issued_on: "2025-01-01", expires_on: "2030-01-01" });
    expect(r.rows[1]?.values.method).toBe("");
  });
  it("certificate errors are reported per row", () => {
    const r = checkPersonnel([header,
      ["Jan Nowy", "", "ET", "5", "", "2025-01-01", "2024-01-01"],
      ["", "", "", "", "", "", ""],
      ["A", "", "VT", "1", "C-2", "", "2030-01-01"],
      ["Jan Nowy", "", "VT", "1", "C-3", "2025-01-01", "2030-01-01"],
      ["Jan Nowy", "", "VT", "1", "C-3", "2025-01-01", "2030-01-01"],
    ]);
    expect(r.rows.map((x) => x.line)).toEqual([2, 4, 5, 6]);
    expect(r.rows[0]?.errors).toHaveLength(4);
    expect(r.rows[1]?.errors).toEqual(["ФИО: не заполнено", "Дата выдачи: не заполнено"]);
    expect(r.rows[2]?.errors).toEqual([]);
    expect(r.rows[3]?.errors).toEqual(["Сертификат повторяется в файле"]);
  });
});

describe("personnel import against the register", () => {
  it("a certificate that is already in the register is refused", () => {
    const header = ["full_name", "method", "level", "certificate_number", "issued_on", "expires_on"];
    const r = checkPersonnel([header, ["Jan Nowy", "VT", "2", "C-1", "2025-01-01", "2030-01-01"], ["Jan Nowy", "RT", "2", "C-1", "2025-01-01", "2030-01-01"]], [certificateKey("jan nowy ", "VT", "c-1")]);
    expect(r.rows.map((x) => x.errors)).toEqual([["Такой сертификат уже есть в реестре"], []]);
  });
});

describe("export", () => {
  it("quotes separators and neutralizes formulas", () => {
    expect(toCsv(["a", "b"], [["x;y", '=1+1'], [null, 5]])).toBe('\uFEFFa;b\r\n"x;y";\'=1+1\r\n;5\r\n');
  });
});
