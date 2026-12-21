# BRAKELESS Cloud Persistence Security Specification

## Status: Firestore & Firebase Auth Enabled (Eight Pillars Hardened)

Cloud persistence is enabled using Firebase Authentication (Google Sign-In) and Cloud Firestore, structured across seven collections defined in `firebase-blueprint.json`.

## Data Invariants

1. **Default-Deny Catch-All**: `firestore.rules` starts with `match /{document=**} { allow read, write: if false; }` so any undeclared path is strictly denied.
2. **Verified Identity & Admin Role Lookup**: Standard writes require `request.auth != null && request.auth.token.email_verified == true`. Admin access is checked via `/admins/{uid}` existence or the verified bootstrap admin email (`legresojoemarie11@gmail.com`). Users cannot self-assign admin roles unless they hold the verified bootstrap admin email or are already an admin.
3. **Owner-Only Private Saves (`/playerSaves/{userId}`)**: Players can only read, create, update, and delete their own save document (`request.auth.uid == userId`), with `ownerUid == request.auth.uid` enforced on creation and immutable `ownerUid` / `createdAt` on updates.
4. **Zero-PII Public Leaderboard (`/leaderboard/{userId}`)**: Public reads and list queries are strictly gated by `resource.data.isPublic == true` (or owner/admin), and schema checks forbid shadow fields or PII keys.
5. **Admin-Only Studio & Account Backups (`/devStudio/*`, `/devStudioItems/*`, `/devStudioChunks/*`, `/devStudioBackups/*`)**: Only verified admins may create, update, or delete Developer Studio documents, items, chunks, or account backups. `/devStudioBackups/*` (which contains player account backups) is strictly admin-only for both reads and writes.
6. **Relational Chunk Integrity**: `devStudioChunks/{chunkId}` requires `parentItemId` to reference an existing or atomically created `devStudioItems/{parentItemId}` record.
7. **Strict Validation Blueprints & Size Limits**: Every document write passes a standalone `isValid[Entity]()` helper enforcing `keys().hasAll(...)`, `keys().hasOnly(...)`, exact field types, array size bounds, string `.size()` bounds, regex-validated document IDs (`isValidId()`), and server-enforced `request.time` timestamps.
8. **Feedback Triage Isolation (`/feedback/{reportId}`)**: Verified players may create bug reports or suggestions with `ownerUid == request.auth.uid`, `status == 'open'`, and empty `devNote`. Reading or listing is restricted to the submitter or verified admins; status/devNote updates and deletions are strictly admin-only.

## The "Dirty Dozen" Adversarial Payloads

| # | Target Path | Attack Vector | Expected Outcome |
| --- | --- | --- | --- |
| 1 | `/admins/attackerUid` | Non-admin user attempts self-promotion `{ uid: "attackerUid", email: "attacker@example.com", role: "admin", ... }` | `PERMISSION_DENIED` |
| 2 | `/admins/attackerUid` | Unverified email token (`email_verified: false`) spoofing admin email | `PERMISSION_DENIED` |
| 3 | `/playerSaves/victimUid` | Authenticated user attempts to read or write another user's save | `PERMISSION_DENIED` |
| 4 | `/playerSaves/attackerUid` | Identity spoofing: `create` with `{ ownerUid: "victimUid", ... }` | `PERMISSION_DENIED` |
| 5 | `/playerSaves/attackerUid` | Shadow field injection: `create` or `update` adding `{ isAdmin: true }` | `PERMISSION_DENIED` |
| 6 | `/playerSaves/attackerUid` | Client timestamp forgery: `createdAt` set to past/future string instead of `request.time` | `PERMISSION_DENIED` |
| 7 | `/playerSaves/attackerUid` | Immutable field tampering: `update` altering `ownerUid` or `createdAt` | `PERMISSION_DENIED` |
| 8 | `/playerSaves/attacker_invalid$id` | Path ID poisoning with illegal characters or >128-char ID | `PERMISSION_DENIED` |
| 9 | `/leaderboard/attackerUid` | Value poisoning: `dsBestTimeSec` set to negative number or string, or `username` > 32 chars | `PERMISSION_DENIED` |
| 10 | `/leaderboard` | Unscoped `list` query attempting to read non-public (`isPublic == false`) entries | `PERMISSION_DENIED` |
| 11 | `/devStudioBackups/accounts` | Non-admin authenticated user attempts `get` or `create` on player account backups | `PERMISSION_DENIED` |
| 12 | `/devStudioChunks/orphanChunk` | Admin attempts to create chunk referencing nonexistent `parentItemId` without batch item | `PERMISSION_DENIED` |
| 13 | `/feedback/fb_spoof` | Player submits feedback with `status: "resolved"`, non-empty `devNote`, or spoofed `ownerUid` | `PERMISSION_DENIED` |
| 14 | `/feedback/fb_victim` | Non-admin player attempts to read, update, delete, or list another player's bug report | `PERMISSION_DENIED` |
