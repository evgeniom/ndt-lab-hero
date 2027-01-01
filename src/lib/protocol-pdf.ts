/** One simple PDF template per method (VT, RT) for a test protocol. Runs in the browser and in tests. */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { currentLang, fmtDate, tk, translateWith, type Lang } from "./i18n";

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

/**
 * Texts of the document. The Russian source text is the key, as in the cabinet; English texts are in i18n-en.ts.
 * Only these labels follow the language: what the protocol stores (object, observations, names) is printed as saved.
 */
const L = {
  title: { VT: tk("ПРОТОКОЛ ВИЗУАЛЬНОГО КОНТРОЛЯ"), RT: tk("ПРОТОКОЛ РАДИОГРАФИЧЕСКОГО КОНТРОЛЯ") },
  technique: { VT: tk("Прямой визуальный контроль"), RT: tk("Радиографический контроль на плёнку") },
  equipment: { VT: tk("Средства измерений и шаблоны"), RT: tk("Источник излучения и оборудование для расшифровки снимков") },
  standard: { VT: "EN ISO 17637", RT: "EN ISO 17636-1" },
  lab: tk("Лаборатория"),
  accreditation: tk("Аккредитация: {0}"),
  number: tk("Протокол № {0}"),
  version: tk("Версия {0}"),
  testedOn: tk("Дата контроля: {0}"),
  draft: tk("ЧЕРНОВИК — НЕ УТВЕРЖДЁН"),
  superseded: tk("ЗАМЕНЁН БОЛЕЕ ПОЗДНЕЙ ВЕРСИЕЙ"),
  object: tk("Объект контроля"),
  customer: tk("Заказчик"),
  method: tk("Метод контроля"),
  standardLabel: tk("Стандарт / методика"),
  performer: tk("Контроль выполнил"),
  notes: tk("Результаты наблюдений"),
  correction: tk("Причина исправления"),
  result: tk("РЕЗУЛЬТАТ"),
  accept: tk("Годен"),
  reject: tk("Брак"),
  notEvaluated: tk("Не оценено"),
  approvedBy: tk("Утвердил (руководитель лаборатории)"),
  approvedAt: tk("Дата утверждения"),
  signature: tk("Подпись"),
  footer: tk("Результаты относятся только к проверенному объекту. Сформировано в Lab Master."),
} as const;

/** Every text the document prints, in the given language. The builder draws exactly these. */
export function protocolPdfTexts(d: ProtocolPdfData, lang: Lang = currentLang()) {
  const t = (key: string, ...args: (string | number)[]) => translateWith(lang, key, ...args);
  const date = (iso: string | null) => fmtDate(iso, lang);
  const title = t(L.title[d.method]);
  return {
    lang,
    title,
    docTitle: `${title} ${d.number}`,
    lab: d.labName || t(L.lab),
    accreditation: t(L.accreditation, d.accreditation || "—"),
    heading: `${title} (${d.method})`,
    number: t(L.number, d.number),
    version: t(L.version, d.version),
    testedOn: t(L.testedOn, date(d.testedOn || null)),
    statusNote: d.status === "approved" ? null : t(d.status === "draft" ? L.draft : L.superseded),
    fields: [
      [t(L.object), d.object],
      [t(L.customer), d.customer],
      [t(L.method), `${t(L.technique[d.method])} (${d.method})`],
      [t(L.standardLabel), d.standard || L.standard[d.method]],
      [t(L.performer), d.performer],
      [t(L.equipment[d.method]), d.equipment],
      [t(L.notes), d.notes],
      ...(d.version > 1 ? [[t(L.correction), d.correctionReason ?? ""]] : []),
    ] as [string, string][],
    resultLabel: t(L.result),
    verdict: t(d.result === "accept" ? L.accept : d.result === "reject" ? L.reject : L.notEvaluated).toUpperCase(),
    approvedByLabel: t(L.approvedBy),
    approvedBy: d.status === "draft" ? "—" : d.approvedByName || "—",
    approvedAtLabel: t(L.approvedAt),
    approvedAt: d.status === "draft" ? "—" : date(d.approvedAt),
    signature: t(L.signature),
    footer: t(L.footer),
  };
}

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

/**
 * Builds the PDF in `lang`: the interface language at the moment of generation unless one is given.
 * Nothing is saved, so an approved protocol stays as it is. Without `fonts` a built-in Latin font is used and other letters are shown as "?".
 */
export async function buildProtocolPdf(d: ProtocolPdfData, fonts?: { regular: ArrayBuffer | Uint8Array; bold: ArrayBuffer | Uint8Array }, lang: Lang = currentLang()): Promise<Uint8Array> {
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
  const t = protocolPdfTexts(d, lang);
  pdf.setTitle(t.docTitle);
  pdf.setLanguage(lang);
  const page: PDFPage = pdf.addPage([595.28, 841.89]);
  const left = 50, right = 545, width = right - left;
  const ink = rgb(0.1, 0.12, 0.16), soft = rgb(0.4, 0.43, 0.48), line = rgb(0.8, 0.82, 0.85);
  let y = 790;
  const put = (s: string, x: number, size: number, font = regular, color = ink) => page.drawText(clean(s), { x, y, size, font, color });
  const rule = () => { page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.7, color: line }); };

  put(t.lab, left, 11, bold);
  y -= 13;
  put(t.accreditation, left, 8, regular, soft);
  y -= 12; rule(); y -= 34;
  put(t.heading, left, 16, bold);
  y -= 22;
  put(t.number, left, 11, bold);
  put(t.version, left + 220, 11);
  put(t.testedOn, left + 330, 11);
  y -= 16;
  if (t.statusNote) {
    put(t.statusNote, left, 10, bold, rgb(0.75, 0.15, 0.15));
    y -= 16;
  }
  rule(); y -= 20;

  const col = 160;
  for (const [label, value] of t.fields) {
    const labels = wrap(clean(label), regular, 9, col - 12);
    const values = wrap(clean(value), regular, 10, width - col);
    const top = y;
    labels.forEach((l, i) => { y = top - i * 12; put(l, left, 9, regular, soft); });
    values.forEach((l, i) => { y = top - i * 14; put(l, left + col, 10); });
    y = top - Math.max(labels.length * 12, values.length * 14) - 6;
  }
  y -= 4; rule(); y -= 26;

  put(t.resultLabel, left, 9, regular, soft);
  put(t.verdict, left + col, 14, bold, d.result === "reject" ? rgb(0.75, 0.15, 0.15) : d.result === "accept" ? rgb(0.1, 0.5, 0.25) : soft);
  y -= 30; rule(); y -= 40;

  put(t.approvedByLabel, left, 9, regular, soft);
  put(t.approvedBy, left + 200, 11, bold);
  y -= 16;
  put(t.approvedAtLabel, left, 9, regular, soft);
  put(t.approvedAt, left + 200, 10);
  y -= 34;
  page.drawLine({ start: { x: left + 200, y }, end: { x: left + 410, y }, thickness: 0.7, color: ink });
  y -= 11;
  put(t.signature, left + 200, 8, regular, soft);

  y = 40;
  put(t.footer, left, 7, regular, soft);
  return pdf.save();
}
