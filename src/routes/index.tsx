import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, CalendarClock, CheckCircle2, Clock, Download, EyeOff, Globe, Loader2, ShieldCheck, Trash2, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { LANGS, useLang } from "@/lib/i18n";
import { landingCopy, type LandingCopy } from "@/lib/landing-copy";
import { DEMO_LOGIN, DEMO_PASSWORD, registerLab, startDemo } from "@/lib/portal.functions";
import { joinWaitlist } from "@/lib/waitlist.functions";
import { TEAM_SIZES } from "@/lib/waitlist";
import { BrandMark, PublicFooter } from "@/components/public-shell";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Lab Master — calibration and certificate deadlines for NDT laboratories" },
      { name: "description", content: "Lab Master warns a small NDT laboratory before a calibration or a staff certificate expires and keeps VT and RT journals. Free 60-day pilot, no payment." },
      { property: "og:title", content: "Lab Master — no calibration or certificate expires unnoticed" },
      { property: "og:description", content: "Deadline register, in-app reminders and VT/RT journals for small NDT laboratories. Free 60-day pilot." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Landing,
});

const field = "h-10 w-full rounded-sm border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring";
const TONE = { bad: "bg-red/15 text-red", soon: "bg-yellow/20 text-yellow", ok: "bg-green/15 text-green" } as const;
const TRUST_ICONS = [ShieldCheck, Download, Trash2, EyeOff] as const;

