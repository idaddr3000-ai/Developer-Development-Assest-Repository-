# SceneBridge Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: User email addresses reside exclusively inside `/users/{userId}`, readable and writable only by `request.auth.uid == userId`. Shared docs (`profiles`, `members`, `scripts`, `comments`, `voicePeers`, `communityScripts`) never store email addresses.
2. **Master Gate Membership**: Every subcollection under `/projects/{projectId}` (`scripts`, `comments`, `voicePeers`, `voiceSignals`, `members`) verifies live membership via `exists(/databases/$(database)/documents/projects/$(projectId)/members/$(request.auth.uid))`.
3. **Invite-Verified Join**: A non-owner can create their own `/projects/{projectId}/members/{uid}` document only if `incoming().role == 'collaborator'` and `incoming().inviteCode == get(/databases/$(database)/documents/projects/$(projectId)).data.inviteCode`.
4. **No Open List Queries**: `/projects` and `/invites` forbid `allow list`. Users list only `/users/{uid}/projectRefs`, `/projects/{id}/*` (if member), `/projects/{id}/voiceSignals` (where `toUid == request.auth.uid`), and `/communityScripts` (where `isPublic == true`).
5. **Voice Signal Confidentiality**: WebRTC SDP offers/answers/ICE candidates can only be read or listed by their intended recipient (`toUid == request.auth.uid`) within the project.
6. **Atomic Likes**: Liking a community script requires the `likes/{uid}` document to exist after the batch when incrementing `likesCount` by 1.
7. **Temporal & Schema Integrity**: Every create/update validates strict key allowlists (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly` on update), type checks, size bounds, and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Attack Payloads
1. **PII Snooping (`GET /users/victim`)**: Non-owner authenticated user tries to read another user's email document. Expected: `PERMISSION_DENIED`.
2. **Role Self-Escalation (`CREATE /projects/p1/members/attacker`)**: Attacker joins with `role: 'owner'` using a collaborator invite code. Expected: `PERMISSION_DENIED`.
3. **Bad Invite Join (`CREATE /projects/p1/members/attacker`)**: Attacker attempts to join with `inviteCode: 'WRONG999'`. Expected: `PERMISSION_DENIED`.
4. **Cross-Room Script Read (`LIST /projects/secret/scripts`)**: Non-member tries to list scripts from a friend's private project. Expected: `PERMISSION_DENIED`.
5. **ID Poisoning (`CREATE /projects/aaaa...200chars`)**: Attacker injects a >128 char or symbol-laden ID. Expected: `PERMISSION_DENIED`.
6. **Shadow Field Injection (`UPDATE /projects/p1/scripts/s1`)**: Member adds `isAdmin: true` or `verified: true` to a script update. Expected: `PERMISSION_DENIED`.
7. **Author Spoofing (`CREATE /projects/p1/scripts/s2`)**: Member writes `authorId: 'otherUserUid'`. Expected: `PERMISSION_DENIED`.
8. **Voice Signal Eavesdrop (`LIST /projects/p1/voiceSignals`)**: Member queries signals where `toUid != request.auth.uid`. Expected: `PERMISSION_DENIED`.
9. **Impersonated Voice Mute (`UPDATE /projects/p1/voicePeers/friend`)**: Member tries to modify another user's voice peer document. Expected: `PERMISSION_DENIED`.
10. **Forged Timestamp (`CREATE /communityScripts/c1`)**: User supplies a hardcoded past client timestamp instead of `request.time`. Expected: `PERMISSION_DENIED`.
11. **Value Poisoning (`UPDATE /communityScripts/c1`)**: Author sets `likesCount: 999999` or `title: 12345`. Expected: `PERMISSION_DENIED`.
12. **Unverified Write (`CREATE /communityScripts/c2`)**: Attacker with `email_verified: false` attempts to publish code. Expected: `PERMISSION_DENIED`.

## 3. Red Team Audit Checklist
- Master Gate enforced on all project subcollections.
- `isValid[Entity]` called first on every `create` and `update`.
- Zero `incoming()` calls in `read` or `delete`.
- All strings have explicit `.size()` caps.
- `allow list` never trusts client filters alone.
- `email_verified == true` enforced on all writes.
