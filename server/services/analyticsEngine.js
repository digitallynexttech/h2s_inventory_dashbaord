/**
 * Hard2Soft Business & Financial Analytics Engine
 * 
 * Computes recognized revenue excluding GST, FIFO-based COGS,
 * inventory valuations (RM + FG), operating expenses, net profit,
 * and role-separated metrics (Owner vs Employee).
 */

import { DateEngine } from './dateEngine.js';

export const OPENING_FINISHED_GOODS_STOCK = 59; // as of 31.07.2026

export class AnalyticsEngine {
  constructor(fifoEngine, salesEngine, manufacturingEngine, bomEngine) {
    this.fifoEngine = fifoEngine;
    this.salesEngine = salesEngine;
    this.manufacturingEngine = manufacturingEngine;
    this.bomEngine = bomEngine;
    this.customExpenses = [];
  }

  setCustomExpenses(expenses) {
    this.customExpenses = expenses || [];
  }

  addOrUpdateExpense(expenseData) {
    const id = expenseData.id || `EXP-${Date.now()}`;
    const normalized = {
      id,
      date: expenseData.date || new Date().toISOString().split('T')[0],
      category: (expenseData.category || 'MISCELLANEOUS').trim().toUpperCase(),
      description: (expenseData.description || '').trim(),
      amount: Math.round((parseFloat(expenseData.amount) || 0) * 100) / 100,
      paymentMode: (expenseData.paymentMode || 'UPI').trim().toUpperCase(),
      invoiceRef: (expenseData.invoiceRef || '-').trim(),
      remarks: (expenseData.remarks || '').trim(),
      updatedAt: new Date().toISOString()
    };

    const existingIdx = this.customExpenses.findIndex(e => e.id === id);
    if (existingIdx >= 0) {
      this.customExpenses[existingIdx] = { ...this.customExpenses[existingIdx], ...normalized };
    } else {
      normalized.createdAt = new Date().toISOString();
      this.customExpenses.unshift(normalized);
    }
    return normalized;
  }

  deleteExpense(expenseId) {
    const idx = this.customExpenses.findIndex(e => e.id === expenseId);
    if (idx < 0) {
      throw new Error(`Expense ${expenseId} not found`);
    }
    return this.customExpenses.splice(idx, 1)[0];
  }

  getExpenses(filter = {}) {
    let list = [...this.customExpenses];
    if (filter.startDate || filter.endDate) {
      list = list.filter(e => DateEngine.isWithinRange(e.date, filter.startDate, filter.endDate));
    }
    if (filter.category) {
      list = list.filter(e => e.category === filter.category.toUpperCase());
    }
    return list;
  }

  /**
   * Calculate Finished Goods Inventory position
   */
  getFinishedGoodsStock() {
    const totalManufactured = this.manufacturingEngine.getTotalProductionUnits();
    const returnBatchesRestocked = this.manufacturingEngine.getReturnBatchRestockedUnits ? this.manufacturingEngine.getReturnBatchRestockedUnits() : 0;
    const movements = this.salesEngine.getFinishedGoodsMovements();

    // Facility Physical Stock Formula:
    // Opening (59) + Regular Manufactured (226) + July Return Batch Repackaged (13) - Gross Dispatched (138) + Customer Returns Restocked (10) = 170 units!
    const sellableStock = OPENING_FINISHED_GOODS_STOCK 
      + totalManufactured 
      + returnBatchesRestocked
      - movements.totalDispatchedDeduction 
      + movements.approvedReturnsRestocked;

    // Calculate average manufacturing cost per unit
    let totalProducedUnits = 0;
    let totalProdCost = 0;

    for (const batch of this.manufacturingEngine.batches) {
      if (!batch.isReturnBatch) {
        const cost = this.fifoEngine.getBatchCost(batch.batchNo);
        if (cost && cost.totalMaterialCost > 0) {
          totalProdCost += cost.totalMaterialCost;
          totalProducedUnits += batch.qtyManufactured;
        }
      }
    }

    // Default to BOM standard cost if no manufacturing batches
    const stdBomCost = this.bomEngine.calculateStandardUnitCost('BOM-V1').totalStandardCost;
    const avgUnitCost = totalProducedUnits > 0 
      ? Math.round((totalProdCost / totalProducedUnits) * 100) / 100 
      : stdBomCost;

    const fgValuation = Math.round(sellableStock * avgUnitCost * 100) / 100;

    return {
      openingStock: OPENING_FINISHED_GOODS_STOCK,
      totalManufacturedUnits: totalManufactured,
      regularManufacturedUnits: totalManufactured,
      returnBatchesRestockedUnits: returnBatchesRestocked,
      totalInwardUnits: OPENING_FINISHED_GOODS_STOCK + totalManufactured + returnBatchesRestocked,
      totalDispatchedUnits: movements.totalDispatchedDeduction,
      paidDispatchedUnits: movements.paidSalesDispatched,
      warrantyDispatchedUnits: movements.warrantyDispatched,
      quarantinedReturnsUnits: movements.quarantinedReturns,
      approvedReturnsRestocked: movements.approvedReturnsRestocked,
      netDispatchedOutside: movements.totalDispatchedDeduction - movements.approvedReturnsRestocked,
      currentSellableStock: sellableStock,
      averageManufacturingCostPerUnit: avgUnitCost,
      finishedGoodsValuation: fgValuation
    };
  }

