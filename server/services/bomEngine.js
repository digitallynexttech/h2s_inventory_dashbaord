/**
 * Hard2Soft BOM (Bill of Material) Engine
 * 
 * Manages versioned BOMs, effective date ranges, material specifications,
 * standard unit costing, and actual vs standard variance analysis.
 */

import { DateEngine } from './dateEngine.js';

export const INITIAL_BOM_VERSIONS = [
  {
    versionId: 'BOM-V1',
    name: 'BILL OF MATERIAL TABLE ONE',
    startDate: '2026-08-01',
    endDate: '2026-08-27',
    notes: 'Initial production recipe (0.5 kg chemical balls)',
    materials: [
      { matId: 'RM001', name: 'ANTI-SCALANT BALLS', unit: 'KG', stdQty: 0.5, spec: '-', stdPrice: 174 },
      { matId: 'RM002', name: 'POLYPHOSPHATE', unit: 'KG', stdQty: 0.5, spec: '-', stdPrice: 562.5 },
      { matId: 'RM003', name: 'CLOTH BAG', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 20 },
      { matId: 'RM004', name: 'WOVEN CLOTH', unit: 'PCS', stdQty: 1.0, spec: '330*210MM', stdPrice: 13 },
      { matId: 'RM005', name: 'NON WOVEN CLOTH', unit: 'PCS', stdQty: 1.0, spec: '330*210MM', stdPrice: 12 },
      { matId: 'RM006', name: 'CABLE TIE', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 1 },
      { matId: 'RM007', name: 'BLUE CONTAINOR', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 28 },
      { matId: 'RM008', name: 'BIG CAP', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 10 },
      { matId: 'RM009', name: 'SMALL CAPS', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 10 },
      { matId: 'RM010', name: 'STRING', unit: 'M', stdQty: 2.0, spec: '-', stdPrice: 4 },
      { matId: 'RM011', name: 'BROUCHER', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 5 },
      { matId: 'RM012', name: 'PLASTIC SLEEVES', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 1 },
      { matId: 'RM013', name: 'PACKAGING BOX', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 17 },
      { matId: 'RM014', name: 'ROUND STICKER', unit: 'PCS', stdQty: 2.0, spec: '-', stdPrice: 1 }
    ]
  },
  {
    versionId: 'BOM-V2',
    name: 'BILL OF MATERIAL TABLE TWO',
    startDate: '2026-08-28',
    endDate: null, // Ongoing
    notes: 'Revised production recipe (Anti-Scalant 0.6 kg, Polyphosphate 0.4 kg)',
    materials: [
      { matId: 'RM001', name: 'ANTI-SCALANT BALLS', unit: 'KG', stdQty: 0.6, spec: '-', stdPrice: 174 },
      { matId: 'RM002', name: 'POLYPHOSPHATE', unit: 'KG', stdQty: 0.4, spec: '-', stdPrice: 562.5 },
      { matId: 'RM003', name: 'CLOTH BAG', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 20 },
      { matId: 'RM004', name: 'WOVEN CLOTH', unit: 'PCS', stdQty: 1.0, spec: '330*210MM', stdPrice: 13 },
      { matId: 'RM005', name: 'NON WOVEN CLOTH', unit: 'PCS', stdQty: 1.0, spec: '330*210MM', stdPrice: 12 },
      { matId: 'RM006', name: 'CABLE TIE', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 1 },
      { matId: 'RM007', name: 'BLUE CONTAINOR', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 28 },
      { matId: 'RM008', name: 'BIG CAP', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 10 },
      { matId: 'RM009', name: 'SMALL CAPS', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 10 },
      { matId: 'RM010', name: 'STRING', unit: 'M', stdQty: 2.0, spec: '-', stdPrice: 4 },
      { matId: 'RM011', name: 'BROUCHER', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 5 },
      { matId: 'RM012', name: 'PLASTIC SLEEVES', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 1 },
      { matId: 'RM013', name: 'PACKAGING BOX', unit: 'PCS', stdQty: 1.0, spec: '-', stdPrice: 17 },
      { matId: 'RM014', name: 'ROUND STICKER', unit: 'PCS', stdQty: 2.0, spec: '-', stdPrice: 1 }
    ]
  }
];

export class BomEngine {
  constructor(bomVersions = INITIAL_BOM_VERSIONS) {
    this.versions = JSON.parse(JSON.stringify(bomVersions));
  }

