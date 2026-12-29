import { tx } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, Lock, Trash2, UserX } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { downloadBlob, inputCls, useFlash } from "@/components/lab-ui";
import { supabase } from "@/integrations/supabase/client";
import { deleteLab } from "@/lib/data-ops.functions";
import { archiveFileName, buildArchiveZip, parseArchive } from "@/lib/lab-archive";
import { useRows } from "@/lib/lab-rows";
import { BACKUP_FACTS, RETENTION } from "@/lib/retention";
import { formatSeen, useAccess } from "@/lib/roles";
import { errText } from "@/components/account-dialogs";

export const Route = createFileRoute("/data")({
  head: () => ({ meta: [
    { title: tx("Данные и архив — Lab Master") },
    { name: "description", content: tx("Выгрузка всех данных лаборатории одним архивом, сроки хранения, резервные копии, удаление персональных данных и лаборатории.") },
    { property: "og:title", content: tx("Данные и архив — Lab Master") },
    { property: "og:description", content: tx("Экспорт, хранение и удаление данных лаборатории.") },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: DataPage,
});

type Deletion = { id: string; kind: string; requested_as: string; requested_at: string; counts: Record<string, number> };
const card = "rounded-sm border bg-card shadow-panel";
const cardHead = "border-b px-3 py-2 text-[10px] font-semibold uppercase text-muted-foreground";

function DataPage() {
  const { user, labId, labName, isDemo, signOut } = useAccess();
  const isHead = user.role === "head" && user.login !== "demo";
  const personnel = useRows("personnel");
  const removeLab = useServerFn(deleteLab);
  const [flashNode, flash] = useFlash();
  const [busy, setBusy] = useState<"export" | "erase" | "delete" | null>(null);
  const [personId, setPersonId] = useState("");
  const [personConfirm, setPersonConfirm] = useState("");
  const [labConfirm, setLabConfirm] = useState("");
  const [log, setLog] = useState<Deletion[]>([]);
  const person = personnel.rows.find((p) => p.id === personId);

  const loadLog = useCallback(async () => {
    if (!labId || !isHead) return;
    const { data } = await supabase.from("data_deletion_log").select("id, kind, requested_as, requested_at, counts").eq("lab_id", labId).order("requested_at", { ascending: false }).limit(50);
    setLog((data ?? []) as Deletion[]);
  }, [labId, isHead]);
  useEffect(() => { void loadLog(); }, [loadLog]);

  const exportAll = async () => {
    setBusy("export");
    try {
      const { data, error } = await supabase.rpc("export_lab_archive", {});
      if (error) throw new Error(error.code === "42501" ? tx("Выгрузить данные может только руководитель лаборатории") : tx("Не удалось собрать архив"));
      const archive = parseArchive(data);
      const { bytes, manifest } = await buildArchiveZip(archive);
      downloadBlob(new Blob([bytes.slice().buffer as ArrayBuffer], { type: "application/zip" }), archiveFileName(manifest.lab.lab_name, manifest.exported_at));
      flash(tx("Архив собран: {0} записей. Выгрузка записана в журнал изменений.", manifest.files.filter((f) => f.path.endsWith(".json")).reduce((n, f) => n + f.rows, 0)));
    } catch (err) { flash(errText(err), true); }
    setBusy(null);
  };

  const erase = async () => {
    if (!person) return;
    setBusy("erase");
    const { data, error } = await supabase.rpc("erase_personal_data", { _personnel_id: person.id, _confirm: personConfirm });
    setBusy(null);
    if (error) { flash(error.code === "22023" ? tx("Имя введено неточно") : error.code === "42501" ? tx("Стереть данные может только руководитель лаборатории") : tx("Не удалось стереть данные"), true); return; }
    const kept = (data as { approved_protocols_kept?: number } | null)?.approved_protocols_kept ?? 0;
    setPersonId(""); setPersonConfirm("");
    await Promise.all([personnel.reload(), loadLog()]);
    flash(kept ? tx("Персональные данные стёрты. Имя осталось в {0} утверждённых протоколах — их нельзя изменить.", kept) : tx("Персональные данные стёрты."));
  };

  const removeAll = async () => {
    if (!labId) return;
    setBusy("delete");
    try {
      await removeLab({ data: { labId, confirm: labConfirm } });
      await signOut();
      window.location.assign("/");
    } catch (err) { flash(errText(err), true); setBusy(null); }
  };

  if (!isHead) return (
    <AppShell active={tx("Данные и архив")} breadcrumb={tx("Данные и архив")}>
      <div className="mx-auto mt-20 max-w-md rounded-sm border bg-card p-6 text-center shadow-panel">
        <Lock className="mx-auto mb-2 size-6 text-muted-foreground" />
        <div className="text-sm font-semibold">{tx("Нет доступа")}</div>
        <div className="mt-1 text-xs text-muted-foreground">{tx("Выгрузка и удаление данных доступны только руководителю лаборатории.")}</div>
      </div>
    </AppShell>
  );

  return (
    <AppShell active={tx("Данные и архив")} breadcrumb={tx("Данные и архив")}>
      <div className="mb-4">
        <h1 className="text-lg font-bold">{tx("Данные и архив")}</h1>
        <p className="text-xs text-muted-foreground">{tx("Доступно только руководителю лаборатории · выгрузка, резервные копии, сроки хранения и удаление")}</p>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <section className={card}>
          <div className={cardHead}>{tx("Выгрузка всех данных")}</div>
          <div className="space-y-3 p-3 text-xs">
            <p className="text-muted-foreground">{tx("Один ZIP-архив со всеми таблицами лаборатории в CSV и JSON, манифестом с датой, названием лаборатории, версией формата и контрольными суммами файлов. В архив входят удалённые записи, журнал изменений и список сотрудников; паролей в нём нет.")}</p>
            <Button size="sm" disabled={busy !== null} onClick={() => void exportAll()}><Download className="mr-1 size-3.5" />{tx("Скачать архив лаборатории")}</Button>
            <p className="text-[10px] text-muted-foreground">{tx("Архив содержит персональные данные сотрудников — храните его в надёжном месте.")}</p>
          </div>
        </section>
        <section className={card}>
          <div className={cardHead}>{tx("Резервные копии и восстановление")}</div>
          <ul className="list-disc space-y-2 p-3 pl-7 text-xs text-muted-foreground">{BACKUP_FACTS.map((f) => <li key={f}>{f}</li>)}</ul>
        </section>
        <section className={`${card} col-span-2`}>
          <div className={cardHead}>{tx("Сроки хранения")}</div>
          <table className="w-full text-xs">
            <tbody>
              {RETENTION.map((r) => (
                <tr key={r.what} className="border-t first:border-t-0">
                  <td className="w-1/2 px-3 py-2 font-medium">{r.what}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.period}{r.proposed && <span className="ml-2 rounded-sm bg-yellow/20 px-1.5 py-0.5 text-[10px] text-yellow">{tx("проект, не утверждено")}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className={card}>
          <div className={cardHead}>{tx("Удаление персональных данных сотрудника")}</div>
          <div className="space-y-3 p-3 text-xs">
            <p className="text-muted-foreground">{tx("Стирает имя, должность и сертификаты сотрудника и убирает их из журнала изменений. Имя в уже утверждённых протоколах остаётся: это технические записи, которые нельзя изменить; они удаляются вместе с лабораторией. Действие необратимо.")}</p>
            <label className="block"><span className="mb-1 block font-medium text-muted-foreground">{tx("Сотрудник")}</span>
              <select aria-label={tx("Сотрудник")} className={inputCls} value={personId} onChange={(e) => { setPersonId(e.target.value); setPersonConfirm(""); }}>
                <option value="">{tx("Выберите сотрудника")}</option>
                {personnel.rows.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </label>
            {person && <label className="block"><span className="mb-1 block font-medium text-muted-foreground">{tx("Для подтверждения введите имя:")} {person.full_name}</span><input aria-label={tx("Подтверждение имени")} className={inputCls} value={personConfirm} onChange={(e) => setPersonConfirm(e.target.value)} /></label>}
            <Button size="sm" variant="outline" disabled={busy !== null || !person || personConfirm.trim() !== person.full_name.trim()} onClick={() => void erase()}><UserX className="mr-1 size-3.5" />{tx("Стереть персональные данные")}</Button>
          </div>
        </section>
        <section className={`${card} border-red/40`}>
          <div className={cardHead}>{tx("Удаление лаборатории")}</div>
          <div className="space-y-3 p-3 text-xs">
            {isDemo ? <p className="text-muted-foreground">{tx("Демо-лаборатория не удаляется: администратор портала возвращает её к исходным вымышленным данным.")}</p> : (
              <>
                <p className="text-muted-foreground">{tx("Удаляет лабораторию целиком: все записи, журнал изменений, настройки и учётные записи всех сотрудников, включая вашу. Восстановить можно только из заранее скачанного архива. В журнале удалений останется запись о том, кто и когда удалил, без самих данных.")}</p>
                <label className="block"><span className="mb-1 block font-medium text-muted-foreground">{tx("Для подтверждения введите название лаборатории:")} {labName}</span><input aria-label={tx("Подтверждение названия лаборатории")} className={inputCls} value={labConfirm} onChange={(e) => setLabConfirm(e.target.value)} /></label>
                <Button size="sm" variant="destructive" disabled={busy !== null || !labName || labConfirm.trim() !== labName.trim()} onClick={() => void removeAll()}><Trash2 className="mr-1 size-3.5" />{tx("Удалить лабораторию навсегда")}</Button>
              </>
            )}
          </div>
        </section>
        <section className={`${card} col-span-2`}>
          <div className={cardHead}>{tx("Журнал удалений ·")} {log.length}</div>
          {log.length === 0 ? <div className="px-3 py-4 text-center text-xs text-muted-foreground">{tx("Удалений не было")}</div> : (
            <table className="w-full text-xs">
              <tbody>
                {log.map((d) => (
                  <tr key={d.id} className="border-t first:border-t-0">
                    <td className="px-3 py-2 tabular-nums">{formatSeen(d.requested_at)}</td>
                    <td className="px-3 py-2 font-medium">{d.kind === "person" ? tx("Стёрты персональные данные сотрудника") : tx("Удалена лаборатория")}</td>
                    <td className="px-3 py-2 text-muted-foreground">{d.requested_as === "head" ? tx("Руководитель лаборатории") : tx("Администратор портала")}</td>
                    <td className="px-3 py-2 text-muted-foreground">{Object.entries(d.counts).map(([k, v]) => `${k}: ${v}`).join(" · ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      {flashNode}
    </AppShell>
  );
}
