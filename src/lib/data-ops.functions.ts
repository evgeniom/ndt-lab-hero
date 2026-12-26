import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Head of the laboratory or the portal admin; the typed laboratory name is the confirmation. Both are checked in the database. */
export const deleteLab = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ labId: z.string().uuid(), confirm: z.string().trim().min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const { removeLab } = await import("./data-ops.server");
    return removeLab(context.supabase, data.labId, data.confirm);
  });