  /**
   * Get all BOM versions
   */
  getVersions() {
    return this.versions;
  }

  /**
   * Find applicable BOM version for a given date (YYYY-MM-DD)
   */
  getBomForDate(batchDate) {
    const isoDate = DateEngine.parse(batchDate).isoDate;
    if (!isoDate) {
      // Default to latest
      return this.versions[this.versions.length - 1];
    }

    for (const v of this.versions) {
      if (DateEngine.isWithinRange(isoDate, v.startDate, v.endDate)) {
        return v;
      }
    }

    // If date is before first BOM, return first; if after, return latest
    const first = this.versions[0];
    if (isoDate < first.startDate) return first;
    return this.versions[this.versions.length - 1];
  }

  /**
   * Calculate standard cost per finished good unit for a given BOM version
   */
  calculateStandardUnitCost(versionId) {
    const version = this.versions.find(v => v.versionId === versionId) || this.versions[this.versions.length - 1];
    let totalCost = 0;
    const breakdown = [];

    for (const mat of version.materials) {
      const lineCost = mat.stdQty * mat.stdPrice;
      totalCost += lineCost;
      breakdown.push({
        matId: mat.matId,
        name: mat.name,
        unit: mat.unit,
        stdQty: mat.stdQty,
        stdPrice: mat.stdPrice,
        lineCost: Math.round(lineCost * 100) / 100
      });
    }

    return {
      versionId: version.versionId,
      name: version.name,
      totalStandardCost: Math.round(totalCost * 100) / 100,
      breakdown
    };
  }

  /**
   * Compute variance between actual batch consumption and standard BOM
   */
  computeBatchVariance(batchDate, unitsProduced, actualConsumptionMap) {
    const bom = this.getBomForDate(batchDate);
    const varianceReport = [];

    for (const mat of bom.materials) {
      const standardQtyForBatch = Math.round(mat.stdQty * unitsProduced * 1000) / 1000;
      const actualQtyUsed = parseFloat(actualConsumptionMap[mat.matId] || 0);
      const qtyVariance = Math.round((actualQtyUsed - standardQtyForBatch) * 1000) / 1000;
      const variancePercent = standardQtyForBatch > 0 
        ? Math.round((qtyVariance / standardQtyForBatch) * 10000) / 100 
        : 0;

      varianceReport.push({
        matId: mat.matId,
        name: mat.name,
        unit: mat.unit,
        stdQtyPerUnit: mat.stdQty,
        standardQtyForBatch,
        actualQtyUsed,
        qtyVariance,
        variancePercent,
        status: qtyVariance > 0.001 ? 'OVER_CONSUMPTION' : qtyVariance < -0.001 ? 'SAVING' : 'ON_TARGET'
      });
    }

    return {
      bomVersionId: bom.versionId,
      bomName: bom.name,
      unitsProduced,
      varianceReport
    };
  }

  /**
   * Owner can create a new version effective from a specific date
   */
  createVersion(newVersionData, auditTrailCallback) {
    const { versionId, name, startDate, endDate, notes, materials } = newVersionData;
    
    // Validate startDate
    const parsedStart = DateEngine.parse(startDate).isoDate;
    if (!parsedStart) throw new Error('Invalid start date for BOM version');

    // Close previous open-ended version if needed
    for (const v of this.versions) {
      if (!v.endDate || v.endDate >= parsedStart) {
        // Adjust end date to one day before new version
        const prevEnd = new Date(parsedStart);
        prevEnd.setDate(prevEnd.getDate() - 1);
        v.endDate = prevEnd.toISOString().split('T')[0];
      }
    }

    const versionObj = {
      versionId: versionId || `BOM-V${this.versions.length + 1}`,
      name: name || `BOM TABLE ${this.versions.length + 1}`,
      startDate: parsedStart,
      endDate: endDate ? DateEngine.parse(endDate).isoDate : null,
      notes: notes || '',
      materials: JSON.parse(JSON.stringify(materials))
    };

    this.versions.push(versionObj);

    if (auditTrailCallback) {
      auditTrailCallback({
        table: 'BILL OF MATERIAL',
        action: 'CREATE_VERSION',
        recordId: versionObj.versionId,
        newValues: versionObj
      });
    }

    return versionObj;
  }
}
