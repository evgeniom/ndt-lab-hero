import { describe, expect, it } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { ARCHIVE_TABLES, ArchiveError, buildArchiveZip, parseArchive, readArchiveZip, type LabArchive } from "./lab-archive";
import { setCurrentLang } from "./i18n";

// Messages are checked in the source language (Russian), so a change of the default interface language does not affect these tests.
setCurrentLang("ru");

const sample: LabArchive = parseArchive({
  format: "lab-master-archive", format_version: 1, exported_at: "2026-12-26T10:00:00Z", exported_by: null,
  lab: { id: "lab-1", lab_name: "Sample lab", org_name: "Sample org", accreditation_number: "S-1" },
  tables: {
    equipment: [{ id: "e1", name: "Gauge; \"A\"", details: { a: 1 }, deleted_at: null }, { id: "e2", name: "Viewer" }],
    calibrations: [{ id: "c1", equipment_id: "e1" }],
  },
});

describe("laboratory archive", () => {
  it("holds a manifest with a checksum and row count for every table, as JSON and CSV", async () => {
    const { bytes, manifest } = await buildArchiveZip(sample);
    const files = unzipSync(bytes);
    expect(manifest.files).toHaveLength(ARCHIVE_TABLES.length * 2);
    expect(manifest.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256) && files[f.path]?.length === f.bytes)).toBe(true);
    expect(manifest.files.find((f) => f.path === "data/equipment.json")?.rows).toBe(2);
    expect(manifest.lab.lab_name).toBe("Sample lab");
    expect(manifest.exported_at).toBe("2026-12-26T10:00:00Z");
    expect(strFromU8(files["data/equipment.csv"]!)).toContain('"Gauge; ""A"""');
  });

  it("reads back exactly what was exported", async () => {
    const { bytes } = await buildArchiveZip(sample);
    const { archive } = await readArchiveZip(bytes);
    expect(archive.tables).toEqual(sample.tables);
    expect(archive.lab).toEqual(sample.lab);
  });

  it("refuses an archive whose data was changed, cut or is not an archive", async () => {
    const { bytes } = await buildArchiveZip(sample);
    const files = unzipSync(bytes);
    const changed = { ...files, "data/equipment.json": strToU8(strFromU8(files["data/equipment.json"]!).replace("Viewer", "Viewed")) };
    await expect(readArchiveZip(zipSync(changed))).rejects.toThrow(/контрольной суммой/);
    const { ["data/tests.json"]: _gone, ...cut } = files;
    await expect(readArchiveZip(zipSync(cut))).rejects.toThrow(ArchiveError);
    await expect(readArchiveZip(strToU8("not a zip"))).rejects.toThrow(ArchiveError);
    await expect(readArchiveZip(zipSync({ "manifest.json": strToU8(JSON.stringify({ format: "other" })) }))).rejects.toThrow(ArchiveError);
  });

  it("refuses another format version", () => {
    expect(() => parseArchive({ format: "lab-master-archive", format_version: 2, lab: {}, tables: {} })).toThrow(/Версия/);
  });
});
