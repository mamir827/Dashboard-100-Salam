import { PnlGranularity, PnlPeriodRecord } from '../types/portfolio';
import { generateId, toEnglishDigits } from './formatters';

type PnlMetricKey =
  | 'gmv'
  | 'orders'
  | 'aov'
  | 'nmv'
  | 'totalRevenueShare'
  | 'pc1'
  | 'pc2'
  | 'pc3'
  | 'ebitda';

const METRIC_ALIASES: Array<{ key: PnlMetricKey; patterns: RegExp[] }> = [
  {
    key: 'totalRevenueShare',
    patterns: [
      /total\s*rev(enue)?\s*share/i,
      /rev(enue)?\s*share/i,
      /تسهیم\s*درآمد/,
      /سهم\s*درآمد/,
      /درآمد\s*کل/,
    ],
  },
  {
    key: 'gmv',
    patterns: [/^gmv$/i, /\bgmv\b/i, /ارزش\s*ناخالص/, /فروش\s*کل/],
  },
  {
    key: 'orders',
    patterns: [/^orders?$/i, /\border\b/i, /تعداد\s*سفارش/, /^سفارش/],
  },
  {
    key: 'aov',
    patterns: [/^aov$/i, /\baov\b/i, /میانگین\s*سبد/, /متوسط\s*سفارش/],
  },
  {
    key: 'nmv',
    patterns: [/^nmv$/i, /\bnmv\b/i, /net\s*merchandise\s*val/i, /ارزش\s*خالص/],
  },
  {
    key: 'pc1',
    patterns: [/^pc\s*1$/i, /\bpc1\b/i, /profit\s*contribution\s*1/i],
  },
  {
    key: 'pc2',
    patterns: [/^pc\s*2$/i, /\bpc2\b/i, /profit\s*contribution\s*2/i],
  },
  {
    key: 'pc3',
    patterns: [/^pc\s*3$/i, /\bpc3\b/i, /profit\s*contribution\s*3/i],
  },
  {
    key: 'ebitda',
    patterns: [/ebitda/i, /ebidta/i, /سود\s*عملیاتی/],
  },
];

function matchMetricKey(rawLabel: string): PnlMetricKey | null {
  const cleaned = toEnglishDigits(rawLabel)
    .replace(/[_()\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;

  for (const item of METRIC_ALIASES) {
    if (item.patterns.some((re) => re.test(cleaned))) {
      return item.key;
    }
  }
  return null;
}

export function parsePnlNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  let str = toEnglishDigits(String(raw ?? '')).trim();
  if (!str || str === '-' || str === '—' || str === 'N/A' || str === 'n/a') {
    return 0;
  }
  // Accounting negative style: (1,234.5) => -1234.5
  let isNegative = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    isNegative = true;
    str = str.slice(1, -1);
  }
  // Handle RTL minus or trailing minus
  if (str.startsWith('−') || str.startsWith('-')) {
    isNegative = true;
    str = str.slice(1);
  }
  // Remove thousand separators, currency words, spaces, percent
  str = str
    .replace(/,/g, '')
    .replace(/٬/g, '')
    .replace(/٫/g, '.')
    .replace(/[^0-9.-]/g, '');

  const parsed = parseFloat(str);
  if (!Number.isFinite(parsed)) return 0;
  return isNegative ? -Math.abs(parsed) : parsed;
}

export function inferGranularity(periodLabel: string): PnlGranularity {
  const s = toEnglishDigits(periodLabel).toLowerCase();
  if (
    /\bw\d{1,2}\b/.test(s) ||
    /\bweek\b/.test(s) ||
    /\bwk\b/.test(s) ||
    s.includes('هفته') ||
    s.includes('هفتگی')
  ) {
    return 'weekly';
  }
  if (
    /\bq[1-4]\b/.test(s) ||
    s.includes('فصل') ||
    s.includes('بهار') ||
    s.includes('تابستان') ||
    s.includes('پاییز') ||
    s.includes('زمستان')
  ) {
    return 'quarterly';
  }
  if (/^(13|14)\d{2}$/.test(s.trim()) || /^20\d{2}$/.test(s.trim()) || s.includes('سال')) {
    return 'yearly';
  }
  return 'monthly';
}

function parseExplicitGranularity(raw: string, periodFallback: string): PnlGranularity {
  const g = toEnglishDigits(raw).toLowerCase();
  if (g.includes('week') || g.includes('هفت')) return 'weekly';
  if (g.includes('quarter') || g.includes('فصل')) return 'quarterly';
  if (g.includes('year') || g.includes('سال')) return 'yearly';
  if (g.includes('month') || g.includes('ماه')) return 'monthly';
  return inferGranularity(periodFallback);
}

function parseDelimitedGrid(text: string): string[][] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  // Detect TSV vs CSV based on first few lines
  const firstLine = normalized.split('\n')[0] ?? '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount >= commaCount && tabCount > 0 ? '\t' : ',';

  if (delimiter === '\t') {
    return normalized
      .split('\n')
      .map((line) => line.split('\t').map((cell) => cell.trim()));
  }

  // RFC-4180 compliant CSV parser supporting quoted commas & newlines
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' && !inQuotes) {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  rows.push(row);

  return rows.filter((r) => r.some((c) => c !== ''));
}

