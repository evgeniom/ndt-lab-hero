import { currentLang, tx } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CheckCircle2, Download, FileText, Plus, Search, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Field, Modal, Pill, StatCard, downloadBlob, inputCls, useFlash } from "@/components/lab-ui";
import { supabase } from "@/integrations/supabase/client";
import { METHOD_TITLE, TEST_METHODS, equipmentUsableOn, nextProtocolNumber, personUsableOn, showDate, todayIso, type TestMethod } from "@/lib/deadlines";
import { db, dbErrorText, useRowAccess, useRows, type Protocol, type TestRow } from "@/lib/lab-rows";
import { PROTOCOL_FONT_URLS, type ProtocolPdfData } from "@/lib/protocol-pdf";
import { useAccess } from "@/lib/roles";
import { useSettings } from "@/lib/settings";
import { toCsv } from "@/lib/table-import";

export const Route = createFileRoute("/tests")({
  head: () => ({
    meta: [
      { title: tx("Журналы испытаний VT и RT — Lab Master") },
      { name: "description", content: tx("Журналы визуального (VT) и радиографического (RT) контроля: испытания, протоколы с версиями, утверждение руководителем и PDF.") },
      { property: "og:title", content: tx("Журналы испытаний VT и RT — Lab Master") },
      { property: "og:description", content: tx("Испытания, протоколы с версиями и PDF-отчёты лаборатории НК.") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TestsPage,
});

type Form = { method: TestMethod; tested_on: string; object: string; customer: string; standard: string; personnel_id: string; equipment_id: string; result: string; notes: string };
type Content = { method?: string; object?: string; tested_on?: string; performer?: string; equipment?: string; result?: string | null; customer?: string; standard?: string; notes?: string };
const STANDARD: Record<TestMethod, string> = { VT: "EN ISO 17637", RT: "EN ISO 17636-1" };
const newForm = (method: TestMethod): Form => ({ method, tested_on: todayIso(), object: "", customer: "", standard: STANDARD[method], personnel_id: "", equipment_id: "", result: "", notes: "" });
const str = (v: unknown) => (typeof v === "string" ? v : "");
const detailsOf = (t: TestRow) => (t.details && typeof t.details === "object" && !Array.isArray(t.details) ? t.details : {}) as Record<string, unknown>;
const contentOf = (p: Protocol) => (p.content && typeof p.content === "object" && !Array.isArray(p.content) ? p.content : {}) as Content;
const RESULT: Record<string, string> = { accept: tx("Годен"), reject: tx("Брак") };
const PROTOCOL_STATE: Record<string, string> = { draft: tx("Черновик"), approved: tx("Утверждён"), superseded: tx("Заменён новой версией") };

function TestsPage() {
  const { canWrite, isHead, labId } = useRowAccess();
  const { labName, accreditationNumber } = useAccess();
  const settings = useSettings(labId);
  const tests = useRows("tests");
  const protocols = useRows("protocols");
  const personnel = useRows("personnel");
  const certificates = useRows("certificates");
  const equipment = useRows("equipment");
  const calibrations = useRows("calibrations");
  const [flashNode, flash] = useFlash();
  const [tab, setTab] = useState<"all" | TestMethod>("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<{ id: string | null; form: Form } | null>(null);
  const [number, setNumber] = useState("");
  const [fix, setFix] = useState<{ reason: string; object: string; result: string; notes: string } | null>(null);
  const [pdf, setPdf] = useState<{ url: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const chainOf = (testId: string) => protocols.rows.filter((p) => p.test_id === testId).sort((a, b) => b.version - a.version);
  const personName = (id: string | null) => personnel.rows.find((p) => p.id === id)?.full_name ?? "—";
  const equipmentName = (id: string | null) => { const e = equipment.rows.find((x) => x.id === id); return e ? [e.name, e.model, e.inventory_number && `(${e.inventory_number})`].filter(Boolean).join(" ") : "—"; };
  const snapshot = (f: Form): Content => ({ method: f.method, object: f.object.trim(), tested_on: f.tested_on, performer: personName(f.personnel_id), equipment: equipmentName(f.equipment_id), result: f.result || null, customer: f.customer.trim(), standard: f.standard.trim(), notes: f.notes.trim() });

  const view = useMemo(() => tests.rows.map((t) => {
    const chain = protocols.rows.filter((p) => p.test_id === t.id).sort((a, b) => b.version - a.version);
    const head = chain[0];
    const result = (head && contentOf(head).result) || t.result;
    const state = !head ? tx("Без протокола") : head.status === "draft" ? (head.version > 1 ? tx("Исправление на утверждении") : tx("Протокол на утверждении")) : tx("Протокол утверждён");
    return { t, head, result, state };
  }).sort((a, b) => b.t.tested_on.localeCompare(a.t.tested_on) || b.t.created_at.localeCompare(a.t.created_at)), [tests.rows, protocols.rows]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return view.filter(({ t, head }) => (tab === "all" || t.method === tab) && (!q || t.object.toLowerCase().includes(q) || (head?.protocol_number ?? "").toLowerCase().includes(q)));
  }, [view, tab, query]);
  const stats = useMemo(() => ({
    total: view.length,
    noProtocol: view.filter((v) => !v.head).length,
    waiting: view.filter((v) => v.head?.status === "draft").length,
    approved: view.filter((v) => v.head?.status === "approved").length,
  }), [view]);

  const current = open?.id ? tests.rows.find((t) => t.id === open.id) : undefined;
  const chain = current ? chainOf(current.id) : [];
  const head = chain[0];
  const locked = !!current && current.status === "approved";
  const editable = canWrite && !locked;
  const reloadAll = () => Promise.all([tests.reload(), protocols.reload()]);
  const set = (patch: Partial<Form>) => setOpen((s) => (s ? { ...s, form: { ...s.form, ...patch } } : s));
  const close = () => { setOpen(null); setFix(null); setPdf(null); };
  const show = (t: TestRow) => {
    const d = detailsOf(t);
    setFix(null); setPdf(null);
    setNumber(nextProtocolNumber(`${settings.protocolPrefix ? `${settings.protocolPrefix}-` : ""}${t.method}`, protocols.rows.map((p) => p.protocol_number)));
    setOpen({ id: t.id, form: { method: t.method as TestMethod, tested_on: t.tested_on, object: t.object, customer: str(d["customer"]), standard: str(d["standard"]), personnel_id: t.personnel_id ?? "", equipment_id: t.equipment_id ?? "", result: t.result ?? "", notes: str(d["notes"]) } });
  };

  const people = open ? personnel.rows.map((p) => ({ p, ok: personUsableOn(p.id, certificates.rows, open.form.method, open.form.tested_on) })) : [];
  const devices = open ? equipment.rows.filter((e) => !e.method || e.method === open.form.method || e.id === open.form.equipment_id).map((e) => ({ e, ok: equipmentUsableOn(e, calibrations.rows, open.form.tested_on) })) : [];

  const saveTest = async () => {
    if (!open || !labId) return;
    const f = open.form;
    if (!f.object.trim()) { flash(tx("Укажите объект контроля"), true); return; }
    if (!f.personnel_id || !f.equipment_id) { flash(tx("Выберите исполнителя и оборудование"), true); return; }
    const row = { method: f.method, tested_on: f.tested_on, object: f.object.trim(), personnel_id: f.personnel_id, equipment_id: f.equipment_id, result: f.result || null, details: { customer: f.customer.trim(), standard: f.standard.trim(), notes: f.notes.trim() } };
    setBusy(true);
    const res = open.id
      ? await db.from("tests").update(row).eq("id", open.id).select("id")
      : await db.from("tests").insert({ ...row, lab_id: labId }).select("id");
    let err = dbErrorText(res.error) ?? (res.data?.length ? null : tx("Недостаточно прав для этого действия"));
    if (!err && head?.status === "draft" && head.version === 1) err = dbErrorText((await db.from("protocols").update({ content: snapshot(f) }).eq("id", head.id)).error);
    setBusy(false);
    if (err) { flash(err, true); return; }
    flash(open.id ? tx("Испытание сохранено") : tx("Испытание записано в журнал"));
    await reloadAll();
    if (!open.id) {
      const id = (res.data as { id: string }[])[0]?.id ?? null;
      setNumber(nextProtocolNumber(`${settings.protocolPrefix ? `${settings.protocolPrefix}-` : ""}${f.method}`, protocols.rows.map((p) => p.protocol_number)));
      setOpen({ id, form: f });
    }
  };
  const run = async (action: PromiseLike<{ error: { code?: string; message: string } | null }>, done: string) => {
    setBusy(true);
    const { error } = await action;
    setBusy(false);
    const err = dbErrorText(error);
    if (err) { flash(err, true); return false; }
    flash(done);
    await reloadAll();
    return true;
  };
  const createProtocol = async () => {
    if (!current || !open || !labId) return;
    if (!number.trim()) { flash(tx("Укажите номер протокола"), true); return; }
    await run(db.from("protocols").insert({ lab_id: labId, test_id: current.id, protocol_number: number.trim(), content: snapshot(open.form) }), tx("Протокол создан и ждёт утверждения руководителем"));
  };
  const approve = async (p: Protocol) => {
    if (!open) return;
    const patch = p.version === 1 ? { status: "approved", content: snapshot(open.form) } : { status: "approved" };
    await run(db.from("protocols").update(patch).eq("id", p.id), tx("Протокол {0} утверждён", p.protocol_number));
  };
  const dropDraft = (p: Protocol) => run(db.from("protocols").update({ deleted_at: new Date().toISOString() }).eq("id", p.id), tx("Черновик протокола удалён"));
  const correct = async (p: Protocol) => {
    if (!fix || !labId) return;
    if (!fix.reason.trim()) { flash(tx("Укажите причину исправления"), true); return; }
    const ok = await run(db.from("protocols").insert({
      lab_id: labId, test_id: p.test_id, protocol_number: p.protocol_number, version: p.version + 1, previous_version_id: p.id, correction_reason: fix.reason.trim(),
      content: { ...contentOf(p), object: fix.object.trim(), result: fix.result || null, notes: fix.notes.trim() },
    }), tx("Создана версия {0}; прежняя останется в журнале и будет заменена после утверждения", p.version + 1));
    if (ok) setFix(null);
  };
  const makePdf = async (p: Protocol) => {
    setBusy(true);
    try {
      const c = contentOf(p);
      const data: ProtocolPdfData = {
        method: (c.method === "RT" ? "RT" : "VT"), labName, accreditation: accreditationNumber, number: p.protocol_number, version: p.version,
        status: p.status as ProtocolPdfData["status"], testedOn: c.tested_on ?? "", object: c.object ?? "", customer: c.customer ?? "", standard: c.standard ?? "",
        performer: c.performer ?? "", equipment: c.equipment ?? "", result: c.result === "accept" || c.result === "reject" ? c.result : null, notes: c.notes ?? "",
        correctionReason: p.correction_reason, approvedByName: p.approved_by_name, approvedAt: p.approved_at,
      };
      const [{ buildProtocolPdf }, regular, bold] = await Promise.all([
        import("@/lib/protocol-pdf"),
        fetch(PROTOCOL_FONT_URLS.regular).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("font")))),
        fetch(PROTOCOL_FONT_URLS.bold).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("font")))),
      ]);
      const bytes = await buildProtocolPdf(data, { regular, bold }, currentLang());
      const blob = new Blob([bytes.slice().buffer], { type: "application/pdf" });
      const name = `${p.protocol_number.replace(/[^\w.-]+/g, "_")}_v${p.version}.pdf`;
      if (pdf) URL.revokeObjectURL(pdf.url);
      setPdf({ url: URL.createObjectURL(blob), name });
      downloadBlob(blob, name);
      void supabase.rpc("log_export", { _entity_type: "protocols", _count: 1 });
    } catch { flash(tx("Не удалось сформировать PDF"), true); }
    setBusy(false);
  };
  const exportCsv = () => {
    const header = ["protocol_number", "version", "protocol_status", "method", "tested_on", "object", "performer", "equipment", "result"];
    const data = rows.map(({ t, head: h, result }) => [h?.protocol_number, h?.version, h ? PROTOCOL_STATE[h.status] : "", t.method, t.tested_on, t.object, personName(t.personnel_id), equipmentName(t.equipment_id), result ? RESULT[result] : ""]);
    downloadBlob(new Blob([toCsv(header, data, settings.exportSeparator)], { type: "text/csv;charset=utf-8" }), `test-journal-${todayIso()}.csv`);
    void supabase.rpc("log_export", { _entity_type: "tests", _count: data.length });
  };

  return (
    <AppShell active={tx("Журнал испытаний")} breadcrumb={tx("Журналы VT и RT")} searchPlaceholder={tx("Поиск по журналу — в поле над таблицей")}>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">{tx("Журналы испытаний VT и RT")}</h1>
          <p className="text-xs text-muted-foreground">{tx("Исполнитель — только с действующим сертификатом метода, оборудование — только с действующей калибровкой. Протокол утверждает руководитель лаборатории; утверждённый протокол не меняется.")}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="outline" onClick={exportCsv}><Download className="size-3.5" />{tx("Экспорт журнала")}</Button>
          {canWrite && TEST_METHODS.map((m) => <Button key={m} size="sm" onClick={() => { setFix(null); setPdf(null); setOpen({ id: null, form: newForm(m) }); }}><Plus className="size-3.5" />{tx("Испытание")} {m}</Button>)}
        </div>
      </div>

      <section className="mb-4 grid grid-cols-4 gap-3">
        <StatCard label={tx("Испытаний в журнале")} value={stats.total} />
        <StatCard label={tx("Без протокола")} value={stats.noProtocol} />
        <StatCard label={tx("Ждут утверждения")} value={stats.waiting} tone="text-yellow" note={tx("утверждает руководитель")} />
        <StatCard label={tx("Протоколов утверждено")} value={stats.approved} tone="text-green" />
      </section>

      <div className="mb-3 flex items-center gap-2">
        <div className="flex rounded-sm border bg-card p-0.5">{(["all", ...TEST_METHODS] as const).map((m) => <Button key={m} size="sm" variant={tab === m ? "secondary" : "ghost"} className="h-7 text-xs" onClick={() => setTab(m)}>{m === "all" ? tx("Все") : tx("Журнал {0}", m)}</Button>)}</div>
        <div className="relative w-72"><Search className="absolute left-2.5 top-2 size-4 text-muted-foreground" /><input aria-label={tx("Поиск по журналу")} className={`${inputCls} pl-8`} placeholder={tx("Объект или номер протокола…")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <span className="ml-auto text-xs text-muted-foreground">{tx("Показано")} {rows.length} {tx("из")} {view.length}</span>
      </div>

      <div className="overflow-hidden rounded-sm border bg-card shadow-panel">
        <table className="w-full text-xs">
          <thead className="bg-muted/60 text-[10px] uppercase text-muted-foreground"><tr>{[tx("Протокол"), tx("Дата"), tx("Метод"), tx("Объект"), tx("Исполнитель"), tx("Оборудование"), tx("Результат"), tx("Состояние")].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {!tests.ready && <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">{tx("Загрузка…")}</td></tr>}
            {tests.ready && rows.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">{view.length ? tx("Ничего не найдено") : tx("Журнал пуст. Создайте первое испытание VT или RT.")}</td></tr>}
            {rows.map(({ t, head: h, result, state }) => (
              <tr key={t.id} className="cursor-pointer border-t hover:bg-muted/40" onClick={() => show(t)}>
                <td className="px-3 py-2 font-mono">{h ? `${h.protocol_number}${h.version > 1 ? ` · v${h.version}` : ""}` : "—"}</td>
                <td className="px-3 py-2 tabular-nums">{showDate(t.tested_on)}</td>
                <td className="px-3 py-2 font-medium">{t.method}</td>
                <td className="px-3 py-2">{(h && contentOf(h).object) || t.object}</td>
                <td className="px-3 py-2">{personName(t.personnel_id)}</td>
                <td className="px-3 py-2">{equipmentName(t.equipment_id)}</td>
                <td className="px-3 py-2">{result ? <Pill tone={result === "accept" ? "bg-green/15 text-green" : "bg-red/15 text-red"}>{RESULT[result]}</Pill> : "—"}</td>
                <td className="px-3 py-2"><Pill tone={h?.status === "approved" ? "bg-green/15 text-green" : h ? "bg-yellow/20 text-yellow" : "bg-muted text-muted-foreground"}>{state}</Pill></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={!!open} onClose={close} wide title={open?.id ? tx("Испытание {0}", open.form.method) : tx("Новое испытание {0}", open?.form.method ?? "")} description={open ? METHOD_TITLE[open.form.method] : ""}>
        {open && (
          <div className="space-y-4">
            {locked && <div className="rounded-sm border bg-muted/40 px-3 py-2 text-xs">{tx("Протокол утверждён, поэтому испытание изменить нельзя. Исправление вносится новой версией протокола с причиной.")}</div>}
            <fieldset disabled={!editable} className="grid grid-cols-4 gap-3">
              <Field label={tx("Дата испытания")}><input type="date" className={inputCls} value={open.form.tested_on} onChange={(e) => set({ tested_on: e.target.value })} /></Field>
              <Field label={tx("Объект контроля")} className="col-span-3"><input className={inputCls} value={open.form.object} onChange={(e) => set({ object: e.target.value })} placeholder={tx("Например: трубопровод, сварной шов №…")} /></Field>
              <Field label={tx("Заказчик")} className="col-span-2"><input className={inputCls} value={open.form.customer} onChange={(e) => set({ customer: e.target.value })} /></Field>
              <Field label={tx("Стандарт / методика")} className="col-span-2"><input className={inputCls} value={open.form.standard} onChange={(e) => set({ standard: e.target.value })} /></Field>
              <Field label={tx("Исполнитель")} className="col-span-2" hint={tx("Доступны только сотрудники с действующим сертификатом {0} на дату испытания", open.form.method)}>
                <select className={inputCls} value={open.form.personnel_id} onChange={(e) => set({ personnel_id: e.target.value })}>
                  <option value="">{tx("Выберите исполнителя")}</option>
                  {people.map(({ p, ok }) => <option key={p.id} value={p.id} disabled={!ok}>{p.full_name}{ok ? "" : tx(" — нет действующего сертификата {0}", open.form.method)}</option>)}
                </select>
              </Field>
              <Field label={tx("Оборудование")} className="col-span-2" hint={tx("Доступно только оборудование в эксплуатации с действующей калибровкой на дату испытания")}>
                <select className={inputCls} value={open.form.equipment_id} onChange={(e) => set({ equipment_id: e.target.value })}>
                  <option value="">{tx("Выберите оборудование")}</option>
                  {devices.map(({ e, ok }) => <option key={e.id} value={e.id} disabled={!ok}>{equipmentName(e.id)}{ok ? "" : tx(" — нет действующей калибровки")}</option>)}
                </select>
              </Field>
              <Field label={tx("Результат")}><select className={inputCls} value={open.form.result} onChange={(e) => set({ result: e.target.value })}><option value="">{tx("Не оценён")}</option><option value="accept">{tx("Годен")}</option><option value="reject">{tx("Брак")}</option></select></Field>
              <Field label={tx("Наблюдения")} className="col-span-3"><input className={inputCls} value={open.form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
            </fieldset>
            {editable && <div className="flex justify-end"><Button size="sm" disabled={busy} onClick={() => void saveTest()}>{open.id ? tx("Сохранить испытание") : tx("Записать в журнал")}</Button></div>}

            {current && (
              <div className="border-t pt-3">
                <h3 className="mb-2 text-xs font-bold">{tx("Протокол")}</h3>
                {!head && (canWrite
                  ? <div className="flex items-end gap-2"><Field label={tx("Номер протокола")} className="w-56"><input className={inputCls} value={number} onChange={(e) => setNumber(e.target.value)} /></Field><Button size="sm" disabled={busy} onClick={() => void createProtocol()}><FileText className="size-3.5" />{tx("Создать протокол")}</Button></div>
                  : <p className="text-xs text-muted-foreground">{tx("Протокол ещё не создан.")}</p>)}
                {chain.length > 0 && (
                  <table className="w-full text-xs">
                    <thead className="text-[10px] uppercase text-muted-foreground"><tr>{[tx("Номер"), tx("Версия"), tx("Состояние"), tx("Утвердил"), tx("Дата утверждения"), tx("Причина исправления"), ""].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
                    <tbody>
                      {chain.map((p) => (
                        <tr key={p.id} className="border-t">
                          <td className="px-2 py-1.5 font-mono">{p.protocol_number}</td>
                          <td className="px-2 py-1.5">{p.version}</td>
                          <td className="px-2 py-1.5"><Pill tone={p.status === "approved" ? "bg-green/15 text-green" : p.status === "draft" ? "bg-yellow/20 text-yellow" : "bg-muted text-muted-foreground"}>{PROTOCOL_STATE[p.status]}</Pill></td>
                          <td className="px-2 py-1.5">{p.approved_by_name ?? "—"}</td>
                          <td className="px-2 py-1.5 tabular-nums">{showDate(p.approved_at)}</td>
                          <td className="px-2 py-1.5">{p.correction_reason ?? "—"}</td>
                          <td className="px-2 py-1.5"><div className="flex justify-end gap-1">
                            {p.status === "draft" && isHead && <Button size="sm" className="h-7" disabled={busy} onClick={() => void approve(p)}><CheckCircle2 className="size-3.5" />{tx("Утвердить")}</Button>}
                            {p.status === "draft" && canWrite && <Button size="sm" variant="ghost" className="h-7 px-1.5" title={tx("Удалить черновик протокола")} disabled={busy} onClick={() => void dropDraft(p)}><Trash2 className="size-3.5" /></Button>}
                            {p.status === "approved" && canWrite && <Button size="sm" variant="outline" className="h-7" onClick={() => { const c = contentOf(p); setFix({ reason: "", object: c.object ?? "", result: c.result ?? "", notes: c.notes ?? "" }); }}>{tx("Исправить")}</Button>}
                            <Button size="sm" variant="outline" className="h-7" disabled={busy} onClick={() => void makePdf(p)}><Download className="size-3.5" />PDF</Button>
                          </div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {head?.status === "draft" && !isHead && <p className="mt-2 text-xs text-muted-foreground">{tx("Протокол утверждает только руководитель лаборатории.")}</p>}
                {pdf && <p className="mt-2 text-xs">{tx("PDF готов:")} <a className="text-primary underline" href={pdf.url} download={pdf.name}>{tx("скачать")} {pdf.name}</a></p>}
                {fix && head?.status === "approved" && (
                  <div className="mt-3 grid grid-cols-4 items-end gap-2 rounded-sm border bg-muted/30 p-3">
                    <Field label={tx("Причина исправления")} className="col-span-4"><input className={inputCls} value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} placeholder={tx("Обязательно: что и почему исправляется")} /></Field>
                    <Field label={tx("Объект контроля")} className="col-span-2"><input className={inputCls} value={fix.object} onChange={(e) => setFix({ ...fix, object: e.target.value })} /></Field>
                    <Field label={tx("Результат")}><select className={inputCls} value={fix.result} onChange={(e) => setFix({ ...fix, result: e.target.value })}><option value="accept">{tx("Годен")}</option><option value="reject">{tx("Брак")}</option></select></Field>
                    <Field label={tx("Наблюдения")}><input className={inputCls} value={fix.notes} onChange={(e) => setFix({ ...fix, notes: e.target.value })} /></Field>
                    <div className="col-span-4 flex justify-end gap-2"><Button size="sm" variant="outline" onClick={() => setFix(null)}>{tx("Отмена")}</Button><Button size="sm" disabled={busy} onClick={() => void correct(head)}>{tx("Создать версию")} {head.version + 1}</Button></div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
      {flashNode}
    </AppShell>
  );
}
