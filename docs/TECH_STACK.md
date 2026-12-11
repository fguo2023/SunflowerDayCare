# Technology stack
React, TypeScript strict, Vite, React Router, Tailwind CSS, vite-plugin-pwa, modular Firebase JS SDK, Firebase CLI, Auth emulator and Firestore emulator, Vitest, @firebase/rules-unit-testing, Playwright, ESLint, Prettier, GitHub Actions. Web Speech API or local sound for display. Node 24 LTS and Java 21 proposed; verify supported versions before locking. Use npm ci in CI and pin compatible dependencies. Typecheck separately from Vite bundling.

Suggested layout: src/app, config, features/{auth,parent,teacher,display,pickup,messaging}, components, hooks, types, utils; tests/{unit,security,e2e}; scripts; public/icons; firestore.rules; firestore.indexes.json; firebase.json. No Spring Boot, Kubernetes, Redis, SQL, SMS, or paid services.
