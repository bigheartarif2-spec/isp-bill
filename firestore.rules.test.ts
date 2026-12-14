// Phase 0 Security Test Specification for NetBill Pro Firestore Rules
// Verifies the "Dirty Dozen" adversarial payloads against firestore.rules.

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unverified admin email spoof', path: '/workspaces/ws_1', op: 'get', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Ghost field on customer create', path: '/workspaces/ws_1/customers/c1', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Oversized/invalid customer ID', path: '/workspaces/ws_1/customers/bad$id', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Orphaned workspace without owner member', path: '/workspaces/ws_2', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Owner self-approving pending workspace', path: '/workspaces/ws_2', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Staff escalating invite role to owner', path: '/workspaces/ws_1/members/staff1', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'User setting roleHint super_admin', path: '/users/u1', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Collector without edit_customer editing fullName', path: '/workspaces/ws_1/customers/c1', op: 'update', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Payment referencing non-existent customer', path: '/workspaces/ws_1/payments/p1', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Payment spoofing collectedByUid', path: '/workspaces/ws_1/payments/p1', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Client-forged createdAt timestamp', path: '/workspaces/ws_1/customers/c2', op: 'create', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Non-member listing workspace customers', path: '/workspaces/ws_1/customers', op: 'list', expected: 'PERMISSION_DENIED' },
] as const;
