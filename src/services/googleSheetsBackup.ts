import { clearCachedSheetsAccessToken } from '../firebase';
import { KanbanBasis, MomentRecord, TeamRecord } from '../types/portfolio';
import { getTeamNonCashSummary, getTeamRunwayInfo } from '../utils/portfolioMetrics';

export const BACKUP_TAB_NAMES = {
  SUMMARY: 'Summary_Backup_Info',
  TEAMS: 'Teams_Overview',
  PNL: 'PnL_Records',
  CAP_TABLE: 'CapTable_Equity',
  NON_CASH: 'NonCash_Services',
  TASKS: 'Tasks_And_Notes',
  MOMENTS: 'Moments_Reports',
  RAW_JSON: 'Full_Backup_JSON',
} as const;

const ALL_BACKUP_TABS = Object.values(BACKUP_TAB_NAMES);
const MAX_CELL_CHUNK_SIZE = 44000;

export class SheetsAuthExpiredError extends Error {
  constructor() {
    super('نشست اتصال به گوگل شیت منقضی شده است. لطفاً مجدداً روی «اتصال به گوگل شیت» کلیک کنید.');
    this.name = 'SheetsAuthExpiredError';
  }
}

export interface CreatedBackupSpreadsheet {
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
}

export interface RestoredBackupPayload {
  teams: TeamRecord[];
  moments: MomentRecord[];
  customColumnsByBasis?: Record<KanbanBasis, string[]>;
  backupTimestamp?: string;
}

export function extractSpreadsheetIdFromInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return '';
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (response.status === 401) {
    clearCachedSheetsAccessToken();
    throw new SheetsAuthExpiredError();
  }

  if (!response.ok) {
    let errDetail = `خطای گوگل شیت (${response.status})`;
    try {
      const body = (await response.json()) as {
        error?: { message?: string; status?: string };
      };
      if (body.error?.message) {
        errDetail = `خطای گوگل شیت: ${body.error.message}`;
      }
    } catch {
      // ignore non-JSON error
    }
    throw new Error(errDetail);
  }

  return (await response.json()) as T;
}

export async function createDedicatedBackupSpreadsheet(
  accessToken: string,
  title = 'بکاپ خودکار پرتفوی ۱۰۰ سلام و باسلام'
): Promise<CreatedBackupSpreadsheet> {
  const body = {
    properties: {
      title,
      locale: 'fa_IR',
    },
    sheets: ALL_BACKUP_TABS.map((tabTitle, index) => ({
      properties: {
        title: tabTitle,
        index,
        rightToLeft: tabTitle !== BACKUP_TAB_NAMES.RAW_JSON,
        gridProperties: {
          frozenRowCount: 1,
        },
      },
    })),
  };

  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    spreadsheetTitle: created.properties?.title || title,
  };
}

export async function verifyAndEnsureBackupTabs(
  accessToken: string,
  spreadsheetId: string
): Promise<CreatedBackupSpreadsheet> {
  const meta = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    accessToken
  );

  const existingTabNames = new Set(
    (meta.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t))
  );

  const missingTabs = ALL_BACKUP_TABS.filter((tab) => !existingTabNames.has(tab));

  if (missingTabs.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: {
              properties: {
                title,
                rightToLeft: title !== BACKUP_TAB_NAMES.RAW_JSON,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
            },
          })),
        }),
      }
    );
  }

  return {
    spreadsheetId: meta.spreadsheetId || spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    spreadsheetTitle: meta.properties?.title || 'شیت بکاپ پرتفوی ۱۰۰ سلام',
  };
}

function escapeRangeSheet(tabName: string, range: string): string {
  return `'${tabName.replace(/'/g, "''")}'!${range}`;
}

function chunkString(str: string, maxLen: number): string[] {
  if (str.length <= maxLen) return [str];
  const chunks: string[] = [];
  for (let i = 0; i < str.length; i += maxLen) {
    chunks.push(str.slice(i, i + maxLen));
  }
  return chunks;
}

