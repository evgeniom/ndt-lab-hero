import { describe, expect, it } from "vitest";
import { looksAutomated, waitlistSchema } from "./waitlist";

const ok = { kind: "pilot", name: "Jan Example", email: "jan@example.com", organisation: "Example NDT", country: "Poland", teamSize: "6-10", message: "", consent: true, website: "", elapsedMs: 9000 };

describe("pilot waiting list request", () => {
  it("accepts a complete request", () => expect(waitlistSchema.safeParse(ok).success).toBe(true));
  it.each([
    ["no consent", { consent: false }], ["bad email", { email: "jan@" }], ["no name", { name: " " }],
    ["no organisation", { organisation: "" }], ["unknown team size", { teamSize: "100" }], ["unknown kind", { kind: "buy" }],
    ["too long message", { message: "x".repeat(1001) }],
  ])("refuses %s", (_n, patch) => expect(waitlistSchema.safeParse({ ...ok, ...patch }).success).toBe(false));
  it("treats a filled trap field or an instant submit as a robot", () => {
    expect(looksAutomated({ website: "", elapsedMs: 9000 })).toBe(false);
    expect(looksAutomated({ website: "http://spam", elapsedMs: 9000 })).toBe(true);
    expect(looksAutomated({ website: "", elapsedMs: 500 })).toBe(true);
  });
});
