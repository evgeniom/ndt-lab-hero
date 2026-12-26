import { createFileRoute } from "@tanstack/react-router";

/** Public health check for the status page and for an outside uptime monitor. Returns no private data. */
export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: async () => {
        const started = Date.now();
        let database: "ok" | "down" = "down";
        try {
          const { publicDb } = await import("@/lib/public-db.server");
          const { data, error } = await publicDb().rpc("health_ping").abortSignal(AbortSignal.timeout(5000));
          if (!error && data) database = "ok";
        } catch { /* reported as down */ }
        const ok = database === "ok";
        return Response.json(
          { status: ok ? "ok" : "degraded", app: "ok", database, checked_at: new Date().toISOString(), response_ms: Date.now() - started },
          { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
