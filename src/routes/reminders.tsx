import { tx } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { BellRing, Check, MailX, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Pill, StatCard, useFlash } from "@/components/lab-ui";
import { supabase } from "@/integrations/supabase/client";
import { daysBetween, showDate, todayIso } from "@/lib/deadlines";
import { refreshReminders, useRowAccess, useRows, type Reminder } from "@/lib/lab-rows";
import { useAccess } from "@/lib/roles";

export const Route = createFileRoute("/reminders")({
  head: () => ({
    meta: [
      { title: tx("Напоминания о сроках — Lab Master") },
      { name: "description", content: tx("Напоминания о сроках калибровки оборудования и сертификатов персонала и журнал напоминаний с отметками о показе и прочтении.") },
      { property: "og:title", content: tx("Напоминания о сроках — Lab Master") },
      { property: "og:description", content: tx("Журнал напоминаний о калибровках и сертификатах лаборатории НК.") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RemindersPage,
});

const STATE: Record<string, { title: string; tone: string }> = {
  pending: { title: tx("Новое"), tone: "bg-red/15 text-red" },
  sent: { title: tx("Показано"), tone: "bg-yellow/20 text-yellow" },
  dismissed: { title: tx("Прочитано"), tone: "bg-muted text-muted-foreground" },
};
const stamp = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" }) : "—");

function RemindersPage() {
  const { labId, userId } = useRowAccess();
  const { user, people } = useAccess();
  const reminders = useRows("reminders");
  const [flashNode, flash] = useFlash();
  const [onlyActive, setOnlyActive] = useState(true);
  const isHead = user.role === "head" && user.login !== "demo";
  const mine = (r: Reminder) => isHead || r.responsible_user_id === userId;
  const marked = useRef(false);
  const reload = reminders.reload;

  useEffect(() => { void refreshReminders(labId, true).then(() => reload()); }, [labId, reload]);
  // Seeing the list counts as "shown" for the head and the responsible person.
  useEffect(() => {
    if (marked.current || !reminders.ready) return;
    const ids = reminders.rows.filter((r) => r.status === "pending" && mine(r)).map((r) => r.id);
    marked.current = true;
    if (ids.length) void supabase.rpc("mark_reminders", { _ids: ids, _read: false }).then(() => reload());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminders.ready, reminders.rows]);

  const rows = useMemo(() => reminders.rows
    .filter((r) => !onlyActive || r.status !== "dismissed")
    .sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? "")), [reminders.rows, onlyActive]);
  const active = reminders.rows.filter((r) => r.status !== "dismissed");
  const who = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? tx("Сотрудник лаборатории") : "—");
  const read = async (ids: string[]) => {
    const { data, error } = await supabase.rpc("mark_reminders", { _ids: ids, _read: true });
    if (error || !data) { flash(tx("Отметить может руководитель или ответственный"), true); return; }
    flash(tx("Отмечено прочитанным: {0}", data));
    await reload();
  };

  return (
    <AppShell active={tx("Напоминания")} breadcrumb={tx("Напоминания о сроках")}>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">{tx("Напоминания о сроках")}</h1>
          <p className="text-xs text-muted-foreground">{tx("Создаются автоматически по срокам калибровки оборудования и сертификатов персонала. Видны руководителю и ответственному сотруднику.")}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void refreshReminders(labId, true).then(() => reload()).then(() => flash(tx("Сроки проверены")))}><RefreshCw className="size-3.5" />{tx("Проверить сроки сейчас")}</Button>
          {active.some(mine) && <Button size="sm" onClick={() => void read(active.filter(mine).map((r) => r.id))}><Check className="size-3.5" />{tx("Отметить все прочитанными")}</Button>}
        </div>
      </div>

      <div className="mb-4 flex items-start gap-2 rounded-sm border bg-card px-3 py-2 text-xs shadow-panel">
        <MailX className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span>{tx("Письма на электронную почту сейчас")} <strong>{tx("не отправляются")}</strong>{tx(": почтовый домен не подключён. Напоминания работают только внутри системы; отправка на email появится после подключения домена.")}</span>
      </div>

      <section className="mb-4 grid grid-cols-4 gap-3">
        <StatCard label={tx("Активных")} value={active.length} tone={active.length ? "text-red" : ""} />
        <StatCard label={tx("Новых")} value={active.filter((r) => r.status === "pending").length} />
        <StatCard label={tx("Калибровки")} value={active.filter((r) => r.kind === "calibration").length} />
        <StatCard label={tx("Сертификаты")} value={active.filter((r) => r.kind === "certificate").length} />
      </section>

      <div className="mb-3 flex rounded-sm border bg-card p-0.5 w-fit">
        <Button size="sm" variant={onlyActive ? "secondary" : "ghost"} className="h-7 text-xs" onClick={() => setOnlyActive(true)}>{tx("Активные")}</Button>
        <Button size="sm" variant={!onlyActive ? "secondary" : "ghost"} className="h-7 text-xs" onClick={() => setOnlyActive(false)}>{tx("Весь журнал")}</Button>
      </div>

      <div className="overflow-hidden rounded-sm border bg-card shadow-panel">
        <table className="w-full text-xs">
          <thead className="bg-muted/60 text-[10px] uppercase text-muted-foreground"><tr>{[tx("Создано"), tx("Тип"), tx("О чём"), tx("Срок"), tx("Осталось"), tx("Ответственный"), tx("Состояние"), tx("Показано"), tx("Прочитано"), ""].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {!reminders.ready && <tr><td colSpan={10} className="px-3 py-6 text-center text-muted-foreground">{tx("Загрузка…")}</td></tr>}
            {reminders.ready && rows.length === 0 && <tr><td colSpan={10} className="px-3 py-6 text-center text-muted-foreground"><BellRing className="mx-auto mb-1 size-5" />{onlyActive ? tx("Активных напоминаний нет") : tx("Журнал напоминаний пуст")}</td></tr>}
            {rows.map((r) => {
              const left = r.due_on ? daysBetween(todayIso(), r.due_on) : null;
              const st = STATE[r.status] ?? { title: r.status, tone: "bg-muted" };
              return (
                <tr key={r.id} className="border-t">
                  <td className="px-3 py-2 tabular-nums">{stamp(r.created_at)}</td>
                  <td className="px-3 py-2">{r.kind === "calibration" ? tx("Калибровка") : tx("Сертификат")}</td>
                  <td className="px-3 py-2 font-medium">{r.title}</td>
                  <td className="px-3 py-2 tabular-nums">{showDate(r.due_on)}</td>
                  <td className={`px-3 py-2 tabular-nums ${left !== null && left < 0 ? "font-semibold text-red" : ""}`}>{left === null ? "—" : left < 0 ? tx("просрочено {0} дн.", -left) : tx("{0} дн.", left)}</td>
                  <td className="px-3 py-2">{who(r.responsible_user_id)}</td>
                  <td className="px-3 py-2"><Pill tone={st.tone}>{st.title}</Pill></td>
                  <td className="px-3 py-2 tabular-nums">{stamp(r.shown_at)}</td>
                  <td className="px-3 py-2 tabular-nums">{r.read_at ? `${stamp(r.read_at)}${r.read_by ? ` · ${who(r.read_by)}` : ""}` : "—"}</td>
                  <td className="px-3 py-2 text-right">{r.status !== "dismissed" && mine(r) && <Button size="sm" variant="outline" className="h-7" onClick={() => void read([r.id])}>{tx("Прочитано")}</Button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {flashNode}
    </AppShell>
  );
}
