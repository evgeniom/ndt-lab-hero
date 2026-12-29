import { tx } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, Plus, Search, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Field, ImportDialog, Modal, Pill, StatCard, downloadBlob, inputCls, useFlash } from "@/components/lab-ui";
import { supabase } from "@/integrations/supabase/client";
import { DUE_TITLE, DUE_TONE, METHODS, currentCertificates, daysBetween, dueOf, showDate, todayIso } from "@/lib/deadlines";
import { db, dbErrorText, refreshReminders, useRowAccess, useRows, type Certificate } from "@/lib/lab-rows";
import { useAccess } from "@/lib/roles";
import { useSettings } from "@/lib/settings";
import { certificateKey, checkPersonnel, toCsv, type PersonnelImport } from "@/lib/table-import";

export const Route = createFileRoute("/personnel")({
  head: () => ({
    meta: [
      { title: tx("Персонал и сертификаты — Lab Master") },
      { name: "description", content: tx("Сотрудники лаборатории НК и их сертификаты по методам VT, RT, PT, MT, UT: уровни, секторы, сроки действия и предупреждения.") },
      { property: "og:title", content: tx("Персонал и сертификаты — Lab Master") },
      { property: "og:description", content: tx("Реестр сертификатов персонала НК с предупреждениями об окончании срока.") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PersonnelPage,
});

type Draft = { full_name: string; position: string; user_id: string };
const NEW_CERT = { method: "VT", level: "2", sector: "", certificate_number: "", issued_on: "", expires_on: "", certification_body: "" };

function PersonnelPage() {
  const { canWrite, isHead, labId } = useRowAccess();
  const { people } = useAccess();
  const settings = useSettings(labId);
  const warnDays = settings.certWarnDays;
  const personnel = useRows("personnel");
  const certificates = useRows("certificates");
  const [flashNode, flash] = useFlash();
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [cert, setCert] = useState(NEW_CERT);
  const [importing, setImporting] = useState(false);

  const active = useMemo(() => currentCertificates(certificates.rows), [certificates.rows]);
  const counts = useMemo(() => {
    const c = { valid: 0, soon: 0, overdue: 0 };
    for (const x of active) { const d = dueOf(x.expires_on, warnDays); if (d !== "none") c[d]++; }
    return c;
  }, [active, warnDays]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return personnel.rows
      .filter((p) => !q || p.full_name.toLowerCase().includes(q) || p.position.toLowerCase().includes(q))
      .map((p) => ({ p, certs: active.filter((c) => c.personnel_id === p.id).sort((a, b) => a.method.localeCompare(b.method)) }))
      .sort((a, b) => a.p.full_name.localeCompare(b.p.full_name));
  }, [personnel.rows, active, query]);
  const reloadAll = async () => { await Promise.all([personnel.reload(), certificates.reload()]); void refreshReminders(labId, true); };
  const current = editing?.id ? personnel.rows.find((p) => p.id === editing.id) : undefined;
  const history = current ? certificates.rows.filter((c) => c.personnel_id === current.id).sort((a, b) => a.method.localeCompare(b.method) || b.expires_on.localeCompare(a.expires_on)) : [];

  const save = async () => {
    if (!editing || !labId) return;
    const d = editing.draft;
    if (d.full_name.trim().length < 2) { flash(tx("Укажите ФИО сотрудника"), true); return; }
    const row = { full_name: d.full_name.trim(), position: d.position.trim(), user_id: d.user_id || null };
    const res = editing.id
      ? await db.from("personnel").update(row).eq("id", editing.id).select("id")
      : await db.from("personnel").insert({ ...row, lab_id: labId }).select("id");
    const err = dbErrorText(res.error) ?? (res.data?.length ? null : tx("Недостаточно прав для этого действия"));
    if (err) { flash(err, true); return; }
    flash(editing.id ? tx("Изменения сохранены") : tx("Сотрудник добавлен"));
    if (!editing.id) setEditing({ id: (res.data as { id: string }[])[0]?.id ?? null, draft: d });
    await reloadAll();
  };
  const softDelete = async (table: "personnel" | "certificates", id: string, done: string) => {
    const res = await db.from(table).update({ deleted_at: new Date().toISOString() }).eq("id", id).select("id");
    const err = dbErrorText(res.error);
    if (err) { flash(err, true); return; }
    flash(done);
    if (table === "personnel") setEditing(null);
    await reloadAll();
  };
  const addCert = async () => {
    if (!current || !labId) return;
    if (!cert.certificate_number.trim() || !cert.issued_on || !cert.expires_on) { flash(tx("Укажите номер сертификата и обе даты"), true); return; }
    if (cert.expires_on < cert.issued_on) { flash(tx("Дата окончания раньше даты выдачи"), true); return; }
    const res = await db.from("certificates").insert({ ...cert, level: Number(cert.level), certificate_number: cert.certificate_number.trim(), lab_id: labId, personnel_id: current.id });
    const err = dbErrorText(res.error);
    if (err) { flash(err, true); return; }
    flash(tx("Сертификат добавлен"));
    setCert(NEW_CERT);
    await reloadAll();
  };
  const exportCsv = () => {
    const header = ["full_name", "position", "method", "level", "sector", "certificate_number", "issued_on", "expires_on", "certification_body", "status"];
    const data = rows.flatMap(({ p, certs }) => certs.length
      ? certs.map((c) => [p.full_name, p.position, c.method, c.level, c.sector, c.certificate_number, c.issued_on, c.expires_on, c.certification_body, DUE_TITLE[dueOf(c.expires_on, warnDays)]])
      : [[p.full_name, p.position, "", "", "", "", "", "", "", ""]]);
    downloadBlob(new Blob([toCsv(header, data, settings.exportSeparator)], { type: "text/csv;charset=utf-8" }), `personnel-certificates-${todayIso()}.csv`);
    void supabase.rpc("log_export", { _entity_type: "personnel", _count: data.length });
    flash(tx("Реестр выгружен: {0} строк", data.length));
  };
  const saveImport = async (values: PersonnelImport[]) => {
    const { data, error } = await supabase.rpc("import_personnel", { _rows: values });
    if (error) return dbErrorText(error);
    const r = (data ?? {}) as { personnel?: number; certificates?: number };
    flash(tx("Импортировано: сотрудников {0}, сертификатов {1}", r.personnel ?? 0, r.certificates ?? 0));
    await reloadAll();
    return null;
  };
  const certPill = (c: Certificate) => {
    const d = dueOf(c.expires_on, warnDays);
    return <Pill key={c.id} tone={DUE_TONE[d]}>{c.method} {tx("· ур.")} {c.level} {tx("· до")} {showDate(c.expires_on)}</Pill>;
  };
  const set = (patch: Partial<Draft>) => setEditing((s) => (s ? { ...s, draft: { ...s.draft, ...patch } } : s));

  return (
    <AppShell active={tx("Персонал и сертификаты")} breadcrumb={tx("Персонал и сертификаты")} searchPlaceholder={tx("Поиск по сотрудникам — в поле над таблицей")}>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">{tx("Персонал и сертификаты")}</h1>
          <p className="text-xs text-muted-foreground">{tx("Предупреждение об окончании сертификата — за")} {warnDays} {tx("дн. (меняется в настройках). Сотрудника без действующего сертификата метода нельзя назначить на испытание.")}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="outline" onClick={exportCsv}><Download className="size-3.5" />{tx("Экспорт")}</Button>
          {canWrite && <Button size="sm" variant="outline" onClick={() => setImporting(true)}><FileSpreadsheet className="size-3.5" />{tx("Импорт CSV / Excel")}</Button>}
          {canWrite && <Button size="sm" onClick={() => setEditing({ id: null, draft: { full_name: "", position: "", user_id: "" } })}><Plus className="size-3.5" />{tx("Добавить сотрудника")}</Button>}
        </div>
      </div>

      <section className="mb-4 grid grid-cols-4 gap-3">
        <StatCard label={tx("Сотрудников")} value={personnel.rows.length} />
        <StatCard label={tx("Сертификаты действуют")} value={counts.valid} tone="text-green" />
        <StatCard label={tx("Скоро истекают")} value={counts.soon} tone="text-yellow" note={tx("в ближайшие {0} дн.", warnDays)} />
        <StatCard label={tx("Просрочены")} value={counts.overdue} tone="text-red" note={tx("не назначаются на испытания")} />
      </section>

      <div className="relative mb-3 w-72"><Search className="absolute left-2.5 top-2 size-4 text-muted-foreground" /><input aria-label={tx("Поиск по сотрудникам")} className={`${inputCls} pl-8`} placeholder={tx("ФИО или должность…")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>

      <div className="overflow-hidden rounded-sm border bg-card shadow-panel">
        <table className="w-full text-xs">
          <thead className="bg-muted/60 text-[10px] uppercase text-muted-foreground"><tr>{[tx("Сотрудник"), tx("Должность"), tx("Действующие сертификаты по методам")].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {!personnel.ready && <tr><td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">{tx("Загрузка…")}</td></tr>}
            {personnel.ready && rows.length === 0 && <tr><td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">{personnel.rows.length ? tx("Ничего не найдено") : tx("Сотрудников пока нет. Добавьте вручную или импортом из CSV / Excel.")}</td></tr>}
            {rows.map(({ p, certs }) => (
              <tr key={p.id} className="cursor-pointer border-t hover:bg-muted/40" onClick={() => setEditing({ id: p.id, draft: { full_name: p.full_name, position: p.position, user_id: p.user_id ?? "" } })}>
                <td className="px-3 py-2 font-medium">{p.full_name}</td>
                <td className="px-3 py-2">{p.position || "—"}</td>
                <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{certs.length ? certs.map(certPill) : <span className="text-muted-foreground">{tx("Нет сертификатов")}</span>}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? tx("Карточка сотрудника") : tx("Новый сотрудник")} wide={!!editing?.id}>
        {editing && (
          <div className="space-y-4">
            <fieldset disabled={!canWrite} className="grid grid-cols-3 gap-3">
              <Field label={tx("ФИО")}><input className={inputCls} value={editing.draft.full_name} onChange={(e) => set({ full_name: e.target.value })} /></Field>
              <Field label={tx("Должность")}><input className={inputCls} value={editing.draft.position} onChange={(e) => set({ position: e.target.value })} /></Field>
              <Field label={tx("Учётная запись")} hint={isHead ? tx("Нужна, чтобы сотрудник получал свои напоминания") : tx("Привязывает руководитель")}>
                <select className={inputCls} disabled={!isHead} value={editing.draft.user_id} onChange={(e) => set({ user_id: e.target.value })}>
                  <option value="">{tx("Не привязана")}</option>
                  {people.filter((u) => u.login !== "demo").map((u) => <option key={u.id} value={u.id}>{u.name} ({u.login})</option>)}
                </select>
              </Field>
            </fieldset>
            {canWrite && (
              <div className="flex justify-between">
                {current ? <Button size="sm" variant="outline" onClick={() => void softDelete("personnel", current.id, tx("Сотрудник удалён из реестра"))}><Trash2 className="size-3.5" />{tx("Удалить из реестра")}</Button> : <span />}
                <Button size="sm" onClick={() => void save()}>{editing.id ? tx("Сохранить изменения") : tx("Добавить сотрудника")}</Button>
              </div>
            )}
            {current && (
              <div className="border-t pt-3">
                <h3 className="mb-2 text-xs font-bold">{tx("Сертификаты")}</h3>
                <table className="mb-3 w-full text-xs">
                  <thead className="text-[10px] uppercase text-muted-foreground"><tr>{[tx("Метод"), tx("Уровень"), tx("Сектор"), tx("Номер"), tx("Выдан"), tx("Действует до"), tx("Орган"), tx("Статус"), ""].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
                  <tbody>
                    {history.length === 0 && <tr><td colSpan={9} className="px-2 py-3 text-center text-muted-foreground">{tx("Сертификатов пока нет")}</td></tr>}
                    {history.map((c) => {
                      const d = dueOf(c.expires_on, warnDays);
                      const left = daysBetween(todayIso(), c.expires_on);
                      return (
                        <tr key={c.id} className={`border-t ${d === "overdue" ? "bg-red/5" : ""}`}>
                          <td className="px-2 py-1.5 font-medium">{c.method}</td><td className="px-2 py-1.5">{c.level}</td><td className="px-2 py-1.5">{c.sector || "—"}</td>
                          <td className="px-2 py-1.5 font-mono">{c.certificate_number}</td><td className="px-2 py-1.5 tabular-nums">{showDate(c.issued_on)}</td><td className="px-2 py-1.5 tabular-nums">{showDate(c.expires_on)}</td>
                          <td className="px-2 py-1.5">{c.certification_body || "—"}</td>
                          <td className="px-2 py-1.5"><Pill tone={DUE_TONE[d]}>{DUE_TITLE[d]}{d === "soon" ? tx(" · {0} дн.", left) : ""}</Pill></td>
                          <td className="px-2 py-1.5 text-right">{canWrite && <Button size="sm" variant="ghost" className="h-6 px-1.5" title={tx("Удалить сертификат")} onClick={() => void softDelete("certificates", c.id, tx("Сертификат удалён"))}><Trash2 className="size-3.5" /></Button>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {canWrite && (
                  <div className="grid grid-cols-8 items-end gap-2">
                    <Field label={tx("Метод")}><select className={inputCls} value={cert.method} onChange={(e) => setCert({ ...cert, method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
                    <Field label={tx("Уровень")}><select className={inputCls} value={cert.level} onChange={(e) => setCert({ ...cert, level: e.target.value })}>{["1", "2", "3"].map((l) => <option key={l}>{l}</option>)}</select></Field>
                    <Field label={tx("Сектор")}><input className={inputCls} value={cert.sector} onChange={(e) => setCert({ ...cert, sector: e.target.value })} /></Field>
                    <Field label={tx("Номер сертификата")}><input className={inputCls} value={cert.certificate_number} onChange={(e) => setCert({ ...cert, certificate_number: e.target.value })} /></Field>
                    <Field label={tx("Дата выдачи")}><input type="date" className={inputCls} value={cert.issued_on} onChange={(e) => setCert({ ...cert, issued_on: e.target.value })} /></Field>
                    <Field label={tx("Дата окончания")}><input type="date" className={inputCls} value={cert.expires_on} onChange={(e) => setCert({ ...cert, expires_on: e.target.value })} /></Field>
                    <Field label={tx("Орган сертификации")}><input className={inputCls} value={cert.certification_body} onChange={(e) => setCert({ ...cert, certification_body: e.target.value })} /></Field>
                    <Button size="sm" onClick={() => void addCert()}>{tx("Добавить сертификат")}</Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <ImportDialog<PersonnelImport>
        open={importing}
        onClose={() => setImporting(false)}
        title={tx("Импорт персонала и сертификатов")}
        templates={[{ href: "/downloads/personnel-import-template.xlsx", label: tx("Шаблон Excel") }, { href: "/downloads/personnel-import-template.csv", label: tx("Шаблон CSV") }]}
        check={(m) => checkPersonnel(m, certificates.rows.map((c) => certificateKey(personnel.rows.find((p) => p.id === c.personnel_id)?.full_name ?? "", c.method, c.certificate_number)))}
        columns={[{ key: "full_name", label: tx("ФИО") }, { key: "position", label: tx("Должность") }, { key: "method", label: tx("Метод") }, { key: "level", label: tx("Уровень") }, { key: "certificate_number", label: tx("Сертификат №") }, { key: "issued_on", label: tx("Выдан") }, { key: "expires_on", label: tx("Действует до") }]}
        onSave={saveImport}
      />
      {flashNode}
    </AppShell>
  );
}
