import { createServerFn } from "@tanstack/react-start";
import { waitlistSchema } from "@/lib/waitlist";

export const joinWaitlist = createServerFn({ method: "POST" })
  .inputValidator((d) => waitlistSchema.parse(d))
  .handler(async ({ data }) => {
    const { submitWaitlist } = await import("./waitlist.server");
    return submitWaitlist(data);
  });
