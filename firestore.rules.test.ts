// Security Rules Verification Cases (Dirty Dozen Matrix)
// Run with Firebase Rules Emulator when testing locally.

export const DIRTY_DOZEN_CASES = [
  { name: 'cross_user_profile_read', path: '/users/userB', op: 'get', authUid: 'userA', expected: 'PERMISSION_DENIED' },
  { name: 'cross_user_order_list', path: '/users/userB/orders', op: 'list', authUid: 'userA', expected: 'PERMISSION_DENIED' },
  { name: 'identity_spoof_profile_create', path: '/users/userA', op: 'create', authUid: 'userA', payload: { uid: 'userB' }, expected: 'PERMISSION_DENIED' },
  { name: 'shadow_admin_field', path: '/users/userA', op: 'create', authUid: 'userA', payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: 'unverified_email_write', path: '/users/userA', op: 'create', authUid: 'userA', emailVerified: false, expected: 'PERMISSION_DENIED' },
  { name: 'client_forged_timestamp', path: '/users/userA/orders/ord1', op: 'create', authUid: 'userA', payload: { createdAt: '2020-01-01' }, expected: 'PERMISSION_DENIED' },
  { name: 'orphan_order_without_profile', path: '/users/userA/orders/ord1', op: 'create', authUid: 'userA', expected: 'PERMISSION_DENIED' },
  { name: 'order_tampering_after_payment', path: '/users/userA/orders/ord1', op: 'update', authUid: 'userA', payload: { totalInr: 1 }, expected: 'PERMISSION_DENIED' },
  { name: 'order_delete_denied', path: '/users/userA/orders/ord1', op: 'delete', authUid: 'userA', expected: 'PERMISSION_DENIED' },
  { name: 'negative_order_amount', path: '/users/userA/orders/ord1', op: 'create', authUid: 'userA', payload: { totalInr: -500 }, expected: 'PERMISSION_DENIED' },
  { name: 'invalid_pincode_order', path: '/users/userA/orders/ord1', op: 'create', authUid: 'userA', payload: { shippingPincode: 'ABC' }, expected: 'PERMISSION_DENIED' },
  { name: 'path_id_poisoning', path: '/users/userA/orders/bad$id;drop', op: 'create', authUid: 'userA', expected: 'PERMISSION_DENIED' },
] as const;
