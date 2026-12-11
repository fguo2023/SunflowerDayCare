# Decision log and open questions
Accepted direction: PWA, Firebase Spark, React/TypeScript, multi-tenant school paths, arrival-only MVP, text chat with seven-day target, no app stores initially. Proposed rather than explicitly approved: Sunflower Connect name, palette, 100-user planning limit, 2-second latency target, Node/Java versions, GitHub cleanup, parent-to-parent disabled, operator-created conversations, daily cleanup cadence, quota alert thresholds.

Open before production: school legal name and consent; actual device/browser; pickup history retention and mandatory records; guardian enrollment/revocation and staff identity procedure; whether advance arrival estimates are needed; exact chat expiry enforcement and IAM feasibility; region, project ID, recovery plan, privacy notice, operational owner. Live quota verification remains a release task.

## Phase 01 — Project setup (2026-12-11)

- Verified the proposed Node.js 24 LTS baseline with Node.js 24.24.0 and its bundled npm 11.21.3. Direct dependencies use exact versions, and `package-lock.json` records their resolved dependency tree for `npm ci`.
- Selected React 19.3.1, Vite 8.4.2, and TypeScript 6.0.3. TypeScript 6.0 stays within the range supported by typescript-eslint. The strict compiler check runs separately from Vite's build.
- The initial React page renders one heading. Vitest tests its markup with React's built-in renderer, so the smoke test needs only the Node test environment. ESLint and Prettier run as separate checks.
- Route shells start in Phase 02. The Firebase emulator and Java baseline will be verified in Phase 03, and the security rules and access tests are scheduled for Phase 04. Installability and service worker checks are scheduled for Phase 07.
