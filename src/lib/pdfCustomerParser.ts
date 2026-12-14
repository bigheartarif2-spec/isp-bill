import { GlobalWorkerOptions, getDocument, type PDFPageProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ImportedPdfCustomerInput } from './firestoreService';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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

export function normalizePdfDate(raw: unknown, fallbackYmd: string): string {
  const s = toAsciiDigits(raw).trim();
  if (!s) return fallbackYmd;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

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

  return fallbackYmd;
}

function parseSignedNumber(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const cleaned = toAsciiDigits(raw).replace(/[,৳\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function isCanvasMostlyBlank(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const stepX = Math.max(1, Math.floor(width / 40));
  const stepY = Math.max(1, Math.floor(height / 40));
  const imageData = ctx.getImageData(0, 0, width, height).data;
  let nonWhite = 0;
  let sampled = 0;

  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      sampled += 1;
      const idx = (y * width + x) * 4;
      const r = imageData[idx];
      const g = imageData[idx + 1];
      const b = imageData[idx + 2];
      const a = imageData[idx + 3];
      if (a > 10 && (r < 245 || g < 245 || b < 245)) {
        nonWhite += 1;
      }
    }
  }
  return sampled > 0 && nonWhite / sampled < 0.002;
}

async function extractTextHint(page: PDFPageProxy): Promise<string> {
  try {
    const textContent = await page.getTextContent();
    const parts: string[] = [];
    for (const item of textContent.items) {
      if ('str' in item && typeof item.str === 'string' && item.str.trim()) {
        parts.push(item.str.trim());
      }
    }
    return parts.join(' ');
  } catch {
    return '';
  }
}

async function renderPageToJpeg(page: PDFPageProxy): Promise<{
  imageBase64: string;
  isBlank: boolean;
}> {
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(2.1, Math.max(1.35, 1500 / Math.max(baseViewport.width, 400)));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('ক্যানভাস রেন্ডারিং শুরু করা যায়নি।');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  if (isCanvasMostlyBlank(ctx, canvas.width, canvas.height)) {
    canvas.width = 0;
    canvas.height = 0;
    return { imageBase64: '', isBlank: true };
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  canvas.width = 0;
  canvas.height = 0;
  const commaIdx = dataUrl.indexOf(',');
  return {
    imageBase64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
    isBlank: false,
  };
}

function normalizeExtractedRow(
  raw: Record<string, unknown>,
  fallbackYmd: string,
  rowIndex: number
): ImportedPdfCustomerInput | null {
  const customerCode = toAsciiDigits(raw.customer_code).trim();
  const pppoeUsername = String(raw.pppoe_username || '').trim();
  const fullName = String(raw.full_name || '').trim();

  if (!customerCode && !pppoeUsername && !fullName) {
    return null;
  }

  const address = String(raw.address || '').trim();
  const areaRaw = String(raw.area || '').trim();
  const addressParts = address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const derivedArea = areaRaw || (addressParts.length > 0 ? addressParts[addressParts.length - 1] : 'সাধারণ');

  const statusText = String(raw.status || '').trim().toLowerCase();
  const isDisabled =
    statusText === 'disabled' ||
    statusText === 'inactive' ||
    statusText.includes('বন্ধ') ||
    statusText.includes('off');

  const mobileClean = toAsciiDigits(raw.mobile).replace(/[^\d+]/g, '').trim() || '01700000000';
  const resolvedCode = customerCode || `PDF-${rowIndex + 1}`;
  const resolvedPppoe = pppoeUsername || resolvedCode;
  const resolvedName = fullName || resolvedPppoe;

  return {
    customer_code: resolvedCode,
    pppoe_username: resolvedPppoe,
    pppoe_password: '123456',
    full_name: resolvedName,
    mobile: mobileClean,
    area: derivedArea,
    address,
    package_name: String(raw.package_name || '').trim() || '30Mbps-Mac',
    monthly_bill: Math.max(0, parseSignedNumber(raw.monthly_bill, 0)),
    expiry_date: normalizePdfDate(raw.expiry_date, fallbackYmd),
    balance: parseSignedNumber(raw.balance, 0),
    status: isDisabled ? 'disabled' : 'active',
    notes: String(raw.notes || '').trim(),
  };
}

export interface PdfParseProgress {
  completedPages: number;
  totalPages: number;
  extractedCount: number;
  currentPage: number;
}

export async function parsePdfFileToCustomers(params: {
  file: File;
  fallbackYmd: string;
  signal?: AbortSignal;
  onProgress?: (progress: PdfParseProgress) => void;
}): Promise<ImportedPdfCustomerInput[]> {
  const { file, fallbackYmd, signal, onProgress } = params;
  const buffer = await file.arrayBuffer();
  const loadingTask = getDocument({ data: new Uint8Array(buffer) });
  const pdfDoc = await loadingTask.promise;

  const totalPages = pdfDoc.numPages;
  if (totalPages === 0) {
    throw new Error('PDF ফাইলটিতে কোনো পৃষ্ঠা পাওয়া যায়নি।');
  }

  const pageResults: Array<Array<Record<string, unknown>>> = Array.from(
    { length: totalPages },
    () => []
  );

  let nextPage = 1;
  let completedPages = 0;
  let runningCount = 0;
  const concurrency = Math.min(2, totalPages);

  async function worker() {
    while (true) {
      if (signal?.aborted) {
        throw new Error('PDF বিশ্লেষণ বাতিল করা হয়েছে।');
      }
      const pageNum = nextPage;
      nextPage += 1;
      if (pageNum > totalPages) break;

      const page = await pdfDoc.getPage(pageNum);
      const [{ imageBase64, isBlank }, textHint] = await Promise.all([
        renderPageToJpeg(page),
        extractTextHint(page),
      ]);
      page.cleanup();

      if (!isBlank && imageBase64) {
        const res = await fetch('/api/import-pdf/parse-page', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            mimeType: 'image/jpeg',
            pageNumber: pageNum,
            textHint,
          }),
          signal,
        });

        const rawText = await res.text();
        let json: { customers?: unknown[]; error?: string } = {};
        try {
          json = rawText ? (JSON.parse(rawText) as { customers?: unknown[]; error?: string }) : {};
        } catch {
          throw new Error(
            res.ok
              ? `পৃষ্ঠা ${pageNum} এর সার্ভার উত্তর পড়া যায়নি।`
              : `পৃষ্ঠা ${pageNum} বিশ্লেষণ ব্যর্থ (${res.status})। সার্ভারে API কনফিগারেশন বা GEMINI_API_KEY যাচাই করুন।`
          );
        }

        if (!res.ok) {
          throw new Error(json.error || `পৃষ্ঠা ${pageNum} বিশ্লেষণ ব্যর্থ হয়েছে (${res.status})।`);
        }

        const rows = Array.isArray(json.customers)
          ? (json.customers.filter((r) => r && typeof r === 'object') as Array<Record<string, unknown>>)
          : [];
        pageResults[pageNum - 1] = rows;
        runningCount += rows.length;
      }

      completedPages += 1;
      onProgress?.({
        completedPages,
        totalPages,
        extractedCount: runningCount,
        currentPage: pageNum,
      });
    }
  }

  try {
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  } finally {
    await loadingTask.destroy();
  }

  const normalized: ImportedPdfCustomerInput[] = [];
  let rowIdx = 0;
  for (const pageRows of pageResults) {
    for (const raw of pageRows) {
      const item = normalizeExtractedRow(raw, fallbackYmd, rowIdx);
      if (item) {
        normalized.push(item);
        rowIdx += 1;
      }
    }
  }

  return normalized;
}

