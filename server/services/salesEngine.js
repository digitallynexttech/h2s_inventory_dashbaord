/**
 * Hard2Soft Sales & Dispatch Engine
 * 
 * Handles order lifecycles, full-dispatch inventory deductions,
 * warranty piece tracking, return quarantine & inspection, courier bag costs,
 * and precise GST tax calculation (18% Maharashtra CGST/SGST vs Interstate IGST).
 */

import fs from 'fs';
import path from 'path';
import { DateEngine } from './dateEngine.js';

export const GST_RATE = 0.18;
export const SMALL_BAG_COST = 5.0;
export const BIG_BAG_COST = 10.0;
export const HOME_STATE = 'MAHARASHTRA';

const RESTOCKED_RETURNS_FILE = path.resolve('data', 'restocked_returns.json');
const DEFAULT_RESTOCKED = ['1343', '1347', '1356', '1357', '1359', '1391', '1396', '1405'];

function loadRestockedReturns() {
  try {
    if (fs.existsSync(RESTOCKED_RETURNS_FILE)) {
      const data = JSON.parse(fs.readFileSync(RESTOCKED_RETURNS_FILE, 'utf8'));
      if (Array.isArray(data)) return new Set(data.map(id => String(id).replace('#', '').trim()));
    }
  } catch (e) {
    // fallback
  }
  return new Set(DEFAULT_RESTOCKED);
}

