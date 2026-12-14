# Security Specification & Payload-First TDD (`NetBill Pro`)

## 1. Data Invariants
1. **Tenant Isolation**: Every customer, package, payment, member, and private settings doc lives inside `/workspaces/{workspaceId}` and verifies that the parent `/workspaces/{workspaceId}` exists and has `approvalStatus == 'approved'` (unless accessed by Super Admin `bigheart.arif2@gmail.com` with `email_verified == true`).
2. **Atomic Workspace Owner Creation**: A `/workspaces/{workspaceId}` document cannot be created without atomically creating `/workspaces/{workspaceId}/members/{request.auth.uid}` (`existsAfter`).
3. **Verified Identity & Zero Self-Escalation**:
   - Every write requires `request.auth != null && request.auth.token.email_verified == true`.
   - Regular users creating `/users/{uid}` cannot set `roleHint: 'super_admin'` unless `isSuperAdmin()`.
   - Staff accepting a `/staffInvites/{inviteId}` can only create `/workspaces/{wsId}/members/{request.auth.uid}` if the invite exists, matches their verified email, is `approved`, and the created `role` and `permissions` match the invite verbatim.
4. **Tiered Collector vs Editor Permissions**:
   - Staff with `collect_bill: true` and `edit_customer: false` can ONLY update `['balance', 'expiryDate', 'status', 'updatedAt']` on `/customers/{customerId}`, and can create `/payments/{paymentId}` referencing an existing customer (`exists(...)`) with `collectedByUid == request.auth.uid`.
   - Staff cannot view or modify `/workspaces/{wsId}/private/settings` (SMS API Key).
5. **Temporal Integrity & Immortality**: `createdAt` and `updatedAt` must equal `request.time`; `createdAt`, `ownerUid`, `customerId`, and `collectedByUid` are immutable after creation.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unverified Admin Email Spoof**: Token with `email: "bigheart.arif2@gmail.com"` and `email_verified: false` reading `/appConfig/global` or `/workspaces/ws_1`.
2. **Shadow Field Injection on Customer Create**: Creating `/workspaces/ws_1/customers/c1` with extra ghost field `{ isVerified: true }`.
3. **ID Poisoning**: Creating `/workspaces/ws_1/customers/${"a".repeat(200)}` or `/workspaces/ws_1/customers/bad$id`.
4. **Orphaned Workspace Create**: Creating `/workspaces/ws_1` without batching `/workspaces/ws_1/members/{uid}`.
5. **Self-Approved Pending Workspace**: Owner trying to change `/workspaces/ws_1` `approvalStatus` from `'pending'` to `'approved'`.
6. **Self-Escalation on Staff Member Accept**: Staff creating `/workspaces/ws_1/members/{uid}` with `role: 'owner'` when invite has `role: 'staff'`.
7. **Privilege Escalation on User Profile**: Non-super-admin writing `/users/{uid}` with `roleHint: 'super_admin'`.
8. **Collector Editing Customer Name**: Staff with `collect_bill: true, edit_customer: false` updating `fullName` on `/workspaces/ws_1/customers/c1`.
9. **Orphaned Payment Record**: Creating `/workspaces/ws_1/payments/p1` with `customerId: "non_existent_customer"`.
10. **Forged Collector UID on Payment**: Creating `/workspaces/ws_1/payments/p1` with `collectedByUid: "someone_else"`.
11. **Fake Client Timestamp**: Creating a customer with `createdAt: Timestamp.fromMillis(1000)` instead of `serverTimestamp()`.
12. **Blanket List Query Scraping**: Non-member querying `/workspaces/ws_1/customers` or `/staffInvites` without verified email match.
