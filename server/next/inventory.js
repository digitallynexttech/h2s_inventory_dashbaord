import { FifoEngine, INITIAL_OPENING_STOCK } from '../services/fifoEngine.js';
import { BomEngine, INITIAL_BOM_VERSIONS } from '../services/bomEngine.js';
import { hasPermission } from '../services/permissions.js';
import { ManufacturingEngine } from '../services/manufacturingEngine.js';
import { SalesEngine } from '../services/salesEngine.js';
import { AnalyticsEngine } from '../services/analyticsEngine.js';
import { DateEngine } from '../services/dateEngine.js';
import { RequestError } from './errors.js';

function checkRecordMode(mode, id, exists, label) {
  if (!mode) return;
  if (!id) throw new RequestError(400, 'Enter a ' + label + '.');
  if (mode === 'create' && exists) throw new RequestError(409, 'That ' + label + ' already exists. Use a different identifier.');
  if (mode === 'edit' && !exists) throw new RequestError(404, 'This record no longer exists. Close the form and refresh the list.');
}

export class Inventory {
  constructor(state, record = () => {}) {
    this.auditService = { record };
    this.purchases = state.purchases ?? [];
    this.bomEngine = new BomEngine(state.bomVersions || INITIAL_BOM_VERSIONS);
    this.fifoEngine = new FifoEngine(INITIAL_OPENING_STOCK);
    this.manufacturingEngine = new ManufacturingEngine(state.batches ?? [], this.bomEngine, this.fifoEngine);
    this.salesEngine = new SalesEngine(state.salesOrders ?? [], { persistRestocks: false, restockedOrders: [] });
    this.analyticsEngine = new AnalyticsEngine(this.fifoEngine, this.salesEngine, this.manufacturingEngine, this.bomEngine);
    this.analyticsEngine.setCustomExpenses(state.expenses ?? []);
    this.recalculate();
  }

  recalculate() {
    this.fifoEngine.setData(this.purchases, this.manufacturingEngine.batches);
  }

  snapshot() {
    return {
      purchases: this.purchases,
      batches: this.manufacturingEngine.batches,
      salesOrders: this.salesEngine.orders,
      expenses: this.analyticsEngine.customExpenses,
      bomVersions: this.bomEngine.getVersions()
    };
  }

  // ================= DASHBOARD =================
  getDashboard(user, { startDate, endDate }) {
    if (hasPermission(user, 'finance.read')) {
      return this.getFinancialDashboard(user, startDate, endDate);
    } else {
      return this.analyticsEngine.getEmployeeDashboard();
    }
  }

  // ================= MANUFACTURING =================
  getManufacturing(user, filter = {}) {
    let list = [...this.manufacturingEngine.batches];
    if (filter.startDate || filter.endDate) {
      list = list.filter(b => DateEngine.isWithinRange(b.date, filter.startDate, filter.endDate));
    }
    if (filter.batchNo) {
      list = list.filter(b => b.batchNo.toLowerCase().includes(filter.batchNo.toLowerCase()));
    }

    return list.map(b => {
      const bom = this.bomEngine.getBomForDate(b.date);
      const variance = this.bomEngine.computeBatchVariance(b.date, b.qtyManufactured, b.consumedMap);
      const costInfo = hasPermission(user, 'finance.read') ? this.fifoEngine.getBatchCost(b.batchNo) : null;

      return {
        ...b,
        bomVersion: bom.name,
        variance,
        costInfo
      };
    });
  }

  saveBatch(user, batchData, reason = '', mode) {
    const id = typeof batchData.batchNo === 'string' ? batchData.batchNo.trim() : '';
    checkRecordMode(mode, id, this.manufacturingEngine.batches.some(batch => batch.batchNo === id), 'batch number');
    const saved = this.manufacturingEngine.saveBatch(batchData, (auditData) => {
      this.auditService.record({
        ...auditData,
        userId: user.id,
        userRole: user.role,
        reason
      });
    });

    this.recalculate();

    return saved;
  }

  deleteBatch(user, batchNo, reason = '') {
    const deleted = this.manufacturingEngine.deleteBatch(batchNo, (auditData) => {
      this.auditService.record({
        ...auditData,
        userId: user.id,
        userRole: user.role,
        reason
      });
    });
    this.recalculate();

    return deleted;
  }

  toggleBatchRestock(user, batchNo, reason = '') {
    const batch = this.manufacturingEngine.toggleBatchRestock(batchNo, (auditData) => {
      this.auditService.record({
        ...auditData,
        userId: user.id,
        userRole: user.role,
        reason
      });
    });
    this.recalculate();
    return batch;
  }

