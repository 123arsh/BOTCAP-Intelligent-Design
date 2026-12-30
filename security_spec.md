# BOTCAP Firestore Security Specification

## 1. Data Invariants
1. A user profile at `/users/{userId}` can only be read, created, or updated by the verified owning user (`request.auth.uid == userId`).
2. `uid` and `createdAt` on `/users/{userId}` are immutable after creation.
3. No client may read or list another user's profile or orders (strict PII isolation).
4. An order at `/users/{userId}/orders/{orderId}` can only be created when the parent user profile exists (`exists(/databases/$(database)/documents/users/$(userId))`) and `ownerId == request.auth.uid == userId`.
5. Orders are immutable after creation (`allow update, delete: if false`).
6. Every document ID must pass `isValidId()` (`<= 128` chars, `^[a-zA-Z0-9_-]+$`).
7. All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
8. Strict `hasAll` + `hasOnly` key checks prevent shadow fields or privilege flags (`role`, `isAdmin`).

## 2. Dirty Dozen Attack Payloads (All Expected: PERMISSION_DENIED)
1. **Cross-user profile read**: User A calls `get('/users/userB')`.
2. **Cross-user order list**: User A calls `list('/users/userB/orders')`.
3. **Identity spoofing on profile create**: User A creates `/users/userA` with `{ uid: 'userB' }`.
4. **Shadow privilege field**: User A creates `/users/userA` with `{ isAdmin: true }`.
5. **Unverified email write**: User A with `email_verified: false` writes `/users/userA`.
6. **Client-forged timestamp**: User A creates order with `createdAt: new Date('2020-01-01')`.
7. **Orphan order without profile**: User A creates `/users/userA/orders/ord1` before creating `/users/userA`.
8. **Order tampering after payment**: User A attempts `updateDoc` on `/users/userA/orders/ord1` to set `totalInr: 1`.
9. **Order deletion**: User A attempts `deleteDoc` on `/users/userA/orders/ord1`.
10. **Negative / zero order amount**: User A creates order with `totalInr: -500`.
11. **Invalid pincode / oversized summary**: User A creates order with `shippingPincode: 'ABC'` or 500-char `itemsSummary`.
12. **Path ID poisoning**: User A writes `/users/userA/orders/bad$id;drop` or 200-character ID.