function detectCsvDelimiter(firstLine: string): string {
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestCount = -1;
  for (const delim of candidates) {
    const count = firstLine.split(delim).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return best;
}

function parseCsvRows(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, '');
  const firstBreak = cleanText.search(/\r?\n/);
  const firstLine = firstBreak >= 0 ? cleanText.slice(0, firstBreak) : cleanText;
  const delimiter = detectCsvDelimiter(firstLine);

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

  return rows;
}

type CsvFieldKey =
  | 'customer_code'
  | 'pppoe_username'
  | 'pppoe_password'
  | 'full_name'
  | 'mobile'
  | 'package_name'
  | 'address'
  | 'area'
  | 'expiry_date'
  | 'monthly_bill'
  | 'balance'
  | 'due'
  | 'status'
  | 'notes';

function matchCsvHeader(header: string): CsvFieldKey | null {
  const h = header.toLowerCase().replace(/[\s_\-]+/g, ' ').trim();
  if (!h) return null;

  if (/^(id|code|customer ?code|customer ?id|client ?id|cid|আইডি|কোড|গ্রাহক আইডি)$/.test(h)) {
    return 'customer_code';
  }
  if (/^(pppoe|pppoe ?username|pppoe ?id|username|user ?name|user|login|ইউজার|ইউজারনেম)$/.test(h)) {
    return 'pppoe_username';
  }
  if (/^(password|pppoe ?password|pass|পাসওয়ার্ড)$/.test(h)) {
    return 'pppoe_password';
  }
  if (/^(name|full ?name|customer ?name|client ?name|subscriber|নাম|গ্রাহকের নাম|গ্রাহক)$/.test(h)) {
    return 'full_name';
  }
  if (/^(mobile|mobile ?no|phone|phone ?no|contact|cell|মোবাইল|ফোন|নম্বর)$/.test(h)) {
    return 'mobile';
  }
  if (/^(package|package ?name|plan|profile|প্যাকেজ)$/.test(h)) {
    return 'package_name';
  }
  if (/^(area|zone|এলাকা|জোন)$/.test(h)) {
    return 'area';
  }
  if (/^(address|location|ঠিকানা)$/.test(h)) {
    return 'address';
  }
  if (/^(expiry|expiry ?date|expire|valid ?till|validity|exp ?date|মেয়াদ)$/.test(h)) {
    return 'expiry_date';
  }
  if (/^(bill|monthly ?bill|monthly|fee|price|rate|মাসিক বিল|বিল)$/.test(h)) {
    return 'monthly_bill';
  }
  if (/^(balance|ব্যালেন্স)$/.test(h)) {
    return 'balance';
  }
  if (/^(due|বকেয়া)$/.test(h)) {
    return 'due';
  }
  if (/^(status|state|স্ট্যাটাস|অবস্থা)$/.test(h)) {
    return 'status';
  }
  if (/^(notes?|remarks?|নোট|মন্তব্য)$/.test(h)) {
    return 'notes';
  }
  return null;
}

