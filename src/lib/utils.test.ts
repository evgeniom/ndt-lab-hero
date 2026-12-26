import { describe, expect, it } from "vitest";
import { escapeHtml } from "./utils";

describe("escapeHtml", () => {
  it("turns markup entered by a user into inert text", () => {
    const out = escapeHtml(`<img src=x onerror="alert(1)"><script>a\`b'</script>&`);
    expect(out).not.toMatch(/[<>"'`]/);
    expect(out).toContain("&#60;script&#62;");
    expect(out.replace(/&#\d+;/g, "")).not.toContain("&");
  });
  it("keeps plain text and handles empty values", () => {
    expect(escapeHtml("ВИК-2026/014 №7")).toBe("ВИК-2026/014 №7");
    expect(escapeHtml(undefined)).toBe("");
    expect(escapeHtml(12)).toBe("12");
  });
});
