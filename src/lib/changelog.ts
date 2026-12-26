/** Product changelog shown at /changelog. Newest first; one entry per release, in the words of a laboratory user. */
export type ChangelogEntry = { date: string; title: string; items: string[] };

export const CHANGELOG: ChangelogEntry[] = [
  { date: "2026-12-26", title: "Operations and trust", items: [
    "Export of all laboratory data as one archive (ZIP with CSV and JSON files, a manifest and checksums).",
    "Restore of a laboratory from its archive by the portal administrator.",
    "Deletion of a laboratory, and erasure of a staff member's personal data, on request and with a typed confirmation.",
    "Status page, error journal for the support team and this changelog.",
    "Pilot page with terms, privacy notice and data processing agreement published as drafts.",
    "The demo laboratory is now fully fictional, including its name and staff.",
    "AI analysis of nonconformities and the news feed are removed from the product until further notice.",
  ] },
  { date: "2026-12-26", title: "Deadlines and VT/RT journals", items: [
    "Equipment register with calibration deadlines, statuses and import from CSV or Excel with a preview of errors.",
    "Personnel and certificates for all methods with expiry warnings.",
    "In-app reminders about equipment and certificate deadlines with a reminder journal.",
    "VT and RT test journals: only a performer with a valid certificate and equipment with a valid calibration can be selected.",
    "Protocols as PDF; only the head of the laboratory approves; an approved protocol is corrected by a new version.",
  ] },
  { date: "2026-12-25", title: "Records that cannot be quietly changed", items: [
    "Every record keeps its author and time; a change log nobody can edit.",
    "Records are marked as deleted instead of being erased.",
  ] },
  { date: "2026-12-20", title: "Accounts and isolation", items: [
    "Each laboratory sees only its own data, settings and staff.",
    "Staff are invited by one-time links and set their own passwords; the head never knows them.",
    "Password reset by one-time link with a personal recovery code.",
  ] },
];
