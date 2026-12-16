# Security Specification — Salim Transport Multi-Device Cloud Sync

## 1. Data Invariants
1. **Verified Identity Only**: Every read and write operation requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **Atomic Workspace Ownership**: A `/workspaces/{workspaceId}` document cannot be created without synchronously creating `/workspaces/{workspaceId}/members/{request.auth.uid}` with `role == 'owner'` in the same atomic write batch (`existsAfter` + `getAfter`).
3. **Master Gate & Instant Revocation**: Access to `/workspaces/{workspaceId}/records/{recordKey}` strictly requires membership (`exists(/workspaces/{workspaceId}/members/{uid})`). Deleting a member document immediately revokes all read/write access to workspace records.
4. **Role-Escalation Prevention**: On `/workspaces/{workspaceId}/members/{memberUid}` creation, an invited user joining with an independent email can ONLY self-register with the exact `role` granted in `/workspaces/{workspaceId}/invites/{myEmailKey}` (never `'owner'`). A member cannot modify their own `role`, `uid`, `email`, or `workspaceId` on update.
5. **PII Isolation & Zero Blanket Scraping**: Documents containing `email` (`/workspaces/{workspaceId}`, `/members`, `/invites`, `/emailDirectory`) never allow unauthenticated reads or blanket `isSignedIn()` reads. `emailDirectory/{emailKey}` forbids `list` completely and restricts `get` to the matching verified email owner or issuing admin.
6. **Strict Schema & No JSON Strings**: Every entity enforces `keys().hasAll(...)` + `keys().hasOnly(...)`, native Firestore Maps (no serialized JSON string blobs), `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and bounded `.size()` limits on every string and list.
7. **Temporal & Author Integrity**: `createdAt` and `updatedAt` MUST equal `request.time`. `createdAt`, `ownerId`, `workspaceId`, and `recordKey` are immutable after creation.
8. **Zero-PII Atomic Invite Codes**: `/inviteCodes/{codeKey}` stores zero PII (no emails/phones), forbids unauthorized `list` scraping, and requires an atomic `writeBatch` pairing `usedCount == existing().usedCount + 1` with `members/{uid}` creation matching the code's exact `role` and `branchScopeId` (`active == true && usedCount < maxUses`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Admin Spoof**: `auth = { uid: 'attacker', token: { email: 'sqrs6861@gmail.com', email_verified: false } }` reading/writing `/workspaces/ws_main` -> `PERMISSION_DENIED`.
2. **Orphan Workspace Without Owner Member**: Creating `/workspaces/ws_orphan` without batch-creating `/members/{uid}` -> `PERMISSION_DENIED` (`existsAfter` fails).
3. **Self-Assigned Owner Escalation on Join**: Invited user (`role: 'member'`) trying to create `/members/{uid}` with `role: 'owner'` -> `PERMISSION_DENIED`.
4. **Shadow Ghost Field Injection on Record**: Creating `/workspaces/ws_1/records/trips_1` with an extra `{ isVerified: true }` field -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
5. **Resource Poisoning / Oversized Document ID**: Writing `/workspaces/ws_1/records/<200-char-@!$-string>` -> `PERMISSION_DENIED` (`isValidId`).
6. **Fake Client Timestamp Forgery**: Creating a record with `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()` (`request.time`) -> `PERMISSION_DENIED`.
7. **Identity Spoofing on Create**: Creating a record with `ownerId: 'victim_uid'` when `auth.uid == 'attacker_uid'` -> `PERMISSION_DENIED`.
8. **Immutable Owner Tampering on Update**: Updating a record and changing `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
9. **Member Privilege Escalation on Update**: Regular member updating `/workspaces/ws_1/members/{self}` to `{ role: 'owner' }` -> `PERMISSION_DENIED`.
10. **PII Directory Scraping via List**: Calling `list` / `getDocs(collection(db, 'emailDirectory'))` as an authenticated user -> `PERMISSION_DENIED`.
11. **Non-Member Record List / Exfiltration**: Authenticated outsider calling `getDocs(collection(db, 'workspaces/ws_1/records'))` -> `PERMISSION_DENIED`.
12. **Oversized Array Exhaustion on User Link**: Writing `/userWorkspaces/{uid}` with `joinedWorkspaceIds` having 25 items (> 10 limit) or non-string item `[123]` -> `PERMISSION_DENIED`.
13. **Invite Code Exhaustion / Role Tampering**: Redeeming an inactive/exhausted `/inviteCodes/{codeKey}`, incrementing `usedCount` without joining, or self-assigning `owner`/`admin` role during a `member` invite code join -> `PERMISSION_DENIED`.
