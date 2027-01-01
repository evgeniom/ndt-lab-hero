import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildProtocolPdf, protocolPdfTexts, type ProtocolPdfData } from "./protocol-pdf";

const base: ProtocolPdfData = {
  method: "VT", labName: "Example Lab", accreditation: "AB 0000", number: "VT-0001/26", version: 1, status: "approved",
  testedOn: "2026-05-05", object: "Pipeline P-101, weld W-12", customer: "Example Ltd", standard: "", performer: "Jan Nowy",
  equipment: "Videoscope VS-400 (LM-VT-01)", result: "accept", notes: "No indications.", correctionReason: null,
  approvedByName: "Head Example", approvedAt: "2026-05-06T10:00:00Z",
};

async function check(d: ProtocolPdfData, lang?: "en" | "ru") {
  const bytes = await buildProtocolPdf(d, undefined, lang);
  expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(1);
  return pdf;
}

describe("protocol PDF", () => {
  it("VT template", async () => {
    expect((await check(base)).getTitle()).toBe("VISUAL TESTING REPORT VT-0001/26");
  });
  it("RT template, draft without an approver, with non-Latin text", async () => {
    const pdf = await check({ ...base, method: "RT", number: "RT-0002/26", status: "draft", result: null, approvedByName: null, approvedAt: null, performer: "Ян Новый", version: 2, correctionReason: "Fix" });
    expect(pdf.getTitle()).toBe("RADIOGRAPHIC TESTING REPORT RT-0002/26");
  });
  it("is generated in English unless another language is chosen", async () => {
    const t = protocolPdfTexts(base);
    expect(t.lang).toBe("en");
    expect(t.verdict).toBe("ACCEPTABLE");
    expect(t.testedOn).toBe("Date of test: 05 May 2026");
    expect(t.approvedAt).toBe("06 May 2026");
    expect(t.approvedByLabel).toBe("Approved by (Head of laboratory)");
    expect(t.signature).toBe("Signature");
    expect(protocolPdfTexts({ ...base, result: "reject" }, "en").verdict).toBe("REJECTED");
    expect(JSON.stringify(t)).not.toMatch(/[А-Яа-яЁё]/);
  });
  it("is generated in Russian when Russian is chosen", async () => {
    const t = protocolPdfTexts(base, "ru");
    expect(t.heading).toBe("ПРОТОКОЛ ВИЗУАЛЬНОГО КОНТРОЛЯ (VT)");
    expect(t.number).toBe("Протокол № VT-0001/26");
    expect(t.verdict).toBe("ГОДЕН");
    expect(protocolPdfTexts({ ...base, result: "reject" }, "ru").verdict).toBe("БРАК");
    expect(t.testedOn).toBe("Дата контроля: 05.05.2026");
    expect(t.approvedAt).toBe("06.05.2026");
    expect(t.signature).toBe("Подпись");
    expect(t.fields.map(([label]) => label)).toEqual(["Объект контроля", "Заказчик", "Метод контроля", "Стандарт / методика", "Контроль выполнил", "Средства измерений и шаблоны", "Результаты наблюдений"]);
    expect((await check(base, "ru")).getTitle()).toBe("ПРОТОКОЛ ВИЗУАЛЬНОГО КОНТРОЛЯ VT-0001/26");
    expect((await check({ ...base, method: "RT" }, "ru")).getTitle()).toBe("ПРОТОКОЛ РАДИОГРАФИЧЕСКОГО КОНТРОЛЯ VT-0001/26");
  });
  it("prints what the protocol stores as saved, in either language", () => {
    const stored = (lang: "en" | "ru") => { const t = protocolPdfTexts(base, lang); return [t.lab, t.approvedBy, ...t.fields.filter(([, v]) => !v.endsWith("(VT)")).map(([, v]) => v)]; };
    expect(stored("ru")).toEqual(stored("en"));
    expect(stored("en")).toContain("Pipeline P-101, weld W-12");
  });
  it("has different labels in the two languages, none left untranslated", () => {
    for (const method of ["VT", "RT"] as const) {
      const d: ProtocolPdfData = { ...base, method, status: "superseded", version: 2, correctionReason: "Fix", result: null };
      const en = protocolPdfTexts(d, "en"), ru = protocolPdfTexts(d, "ru");
      const labels = (t: typeof en) => [t.title, t.accreditation, t.number, t.version, t.testedOn, t.statusNote, ...t.fields.map(([l]) => l), t.resultLabel, t.verdict, t.approvedByLabel, t.approvedAtLabel, t.signature, t.footer];
      labels(en).forEach((text, i) => { expect(text).not.toMatch(/[А-Яа-яЁё]/); expect(labels(ru)[i]).toMatch(/[А-Яа-яЁё]/); });
    }
  });
});