  /**
   * Owner Full Financial & Operations Dashboard
   */
  getOwnerDashboard(startDate, endDate) {
    const fg = this.getFinishedGoodsStock();
    const rmValuation = this.fifoEngine.getTotalRawMaterialValuation();
    const totalInventoryValuation = Math.round((fg.finishedGoodsValuation + rmValuation) * 100) / 100;

    const salesAnalytics = this.salesEngine.getSalesAnalytics(startDate, endDate);
    const prodSummary = this.manufacturingEngine.getProductionSummary(startDate, endDate);
    const rmBalances = this.fifoEngine.getMaterialBalances();

    // Cost of Goods Sold (COGS)
    // Paid delivered units drive COGS
    const cogs = Math.round((salesAnalytics.netPaidUnitsCount || salesAnalytics.paidUnitsCount) * fg.averageManufacturingCostPerUnit * 100) / 100;

    // Warranty replacement cost
    const warrantyCost = Math.round(salesAnalytics.warrantyUnitsCount * fg.averageManufacturingCostPerUnit * 100) / 100;

    // Operating expenses
    let otherExpenses = 0;
    const expensesByCategory = {};
    const expensesList = [];

    for (const exp of this.customExpenses) {
      if (DateEngine.isWithinRange(exp.date, startDate, endDate)) {
        const amt = parseFloat(exp.amount) || 0;
        otherExpenses += amt;
        expensesList.push(exp);
        const cat = (exp.category || 'MISCELLANEOUS').toUpperCase();
        expensesByCategory[cat] = Math.round(((expensesByCategory[cat] || 0) + amt) * 100) / 100;
      }
    }

    const totalOperatingExpenses = Math.round((salesAnalytics.courierBagExpenses + warrantyCost + otherExpenses) * 100) / 100;

    // Revenue excluding GST
    const revenueExclGst = salesAnalytics.paidRevenueExclGst;

    // Gross Profit
    const grossProfit = Math.round((revenueExclGst - cogs) * 100) / 100;

    // Net Profit
    const netProfit = Math.round((grossProfit - totalOperatingExpenses) * 100) / 100;

    // Margins
    const grossMarginPercent = revenueExclGst > 0 
      ? Math.round((grossProfit / revenueExclGst) * 10000) / 100 
      : 0;
    const netProfitMarginPercent = revenueExclGst > 0 
      ? Math.round((netProfit / revenueExclGst) * 10000) / 100 
      : 0;

    // Low stock items
    const lowStockAlerts = Object.values(rmBalances).filter(m => m.status === 'LOW_STOCK' || m.status === 'NEGATIVE');

    return {
      role: 'owner',
      period: { startDate: startDate || 'ALL', endDate: endDate || 'ALL' },
      inventory: {
        sellableFinishedGoodsStock: fg.currentSellableStock,
        openingStock: fg.openingStock,
        regularManufacturedUnits: fg.regularManufacturedUnits,
        returnBatchesRestockedUnits: fg.returnBatchesRestockedUnits,
        totalInwardUnits: fg.totalInwardUnits,
        totalDispatchedUnits: fg.totalDispatchedUnits,
        approvedReturnsRestocked: fg.approvedReturnsRestocked,
        netDispatchedOutside: fg.netDispatchedOutside,
        finishedGoodsValuation: fg.finishedGoodsValuation,
        rawMaterialValuation: rmValuation,
        totalInventoryValuation,
        quarantinedReturnsUnits: fg.quarantinedReturnsUnits,
        averageManufacturingCostPerUnit: fg.averageManufacturingCostPerUnit
      },
      sales: {
        paidRevenueExclGst: revenueExclGst,
        paidRevenueInclGst: salesAnalytics.paidRevenueInclGst,
        totalTaxCollected: salesAnalytics.totalTaxCollected,
        paidOrdersCount: salesAnalytics.paidOrdersCount,
        grossUnitsSold: salesAnalytics.grossPaidUnitsCount,
        netUnitsSold: salesAnalytics.netPaidUnitsCount,
        paidUnitsSold: salesAnalytics.netPaidUnitsCount,
        warrantyPiecesCount: salesAnalytics.warrantyUnitsCount,
        returnedUnitsCount: salesAnalytics.returnedUnitsCount,
        cancelledUnitsCount: salesAnalytics.cancelledUnitsCount,
        channelBreakdown: salesAnalytics.channelBreakdown,
        stateBreakdown: salesAnalytics.stateBreakdown,
        monthlyBreakdown: salesAnalytics.monthlyBreakdown
      },
      manufacturing: {
        manufacturedUnits: prodSummary.regularProducedUnits,
        batchesCompleted: prodSummary.totalBatchesCount,
        plasticSleevesUsed: prodSummary.totalSleevesUsed
      },
      financials: {
        revenueExclGst,
        cogs,
        grossProfit,
        grossMarginPercent,
        courierBagExpenses: salesAnalytics.courierBagExpenses,
        warrantyCost,
        otherExpenses: Math.round(otherExpenses * 100) / 100,
        totalOperatingExpenses,
        netProfit,
        netProfitMarginPercent,
        expensesByCategory,
        expensesList
      },
      alerts: {
        lowStockAlertsCount: lowStockAlerts.length,
        lowStockItems: lowStockAlerts,
        warnings: this.fifoEngine.getWarnings()
      }
    };
  }

