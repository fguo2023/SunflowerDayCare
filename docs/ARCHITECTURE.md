# Architecture v1.1
```mermaid
flowchart TD
 P[Parent PWA] --> SDK[Firebase JS SDK]
 T[Teacher browser/PWA] --> SDK
 D[Staff display browser] --> SDK
 H[Firebase Hosting HTTPS] --> P & T & D
 SDK --> A[Firebase Auth]
 SDK --> F[Firestore + Security Rules]
 G[Scheduled GitHub Actions cleanup] --> F
```
Hosting serves static assets; browsers execute React. Auth issues identity tokens; Firestore rules enforce authorization on every client operation. onSnapshot provides live updates while the app is connected; no custom WebSocket or REST server. Cleanup uses a separately authorized trusted job; privileged IAM access bypasses rules and must be reviewed.

## Boundaries
Feature modules: auth, parent, teacher, display, pickup, messaging, admin (later). Shared typed models, Firebase config, route guards, connection status, speech and time utilities. Keep Firebase calls in service modules, listeners in hooks with unsubscribe on unmount and tenant changes. Separate demo fixtures from production adapters. Use school-scoped paths and active membership checks; a single Firebase project does not itself provide tenant isolation.

## Pickup flow
Guardian submits transaction -> rules validate grant and unique active lock -> Firestore commits -> teacher/display listeners update -> staff verify identity -> atomic completion and lock release -> guardian sees status. Cancellation follows same atomic release pattern. IDLE is UI-only; ARRIVED -> COMPLETED or CANCELLED. No terminal-state reversal. Never use local optimistic snapshots as delivery confirmation. On timeout show unknown outcome and reconcile by reading server state before retrying.

## Environments
Local emulator (synthetic data) and approved production Spark project. No paid staging. Future Capacitor/native distribution is optional, not a current dependency.
