import { tx } from "@/lib/i18n";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob, inputCls } from "@/components/lab-ui";
import { errText } from "@/components/account-dialogs";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { deleteLab } from "@/lib/data-ops.functions";
import { ArchiveError, archiveFileName, buildArchiveZip, parseArchive, readArchiveZip } from "@/lib/lab-archive";
import { formatSeen } from "@/lib/roles";

type Lab = Pick<Tables<"labs">, "id" | "lab_name" | "org_name" | "is_demo">;
type Waiting = Tables<"waitlist_requests">;
type ClientError = Tables<"client_errors">;
type Deletion = Tables<"data_deletion_log">;
const card = "mb-6 overflow-hidden rounded-sm border bg-card shadow-panel";
const cardHead = "border-b px-3 py-2 text-[10px] font-semibold uppercase text-muted-foreground";
const WAIT_STATUS: Record<string, string> = { new: tx("Новая"), contacted: tx("Связались"), closed: tx("Закрыта") };

/** Portal admin: waiting list, laboratory archives (export, restore, delete), error journal and deletion journal. */
export function AdminOperations({ notify }: { notify: (m: string) => void }) {
  const removeLab = useServerFn(deleteLab);
  const [labs, setLabs] = useState<Lab[]>([]);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [errors, setErrors] = useState<ClientError[]>([]);
  const [deletions, setDeletions] = useState<Deletion[]>([]);
  const [target, setTarget] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [l, w, e, d] = await Promise.all([
      supabase.from("labs").select("id, lab_name, org_name, is_demo").order("created_at"),
      supabase.from("waitlist_requests").select("*").order("created_at", { ascending: false }).limit(200),
      supabase.from("client_errors").select("*").order("created_at", { ascending: false }).limit(50),
      supabase.from("data_deletion_log").select("*").order("requested_at", { ascending: false }).limit(50),
    ]);
    setLabs(l.data ?? []); setWaiting(w.data ?? []); setErrors(e.data ?? []); setDeletions(d.data ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const exportLab = async (lab: Lab) => {
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("export_lab_archive", { _lab_id: lab.id });
      if (error) throw new Error(tx("Не удалось собрать архив"));
      const { bytes, manifest } = await buildArchiveZip(parseArchive(data));
      downloadBlob(new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/zip" }), archiveFileName(manifest.lab.lab_name, manifest.exported_at));
      notify(tx("Архив собран; выгрузка записана в журнал изменений лаборатории"));
    } catch (err) { notify(errText(err)); }
    setBusy(false);
  };

  const restore = async () => {
    if (!file || !target) return;
    setBusy(true);
    try {
      const { archive } = await readArchiveZip(new Uint8Array(await file.arrayBuffer()));
      const { data, error } = await supabase.rpc("restore_lab_archive", { _archive: archive as never, _lab_id: target });
      if (error) throw new Error(error.code === "23514" ? tx("В выбранной лаборатории уже есть записи — восстановление возможно только в пустую лабораторию") : error.code === "42501" ? tx("Только для администратора портала") : tx("Архив не удалось загрузить: данные не прошли проверку базы"));
      const counts = data as Record<string, number | boolean>;
      notify(tx("Восстановлено: {0}", Object.entries(counts).filter(([, v]) => typeof v === "number").map(([k, v]) => `${k} ${v}`).join(", ")));
      setFile(null); setTarget("");
    } catch (err) { notify(err instanceof ArchiveError ? err.message : errText(err)); }
    setBusy(false);
  };

  const remove = async (lab: Lab) => {
    const typed = window.prompt(tx("Лаборатория «{0}» будет удалена со всеми записями и учётными записями сотрудников. Для подтверждения введите её название:", lab.lab_name));
    if (typed === null) return;
    setBusy(true);
    try {
      const r = await removeLab({ data: { labId: lab.id, confirm: typed } });
      notify(`Лаборатория удалена. Учётных записей удалено: ${r.accountsRemoved}${r.accountsPending ? `, не удалось удалить: ${r.accountsPending}` : ""}`);
    } catch (err) { notify(errText(err)); }
    setBusy(false);
    await load();
  };

  return (
    <>
      <div className={card}>
        <div className={cardHead}>{tx("Лист ожидания пилота ·")} {waiting.filter((w) => w.status === "new").length} {tx("новых из")} {waiting.length}</div>
        <table className="w-full text-xs">
          <thead className="bg-muted/60 text-[10px] uppercase text-muted-foreground"><tr>{[tx("Дата"), tx("Запрос"), tx("Имя и организация"), tx("Почта"), tx("Страна · размер"), tx("Сообщение"), tx("Статус"), ""].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
          <tbody>
            {waiting.length === 0 && <tr><td colSpan={8} className="px-3 py-4 text-center text-muted-foreground">{tx("Заявок пока нет")}</td></tr>}
            {waiting.map((w) => (
              <tr key={w.id} className="border-t align-top">
                <td className="px-3 py-2 tabular-nums">{new Date(w.created_at).toLocaleDateString("ru-RU")}</td>
                <td className="px-3 py-2">{w.kind === "demo" ? tx("Демонстрация") : tx("Пилот")}</td>
                <td className="px-3 py-2"><div className="font-medium">{w.name}</div><div className="text-muted-foreground">{w.organisation}</div></td>
                <td className="px-3 py-2 font-mono">{w.email}</td>
                <td className="px-3 py-2 text-muted-foreground">{[w.country, w.team_size].filter(Boolean).join(" · ") || "—"}</td>
                <td className="max-w-xs px-3 py-2 text-muted-foreground [overflow-wrap:anywhere]">{w.message || "—"}</td>
                <td className="px-3 py-2">
                  <select aria-label={tx("Статус заявки {0}", w.email)} className={`${inputCls} w-28`} value={w.status} onChange={async (e) => { await supabase.from("waitlist_requests").update({ status: e.target.value }).eq("id", w.id); await load(); }}>
                    {Object.entries(WAIT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </td>
                <td className="px-3 py-2 text-right"><Button size="icon" variant="ghost" className="size-7" title={tx("Удалить заявку")} onClick={async () => { if (!window.confirm(tx("Удалить заявку {0}?", w.email))) return; await supabase.from("waitlist_requests").delete().eq("id", w.id); await load(); }}><Trash2 className="size-3.5" /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t px-3 py-2 text-[10px] text-muted-foreground">{tx("Заявки приходят с главной страницы. Писем заявителям система не отправляет — свяжитесь с ними сами.")}</div>
      </div>

      <div className={card}>
        <div className={cardHead}>{tx("Лаборатории: архив, восстановление, удаление ·")} {labs.length}</div>
        <table className="w-full text-xs">
          <tbody>
            {labs.map((l) => (
              <tr key={l.id} className="border-t first:border-t-0">
                <td className="px-3 py-2"><div className="font-medium">{l.lab_name}{l.is_demo && <span className="ml-2 rounded-sm bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{tx("демо")}</span>}</div><div className="text-muted-foreground">{l.org_name}</div></td>
                <td className="px-3 py-2 text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={busy} onClick={() => void exportLab(l)}><Download className="mr-1 size-3" />{tx("Архив")}</Button>
                    {!l.is_demo && <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={busy} onClick={() => void remove(l)}><Trash2 className="mr-1 size-3" />{tx("Удалить")}</Button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-2 border-t p-3 text-xs">
          <div className="font-medium">{tx("Восстановление из архива")}</div>
          <p className="max-w-3xl text-muted-foreground">{tx("Архив загружается только в пустую лабораторию (без оборудования, сотрудников и испытаний): сначала одобрите заявку новой лаборатории, затем выберите её здесь. Связи между записями, даты, авторы и журнал изменений сохраняются; сотрудников нужно пригласить заново.")}</p>
          <div className="flex max-w-3xl flex-wrap items-center gap-2">
            <input aria-label={tx("Файл архива")} type="file" accept=".zip,application/zip" className="text-xs" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <select aria-label={tx("Лаборатория для восстановления")} className={`${inputCls} w-64`} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">{tx("Пустая лаборатория…")}</option>
              {labs.filter((l) => !l.is_demo).map((l) => <option key={l.id} value={l.id}>{l.lab_name}</option>)}
            </select>
            <Button size="sm" disabled={busy || !file || !target} onClick={() => void restore()}><Upload className="mr-1 size-3.5" />{tx("Восстановить")}</Button>
          </div>
        </div>
      </div>

      <div className={card}>
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-[10px] font-semibold uppercase text-muted-foreground">{tx("Ошибки интерфейса за 30 дней · последние")} {errors.length}</span>
          {errors.length > 0 && <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={async () => { if (!window.confirm(tx("Очистить журнал ошибок?"))) return; await supabase.from("client_errors").delete().lte("created_at", new Date().toISOString()); await load(); }}>{tx("Очистить")}</Button>}
        </div>
        {errors.length === 0 ? <div className="px-3 py-4 text-center text-xs text-muted-foreground">{tx("Ошибок не записано")}</div> : (
          <table className="w-full text-xs">
            <tbody>
              {errors.map((e) => (
                <tr key={e.id} className="border-t align-top first:border-t-0">
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatSeen(e.created_at)}</td>
                  <td className="px-3 py-2 font-mono text-muted-foreground">{e.url}</td>
                  <td className="px-3 py-2"><details><summary className="cursor-pointer [overflow-wrap:anywhere]">{e.message}</summary><pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-[10px] text-muted-foreground">{e.stack || tx("Без стека")}{"\n"}{e.user_agent}</pre></details></td>
                  <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{e.user_id ? tx("Вошедший пользователь") : tx("Посетитель")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="border-t px-3 py-2 text-[10px] text-muted-foreground">{tx("Сюда попадают ошибки из браузеров пользователей. Если сайт недоступен целиком, записи не появятся — для этого нужен внешний монитор, который опрашивает /api/public/health.")}</div>
      </div>

      <div className={card}>
        <div className={cardHead}>{tx("Журнал удалений ·")} {deletions.length}</div>
        {deletions.length === 0 ? <div className="px-3 py-4 text-center text-xs text-muted-foreground">{tx("Удалений не было")}</div> : (
          <table className="w-full text-xs">
            <tbody>
              {deletions.map((d) => (
                <tr key={d.id} className="border-t first:border-t-0">
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatSeen(d.requested_at)}</td>
                  <td className="px-3 py-2 font-medium">{d.kind === "person" ? tx("Персональные данные сотрудника") : tx("Лаборатория")}</td>
                  <td className="px-3 py-2 text-muted-foreground">{d.requested_as === "head" ? tx("Руководитель") : d.requested_as === "portal_admin" ? tx("Администратор портала") : tx("Служебно")}</td>
                  <td className="px-3 py-2 text-muted-foreground">{Object.entries((d.counts ?? {}) as Record<string, number>).map(([k, v]) => `${k}: ${v}`).join(" · ")}</td>
                  <td className="px-3 py-2 text-red">{d.pending_account_ids.length > 0 ? tx("Не удалено учётных записей: {0}", d.pending_account_ids.length) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
