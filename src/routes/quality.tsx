import { fmtDate, tk, tx } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Download, FileText, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAccess } from "@/lib/roles";
import { useLabData } from "@/lib/lab-data";
const TODAY = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
const ru = (s: string) => fmtDate(s);

export const Route = createFileRoute("/quality")({
  head: () => ({
    meta: [
      { title: tx("Качество и аудит ISO/IEC 17025 — Lab Master") },
      { name: "description", content: tx("Внутренние аудиты, несоответствия и корректирующие действия, документы СМК и готовность лаборатории НК к аккредитации.") },
      { property: "og:title", content: tx("Качество и аудит ISO/IEC 17025 — Lab Master") },
      { property: "og:description", content: tx("Аудиты, CAPA, документы СМК и чек-лист соответствия ISO/IEC 17025.") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: QualityPage,
});

type AuditStatus = "Запланирован" | "Проводится" | "Завершён";
type Audit = { id: string; title: string; kind: "Внутренний" | "Внешний (орган по аккредитации)" | "Надзорный"; scope: string; clauses: string; date: string; lead: string; status: AuditStatus; findings: number };
type NcStatus = "Открыто" | "Анализ причин" | "Выполнение CAPA" | "Проверка результативности" | "Закрыто";
type Nc = { id: string; num: string; title: string; clause: string; severity: "Значительное" | "Малозначительное" | "Замечание"; source: string; owner: string; due: string; status: NcStatus; cause: string; action: string; log: { at: string; who: string; what: string }[] };
type Doc = { id: string; code: string; title: string; version: string; approved: string; review: string; owner: string };
type Req = { id: string; clause: string; title: string; ok: boolean };

const NC_FLOW: NcStatus[] = [tk("Открыто"), tk("Анализ причин"), tk("Выполнение CAPA"), tk("Проверка результативности"), tk("Закрыто")];
// Statuses, kinds and categories are stored in Russian and shown through tx(value).
const AUDIT_KINDS = [tk("Внутренний"), tk("Внешний (орган по аккредитации)"), tk("Надзорный")] as const;
void AUDIT_KINDS;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const plus = (n: number) => { const d = new Date(TODAY); d.setDate(d.getDate() + n); return iso(d); };
const daysTo = (s: string) => Math.round((new Date(s).getTime() - TODAY.getTime()) / 864e5);

const SEED = {
  audits: [] as Audit[],
  ncs: [] as Nc[],
  docs: [] as Doc[],
  reqs: [
    ["4.1", tk("Беспристрастность")], ["4.2", tk("Конфиденциальность")], ["5", tk("Требования к структуре")], ["6.2", tk("Персонал и аттестация")],
    ["6.3", tk("Помещения и условия окружающей среды")], ["6.4", tk("Оборудование")], ["6.5", tk("Метрологическая прослеживаемость")], ["6.6", tk("Внешние продукция и услуги")],
    ["7.2", tk("Выбор и валидация методик")], ["7.4", tk("Обращение с объектами испытаний")], ["7.5", tk("Технические записи")], ["7.6", tk("Неопределённость измерений")],
    ["7.7", tk("Обеспечение достоверности результатов")], ["7.8", tk("Отчётность о результатах")], ["7.9", tk("Жалобы")], ["7.10", tk("Несоответствующая работа")],
    ["8.3", tk("Управление документами")], ["8.4", tk("Управление записями")], ["8.5", tk("Риски и возможности")], ["8.7", tk("Корректирующие действия")],
    ["8.8", tk("Внутренние аудиты")], ["8.9", tk("Анализ со стороны руководства")],
  ].map(([clause, title], i) => ({ id: `r${i}`, clause: clause!, title: title!, ok: false })) as Req[],
};
type State = typeof SEED;
const EMPTY: State = SEED;

const sevTone = { "Значительное": "bg-red/15 text-red", "Малозначительное": "bg-yellow/20 text-yellow", "Замечание": "bg-blue/15 text-blue" } as const;
const auditTone = { "Запланирован": "bg-blue/15 text-blue", "Проводится": "bg-yellow/20 text-yellow", "Завершён": "bg-green/15 text-green" } as const;
const Pill = ({ c, children }: { c: string; children: React.ReactNode }) => <span className={`inline-flex rounded-sm px-1.5 py-0.5 text-[11px] font-medium ${c}`}>{children}</span>;
const input = "h-8 w-full rounded-sm border bg-background px-2 text-xs";

function QualityPage() {
  const { user, can } = useAccess();
  const manage = user.role === "head" || user.role === "auditor";
  const [stored, setS] = useLabData<State>("quality", EMPTY);
  // A stored block may lack a list (older or seeded data): fall back to the empty one, keeping saved ticks.
  const s = useMemo<State>(() => {
    const v = (stored && typeof stored === "object" ? stored : {}) as Partial<State>;
    return {
      audits: Array.isArray(v.audits) ? v.audits : EMPTY.audits,
      ncs: Array.isArray(v.ncs) ? v.ncs : EMPTY.ncs,
      docs: Array.isArray(v.docs) ? v.docs : EMPTY.docs,
      reqs: Array.isArray(v.reqs) && v.reqs.length ? v.reqs : EMPTY.reqs,
    };
  }, [stored]);
  const [tab, setTab] = useState<"audits" | "ncs" | "docs" | "reqs">("audits");
  const [toast, setToast] = useState<string | null>(null);
  const [openNc, setOpenNc] = useState<string | null>(null);
  const [newAudit, setNewAudit] = useState(false);
  const [newNc, setNewNc] = useState(false);
  const [ncFilter, setNcFilter] = useState<string>("Все");

  const save = (fn: (p: State) => State) => setS(fn);
  const notify = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2500); };
  const stamp = () => ru(iso(new Date()));

  const readiness = Math.round((s.reqs.filter((r) => r.ok).length / s.reqs.length) * 100);
  const openNcs = s.ncs.filter((n) => n.status !== "Закрыто");
  const overdueNcs = openNcs.filter((n) => daysTo(n.due) < 0);
  const docsDue = s.docs.filter((d) => daysTo(d.review) < 30);
  const nc = s.ncs.find((n) => n.id === openNc);

  const exportCsv = () => {
    const rows = [["№", tx("Несоответствие"), tx("Пункт"), tx("Категория"), tx("Источник"), tx("Ответственный"), tx("Срок"), tx("Статус"), tx("Причина"), tx("Действие")],
      ...s.ncs.map((n) => [n.num, n.title, n.clause, tx(n.severity), n.source, n.owner, ru(n.due), tx(n.status), n.cause, n.action])];
    const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `capa-register-${iso(new Date())}.csv`; a.click();
    notify(tx("Реестр несоответствий выгружен"));
  };

  const advance = (id: string) => save((p) => ({ ...p, ncs: p.ncs.map((n) => {
    if (n.id !== id) return n;
    const next = NC_FLOW[Math.min(NC_FLOW.indexOf(n.status) + 1, NC_FLOW.length - 1)]!;
    return { ...n, status: next, log: [...n.log, { at: stamp(), who: user.name, what: tx("Статус → «{0}»", tx(next)) }] };
  }) }));

  const tabs = [
    { k: "audits", l: tx("Программа аудитов"), n: s.audits.length },
    { k: "ncs", l: tx("Несоответствия и CAPA"), n: openNcs.length },
    { k: "docs", l: tx("Документы СМК"), n: s.docs.length },
    { k: "reqs", l: tx("Чек-лист ISO/IEC 17025"), n: `${readiness}%` },
  ] as const;

  return (
    <AppShell active={tx("Качество и аудит ISO 17025")} breadcrumb={tx("Качество и аудит ISO 17025")}>
      <div className="space-y-3 p-4">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-lg font-semibold">{tx("Качество и аудит ISO/IEC 17025")}</h1>
            <p className="text-xs text-muted-foreground">{tx("Система менеджмента качества лаборатории · вы вошли как")} {user.name}{manage ? "" : tx(" (только просмотр и выполнение назначенных действий)")}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={!can("docs.export")} onClick={exportCsv}><Download className="mr-1 h-3.5 w-3.5" />{tx("Экспорт CAPA")}</Button>
            <Button size="sm" variant="outline" disabled={!manage} onClick={() => setNewNc(true)}><AlertTriangle className="mr-1 h-3.5 w-3.5" />{tx("Несоответствие")}</Button>
            <Button size="sm" disabled={!manage} onClick={() => setNewAudit(true)}><Plus className="mr-1 h-3.5 w-3.5" />{tx("Запланировать аудит")}</Button>
          </div>
        </div>

        {(overdueNcs.length > 0 || docsDue.length > 0) && (
          <div className="flex items-center gap-3 rounded-sm border border-red/40 bg-red/8 px-3 py-2 text-xs">
            <AlertTriangle className="h-4 w-4 text-red" />
            <span><b>{overdueNcs.length}</b> {tx("CAPA с нарушенным сроком ·")} <b>{docsDue.length}</b> {tx("документов требуют пересмотра (<30 дн.)")}</span>
            <button className="ml-auto underline" onClick={() => { setTab("ncs"); setNcFilter("Просрочено"); }}>{tx("Показать просроченные")}</button>
          </div>
        )}

        <div className="grid grid-cols-4 gap-3">
          {[
            { l: tx("Готовность к аккредитации"), v: `${readiness}%`, i: ShieldCheck, t: readiness >= 90 ? "text-green" : "text-yellow" },
            { l: tx("Открытые несоответствия"), v: openNcs.length, i: AlertTriangle, t: "text-red" },
            { l: tx("Ближайший аудит"), v: (() => { const a = s.audits.filter((x) => x.status === "Запланирован").sort((a, b) => a.date.localeCompare(b.date))[0]; return a ? tx("через {0} дн.", daysTo(a.date)) : "—"; })(), i: ClipboardCheck, t: "text-blue" },
            { l: tx("Документов на пересмотр"), v: docsDue.length, i: FileText, t: "text-yellow" },
          ].map(({ l, v, i: I, t }) => (
            <div key={l} className="rounded-sm border bg-card p-3 shadow-panel">
              <div className="flex items-center justify-between text-xs text-muted-foreground">{l}<I className={`h-4 w-4 ${t}`} /></div>
              <div className="mt-1 text-xl font-semibold tabular-nums">{v}</div>
            </div>
          ))}
        </div>

        <div className="flex gap-1 border-b">
          {tabs.map((t) => (
            <button key={t.k} onClick={() => setTab(t.k)} className={`-mb-px border-b-2 px-3 py-2 text-xs ${tab === t.k ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              {t.l} <span className="ml-1 rounded-sm bg-muted px-1 tabular-nums">{t.n}</span>
            </button>
          ))}
        </div>

        <div className="rounded-sm border bg-card shadow-panel">
          {tab === "audits" && (
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-left text-muted-foreground"><tr>{[tx("Аудит"), tx("Вид"), tx("Область"), tx("Пункты"), tx("Дата"), tx("Руководитель"), tx("Выявлено"), tx("Статус"), ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {[...s.audits].sort((a, b) => a.date.localeCompare(b.date)).map((a) => (
                  <tr key={a.id} className="border-t">
                    <td className="px-3 py-2 font-medium">{a.title}</td><td className="px-3 py-2">{tx(a.kind)}</td><td className="px-3 py-2 text-muted-foreground">{a.scope}</td>
                    <td className="px-3 py-2 tabular-nums">{a.clauses}</td><td className="px-3 py-2 tabular-nums">{ru(a.date)}</td><td className="px-3 py-2">{a.lead}</td>
                    <td className="px-3 py-2 tabular-nums">{a.findings}</td><td className="px-3 py-2"><Pill c={auditTone[a.status]}>{tx(a.status)}</Pill></td>
                    <td className="px-3 py-2 text-right">
                      {manage && a.status !== "Завершён" && (
                        <Button size="sm" variant="outline" className="h-6 text-[11px]" onClick={() => { save((p) => ({ ...p, audits: p.audits.map((x) => x.id === a.id ? { ...x, status: x.status === "Запланирован" ? tk("Проводится") : tk("Завершён") } : x) })); notify(a.status === "Запланирован" ? tx("Аудит начат") : tx("Аудит завершён, отчёт сформирован")); }}>
                          {a.status === "Запланирован" ? tx("Начать") : tx("Завершить")}
                        </Button>
                      )}
                      {manage && a.status === "Проводится" && (
                        <Button size="sm" variant="ghost" className="ml-1 h-6 text-[11px]" onClick={() => save((p) => ({ ...p, audits: p.audits.map((x) => x.id === a.id ? { ...x, findings: x.findings + 1 } : x) }))}>{tx("+ находка")}</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === "ncs" && (
            <>
              <div className="flex gap-2 border-b p-2">
                {[tk("Все"), tk("Открытые"), tk("Просрочено"), tk("Закрыто")].map((f) => (
                  <button key={f} onClick={() => setNcFilter(f)} className={`rounded-sm px-2 py-1 text-xs ${ncFilter === f ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{tx(f)}</button>
                ))}
              </div>
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-left text-muted-foreground"><tr>{["№", tx("Несоответствие"), tx("Пункт"), tx("Категория"), tx("Источник"), tx("Ответственный"), tx("Срок"), tx("Статус")].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {s.ncs.filter((n) => ncFilter === "Все" || (ncFilter === "Открытые" && n.status !== "Закрыто") || (ncFilter === "Закрыто" && n.status === "Закрыто") || (ncFilter === "Просрочено" && n.status !== "Закрыто" && daysTo(n.due) < 0)).map((n) => {
                    const late = n.status !== "Закрыто" && daysTo(n.due) < 0;
                    return (
                      <tr key={n.id} onClick={() => setOpenNc(n.id)} className="cursor-pointer border-t hover:bg-muted/40">
                        <td className="px-3 py-2 font-mono">{n.num}</td><td className="px-3 py-2 font-medium">{n.title}</td><td className="px-3 py-2">{n.clause}</td>
                        <td className="px-3 py-2"><Pill c={sevTone[n.severity]}>{tx(n.severity)}</Pill></td><td className="px-3 py-2">{n.source}</td><td className="px-3 py-2">{n.owner}</td>
                        <td className={`px-3 py-2 tabular-nums ${late ? "font-medium text-red" : ""}`}>{ru(n.due)}{late && tx(" (−{0} дн.)", -daysTo(n.due))}</td>
                        <td className="px-3 py-2"><Pill c={n.status === "Закрыто" ? "bg-green/15 text-green" : "bg-yellow/20 text-yellow"}>{tx(n.status)}</Pill></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}

          {tab === "docs" && (
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-left text-muted-foreground"><tr>{[tx("Код"), tx("Наименование"), tx("Ред."), tx("Утверждён"), tx("Пересмотр"), tx("Владелец"), ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {s.docs.map((d) => {
                  const left = daysTo(d.review);
                  return (
                    <tr key={d.id} className="border-t">
                      <td className="px-3 py-2 font-mono">{d.code}</td><td className="px-3 py-2 font-medium">{d.title}</td><td className="px-3 py-2 tabular-nums">{d.version}</td>
                      <td className="px-3 py-2 tabular-nums">{ru(d.approved)}</td>
                      <td className="px-3 py-2"><Pill c={left < 0 ? "bg-red/15 text-red" : left < 30 ? "bg-yellow/20 text-yellow" : "bg-green/15 text-green"}>{ru(d.review)} · {left < 0 ? tx("просрочен {0} дн.", -left) : tx("{0} дн.", left)}</Pill></td>
                      <td className="px-3 py-2">{d.owner}</td>
                      <td className="px-3 py-2 text-right">
                        <Button size="sm" variant="outline" className="h-6 text-[11px]" disabled={user.role !== "head"} onClick={() => { save((p) => ({ ...p, docs: p.docs.map((x) => x.id === d.id ? { ...x, version: `${Math.floor(parseFloat(x.version)) + 1}.0`, approved: iso(TODAY), review: plus(365) } : x) })); notify(tx("{0}: утверждена новая редакция", d.code)); }}>{tx("Пересмотреть")}</Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === "reqs" && (
            <div className="p-3">
              <div className="mb-3 h-2 rounded-sm bg-muted"><div className={`h-2 rounded-sm ${readiness >= 90 ? "bg-green" : "bg-yellow"}`} style={{ width: `${readiness}%` }} /></div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                {s.reqs.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-xs hover:bg-muted/40">
                    <Checkbox checked={r.ok} disabled={!manage} onCheckedChange={(v) => save((p) => ({ ...p, reqs: p.reqs.map((x) => x.id === r.id ? { ...x, ok: !!v } : x) }))} />
                    <span className="w-10 font-mono text-muted-foreground">{tx("п.")} {r.clause}</span>
                    <span className="flex-1">{tx(r.title)}</span>
                    {r.ok ? <CheckCircle2 className="h-3.5 w-3.5 text-green" /> : <span className="text-[11px] text-red">{tx("требует действий")}</span>}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog open={!!nc} onOpenChange={(o) => !o && setOpenNc(null)}>
        <DialogContent className="max-w-2xl">
          {nc && (() => {
            const mine = user.name.startsWith(nc.owner.split(" ")[0]!) || nc.owner === user.name;
            const mayWork = manage || mine;
            const upd = (patch: Partial<Nc>) => save((p) => ({ ...p, ncs: p.ncs.map((x) => x.id === nc.id ? { ...x, ...patch } : x) }));
            const next = NC_FLOW[NC_FLOW.indexOf(nc.status) + 1];
            const needManage = next === "Закрыто";
            return (
              <>
                <DialogHeader><DialogTitle className="text-sm">{nc.num} · {nc.title}</DialogTitle></DialogHeader>
                <div className="flex gap-1">
                  {NC_FLOW.map((st, i) => <div key={st} className={`flex-1 rounded-sm px-1 py-1 text-center text-[10px] ${i <= NC_FLOW.indexOf(nc.status) ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{tx(st)}</div>)}
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div><div className="text-muted-foreground">{tx("Пункт стандарта")}</div>{tx("п.")} {nc.clause}</div>
                  <div><div className="text-muted-foreground">{tx("Ответственный")}</div>{nc.owner}</div>
                  <div><div className="text-muted-foreground">{tx("Срок")}</div>{ru(nc.due)}</div>
                </div>
                <label className="text-xs">{tx("Анализ коренной причины")}
                  <textarea className="mt-1 w-full rounded-sm border bg-background p-2 text-xs" rows={2} disabled={!mayWork || nc.status === "Закрыто"} value={nc.cause} onChange={(e) => upd({ cause: e.target.value })} />
                </label>
                <label className="text-xs">{tx("Корректирующее действие")}
                  <textarea className="mt-1 w-full rounded-sm border bg-background p-2 text-xs" rows={2} disabled={!mayWork || nc.status === "Закрыто"} value={nc.action} onChange={(e) => upd({ action: e.target.value })} />
                </label>
                <div className="max-h-28 overflow-auto rounded-sm border p-2 text-[11px]">
                  {nc.log.map((l, i) => <div key={i}><span className="tabular-nums text-muted-foreground">{l.at}</span> · {l.who}: {l.what}</div>)}
                </div>
                <div className="flex justify-between">
                  <Button size="sm" variant="ghost" disabled={user.role !== "head"} onClick={() => { save((p) => ({ ...p, ncs: p.ncs.filter((x) => x.id !== nc.id) })); setOpenNc(null); notify(tx("Запись удалена")); }}><Trash2 className="mr-1 h-3.5 w-3.5" />{tx("Удалить")}</Button>
                  {next && (
                    <Button size="sm" disabled={needManage ? !manage : !mayWork} onClick={() => {
                      if (next === "Выполнение CAPA" && !nc.cause.trim()) return notify(tx("Заполните анализ причин"));
                      if (next === "Проверка результативности" && !nc.action.trim()) return notify(tx("Опишите корректирующее действие"));
                      advance(nc.id); notify(tx("Статус: {0}", tx(next)));
                    }}>→ {tx(next)}</Button>
                  )}
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      <FormDialog open={newAudit} onClose={() => setNewAudit(false)} title={tx("Запланировать аудит")}
        fields={[["title", tx("Наименование"), tx("Внутренний аудит: ")], ["scope", tx("Область"), ""], ["clauses", tx("Пункты ISO/IEC 17025"), "7.2, 7.8"], ["date", tx("Дата"), plus(30), "date"], ["lead", tx("Руководитель аудита"), ""]]}
        onSubmit={(v) => { save((p) => ({ ...p, audits: [...p.audits, { id: `a${Date.now()}`, title: v["title"]!, scope: v["scope"]!, clauses: v["clauses"]!, date: v["date"]!, lead: v["lead"]!, kind: tk("Внутренний"), status: tk("Запланирован"), findings: 0 }] })); notify(tx("Аудит добавлен в программу")); }} />

      <FormDialog open={newNc} onClose={() => setNewNc(false)} title={tx("Регистрация несоответствия")}
        fields={[["title", tx("Описание"), ""], ["clause", tx("Пункт стандарта"), "7.8"], ["severity", tx("Категория"), tk("Малозначительное"), [tk("Значительное"), tk("Малозначительное"), tk("Замечание")]], ["source", tx("Источник"), tx("Внутренний аудит")], ["owner", tx("Ответственный"), ""], ["due", tx("Срок устранения"), plus(30), "date"]]}
        onSubmit={(v) => { save((p) => ({ ...p, ncs: [{ id: `n${Date.now()}`, num: tx("НС-{0}/26", 17 + p.ncs.length - 4), title: v["title"]!, clause: v["clause"]!, severity: v["severity"] as Nc["severity"], source: v["source"]!, owner: v["owner"]!, due: v["due"]!, status: tk("Открыто"), cause: "", action: "", log: [{ at: stamp(), who: user.name, what: tx("Зарегистрировано") }] }, ...p.ncs] })); setTab("ncs"); notify(tx("Несоответствие зарегистрировано")); }} />

      {toast && <div className="fixed bottom-10 right-6 z-50 rounded-sm border bg-popover px-4 py-2 text-xs text-popover-foreground shadow-panel">{toast}</div>}
    </AppShell>
  );
}

type Field = [string, string, string, ("date" | string[])?];
function FormDialog({ open, onClose, title, fields, onSubmit }: { open: boolean; onClose: () => void; title: string; fields: Field[]; onSubmit: (v: Record<string, string>) => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  useEffect(() => { if (open) setV(Object.fromEntries(fields.map((f) => [f[0], f[2]]))); }, [open]); // eslint-disable-line
  const valid = useMemo(() => fields.every((f) => (v[f[0]] ?? "").trim()), [v, fields]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle className="text-sm">{title}</DialogTitle></DialogHeader>
        <div className="space-y-2">
          {fields.map(([k, label, , type]) => (
            <label key={k} className="block text-xs">{label}
              {Array.isArray(type)
                ? <select className={input} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })}>{type.map((o) => <option key={o} value={o}>{tx(o)}</option>)}</select>
                : <input type={type ?? "text"} className={input} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={onClose}>{tx("Отмена")}</Button>
          <Button size="sm" disabled={!valid} onClick={() => { onSubmit(v); onClose(); }}>{tx("Сохранить")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
