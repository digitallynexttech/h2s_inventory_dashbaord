import { createHash } from 'node:crypto';
import XLSX from 'xlsx';
import yauzl from 'yauzl';
import { RequestError } from './errors.js';

export const maxUploadBytes = 4 * 1024 * 1024;
const maxUncompressedBytes = 48 * 1024 * 1024;
const maxCells = 200_000;
export const googleWorkbook = {
  id: 'google-order-summary',
  name: 'Order Summary'
};

function checkArchive(bytes) {
  return new Promise((resolve, reject) => {
    const invalid = () => reject(new RequestError(400, 'The file is not a readable .xlsx workbook.'));
    yauzl.fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error) return invalid();
      let total = 0;
      let workbook = false;
      zip.on('error', invalid);
      zip.on('end', () => workbook ? resolve() : invalid());
      zip.on('entry', entry => {
        total += entry.uncompressedSize;
        workbook ||= entry.fileName === 'xl/workbook.xml';
        if (total > maxUncompressedBytes || zip.entryCount > 512 || (entry.generalPurposeBitFlag & 1)) {
          zip.close();
          reject(new RequestError(400, 'The workbook is encrypted or too large to import.'));
        } else {
          zip.readEntry();
        }
      });
      zip.readEntry();
    });
  });
}

export function worksheetHeader(sheet) {
  if (sheet.name.trim().toUpperCase() === 'ORDER SUMMARY') {
    return sheet.rows.find(row => Object.values(row.cells).some(cell => cell.display.trim().toUpperCase() === 'ORDER ID'))?.number ?? null;
  }
  return sheet.rows[0]?.number ?? null;
}

export async function parseWorkbook(bytes, filename) {
  if (!bytes.length || bytes.length > maxUploadBytes) throw new RequestError(413, 'Choose a spreadsheet up to 4 MB.');
  const extension = filename.split('.').pop().toLowerCase();
  if (!['xlsx', 'csv'].includes(extension)) throw new RequestError(400, 'Choose an .xlsx or .csv file.');
  let book;
  try {
    if (extension === 'xlsx') await checkArchive(bytes);
    book = XLSX.read(extension === 'csv' ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : bytes, {
      type: extension === 'csv' ? 'string' : 'buffer', cellFormula: true, cellNF: true, raw: extension === 'csv'
    });
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, 'The spreadsheet could not be read.');
  }
  if (!book.SheetNames.length || book.SheetNames.length > 48) throw new RequestError(400, 'Use a workbook with up to 48 worksheets.');

  let cellCount = 0;
  const sheets = book.SheetNames.map((name, position) => {
    const rows = new Map();
    let columnCount = 0;
    for (const [address, cell] of Object.entries(book.Sheets[name])) {
      if (!/^[A-Z]+[1-9]\d*$/.test(address) || (cell.v == null && !cell.f)) continue;
      const { r, c } = XLSX.utils.decode_cell(address);
      if (++cellCount > maxCells || c >= 256) throw new RequestError(400, 'Use up to 256 columns and 200,000 cells per workbook.');
      if (!rows.has(r + 1)) rows.set(r + 1, {});
      rows.get(r + 1)[c] = {
        value: cell.v ?? null, display: cell.w ?? String(cell.v ?? ''), ...(cell.f && { formula: cell.f })
      };
      columnCount = Math.max(columnCount, c + 1);
    }
    return { name, position, columnCount, rows: [...rows].map(([number, cells]) => {
      if (Buffer.byteLength(JSON.stringify(cells)) > 60_000) throw new RequestError(400, 'A worksheet row exceeds the supported import size.');
      return { number, cells };
    }).sort((a, b) => a.number - b.number) };
  });
  if (!cellCount) throw new RequestError(400, 'The spreadsheet has no data.');
  return { fingerprint: createHash('sha256').update(bytes).digest('hex'), sheets };
}