export interface ParsedPnlResult {
  records: PnlPeriodRecord[];
  layout: 'rows-as-periods' | 'rows-as-metrics';
  matchedMetrics: string[];
}

export function parsePnlFromDelimitedText(
  rawText: string,
  source: 'sheet' | 'manual' = 'sheet'
): ParsedPnlResult {
  const grid = parseDelimitedGrid(rawText);
  if (grid.length < 2) {
    throw new Error('داده شیت باید حداقل شامل یک ردیف عنوان و یک ردیف مقدار باشد.');
  }

  // Check Layout A: header row has >= 2 matched metric names
  let headerRowIdx = -1;
  let colMap = new Map<number, PnlMetricKey>();
  let periodColIdx = 0;
  let granularityColIdx = -1;
  let startDateColIdx = -1;
  let endDateColIdx = -1;

  for (let r = 0; r < Math.min(grid.length, 6); r++) {
    const row = grid[r];
    const tempMap = new Map<number, PnlMetricKey>();
    let foundPeriodIdx = -1;
    let foundGranIdx = -1;
    let foundStartIdx = -1;
    let foundEndIdx = -1;

    row.forEach((cell, cIdx) => {
      const m = matchMetricKey(cell);
      if (m) {
        tempMap.set(cIdx, m);
      } else {
        const lower = cell.toLowerCase();
        if (
          foundStartIdx === -1 &&
          (lower.includes('start') || lower.includes('from') || lower.includes('از تاریخ') || lower.includes('تاریخ شروع'))
        ) {
          foundStartIdx = cIdx;
        } else if (
          foundEndIdx === -1 &&
          (lower.includes('end') || lower === 'to' || lower.includes('تا تاریخ') || lower.includes('تاریخ پایان'))
        ) {
          foundEndIdx = cIdx;
        } else if (
          foundGranIdx === -1 &&
          (lower.includes('granularity') || lower.includes('نوع دوره') || lower.includes('نوع بازه'))
        ) {
          foundGranIdx = cIdx;
        } else if (
          foundPeriodIdx === -1 &&
          (lower.includes('period') ||
            lower.includes('date') ||
            lower.includes('week') ||
            lower.includes('month') ||
            lower.includes('دوره') ||
            lower.includes('هفته') ||
            lower.includes('ماه') ||
            lower.includes('فصل') ||
            lower.includes('تاریخ') ||
            lower.includes('بازه'))
        ) {
          foundPeriodIdx = cIdx;
        }
      }
    });

    if (tempMap.size >= 2) {
      headerRowIdx = r;
      colMap = tempMap;
      periodColIdx = foundPeriodIdx >= 0 ? foundPeriodIdx : 0;
      granularityColIdx = foundGranIdx;
      startDateColIdx = foundStartIdx;
      endDateColIdx = foundEndIdx;
      break;
    }
  }

  // Check Layout B: Financial Model Matrix (rows are metrics, columns are periods)
  const metricRowMap = new Map<number, PnlMetricKey>();
  let labelColIdx = 0;

  // Scan first 3 columns for metric names
  for (let c = 0; c < Math.min(3, grid[0]?.length ?? 1); c++) {
    const candidateMap = new Map<number, PnlMetricKey>();
    grid.forEach((row, rIdx) => {
      const m = matchMetricKey(row[c] ?? '');
      if (m) candidateMap.set(rIdx, m);
    });
    if (candidateMap.size > metricRowMap.size) {
      metricRowMap.clear();
      candidateMap.forEach((v, k) => metricRowMap.set(k, v));
      labelColIdx = c;
    }
  }

  // Prefer Layout B if more metric rows are found than column headers (or headerRowIdx wasn't found)
  if (metricRowMap.size >= 2 && metricRowMap.size > colMap.size) {
    // Find period header row (typically row above the first metric row with non-empty column headers)
    const firstMetricRow = Math.min(...Array.from(metricRowMap.keys()));
    let periodHeaderRowIdx = 0;
    let bestNonEmpty = -1;
    for (let r = 0; r <= Math.max(0, firstMetricRow - 1); r++) {
      const count = grid[r].slice(labelColIdx + 1).filter((c) => c.trim() !== '').length;
      if (count >= bestNonEmpty) {
        bestNonEmpty = count;
        periodHeaderRowIdx = r;
      }
    }

    const periodHeaders = grid[periodHeaderRowIdx] ?? [];
    // Also detect optional Start Date / End Date / Granularity rows in Layout B
    let startRowIdx = -1;
    let endRowIdx = -1;
    let granRowIdx = -1;
    grid.forEach((row, rIdx) => {
      const lbl = (row[labelColIdx] ?? '').toLowerCase();
      if (startRowIdx === -1 && (lbl.includes('start') || lbl.includes('از تاریخ') || lbl.includes('تاریخ شروع'))) {
        startRowIdx = rIdx;
      } else if (endRowIdx === -1 && (lbl.includes('end') || lbl.includes('تا تاریخ') || lbl.includes('تاریخ پایان'))) {
        endRowIdx = rIdx;
      } else if (granRowIdx === -1 && (lbl.includes('granularity') || lbl.includes('نوع دوره'))) {
        granRowIdx = rIdx;
      }
    });

    const records: PnlPeriodRecord[] = [];
    const maxCols = Math.max(...grid.map((r) => r.length));

    for (let c = labelColIdx + 1; c < maxCols; c++) {
      const periodName = (periodHeaders[c] ?? '').trim();
      if (!periodName) continue;
      const lowerP = periodName.toLowerCase();
      if (
        lowerP === 'total' ||
        lowerP === 'sum' ||
        lowerP === 'مجموع' ||
        lowerP === 'جمع کل' ||
        lowerP === 'unit' ||
        lowerP === 'واحد'
      ) {
        continue;
      }

      const rawGran = granRowIdx >= 0 ? (grid[granRowIdx]?.[c] ?? '') : '';
      const rec: PnlPeriodRecord = {
        id: generateId('pnl'),
        period: periodName,
        granularity: parseExplicitGranularity(rawGran, periodName),
        ...(startRowIdx >= 0 && grid[startRowIdx]?.[c]?.trim()
          ? { startDate: grid[startRowIdx][c].trim() }
          : {}),
        ...(endRowIdx >= 0 && grid[endRowIdx]?.[c]?.trim()
          ? { endDate: grid[endRowIdx][c].trim() }
          : {}),
        gmv: 0,
        orders: 0,
        aov: 0,
        nmv: 0,
        totalRevenueShare: 0,
        pc1: 0,
        pc2: 0,
        pc3: 0,
        ebitda: 0,
        source,
      };

      let hasAnyValue = false;
      metricRowMap.forEach((metricKey, rIdx) => {
        const rawCell = grid[rIdx]?.[c] ?? '';
        if (rawCell.trim() !== '') hasAnyValue = true;
        rec[metricKey] = parsePnlNumber(rawCell);
      });

      if (hasAnyValue) {
        records.push(rec);
      }
    }

    if (records.length === 0) {
      throw new Error('هیچ ستون دوره زمانی معتبری در مدل مالی شیت یافت نشد.');
    }

    return {
      records,
      layout: 'rows-as-metrics',
      matchedMetrics: Array.from(new Set(metricRowMap.values())),
    };
  }

  // Fallback to Layout A
  if (headerRowIdx >= 0 && colMap.size >= 2) {
    const records: PnlPeriodRecord[] = [];
    for (let r = headerRowIdx + 1; r < grid.length; r++) {
      const row = grid[r];
      const periodName = (row[periodColIdx] ?? '').trim();
      if (!periodName) continue;
      const lowerP = periodName.toLowerCase();
      if (lowerP === 'total' || lowerP === 'sum' || lowerP === 'جمع کل') continue;

      const rawGran = granularityColIdx >= 0 ? (row[granularityColIdx] ?? '') : '';
      const gran = parseExplicitGranularity(rawGran, periodName);

      const rec: PnlPeriodRecord = {
        id: generateId('pnl'),
        period: periodName,
        granularity: gran,
        ...(startDateColIdx >= 0 && row[startDateColIdx]?.trim()
          ? { startDate: row[startDateColIdx].trim() }
          : {}),
        ...(endDateColIdx >= 0 && row[endDateColIdx]?.trim()
          ? { endDate: row[endDateColIdx].trim() }
          : {}),
        gmv: 0,
        orders: 0,
        aov: 0,
        nmv: 0,
        totalRevenueShare: 0,
        pc1: 0,
        pc2: 0,
        pc3: 0,
        ebitda: 0,
        source,
      };

      colMap.forEach((metricKey, cIdx) => {
        rec[metricKey] = parsePnlNumber(row[cIdx] ?? '');
      });

      records.push(rec);
    }

    if (records.length === 0) {
      throw new Error('ردیف داده‌ای برای دوره‌های زمانی P&L یافت نشد.');
    }

    return {
      records,
      layout: 'rows-as-periods',
      matchedMetrics: Array.from(new Set(colMap.values())),
    };
  }

  throw new Error(
    'ستون‌ها یا ردیف‌های شاخص P&L (مانند GMV, Order, AOV, NMV, Total Revenue Share, PC1, PC2, PC3, EBITDA) در فایل/شیت شناسایی نشدند.'
  );
}

export const PNL_SAMPLE_CSV = `Period,Granularity,Start Date,End Date,GMV,Order,AOV,NMV,Total Revenue Share,PC1,PC2,PC3,EBITDA
هفته اول فروردین,هفتگی,1403/01/01,1403/01/07,310,620,0.5,275,25,18,12,6,3
1403-01,ماهانه,1403/01/01,1403/01/31,1200,2400,0.5,1050,96,72,48,25,12
1403-02,ماهانه,1403/02/01,1403/02/31,1550,2950,0.53,1360,124,95,62,38,21`;
