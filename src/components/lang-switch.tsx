import { LANGS, chooseLang, currentLang } from "@/lib/i18n";

/** Interface language buttons; the choice is the one the home page uses. Rendered only in the browser. */
export function LangSwitch() {
  const lang = currentLang();
  return (
    <div role="group" aria-label="Language" data-testid="lang-switch" className="flex shrink-0 items-center rounded-sm border bg-background p-0.5">
      {LANGS.map((l) => (
        <button key={l} type="button" data-testid={`lang-${l}`} aria-pressed={l === lang} onClick={() => chooseLang(l)}
          className={`h-7 rounded-sm px-2 text-[11px] font-medium uppercase ${l === lang ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}
