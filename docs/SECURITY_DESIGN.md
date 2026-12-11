# Security and privacy
Default deny all unmatched paths. Auth alone is insufficient: check active school and active membership on every protected operation. Roles and grants are trusted-operator managed, never client self-editable. Parent discovery uses own studentRefs and direct student gets checked against grants. Staff access scoped to school; display account can only read minimal active queue. Admin portal deferred; initially use restricted console operators with MFA and no shared credentials.

| Operation | Parent | Teacher | Display | Admin |
|---|---|---|---|---|
| Read own authorized child | yes | school scope | no | school scope |
| Create arrival | own authorized child | no | no | no |
| Cancel arrival | own request | no | no | policy TBD |
| Complete arrival | no | yes | no | yes |
| Read active queue | no broad list | yes | minimal only | yes |
| Chat | permitted participant | permitted participant | no | permitted participant only |
| Manage membership/grants | no | no | no | trusted operator initially |

Rules must enforce field allowlists, types, lengths, immutable IDs, server timestamps, state transitions and atomic lock invariants. Deny arbitrary list queries; Firestore rules are not filters. Test query shapes and access-call limits. No global admin read of private chat by default; privileged cloud operators technically retain access, disclose appropriately. No end-to-end encryption claim.

Threat tests: unauthenticated access, cross-tenant reads/writes, inactive account, revoked guardian, spoofed sender, role escalation, forged timestamps, duplicate pickup, standalone lock mutation, unauthorized conversation, expired messages, display write, malformed payload. Render text as text (no HTML injection). Avoid logging names/messages/tokens. No durable private cache; clear state on logout and tenant switch. Shared display is physically staff-only, auto-lock policy agreed with school. Use verified email and trusted enrollment; public Auth signup may still create unprivileged identities, so membership is the actual gate. Review abuse/quota exhaustion risk on Spark; no guarantee against denial of service.

Release requires school consent, privacy notice, access revocation process, incident response, retention approval and manual identity verification. Never use chat for emergencies or mandatory records.
