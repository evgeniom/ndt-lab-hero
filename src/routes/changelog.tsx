import { createFileRoute } from "@tanstack/react-router";
import { PublicShell } from "@/components/public-shell";
import { CHANGELOG } from "@/lib/changelog";

export const Route = createFileRoute("/changelog")({
  head: () => ({ meta: [
    { title: "Changelog — Lab Master" },
    { name: "description", content: "What changed in Lab Master: new features, fixes and removed parts, newest first." },
    { property: "og:title", content: "Lab Master changelog" },
    { property: "og:description", content: "Product changes of Lab Master, newest first." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: ChangelogPage,
});

function ChangelogPage() {
  return (
    <PublicShell>
      <div className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-3xl font-bold">Changelog</h1>
        <p className="mt-2 text-sm text-muted-foreground">What changed in Lab Master, newest first.</p>
        <ol className="mt-8 space-y-8">
          {CHANGELOG.map((e) => (
            <li key={e.date + e.title} className="grid gap-2 border-t pt-6 sm:grid-cols-[140px_minmax(0,1fr)]">
              <time dateTime={e.date} className="font-mono text-sm text-muted-foreground">{e.date}</time>
              <div>
                <h2 className="font-semibold">{e.title}</h2>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">{e.items.map((i) => <li key={i}>{i}</li>)}</ul>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </PublicShell>
  );
}
