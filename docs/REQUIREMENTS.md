# Requirements
## Context and scope
Sunflower Daycare currently serves 12 children; design for 30 children across one or two locations and approximately 100 users. English UI initially. Installable web app via QR code on iOS/Android; browser on staff tablets, PCs and compatible smart displays. No app-store distribution in v1. Target $0 incremental cloud cost using existing hardware.

## Functional requirements
| ID | Requirement | Acceptance |
|---|---|---|
| R1 | Invite-only access | Authenticated users without active school membership see no school data |
| R2 | Guardian pickup | Authorized guardian selects own child and taps I'm here; server confirms before success |
| R3 | Duplicate prevention | Concurrent arrivals for same child produce at most one active request |
| R4 | Teacher queue | Active arrivals appear live, ordered by arrival time; staff complete after identity verification |
| R5 | Cancellation | Requesting guardian can cancel an active request; terminal states cannot be changed |
| R6 | Display | Staff-only read-only queue; minimal child/guardian label; sound opt-in; stale/offline warning |
| R7 | Messaging | Private one-to-one text chat among permitted same-school accounts; seven-day history |
| R8 | Administration | Initially trusted operator provisions accounts, memberships and guardian grants; later admin portal |
| R9 | PWA | QR onboarding, home-screen installation, update handling, responsive layout |
| R10 | Resilience | No false success on disconnect; manual pickup fallback always available |

## Nonfunctional requirements
Target live update under 2 seconds on normal network (measure, not SLA). Accessibility: keyboard, visible focus, readable contrast, screen-reader labels and status announcements. No GPS, SMS, attachments, public profiles, group chat, background push or native app in MVP. Pickup history retention is separate and requires school approval. No real student data until security and privacy release gates pass.
