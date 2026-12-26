/** One simple PDF template per method (VT, RT) for a test protocol. Runs in the browser and in tests. */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

// Pointers: src/assets/fonts/NotoSans-*.ttf.asset.json
export const PROTOCOL_FONT_URLS = {
  regular: "/__l5e/assets-v1/f94d9f79-a6fb-4945-bd21-512ebb3aabe1/NotoSans-Regular.ttf",
  bold: "/__l5e/assets-v1/7fc18779-7b32-4727-abf9-727fab70041b/NotoSans-Bold.ttf",
};

export type ProtocolPdfData = {
  method: "VT" | "RT";
  labName: string;
  accreditation: string;
  number: string;
  version: number;
  status: "draft" | "approved" | "superseded";
  testedOn: string;
  object: string;
  customer: string;
  standard: string;
  performer: string;
  equipment: string;
  result: "accept" | "reject" | null;
  notes: string;
  correctionReason: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
};

const TEMPLATE = {
  VT: { title: "VISUAL TESTING REPORT", technique: "Direct visual testing", standard: "EN ISO 17637", equipment: "Instruments and gauges" },
  RT: { title: "RADIOGRAPHIC TESTING REPORT", technique: "Radiographic testing with film", standard: "EN ISO 17636-1", equipment: "Radiation source and film evaluation equipment" },
} as const;

const date = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join(".") : "—");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of (text || "—").split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(next, size) > width) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** Builds the PDF. Without `fonts` a built-in Latin font is used and other letters are shown as "?". */
export async function buildProtocolPdf(d: ProtocolPdfData, fonts?: { regular: ArrayBuffer | Uint8Array; bold: ArrayBuffer | Uint8Array }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  let regular: PDFFont;
  let bold: PDFFont;
  let clean = (s: string) => s;
  if (fonts) {
    const fontkit = (await import("@pdf-lib/fontkit")).default;
    pdf.registerFontkit(fontkit);
    regular = await pdf.embedFont(fonts.regular, { subset: true });
    bold = await pdf.embedFont(fonts.bold, { subset: true });
  } else {
    regular = await pdf.embedFont(StandardFonts.Helvetica);
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    clean = (s) => s.replace(/—/g, "-").replace(/[^\x20-\x7E\n]/g, "?");
  }
  const t = TEMPLATE[d.method];
  pdf.setTitle(`${t.title} ${d.number}`);
  const page: PDFPage = pdf.addPage([595.28, 841.89]);
  const left = 50, right = 545, width = right - left;
  const ink = rgb(0.1, 0.12, 0.16), soft = rgb(0.4, 0.43, 0.48), line = rgb(0.8, 0.82, 0.85);
  let y = 790;
  const put = (s: string, x: number, size: number, font = regular, color = ink) => page.drawText(clean(s), { x, y, size, font, color });
  const rule = () => { page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.7, color: line }); };

  put(d.labName || "Laboratory", left, 11, bold);
  y -= 13;
  put(`Accreditation: ${d.accreditation || "—"}`, left, 8, regular, soft);
  y -= 12; rule(); y -= 34;
  put(`${t.title} (${d.method})`, left, 16, bold);
  y -= 22;
  put(`Report No. ${d.number}`, left, 11, bold);
  put(`Version ${d.version}`, left + 220, 11);
  put(`Date of test: ${date(d.testedOn)}`, left + 330, 11);
  y -= 16;
  if (d.status !== "approved") {
    put(d.status === "draft" ? "DRAFT — NOT APPROVED" : "SUPERSEDED BY A LATER VERSION", left, 10, bold, rgb(0.75, 0.15, 0.15));
    y -= 16;
  }
  rule(); y -= 20;

  const field = (label: string, value: string) => {
    put(label, left, 9, regular, soft);
    const lines = wrap(clean(value), regular, 10, width - 150);
    for (const l of lines) { put(l, left + 150, 10); y -= 14; }
    y -= 6;
  };
  field("Test object", d.object);
  field("Customer", d.customer);
  field("Test method", `${t.technique} (${d.method})`);
  field("Standard / procedure", d.standard || t.standard);
  field("Performed by", d.performer);
  field(t.equipment, d.equipment);
  field("Observations", d.notes);
  if (d.version > 1) field("Reason for correction", d.correctionReason ?? "");
  y -= 4; rule(); y -= 26;

  put("RESULT", left, 9, regular, soft);
  const verdict = d.result === "accept" ? "ACCEPT" : d.result === "reject" ? "REJECT" : "NOT EVALUATED";
  put(verdict, left + 150, 14, bold, d.result === "reject" ? rgb(0.75, 0.15, 0.15) : d.result === "accept" ? rgb(0.1, 0.5, 0.25) : soft);
  y -= 30; rule(); y -= 40;

  put("Approved by (Head of laboratory)", left, 9, regular, soft);
  put(d.status === "draft" ? "—" : d.approvedByName || "—", left + 190, 11, bold);
  y -= 16;
  put("Date of approval", left, 9, regular, soft);
  put(d.status === "draft" ? "—" : date(d.approvedAt), left + 190, 10);
  y -= 34;
  page.drawLine({ start: { x: left + 190, y }, end: { x: left + 400, y }, thickness: 0.7, color: ink });
  y -= 11;
  put("Signature", left + 190, 8, regular, soft);

  y = 40;
  put("The results relate only to the object tested. Generated by Lab Master.", left, 7, regular, soft);
  return pdf.save();
}