function normalizeBangladeshiMobile(raw: unknown): string {
  const cleaned = toAsciiDigits(raw).replace(/[^\d+]/g, '').trim();
  if (!cleaned) return '01700000000';
  // Restore leading 0 if Excel stripped it from an 11-digit 01XXXXXXXXX number
  if (/^1[3-9]\d{8}$/.test(cleaned)) {
    return `0${cleaned}`;
  }
  return cleaned;
}

export async function parseCsvFileToCustomers(params: {
  file: File;
  fallbackYmd: string;
}): Promise<ImportedPdfCustomerInput[]> {
  const { file, fallbackYmd } = params;
  const text = await file.text();
  const rows = parseCsvRows(text);
  if (rows.length === 0) {
    return [];
  }

  const headerCandidates = rows[0].map((cell) => matchCsvHeader(cell));
  const matchedHeadersCount = headerCandidates.filter(Boolean).length;
  const hasHeaderRow = matchedHeadersCount >= 2;
  const dataRows = hasHeaderRow ? rows.slice(1) : rows;

  const parsed: ImportedPdfCustomerInput[] = [];
  for (let i = 0; i < dataRows.length; i += 1) {
    const row = dataRows[i];
    const joined = row.join(' ').trim().toLowerCase();
    if (!joined || joined.startsWith('মোট') || joined.startsWith('total')) {
      continue;
    }

    const record: Record<string, unknown> = {};
    if (hasHeaderRow) {
      headerCandidates.forEach((fieldKey, colIdx) => {
        if (!fieldKey) return;
        const cellVal = row[colIdx] ?? '';
        if (fieldKey === 'due') {
          const dueNum = Math.abs(parseSignedNumber(cellVal, 0));
          if (record.balance === undefined && dueNum > 0) {
            record.balance = -dueNum;
          }
        } else {
          record[fieldKey] = cellVal;
        }
      });
    } else {
      // Positional fallback for headerless exports:
      // [code, pppoe, name, mobile, package, address, expiry, bill, balance, status]
      const offset = /^\d{1,4}$/.test(toAsciiDigits(row[0]).trim()) && row.length >= 9 ? 1 : 0;
      record.customer_code = row[offset] ?? '';
      record.pppoe_username = row[offset + 1] ?? '';
      record.full_name = row[offset + 2] ?? '';
      record.mobile = row[offset + 3] ?? '';
      record.package_name = row[offset + 4] ?? '';
      record.address = row[offset + 5] ?? '';
      record.expiry_date = row[offset + 6] ?? '';
      record.monthly_bill = row[offset + 7] ?? 0;
      record.balance = row[offset + 8] ?? 0;
      record.status = row[offset + 9] ?? 'active';
    }

    record.mobile = normalizeBangladeshiMobile(record.mobile);
    const normalized = normalizeExtractedRow(record, fallbackYmd, parsed.length);
    if (normalized) {
      if (typeof record.pppoe_password === 'string' && record.pppoe_password.trim()) {
        normalized.pppoe_password = record.pppoe_password.trim();
      }
      parsed.push(normalized);
    }
  }

  return parsed;
}
