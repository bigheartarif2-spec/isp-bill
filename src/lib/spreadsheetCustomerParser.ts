import * as XLSX from 'xlsx';
import type { ImportedPdfCustomerInput } from './firestoreService';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toAsciiDigits(value: unknown): string {
  const str = typeof value === 'string' ? value : value == null ? '' : String(value);
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    const bnIdx = BN_DIGITS.indexOf(ch);
    out += bnIdx >= 0 ? String(bnIdx) : ch;
  }
  return out;
}

export function toBengaliDigits(value: number | string): string {
  const str = String(value);
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      out += BN_DIGITS[code - 48];
    } else {
      out += str[i];
    }
  }
  return out;
}

export function normalizeDateValue(raw: unknown, fallbackYmd: string): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  const s = toAsciiDigits(raw).trim();
  if (!s) return fallbackYmd;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})[T\s]/);
  if (isoPrefix) return isoPrefix[1];

  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3];
    return `${year}-${month}-${day}`;
  }

  const ymdSlash = s.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (ymdSlash) {
    return `${ymdSlash[1]}-${ymdSlash[2].padStart(2, '0')}-${ymdSlash[3].padStart(2, '0')}`;
  }

  // Excel serial date fallback (e.g. 46010)
  if (/^\d{5}$/.test(s)) {
    const serial = Number(s);
    if (serial >= 25569 && serial <= 73050) {
      const utcMs = (serial - 25569) * 86400 * 1000;
      const dt = new Date(utcMs);
      if (!Number.isNaN(dt.getTime())) {
        return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
          dt.getUTCDate()
        ).padStart(2, '0')}`;
      }
    }
  }

  return fallbackYmd;
}

function parseSignedNumber(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const cleaned = toAsciiDigits(raw).replace(/[,৳\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

export function isScientificNotationText(raw: string): boolean {
  const s = toAsciiDigits(raw).trim();
  if (!s) return false;
  return /^[+-]?\d+(?:[.,]\d+)?[eE][+-]?\d+$/.test(s);
}

function normalizeBangladeshiMobile(raw: unknown): string {
  const str = toAsciiDigits(raw).trim();
  if (!str) return '01700000000';
  if (isScientificNotationText(str)) return str;
  const cleaned = str.replace(/[^\d+]/g, '').trim();
  if (!cleaned) return '01700000000';
  // Restore leading 0 if Excel stripped it from an 11-digit 01XXXXXXXXX number
  if (/^1[3-9]\d{8}$/.test(cleaned)) {
    return `0${cleaned}`;
  }
  return cleaned;
}

export type ImportFieldKey =
  | 'ignore'
  | 'customer_code'
  | 'pppoe_username'
  | 'pppoe_password'
  | 'full_name'
  | 'mobile'
  | 'area'
  | 'pop'
  | 'address'
  | 'package_name'
  | 'monthly_bill'
  | 'expiry_date'
  | 'balance'
  | 'due'
  | 'status'
  | 'notes';

export const IMPORT_FIELD_OPTIONS: Array<{
  key: ImportFieldKey;
  label: string;
  required?: boolean;
}> = [
  { key: 'ignore', label: 'বাদ দিন (ইমপোর্ট হবে না)' },
  { key: 'customer_code', label: 'গ্রাহক আইডি / কোড' },
  { key: 'pppoe_username', label: 'PPPoE ইউজারনেম' },
  { key: 'pppoe_password', label: 'PPPoE পাসওয়ার্ড' },
  { key: 'full_name', label: 'গ্রাহকের নাম', required: true },
  { key: 'mobile', label: 'মোবাইল নম্বর', required: true },
  { key: 'area', label: 'এলাকা / জোন' },
  { key: 'pop', label: 'POP / নোড / পপ স্টেশন' },
  { key: 'address', label: 'ঠিকানা' },
  { key: 'package_name', label: 'প্যাকেজ নাম' },
  { key: 'monthly_bill', label: 'মাসিক বিল (৳)' },
  { key: 'expiry_date', label: 'মেয়াদ শেষের তারিখ' },
  { key: 'balance', label: 'ব্যালেন্স (±৳)' },
  { key: 'due', label: 'বকেয়া / Due (৳)' },
  { key: 'status', label: 'স্ট্যাটাস (active / disabled)' },
  { key: 'notes', label: 'নোট / NID / মন্তব্য' },
];

export function matchColumnHeader(header: string): ImportFieldKey {
  const h = header.toLowerCase().replace(/[\s_\-]+/g, ' ').trim();
  if (!h) return 'ignore';

  if (/^(id|code|sl|serial|customer ?code|customer ?id|client ?id|cid|আইডি|কোড|গ্রাহক আইডি|ক্রমিক)$/.test(h)) {
    return h === 'sl' || h === 'serial' || h === 'ক্রমিক' ? 'ignore' : 'customer_code';
  }
  if (/^(pppoe|pppoe ?username|pppoe ?id|username|user ?name|user ?id|user|login|ইউজার|ইউজারনেম)$/.test(h)) {
    return 'pppoe_username';
  }
  if (/^(password|pppoe ?password|pass|পাসওয়ার্ড)$/.test(h)) {
    return 'pppoe_password';
  }
  if (/^(name|full ?name|customer ?name|client ?name|subscriber|নাম|গ্রাহকের নাম|গ্রাহক)$/.test(h)) {
    return 'full_name';
  }
  if (/^(mobile|mobile ?no|phone|phone ?no|contact|contact ?no|cell|মোবাইল|মোবাইল নম্বর|ফোন|নম্বর)$/.test(h)) {
    return 'mobile';
  }
  if (/^(package|package ?name|plan|profile|প্যাকেজ|প্যাকেজের নাম)$/.test(h)) {
    return 'package_name';
  }
  if (/^(area|zone|এলাকা|জোন)$/.test(h)) {
    return 'area';
  }
  if (/^(pop|pop ?name|pop ?station|node|olt|পপ|পিওপি|পপ স্টেশন|নোড)$/.test(h)) {
    return 'pop';
  }
  if (/^(address|location|ঠিকানা)$/.test(h)) {
    return 'address';
  }
  if (/^(expiry|expiry ?date|expire|expire ?date|valid ?till|validity|exp ?date|মেয়াদ|মেয়াদ শেষ)$/.test(h)) {
    return 'expiry_date';
  }
  if (/^(bill|monthly ?bill|bill ?amount|monthly|fee|price|rate|মাসিক বিল|বিল)$/.test(h)) {
    return 'monthly_bill';
  }
  if (/^(balance|ব্যালেন্স)$/.test(h)) {
    return 'balance';
  }
  if (/^(due|due ?amount|বকেয়া)$/.test(h)) {
    return 'due';
  }
  if (/^(status|state|স্ট্যাটাস|অবস্থা)$/.test(h)) {
    return 'status';
  }
  if (/^(notes?|remarks?|comment|nid|nid ?no|নোট|মন্তব্য|এনআইডি)$/.test(h)) {
    return 'notes';
  }
  return 'ignore';
}

export function autoDetectColumnMappings(headers: string[]): ImportFieldKey[] {
  const used = new Set<ImportFieldKey>();
  return headers.map((header) => {
    const matched = matchColumnHeader(header);
    if (matched === 'ignore') return 'ignore';
    // Allow multiple 'notes' columns to be kept separately? For other fields avoid duplicates
    if (matched !== 'notes' && used.has(matched)) {
      return 'ignore';
    }
    used.add(matched);
    return matched;
  });
}

export interface ParsedSheetMatrix {
  sourceName: string;
  sheetNames: string[];
  activeSheet: string;
  rows: string[][];
  /** Tracks cells whose original formatted representation looked like scientific notation (e.g. 7.528E+11) */
  rawScientificCells: Record<string, string>;
  workbook?: XLSX.WorkBook;
}

export function extractSheetMatrix(
  workbook: XLSX.WorkBook,
  sheetName: string,
  sourceName: string
): ParsedSheetMatrix {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    return {
      sourceName,
      sheetNames: workbook.SheetNames,
      activeSheet: sheetName,
      rows: [],
      rawScientificCells: {},
      workbook,
    };
  }

  const ref = sheet['!ref'];
  if (!ref) {
    return {
      sourceName,
      sheetNames: workbook.SheetNames,
      activeSheet: sheetName,
      rows: [],
      rawScientificCells: {},
      workbook,
    };
  }

  const range = XLSX.utils.decode_range(ref);
  const rows: string[][] = [];
  const rawScientificCells: Record<string, string> = {};

  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const rowValues: string[] = [];
    let hasAnyNonEmpty = false;
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[addr] as XLSX.CellObject | undefined;
      if (!cell || cell.v == null) {
        rowValues.push('');
        continue;
      }

      let display = '';
      if (cell.v instanceof Date) {
        display = normalizeDateValue(cell.v, '');
      } else if (typeof cell.w === 'string' && isScientificNotationText(cell.w)) {
        display = cell.w.trim();
        rawScientificCells[`${rows.length}:${c - range.s.c}`] = display;
      } else if (typeof cell.v === 'string' && isScientificNotationText(cell.v)) {
        display = cell.v.trim();
        rawScientificCells[`${rows.length}:${c - range.s.c}`] = display;
      } else if (typeof cell.v === 'number') {
        // Large integer numbers (>= 1e11) often lose precision or display as E+ in Excel
        if (Math.abs(cell.v) >= 1e11 && cell.w && isScientificNotationText(cell.w)) {
          display = cell.w.trim();
          rawScientificCells[`${rows.length}:${c - range.s.c}`] = display;
        } else if (Number.isInteger(cell.v)) {
          display = String(cell.v);
        } else {
          display = typeof cell.w === 'string' && cell.w.trim() ? cell.w.trim() : String(cell.v);
        }
      } else {
        display = String(cell.w ?? cell.v ?? '').trim();
      }

      if (display.trim() !== '') hasAnyNonEmpty = true;
      rowValues.push(display.trim());
    }
    if (hasAnyNonEmpty) {
      rows.push(rowValues);
    }
  }

  // Normalize row lengths to max column count
  const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const normalizedRows = rows.map((r) => {
    if (r.length >= maxCols) return r;
    return [...r, ...Array.from({ length: maxCols - r.length }, () => '')];
  });

  return {
    sourceName,
    sheetNames: workbook.SheetNames,
    activeSheet: sheetName,
    rows: normalizedRows,
    rawScientificCells,
    workbook,
  };
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSheetMatrix> {
  const lowerName = file.name.toLowerCase();
  const isCsv = lowerName.endsWith('.csv') || file.type === 'text/csv' || file.type === 'application/csv';

  if (isCsv) {
    const text = (await file.text()).replace(/^\uFEFF/, '');
    const parsed = parseDelimitedText(text, file.name);
    if (parsed.rows.length === 0) {
      throw new Error('এই CSV ফাইলে কোনো সারি পাওয়া যায়নি।');
    }
    return parsed;
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    raw: false,
    cellText: true,
  });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('ফাইলটিতে কোনো শিট পাওয়া যায়নি।');
  }

  const firstSheet = workbook.SheetNames[0];
  const matrix = extractSheetMatrix(workbook, firstSheet, file.name);
  if (matrix.rows.length === 0) {
    throw new Error('ফাইলটিতে কোনো ডেটা সারি পাওয়া যায়নি।');
  }
  return matrix;
}

function detectDelimiter(sampleLine: string): string {
  const candidates = ['\t', ',', ';'];
  let best = '\t';
  let bestCount = 0;
  for (const delim of candidates) {
    const count = sampleLine.split(delim).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return bestCount > 0 ? best : ',';
}

export function parseDelimitedText(rawText: string, sourceName = 'পেস্ট করা ডাটা'): ParsedSheetMatrix {
  const cleanText = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return {
      sourceName,
      sheetNames: ['Sheet1'],
      activeSheet: 'Sheet1',
      rows: [],
      rawScientificCells: {},
    };
  }

  const firstBreak = cleanText.search(/\r?\n/);
  const firstLine = firstBreak >= 0 ? cleanText.slice(0, firstBreak) : cleanText;
  const delimiter = detectDelimiter(firstLine);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r') {
      if (cleanText[i + 1] === '\n') i += 1;
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else if (ch === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell !== '')) {
    rows.push(currentRow);
  }

  const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const rawScientificCells: Record<string, string> = {};
  const normalizedRows = rows.map((r, rIdx) => {
    const padded = r.length >= maxCols ? r : [...r, ...Array.from({ length: maxCols - r.length }, () => '')];
    padded.forEach((cell, cIdx) => {
      if (isScientificNotationText(cell)) {
        rawScientificCells[`${rIdx}:${cIdx}`] = cell;
      }
    });
    return padded;
  });

  return {
    sourceName,
    sheetNames: ['Sheet1'],
    activeSheet: 'Sheet1',
    rows: normalizedRows,
    rawScientificCells,
  };
}

export interface ScientificNotationWarning {
  rowIndex: number; // 0-based index in mapped customers list
  sheetRowNumber: number; // 1-based row number in original sheet
  customerCode: string;
  fullName: string;
  columnLabel: string;
  value: string;
}

export function buildCustomersFromMappedMatrix(params: {
  matrix: ParsedSheetMatrix;
  hasHeaderRow: boolean;
  mappings: ImportFieldKey[];
  fallbackYmd: string;
}): {
  customers: ImportedPdfCustomerInput[];
  scientificWarnings: ScientificNotationWarning[];
} {
  const { matrix, hasHeaderRow, mappings, fallbackYmd } = params;
  const headers = hasHeaderRow
    ? matrix.rows[0] || []
    : (matrix.rows[0] || []).map((_, idx) => `কলাম ${idx + 1}`);
  const startIdx = hasHeaderRow ? 1 : 0;

  const customers: ImportedPdfCustomerInput[] = [];
  const scientificWarnings: ScientificNotationWarning[] = [];

  for (let rIdx = startIdx; rIdx < matrix.rows.length; rIdx += 1) {
    const row = matrix.rows[rIdx];
    const joined = row.join(' ').trim().toLowerCase();
    if (!joined || joined.startsWith('মোট') || joined.startsWith('total')) {
      continue;
    }

    const record: Record<string, unknown> = {};
    const notesParts: string[] = [];
    const rowSciIssues: Array<{ colLabel: string; value: string }> = [];

    mappings.forEach((fieldKey, cIdx) => {
      if (fieldKey === 'ignore') return;
      const cellVal = (row[cIdx] ?? '').trim();
      if (!cellVal) return;

      const sciRaw = matrix.rawScientificCells[`${rIdx}:${cIdx}`];
      if (sciRaw || isScientificNotationText(cellVal)) {
        rowSciIssues.push({
          colLabel: headers[cIdx] || `কলাম ${cIdx + 1}`,
          value: sciRaw || cellVal,
        });
      }

      if (fieldKey === 'due') {
        const dueNum = Math.abs(parseSignedNumber(cellVal, 0));
        if (record.balance === undefined && dueNum > 0) {
          record.balance = -dueNum;
        }
      } else if (fieldKey === 'notes') {
        const headerLabel = (headers[cIdx] || '').trim();
        const isGenericNote = /^(notes?|remarks?|comment|নোট|মন্তব্য)$/i.test(headerLabel);
        notesParts.push(headerLabel && !isGenericNote ? `${headerLabel}: ${cellVal}` : cellVal);
      } else {
        record[fieldKey] = cellVal;
      }
    });

    const customerCode = toAsciiDigits(record.customer_code).trim();
    const pppoeUsername = String(record.pppoe_username || '').trim();
    const fullName = String(record.full_name || '').trim();

    if (!customerCode && !pppoeUsername && !fullName) {
      continue;
    }

    const resolvedCode = customerCode || `IMP-${customers.length + 1}`;
    const resolvedPppoe = pppoeUsername || resolvedCode;
    const resolvedName = fullName || resolvedPppoe;
    const statusText = String(record.status || '').trim().toLowerCase();
    const isDisabled =
      statusText === 'disabled' ||
      statusText === 'inactive' ||
      statusText.includes('বন্ধ') ||
      statusText.includes('off');

    const customerItem: ImportedPdfCustomerInput = {
      customer_code: resolvedCode,
      pppoe_username: resolvedPppoe,
      pppoe_password: String(record.pppoe_password || '').trim() || '123456',
      full_name: resolvedName,
      mobile: normalizeBangladeshiMobile(record.mobile),
      area: String(record.area || '').trim(),
      pop: String(record.pop || '').trim(),
      address: String(record.address || '').trim(),
      package_name: String(record.package_name || '').trim(),
      monthly_bill: Math.max(0, parseSignedNumber(record.monthly_bill, 0)),
      expiry_date: normalizeDateValue(record.expiry_date, fallbackYmd),
      balance: parseSignedNumber(record.balance, 0),
      status: isDisabled ? 'disabled' : 'active',
      notes: notesParts.join(' | ').trim(),
    };

    const currentCustomerIdx = customers.length;
    customers.push(customerItem);

    for (const issue of rowSciIssues) {
      scientificWarnings.push({
        rowIndex: currentCustomerIdx,
        sheetRowNumber: rIdx + 1,
        customerCode: resolvedCode,
        fullName: resolvedName,
        columnLabel: issue.colLabel,
        value: issue.value,
      });
    }
  }

  return { customers, scientificWarnings };
}

const SAMPLE_ROWS = [
  {
    'গ্রাহক আইডি': 'ISP-101',
    'PPPoE ইউজারনেম': 'rahim_101',
    'পাসওয়ার্ড': '123456',
    'নাম': 'মোঃ রহিম উদ্দিন',
    'মোবাইল': '01711000001',
    'এলাকা': 'সেনবাগ',
    'POP': 'মেইন POP',
    'ঠিকানা': 'বাজার রোড, বাসা ১২',
    'প্যাকেজ': '10Mbps',
    'মাসিক বিল': 500,
    'মেয়াদ': '2026-12-30',
    'ব্যালেন্স': 0,
    'স্ট্যাটাস': 'active',
    'নোট': '',
  },
  {
    'গ্রাহক আইডি': 'ISP-102',
    'PPPoE ইউজারনেম': 'karim_102',
    'পাসওয়ার্ড': '123456',
    'নাম': 'আব্দুল করিম',
    'মোবাইল': '01812000002',
    'এলাকা': 'ছাতারপাইয়া',
    'POP': 'ছাতারপাইয়া POP',
    'ঠিকানা': 'পশ্চিম পাড়া',
    'প্যাকেজ': '20Mbps',
    'মাসিক বিল': 800,
    'মেয়াদ': '2026-12-25',
    'ব্যালেন্স': -800,
    'স্ট্যাটাস': 'active',
    'নোট': '১ মাসের বকেয়া',
  },
];

export function downloadSampleSpreadsheet(format: 'xlsx' | 'csv') {
  const ws = XLSX.utils.json_to_sheet(SAMPLE_ROWS);
  if (format === 'xlsx') {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Customers');
    XLSX.writeFile(wb, 'netbill_sample_customers.xlsx');
    return;
  }
  const csv = `\uFEFF${XLSX.utils.sheet_to_csv(ws)}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'netbill_sample_customers.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
