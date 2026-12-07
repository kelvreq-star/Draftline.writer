# Security Specification & Threat Model

## 1. Data Invariants
1. **Strict Personal Ownership**: Every personal document (`/users/{userId}`, `/projects/{projectId}`, `/sessions/{sessionId}`, `/documents/{documentId}`, `/documents/{documentId}/backups/{backupId}`, `/resources/{resourceId}`, `/ethnographies/{ethnographyId}`) belongs strictly to a single authenticated and email-verified user (`request.auth.uid`).
2. **Master Gate Team RBAC**: Every team subcollection (`/teams/{teamId}/members`, `/teams/{teamId}/documents`, `/teams/{teamId}/documents/{docId}/comments`, `/teams/{teamId}/resources`) derives access synchronously from `/teams/{teamId}/members/$(request.auth.uid)`. Revoking a member immediately revokes all team access.
3. **Prevent Self-Assigned Roles**:
   - Creating a member with `role == 'owner'` requires `getAfter(/teams/$(teamId)).data.ownerId == request.auth.uid`.
   - Joining via invite code strictly enforces that the invite exists in `/teamInvites/{inviteCode}`, matches `teamId`, and sets `role` equal to `invite.defaultRole` (`editor` or `reviewer`, never `owner`).
   - Only the team `owner` can modify another member's `role` or remove members.
4. **Tiered Identity Logic on Team Content**:
   - `owner` and `editor` can create and edit `/teams/{teamId}/documents` and `/teams/{teamId}/resources`.
   - `reviewer` has read-only access to team manuscripts and resources, and can post comments under `/teams/{teamId}/documents/{docId}/comments`.
5. **PII Isolation**: Team members, team documents, comments, and invites never store `email`, `phone`, or private PII—only `uid` and `displayName`.
6. **Relational & Atomicity Guarantees**:
   - Creating `/users/{userId}/teamMemberships/{teamId}` requires `existsAfter(/teams/$(teamId)/members/$(userId))` in the same batch.
   - Creating `/teamInvites/{inviteCode}` requires `getAfter(/teams/$(teamId)).data.ownerId == request.auth.uid` or existing team ownership.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Personal Create**: Creating `/projects/p1` with `ownerId: "victim_uid"`. -> `PERMISSION_DENIED`.
2. **Shadow Field Injection**: Creating `/teams/t1` or `/users/u1` with extra fields (`isAdmin: true`, `plan: "enterprise"`). -> `PERMISSION_DENIED`.
3. **Client Timestamp Forgery**: Creating a team document or comment with forged `createdAt` != `request.time`. -> `PERMISSION_DENIED`.
4. **Self-Assigned Owner Escalation on Join**: Joining `/teams/t1/members/attacker` with `role: "owner"` via an editor invite code. -> `PERMISSION_DENIED`.
5. **Unverified Email Bypass**: Attempting any write with `email_verified == false`. -> `PERMISSION_DENIED`.
6. **Cross-User PII Read**: Reading `/users/otherUser`. -> `PERMISSION_DENIED`.
7. **Unscoped Team or Invite Scraping**: Calling `list` on `/teams` or `/teamInvites`. -> `PERMISSION_DENIED`.
8. **Reviewer Write Bypass**: A `reviewer` attempting to update `/teams/t1/documents/d1` content. -> `PERMISSION_DENIED`.
9. **Non-Member Subcollection Probe**: Non-member attempting `get` or `list` on `/teams/t1/documents` or `/teams/t1/comments`. -> `PERMISSION_DENIED`.
10. **Backup Tampering**: Calling `update` on `/documents/d1/backups/b1`. -> `PERMISSION_DENIED`.
11. **Terminal State Mutation**: Updating a `WritingProject` with `existing().status == 'completed'`. -> `PERMISSION_DENIED`.
12. **Fake Membership Index**: Creating `/users/attacker/teamMemberships/victimTeam` without an atomic `/teams/victimTeam/members/attacker` record. -> `PERMISSION_DENIED`.
