/**
 * Hard2Soft Centralized Date Engine
 * 
 * Strict date parsing, validation, and normalization for the entire application.
 * Normalizes all business dates internally to YYYY-MM-DD.
 * Formats consistently for display (DD.MM.YYYY, DD-MMM-YYYY).
 */

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const MONTH_MAP = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
};

export class DateEngine {
  /**
   * Parse any input date format to canonical YYYY-MM-DD.
   * Supports:
   *  - DD.MM.YYYY (e.g. "01.08.2026")
   *  - DD-MMM-YYYY or DD- MMM-YYYY (e.g. "03-Aug-2026", "16- Aug-2026")
   *  - YYYY-MM-DD (e.g. "2026-08-01")
   *  - DD-MM-YYYY (e.g. "01-08-2026")
   *  - ISO date strings (e.g. "2026-08-02T18:29:50.000Z")
   *  - Excel serial numbers
   *  - Javascript Date objects
   * 
   * Returns: { isValid: boolean, isoDate: string | null, original: any, error?: string }
   */
  static parse(input) {
    if (input === null || input === undefined || input === '') {
      return { isValid: false, isoDate: null, original: input, error: 'Empty date value' };
    }

    // 1. If it's already a JS Date
    if (input instanceof Date) {
      if (isNaN(input.getTime())) {
        return { isValid: false, isoDate: null, original: input, error: 'Invalid Date object' };
      }
      return {
        isValid: true,
        isoDate: input.toISOString().split('T')[0],
        original: input
      };
    }

    // 2. If it's an Excel serial date number
    if (typeof input === 'number') {
      const utcDays = Math.floor(input - 25569);
      const utcValue = utcDays * 86400;
      const dateInfo = new Date(utcValue * 1000);
      if (!isNaN(dateInfo.getTime())) {
        return {
          isValid: true,
          isoDate: dateInfo.toISOString().split('T')[0],
          original: input
        };
      }
    }

    const str = String(input).trim();

    // 3. ISO format: YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS
    const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      const y = parseInt(isoMatch[1], 10);
      const m = parseInt(isoMatch[2], 10);
      const d = parseInt(isoMatch[3], 10);
      if (this.isValidDate(y, m, d)) {
        return {
          isValid: true,
          isoDate: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
          original: input
        };
      }
    }

    // 4. DD.MM.YYYY format (common in Indian business sheets)
    const dotMatch = str.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (dotMatch) {
      const d = parseInt(dotMatch[1], 10);
      const m = parseInt(dotMatch[2], 10);
      const y = parseInt(dotMatch[3], 10);
      if (this.isValidDate(y, m, d)) {
        return {
          isValid: true,
          isoDate: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
          original: input
        };
      }
    }

    // 5. DD-MMM-YYYY or DD- MMM-YYYY or DD/MMM/YYYY (e.g. 16- Aug-2026, 03-Aug-2026)
    const textMonthMatch = str.match(/^(\d{1,2})[-\/\s]+([a-zA-Z]{3})[-\/\s]+(\d{2,4})$/);
    if (textMonthMatch) {
      const d = parseInt(textMonthMatch[1], 10);
      const monthStr = textMonthMatch[2].toLowerCase();
      let y = parseInt(textMonthMatch[3], 10);
      if (y < 100) y += 2000;
      const m = MONTH_MAP[monthStr];
      if (m && this.isValidDate(y, m, d)) {
        return {
          isValid: true,
          isoDate: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
          original: input
        };
      }
    }

    // 6. DD-MM-YYYY format
    const dashMatch = str.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (dashMatch) {
      const d = parseInt(dashMatch[1], 10);
      const m = parseInt(dashMatch[2], 10);
      const y = parseInt(dashMatch[3], 10);
      if (this.isValidDate(y, m, d)) {
        return {
          isValid: true,
          isoDate: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
          original: input
        };
      }
    }

    return {
      isValid: false,
      isoDate: null,
      original: input,
      error: `Unrecognized or ambiguous date format: "${input}"`
    };
  }

  /**
   * Helper to check calendar date validity (leap years, month days)
   */
  static isValidDate(year, month, day) {
    if (year < 2000 || year > 2100) return false;
    if (month < 1 || month > 12) return false;
    if (day < 1) return false;
    const maxDays = new Date(year, month, 0).getDate();
    return day <= maxDays;
  }

  /**
   * Format ISO date (YYYY-MM-DD) to DD.MM.YYYY
   */
  static toDotFormat(isoDate) {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }

  /**
   * Format ISO date (YYYY-MM-DD) to DD-MMM-YYYY
   */
  static toTextFormat(isoDate) {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    const day = parts[2];
    const month = MONTH_NAMES[parseInt(parts[1], 10) - 1] || parts[1];
    const year = parts[0];
    return `${day}-${month}-${year}`;
  }

  /**
   * Compare two dates chronologically
   * Returns: -1 if a < b, 1 if a > b, 0 if equal
   */
  static compare(dateA, dateB) {
    const a = this.parse(dateA).isoDate || '';
    const b = this.parse(dateB).isoDate || '';
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }

  /**
   * Check if a date falls within a range [start, end] inclusive
   */
  static isWithinRange(targetDate, startDate, endDate) {
    const target = this.parse(targetDate).isoDate;
    if (!target) return false;
    if (startDate) {
      const start = this.parse(startDate).isoDate;
      if (start && target < start) return false;
    }
    if (endDate) {
      const end = this.parse(endDate).isoDate;
      if (end && target > end) return false;
    }
    return true;
  }
}