function saveRestockedReturns(set) {
  try {
    const dir = path.dirname(RESTOCKED_RETURNS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(RESTOCKED_RETURNS_FILE, JSON.stringify([...set], null, 2), 'utf8');
  } catch (e) {
    // ignore
  }
}

export class SalesEngine {
  constructor(salesOrders = [], { persistRestocks = true, restockedOrders } = {}) {
    this.persistRestocks = persistRestocks;
    this.orders = [];
    this.returnsQuarantine = [];
    this.restockedSet = restockedOrders ? new Set(restockedOrders) : loadRestockedReturns();
    this.setData(salesOrders);
  }

  /**
   * Set orders and normalize fields
   */
  setData(rawOrders) {
    this.orders = (rawOrders || []).map((o, idx) => this.normalizeOrder(o, idx + 1));
  }

  /**
   * Normalize an order record from sheet or API
   */
  normalizeOrder(raw, fallbackOrderNo) {
    const orderNo = raw.orderNo || raw['ORDER NO. '] || raw['ORDER NO.'] || fallbackOrderNo;
    const dateParsed = DateEngine.parse(raw.date || raw['DATE']);
    const orderId = String(raw.orderId || raw['ORDER ID'] || '').trim();
    const channel = String(raw.channel || raw['CHANNEL'] || 'SHOPIFY').trim().toUpperCase();
    const customerName = String(raw.customerName || raw['CUSTOMER NAME'] || '').trim();
    const state = String(raw.state || raw['STATE'] || '').trim().toUpperCase();
    const qty = parseFloat(raw.qty || raw['QTY'] || 1);
    const smallBags = parseInt(raw.smallBags || raw['SMALL BAGS'] || 0, 10);
    const bigBags = parseInt(raw.bigBags || raw['BIG BAGS'] || 0, 10);
    const status = String(raw.status || raw['STATUS'] || 'DELIVERED').trim().toUpperCase();
    const dispatched = String(raw.dispatched || raw['DISPATCHED'] || 'YES').trim().toUpperCase();
    const courierPartner = String(raw.courierPartner || raw['COURIER PARTNER'] || 'DELHIVERY').trim();
    const totalAmount = parseFloat(raw.totalAmount || raw['TOTAL AMOUNT '] || raw['TOTAL AMOUNT'] || 0);

    // Determine transaction type
    let transactionType = 'NORMAL_SALE';
    if (channel.includes('WARRANTY') || String(raw.transactionType).toUpperCase().includes('WARRANTY')) {
      transactionType = 'WARRANTY_REPLACEMENT';
    } else if (channel.includes('FREE') || totalAmount === 0 && !channel.includes('WARRANTY')) {
      transactionType = 'FREE_PROMOTIONAL';
    }

    // Calculate or verify GST
    const gstCalc = this.calculateGst(totalAmount, state, transactionType);

    let returnApproved = false;
    if (status === 'RETURNED') {
      const idClean = String(orderId).replace('#', '').trim();
      if (raw.returnApproved !== undefined) {
        returnApproved = Boolean(raw.returnApproved);
      } else {
        returnApproved = this.restockedSet.has(idClean);
      }
    }

    return {
      orderNo: parseInt(orderNo, 10) || orderNo,
      date: dateParsed.isoDate || '2026-08-01',
      orderId,
      channel,
      transactionType,
      customerName,
      state,
      qty,
      smallBags,
      bigBags,
      status, // 'DELIVERED', 'RETURNED', 'CANCELLED', 'IN_TRANSIT', 'PENDING'
      dispatched, // 'YES', 'NO'
      courierPartner,
      totalAmount: Math.round(totalAmount * 100) / 100,
      taxableAmount: gstCalc.taxableAmount,
      igst: gstCalc.igst,
      cgst: gstCalc.cgst,
      sgst: gstCalc.sgst,
      courierBagCost: (smallBags * SMALL_BAG_COST) + (bigBags * BIG_BAG_COST),
      paymentType: raw.paymentType || raw['PAYMENT TYPE'] || 'PREPAID',
      gstin: raw.gstin || raw['GST NO. '] || raw['GST NO.'] || '-',
      phone: raw.phone || raw['PHONE NUMBER'] || '-',
      email: raw.email || raw['EMAIL ID '] || raw['EMAIL ID'] || '-',
      feedback: raw.feedback || raw['FEEDBACK'] || '',
      remarks: raw.remarks || raw['REMARKS'] || '',
      returnApproved
    };
  }

  /**
   * Deterministic GST calculation
   */
  calculateGst(totalAmount, state, transactionType) {
    if (transactionType === 'WARRANTY_REPLACEMENT' || transactionType === 'FREE_PROMOTIONAL' || totalAmount <= 0) {
      return { taxableAmount: 0, totalTax: 0, igst: 0, cgst: 0, sgst: 0 };
    }

    const taxableAmount = Math.round((totalAmount / (1 + GST_RATE)) * 100) / 100;
    const totalTax = Math.round((totalAmount - taxableAmount) * 100) / 100;

    const isIntrastate = (state || '').toUpperCase() === HOME_STATE;

    if (isIntrastate) {
      const halfTax = Math.round((totalTax / 2) * 100) / 100;
      return {
        taxableAmount,
        totalTax,
        igst: 0,
        cgst: halfTax,
        sgst: Math.round((totalTax - halfTax) * 100) / 100
      };
    } else {
      return {
        taxableAmount,
        totalTax,
        igst: totalTax,
        cgst: 0,
        sgst: 0
      };
    }
  }

  /**
   * Calculate finished goods deductions from sales
   * Rule: Deduct ONLY if dispatched === 'YES' and status !== 'CANCELLED'.
   * If status === 'RETURNED', original dispatch did deduct stock; if owner approved restock, add back.
   */
  getFinishedGoodsMovements() {
    let dispatchedDeduction = 0;
    let warrantyDeduction = 0;
    let approvedReturnsRestocked = 0;
    let quarantinedReturns = 0;

    for (const order of this.orders) {
      if (order.dispatched === 'YES' && order.status !== 'CANCELLED') {
        if (order.transactionType === 'WARRANTY_REPLACEMENT') {
          warrantyDeduction += order.qty;
        } else {
          dispatchedDeduction += order.qty;
        }

        if (order.status === 'RETURNED') {
          if (order.returnApproved) {
            approvedReturnsRestocked += order.qty;
          } else {
            quarantinedReturns += order.qty;
          }
        }
      }
    }

    return {
      totalDispatchedDeduction: dispatchedDeduction + warrantyDeduction,
      paidSalesDispatched: dispatchedDeduction,
      warrantyDispatched: warrantyDeduction,
      approvedReturnsRestocked,
      quarantinedReturns,
      netFinishedGoodsDeduction: (dispatchedDeduction + warrantyDeduction) - approvedReturnsRestocked
    };
  }

  /**
   * Sales Revenue & Operational Analytics
   */
  getSalesAnalytics(startDate, endDate) {
    const filtered = this.orders.filter(o => 
      DateEngine.isWithinRange(o.date, startDate, endDate)
    );

    let paidRevenueExclGst = 0;
    let paidRevenueInclGst = 0;
    let totalTaxCollected = 0;
    let paidOrdersCount = 0;
    let grossPaidUnitsCount = 0;

    let warrantyUnitsCount = 0;
    let returnedUnitsCount = 0;
    let cancelledUnitsCount = 0;

    let courierBagExpenses = 0;

    const channelBreakdown = {};
    const stateBreakdown = {};
    const monthlyBreakdown = {};

    for (const order of filtered) {
      courierBagExpenses += order.courierBagCost;

      if (order.status === 'CANCELLED') {
        cancelledUnitsCount += order.qty;
        continue;
      }

      if (order.status === 'RETURNED') {
        returnedUnitsCount += order.qty;
      }

      if (order.transactionType === 'WARRANTY_REPLACEMENT') {
        warrantyUnitsCount += order.qty;
        continue;
      }

      // Paid Sales
      paidOrdersCount++;
      grossPaidUnitsCount += order.qty;
      paidRevenueExclGst += order.taxableAmount;
      paidRevenueInclGst += order.totalAmount;
      totalTaxCollected += (order.igst + order.cgst + order.sgst);

      // Channel
      channelBreakdown[order.channel] = (channelBreakdown[order.channel] || 0) + order.taxableAmount;

      // State
      stateBreakdown[order.state] = (stateBreakdown[order.state] || 0) + order.taxableAmount;

      // Month
      const monthKey = order.date.substring(0, 7); // YYYY-MM
      monthlyBreakdown[monthKey] = (monthlyBreakdown[monthKey] || 0) + order.taxableAmount;
    }

    const netPaidUnitsCount = grossPaidUnitsCount - returnedUnitsCount;

    return {
      paidRevenueExclGst: Math.round(paidRevenueExclGst * 100) / 100,
      paidRevenueInclGst: Math.round(paidRevenueInclGst * 100) / 100,
      totalTaxCollected: Math.round(totalTaxCollected * 100) / 100,
      paidOrdersCount,
      grossPaidUnitsCount,
      netPaidUnitsCount,
      paidUnitsCount: grossPaidUnitsCount,
      warrantyUnitsCount,
      returnedUnitsCount,
      cancelledUnitsCount,
      courierBagExpenses: Math.round(courierBagExpenses * 100) / 100,
      channelBreakdown,
      stateBreakdown,
      monthlyBreakdown
    };
  }

  /**
   * Delete an order
   */
  deleteOrder(orderId, auditTrailCallback) {
    const idx = this.orders.findIndex(o => o.orderId === orderId);
    if (idx < 0) {
      throw new Error(`Order ${orderId} not found`);
    }

    const deleted = this.orders.splice(idx, 1)[0];

    if (auditTrailCallback) {
      auditTrailCallback({
        table: 'SALES AND DISPATCH',
        action: 'DELETE',
        recordId: orderId,
        previousValues: deleted
      });
    }

    return deleted;
  }

  /**
   * Toggle restock status of a returned order
   */
  toggleReturnRestock(orderId, auditTrailCallback, persist = true) {
    const order = this.orders.find(o => o.orderId === orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);
    if (order.status !== 'RETURNED') throw new Error(`Order ${orderId} is not in RETURNED status`);

    order.returnApproved = !order.returnApproved;
    const idClean = String(orderId).replace('#', '').trim();
    if (order.returnApproved) {
      this.restockedSet.add(idClean);
    } else {
      this.restockedSet.delete(idClean);
    }
    if (persist && this.persistRestocks) {
      saveRestockedReturns(this.restockedSet);
    }

    if (auditTrailCallback) {
      auditTrailCallback({
        table: 'SALES AND DISPATCH',
        action: 'TOGGLE_RETURN_RESTOCK',
        recordId: orderId,
        newValues: { orderId, returnApproved: order.returnApproved, qtyRestocked: order.returnApproved ? order.qty : 0 }
      });
    }

    return order;
  }

  /**
   * Owner approves returned item to be restocked
   */
  approveReturnRestock(orderId, auditTrailCallback, persist = true) {
    const order = this.orders.find(o => o.orderId === orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);
    if (order.status !== 'RETURNED') throw new Error(`Order ${orderId} is not in RETURNED status`);

    order.returnApproved = true;
    const idClean = String(orderId).replace('#', '').trim();
    this.restockedSet.add(idClean);
    if (persist && this.persistRestocks) {
      saveRestockedReturns(this.restockedSet);
    }

    if (auditTrailCallback) {
      auditTrailCallback({
        table: 'SALES AND DISPATCH',
        action: 'APPROVE_RETURN_RESTOCK',
        recordId: orderId,
        newValues: { orderId, returnApproved: true, qtyRestocked: order.qty }
      });
    }

    return order;
  }
}
