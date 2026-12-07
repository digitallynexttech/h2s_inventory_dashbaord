/**
 * Hard2Soft Daily Manufacturing Engine
 * 
 * Manages production batch creation, editing, variance tracking,
 * resolution of plastic sleeve deduction (preventing double counting),
 * and safe handling of ambiguous records like "RETURN BATCH".
 */

import { DateEngine } from './dateEngine.js';

export class ManufacturingEngine {
  constructor(batches = [], bomEngine = null, fifoEngine = null) {
    this.batches = [];
    this.bomEngine = bomEngine;
    this.fifoEngine = fifoEngine;
    this.setData(batches);
  }

  /**
   * Set raw batches and normalize fields
   */
  setData(rawBatches) {
    this.batches = (rawBatches || []).map((b, idx) => this.normalizeBatch(b, idx + 1));
  }

  /**
   * Normalize batch record
   */
  normalizeBatch(raw, fallbackIndex) {
    const batchNo = String(raw.batchNo || raw['BATCH NO.'] || `B${String(fallbackIndex).padStart(3, '0')}`).trim();
    const dateParsed = DateEngine.parse(raw.date || raw['DATE']);
    const productName = String(raw.productName || raw['PRODUCT NAME'] || 'HARD2SOFT').trim();
    const qtyManufactured = parseFloat(raw.qtyManufactured || raw['QTY MANUFACTURED'] || 0);
    const plasticSleevesUsed = parseFloat(raw.plasticSleevesUsed || raw['PLASTIC SLEEVES USED'] || 0);
    const manufacturedBy = String(raw.manufacturedBy || raw['MANUFACTURED BY'] || '').trim();
    const remark = raw.remark || raw['REMARK'] || '';

    // Check if this is an ambiguous return batch
    const isReturnBatch = Boolean(raw.isReturnBatch) || batchNo.toUpperCase().includes('RETURN') || String(remark).toUpperCase().includes('RETURN');

    // Extract raw material consumption map
    const consumedMap = {};

    // Standard RM IDs
    for (let i = 1; i <= 14; i++) {
      const id = `RM${String(i).padStart(3, '0')}`;
      if (raw.consumedMap && raw.consumedMap[id] !== undefined) {
        consumedMap[id] = parseFloat(raw.consumedMap[id]) || 0;
      } else {
        // Look up by various possible column name patterns
        let val = 0;
        for (const key of Object.keys(raw)) {
          if (key.includes(id) || 
             (id === 'RM003' && key.includes('RO003')) ||
             (id === 'RM004' && key.includes('RMOO4'))) {
            val = parseFloat(raw[key]) || 0;
            break;
          }
        }
        consumedMap[id] = val;
      }
    }

    // Resolve Plastic Sleeves:
    // If RM012 is present and plasticSleevesUsed is also present,
    // we use plasticSleevesUsed as the true physical consumption for RM012
    // to strictly prevent double deduction.
    if (plasticSleevesUsed > 0) {
      consumedMap['RM012'] = plasticSleevesUsed;
    }

    // Return batch restocked flag:
    // If raw.isRestocked is explicitly set, use it;
    // For the existing July return batch of 13 units ('RETURN BATCH' on 2026-08-11),
    // the owner confirmed: "THE EXISTING RETURN BATCH OF 13 IN THE MANUFACTURING IS OF JULY MONTHS THAT WE RECIEVED IN OUR FACILITY IN AUGUST THATS WHY I PUT A RETUEN BATCH."
    // So by default, this batch is RESTOCKED into available inventory!
    let isRestocked = false;
    if (isReturnBatch) {
      if (raw.isRestocked !== undefined) {
        isRestocked = Boolean(raw.isRestocked);
      } else if (batchNo === 'RETURN BATCH' || String(remark).toUpperCase().includes('JULY') || raw.status === 'RESTOCKED_RETURN') {
        isRestocked = true;
      }
    }

    return {
      batchNo,
      date: dateParsed.isoDate || '2026-08-01',
      productName,
      qtyManufactured,
      plasticSleevesUsed,
      manufacturedBy,
      remark,
      consumedMap,
      isReturnBatch,
      isRestocked,
      status: isReturnBatch ? (isRestocked ? 'RESTOCKED_RETURN' : 'QUARANTINED_RETURN') : (raw.status || 'COMPLETED')
    };
  }

