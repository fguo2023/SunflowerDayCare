# Phase 01 — Project Setup

Status: COMPLETE — 2026-12-11

## Codex task
Read AGENTS.md and relevant docs. Inspect environment; scaffold Vite React TypeScript without overwriting docs; configure strict TS, lint, format, Vitest and lockfile. Do not implement later phases.

## Acceptance criteria
npm ci, lint, typecheck, unit test and build pass; README commands work.

## Verification
Run relevant lint/typecheck/tests/build; record commands and actual outcomes. Add regression tests for changed behavior. Report blockers and assumptions. Update decision log and task status after review.

Verified on Windows x64 with portable Node.js 24.24.0 and npm 11.21.3 on the verification process's `PATH`.

| Command | Result |
| --- | --- |
| `npm ci` | Passed. Installed 137 packages and npm reported zero known vulnerabilities. |
| `npm run lint` | Passed with zero warnings. |
| `npm run typecheck` | Passed in TypeScript strict mode. |
| `npm test` | Passed. One component smoke test. |
| `npm run format:check` | Passed. |
| `npm run build` | Passed. Generated static output in `dist/`. |
| `npm run dev` and `npm run preview` | Passed local HTTP smoke checks. Each served the expected HTML and JavaScript entry. |

The scaffold adds `index.html`, the React entry and app component in `src/`, a test in `tests/unit/`, and the package manifest, lockfile, and tool configuration. Setup and verification commands are in `README.md`. The [decision log](../docs/DECISIONS.md#phase-01--project-setup-2026-12-11) records the version selections and scope.

The interactive system `PATH` still needs Node.js and npm for regular development. There are no remaining Phase 01 verification blockers. Phase 02 is the UI shell. Phase 03 requires a compatible Firebase CLI and Java JDK.
