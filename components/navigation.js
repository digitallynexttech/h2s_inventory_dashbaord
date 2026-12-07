import { hasPermission, isAdmin } from '../server/services/permissions.js';

export const modules = [
  { id: 'dashboard', name: 'Dashboard', title: 'Dashboard Overview', permission: 'dashboard.read', icon: 'dashboard' },
  { id: 'manufacturing', name: 'Manufacturing', title: 'Daily Manufacturing Batches', permission: 'manufacturing.read', icon: 'manufacturing' },
  { id: 'sales', name: 'Sales & Dispatch', title: 'Sales & Dispatch Activity', permission: 'sales.read', icon: 'sales' },
  { id: 'raw-materials', name: 'Raw Materials', title: 'Raw Material Inventory & Stock', permission: 'materials.read', icon: 'box' },
  { id: 'bom', name: 'Bill of Material', title: 'Bill of Material Versions', permission: 'bom.read', icon: 'file' },
  { id: 'orders', name: 'Orders Workbook', title: 'Orders Workbook', permission: 'workbook.read', icon: 'sheet' },
  { id: 'analytics', name: 'Financial Analytics', title: 'Financial Analytics & Profitability', permission: 'finance.read', icon: 'chart', group: 'management' },
  { id: 'purchases', name: 'Purchases', title: 'Purchase Orders & Lots', permission: 'purchases.read', icon: 'purchases', group: 'management' },
  { id: 'audit', name: 'Audit Trail', title: 'System Audit Trail', permission: 'admin', icon: 'audit', group: 'management' },
  { id: 'backups', name: 'Backups & Recovery', title: 'Backups & Disaster Recovery', permission: 'admin', icon: 'backups', group: 'management' },
  { id: 'members', name: 'Members & Permissions', title: 'Members & Permissions', permission: 'admin', icon: 'members', group: 'management' }
];

export function visibleModules(user) {
  return modules.filter(module => module.permission === 'admin' ? isAdmin(user) : hasPermission(user, module.permission));
}
