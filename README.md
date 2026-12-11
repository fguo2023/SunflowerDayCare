# Sunflower Connect
A lightweight daycare pickup and communication PWA for Sunflower Daycare. Architecture baseline v1.1. The project setup provides a minimal React page for local development.

## Start here
1. Install Node.js 24 LTS with npm 11, and Git. Phase 01 was verified with Node.js 24.24.0 and npm 11.21.3. Use a private Git repository.
2. From the project root, install dependencies and start Vite:

   ```sh
   npm ci
   npm run dev
   ```

3. Open the local URL printed by Vite. Stop the development server with `Ctrl+C`.
4. Follow [the development plan](docs/DEVELOPMENT_PLAN.md) for subsequent phases. Firebase emulators and a compatible Java JDK are needed in Phase 03. Use the local emulators and synthetic data until all release gates pass. Creating a real Firebase project and deploying to production require owner approval.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run format:check
npm run build
```

Use `npm run format` to format Phase 01 source and configuration files. Use `npm run preview` after building to serve `dist/` locally.

## Documents
- REQUIREMENTS: scope and acceptance criteria
- ARCHITECTURE / TECH_STACK: boundaries and tooling
- DATABASE_DESIGN / SECURITY_DESIGN: data contracts and enforcement
- MESSAGING_DESIGN / COST_CONTROL: retention and quota controls
- UI_DESIGN / PWA_DESIGN: user experience and installation
- DEPLOYMENT / DEVELOPMENT_PLAN: delivery and test gates
- DECISIONS: assumptions and open decisions

Project name and branding are provisional.
