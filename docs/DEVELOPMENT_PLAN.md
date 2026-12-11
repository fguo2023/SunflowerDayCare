# Development plan
Execute tasks in numeric order. Each task is a separate reviewable change. Record actual test commands/results, files changed, risks, and next step. Do not mark complete until acceptance passes. Security rules and emulator tests precede real data. Release 1.0 pickup; Release 1.1 chat; later admin portal, optional push and second school rollout.

- [ ] Phase 01: [project-setup](../tasks/01-project-setup.md) — npm ci, lint, typecheck, unit test and build pass; README commands work.

- [ ] Phase 02: [ui-shell](../tasks/02-ui-shell.md) — Parent, teacher and display demos work on mobile/desktop; no live data.

- [ ] Phase 03: [firebase-emulator](../tasks/03-firebase-emulator.md) — Local app connects only to emulator; repeatable seed; no production access.

- [ ] Phase 04: [auth-and-security](../tasks/04-auth-and-security.md) — Cross-tenant, revoked, unauthenticated and escalation attempts denied.

- [ ] Phase 05: [pickup](../tasks/05-pickup.md) — Concurrent guardians cannot create duplicate active requests; invalid transitions denied.

- [ ] Phase 06: [teacher-display](../tasks/06-teacher-display.md) — Two clients synchronize; display cannot write; reconnect does not replay old sounds.

- [ ] Phase 07: [pwa](../tasks/07-pwa.md) — Installed mode tested on actual iOS/Android; no private cache; offline warning.

- [ ] Phase 08: [messaging](../tasks/08-messaging.md) — Unauthorized participants denied; expiry rule/query behavior proven or blocker escalated.

- [ ] Phase 09: [cleanup](../tasks/09-cleanup.md) — Only expired messages deleted; retry safe; IAM and scheduling reviewed; no pickup deletion.

- [ ] Phase 10: [release-testing](../tasks/10-release-testing.md) — All release gates pass or documented blockers prevent deployment.

- [ ] Phase 11: [deployment-pilot](../tasks/11-deployment-pilot.md) — Owner approves deployment, fallback, retention and incident plan; pilot results recorded.

- [ ] Phase 12: [future-admin](../tasks/12-future-admin.md) — Separate approved scope; no billing or cross-tenant regression.
