// Kebijakan field per role — satu sumber kebenaran untuk sanitasi order (Paket T).
export const MANAGER_ROLES = ['admin', 'owner', 'super_admin'];

export const FINANCE_FIELDS = [
  'subtotal', 'discount', 'tax_percent', 'tax_amount', 'total', 'paid', 'remaining', 'payment_status',
];

export const PUBLIC_TOKEN_FIELDS = [
  'approval_token', 'customer_token', 'nota_token', 'verify_token',
];

export const CUSTOMER_CONTACT_FIELDS = [
  'customer_phone', 'customer_email', 'customer_address', 'customer_category',
];

export const FINANCE_RELATED_FIELDS = ['payments', 'qrcodes', 'links', 'can_download_nota'];

export const ITEM_FINANCE_FIELDS = ['unit_price', 'finishing_cost', 'subtotal'];

export function isManagerRole(role) {
  return MANAGER_ROLES.includes(role);
}

// Mutasi aman untuk daftar order (listOrders/pickup): hapus finance, token publik & kontak.
export function stripOrderForRole(order) {
  if (!order) return order;
  for (const field of [...FINANCE_FIELDS, ...PUBLIC_TOKEN_FIELDS, ...CUSTOMER_CONTACT_FIELDS, ...FINANCE_RELATED_FIELDS]) {
    delete order[field];
  }
  return order;
}

// Sanitasi penuh order detail/antrean sesuai role. Manager menerima data lengkap.
export function sanitizeOrderForRole(order, role) {
  if (!order) return null;
  if (isManagerRole(role)) return order;
  const clean = { ...order };
  for (const field of [
    ...FINANCE_FIELDS,
    ...PUBLIC_TOKEN_FIELDS,
    ...CUSTOMER_CONTACT_FIELDS,
    ...FINANCE_RELATED_FIELDS,
  ]) {
    delete clean[field];
  }
  clean.items = (order.items || []).map((item) => {
    const copy = { ...item };
    for (const field of ITEM_FINANCE_FIELDS) delete copy[field];
    return copy;
  });
  if (role === 'operator_cetak') {
    delete clean.revisions;
    delete clean.design_brief;
    clean.timeline = (order.timeline || []).filter((event) => event.stage === 'cetak');
  }
  if (role === 'finishing') {
    delete clean.revisions;
    delete clean.design_brief;
    delete clean.attachments;
    clean.timeline = (order.timeline || []).filter((event) => event.stage === 'finishing');
  }
  return clean;
}

// Daftar field terlarang untuk role non-manager (dipakai uji kontrak/audit).
export function forbiddenFieldsForRole(role) {
  if (isManagerRole(role)) return [];
  return [
    ...FINANCE_FIELDS, ...PUBLIC_TOKEN_FIELDS, ...CUSTOMER_CONTACT_FIELDS, ...FINANCE_RELATED_FIELDS,
  ];
}
