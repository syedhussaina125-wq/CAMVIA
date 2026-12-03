# CAMVIA Production Readiness

## School launch decision (2026-12-02)

**Hold deployment for real school use.** The local production build and lint pass; main Supabase migrations `001`–`089` match the repository ledger and remote schema lint reports no errors. A Windows Task Scheduler backup run completed with exit `0` and a verified checksum. The remaining launch gates are: replace the live project's fictional school roster, teachers, marks, timetable and homework with reviewed real records; verify the actual hosted production URL and its Vercel environment/Auth redirects; and arrange an independent off-device backup. The owner has been asked for the real school records and hosting access. Do not treat the sample academic records as real student results.

## Calendar and academic history release status (2026-12-02)

### Supabase recovery rehearsal (2026-12-02)

A separate Free-plan project in the same Supabase organization, `CAMVIA Recovery Rehearsal` (`mvsrvjxbitvswkaaakgk`), was restored from the corrected daily archive `daily-20261202-164135`. The backup script now preserves database grants. The restore brought back the application's public schema, grants, policies, indexes, triggers and data; Auth users and identities; Storage bucket metadata; and 88 migration-history entries through `089`. Supabase-owned default-ACL entries were excluded because the target platform manages them. The restored project has 1,000 students, 1,030 Auth users and identities, 30 profiles, 20 assessments, and 20 homework assignments. Owner, teacher, and student credentials each signed in against the restored project's Auth service and completed a scoped academic/calendar RPC. The main EONEX project was not changed by this rehearsal.

This verifies the tested database and sign-in recovery path. A full project cutover, including project settings, Edge Functions, frontend configuration, and every workflow, has not been rehearsed. The owner declined a billing change. Supabase-managed backups and PITR remain unavailable on the Free plan; the local scheduled backup still depends on this computer and an interactive user logon, with no off-device copy. Disaster recovery readiness therefore remains incomplete.

Migrations `087_school_calendar_academic_history.sql`, `088_legacy_function_lint_fixes.sql`, and `089_restrict_internal_trigger_functions.sql` are applied to the linked production project. Migration `087` adds owner-managed term dates, holidays, closures and exam days; restricts new attendance to teaching days within configured terms and outside closures; rejects new exam/homework deadlines on holidays and closures; and provides school-scoped academic history from published marks and year placements. Migration `088` fixes the student CSV duplicate precheck and the scheduled trash purge's obsolete alerts deletion and invalid summary audit actor. Migration `089` removes API execution access from three internal trigger functions. The production frontend build and lint pass; `supabase db lint --remote --level error` reports no schema errors.

