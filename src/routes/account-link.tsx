import { tx } from "@/lib/i18n";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { FlaskConical, Loader2 } from "lucide-react";
import { LINK_ERROR_TEXT, loginSchema, tokenSchema, type LinkInfo } from "@/lib/account-links";
import { acceptInvite, completePasswordReset, getAccountLink } from "@/lib/accounts.functions";
import { ROLE_TITLE } from "@/lib/roles";

export const Route = createFileRoute("/account-link")({
  head: () => ({
    meta: [
      { title: tx("Доступ к лаборатории — NDT Control") },
      { name: "description", content: tx("Принятие приглашения в лабораторию или установка нового пароля по одноразовой ссылке.") },
      { property: "og:title", content: tx("Доступ к лаборатории — NDT Control") },
      { property: "og:description", content: tx("Одноразовая ссылка для входа в рабочее пространство лаборатории НК.") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AccountLinkPage,
});

const field = "h-9 w-full rounded-sm border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

function AccountLinkPage() {
  const read = useServerFn(getAccountLink);
  const accept = useServerFn(acceptInvite);
  const reset = useServerFn(completePasswordReset);
  const [token, setToken] = useState("");
  const [info, setInfo] = useState<LinkInfo | null | undefined>(undefined);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneLogin, setDoneLogin] = useState<string | null>(null);
  const [sessionsLeft, setSessionsLeft] = useState(false);

  useEffect(() => {
    const t = window.location.hash.slice(1);
    // The secret stays out of the address bar and history once it is read.
    window.history.replaceState(null, "", window.location.pathname);
    if (!tokenSchema.safeParse(t).success) { setInfo(null); return; }
    setToken(t);
    read({ data: { token: t } }).then(setInfo, () => setInfo(null));
  }, [read]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!info) return;
    if (password.length < 8) { setError(tx("Пароль не короче 8 символов")); return; }
    if (password !== repeat) { setError(tx("Пароли не совпадают")); return; }
    const parsed = info.kind === "invite" ? loginSchema.safeParse(login) : null;
    if (parsed && !parsed.success) { setError(tx("Логин: 3–32 латинских символа, цифры, . _ -")); return; }
    if (info.needsCode && !code.trim()) { setError(tx("Введите ваш код восстановления")); return; }
    setBusy(true); setError(null);
    try {
      const res = parsed?.success
        ? await accept({ data: { token, login: parsed.data, password } })
        : await reset({ data: info.needsCode ? { token, password, recoveryCode: code } : { token, password } });
      if (res.ok) { setDoneLogin(res.login); setSessionsLeft(res.sessionsEnded === false); setRecoveryCode(res.recoveryCode ?? null); }
      else { setError(tx(LINK_ERROR_TEXT[res.error])); if (res.error === "invalid_link") setInfo(null); }
    } catch { setError(tx(LINK_ERROR_TEXT.failed)); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-muted/30 px-4">
      <div className="w-full max-w-[380px] rounded-sm border bg-card p-6 shadow-panel">
        <div className="mb-5 flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-sm bg-primary text-primary-foreground"><FlaskConical className="size-5" /></div>
          <div><div className="text-sm font-bold tracking-wide">NDT CONTROL</div><div className="text-[10px] text-muted-foreground">{info?.labName || tx("Рабочее пространство лаборатории НК")}</div></div>
        </div>
        {doneLogin ? (
          <div>
            <h1 className="mb-1 text-base font-semibold">{tx("Готово")}</h1>
            <p className="mb-4 text-xs text-muted-foreground">{info?.kind === "invite" ? tx("Учётная запись создана.") : tx("Новый пароль сохранён.")} {tx("Ваш логин:")} <span className="font-mono text-foreground">{doneLogin}</span></p>
            {recoveryCode && (
              <div className="mb-4 rounded-sm border bg-muted/40 p-3 text-xs">
                <div className="mb-1 font-medium">{tx("Ваш код восстановления")}</div>
                <div data-testid="recovery-code" className="mb-2 select-all font-mono text-sm tracking-wider">{recoveryCode}</div>
                <p className="text-muted-foreground">{tx("Запишите его и никому не передавайте. Он понадобится, чтобы задать новый пароль по ссылке от руководителя, и показывается только сейчас. Новый код можно создать после входа: «Код восстановления» в левом меню.")}</p>
              </div>
            )}
            {sessionsLeft && <p className="mb-4 text-xs text-destructive">{tx("Прежние входы в учётную запись закрыть не удалось. Войдите и выйдите на каждом устройстве, где она была открыта.")}</p>}
            <a href="/app" className="flex h-9 w-full items-center justify-center rounded-sm bg-primary text-sm font-medium text-primary-foreground">{tx("Войти")}</a>
          </div>
        ) : info === undefined ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" />{tx("Проверяем ссылку…")}</div>
        ) : info === null ? (
          <div>
            <h1 className="mb-1 text-base font-semibold">{tx("Ссылка недействительна")}</h1>
            <p className="mb-4 text-xs text-muted-foreground">{error ?? tx(LINK_ERROR_TEXT.invalid_link)}</p>
            <a href="/app" className="block text-center text-xs text-muted-foreground underline">{tx("Ко входу")}</a>
          </div>
        ) : (
          <form onSubmit={submit}>
            <h1 className="mb-1 text-base font-semibold">{info.kind === "invite" ? tx("Приглашение в лабораторию") : tx("Новый пароль")}</h1>
            <p className="mb-4 text-xs text-muted-foreground">
              {info.kind === "invite"
                ? <>{info.name}{tx(", вас приглашают в «")}{info.labName}»{info.role && <> {tx("с ролью «")}{ROLE_TITLE[info.role]}»</>}{tx(". Придумайте логин и пароль.")}</>
                : <>{info.name}{tx(", задайте новый пароль для логина")} <span className="font-mono text-foreground">{info.login}</span>.</>}
            </p>
            {info.kind === "invite" && (
              <label className="mb-3 block text-xs"><span className="mb-1 block font-medium">{tx("Логин")}</span>
                <input autoFocus autoComplete="username" className={field} value={login} onChange={(e) => setLogin(e.target.value)} placeholder={tx("например, smirnov")} /></label>
            )}
            <label className="mb-3 block text-xs"><span className="mb-1 block font-medium">{tx("Пароль")}</span>
              <input type="password" autoComplete="new-password" className={field} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={tx("не менее 8 символов")} /></label>
            <label className="mb-4 block text-xs"><span className="mb-1 block font-medium">{tx("Пароль ещё раз")}</span>
              <input type="password" autoComplete="new-password" className={field} value={repeat} onChange={(e) => setRepeat(e.target.value)} /></label>
            {info.needsCode && (
              <label className="mb-4 block text-xs"><span className="mb-1 block font-medium">{tx("Код восстановления")}</span>
                <input autoComplete="off" className={`${field} font-mono`} value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXXX-XXXXX-XXXXX-XXXXX" />
                <span className="mt-1 block text-[11px] text-muted-foreground">{tx("Ваш личный код, который вы получили при создании учётной записи или создали сами после входа. Если кода нет, пароль сбросит администратор портала.")}</span></label>
            )}
            {error && <div role="alert" className="mb-3 rounded-sm border border-red/40 bg-red/8 px-3 py-2 text-xs text-red">{error}</div>}
            <button type="submit" disabled={busy} className="flex h-9 w-full items-center justify-center gap-2 rounded-sm bg-primary text-sm font-medium text-primary-foreground disabled:opacity-60">
              {busy && <Loader2 className="size-4 animate-spin" />}{info.kind === "invite" ? tx("Создать учётную запись") : tx("Сохранить пароль")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