  // ================= SALES & DISPATCH =================
  getSales(user, filter = {}) {
    let list = [...this.salesEngine.orders];

    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(o => 
        String(o.orderId).toLowerCase().includes(q) ||
        String(o.customerName).toLowerCase().includes(q) ||
        String(o.orderNo).toLowerCase().includes(q)
      );
    }
    if (filter.channel) {
      list = list.filter(o => o.channel.toUpperCase() === filter.channel.toUpperCase());
    }
    if (filter.status) {
      list = list.filter(o => o.status.toUpperCase() === filter.status.toUpperCase());
    }
    if (filter.state) {
      list = list.filter(o => o.state.toUpperCase() === filter.state.toUpperCase());
    }
    if (filter.startDate || filter.endDate) {
      list = list.filter(o => DateEngine.isWithinRange(o.date, filter.startDate, filter.endDate));
    }

    return list;
  }

  saveSalesOrder(user, orderData, reason = '', mode) {
    const normalized = this.salesEngine.normalizeOrder(orderData, this.salesEngine.orders.length + 1);
    const existingIdx = this.salesEngine.orders.findIndex(o => o.orderId === normalized.orderId);
    checkRecordMode(mode, normalized.orderId, existingIdx >= 0, 'sales order ID');

    let prev = null;
    if (existingIdx >= 0) {
      prev = JSON.parse(JSON.stringify(this.salesEngine.orders[existingIdx]));
      this.salesEngine.orders[existingIdx] = normalized;
    } else {
      this.salesEngine.orders.unshift(normalized);
    }

    this.auditService.record({
      table: 'SALES AND DISPATCH',
      action: existingIdx >= 0 ? 'UPDATE' : 'CREATE',
      recordId: normalized.orderId,
      previousValues: prev,
      newValues: normalized,
      userId: user.id,
      userRole: user.role,
      reason
    });

    this.recalculate();

    return normalized;
  }

  deleteSalesOrder(user, orderId, reason = '') {
    const deleted = this.salesEngine.deleteOrder(orderId, (auditData) => {
      this.auditService.record({
        ...auditData,
        userId: user.id,
        userRole: user.role,
        reason
      });
    });
    this.recalculate();

    return deleted;
  }

  toggleReturnRestock(user, orderId, reason = '') {
    if (!hasPermission(user, 'sales.write')) {
      throw new Error('Permission required to toggle return restocking status');
    }
    const order = this.salesEngine.toggleReturnRestock(orderId, (auditData) => {
      this.auditService.record({
        ...auditData,
        userId: user.id,
        userRole: user.role,
        reason
      });
    });
    this.recalculate();
    return order;
  }

  approveReturn(user, orderId, reason = '') {
    if (!hasPermission(user, 'sales.write')) {
      throw new Error('Permission required to approve returned stock for restocking');
    }
    const order = this.salesEngine.approveReturnRestock(orderId, (auditData) => {
      this.auditService.record({
        ...auditData,
        userId: user.id,
        userRole: user.role,
        reason
      });
    });
    this.recalculate();
    return order;
  }

  // ================= RAW MATERIALS & FIFO =================
  getRawMaterials(user) {
    const balances = this.fifoEngine.getMaterialBalances();
    const result = Object.values(balances);

    // If employee, strip confidential pricing & valuation
    if (!hasPermission(user, 'finance.read')) {
      return result.map(m => {
        const { latestUnitPrice, valuation, activeLots, ...rest } = m;
        return rest;
      });
    }

    return result;
  }

  getPurchases(user) {
    if (!hasPermission(user, 'purchases.read')) {
      throw new Error('Restricted: Employee account cannot access purchase records');
    }
    return this.purchases;
  }

  savePurchase(user, purchaseData, reason = '', mode) {
    if (!hasPermission(user, 'purchases.write')) {
      throw new Error('Permission required to create or edit purchase orders');
    }
    const purchaseId = String(purchaseData.purchaseId || `PO-${String(this.purchases.length + 1).padStart(3, '0')}`).trim();
    const existingIdx = this.purchases.findIndex(p => p.purchaseId === purchaseId);
    const id = typeof purchaseData.purchaseId === 'string' ? purchaseData.purchaseId.trim() : '';
    checkRecordMode(mode, id, existingIdx >= 0, 'purchase order ID');
    
    const normalizedPurchase = {
      date: purchaseData.date || '2026-08-01',
      purchaseId,
      matId: purchaseData.matId || 'RM001',
      matName: purchaseData.matName || '',
      quantityPurchased: purchaseData.quantityPurchased || `${purchaseData.qty || 0}`,
      qty: parseFloat(purchaseData.qty || purchaseData.quantityPurchased) || 0,
      basePrice: parseFloat(purchaseData.basePrice) || 0,
      gstRate: purchaseData.gstRate || '18%',
      igst: parseFloat(purchaseData.igst) || 0,
      cgst: parseFloat(purchaseData.cgst) || 0,
      sgst: parseFloat(purchaseData.sgst) || 0,
      totalAmount: parseFloat(purchaseData.totalAmount) || (parseFloat(purchaseData.basePrice) * (parseFloat(purchaseData.qty) || 1) * 1.18),
      invoice: purchaseData.invoice || '-',
      status: purchaseData.status || 'RECIEVED'
    };

    let prev = null;
    if (existingIdx >= 0) {
      prev = JSON.parse(JSON.stringify(this.purchases[existingIdx]));
      this.purchases[existingIdx] = normalizedPurchase;
    } else {
      this.purchases.push(normalizedPurchase);
    }

    this.auditService.record({
      table: 'PURCHASES',
      action: existingIdx >= 0 ? 'UPDATE' : 'CREATE',
      recordId: purchaseId,
      previousValues: prev,
      newValues: normalizedPurchase,
      userId: user.id,
      userRole: user.role,
      reason
    });

    this.recalculate();

    return normalizedPurchase;
  }

  deletePurchase(user, purchaseId, reason = '') {
    if (!hasPermission(user, 'purchases.write')) {
      throw new Error('Permission required to delete purchase orders');
    }
    const idx = this.purchases.findIndex(p => p.purchaseId === purchaseId);
    if (idx < 0) {
      throw new Error(`Purchase ${purchaseId} not found`);
    }
    const deleted = this.purchases.splice(idx, 1)[0];

    this.auditService.record({
      table: 'PURCHASES',
      action: 'DELETE',
      recordId: purchaseId,
      previousValues: deleted,
      userId: user.id,
      userRole: user.role,
      reason
    });

    this.recalculate();

    return deleted;
  }

  // ================= BILL OF MATERIAL =================
  getBom(user) {
    const versions = this.bomEngine.getVersions();
    if (!hasPermission(user, 'finance.read')) {
      // Strip purchase prices for employee
      return versions.map(v => ({
        ...v,
        materials: v.materials.map(m => {
          const { stdPrice, ...rest } = m;
          return rest;
        })
      }));
    }
    return versions;
  }

  createBomVersion(user, bomData) {
    if (!hasPermission(user, 'bom.write')) {
      throw new Error('Permission required to modify the Bill of Material');
    }
    const standard = this.bomEngine.getVersions().at(-1);
    const startDate = DateEngine.parse(bomData.startDate).isoDate;
    const name = typeof bomData.name === 'string' ? bomData.name.trim() : '';
    if (!name || name.length > 100 || !startDate || startDate <= standard.startDate) {
      throw Object.assign(new Error('Enter a version name and an effective date after the current version.'), { status: 400 });
    }
    const quantities = new Map(Array.isArray(bomData.materials) ? bomData.materials.map(item => [item?.matId, item?.stdQty]) : []);
    if (quantities.size !== standard.materials.length || standard.materials.some(item => !Number.isFinite(quantities.get(item.matId)) || quantities.get(item.matId) < 0)) {
      throw Object.assign(new Error('Enter a non-negative standard quantity for every material.'), { status: 400 });
    }
    const materials = standard.materials.map(item => ({ ...item, stdQty: quantities.get(item.matId) }));
    const version = this.bomEngine.createVersion({ name, startDate, materials }, (auditData) => {
      this.auditService.record({
        ...auditData,
        userId: user.id,
        userRole: user.role
      });
    });
    return version;
  }

  // ================= BUSINESS ANALYTICS & EXPENSES =================
  getAnalytics(user, { startDate, endDate }) {
    if (!hasPermission(user, 'finance.read')) {
      throw new Error('Financial analytics permission is required');
    }
    return this.getFinancialDashboard(user, startDate, endDate);
  }

  getFinancialDashboard(user, startDate, endDate) {
    const result = this.analyticsEngine.getOwnerDashboard(startDate, endDate);
    if (!hasPermission(user, 'expenses.read')) delete result.financials.expensesList;
    return result;
  }

  getExpenses(user, filter = {}) {
    if (!hasPermission(user, 'expenses.read')) {
      throw new Error('Permission required to view operating expense records');
    }
    return this.analyticsEngine.getExpenses(filter);
  }

  saveExpense(user, expenseData, reason = '') {
    if (!hasPermission(user, 'expenses.write')) {
      throw new Error('Permission required to enter or edit operating expenses');
    }
    const isEdit = Boolean(expenseData.id && this.analyticsEngine.customExpenses.some(e => e.id === expenseData.id));
    const saved = this.analyticsEngine.addOrUpdateExpense(expenseData);

    this.auditService.record({
      table: 'EXPENSES',
      action: isEdit ? 'UPDATE' : 'CREATE',
      recordId: saved.id,
      newValues: saved,
      userId: user.id,
      userRole: user.role,
      reason: reason || (isEdit ? `Updated expense ${saved.id}` : `Created expense ${saved.id}`)
    });

    return saved;
  }

  deleteExpense(user, expenseId, reason = '') {
    if (!hasPermission(user, 'expenses.write')) {
      throw new Error('Permission required to delete operating expenses');
    }
    const deleted = this.analyticsEngine.deleteExpense(expenseId);

    this.auditService.record({
      table: 'EXPENSES',
      action: 'DELETE',
      recordId: expenseId,
      previousValues: deleted,
      userId: user.id,
      userRole: user.role,
      reason: reason || `Deleted expense ${expenseId}`
    });

    return deleted;
  }
}