Before each migration, a custom-format `public` schema/data backup was made under `%LOCALAPPDATA%\CAMVIA\backups\` (`pre-087-public-2026-12-02.dump` and `pre-088-public-2026-12-02.dump`). Both were restored into isolated local PostgreSQL databases with Supabase auth stubs; the pre-088 restore recovered 1,000 student rows and all archive sections completed. The restored database passed rollback tests for calendar editing, owner/teacher/student scoping, holiday behavior, duplicate detection, and the trash purge. Live read checks under the `authenticated` role passed for owner, teacher, and student calendar/history access; anonymous function access and direct table reads are denied. A post-migration full database archive (`post-088-full-2026-12-02.dump`) includes Supabase system schemas and passes archive inspection. An attempted full restore on plain local PostgreSQL stopped at the Supabase `pg_cron` extension; the separate Supabase project rehearsal above completed the database and sign-in restore check.

Real-account browser checks passed for owner, teacher, student, and parent sign-in and their main academic/operations pages. The owner created and removed a temporary calendar holiday through the UI. Student and parent portals generated valid transcript PDFs. The owner, teacher, and student page checks were read-only except for the reversible calendar event. These checks do not prove every edit, fee, attendance, or year-end workflow. Supabase security, performance, and health advisor checks completed. The remaining two anonymous `SECURITY DEFINER` warnings are the deliberately public registration lookup and submission RPCs. The 129 authenticated definer warnings are broad advisor flags for the application's RPC pattern; they are not a per-function authorization audit. The leaked-password screening recommendation is not enabled because it conflicts with the current six-digit student password requirement. Performance warnings include 16 auth-RLS init-plan findings and one table with multiple permissive policies.

The user-local `CAMVIA Daily Backup` Windows task runs [backup_production.ps1](../scripts/backup_production.ps1) daily at 02:00 Asia/Karachi, with missed starts allowed when Windows Task Scheduler becomes available. It creates a full custom-format database archive, exports each populated Supabase Storage bucket, verifies the archive structure, records a SHA-256 manifest, and keeps successful daily backups for 30 days. A Task Scheduler run completed successfully on 2026-12-02 at 17:25 local time: exit result `0`, archive `daily-20261202-172342`, 1,464 entries, and a matching SHA-256 checksum. Storage bucket discovery now uses the database connection because the scheduled CLI Storage listing returned no JSON; populated buckets still require a successful object export. The task uses an interactive user logon, so it cannot run while that user is signed out, and it depends on this computer, its local tools, and network access. The Storage bucket had no objects at this check. The 02:00 automatic trigger has not yet been observed.

`supabase backups list` still reports no physical backups and PITR disabled. Supabase's Free plan does not include automatic managed backups, and PITR is a paid add-on. The owner chose not to change billing on 2026-12-02. No off-device backup destination or Supabase-managed retention is configured. Local backups are therefore an interim safeguard. Establish independent managed/off-device backups and rehearse a full project cutover before claiming disaster recovery readiness.

## Current owner workflow status (2026-12-02)

The linked Supabase production project is EONEX (`hkvvwjiwdkdkezvmpsxp`). Migrations `071` through `086` are recorded as applied. Migration `085_assessment_timetable_year_end.sql` adds audited draft removal, bulk marks, grading bands, term labels, room conflict checks, and optional draft timetable copy during year progression. Migration `086_teacher_subject_assignment_upsert.sql` fixes the teacher subject assignment upsert used by the owner account. Student and parent portals continue to share the student ID and password. Automated messaging remains disabled by choice; SMS and email delivery are manual.

The existing test school has illustrative, fictional academic data: 27 active teachers, one class teacher for each of 20 sections, 70 subject assignments, 680 published timetable lessons, 20 homework assignments, and 20 published Term 1 assessments with marks for 1,000 students. New teacher accounts were created without invitation emails; their generated passwords are stored outside the repository in the local CAMVIA credential file. The data is for demonstration and must not be represented as real staff or student performance. Backup and restore status is detailed above. Older phase notes below are historical and should not be used as a current migration checklist.

The older database lint errors in `check_student_csv_duplicates`, `purge_expired_trash_records`, and `update_school_user` were fixed by migrations `088` and `086`. The remote lint check currently reports no schema errors.

This checklist describes the production deployment and verification requirements for the live CAMVIA application. It does not change Supabase project settings automatically.

## Completed application phases

Phases 11–16 provide live Supabase authentication and role access, student and guardian records, teacher assignments, attendance, fees and collections, parent communication and approvals, derived alerts, Student 360, and administration settings with integration metadata. Controlled SQL fixtures are for non-production verification only.

The client avoids duplicate startup reads and throttles focus/visibility-triggered full refreshes to at most one attempt per minute, after initial data loading completes. Student roster pages are fetched three at a time, but the client still materializes the entire accessible roster. These are interim safeguards only: broad datasets are still reloaded, and bounded queries/caching remain required before claiming large-school readiness.

## Supabase migration order

The repository currently contains these migration files:

1. `001_core_tenancy.sql`
2. `002_profiles_roles.sql`
3. `003_teacher_assignments.sql`
4. `004_students_guardians.sql`
5. `005_rls_policies.sql`
6. `006_fix_rls_recursion_and_school_scope.sql`
7. `007_fix_rls_recursion_final.sql`
8. `008_fix_profiles_rls_from_live_catalog.sql`
9. `009_harden_profile_privileges.sql`
10. `010_fix_student_school_scope.sql`
11. `011_fix_student_scope_with_verified_helper.sql`
12. `012_fix_guardian_school_scope.sql`
13. `013_live_attendance.sql`
14. `014_live_fees.sql`
15. `015_live_parent_communication.sql`
16. `016_live_alerts.sql`
17. `017_live_administration.sql`
18. `018_harden_guardian_school_scope.sql`
19. `019_student_and_user_management.sql`
20. `020_school_user_management.sql`
21. `022_production_security_reconciliation.sql`
22. `023_fee_invoice_creation.sql`
23. `024_role_based_corrections_and_archives.sql`
24. `025_trash_recycle_bin_system.sql`
25. `026_soft_delete_and_workflow_hardening.sql`
26. `027_communication_and_fee_alert_fixes.sql`
27. `028_login_bruteforce_protection.sql`
28. `029_normalize_teacher_student_scope.sql`
29. `030_normalize_attendance_scope.sql`
30. `031_unified_trash.sql`
31. `032_attendance_school_timezone.sql`
32. `033_individual_attendance_drafts.sql`
33. `034_parent_registration.sql`
34. `035_admission_recycle_bin.sql`
35. `036_trash_directory_read_parity.sql`
36. `037_direct_attendance_saves.sql`
37. `038_trash_permanent_delete.sql`
38. `039_fix_approve_admission_student_id_ambiguity.sql`
39. `040_student_permanent_delete.sql`
40. `041_optional_attendance_trash_audit.sql`
41. `042_school_timezone_normalization.sql`
42. `043_ensure_get_unified_trash_records.sql`
43. `044_student_duplicate_prevention.sql`
44. `045_student_batch_import.sql`
45. `046_student_csv_duplicate_precheck.sql`
46. `047_student_roster_order_index.sql`
47. `048_camvia_admission_summary.sql`

There is no `021` migration file. Do not replay this historical list against a live project. Migration `010_fix_student_school_scope.sql` was historically superseded and must not be applied blindly. Confirm the target project's migration history before applying only outstanding migrations in order. Do not apply controlled test-data SQL to production. Take a verified backup before any future migration, and do not edit migrations already applied to a live project.

Migration `032` makes attendance's no-future-date rule follow the configured school timezone, and reports invalid date/submission values separately from unauthorized attendance scope. Apply it only when confirmed outstanding.

Migration `033` allows attendance to be saved by changed student IDs while a session is in progress, completes a session once all active students have records, and prevents normal saves from modifying finalized sessions. Finalized attendance remains editable only through the audited correction RPC. Review and apply it only if outstanding in the target project's migration ledger.

Migration `045` adds the authenticated, 500-row `create_students_batch` RPC used by CSV imports. Apply and verify it before deploying frontend code that calls the RPC. It processes rows independently and returns a result for each row; it does not change the existing school-wide duplicate rules.

Migration `046` adds school-scoped indexes for the existing normalized duplicate checks and an Admin-only `check_student_csv_duplicates` RPC. The CSV preview uses this RPC instead of downloading the full school roster; intra-file duplicates are still checked in the browser, and student creation remains authoritative at import time. Apply and verify `046` before deploying frontend code that calls it. The indexes are non-unique and do not change the existing school-wide duplicate rules.

Migration `047` adds an active-roster ordering index. Student roster reads also include the authenticated profile's organization and school as explicit query filters; RLS remains the authorization boundary. This narrows database work outside the current tenant but does not reduce the number of students returned to the browser. The full-roster fetch must still be replaced with bounded queries before large-school readiness can be claimed. Apply and verify `047` to enable the index; the frontend query remains functionally compatible while the migration is pending.

Migration `048` adds an Admin-only, read-only admission-count RPC for CAMVIA Buddy. It returns counts only and does not expose applicant details. Verify the target migration ledger and apply `048` after any outstanding earlier migrations before deploying the Buddy Edge Function's admission-summary support.

## Environment variables

The browser build requires only these public configuration variable names:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Never put service-role credentials, provider secrets, passwords, or private integration tokens in `VITE_` variables, the browser bundle, local storage, or client-readable database tables. Test account password variables are local test configuration, must not be Vite-prefixed, and must not be deployed.

## Authentication and authorization requirements

- Disable public sign-up in the production Supabase Auth configuration; provision accounts through the approved administrative process.
- Configure only the production Auth providers and redirect URLs actually used by the application. Verify allowed origins and logout/session behavior in the Supabase dashboard.
- Keep application route checks as a UX safeguard, not as the authorization boundary. RLS and server-authorized RPC checks must enforce role, active status, tenant, and record scope.
- Ensure the login page clearly explains the password-recovery path; a self-service reset flow and provider delivery are not currently configured.
- Admin manages same-school settings; Principal has read-only access to same-school settings and the profile directory. User-management mutations remain Admin-only.
- Verify inactive accounts are rejected and protected requests fail closed.
- Do not enable or advertise Google/OAuth or another provider until it is configured and tested end to end.

## Build, lint, and deployment

From the application root:

```powershell
npm ci
npm run build
npm run lint
```

Deploy the generated `dist/` directory to the selected static hosting platform. Configure the host to serve `index.html` for application routes (SPA fallback), use HTTPS, and set the two required public environment variables in the deployment environment. Do not deploy `.env.local`, test fixtures, or test credentials.

## Release smoke tests

- [ ] Sign in as an active account for each production role; confirm landing page and navigation are role-appropriate.
- [ ] Attempt direct navigation to restricted routes and confirm redirect/denial without protected content flashing.
- [ ] Verify Students and Student 360, Attendance, Fees, Communication, Approval Center, Alerts, and Administration as allowed for each role; confirm Principal's Administration/profile views remain read-only.
- [ ] Confirm School A identities cannot read or mutate School B records across each domain; repeat for every production tenant.
- [ ] Verify fee payment and communication approval use their authorized RPC/transition paths; verify settings writes are restricted to allowed columns.
- [ ] Confirm failed live requests show an error and retry path, never demo data.
- [ ] Test desktop, tablet, and mobile layouts; keyboard navigation; form validation; loading, empty, error, and success states.
- [ ] Confirm local storage contains no business records, provider credentials, or obsolete demo state; account for the Supabase SDK session key and walkthrough preference above.
- [ ] Review production browser console and network responses for authorization errors, exposed secrets, and unexpected retries.
- [ ] Recheck audit fields and database backup/restore procedures after deployment.

## External integrations

Integration rows currently represent configuration metadata only. A `NOT_CONFIGURED` status means the provider is not configured; the UI does not perform provider health checks or deliver SMS, WhatsApp, or email. Do not change a status to imply a working connection unless server-side integration behavior has been implemented and verified. Store any future credentials only in an approved server-side secret store.

## Runtime browser storage

The application does not use local storage for business records or integration credentials. Current browser storage includes:

- `sb-<project-ref>-auth-token` — managed by Supabase JS to persist the signed-in Auth session. This is a session credential, not an integration secret. Keep the app protected against XSS, do not log it, and use a server-managed secure-cookie architecture if production policy prohibits browser-persisted access/refresh tokens.
- `walkthroughCompletedByRole` — non-sensitive onboarding-completion preference.

Legacy `edupulse_*` settings and user cache keys must stay absent and must not be recreated.

## Backup, rollback, and post-deploy

1. Take and verify a restorable backup before applying database migrations.
2. Keep the previous frontend release available for rollback. Roll back the app independently only when it remains compatible with the applied schema.
3. Prefer additive, forward-compatible schema changes. Do not assume reverting the frontend reverses or safely undoes a database migration.
4. After deployment, verify Auth, role-specific routes, tenant isolation, critical writes, audit fields, error handling, and the live dashboard/alerts against controlled production-safe records.
5. Monitor application and Supabase logs for failed authorization, elevated error rates, and unexpected data access. Logs must not contain credentials or access tokens.

## Known warnings and release gate

The latest build emitted a Vite advisory for the 581.81 kB initial JavaScript chunk (164.78 kB gzip), despite separate lazy-loaded Attendance, Fees, Communication, and Student page chunks. Oxlint completed successfully with four React warnings. Review both warnings before release and continue bundle splitting only where it does not compromise behavior. Student directory and related data still load broad rosters or historical records; complete RLS-preserving server-side pagination and bounded history queries before those datasets grow substantially.

**Phase 17 status:** complete. Migration `018_harden_guardian_school_scope.sql` was applied and verified; School A accounts returned zero School B `student_guardians` rows. The authenticated full-reload `/students` 503 flow now shows an explicit error and retry, and retry restores live data for Admin, Principal, Finance, and Teacher A. The source uses a single Supabase client; development HMR reuses it.

Phase completion and production release are separate gates. Before production launch, verify a restorable backup, configure the frontend production environment and Supabase Auth URLs, then run the deployed-domain smoke tests in [DEPLOYMENT.md](./DEPLOYMENT.md). The linked Supabase target is EONEX; frontend hosting and deployed-domain behavior have not been verified in this workflow.
