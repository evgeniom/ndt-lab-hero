import { looksAutomated, type WaitlistInput } from "./waitlist";
import { publicDb } from "./public-db.server";

export type WaitlistResult = { ok: true } | { ok: false; error: "busy" | "invalid" | "failed" };

/** Stores a landing-page request. The database validates it, keeps one request per email and caps the hourly volume. */
export async function submitWaitlist(d: WaitlistInput): Promise<WaitlistResult> {
  if (looksAutomated(d)) return { ok: true };
  const { error } = await publicDb().rpc("submit_waitlist_request", {
    _kind: d.kind, _name: d.name, _email: d.email, _organisation: d.organisation, _country: d.country,
    _team_size: d.teamSize, _message: d.message, _consent: d.consent,
  });
  if (!error) return { ok: true };
  if (error.code === "53400") return { ok: false, error: "busy" };
  if (error.code === "22023" || error.code === "23514") return { ok: false, error: "invalid" };
  console.error("waitlist request failed", error.code);
  return { ok: false, error: "failed" };
}
