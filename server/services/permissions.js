export const permissions = [
  { id: 'dashboard.read', label: 'Operations dashboard' },
  { id: 'manufacturing.read', label: 'View manufacturing batches' },
  { id: 'manufacturing.write', label: 'Manage manufacturing batches and restocks' },
  { id: 'sales.read', label: 'View sales and dispatch records' },
  { id: 'sales.write', label: 'Manage sales, dispatch, and returns' },
  { id: 'materials.read', label: 'View raw material stock' },
  { id: 'bom.read', label: 'View bills of material' },
  { id: 'bom.write', label: 'Create bill of material versions' },
  { id: 'purchases.read', label: 'View purchases and supplier pricing' },
  { id: 'purchases.write', label: 'Manage purchases' },
  { id: 'finance.read', label: 'View financial analytics and inventory costs' },
  { id: 'expenses.read', label: 'View operating expenses' },
  { id: 'expenses.write', label: 'Manage operating expenses' },
  { id: 'workbook.read', label: 'View the imported workbook and its customer data' }
];

const knownPermissions = new Set(permissions.map(({ id }) => id));

export function normalizePermissions(requested) {
  if (!Array.isArray(requested) || requested.some(id => !knownPermissions.has(id))) {
    throw Object.assign(new Error('Choose permissions from the available list.'), { status: 400 });
  }
  const granted = new Set(requested);
  for (const id of granted) {
    if (id.endsWith('.write')) granted.add(id.replace(/\.write$/, '.read'));
  }
  if (granted.has('expenses.read')) granted.add('finance.read');
  return [...granted].sort();
}

export function isAdmin(user) {
  return user?.role === 'admin';
}

export function hasPermission(user, permission) {
  return isAdmin(user) || user?.permissions?.includes(permission) === true;
}

export function requirePermission(permission) {
  return (req, res, next) => {
    if (!hasPermission(req.user, permission)) return res.status(403).json({ error: 'You do not have permission for this action.' });
    next();
  };
}
