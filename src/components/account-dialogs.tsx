import { tx } from "@/lib/i18n";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { INVITE_TTL_DAYS, RESET_TTL_HOURS, linkUrl } from "@/lib/account-links";
import { createPasswordResetLink, createRecoveryCode, inviteMember } from "@/lib/accounts.functions";
import { ROLE_TITLE, type Person, type Role } from "@/lib/roles";

const ROLES: Role[] = ["head", "specialist", "auditor"];
const input = "h-8 w-full rounded-sm border bg-background px-2 text-xs outline-none focus:ring-2 focus:ring-ring";

export function errText(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  try { const j = JSON.parse(m) as { message?: string }[]; if (Array.isArray(j) && j[0]?.message) return tx(j[0].message); } catch { /* plain */ }
  return m ? tx(m) : tx("Ошибка");
}

export function LinkBox({ token, note }: { token: string; note: string }) {
  const [copied, setCopied] = useState(false);
  const url = linkUrl(window.location.origin, token);
  return (
    <div className="space-y-2 text-xs">
      <div className="flex gap-2">
        <input aria-label={tx("Одноразовая ссылка")} readOnly className={`${input} font-mono`} value={url} onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" size="sm" className="h-8 shrink-0" onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true); }}>
          {copied ? <Check className="mr-1 size-3.5" /> : <Copy className="mr-1 size-3.5" />}{copied ? tx("Скопировано") : tx("Копировать")}
        </Button>
      </div>
      <p className="text-muted-foreground">{note}</p>
    </div>
  );
}

const EMPTY = { name: "", position: "", email: "", role: "specialist" as Role };

export function InviteDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const invite = useServerFn(inviteMember);
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const close = () => { setF(EMPTY); setToken(null); setError(null); onClose(); };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { const r = await invite({ data: f }); setToken(r.token); onCreated(); }
    catch (err) { setError(errText(err)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{token ? tx("Приглашение для {0}", f.name) : tx("Пригласить сотрудника")}</DialogTitle></DialogHeader>
        {token ? (
          <div className="space-y-3">
            <LinkBox token={token} note={tx("Письмо автоматически не отправляется: перешлите эту ссылку сотруднику на {0}. Ссылка одноразовая и действует {1} дней. Повторно она не показывается — скопируйте её сейчас. Логин и пароль сотрудник задаст сам.", f.email, INVITE_TTL_DAYS)} />
            <div className="flex justify-end"><Button type="button" size="sm" onClick={close}>{tx("Готово")}</Button></div>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-2 text-xs">
            <label className="block"><span className="mb-1 block font-medium">{tx("ФИО")}</span><input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tx("Смирнов О.Л.")} /></label>
            <label className="block"><span className="mb-1 block font-medium">{tx("Должность / аттестация")}</span><input className={input} value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} placeholder={tx("Дефектоскопист МПК, II ур.")} /></label>
            <label className="block"><span className="mb-1 block font-medium">{tx("Email сотрудника")}</span><input className={input} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="smirnov@example.com" /></label>
            <label className="block"><span className="mb-1 block font-medium">{tx("Роль")}</span>
              <select className={input} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_TITLE[r]}</option>)}</select></label>
            {error && <div className="rounded-sm border border-red/40 bg-red/8 px-2 py-1.5 text-red">{error}</div>}
            <div className="flex justify-end gap-2 pt-1"><Button type="button" size="sm" variant="outline" onClick={close}>{tx("Отмена")}</Button><Button type="submit" size="sm" disabled={busy || f.name.trim().length < 2 || !f.email.includes("@")}>{tx("Создать приглашение")}</Button></div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ResetLinkDialog({ person, onClose, onCreated }: { person: Person | null; onClose: () => void; onCreated: () => void }) {
  const create = useServerFn(createPasswordResetLink);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const close = () => { setToken(null); setError(null); onClose(); };
  const make = async () => {
    if (!person) return;
    setBusy(true); setError(null);
    try { const r = await create({ data: { userId: person.id } }); setToken(r.token); onCreated(); }
    catch (err) { setError(errText(err)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={!!person} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{tx("Сброс пароля ·")} {person?.name}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-xs">
          <div className="text-muted-foreground">{tx("Логин:")} <span className="font-mono">{person?.login}</span></div>
          {token ? (
            <LinkBox token={token} note={tx("Передайте ссылку сотруднику. Чтобы задать новый пароль, он введёт свой личный код восстановления — без этого кода ссылка не работает, поэтому сменить пароль за сотрудника нельзя. Если кода у сотрудника нет, пароль сбрасывает администратор портала. Ссылка одноразовая и действует {0} ч; прежние ссылки сброса для этого сотрудника отменены. Старый пароль работает, пока сотрудник не задаст новый.", RESET_TTL_HOURS)} />
          ) : (
            <p>{tx("Будет создана одноразовая ссылка. Сотрудник откроет её, введёт свой код восстановления и сам задаст новый пароль.")}</p>
          )}
          {error && <div className="rounded-sm border border-red/40 bg-red/8 px-2 py-1.5 text-red">{error}</div>}
          <div className="flex justify-end gap-2">
            {token ? <Button type="button" size="sm" onClick={close}>{tx("Готово")}</Button> : <><Button type="button" size="sm" variant="outline" onClick={close}>{tx("Отмена")}</Button><Button type="button" size="sm" disabled={busy} onClick={make}>{tx("Создать ссылку")}</Button></>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The signed-in person creates a new recovery code for their own account; it is shown once. */
export function RecoveryCodeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useServerFn(createRecoveryCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const close = () => { setCode(null); setError(null); onClose(); };
  const make = async () => {
    setBusy(true); setError(null);
    try { setCode((await create()).code); }
    catch (err) { setError(errText(err)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{tx("Код восстановления")}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-xs">
          {code ? (
            <>
              <div data-testid="recovery-code" className="select-all rounded-sm border bg-muted/40 px-3 py-2 text-center font-mono text-sm tracking-wider">{code}</div>
              <p className="text-muted-foreground">{tx("Запишите код и никому не передавайте, в том числе руководителю. Он показывается только сейчас; прежний код больше не действует.")}</p>
            </>
          ) : (
            <p>{tx("Код восстановления подтверждает, что новый пароль по ссылке от руководителя задаёте именно вы. Создание нового кода отменяет прежний.")}</p>
          )}
          {error && <div className="rounded-sm border border-red/40 bg-red/8 px-2 py-1.5 text-red">{error}</div>}
          <div className="flex justify-end gap-2">
            {code ? <Button type="button" size="sm" onClick={close}>{tx("Готово")}</Button> : <><Button type="button" size="sm" variant="outline" onClick={close}>{tx("Отмена")}</Button><Button type="button" size="sm" disabled={busy} onClick={make}>{tx("Создать новый код")}</Button></>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
