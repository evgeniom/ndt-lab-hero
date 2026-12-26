import { z } from "zod";

export const TEAM_SIZES = ["", "1-5", "6-10", "11-25", "26+"] as const;

/** A request from the landing page: pilot waiting list or a demo call. `website` is a trap field people never see. */
export const waitlistSchema = z.object({
  kind: z.enum(["pilot", "demo"]),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  organisation: z.string().trim().min(2).max(160),
  country: z.string().trim().max(80),
  teamSize: z.enum(TEAM_SIZES),
  message: z.string().trim().max(1000),
  consent: z.literal(true),
  website: z.string().max(200),
  elapsedMs: z.number().int().min(0),
});
export type WaitlistInput = z.infer<typeof waitlistSchema>;

/** Filled trap field or a form sent faster than a person can type: treated as a robot and quietly dropped. */
export const MIN_FILL_MS = 3000;
export const looksAutomated = (d: Pick<WaitlistInput, "website" | "elapsedMs">) => d.website.trim() !== "" || d.elapsedMs < MIN_FILL_MS;
