import { tx } from "@/lib/i18n";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BellRing, CalendarClock, ClipboardList, Plus, Users, Wrench } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Pill, StatCard, inputCls } from "@/components/lab-ui";
import { DUE_TITLE, DUE_TONE, currentCertificates, daysBetween, dueOf, equipmentDue, latestCalibration, showDate, todayIso, type Due } from "@/lib/deadlines";
import { useLabData } from "@/lib/lab-data";
import { useRowAccess, useRows } from "@/lib/lab-rows";
import { useAccess } from "@/lib/roles";
import { useSettings } from "@/lib/settings";

export const Route = createFileRoute("/app")({
  head: () => ({ meta: [
    { title: tx("Lab Master — сводка лаборатории") },
    { name: "description", content: tx("Ближайшие сроки калибровки оборудования и сертификатов персонала, напоминания и журналы VT и RT лаборатории НК.") },
    { property: "og:title", content: tx("Lab Master — сводка лаборатории") },
    { property: "og:description", content: tx("Сроки, напоминания и журналы лаборатории неразрушающего контроля.") },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ]}),
  component: Dashboard,
});

type Task = { id: number; title: string; done: boolean };
type Deadline = { key: string; kind: string; title: string; date: string; due: Due; to: "/equipment" | "/personnel" };

function Dashboard() {
  const { labId, userId, canWrite } = useRowAccess();
  const { user } = useAccess();
  const settings = useSettings(labId);
  const equipment = useRows("equipment");
  const calibrations = useRows("calibrations");
  const personnel = useRows("personnel");
  const certificates = useRows("certificates");
  const tests = useRows("tests");
  const protocols = useRows("protocols");
  const reminders = useRows("reminders");
  const [tasks, setTasks] = useLabData<Task[]>("tasks", []);
  const [newTask, setNewTask] = useState("");

  const deadlines = useMemo<Deadline[]>(() => {
    const out: Deadline[] = [];
    for (const e of equipment.rows) {
      const latest = latestCalibration(calibrations.rows, e.id);
      const due = equipmentDue(e.status, latest, settings.verifyWarnDays);
      if (latest?.next_due_on && (due === "soon" || due === "overdue")) out.push({ key: e.id, kind: tx("Калибровка"), title: [e.name, e.model, e.inventory_number].filter(Boolean).join(" · "), date: latest.next_due_on, due, to: "/equipment" });
    }
    for (const c of currentCertificates(certificates.rows)) {
      const p = personnel.rows.find((x) => x.id === c.personnel_id);
      const due = dueOf(c.expires_on, settings.certWarnDays);
      if (p && (due === "soon" || due === "overdue")) out.push({ key: c.id, kind: tx("Сертификат"), title: tx("{0} · {1} ур. {2}", p.full_name, c.method, c.level), date: c.expires_on, due, to: "/personnel" });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [equipment.rows, calibrations.rows, certificates.rows, personnel.rows, settings.verifyWarnDays, settings.certWarnDays]);
  const overdue = deadlines.filter((d) => d.due === "overdue").length;
  const waiting = protocols.rows.filter((p) => p.status === "draft").length;
  const isHead = user.role === "head";
  const myReminders = reminders.rows.filter((r) => r.status !== "dismissed" && (isHead || r.responsible_user_id === userId));
  const byMethod = (["VT", "RT"] as const).map((m) => ({ m, n: tests.rows.filter((t) => t.method === m).length }));
  const taskList = Array.isArray(tasks) ? tasks.filter((t) => t && typeof t.title === "string") : [];
  const addTask = () => {
    if (!newTask.trim()) return;
    setTasks((cur) => [...(Array.isArray(cur) ? cur : []), { id: Date.now(), title: newTask.trim().slice(0, 200), done: false }]);
    setNewTask("");
  };

  return (
    <AppShell active={tx("Дашборд")} breadcrumb={tx("Сводка")}>
      <div className="mb-4 flex items-end justify-between">
        <div><h1 className="text-xl font-bold">{tx("Сводка лаборатории")}</h1><p className="mt-0.5 text-xs text-muted-foreground">{tx("Сегодня")} {showDate(todayIso())} {tx("· ближайшие сроки, напоминания и журналы")}</p></div>
        <div className="flex gap-2">
          <Button asChild size="sm" variant="outline"><Link to="/equipment"><Wrench className="size-3.5" />{tx("Оборудование")}</Link></Button>
          <Button asChild size="sm" variant="outline"><Link to="/personnel"><Users className="size-3.5" />{tx("Персонал")}</Link></Button>
          <Button asChild size="sm"><Link to="/tests"><ClipboardList className="size-3.5" />{tx("Журналы VT и RT")}</Link></Button>
        </div>
      </div>

      <section className="mb-4 grid grid-cols-4 gap-3">
        <StatCard label={tx("Просрочено")} value={overdue} tone={overdue ? "text-red" : "text-green"} note={tx("калибровки и сертификаты")} />
        <StatCard label={tx("Скоро истекает")} value={deadlines.length - overdue} tone={deadlines.length - overdue ? "text-yellow" : ""} note={tx("оборудование — {0} дн., сертификаты — {1} дн.", settings.verifyWarnDays, settings.certWarnDays)} />
        <StatCard label={tx("Протоколы ждут утверждения")} value={waiting} tone={waiting ? "text-yellow" : ""} note={tx("утверждает руководитель")} />
        <StatCard label={tx("Испытаний в журналах")} value={tests.rows.length} note={byMethod.map((x) => `${x.m}: ${x.n}`).join(" · ")} />
      </section>

      <section className="grid grid-cols-[1.4fr_1fr] gap-3">
        <div className="rounded-sm border bg-card p-3 shadow-panel">
          <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold"><CalendarClock className="size-4" />{tx("Ближайшие сроки")}</h2>
          <table className="w-full text-xs">
            <tbody>
              {deadlines.length === 0 && <tr><td className="py-6 text-center text-muted-foreground">{equipment.rows.length || personnel.rows.length ? tx("В ближайшее время ничего не истекает") : tx("Добавьте оборудование и сотрудников — здесь появятся их сроки")}</td></tr>}
              {deadlines.slice(0, 12).map((d) => {
                const left = daysBetween(todayIso(), d.date);
                return (
                  <tr key={d.key} className="border-t first:border-t-0">
                    <td className="py-1.5 pr-2 text-muted-foreground">{d.kind}</td>
                    <td className="py-1.5 pr-2 font-medium"><Link to={d.to} className="hover:underline">{d.title}</Link></td>
                    <td className="py-1.5 pr-2 tabular-nums">{showDate(d.date)}</td>
                    <td className="py-1.5 pr-2 tabular-nums">{left < 0 ? tx("просрочено {0} дн.", -left) : tx("{0} дн.", left)}</td>
                    <td className="py-1.5 text-right"><Pill tone={DUE_TONE[d.due]}>{DUE_TITLE[d.due]}</Pill></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {deadlines.length > 12 && <p className="mt-2 text-[11px] text-muted-foreground">{tx("Показаны 12 из")} {deadlines.length}{tx("; остальные — в реестрах.")}</p>}
        </div>

        <div className="space-y-3">
          <div className="rounded-sm border bg-card p-3 shadow-panel">
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold"><BellRing className="size-4" />{tx("Мои напоминания")}<span className="ml-auto font-normal text-muted-foreground">{myReminders.length}</span></h2>
            {myReminders.length === 0 ? <p className="py-3 text-center text-xs text-muted-foreground">{tx("Непрочитанных напоминаний нет")}</p> : (
              <ul className="space-y-1 text-xs">
                {myReminders.slice(0, 6).map((r) => <li key={r.id} className="flex items-center gap-2 rounded-sm border px-2 py-1.5"><span className="min-w-0 flex-1 truncate">{r.title}</span><span className="shrink-0 tabular-nums text-muted-foreground">{tx("до")} {showDate(r.due_on)}</span></li>)}
              </ul>
            )}
            <Button asChild size="sm" variant="outline" className="mt-2 w-full"><Link to="/reminders">{tx("Открыть журнал напоминаний")}</Link></Button>
          </div>

          <div className="rounded-sm border bg-card p-3 shadow-panel">
            <h2 className="mb-2 text-xs font-bold">{tx("Задачи лаборатории")}</h2>
            <div className="max-h-56 space-y-1 overflow-auto">
              {taskList.length === 0 && <p className="py-3 text-center text-xs text-muted-foreground">{tx("Задач пока нет")}</p>}
              {taskList.map((t) => (
                <label key={t.id} className="flex items-center gap-2 rounded-sm border px-2 py-1.5 text-xs">
                  <Checkbox checked={!!t.done} disabled={!canWrite} onCheckedChange={(c) => setTasks((cur) => cur.map((x) => (x.id === t.id ? { ...x, done: c === true } : x)))} />
                  <span className={t.done ? "text-muted-foreground line-through" : ""}>{t.title}</span>
                </label>
              ))}
            </div>
            {canWrite && <div className="mt-2 flex gap-2"><input aria-label={tx("Новая задача")} className={inputCls} placeholder={tx("Добавить задачу…")} value={newTask} onChange={(e) => setNewTask(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addTask(); }} /><Button size="sm" className="shrink-0" onClick={addTask}><Plus className="size-3.5" />{tx("Добавить")}</Button></div>}
          </div>
        </div>
      </section>
    </AppShell>
  );
}
