<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- AI features call Lovable AI Gateway from server-only *.server.ts modules exposed via createServerFn in *.functions.ts; why: keeps the API key off the client.
- Auth is DB-backed (Lovable Cloud): profiles + user_roles (each role row carries lab_id), username login via synthetic emails <login>@LOGIN_DOMAIN (src/lib/account-links.ts). Nobody sets another person's password: accounts are created and passwords changed only through one-time links (account_links table; logic in src/lib/account-links.server.ts, thin createServerFn wrappers in src/lib/accounts.functions.ts). Why: a head must not know staff passwords.
- RolesProvider loads session/profiles from the DB and renders the inline login screen; presence = profiles.last_seen_at heartbeat (45s, online <2min). Do not re-add a localStorage user picker.
- Lab settings live in lab_settings (one row per lab_id, jsonb data; read by lab members, written only by that lab's head); app_settings is deprecated and closed; localStorage is only a per-lab startup cache. Why: settings follow the lab across computers and never mix between labs.
- Multi-lab portal: public landing at / (no RolesProvider), lab workspace from /app; labs table, profiles.lab_id, user_lab_id()/is_portal_admin() helpers; registrations go to lab_requests and become labs only via reviewRequest (portal admin). Why: one site serves many labs with isolated staff.
- Registration validation and approval mapping live in portal-registration; workspace lab identity comes from the member's labs row through RolesProvider, not shared settings. Why: registered identity must follow each lab without leaking demo defaults.
- Demo lab has fixed id 00000000-0000-0000-0000-000000000017; read-only demo user (auditor) is created on demand by startDemo.
- Lab working data (equipment, tests, quality/CAPA, tasks) lives in lab_data (lab_id, kind, jsonb items) via useLabData in src/lib/lab-data.ts; demo lab falls back to code samples, real labs start empty. Why: per-lab isolation by RLS on user_lab_id().
- Portal news is fetched server-side through the linked Firecrawl gateway from ISO and NDT.net, with per-source three-hour caching and no manual-post fallback; why: direct feeds are blocked and the public feed must reflect actual source publications.
- Lab isolation: every lab-owned row carries lab_id and RLS compares it with user_lab_id(auth.uid()), which returns null for a disabled profile; role checks use has_lab_role(user, lab, role). profiles.lab_id is never client-writable (trigger + column grants) and changes only through transfer_user_lab for a portal admin. Why: one lab must never read or write another lab's data, even by direct API call.
- Who may invite, reset a password or disable staff is decided inside SECURITY DEFINER database functions that take the lab from the caller's profile, never from the request (create_account_link, revoke_account_link, set_member_disabled); one-time use is the atomic claim_account_link (service role only). Server functions only wrap them. Why: the rule must hold for direct API calls too.
- A password-reset link issued by anyone other than the account owner or a portal admin changes nothing without the owner's recovery code (account_recovery, service role only; checked in completeReset); invitations are honoured only while their issuer is an active head (claim_account_link). Why: whoever sees a link must not be able to take over the account, and lost authority must end at once.
- Access helpers (user_lab_id, has_lab_role, is_portal_admin, has_role) return nothing for the caller's own id once that session is gone (session_is_live()); a password reset by link signs the account out everywhere. Why: an ended session must lose access at once, not when its token expires.
- Every new public table: REVOKE ALL from PUBLIC, anon, authenticated right after CREATE TABLE, then grant the minimum (column-level where a column is secret). Why: this database's default privileges give anon and authenticated full rights on new tables.
- Isolation and account tests (src/test/lab-isolation.test.ts, src/test/account-links.test.ts) hit the real database with temporary labs and accounts and run only with RUN_LAB_ISOLATION_TESTS=1; run both after any change to RLS, grants, roles or account flows. Why: they are the proof of isolation and must not create accounts on ordinary test runs.