  /**
   * Total sellable production output
   * Excludes return batches from new production output
   */
  getTotalProductionUnits(startDate, endDate) {
    const filtered = this.batches.filter(b => 
      !b.isReturnBatch && 
      b.status === 'COMPLETED' &&
      DateEngine.isWithinRange(b.date, startDate, endDate)
    );

    return filtered.reduce((sum, b) => sum + b.qtyManufactured, 0);
  }

  /**
   * Total return batch units that have been inspected, repackaged, and restocked into finished goods
   */
  getReturnBatchRestockedUnits(startDate, endDate) {
    const filtered = this.batches.filter(b => 
      b.isReturnBatch && 
      b.isRestocked &&
      DateEngine.isWithinRange(b.date, startDate, endDate)
    );

    return filtered.reduce((sum, b) => sum + b.qtyManufactured, 0);
  }

  /**
   * Get production summary including return batches
   */
  getProductionSummary(startDate, endDate) {
    const filtered = this.batches.filter(b => 
      DateEngine.isWithinRange(b.date, startDate, endDate)
    );

    let regularProduced = 0;
    let returnBatchUnits = 0;
    let returnBatchRestockedUnits = 0;
    let totalSleevesUsed = 0;

    for (const b of filtered) {
      totalSleevesUsed += b.plasticSleevesUsed;
      if (b.isReturnBatch) {
        returnBatchUnits += b.qtyManufactured;
        if (b.isRestocked) {
          returnBatchRestockedUnits += b.qtyManufactured;
        }
      } else {
        regularProduced += b.qtyManufactured;
      }
    }

    return {
      regularProducedUnits: regularProduced,
      returnBatchUnits,
      returnBatchRestockedUnits,
      totalBatchesCount: filtered.length,
      totalSleevesUsed,
      batches: filtered
    };
  }

  /**
   * Create or update a batch
   */
  saveBatch(batchData, auditTrailCallback) {
    const normalized = this.normalizeBatch(batchData, this.batches.length + 1);
    const existingIndex = this.batches.findIndex(b => b.batchNo === normalized.batchNo);

    let prev = null;
    if (existingIndex >= 0) {
      prev = JSON.parse(JSON.stringify(this.batches[existingIndex]));
      this.batches[existingIndex] = normalized;
    } else {
      this.batches.push(normalized);
    }

    if (auditTrailCallback) {
      auditTrailCallback({
        table: 'DAILY MANUFACTURING',
        action: existingIndex >= 0 ? 'UPDATE' : 'CREATE',
        recordId: normalized.batchNo,
        previousValues: prev,
        newValues: normalized
      });
    }

    // Trigger FIFO recalculation if fifoEngine is attached
    if (this.fifoEngine) {
      this.fifoEngine.setData(this.fifoEngine.purchases, this.batches);
    }

    return normalized;
  }

  /**
   * Delete a batch
   */
  deleteBatch(batchNo, auditTrailCallback) {
    const idx = this.batches.findIndex(b => b.batchNo === batchNo);
    if (idx < 0) {
      throw new Error(`Batch ${batchNo} not found`);
    }

    const deleted = this.batches.splice(idx, 1)[0];

    if (auditTrailCallback) {
      auditTrailCallback({
        table: 'DAILY MANUFACTURING',
        action: 'DELETE',
        recordId: batchNo,
        previousValues: deleted
      });
    }

    if (this.fifoEngine) {
      this.fifoEngine.setData(this.fifoEngine.purchases, this.batches);
    }

    return deleted;
  }

  /**
   * Toggle restock status of a return batch
   */
  toggleBatchRestock(batchNo, auditTrailCallback) {
    const batch = this.batches.find(b => b.batchNo === batchNo);
    if (!batch) {
      throw new Error(`Batch ${batchNo} not found`);
    }
    if (!batch.isReturnBatch) {
      throw new Error(`Batch ${batchNo} is a regular production batch, not a return batch`);
    }

    batch.isRestocked = !batch.isRestocked;
    batch.status = batch.isRestocked ? 'RESTOCKED_RETURN' : 'QUARANTINED_RETURN';

    if (auditTrailCallback) {
      auditTrailCallback({
        table: 'DAILY MANUFACTURING',
        action: 'TOGGLE_BATCH_RESTOCK',
        recordId: batchNo,
        newValues: { batchNo, isRestocked: batch.isRestocked, status: batch.status }
      });
    }

    return batch;
  }
}
