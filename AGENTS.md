# Agent instructions — Sunflower Connect
Read README.md, all docs and the current task before editing. Follow the phase order in docs/DEVELOPMENT_PLAN.md. Keep changes small, explain decisions, run lint/typecheck/tests/build and report actual results and blockers. Update docs/DECISIONS.md and task status after each phase. Never claim tests passed unless run.

## Non-negotiable constraints
- React + TypeScript (strict) + Vite, PWA, Firebase Auth/Firestore/Hosting; no dedicated server. Prefer minimal dependencies, lock versions and commit package-lock.json.
- Spark plan only; never enable billing, paid APIs, SMS, Functions, TTL or deploy production without explicit owner approval. No production credentials or real child data in code, fixtures, logs or AI prompts.
- Default deny Firestore rules; verify active membership, tenant, role, guardian authorization, allowed fields and state transitions server-side. UI guards are not security. Test adversarial direct SDK requests with emulator.
- Never treat an arrival notification as authorization to release a child. Staff verify identity in person.
- Do not persist private data in service-worker caches or browser durable Firestore cache. Do not claim delivery before server acknowledgement. No offline queued pickup/chat submissions.
- Use synthetic fixtures; no broad public user directory. No cross-school access. No self-assigned roles.
- Stop and ask before changing architecture, retention policy, production access or cost constraints. Report security limitations explicitly.