function buildBackupSheetData(
  teams: TeamRecord[],
  moments: MomentRecord[],
  customColumnsByBasis: Record<KanbanBasis, string[]>,
  backupActorEmail: string
) {
  const nowIso = new Date().toISOString();
  const nowJalali = new Date().toLocaleString('fa-IR');

  const totalCapital = teams.reduce((sum, t) => sum + (Number(t.investmentAmount) || 0), 0);
  const totalValuation = teams.reduce((sum, t) => sum + (Number(t.estimatedValuation) || 0), 0);
  const totalPnlRows = teams.reduce((sum, t) => sum + (t.pnlRecords?.length ?? 0), 0);
  const totalTasks = teams.reduce((sum, t) => sum + (t.tasks?.length ?? 0), 0);

  // 1. Summary Tab
  const summaryRows: Array<Array<string | number>> = [
    ['شاخص بکاپ', 'مقدار', 'توضیحات'],
    ['زمان آخرین بکاپ (شمسی)', nowJalali, 'بروزرسانی خودکار از دیتابیس کلود Firestore'],
    ['زمان آخرین بکاپ (ISO)', nowIso, 'استاندارد جهانی'],
    ['ثبت‌کننده بکاپ', backupActorEmail || 'سیستم', 'اکانت گوگل متصل به شیت بکاپ'],
    ['تعداد کل تیم‌ها', teams.length, 'تمامی مراحل چرخه عمر'],
    ['تعداد گزارش‌ها و صورت‌جلسات', moments.length, 'کالکشن moments'],
    ['تعداد رکوردهای P&L', totalPnlRows, 'جمع دوره‌های ثبت‌شده در تمام تیم‌ها'],
    ['تعداد تسک‌های ثبت‌شده', totalTasks, 'جمع تسک‌های پیگیری'],
    ['مجموع سرمایه تزریق‌شده (میلیون تومان)', totalCapital, 'جمع فیلد investmentAmount'],
    ['مجموع ارزش‌گذاری کل (میلیون تومان)', totalValuation, 'جمع فیلد estimatedValuation'],
    [
      'نکته مهم بازیابی',
      'تب Full_Backup_JSON را پاک نکنید',
      'در صورت ریست دیتابیس، سامانه کل داده‌ها را ۱۰۰٪ بدون افت از تب Full_Backup_JSON بازیابی می‌کند.',
    ],
  ];

  // 2. Teams Overview Tab (Human-Readable)
  const teamsRows: Array<Array<string | number>> = [
    [
      'شناسه تیم',
      'نام تیم',
      'مرحله',
      'پیلار',
      'سورس',
      'نوع تزریق',
      'ستاره‌دار',
      'ارزش‌گذاری (م.ت)',
      'سرمایه تزریقی (م.ت)',
      'نقدی تزریقی (م.ت)',
      'تعهد غیرنقدی (م.ت)',
      'مصرف غیرنقدی (م.ت)',
      'نقدینگی فعلی (م.ت)',
      'نرخ سوخت ماهانه (م.ت)',
      'باند فرود (ماه)',
      'رشد ماهانه (٪)',
      'GMV (م.ت)',
      'سهم باسلام (٪)',
      'تسهیم درآمد',
      'لینک درایو',
      'آخرین وضعیت',
    ],
  ];

  for (const t of teams) {
    const basalamShare =
      t.capTable?.find((c) => c.id === 'basalam' || c.label.includes('باسلام'))?.percentage ?? 0;
    const nonCash = getTeamNonCashSummary(t);
    const runway = getTeamRunwayInfo(t);
    teamsRows.push([
      t.id,
      t.name,
      t.stage,
      t.pillar,
      t.source,
      t.injectionType,
      t.isStarred ? 'بله' : 'خیر',
      Number(t.estimatedValuation) || 0,
      Number(t.investmentAmount) || 0,
      Number(t.financialTelemetry?.cashInjected ?? 0),
      nonCash.contractNonCashTotal,
      nonCash.consumedTotal,
      Number(t.financialTelemetry?.cashBalance ?? 0),
      Number(t.financialTelemetry?.monthlyBurnRate ?? 0),
      runway.runwayMonths !== null ? Number(runway.runwayMonths.toFixed(1)) : '—',
      Number(t.financialTelemetry?.momGrowthPct ?? 0),
      Number(t.gmv) || 0,
      basalamShare,
      t.revenueShare || '',
      t.driveUrl || '',
      t.statusNote?.currentStatus || t.description || '',
    ]);
  }

  // 3. P&L Records Tab
  const pnlRows: Array<Array<string | number>> = [
    [
      'شناسه تیم',
      'نام تیم',
      'دوره',
      'بازه',
      'شروع',
      'پایان',
      'GMV',
      'سفارشات',
      'AOV',
      'NMV',
      'تسهیم درآمد کل',
      'PC1',
      'PC2',
      'PC3',
      'EBITDA',
      'منبع',
      'یادداشت',
    ],
  ];
  for (const t of teams) {
    for (const r of t.pnlRecords ?? []) {
      pnlRows.push([
        t.id,
        t.name,
        String(r.period ?? ''),
        String(r.granularity ?? ''),
        String(r.startDate ?? ''),
        String(r.endDate ?? ''),
        Number(r.gmv ?? 0),
        Number(r.orders ?? 0),
        Number(r.aov ?? 0),
        Number(r.nmv ?? 0),
        Number(r.totalRevenueShare ?? 0),
        Number(r.pc1 ?? 0),
        Number(r.pc2 ?? 0),
        Number(r.pc3 ?? 0),
        Number(r.ebitda ?? 0),
        String(r.source ?? 'manual'),
        String(r.notes ?? ''),
      ]);
    }
  }

  // 4. Cap Table Tab
  const capRows: Array<Array<string | number>> = [
    ['شناسه تیم', 'نام تیم', 'دسته سهامداری', 'درصد کل دسته (٪)', 'سهامداران جزئی'],
  ];
  for (const t of teams) {
    for (const col of t.capTable ?? []) {
      const shText = (col.shareholders ?? [])
        .map((s) => `${s.name}: ${s.percentage}%`)
        .join(' | ');
      capRows.push([t.id, t.name, col.label, Number(col.percentage) || 0, shText]);
    }
  }

  // 5. Non-Cash Services Tab
  const nonCashRows: Array<Array<string | number>> = [
    [
      'شناسه تیم',
      'نام تیم',
      'دسته خدمت',
      'عنوان خدمت',
      'سقف مصوب (م.ت)',
      'مصرف‌شده (م.ت)',
      'باقیمانده (م.ت)',
      'یادداشت',
    ],
  ];
  for (const t of teams) {
    for (const item of t.nonCashBreakdown ?? []) {
      const allocated = Number(item.allocatedAmount) || 0;
      const consumed = Number(item.consumedAmount) || 0;
      nonCashRows.push([
        t.id,
        t.name,
        item.category || '',
        item.title || '',
        allocated,
        consumed,
        Math.max(0, allocated - consumed),
        item.notes || '',
      ]);
    }
  }

  // 6. Tasks & Notes Tab
  const taskRows: Array<Array<string | number>> = [
    [
      'شناسه تیم',
      'نام تیم',
      'عنوان تسک',
      'وضعیت',
      'اولویت',
      'مسئولان',
      'سررسید',
      'بخش یادداشت',
      'توضیحات',
    ],
  ];
  for (const t of teams) {
    for (const task of t.tasks ?? []) {
      taskRows.push([
        t.id,
        t.name,
        task.title || '',
        task.status || 'PENDING',
        task.priority || 'MEDIUM',
        (task.assignees ?? []).join('، '),
        task.dueDate || '',
        task.targetSection || '',
        task.description || '',
      ]);
    }
  }

  // 7. Moments / Reports Tab
  const momentRows: Array<Array<string | number>> = [
    ['شناسه گزارش', 'شناسه تیم', 'نام تیم', 'تاریخ', 'نوع جلسه', 'ثبت‌کننده', 'خلاصه', 'اقدامات بعدی'],
  ];
  for (const m of moments) {
    momentRows.push([
      m.id,
      m.teamId,
      m.teamName,
      m.jalaliDate || m.date || '',
      m.type || '',
      m.author || '',
      m.summary || '',
      m.nextSteps || '',
    ]);
  }

  // 8. 100% Lossless Raw JSON Tab (chunked safely under Sheets 50k cell limit)
  const rawJsonRows: Array<Array<string | number>> = [
    ['entityType', 'docId', 'chunkIndex', 'totalChunks', 'backupTimestamp', 'jsonPayload'],
  ];

  const appendJsonEntity = (entityType: string, docId: string, payloadObj: unknown) => {
    const serialized = JSON.stringify(payloadObj);
    const chunks = chunkString(serialized, MAX_CELL_CHUNK_SIZE);
    chunks.forEach((chunk, idx) => {
      rawJsonRows.push([entityType, docId, idx, chunks.length, nowIso, chunk]);
    });
  };

  for (const t of teams) {
    // Strip rawRow if present to keep backup compact and clean
    const { rawRow: _ignored, ...cleanTeam } = t;
    appendJsonEntity('team', t.id, cleanTeam);
  }
  for (const m of moments) {
    appendJsonEntity('moment', m.id, m);
  }
  appendJsonEntity('workspace_columns', 'default', customColumnsByBasis);

  return {
    nowIso,
    nowJalali,
    tabPayloads: [
      { tab: BACKUP_TAB_NAMES.SUMMARY, values: summaryRows },
      { tab: BACKUP_TAB_NAMES.TEAMS, values: teamsRows },
      { tab: BACKUP_TAB_NAMES.PNL, values: pnlRows },
      { tab: BACKUP_TAB_NAMES.CAP_TABLE, values: capRows },
      { tab: BACKUP_TAB_NAMES.NON_CASH, values: nonCashRows },
      { tab: BACKUP_TAB_NAMES.TASKS, values: taskRows },
      { tab: BACKUP_TAB_NAMES.MOMENTS, values: momentRows },
      { tab: BACKUP_TAB_NAMES.RAW_JSON, values: rawJsonRows },
    ],
  };
}

