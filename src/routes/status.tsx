import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import { PublicShell } from "@/components/public-shell";

export const Route = createFileRoute("/status")({
  head: () => ({ meta: [
    { title: "Status — Lab Master" },
    { name: "description", content: "Current state of the Lab Master application and its database, checked live from your browser." },
    { property: "og:title", content: "Lab Master status" },
    { property: "og:description", content: "Live check of the Lab Master application and database." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: StatusPage,
});

type Health = { status: "ok" | "degraded"; app: "ok"; database: "ok" | "down"; checked_at: string; response_ms: number };
type State = { phase: "checking" } | { phase: "done"; health: Health } | { phase: "unreachable"; at: string };

function StatusPage() {
  const [state, setState] = useState<State>({ phase: "checking" });
  const check = useCallback(async () => {
    setState({ phase: "checking" });
    try {
      const res = await fetch("/api/public/health", { cache: "no-store" });
      setState({ phase: "done", health: (await res.json()) as Health });
    } catch { setState({ phase: "unreachable", at: new Date().toISOString() }); }
  }, []);
  useEffect(() => {
    void check();
    const id = setInterval(() => void check(), 60_000);
    return () => clearInterval(id);
  }, [check]);

  const appOk = state.phase === "done";
  const dbOk = state.phase === "done" && state.health.database === "ok";
  const allOk = appOk && dbOk;
  const rows: [string, boolean, string][] = [
    ["Application", appOk, appOk ? "Responding" : "Not responding"],
    ["Database", dbOk, dbOk ? "Responding" : "Not responding"],
  ];
  return (
    <PublicShell>
      <div className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-3xl font-bold">Status</h1>
        <div role="status" data-testid="overall" className={`mt-6 flex items-center gap-3 rounded-sm border p-4 text-sm font-semibold ${state.phase === "checking" ? "" : allOk ? "border-green/40 bg-green/10" : "border-red/40 bg-red/10"}`}>
          {state.phase === "checking" ? <Loader2 className="size-5 animate-spin text-muted-foreground" /> : allOk ? <CheckCircle2 className="size-5 text-green" /> : <XCircle className="size-5 text-red" />}
          {state.phase === "checking" ? "Checking…" : allOk ? "All systems are working" : "Lab Master is not fully available"}
        </div>
        {state.phase !== "checking" && (
          <ul className="mt-4 divide-y rounded-sm border bg-card text-sm">
            {rows.map(([name, ok, note]) => (
              <li key={name} className="flex items-center justify-between px-4 py-3"><span className="font-medium">{name}</span><span className={ok ? "text-green" : "text-red"}>{note}</span></li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex items-center gap-3 text-xs text-muted-foreground">
          <button onClick={() => void check()} className="flex items-center gap-1.5 rounded-sm border px-3 py-1.5 font-medium text-foreground hover:bg-accent"><RefreshCw className="size-3.5" />Check again</button>
          {state.phase === "done" && <span>Checked {new Date(state.health.checked_at).toLocaleString()} · database answered in {state.health.response_ms} ms</span>}
          {state.phase === "unreachable" && <span>Checked {new Date(state.at).toLocaleString()}</span>}
        </div>
        <section className="mt-10 space-y-2 text-sm text-muted-foreground">
          <h2 className="text-base font-semibold text-foreground">What this page shows</h2>
          <p>The check runs from your browser each time you open this page and once a minute while it stays open. It shows the state right now, not a history of past interruptions.</p>
          <p>Automatic alerts about downtime and a published incident history are not connected yet. Reminders are shown inside Lab Master; they are not sent by email yet.</p>
        </section>
      </div>
    </PublicShell>
  );
}
