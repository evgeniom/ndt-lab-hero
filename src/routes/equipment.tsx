import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, Plus, Search, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Field, ImportDialog, Modal, Pill, StatCard, downloadBlob, inputCls, useFlash } from "@/components/lab-ui";
import { supabase } from "@/integrations/supabase/client";
import {
  DUE_TITLE, DUE_TONE, EQUIPMENT_STATES, EQUIPMENT_STATE_TITLE, METHODS, daysBetween, equipmentDue, latestCalibration, showDate, todayIso,
  type Due,
} from "@/lib/deadlines";
import { db, dbErrorText, refreshReminders, useRowAccess, useRows, type Calibration, type Equipment } from "@/lib/lab-rows";
import { useSettings } from "@/lib/settings";
import { checkEquipment, toCsv, type EquipmentImport } from "@/lib/table-import";

export const Route = createFileRoute("/equipment")({
  head: () => ({
    meta: [
      { title: "Реестр оборудования и калибровок — Lab Master" },
      { name: "description", content: "Реестр средств контроля лаборатории НК: сроки калибровки и поверки, статусы, импорт из CSV и Excel, экспорт реестра." },
      { property: "og:title", content: "Реестр оборудования и калибровок — Lab Master" },
      { property: "og:description", content: "Сроки калибровки, предупреждения о просрочке и импорт оборудования из CSV и Excel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EquipmentPage,
});

type Draft = { name: string; model: string; equipment_type: string; method: string; serial_number: string; inventory_number: string; status: string; location: string; responsible_personnel_id: string };
const EMPTY: Draft = { name: "", model: "", equipment_type: "", method: "", serial_number: "", inventory_number: "", status: "in_service", location: "", responsible_personnel_id: "" };
const FILTERS: (Due | "all")[] = ["all", "valid", "soon", "overdue", "none", "out"];

function EquipmentPage() {
  const { canWrite, labId } = useRowAccess();
  const warnDays = useSettings(labId).verifyWarnDays;
  const sep = useSettings(labId).exportSeparator;
  const equipment = useRows("equipment");
  const calibrations = useRows("calibrations");
  const personnel = useRows("personnel");
  const [flashNode, flash] = useFlash();
  const [method, setMethod] = useState("all");
  const [due, setDue] = useState<Due | "all">("all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [importing, setImporting] = useState(false);
  const [cal, setCal] = useState({ calibrated_on: todayIso(), next_due_on: "", organization: "", certificate_number: "", calibration_type: "Калибровка", result: "pass" });

  const view = useMemo(() => equipment.rows.map((e) => {
    const latest = latestCalibration(calibrations.rows, e.id);
    return { e, latest, due: equipmentDue(e.status, latest, warnDays), left: latest?.next_due_on ? daysBetween(todayIso(), latest.next_due_on) : null };
  }), [equipment.rows, calibrations.rows, warnDays]);
  const counts = useMemo(() => {
    const c: Record<Due, number> = { valid: 0, soon: 0, overdue: 0, none: 0, out: 0 };
    for (const v of view) c[v.due]++;
    return c;
  }, [view]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return view
      .filter((v) => (method === "all" || v.e.method === method) && (due === "all" || v.due === due)
        && (!q || [v.e.name, v.e.model, v.e.serial_number, v.e.inventory_number].some((f) => f.toLowerCase().includes(q))))
      .sort((a, b) => (a.left ?? 99999) - (b.left ?? 99999));
  }, [view, method, due, query]);
  const personName = (id: string | null) => personnel.rows.find((p) => p.id === id)?.full_name ?? "—";
  const reloadAll = async () => { await Promise.all([equipment.reload(), calibrations.reload()]); void refreshReminders(labId, true); };

  const current = editing?.id ? equipment.rows.find((e) => e.id === editing.id) : undefined;
  const history = current ? calibrations.rows.filter((c) => c.equipment_id === current.id).sort((a, b) => b.calibrated_on.localeCompare(a.calibrated_on)) : [];

  const save = async () => {
    if (!editing || !labId) return;
    const d = editing.draft;
    if (!d.name.trim()) { flash("Укажите название оборудования", true); return; }
    const row = { ...d, name: d.name.trim(), method: d.method || null, responsible_personnel_id: d.responsible_personnel_id || null };
    const res = editing.id
      ? await db.from("equipment").update(row).eq("id", editing.id).select("id")
      : await db.from("equipment").insert({ ...row, lab_id: labId }).select("id");
    const err = dbErrorText(res.error) ?? (res.data?.length ? null : "Недостаточно прав для этого действия");
    if (err) { flash(err, true); return; }
    flash(editing.id ? "Изменения сохранены" : "Оборудование добавлено в реестр");
    if (!editing.id) setEditing({ id: (res.data as { id: string }[])[0]?.id ?? null, draft: d });
    await reloadAll();
  };
  const remove = async () => {
    if (!current) return;
    const res = await db.from("equipment").update({ deleted_at: new Date().toISOString() }).eq("id", current.id).select("id");
    const err = dbErrorText(res.error);
    if (err) { flash(err, true); return; }
    flash("Оборудование удалено из реестра; запись сохранена в журнале изменений");
    setEditing(null);
    await reloadAll();
  };
  const addCalibration = async () => {
    if (!current || !labId) return;
    if (!cal.calibrated_on || !cal.next_due_on) { flash("Укажите дату калибровки и срок следующей", true); return; }
    if (cal.next_due_on < cal.calibrated_on) { flash("Срок следующей калибровки раньше даты калибровки", true); return; }
    const res = await db.from("calibrations").insert({ ...cal, lab_id: labId, equipment_id: current.id });
    const err = dbErrorText(res.error);
    if (err) { flash(err, true); return; }
    flash("Калибровка записана");
    setCal({ ...cal, next_due_on: "", certificate_number: "" });
    await reloadAll();
  };
  const exportCsv = () => {
    const header = ["name", "model", "type", "method", "serial_number", "inventory_number", "status", "location", "responsible", "calibrated_on", "next_due_on", "calibration_organization", "calibration_certificate", "due_status"];
    const data = rows.map(({ e, latest, due: d }) => [e.name, e.model, e.equipment_type, e.method, e.serial_number, e.inventory_number, e.status, e.location,
      e.responsible_personnel_id ? personName(e.responsible_personnel_id) : "", latest?.calibrated_on, latest?.next_due_on, latest?.organization, latest?.certificate_number, DUE_TITLE[d]]);
    downloadBlob(new Blob([toCsv(header, data, sep)], { type: "text/csv;charset=utf-8" }), `equipment-register-${todayIso()}.csv`);
    void supabase.rpc("log_export", { _entity_type: "equipment", _count: data.length });
    flash(`Реестр выгружен: ${data.length} строк`);
  };
  const saveImport = async (values: EquipmentImport[]) => {
    const { data, error } = await supabase.rpc("import_equipment", { _rows: values });
    if (error) return dbErrorText(error);
    flash(`Импортировано оборудования: ${data ?? values.length}`);
    await reloadAll();
    return null;
  };
  const set = (patch: Partial<Draft>) => setEditing((s) => (s ? { ...s, draft: { ...s.draft, ...patch } } : s));

  return (
    <AppShell active="Оборудование и поверки" breadcrumb="Оборудование и калибровки" searchPlaceholder="Поиск по реестру — в поле над таблицей">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Реестр оборудования и калибровок</h1>
          <p className="text-xs text-muted-foreground">Предупреждение о сроке — за {warnDays} дн. (меняется в настройках). Оборудование без действующей калибровки нельзя назначить на испытание.</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="outline" onClick={exportCsv}><Download className="size-3.5" />Экспорт реестра</Button>
          {canWrite && <Button size="sm" variant="outline" onClick={() => setImporting(true)}><FileSpreadsheet className="size-3.5" />Импорт CSV / Excel</Button>}
          {canWrite && <Button size="sm" onClick={() => setEditing({ id: null, draft: EMPTY })}><Plus className="size-3.5" />Добавить</Button>}
        </div>
      </div>

      <section className="mb-4 grid grid-cols-5 gap-3">
        <StatCard label="Действует" value={counts.valid} tone="text-green" />
        <StatCard label="Скоро истекает" value={counts.soon} tone="text-yellow" note={`в ближайшие ${warnDays} дн.`} />
        <StatCard label="Просрочено" value={counts.overdue} tone="text-red" note="нельзя использовать" />
        <StatCard label="Нет калибровки" value={counts.none} tone={counts.none ? "text-red" : ""} />
        <StatCard label="Выведено" value={counts.out} />
      </section>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-72"><Search className="absolute left-2.5 top-2 size-4 text-muted-foreground" /><input aria-label="Поиск по реестру" className={`${inputCls} pl-8`} placeholder="Название, модель, номер…" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <select aria-label="Метод" className={`${inputCls.replace(" w-full", "")} w-40`} value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="all">Все методы</option>{METHODS.map((m) => <option key={m}>{m}</option>)}
        </select>
        <select aria-label="Статус срока" className={`${inputCls.replace(" w-full", "")} w-44`} value={due} onChange={(e) => setDue(e.target.value as Due | "all")}>
          {FILTERS.map((f) => <option key={f} value={f}>{f === "all" ? "Все статусы" : DUE_TITLE[f]}</option>)}
        </select>
        <span className="ml-auto text-xs text-muted-foreground">Показано {rows.length} из {view.length}</span>
      </div>

      <div className="overflow-hidden rounded-sm border bg-card shadow-panel">
        <table className="w-full text-xs">
          <thead className="bg-muted/60 text-[10px] uppercase text-muted-foreground">
            <tr>{["Оборудование", "Метод", "Серийный №", "Инв. №", "Ответственный", "Калибровка", "Следующая", "Осталось", "Статус"].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!equipment.ready && <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">Загрузка…</td></tr>}
            {equipment.failed && <tr><td colSpan={9} className="px-3 py-6 text-center text-red">Не удалось загрузить реестр</td></tr>}
            {equipment.ready && !equipment.failed && rows.length === 0 && <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">{view.length ? "Ничего не найдено" : "Реестр пуст. Добавьте оборудование вручную или импортом из CSV / Excel."}</td></tr>}
            {rows.map(({ e, latest, due: d, left }) => (
              <tr key={e.id} className="cursor-pointer border-t hover:bg-muted/40" onClick={() => setEditing({ id: e.id, draft: { name: e.name, model: e.model, equipment_type: e.equipment_type, method: e.method ?? "", serial_number: e.serial_number, inventory_number: e.inventory_number, status: e.status, location: e.location, responsible_personnel_id: e.responsible_personnel_id ?? "" } })}>
                <td className="px-3 py-2"><div className="font-medium">{e.name}</div><div className="text-muted-foreground">{e.model || "—"}{e.status !== "in_service" && ` · ${EQUIPMENT_STATE_TITLE[e.status as keyof typeof EQUIPMENT_STATE_TITLE] ?? e.status}`}</div></td>
                <td className="px-3 py-2">{e.method ?? "—"}</td>
                <td className="px-3 py-2 font-mono">{e.serial_number || "—"}</td>
                <td className="px-3 py-2 font-mono">{e.inventory_number || "—"}</td>
                <td className="px-3 py-2">{personName(e.responsible_personnel_id)}</td>
                <td className="px-3 py-2 tabular-nums">{showDate(latest?.calibrated_on)}</td>
                <td className="px-3 py-2 tabular-nums">{showDate(latest?.next_due_on)}</td>
                <td className="px-3 py-2 tabular-nums">{left === null ? "—" : left < 0 ? `просрочено ${-left} дн.` : `${left} дн.`}</td>
                <td className="px-3 py-2"><Pill tone={DUE_TONE[d]}>{DUE_TITLE[d]}</Pill></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Карточка оборудования" : "Новое оборудование"} wide={!!editing?.id}>
        {editing && (
          <div className="space-y-4">
            <fieldset disabled={!canWrite} className="grid grid-cols-3 gap-3">
              <Field label="Название" className="col-span-2"><input className={inputCls} value={editing.draft.name} onChange={(e) => set({ name: e.target.value })} /></Field>
              <Field label="Модель"><input className={inputCls} value={editing.draft.model} onChange={(e) => set({ model: e.target.value })} /></Field>
              <Field label="Тип"><input className={inputCls} value={editing.draft.equipment_type} onChange={(e) => set({ equipment_type: e.target.value })} /></Field>
              <Field label="Метод"><select className={inputCls} value={editing.draft.method} onChange={(e) => set({ method: e.target.value })}><option value="">Не указан</option>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
              <Field label="Состояние"><select className={inputCls} value={editing.draft.status} onChange={(e) => set({ status: e.target.value })}>{EQUIPMENT_STATES.map((s) => <option key={s} value={s}>{EQUIPMENT_STATE_TITLE[s]}</option>)}</select></Field>
              <Field label="Серийный номер"><input className={inputCls} value={editing.draft.serial_number} onChange={(e) => set({ serial_number: e.target.value })} /></Field>
              <Field label="Инвентарный номер"><input className={inputCls} value={editing.draft.inventory_number} onChange={(e) => set({ inventory_number: e.target.value })} /></Field>
              <Field label="Место хранения"><input className={inputCls} value={editing.draft.location} onChange={(e) => set({ location: e.target.value })} /></Field>
              <Field label="Ответственный" hint="Получает напоминания о сроке калибровки" className="col-span-2"><select className={inputCls} value={editing.draft.responsible_personnel_id} onChange={(e) => set({ responsible_personnel_id: e.target.value })}><option value="">Не назначен</option>{personnel.rows.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
            </fieldset>
            {canWrite && (
              <div className="flex justify-between">
                {current ? <Button size="sm" variant="outline" onClick={() => void remove()}><Trash2 className="size-3.5" />Удалить из реестра</Button> : <span />}
                <Button size="sm" onClick={() => void save()}>{editing.id ? "Сохранить изменения" : "Добавить в реестр"}</Button>
              </div>
            )}
            {current && (
              <div className="border-t pt-3">
                <h3 className="mb-2 text-xs font-bold">Калибровки и поверки</h3>
                <table className="mb-3 w-full text-xs">
                  <thead className="text-[10px] uppercase text-muted-foreground"><tr>{["Дата", "Действует до", "Вид", "Организация", "Сертификат №", "Результат"].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
                  <tbody>
                    {history.length === 0 && <tr><td colSpan={6} className="px-2 py-3 text-center text-muted-foreground">Калибровок пока нет — оборудование нельзя назначить на испытание</td></tr>}
                    {history.map((c: Calibration) => <tr key={c.id} className="border-t"><td className="px-2 py-1.5 tabular-nums">{showDate(c.calibrated_on)}</td><td className="px-2 py-1.5 tabular-nums">{showDate(c.next_due_on)}</td><td className="px-2 py-1.5">{c.calibration_type || "—"}</td><td className="px-2 py-1.5">{c.organization || "—"}</td><td className="px-2 py-1.5 font-mono">{c.certificate_number || "—"}</td><td className="px-2 py-1.5">{c.result === "pass" ? "Годен" : c.result === "fail" ? "Не годен" : "С ограничениями"}</td></tr>)}
                  </tbody>
                </table>
                {canWrite && (
                  <div className="grid grid-cols-6 items-end gap-2">
                    <Field label="Дата калибровки"><input type="date" className={inputCls} value={cal.calibrated_on} onChange={(e) => setCal({ ...cal, calibrated_on: e.target.value })} /></Field>
                    <Field label="Действует до"><input type="date" className={inputCls} value={cal.next_due_on} onChange={(e) => setCal({ ...cal, next_due_on: e.target.value })} /></Field>
                    <Field label="Организация"><input className={inputCls} value={cal.organization} onChange={(e) => setCal({ ...cal, organization: e.target.value })} /></Field>
                    <Field label="Сертификат №"><input className={inputCls} value={cal.certificate_number} onChange={(e) => setCal({ ...cal, certificate_number: e.target.value })} /></Field>
                    <Field label="Результат"><select className={inputCls} value={cal.result} onChange={(e) => setCal({ ...cal, result: e.target.value })}><option value="pass">Годен</option><option value="limited">С ограничениями</option><option value="fail">Не годен</option></select></Field>
                    <Button size="sm" onClick={() => void addCalibration()}>Записать калибровку</Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <ImportDialog<EquipmentImport>
        open={importing}
        onClose={() => setImporting(false)}
        title="Импорт оборудования"
        templates={[{ href: "/downloads/equipment-import-template.xlsx", label: "Шаблон Excel" }, { href: "/downloads/equipment-import-template.csv", label: "Шаблон CSV" }]}
        check={(m) => checkEquipment(m, { inventory: equipment.rows.map((e: Equipment) => e.inventory_number), serial: equipment.rows.map((e: Equipment) => e.serial_number) })}
        columns={[{ key: "name", label: "Название" }, { key: "model", label: "Модель" }, { key: "method", label: "Метод" }, { key: "serial_number", label: "Серийный №" }, { key: "inventory_number", label: "Инв. №" }, { key: "status", label: "Состояние" }, { key: "calibrated_on", label: "Калибровка" }, { key: "next_due_on", label: "Действует до" }]}
        onSave={saveImport}
      />
      {flashNode}
    </AppShell>
  );
}