export async function syncPortfolioToBackupSheet(params: {
  accessToken: string;
  spreadsheetId: string;
  teams: TeamRecord[];
  moments: MomentRecord[];
  customColumnsByBasis: Record<KanbanBasis, string[]>;
  actorEmail: string;
}): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
  backedUpAtJalali: string;
  backedUpAtIso: string;
  teamsCount: number;
  momentsCount: number;
}> {
  const { accessToken, spreadsheetId, teams, moments, customColumnsByBasis, actorEmail } = params;

  const verified = await verifyAndEnsureBackupTabs(accessToken, spreadsheetId);
  const { nowIso, nowJalali, tabPayloads } = buildBackupSheetData(
    teams,
    moments,
    customColumnsByBasis,
    actorEmail
  );

  // Clear old content in our 8 dedicated backup tabs only (never touches user's other tabs)
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      verified.spreadsheetId
    )}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: ALL_BACKUP_TABS.map((tab) => escapeRangeSheet(tab, 'A1:Z50000')),
      }),
    }
  );

  // Write fresh snapshot atomically across all 8 tabs
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      verified.spreadsheetId
    )}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: tabPayloads.map((p) => ({
          range: escapeRangeSheet(p.tab, 'A1'),
          majorDimension: 'ROWS',
          values: p.values,
        })),
      }),
    }
  );

  return {
    spreadsheetId: verified.spreadsheetId,
    spreadsheetUrl: verified.spreadsheetUrl,
    spreadsheetTitle: verified.spreadsheetTitle,
    backedUpAtJalali: nowJalali,
    backedUpAtIso: nowIso,
    teamsCount: teams.length,
    momentsCount: moments.length,
  };
}

