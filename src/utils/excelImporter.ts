import type {Branch, CurrencyCode, PaymentMethod} from '../types/erp';

export interface ExcelColumnDef {
  key: string;
  label: string;
  aliases?: string[];
  required?: boolean;
  example?: string | number;
}

export interface InvalidExcelRow {
  rowIndex: number;
  errors: string[];
  preview: string;
}

export interface ExcelParseResult<T> {
  totalRows: number;
  validRecords: T[];
  invalidRows: InvalidExcelRow[];
  detectedHeaders: string[];
  matchedColumnsCount: number;
}

export function normalizeHeaderText(raw: string): string {
  return String(raw ?? '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[*:_/\\-]+/g, ' ')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\u0640/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function toAsciiDigits(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function normalizeExcelString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  return toAsciiDigits(val).trim();
}

export function parseExcelNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : fallback;
  }
  const cleaned = toAsciiDigits(val)
    .replace(/[,،\s]/g, '')
    .replace(/[^\d.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return fallback;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseExcelDateISO(val: unknown, fallbackISO?: string): string {
  const defaultDate = fallbackISO || new Date().toISOString().slice(0, 10);
  if (val === null || val === undefined || val === '') return defaultDate;

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 90000) {
    const ms = Math.round((val - 25569) * 86400 * 1000);
    const dt = new Date(ms);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }

  const str = toAsciiDigits(val).trim();
  if (!str) return defaultDate;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }

  const timestamp = Date.parse(str);
  if (!Number.isNaN(timestamp)) {
    return new Date(timestamp).toISOString().slice(0, 10);
  }

  return defaultDate;
}

export function parseCurrencyCode(
  val: unknown,
  fallback: CurrencyCode = 'YER_NEW',
  allowed?: CurrencyCode[]
): CurrencyCode {
  const raw = normalizeHeaderText(toAsciiDigits(val));
  let resolved: CurrencyCode = fallback;
  if (!raw) {
    resolved = fallback;
  } else if (raw.includes('usd') || raw.includes('دولار') || raw.includes('$')) {
    resolved = 'USD';
  } else if (raw.includes('sar') || raw.includes('سعودي') || raw.includes('ر س')) {
    resolved = 'SAR';
  } else if (
    raw.includes('yer_new') ||
    raw.includes('yer new') ||
    raw.includes('جديد') ||
    raw.includes('عدن') ||
    raw.includes('جنوب')
  ) {
    resolved = 'YER_NEW';
  } else if (
    raw.includes('yer') ||
    raw.includes('يمني') ||
    raw.includes('قديم') ||
    raw.includes('صنعاء') ||
    raw.includes('شمال') ||
    raw.includes('ر ي')
  ) {
    resolved = 'YER';
  }
  if (allowed && allowed.length > 0 && !allowed.includes(resolved)) {
    return allowed.includes(fallback) ? fallback : allowed[0];
  }
  return resolved;
}

export function parsePaymentMethodInput(val: unknown): PaymentMethod {
  const raw = normalizeHeaderText(toAsciiDigits(val));
  if (raw.includes('اجل') || raw.includes('ذمه') || raw.includes('credit')) return 'آجل';
  if (raw.includes('تحويل') || raw.includes('بنك') || raw.includes('حواله') || raw.includes('transfer')) {
    return 'تحويل';
  }
  return 'نقدي';
}

export function resolveBranchByInput(
  val: unknown,
  branches: Branch[],
  fallbackBranchId?: string
): Branch | undefined {
  const query = normalizeHeaderText(toAsciiDigits(val));
  if (query) {
    const exact = branches.find(
      (b) =>
        normalizeHeaderText(b.id) === query ||
        normalizeHeaderText(b.code) === query ||
        normalizeHeaderText(b.name) === query ||
        normalizeHeaderText(b.city) === query
    );
    if (exact) return exact;

    const partial = branches.find(
      (b) =>
        normalizeHeaderText(b.name).includes(query) ||
        query.includes(normalizeHeaderText(b.city)) ||
        normalizeHeaderText(b.code).includes(query)
    );
    if (partial) return partial;
  }

  if (fallbackBranchId && fallbackBranchId !== 'ALL') {
    return branches.find((b) => b.id === fallbackBranchId) || branches[0];
  }
  return branches[0];
}