  /**
   * Employee Restricted Dashboard
   * Strict security: NO supplier prices, NO profit figures, NO margins.
   */
  getEmployeeDashboard(todayDate) {
    const todayIso = DateEngine.parse(todayDate || new Date()).isoDate;
    const fg = this.getFinishedGoodsStock();
    const rmBalances = this.fifoEngine.getMaterialBalances();

    // Production today
    const todayBatches = this.manufacturingEngine.batches.filter(b => b.date === todayIso && !b.isReturnBatch);
    const todayUnitsManufactured = todayBatches.reduce((sum, b) => sum + b.qtyManufactured, 0);

    // Sales today
    const todaySales = this.salesEngine.orders.filter(o => o.date === todayIso && o.status !== 'CANCELLED');
    const todayDispatchedUnits = todaySales.reduce((sum, o) => sum + o.qty, 0);

    // Low stock items (without pricing)
    const lowStockAlerts = Object.values(rmBalances)
      .filter(m => m.status === 'LOW_STOCK' || m.status === 'NEGATIVE')
      .map(m => ({
        matId: m.matId,
        name: m.name,
        unit: m.unit,
        currentStock: m.currentStock,
        minStock: m.minStock,
        status: m.status
      }));

    return {
      role: 'employee',
      operationalStock: {
        sellableFinishedGoodsStock: fg.currentSellableStock,
        quarantinedReturnsUnits: fg.quarantinedReturnsUnits
      },
      todayActivity: {
        date: todayIso,
        unitsManufacturedToday: todayUnitsManufactured,
        batchesCompletedToday: todayBatches.length,
        unitsDispatchedToday: todayDispatchedUnits,
        ordersDispatchedToday: todaySales.length
      },
      rawMaterialStock: Object.values(rmBalances).map(m => ({
        matId: m.matId,
        name: m.name,
        unit: m.unit,
        currentStock: m.currentStock,
        minStock: m.minStock,
        status: m.status
      })),
      alerts: {
        lowStockAlertsCount: lowStockAlerts.length,
        lowStockItems: lowStockAlerts
      }
    };
  }
}
