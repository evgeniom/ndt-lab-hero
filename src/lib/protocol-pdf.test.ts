import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildProtocolPdf, type ProtocolPdfData } from "./protocol-pdf";

const base: ProtocolPdfData = {
  method: "VT", labName: "Example Lab", accreditation: "AB 0000", number: "VT-0001/26", version: 1, status: "approved",
  testedOn: "2026-05-05", object: "Pipeline P-101, weld W-12", customer: "Example Ltd", standard: "", performer: "Jan Nowy",
  equipment: "Videoscope VS-400 (LM-VT-01)", result: "accept", notes: "No indications.", correctionReason: null,
  approvedByName: "Head Example", approvedAt: "2026-05-06T10:00:00Z",
};

async function check(d: ProtocolPdfData) {
  const bytes = await buildProtocolPdf(d);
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
});