export async function downloadExcelTemplateRTL(
  filename: string,
  sheetName: string,
  columns: ExcelColumnDef[],
  extraSampleRows: Array<Array<string | number>> = []
): Promise<void> {
  const XLSX = await import('xlsx');
  const headers = columns.map((c) => c.label);
  const firstSample = columns.map((c) => c.example ?? '');
  const hasAnyExample = firstSample.some((v) => String(v).trim() !== '');
  const rows = [
    ...(hasAnyExample ? [firstSample] : []),
    ...extraSampleRows,
  ];

  const aoa = [headers, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet['!views'] = [{RTL: true}];
  worksheet['!cols'] = columns.map((c, idx) => {
    const maxLen = Math.max(
      c.label.length,
      ...rows.map((r) => String(r[idx] ?? '').length)
    );
    return {wch: Math.min(Math.max(maxLen + 5, 16), 40)};
  });

  const workbook = XLSX.utils.book_new();
  workbook.Workbook = {Views: [{RTL: true}]};
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export async function parseExcelWorkbookFile<T>(
  file: File,
  columns: ExcelColumnDef[],
  mapRow: (cells: Record<string, unknown>, rowIndex: number) => {record?: T; errors: string[]}
): Promise<ExcelParseResult<T>> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const isCsv = file.name.toLowerCase().endsWith('.csv');
  const workbook = isCsv
    ? XLSX.read(new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, ''), {type: 'string', cellDates: true})
    : XLSX.read(buffer, {type: 'array', cellDates: true});
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('ملف Excel فارغ ولا يحتوي على أي أوراق عمل');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {header: 1, defval: ''});

  // Scan first 15 rows to locate the true column header row (handles both plain templates & formatted letterhead exports)
  let headerRowIdx = -1;
  let bestMatchScore = 0;
  const maxScan = Math.min(matrix.length, 15);
  for (let r = 0; r < maxScan; r++) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;
    const normRow = row.map((cell) => normalizeHeaderText(String(cell ?? '').trim()));
    let score = 0;
    for (const col of columns) {
      const candidates = [col.label, col.key, ...(col.aliases || [])].map(normalizeHeaderText);
      if (normRow.some((h) => h && (candidates.includes(h) || candidates.some((c) => c.length >= 3 && (h.includes(c) || c.includes(h)))))) {
        score += 1;
      }
    }
    if (score > bestMatchScore) {
      bestMatchScore = score;
      headerRowIdx = r;
    }
  }
  if (headerRowIdx < 0 || bestMatchScore < 2) {
    headerRowIdx = matrix.findIndex(
      (row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== '')
    );
  }
  if (headerRowIdx < 0) {
    throw new Error('تعذر العثور على صف عناوين الأعمدة في ملف Excel');
  }

  const rawHeaders = (matrix[headerRowIdx] || []).map((cell) => String(cell ?? '').trim());
  const normalizedHeaders = rawHeaders.map((h) => normalizeHeaderText(h));

  // Match each defined column key to a column index in the uploaded sheet
  const colIndexByKey = new Map<string, number>();
  for (const col of columns) {
    const candidates = [col.label, col.key, ...(col.aliases || [])].map(normalizeHeaderText);
    const exactIdx = normalizedHeaders.findIndex((h) => h && candidates.includes(h));
    if (exactIdx >= 0) {
      colIndexByKey.set(col.key, exactIdx);
      continue;
    }
    const fuzzyIdx = normalizedHeaders.findIndex(
      (h) => h && candidates.some((cand) => cand.length >= 3 && (h.includes(cand) || cand.includes(h)))
    );
    if (fuzzyIdx >= 0) {
      colIndexByKey.set(col.key, fuzzyIdx);
    }
  }

  const validRecords: T[] = [];
  const invalidRows: InvalidExcelRow[] = [];
  let totalRows = 0;

  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    const isEmpty = row.every((cell) => String(cell ?? '').trim() === '');
    if (isEmpty) continue;

    // Skip footer total rows if the user re-imports an exported sheet
    const firstNonEmpty = String(row.find((cell) => String(cell ?? '').trim() !== '') ?? '').trim();
    if (
      firstNonEmpty.startsWith('الإجمالي') ||
      firstNonEmpty.startsWith('إجمالي ') ||
      firstNonEmpty.startsWith('المجموع')
    ) {
      continue;
    }

    totalRows += 1;
    const cells: Record<string, unknown> = {};
    for (const col of columns) {
      const idx = colIndexByKey.get(col.key);
      cells[col.key] = idx !== undefined ? row[idx] ?? '' : '';
    }

    const mapped = mapRow(cells, i + 1);
    if (mapped.errors.length === 0 && mapped.record) {
      validRecords.push(mapped.record);
    } else {
      invalidRows.push({
        rowIndex: i + 1,
        errors: mapped.errors.length > 0 ? mapped.errors : ['بيانات غير مكتملة في الصف'],
        preview: row
          .slice(0, 4)
          .map((c) => String(c ?? '').trim())
          .filter(Boolean)
          .join(' | '),
      });
    }
  }

  return {
    totalRows,
    validRecords,
    invalidRows,
    detectedHeaders: rawHeaders.filter(Boolean),
    matchedColumnsCount: colIndexByKey.size,
  };
}
