# Firestore Security Specification

## 1. Data Invariants
1. Every `/teams/{teamId}` document must have an `id` matching `{teamId}` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), an `ownerId` matching `request.auth.uid` on creation (immutable thereafter), valid stage enum (`Watch list | Negotiate | Contract | Portfolio | Exit`), bounded strings/arrays (including optional bounded `statusNote` map with `currentStatus`, `teamAction`, `followUpAction` <= 3000 chars each), and server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
2. Every `/moments/{momentId}` document must reference an existing parent `/teams/{teamId}` owned by the same user (or accessed by a verified admin), have immutable `id`, `ownerId`, `teamId`, and `createdAt`, and enforce server timestamps.
3. No unauthenticated or unverified (`email_verified == false`) reads or writes are permitted.
4. No client may create or modify `/admins/{userId}` documents; admin access is strictly limited to `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` or verified bootstrapped owner email `mamir.mabodi@gmail.com`.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated read/write**: `auth == null` attempting `get /teams/team_1` or `create /teams/team_1` -> `PERMISSION_DENIED`.
2. **Email Spoofing (`email_verified == false`)**: `auth.token.email == "mamir.mabodi@gmail.com"` with `email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-user Get/List**: Non-admin User B attempting `get /teams/user_a_team` or unconstrained `list /teams` -> `PERMISSION_DENIED`.
4. **Shadow/Ghost Field on Create**: Creating `/teams/t1` with extra `{ isAdmin: true }` -> rejected by `keys().hasOnly(...)` -> `PERMISSION_DENIED`.
5. **Shadow/Ghost Field on Update**: Updating `/teams/t1` with extra `{ ghostField: "x" }` -> rejected by `affectedKeys().hasOnly(...)` and `keys().hasOnly(...)` -> `PERMISSION_DENIED`.
6. **Owner Spoofing**: User B creating `/teams/t2` with `ownerId: "user_a"` -> rejected by `incoming().ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
7. **Owner / ID / createdAt Mutation**: Updating `ownerId`, `id`, or `createdAt` -> rejected by immutability guards -> `PERMISSION_DENIED`.
8. **Client-Forged Timestamp**: Sending client Date for `createdAt` or `updatedAt` instead of `request.time` -> rejected -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Creating `/teams/abc$bad` or 1.5KB ID string -> rejected by `isValidId` -> `PERMISSION_DENIED`.
10. **Value / Size Poisoning**: Updating `name` with a 5000-character string or non-list `capTable` -> rejected by `isValidTeamDoc` -> `PERMISSION_DENIED`.
11. **Orphaned Moment**: Creating `/moments/m1` pointing to nonexistent `teamId: "nonexistent"` -> rejected by `exists(...)` -> `PERMISSION_DENIED`.
12. **Self-Assigned Admin**: User attempting `create /admins/$(request.auth.uid)` -> rejected (`allow write: if false`) -> `PERMISSION_DENIED`.
