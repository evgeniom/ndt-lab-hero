import { describe, expect, it } from "vitest";
import { currentCertificates, dueOf, equipmentDue, equipmentUsableOn, latestCalibration, nextProtocolNumber, personUsableOn } from "./deadlines";

const cal = (equipment_id: string, calibrated_on: string, next_due_on: string | null, result = "pass") => ({ equipment_id, calibrated_on, next_due_on, result });
const cert = (personnel_id: string, method: string, issued_on: string, expires_on: string) => ({ personnel_id, method, issued_on, expires_on });

describe("deadline statuses", () => {
  it("valid, soon within the warning days, overdue after the date, none without a date", () => {
    expect(dueOf("2026-07-01", 30, "2026-05-01")).toBe("valid");
    expect(dueOf("2026-05-31", 30, "2026-05-01")).toBe("soon");
    expect(dueOf("2026-05-01", 30, "2026-05-01")).toBe("soon");
    expect(dueOf("2026-04-30", 30, "2026-05-01")).toBe("overdue");
    expect(dueOf(null, 30, "2026-05-01")).toBe("none");
  });
  it("the warning period is the lab's setting", () => {
    expect(dueOf("2026-06-15", 30, "2026-05-01")).toBe("valid");
    expect(dueOf("2026-06-15", 60, "2026-05-01")).toBe("soon");
  });
  it("equipment status follows its latest calibration; retired equipment is withdrawn", () => {
    const cals = [cal("e", "2025-01-01", "2026-01-01"), cal("e", "2026-01-01", "2027-01-01"), cal("x", "2026-03-01", "2026-04-01")];
    const latest = latestCalibration(cals, "e");
    expect(latest?.next_due_on).toBe("2027-01-01");
    expect(equipmentDue("in_service", latest, 30, "2026-05-01")).toBe("valid");
    expect(equipmentDue("in_service", latestCalibration(cals, "x"), 30, "2026-05-01")).toBe("overdue");
    expect(equipmentDue("retired", latest, 30, "2026-05-01")).toBe("out");
    expect(equipmentDue("in_service", undefined, 30, "2026-05-01")).toBe("none");
  });
});

describe("who and what may be assigned to a test", () => {
  const eq = { id: "e", status: "in_service" };
  it("equipment needs a passed calibration covering the test date and must be in service", () => {
    expect(equipmentUsableOn(eq, [cal("e", "2026-01-01", "2026-12-31")], "2026-05-01")).toBe(true);
    expect(equipmentUsableOn(eq, [cal("e", "2025-01-01", "2026-04-30")], "2026-05-01")).toBe(false);
    expect(equipmentUsableOn(eq, [cal("e", "2026-06-01", "2027-06-01")], "2026-05-01")).toBe(false);
    expect(equipmentUsableOn(eq, [cal("e", "2026-01-01", "2026-12-31", "fail")], "2026-05-01")).toBe(false);
    expect(equipmentUsableOn(eq, [cal("other", "2026-01-01", "2026-12-31")], "2026-05-01")).toBe(false);
    expect(equipmentUsableOn({ id: "e", status: "in_calibration" }, [cal("e", "2026-01-01", "2026-12-31")], "2026-05-01")).toBe(false);
  });
  it("a performer needs a certificate of the same method valid on the test date", () => {
    const certs = [cert("p", "VT", "2025-01-01", "2026-04-30"), cert("p", "RT", "2025-01-01", "2030-01-01")];
    expect(personUsableOn("p", certs, "RT", "2026-05-01")).toBe(true);
    expect(personUsableOn("p", certs, "VT", "2026-05-01")).toBe(false);
    expect(personUsableOn("p", certs, "VT", "2026-04-30")).toBe(true);
    expect(personUsableOn("q", certs, "RT", "2026-05-01")).toBe(false);
  });
  it("only the latest certificate per person and method counts for warnings", () => {
    const certs = [cert("p", "VT", "2020-01-01", "2025-01-01"), cert("p", "VT", "2025-01-01", "2030-01-01"), cert("p", "RT", "2021-01-01", "2026-01-01")];
    expect(currentCertificates(certs).map((c) => `${c.method}:${c.expires_on}`).sort()).toEqual(["RT:2026-01-01", "VT:2030-01-01"]);
  });
});

describe("protocol numbers", () => {
  it("continue the method's numbering within the year", () => {
    expect(nextProtocolNumber("VT", [], "2026-05-01")).toBe("VT-0001/26");
    expect(nextProtocolNumber("VT", ["VT-0001/26", "VT-0007/26", "RT-0020/26", "VT-0100/25"], "2026-05-01")).toBe("VT-0008/26");
  });
});
