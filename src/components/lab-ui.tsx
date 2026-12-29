import { tx } from "@/lib/i18n";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { parseCsv, type Checked, type Matrix } from "@/lib/table-import";

export const inputCls = "h-8 w-full rounded-sm border bg-background px-2 text-xs outline-none focus:ring-2 focus:ring-ring disabled:opacity-60";

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block text-xs ${className}`}>
      <span className="mb-1 block font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[10px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export const Pill = ({ tone, children }: { tone: string; children: ReactNode }) =>
  <span className={`inline-flex whitespace-nowrap rounded-sm px-1.5 py-0.5 text-[11px] font-medium ${tone}`}>{children}</span>;

export function StatCard({ label, value, tone, note }: { label: string; value: number | string; tone?: string; note?: string }) {
  return (
    <div className="rounded-sm border bg-card p-3 shadow-panel">
      <div className="text-[10px] font-medium uppercase text-muted-foreground">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${tone ?? ""}`}>{value}</div>
      {note && <div className="mt-0.5 text-[10px] text-muted-foreground">{note}</div>}
    </div>
  );
}

/** Short status message that disappears on its own. */
export function useFlash(): [ReactNode, (text: string, bad?: boolean) => void] {
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const flash = (text: string, bad = false) => {
    setMsg({ text, bad });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 6000);
  };
  const node = msg ? (
    <div role="status" className={`fixed bottom-10 right-6 z-[60] flex max-w-md items-start gap-2 rounded-sm border px-3 py-2 text-xs shadow-panel ${msg.bad ? "border-red/40 bg-card text-red" : "bg-card"}`}>
      {msg.bad ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green" />}
      <span>{msg.text}</span>
    </div>
  ) : null;
  return [node, flash];
}

export function Modal({ open, onClose, title, description, wide, children }: { open: boolean; onClose: () => void; title: string; description?: string; wide?: boolean; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={`max-h-[90vh] overflow-auto rounded-sm ${wide ? "max-w-5xl" : "max-w-2xl"}`}>
        <DialogHeader>
          <DialogTitle className="text-base">{title}</DialogTitle>
          <DialogDescription className="text-xs">{description ?? " "}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function readMatrix(file: File): Promise<Matrix> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    return await readSheet(file);
  }
  return parseCsv(await file.text());
}

/** File -> preview with per-row errors -> save of the valid rows only. Nothing is saved before the user confirms. */
export function ImportDialog<T extends Record<string, string>>({ open, onClose, title, templates, check, columns, onSave }: {
  open: boolean;
  onClose: () => void;
  title: string;
  templates: { href: string; label: string }[];
  check: (matrix: Matrix) => Checked<T>;
  columns: { key: keyof T & string; label: string }[];
  onSave: (rows: T[]) => Promise<string | null>;
}) {
  const [result, setResult] = useState<Checked<T> | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) { setResult(null); setFileName(""); setError(null); setBusy(false); } }, [open]);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null); setResult(null); setFileName(file.name);
    try {
      const matrix = await readMatrix(file);
      if (matrix.length < 2) { setError(tx("В файле нет строк с данными")); return; }
      setResult(check(matrix));
    } catch { setError(tx("Файл не удалось прочитать. Нужен CSV или Excel (.xlsx)")); }
  };
  const good = result?.rows.filter((r) => r.errors.length === 0) ?? [];
  const bad = (result?.rows.length ?? 0) - good.length;
  const save = async () => {
    setBusy(true);
    const err = await onSave(good.map((r) => r.values));
    setBusy(false);
    if (err) setError(err); else onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={title} wide description={tx("Выберите файл CSV или Excel. Сначала вы увидите проверку каждой строки — в реестр ничего не попадёт, пока вы не нажмёте «Сохранить».")}>
      <div className="space-y-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm border bg-background px-3 font-medium hover:bg-accent">
            <Upload className="size-3.5" />{tx("Выбрать файл")}
            <input type="file" accept=".csv,.xlsx,text/csv" className="sr-only" aria-label={tx("Файл для импорта")} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {fileName && <span className="text-muted-foreground">{fileName}</span>}
          <span className="ml-auto flex gap-3">{templates.map((t) => <a key={t.href} href={t.href} download className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"><Download className="size-3.5" />{t.label}</a>)}</span>
        </div>
        {error && <div role="alert" className="rounded-sm border border-red/40 bg-red/10 px-3 py-2 text-red">{error}</div>}
        {result?.problems.map((p) => <div key={p} className="rounded-sm border border-yellow/40 bg-yellow/10 px-3 py-2">{p}</div>)}
        {result && result.rows.length > 0 && (
          <>
            <div data-testid="import-summary" className="font-medium">{tx("Строк в файле:")} {result.rows.length} {tx("· готово к сохранению:")} {good.length} {tx("· с ошибками:")} {bad}</div>
            <div className="max-h-[46vh] overflow-auto rounded-sm border">
              <table className="w-full text-[11px]">
                <thead className="sticky top-0 bg-muted text-[10px] uppercase text-muted-foreground">
                  <tr><th className="px-2 py-1.5 text-left">{tx("Строка")}</th><th className="px-2 py-1.5 text-left">{tx("Проверка")}</th>{columns.map((c) => <th key={c.key} className="px-2 py-1.5 text-left">{c.label}</th>)}</tr>
                </thead>
                <tbody>
                  {result.rows.map((r) => (
                    <tr key={r.line} className={`border-t align-top ${r.errors.length ? "bg-red/5" : ""}`}>
                      <td className="px-2 py-1.5 tabular-nums">{r.line}</td>
                      <td className="px-2 py-1.5">{r.errors.length ? <ul className="space-y-0.5 text-red">{r.errors.map((e) => <li key={e}>{e}</li>)}</ul> : <span className="text-green">{tx("Готово")}</span>}</td>
                      {columns.map((c) => <td key={c.key} className="px-2 py-1.5">{r.values[c.key] || "—"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {bad > 0 && <p className="text-muted-foreground">{tx("Строки с ошибками не будут сохранены. Исправьте их в файле и загрузите его снова либо сохраните только готовые строки.")}</p>}
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={onClose}>{tx("Отмена")}</Button>
          <Button size="sm" disabled={busy || good.length === 0} onClick={() => void save()}>{tx("Сохранить")} {good.length ? `${good.length} ` : ""}{tx("строк")}</Button>
        </div>
      </div>
    </Modal>
  );
}
