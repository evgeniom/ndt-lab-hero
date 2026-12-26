/**
 * Legal texts of the pilot. All three are DRAFTS: not reviewed by a lawyer and not in force.
 * Bracketed items are open points for the owner; do not present any of this as final.
 */
export type LegalDoc = { slug: "pilot-terms" | "privacy" | "dpa"; title: string; summary: string; sections: { heading: string; body: string[] }[] };

export const DRAFT_NOTICE = "Draft — not reviewed by a lawyer and not in force. It needs a legal review and confirmation of the right to do business in Poland. Until then Lab Master offers only a free pilot and a waiting list; no payment is taken.";
export const DRAFT_UPDATED = "2026-12-26";

const OPERATOR = "[legal name and address of the operator — to be confirmed]";
const CONTACT = "[support and privacy contact address — to be set up with the product domain]";
const HOSTING = "Hosting and database: Lovable Cloud. Location of processing and the list of its sub-processors: [to be confirmed from the provider's documentation before this text takes effect].";

export const LEGAL_DOCS: Record<LegalDoc["slug"], LegalDoc> = {
  "pilot-terms": {
    slug: "pilot-terms", title: "Pilot terms", summary: "What a laboratory gets during the free pilot and what happens when it ends.",
    sections: [
      { heading: "1. Who offers the pilot", body: [`Lab Master is operated by ${OPERATOR}. Contact: ${CONTACT}.`] },
      { heading: "2. What the pilot is", body: [
        "A free trial of Lab Master for one non-destructive testing laboratory for 60 days from the day the laboratory is approved.",
        "Included: equipment register with calibration deadlines, personnel and certificates, in-app deadline reminders, VT and RT test journals with PDF protocols, data export.",
        "Not included yet: reminders by email, journals for methods other than VT and RT, integrations. These are not promised for a date.",
      ] },
      { heading: "3. Price", body: [
        "The pilot is free. No card or payment details are requested and no payment is taken.",
        "Planned price after the pilot: 49 EUR per month per laboratory with up to 10 users, 99 EUR per month with up to 25 users. Taxes: [to be confirmed].",
        "A paid plan starts only by a separate agreement after the operator has confirmed the right to sell in Poland. The pilot never turns into a paid plan automatically.",
      ] },
      { heading: "4. Your data", body: [
        "The laboratory's data belongs to the laboratory. The head of the laboratory can export all of it as one archive at any time and can ask for its deletion.",
        "When the pilot ends without a paid plan, the laboratory keeps access for export for [30 days — proposed]; after that the laboratory and its data are deleted.",
      ] },
      { heading: "5. Service level", body: [
        "The pilot is provided as is, without a guaranteed availability level. Planned and unplanned interruptions are shown on the status page.",
        "Lab Master supports the laboratory's records; it does not replace the laboratory's responsibility for its test results, accreditation or compliance with ISO/IEC 17025.",
      ] },
      { heading: "6. Ending the pilot", body: ["Either side can end the pilot at any time by notice to the contact address. [Liability, governing law and jurisdiction — to be written by a lawyer.]"] },
    ],
  },
  privacy: {
    slug: "privacy", title: "Privacy notice", summary: "Which personal data Lab Master holds, why, for how long and how to have it removed.",
    sections: [
      { heading: "1. Controller", body: [
        `For the waiting list, demo requests and account sign-in: ${OPERATOR}. Contact: ${CONTACT}.`,
        "For the records a laboratory keeps in Lab Master about its own staff, the laboratory is the controller and the operator acts as its processor under the data processing agreement.",
      ] },
      { heading: "2. What is collected", body: [
        "Waiting list and demo requests: name, email, organisation, country, team size, your message and the time of your consent.",
        "Accounts: login, name, position, role, times of sign-in and of last activity.",
        "Laboratory records entered by the laboratory: staff names, positions, certificates and their numbers, names of performers and approvers in protocols, and the change log with authors and times.",
        "Technical: an error journal with the error text, the page path and the browser type, kept for 30 days.",
        "Lab Master sets no advertising or analytics cookies of its own. [Hosting-level visit statistics — to be confirmed.]",
      ] },
      { heading: "3. Why and on what basis", body: [
        "To answer your request and offer the pilot — your consent, which you can withdraw at any time.",
        "To provide the service to a laboratory — the pilot terms with that laboratory.",
        "To keep the service secure and working — legitimate interest. [Legal bases to be confirmed by a lawyer.]",
      ] },
      { heading: "4. How long", body: [
        "Waiting list requests: until the request is handled, and no longer than [12 months — proposed].",
        "Laboratory data: for the time of the pilot or subscription, then [30 days — proposed] for export, then deleted.",
        "Database backups of the hosting provider: daily copies kept for up to about 14 days, so deleted data can remain in backups for that time.",
        "Error journal: 30 days. The journal of deletions holds no personal data and is kept.",
      ] },
      { heading: "5. Who receives the data", body: [HOSTING, "Data is not sold and is not used for advertising. No artificial-intelligence service has access to laboratory data."] },
      { heading: "6. Your rights", body: [
        "You can ask for access, correction, erasure, restriction, a copy of your data, and you can object or withdraw consent. Staff of a laboratory address such requests to their laboratory first.",
        "A head of a laboratory can erase a staff member's personal data and delete the whole laboratory inside the product. Approved test protocols keep the performer's name as part of the technical record until the laboratory itself is deleted.",
        "You can complain to the supervisory authority; in Poland this is the President of the Personal Data Protection Office (UODO).",
      ] },
    ],
  },
  dpa: {
    slug: "dpa", title: "Data processing agreement", summary: "How Lab Master processes staff data on behalf of a laboratory (Article 28 GDPR).",
    sections: [
      { heading: "1. Parties", body: [`Controller: the laboratory using Lab Master. Processor: ${OPERATOR}.`] },
      { heading: "2. Subject and duration", body: ["Hosting and processing of the laboratory's records in Lab Master for the time of the pilot or subscription and the export period after it."] },
      { heading: "3. Data and persons", body: ["Laboratory staff: names, positions, logins, roles, certificates, authorship of records and approvals. No special categories of data are intended to be entered."] },
      { heading: "4. Processor's obligations", body: [
        "Processes the data only on the controller's documented instructions, which are the actions of the laboratory's users in the product and written requests of its head.",
        "Keeps each laboratory's data separate from every other laboratory; access is limited to that laboratory's users and to the portal administrator for support, restore and deletion.",
        "Passwords are set only by each person through one-time links and are never visible to the laboratory head or the operator.",
        "Helps the controller answer requests of data subjects: export of all data, erasure of a staff member's personal data, deletion of the laboratory.",
        "Informs the controller without undue delay after becoming aware of a personal data breach. [Notification deadline and contact — to be confirmed.]",
      ] },
      { heading: "5. Sub-processors", body: [HOSTING, "The controller is informed before a sub-processor is added or replaced."] },
      { heading: "6. Backups and return of data", body: [
        "The controller can export all its data as one archive at any time. The hosting provider keeps daily database backups for up to about 14 days.",
        "At the end of the service the data is deleted after the export period; copies in backups expire with the backups.",
      ] },
      { heading: "7. Audits and liability", body: ["[Audit rights, liability, governing law — to be written by a lawyer.]"] },
    ],
  },
};
