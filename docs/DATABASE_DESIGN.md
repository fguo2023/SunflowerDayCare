# Firestore data contracts
All IDs are opaque; timestamps are Firestore Timestamp values, not strings. Server timestamps validated against request.time where applicable. School timezone defaults to America/Los_Angeles; store UTC instants.

| Path | Fields |
|---|---|
| users/{uid} | schoolIds (operator-managed), displayName |
| schools/{sid} | name, timezone, active |
| schools/{sid}/members/{uid} | role: PARENT/TEACHER/DISPLAY/ADMIN, displayName, active |
| schools/{sid}/students/{studentId} | displayName, active |
| schools/{sid}/guardians/{studentId}/grants/{uid} | authorized, relationship |
| schools/{sid}/members/{uid}/studentRefs/{studentId} | operator-managed student reference for parent discovery; not authorization source |
| schools/{sid}/pickupRequests/{requestId} | studentId, guardianUid, status, arrivedAt, completedAt, completedBy, cancelledAt |
| schools/{sid}/activePickups/{studentId} | requestId, studentId, minimal display labels, arrivedAt |
| schools/{sid}/conversations/{cid} | participantIds (two immutable UIDs), createdAt, updatedAt; no message preview |
| schools/{sid}/conversations/{cid}/messages/{mid} | senderId, text, createdAt, expiresAt |
| schools/{sid}/conversations/{cid}/readStates/{uid} | lastReadAt |

## Atomic pickup invariant
Use a transaction to create immutable request ID and deterministic active lock keyed by studentId. Rules use getAfter/existsAfter and pre-state checks to require both documents to change together; prohibit standalone lock creation/deletion and mismatched request IDs. Completion/cancellation updates request and removes matching lock atomically. Display reads only active locks, not full history. Validate display labels against authorized source documents or omit labels until safely resolved. Parent reads own requests and authorized child records only; no unrestricted student list. A conflicting arrival should return a neutral already-active response without exposing another guardian's identity.

## Queries and indexes
Teacher/display: activePickups ordered by arrivedAt; parent: own pickupRequests filtered by guardianUid, ordered by arrivedAt; conversations: participantIds array-contains uid, ordered by updatedAt; messages: bounded recent time window, ordered by expiresAt with limit 30 and cursor pagination; cleanup: collection-group messages by expiresAt. Commit required indexes and test actual query/rules compatibility. Avoid message-body indexing if unnecessary. No child DOB, address, photo or medical data.
