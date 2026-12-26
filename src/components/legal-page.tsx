import { Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";
import { DRAFT_NOTICE, DRAFT_UPDATED, LEGAL_DOCS, type LegalDoc } from "@/lib/legal-drafts";
import { PublicShell } from "@/components/public-shell";

export function legalHead(slug: LegalDoc["slug"]) {
  const d = LEGAL_DOCS[slug];
  return { meta: [
    { title: `${d.title} (draft) — Lab Master` },
    { name: "description", content: `${d.summary} Draft, not in force.` },
    { name: "robots", content: "noindex" },
    { property: "og:title", content: `${d.title} (draft) — Lab Master` },
    { property: "og:description", content: d.summary },
    { property: "og:type", content: "article" },
    { name: "twitter:card", content: "summary" },
  ] };
}

export function LegalPage({ slug }: { slug: LegalDoc["slug"] }) {
  const d = LEGAL_DOCS[slug];
  return (
    <PublicShell>
      <article className="mx-auto max-w-3xl px-5 py-12">
        <div role="note" className="mb-8 flex gap-3 rounded-sm border border-yellow/50 bg-yellow/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-yellow" />
          <p>{DRAFT_NOTICE}</p>
        </div>
        <h1 className="text-3xl font-bold">{d.title} <span className="align-middle text-sm font-semibold uppercase tracking-wide text-yellow">draft</span></h1>
        <p className="mt-2 text-sm text-muted-foreground">{d.summary} Draft of {DRAFT_UPDATED}.</p>
        {d.sections.map((s) => (
          <section key={s.heading} className="mt-8">
            <h2 className="text-lg font-semibold">{s.heading}</h2>
            {s.body.map((p) => <p key={p} className="mt-2 text-sm leading-relaxed text-muted-foreground">{p}</p>)}
          </section>
        ))}
        <nav className="mt-10 flex flex-wrap gap-4 border-t pt-6 text-sm">
          {slug !== "pilot-terms" && <Link to="/pilot-terms" className="text-primary hover:underline">Pilot terms</Link>}
          {slug !== "privacy" && <Link to="/privacy" className="text-primary hover:underline">Privacy notice</Link>}
          {slug !== "dpa" && <Link to="/dpa" className="text-primary hover:underline">Data processing agreement</Link>}
        </nav>
      </article>
    </PublicShell>
  );
}