function Landing() {
  const { lang, setLang, t } = useLang();
  const c = landingCopy(lang);
  const [regOpen, setRegOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const navigate = useNavigate();
  const demo = useServerFn(startDemo);

  const tryDemo = async () => {
    setDemoBusy(true);
    try {
      await demo();
      await supabase.auth.signInWithPassword({ email: `${DEMO_LOGIN}@ndt-lab.local`, password: DEMO_PASSWORD });
      await navigate({ to: "/app" });
    } finally { setDemoBusy(false); }
  };

  return (
    <div className="min-h-screen bg-background text-foreground" lang={lang}>
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5">
          <BrandMark />
          <nav className="ml-8 hidden gap-5 text-sm text-muted-foreground lg:flex">
            <a href="#problem" className="hover:text-foreground">{c.navProblem}</a>
            <a href="#product" className="hover:text-foreground">{c.navProduct}</a>
            <a href="#pilot" className="hover:text-foreground">{c.navPilot}</a>
            <a href="#trust" className="hover:text-foreground">{c.navTrust}</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <label className="flex items-center gap-1 text-xs text-muted-foreground"><Globe className="size-4" />
              <select aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} className="rounded-sm border bg-background px-1 py-1 text-xs uppercase">
                {LANGS.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
              </select>
            </label>
            <Link to="/app" className="rounded-sm border px-3 py-2 text-sm font-medium hover:bg-accent">{t.signIn}</Link>
            <a href="#join" className="hidden rounded-sm bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 sm:block">{c.join}</a>
          </div>
        </div>
      </header>

      <section className="border-b bg-sidebar">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1.25fr_1fr] md:py-20">
          <div>
            <div className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-primary">{c.eyebrow}</div>
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">{c.heroTitle}</h1>
            <p className="mt-5 max-w-xl text-base text-muted-foreground">{c.heroText}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#join" className="flex items-center gap-2 rounded-sm bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">{c.join}<ArrowRight className="size-4" /></a>
              <button onClick={tryDemo} disabled={demoBusy} className="flex items-center gap-2 rounded-sm border bg-card px-5 py-3 text-sm font-semibold hover:bg-accent disabled:opacity-60">{demoBusy && <Loader2 className="size-4 animate-spin" />}{c.tryDemo}</button>
            </div>
            <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><Clock className="size-4 text-primary" />{c.heroNote}</p>
          </div>
          <div className="self-start rounded-sm border bg-card p-5 shadow-panel">
            <div className="mb-3 flex items-center justify-between text-xs font-semibold uppercase text-muted-foreground"><span className="flex items-center gap-2"><CalendarClock className="size-4 text-primary" />{c.exampleTitle}</span><span className="font-normal normal-case">{c.exampleNote}</span></div>
            <ul className="divide-y text-sm">
              {c.ex.map(([name, state, tone]) => (
                <li key={name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                  <span className="min-w-0 truncate font-medium">{name}</span>
                  <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${TONE[tone]}`}>{state}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="problem" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
        <h2 className="mb-8 max-w-2xl text-2xl font-bold">{c.problemTitle}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {c.problems.map(([h, d], i) => (
            <div key={h} className="rounded-sm border bg-card p-5">
              <div className="font-mono text-2xl font-bold text-primary">0{i + 1}</div>
              <h3 className="mt-2 font-semibold">{h}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="product" className="scroll-mt-20 border-y bg-muted/30">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1.6fr_1fr]">
          <div>
            <h2 className="mb-6 text-2xl font-bold">{c.productTitle}</h2>
            <ul className="space-y-3 text-sm">
              {c.product.map((f) => <li key={f} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />{f}</li>)}
            </ul>
          </div>
          <div className="self-start rounded-sm border bg-card p-5">
            <h3 className="mb-3 text-sm font-semibold">{c.notYetTitle}</h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {c.notYet.map((f) => <li key={f} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground" />{f}</li>)}
            </ul>
          </div>
        </div>
      </section>

      <section id="pilot" className="mx-auto grid max-w-6xl scroll-mt-20 gap-10 px-5 py-16 md:grid-cols-2">
        <div>
          <h2 className="text-2xl font-bold">{c.pilotTitle}</h2>
          <p className="mt-4 text-sm text-muted-foreground">{c.pilotText}</p>
          <ul className="mt-5 space-y-3 text-sm">
            {c.pilotPoints.map((f) => <li key={f} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />{f}</li>)}
          </ul>
          <Link to="/pilot-terms" className="mt-5 inline-block text-sm font-medium text-primary hover:underline">{c.terms} →</Link>
        </div>
        <div className="self-start rounded-sm border bg-card p-5 shadow-panel">
          <h3 className="text-sm font-semibold uppercase text-muted-foreground">{c.priceTitle}</h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {c.plans.map(([price, users]) => (
              <div key={price} className="rounded-sm border p-4">
                <div className="text-3xl font-bold tabular-nums">{price} <span className="text-base font-semibold">EUR</span></div>
                <div className="mt-1 text-sm font-medium">{users}</div>
                <div className="mt-1 text-xs text-muted-foreground">{c.perMonth}</div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">{c.priceNote}</p>
        </div>
      </section>

      <section id="trust" className="scroll-mt-20 border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="mb-8 text-2xl font-bold">{c.trustTitle}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {c.trust.map(([h, d], i) => { const Icon = TRUST_ICONS[i] ?? ShieldCheck; return (
              <div key={h} className="rounded-sm border bg-card p-4">
                <Icon className="size-5 text-primary" />
                <h3 className="mt-3 font-semibold">{h}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{d}</p>
              </div>
            ); })}
          </div>
          <p className="mt-6 max-w-3xl text-sm text-muted-foreground">{c.legalNote}</p>
          <nav className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-primary">
            <Link to="/pilot-terms" className="hover:underline">{c.terms}</Link>
            <Link to="/privacy" className="hover:underline">{c.privacy}</Link>
            <Link to="/dpa" className="hover:underline">{c.dpa}</Link>
            <Link to="/status" className="hover:underline">{c.status}</Link>
            <Link to="/changelog" className="hover:underline">{c.changelog}</Link>
          </nav>
        </div>
      </section>

      <section id="join" className="mx-auto grid max-w-6xl scroll-mt-20 gap-10 px-5 py-16 md:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 className="text-2xl font-bold">{c.formTitle}</h2>
          <p className="mt-4 text-sm text-muted-foreground">{c.formText}</p>
          <p className="mt-8 text-sm text-muted-foreground">{c.haveLab} <button onClick={() => setRegOpen(true)} className="font-medium text-primary hover:underline">{c.register}</button></p>
        </div>
        <WaitlistForm c={c} />
      </section>

      <PublicFooter />
      {regOpen && <RegisterDialog onClose={() => setRegOpen(false)} />}
    </div>
  );
}

function WaitlistForm({ c }: { c: LandingCopy }) {
  const join = useServerFn(joinWaitlist);
  const opened = useRef(Date.now());
  const [f, setF] = useState({ kind: "pilot" as "pilot" | "demo", name: "", email: "", organisation: "", country: "", teamSize: "" as (typeof TEAM_SIZES)[number], message: "", website: "" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<"idle" | "sent" | "invalid" | "busy" | "failed">("idle");
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!consent) return;
    setBusy(true); setState("idle");
    try {
      const r = await join({ data: { ...f, consent: true, elapsedMs: Date.now() - opened.current } });
      setState(r.ok ? "sent" : r.error);
    } catch { setState("invalid"); }
    setBusy(false);
  };

  if (state === "sent") return <div role="status" className="self-start rounded-sm border border-primary/40 bg-primary/10 p-5 text-sm">{c.sent}</div>;
  return (
    <form onSubmit={submit} className="space-y-3 rounded-sm border bg-card p-5 text-sm shadow-panel">
      <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
        {(["pilot", "demo"] as const).map((k) => <label key={k} className="flex items-center gap-2"><input type="radio" name="kind" checked={f.kind === k} onChange={() => set("kind", k)} />{k === "pilot" ? c.kindPilot : c.kindDemo}</label>)}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="mb-1 block font-medium">{c.name}</span><input required minLength={2} maxLength={120} autoComplete="name" className={field} value={f.name} onChange={(e) => set("name", e.target.value)} /></label>
        <label className="block"><span className="mb-1 block font-medium">{c.email}</span><input required type="email" maxLength={200} autoComplete="email" className={field} value={f.email} onChange={(e) => set("email", e.target.value)} /></label>
        <label className="block"><span className="mb-1 block font-medium">{c.organisation}</span><input required minLength={2} maxLength={160} autoComplete="organization" className={field} value={f.organisation} onChange={(e) => set("organisation", e.target.value)} /></label>
        <label className="block"><span className="mb-1 block font-medium">{c.country}</span><input maxLength={80} autoComplete="country-name" className={field} value={f.country} onChange={(e) => set("country", e.target.value)} /></label>
      </div>
      <label className="block"><span className="mb-1 block font-medium">{c.teamSize}</span>
        <select className={field} value={f.teamSize} onChange={(e) => set("teamSize", e.target.value as (typeof TEAM_SIZES)[number])}>
          {TEAM_SIZES.map((s) => <option key={s} value={s}>{s || c.teamAny}</option>)}
        </select>
      </label>
      <label className="block"><span className="mb-1 block font-medium">{c.message}</span><textarea maxLength={1000} rows={3} className={`${field} h-auto py-2`} value={f.message} onChange={(e) => set("message", e.target.value)} /></label>
      <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set("website", e.target.value)} /></label></div>
      <label className="flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" required className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>{c.consent} <Link to="/privacy" className="text-primary hover:underline">{c.privacy}</Link></span></label>
      {state !== "idle" && <div role="alert" className="rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">{state === "busy" ? c.errBusy : state === "failed" ? c.errFail : c.errInvalid}</div>}
      <button disabled={busy} className="flex items-center gap-2 rounded-sm bg-primary px-5 py-3 font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">{busy && <Loader2 className="size-4 animate-spin" />}{c.send}</button>
    </form>
  );
}

function RegisterDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLang();
  const register = useServerFn(registerLab);
  const [f, setF] = useState({ orgName: "", labName: "", accreditationNumber: "", kind: "independent" as "independent" | "subordinate", parentOrg: "", headName: "", email: "", login: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const r = await register({ data: f });
      setMsg(r.ok ? { ok: true, text: t.sent } : { ok: false, text: r.error === "login_taken" ? t.errTaken : r.error === "weak_password" ? t.errWeak : t.errFail });
    } catch { setMsg({ ok: false, text: t.errFail }); }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-sm border bg-card p-6 shadow-panel">
        <div className="mb-1 flex items-center justify-between"><h2 className="text-lg font-bold">{t.regTitle}</h2><button type="button" onClick={onClose} aria-label="Close"><X className="size-5" /></button></div>
        <p className="mb-4 text-sm text-muted-foreground">{t.regText}</p>
        {msg?.ok ? <div className="rounded-sm border border-primary/40 bg-primary/10 p-4 text-sm">{msg.text}</div> : (
          <div className="space-y-3 text-sm">
            <label className="block"><span className="mb-1 block font-medium">{t.org}</span><input required minLength={2} maxLength={160} className={field} value={f.orgName} onChange={(e) => set("orgName", e.target.value)} /></label>
            <label className="block"><span className="mb-1 block font-medium">{t.lab}</span><input required minLength={2} maxLength={160} className={field} value={f.labName} onChange={(e) => set("labName", e.target.value)} /></label>
            <label className="block"><span className="mb-1 block font-medium">{t.accreditation}</span><input required maxLength={160} className={field} value={f.accreditationNumber} onChange={(e) => set("accreditationNumber", e.target.value)} /></label>
            <fieldset><legend className="mb-1 font-medium">{t.status}</legend>
              <div className="flex gap-4">
                {(["independent", "subordinate"] as const).map((k) => <label key={k} className="flex items-center gap-2"><input type="radio" checked={f.kind === k} onChange={() => set("kind", k)} />{t[k]}</label>)}
              </div>
            </fieldset>
            {f.kind === "subordinate" && <label className="block"><span className="mb-1 block font-medium">{t.parent}</span><input required maxLength={160} className={field} value={f.parentOrg} onChange={(e) => set("parentOrg", e.target.value)} /></label>}
            <label className="block"><span className="mb-1 block font-medium">{t.head}</span><input required minLength={3} maxLength={120} className={field} value={f.headName} onChange={(e) => set("headName", e.target.value)} /></label>
            <label className="block"><span className="mb-1 block font-medium">{t.email}</span><input required type="email" maxLength={200} className={field} value={f.email} onChange={(e) => set("email", e.target.value)} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="mb-1 block font-medium">{t.login}</span><input required pattern="[a-zA-Z0-9._\-]{3,32}" className={field} value={f.login} onChange={(e) => set("login", e.target.value)} /></label>
              <label className="block"><span className="mb-1 block font-medium">{t.password}</span><input required type="password" minLength={8} maxLength={72} className={field} value={f.password} onChange={(e) => set("password", e.target.value)} /></label>
            </div>
            {msg && <div className="rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">{msg.text}</div>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="rounded-sm border px-4 py-2">{t.cancel}</button>
              <button disabled={busy} className="flex items-center gap-2 rounded-sm bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-60">{busy && <Loader2 className="size-4 animate-spin" />}{t.submit}</button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
