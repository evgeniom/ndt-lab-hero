import { supabase } from "@/integrations/supabase/client";

/** Sends errors raised in the visitor's browser to the portal admin's error journal. Never the page address beyond its path. */
const seen = new Set<string>();
const MAX_PER_PAGE = 10;

export function reportClientError(source: "window" | "promise" | "boundary", error: unknown): void {
  if (typeof window === "undefined" || seen.size >= MAX_PER_PAGE) return;
  const message = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === "string" ? error : "";
  if (!message.trim() || /ResizeObserver loop|Script error\.?$/.test(message) || seen.has(message)) return;
  seen.add(message);
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  void supabase.rpc("log_client_error", {
    _source: source, _message: message, _stack: stack, _url: window.location.pathname, _user_agent: navigator.userAgent,
  }).then(() => undefined, () => undefined);
}

let installed = false;
export function installClientErrorLog(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e) => reportClientError("window", e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => reportClientError("promise", e.reason));
}
