import {
  CapTableColumn,
  LIFECYCLE_STAGES,
  LifecycleStage,
} from '../types/portfolio';

export const CAP_TABLE_PALETTE = [
  '#0F172A', // Slate 900 - تیم کارآفرین
  '#EA580C', // Basalam Orange - باسلام
  '#0284C7', // Sky 600 - STF
  '#059669', // Emerald 600
  '#7C3AED', // Violet 600
  '#D97706', // Amber 600
  '#E11D48', // Rose 600
];

export function createDefaultCapTable(): CapTableColumn[] {
  return [
    {
      id: 'founders',
      label: 'تیم کارآفرین',
      color: CAP_TABLE_PALETTE[0],
      percentage: 70,
      shareholders: [],
    },
    {
      id: 'basalam',
      label: 'باسلام',
      color: CAP_TABLE_PALETTE[1],
      percentage: 20,
      shareholders: [],
    },
    {
      id: 'stf',
      label: 'STF',
      color: CAP_TABLE_PALETTE[2],
      percentage: 10,
      shareholders: [],
    },
  ];
}

export function toEnglishDigits(input: string): string {
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  return input
    .replace(/[۰-۹]/g, (d) => String(persianDigits.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)));
}

export function parseNumericValue(value: unknown, fallback = 0): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === 'string') {
    const cleaned = toEnglishDigits(value)
      .replace(/[,٬\s%٪]/g, '')
      .replace(/[^\d.-]/g, '');
    if (!cleaned || cleaned === '-' || cleaned === '.') return fallback;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function formatNumber(value: number | string | undefined | null, maximumFractionDigits = 1): string {
  const num = typeof value === 'number' ? value : parseNumericValue(value, 0);
  return new Intl.NumberFormat('fa-IR', {
    maximumFractionDigits,
  }).format(num);
}

export function formatCurrencyMillion(value: number | undefined | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '۰';
  return new Intl.NumberFormat('fa-IR', {
    maximumFractionDigits: 1,
  }).format(value);
}

export function normalizeStage(rawStage: unknown): LifecycleStage {
  const text = String(rawStage ?? '').toLowerCase().trim();
  if (!text) return 'Watch list';
  if (text.includes('exit') || text.includes('خروج') || text.startsWith('5') || text.startsWith('۵')) {
    return 'Exit';
  }
  if (text.includes('portfolio') || text.includes('پرتفوی') || text.startsWith('4') || text.startsWith('۴')) {
    return 'Portfolio';
  }
  if (text.includes('contract') || text.includes('قرارداد') || text.startsWith('3') || text.startsWith('۳')) {
    return 'Contract';
  }
  if (text.includes('negotiate') || text.includes('مذاکره') || text.startsWith('2') || text.startsWith('۲')) {
    return 'Negotiate';
  }
  return 'Watch list';
}

export function getStageMeta(stage: LifecycleStage) {
  return LIFECYCLE_STAGES.find((s) => s.key === stage) ?? LIFECYCLE_STAGES[0];
}

export function normalizeSource(rawSource: unknown): string {
  const text = String(rawSource ?? '').trim();
  if (!text) return 'Capex';
  const lower = text.toLowerCase();
  if (lower.includes('external') || lower.includes('venture') || lower.includes('خارجی')) {
    return 'External-Venture';
  }
  if (lower.includes('capex')) {
    return 'Capex';
  }
  return text;
}

export function normalizeInjectionType(rawInjection: unknown): string {
  const text = String(rawInjection ?? '').trim();
  if (!text) return 'Cash';
  const lower = text.toLowerCase();
  if (lower.includes('non') || lower.includes('غیر')) {
    return 'non-Cash';
  }
  if (lower.includes('cash') || lower.includes('نقد')) {
    return 'Cash';
  }
  return text;
}

export function extractDriveFileId(url: string): string {
  if (!url) return '';
  const matchD = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (matchD?.[1]) return matchD[1];
  const matchId = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId?.[1]) return matchId[1];
  const matchFolders = url.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (matchFolders?.[1]) return matchFolders[1];
  return '';
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function getBasalamEquity(capTable: CapTableColumn[]): number {
  const col = capTable.find(
    (c) =>
      c.id === 'basalam' ||
      c.label.includes('باسلام') ||
      c.label.toLowerCase().includes('basalam')
  );
  return col ? col.percentage : 0;
}

export function normalizePersianMatch(input: string): string {
  return toEnglishDigits(input)
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function doesMomentBelongToTeam(
  moment: { teamId?: string; teamName?: string },
  team: { id: string; name: string }
): boolean {
  if (moment.teamId && moment.teamId.trim() && moment.teamId.trim() === team.id.trim()) {
    return true;
  }
  const mName = normalizePersianMatch(moment.teamName ?? '');
  const tName = normalizePersianMatch(team.name ?? '');
  if (!mName || !tName) return false;
  if (mName === tName) return true;

  // Match parenthetical variants like "هوش گستر" <-> "هوش گستر (هوش کد)"
  const tBase = normalizePersianMatch(tName.replace(/\(.*?\)/g, ''));
  const mBase = normalizePersianMatch(mName.replace(/\(.*?\)/g, ''));
  return Boolean(tBase && mBase && tBase === mBase);
}
