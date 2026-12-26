import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/roles", () => ({ useAccess: () => ({}) }));
import { pickInitial } from "./lab-data";

describe("per-lab block data", () => {
  it("a lab without saved records starts empty — no samples come from code", () => {
    expect(pickInitial(undefined, [])).toEqual([]);
  });
  it("saved lab records are shown as stored", () => {
    expect(pickInitial(["mine"], [])).toEqual(["mine"]);
  });
});