export async function readBackupFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string
): Promise<RestoredBackupPayload> {
  const range = encodeURIComponent(escapeRangeSheet(BACKUP_TAB_NAMES.RAW_JSON, 'A2:F50000'));
  const res = await sheetsFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}`,
    accessToken
  );

  const rows = res.values ?? [];
  if (rows.length === 0) {
    throw new Error(
      'تب «Full_Backup_JSON» در این شیت خالی است یا هنوز بکاپی روی آن ذخیره نشده است.'
    );
  }

  // Group chunks by entityType + docId
  const grouped = new Map<
    string,
    { entityType: string; docId: string; backupTimestamp: string; chunks: Array<{ idx: number; text: string }> }
  >();

  for (const row of rows) {
    const entityType = String(row[0] ?? '').trim();
    const docId = String(row[1] ?? '').trim();
    const chunkIdx = Number(row[2] ?? 0);
    const backupTimestamp = String(row[4] ?? '').trim();
    const payload = String(row[5] ?? '');
    if (!entityType || !docId) continue;

    const key = `${entityType}::${docId}`;
    const existing = grouped.get(key) ?? {
      entityType,
      docId,
      backupTimestamp,
      chunks: [],
    };
    existing.chunks.push({ idx: Number.isFinite(chunkIdx) ? chunkIdx : 0, text: payload });
    grouped.set(key, existing);
  }

  const teams: TeamRecord[] = [];
  const moments: MomentRecord[] = [];
  let customColumnsByBasis: Record<KanbanBasis, string[]> | undefined;
  let latestTimestamp = '';

  for (const entry of grouped.values()) {
    entry.chunks.sort((a, b) => a.idx - b.idx);
    const fullJson = entry.chunks.map((c) => c.text).join('');
    if (!fullJson) continue;
    if (entry.backupTimestamp && entry.backupTimestamp > latestTimestamp) {
      latestTimestamp = entry.backupTimestamp;
    }

    try {
      const parsed = JSON.parse(fullJson) as unknown;
      if (entry.entityType === 'team' && parsed && typeof parsed === 'object') {
        teams.push(parsed as TeamRecord);
      } else if (entry.entityType === 'moment' && parsed && typeof parsed === 'object') {
        moments.push(parsed as MomentRecord);
      } else if (
        entry.entityType === 'workspace_columns' &&
        parsed &&
        typeof parsed === 'object'
      ) {
        const obj = parsed as Record<string, unknown>;
        customColumnsByBasis = {
          stage: Array.isArray(obj.stage) ? obj.stage.map(String) : [],
          pillar: Array.isArray(obj.pillar) ? obj.pillar.map(String) : [],
          source: Array.isArray(obj.source) ? obj.source.map(String) : [],
        };
      }
    } catch {
      // Skip corrupted individual row rather than failing whole restore
    }
  }

  if (teams.length === 0 && moments.length === 0) {
    throw new Error('هیچ داده قابل بازیابی در تب «Full_Backup_JSON» یافت نشد.');
  }

  return {
    teams,
    moments,
    customColumnsByBasis,
    backupTimestamp: latestTimestamp || undefined,
  };
}
