import {
  BasalamDeliveredStatus,
  CapTableColumn,
  ContractAnalysis,
  KpiItem,
  MeetingIngestPreview,
  MomentRecord,
  NonCashServiceItem,
  ObligationItem,
  PnlPeriodRecord,
  PnlSheetConfig,
  TeamFinancialTelemetry,
  TeamRecord,
  TeamStatusNote,
  TeamTaskItem,
} from '../types/portfolio';
import {
  CAP_TABLE_PALETTE,
  createDefaultCapTable,
  extractDriveFileId,
  generateId,
  normalizeInjectionType,
  normalizeSource,
  normalizeStage,
  parseNumericValue,
} from '../utils/formatters';
import { ParsedPnlResult, parsePnlFromDelimitedText } from '../utils/pnlParser';

export const DEFAULT_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbx1MY7qNXQdDBu573U4masmKijnI-VCNxERGhl3eCG_QpEDnHnI9ZILYqprvfK49MnqUw/exec';

const STORAGE_KEY_URL = 'salam100_gas_script_url';

export function getSavedScriptUrl(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_URL);
    return saved && saved.trim() ? saved.trim() : DEFAULT_SCRIPT_URL;
  } catch {
    return DEFAULT_SCRIPT_URL;
  }
}

export function saveScriptUrl(url: string): string {
  const cleaned = url.trim() || DEFAULT_SCRIPT_URL;
  try {
    localStorage.setItem(STORAGE_KEY_URL, cleaned);
  } catch {
    // ignore storage quota errors
  }
  return cleaned;
}

export function resetScriptUrl(): string {
  try {
    localStorage.removeItem(STORAGE_KEY_URL);
  } catch {
    // ignore
  }
  return DEFAULT_SCRIPT_URL;
}

function safeJsonParse<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value !== 'string') return value as T;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return fallback;
  }
}

function pickField(row: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && row[key] !== '') {
      return row[key];
    }
  }
  // Case-insensitive & whitespace-insensitive fallback
  const rowEntries = Object.entries(row);
  for (const key of keys) {
    const target = key.toLowerCase().replace(/[\s_-]/g, '');
    const found = rowEntries.find(
      ([k, v]) =>
        k.toLowerCase().replace(/[\s_-]/g, '') === target &&
        v !== undefined &&
        v !== null &&
        v !== ''
    );
    if (found) return found[1];
  }
  return undefined;
}

function normalizeObligations(raw: unknown): ObligationItem[] {
  const parsed = safeJsonParse<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((item, idx): ObligationItem | null => {
      if (typeof item === 'string') {
        const text = item.trim();
        if (!text) return null;
        return { id: generateId(`obl_${idx}`), text, status: 'PENDING' };
      }
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const text = String(obj.text ?? obj.title ?? obj.description ?? '').trim();
        if (!text) return null;
        const rawStatus = String(obj.status ?? 'PENDING').toUpperCase();
        const status =
          rawStatus === 'DONE' || rawStatus === 'COMPLETED' || rawStatus === 'PAID'
            ? 'DONE'
            : rawStatus === 'IN_PROGRESS' || rawStatus === 'PARTIAL'
            ? 'IN_PROGRESS'
            : 'PENDING';
        return {
          id: String(obj.id ?? generateId(`obl_${idx}`)),
          text,
          status,
        };
      }
      return null;
    })
    .filter((x): x is ObligationItem => x !== null);
}

function normalizeDeliveredStatus(raw: unknown): BasalamDeliveredStatus {
  const val = String(raw ?? '').toUpperCase().trim();
  if (val === 'PAID' || val === 'DONE' || val === 'COMPLETE' || val.includes('کامل')) {
    return 'PAID';
  }
  if (val === 'PARTIAL' || val.includes('بخشی')) {
    return 'PARTIAL';
  }
  return 'UNPAID';
}

function normalizeKpis(raw: unknown): KpiItem[] {
  const parsed = safeJsonParse<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((item, idx): KpiItem | null => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const title = String(obj.title ?? obj.name ?? obj.kpi ?? '').trim();
      if (!title) return null;
      return {
        id: String(obj.id ?? generateId(`kpi_${idx}`)),
        title,
        unit: String(obj.unit ?? 'عدد'),
        target: parseNumericValue(obj.target, 0),
        achieved: parseNumericValue(obj.achieved, 0),
        tranche: String(obj.tranche ?? obj.stage ?? ''),
        basalamDeliverable: String(obj.basalamDeliverable ?? obj.deliverable ?? obj.payment ?? ''),
        basalamDeliveredStatus: normalizeDeliveredStatus(obj.basalamDeliveredStatus ?? obj.status),
      };
    })
    .filter((x): x is KpiItem => x !== null);
}

function normalizeCapTable(raw: unknown, row: Record<string, unknown>): CapTableColumn[] {
  const parsed = safeJsonParse<unknown>(raw, null);
  if (Array.isArray(parsed) && parsed.length > 0) {
    return parsed.map((col, idx) => {
      const c = (col ?? {}) as Record<string, unknown>;
      const rawShareholders = Array.isArray(c.shareholders) ? c.shareholders : [];
      return {
        id: String(c.id ?? generateId(`col_${idx}`)),
        label: String(c.label ?? c.name ?? `ستون ${idx + 1}`),
        color: String(c.color ?? CAP_TABLE_PALETTE[idx % CAP_TABLE_PALETTE.length]),
        percentage: parseNumericValue(c.percentage ?? c.percent ?? c.share, 0),
        shareholders: rawShareholders.map((sh, sIdx) => {
          const s = (sh ?? {}) as Record<string, unknown>;
          return {
            id: String(s.id ?? generateId(`sh_${idx}_${sIdx}`)),
            name: String(s.name ?? ''),
            percentage: parseNumericValue(s.percentage ?? s.share, 0),
          };
        }),
      };
    });
  }

  // Fallback: inspect individual percentage fields if sheet has flat columns
  const basalamShare = pickField(row, [
    'basalamShare',
    'basalamEquity',
    'سهم باسلام',
    'درصد سهام باسلام',
  ]);
  const foundersShare = pickField(row, ['foundersShare', 'سهم تیم', 'سهم کارآفرین']);
  const stfShare = pickField(row, ['stfShare', 'سهم STF']);

  if (basalamShare !== undefined || foundersShare !== undefined || stfShare !== undefined) {
    const b = parseNumericValue(basalamShare, 0);
    const s = parseNumericValue(stfShare, 0);
    const f =
      foundersShare !== undefined
        ? parseNumericValue(foundersShare, 0)
        : Math.max(0, 100 - b - s);
    return [
      { id: 'founders', label: 'تیم کارآفرین', color: CAP_TABLE_PALETTE[0], percentage: f, shareholders: [] },
      { id: 'basalam', label: 'باسلام', color: CAP_TABLE_PALETTE[1], percentage: b, shareholders: [] },
      { id: 'stf', label: 'STF', color: CAP_TABLE_PALETTE[2], percentage: s, shareholders: [] },
    ];
  }

  return createDefaultCapTable();
}

function normalizeTeam(raw: Record<string, unknown>, index: number): TeamRecord {
  const id = String(
    pickField(raw, ['id', 'teamId', 'ID', 'شناسه', 'slug']) ?? `team_${index + 1}`
  );
  const name = String(
    pickField(raw, ['name', 'teamName', 'Team Name', 'نام تیم', 'نام', 'title']) ??
      `تیم ${index + 1}`
  );

  const stage = normalizeStage(pickField(raw, ['stage', 'Stage', 'مرحله', 'status']));
  const pillar = String(
    pickField(raw, ['pillar', 'Pillar', 'پیلار', 'حوزه', 'category']) ?? 'عمومی'
  ).trim();
  const source = normalizeSource(
    pickField(raw, ['source', 'Source', 'سورس', 'مدل سورس', 'fundingSource'])
  );
  const injectionType = normalizeInjectionType(
    pickField(raw, ['injectionType', 'injection', 'Injection', 'تزریق', 'حالت تزریق'])
  );

  const rawStar = pickField(raw, ['isStarred', 'starred', 'star', 'اولویت', 'ستاره']);
  const isStarred =
    rawStar === true ||
    rawStar === 1 ||
    String(rawStar ?? '').toLowerCase() === 'true' ||
    String(rawStar ?? '') === '1' ||
    String(rawStar ?? '') === '⭐';

  const logoUrl = String(
    pickField(raw, ['logoUrl', 'logo', 'Logo', 'لوگو', 'avatar', 'image']) ?? ''
  ).trim();
  const driveUrl = String(
    pickField(raw, ['driveUrl', 'driveLink', 'Drive', 'لینک درایو', 'پوشه اسناد']) ?? ''
  ).trim();

  const estimatedValuation = parseNumericValue(
    pickField(raw, [
      'estimatedValuation',
      'approxValuation',
      'valuation',
      'ارزشگذاری حدودی',
      'ارزش‌گذاری حدودی',
      'ارزشگذاری',
    ]),
    0
  );
  const registeredCapital = parseNumericValue(
    pickField(raw, ['registeredCapital', 'capital', 'سرمایه ثبتی']),
    0
  );
  const investmentAmount = parseNumericValue(
    pickField(raw, [
      'investmentAmount',
      'requestedCapital',
      'investment',
      'مبلغ سرمایهگذاری',
      'مبلغ سرمایه‌گذاری',
      'سرمایه درخواستی',
    ]),
    0
  );
  const revenueShare = String(
    pickField(raw, ['revenueShare', 'تسهیم درآمد', 'revShare']) ?? '۰٪'
  ).trim();
  const gmv = parseNumericValue(pickField(raw, ['gmv', 'GMV']), 0);
  const priorityOrder = parseNumericValue(
    pickField(raw, ['priorityOrder', 'kanbanOrder', 'order', 'sortOrder', 'اولویت کانبان']),
    index
  );

  const capTable = normalizeCapTable(
    pickField(raw, ['capTable', 'capTableJson', 'Cap Table', 'ساختار سهام']),
    raw
  );

  // Contract normalization (either nested object or flat fields)
  const rawContractObj = safeJsonParse<Record<string, unknown>>(
    pickField(raw, ['contract', 'contractData', 'contractAnalysis', 'contractJson', 'تحلیل قرارداد']),
    {}
  );

  const contractUrl = String(
    rawContractObj.contractUrl ??
      pickField(raw, ['contractUrl', 'contractLink', 'لینک قرارداد']) ??
      ''
  ).trim();
  const summary = String(
    rawContractObj.summary ?? pickField(raw, ['contractSummary', 'summary', 'خلاصه قرارداد']) ?? ''
  ).trim();

  const rawHighlights = safeJsonParse<unknown>(
    rawContractObj.keyHighlights ?? pickField(raw, ['keyHighlights', 'highlights']),
    []
  );
  const keyHighlights = Array.isArray(rawHighlights)
    ? rawHighlights.map((h) => String(h ?? '').trim()).filter(Boolean)
    : [];

  const basalamObligations = normalizeObligations(
    rawContractObj.basalamObligations ??
      pickField(raw, ['basalamObligations', 'تعهدات باسلام'])
  );
  const partnerObligations = normalizeObligations(
    rawContractObj.partnerObligations ??
      pickField(raw, ['partnerObligations', 'تعهدات طرف مقابل'])
  );
  const kpis = normalizeKpis(
    rawContractObj.kpis ?? pickField(raw, ['kpis', 'kpisJson', 'KPIs', 'شاخص‌ها'])
  );

  const teamOwner = String(
    pickField(raw, ['teamOwner', 'مسئول تیم', 'owner']) ?? ''
  ).trim();
  const gpOwner = String(pickField(raw, ['gpOwner', 'راهبر', 'gp']) ?? '').trim();
  const founder = String(pickField(raw, ['founder', 'بنیان‌گذار', 'بنیانگذار']) ?? '').trim();
  const boardMembers = String(pickField(raw, ['boardMembers', 'اعضای هیئت مدیره']) ?? '').trim();
  const sheetStatus = String(
    pickField(raw, ['currentStatus', 'آخرین وضعیت', 'وضعیت فعلی']) ?? ''
  ).trim();

  return {
    id,
    name,
    stage,
    pillar,
    source,
    injectionType,
    isStarred,
    logoUrl,
    driveUrl,
    estimatedValuation,
    registeredCapital,
    investmentAmount,
    revenueShare,
    gmv,
    priorityOrder,
    capTable,
    contract: {
      contractUrl,
      summary,
      keyHighlights,
      basalamObligations,
      partnerObligations,
      kpis,
      lastAnalyzedAt: rawContractObj.lastAnalyzedAt
        ? String(rawContractObj.lastAnalyzedAt)
        : undefined,
    },
    description: String(pickField(raw, ['description', 'توضیحات', 'notes']) ?? ''),
    ...(teamOwner ? { teamOwner } : {}),
    ...(gpOwner ? { gpOwner } : {}),
    ...(founder ? { founder } : {}),
    ...(boardMembers ? { boardMembers } : {}),
    ...(sheetStatus ? { sheetStatus } : {}),
    rawRow: raw,
  };
}

function normalizeMoment(raw: Record<string, unknown>, index: number): MomentRecord {
  const jalaliDate = String(pickField(raw, ['jalaliDate', 'shamsiDate', 'تاریخ شمسی']) ?? '').trim();
  const gregorianDate = String(
    pickField(raw, ['gregorianDate', 'miladiDate', 'تاریخ میلادی']) ?? ''
  ).trim();
  const fallbackDate = String(
    pickField(raw, ['date', 'reportDate', 'timestamp', 'createdAt', 'تاریخ']) ?? ''
  ).trim();

  const displayDate = jalaliDate || fallbackDate || gregorianDate;

  const summary = String(
    pickField(raw, [
      'summary',
      'description',
      'content',
      'report',
      'body',
      'text',
      'note',
      'notes',
      'گزارش',
      'متن گزارش',
      'شرح',
      'توضیحات',
    ]) ?? ''
  ).trim();

  const counterparty = String(
    pickField(raw, ['counterparty', 'contact', 'طرف مقابل']) ?? ''
  ).trim();

  return {
    id: String(pickField(raw, ['id', 'momentId', 'شناسه']) ?? `moment_${index + 1}`),
    teamId: String(pickField(raw, ['teamId', 'شناسه تیم']) ?? ''),
    teamName: String(pickField(raw, ['teamName', 'team', 'نام تیم']) ?? '').trim(),
    date: displayDate,
    ...(jalaliDate ? { jalaliDate } : {}),
    ...(gregorianDate ? { gregorianDate } : {}),
    type: String(pickField(raw, ['type', 'category', 'نوع جلسه', 'نوع']) ?? 'جلسه').trim(),
    author: String(
      pickField(raw, ['author', 'reporter', 'owner', 'ثبت‌کننده', 'گزارش‌دهنده', 'مسئول']) ??
        'تیم سرمایه‌گذاری'
    ).trim(),
    ...(counterparty ? { counterparty } : {}),
    summary,
    nextSteps: String(pickField(raw, ['nextSteps', 'actionItems', 'اقدامات بعدی']) ?? '').trim(),
  };
}

export interface DashboardPayload {
  teams: TeamRecord[];
  moments: MomentRecord[];
  customColumns?: Record<string, string[]>;
}

export interface ScriptTestResult {
  ok: boolean;
  reason?: string;
  teamsCount?: number;
  message: string;
}

export async function testScriptConnection(scriptUrl: string): Promise<ScriptTestResult> {
  try {
    const res = await fetch('/api/test-script-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scriptUrl }),
    });
    return (await res.json()) as ScriptTestResult;
  } catch {
    return {
      ok: false,
      reason: 'NETWORK_ERROR',
      message: 'خطا در بررسی اتصال سرور به Google Apps Script.',
    };
  }
}

export async function fetchDashboardData(scriptUrl: string): Promise<DashboardPayload> {
  const separator = scriptUrl.includes('?') ? '&' : '?';
  const url = `${scriptUrl}${separator}action=getDashboardData&_t=${Date.now()}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
    });
  } catch {
    const diag = await testScriptConnection(scriptUrl);
    throw new Error(diag.message);
  }

  if (!response.ok) {
    const diag = await testScriptConnection(scriptUrl);
    throw new Error(diag.ok ? `خطای سرور گوگل شیت (${response.status})` : diag.message);
  }

  let json: Record<string, unknown>;
  try {
    json = (await response.json()) as Record<string, unknown>;
  } catch {
    const diag = await testScriptConnection(scriptUrl);
    throw new Error(diag.message);
  }
  const root = (json.data && typeof json.data === 'object' ? json.data : json) as Record<
    string,
    unknown
  >;

  const rawTeams = (root.teams ??
    root.Teams ??
    root['2-Teams'] ??
    (Array.isArray(json) ? json : [])) as Array<Record<string, unknown>>;

  const rawMoments = (root.moments ?? root.Moments ?? root['1-Moments'] ?? []) as Array<
    Record<string, unknown>
  >;

  const teams = Array.isArray(rawTeams)
    ? rawTeams.map((row, idx) => normalizeTeam(row, idx))
    : [];

  const moments = Array.isArray(rawMoments)
    ? rawMoments.map((row, idx) => normalizeMoment(row, idx))
    : [];

  // Optional separate contracts/kpis map if returned at root level
  const contractsMap = root.contracts as Record<string, Record<string, unknown>> | undefined;
  if (contractsMap && typeof contractsMap === 'object') {
    for (const team of teams) {
      const c = contractsMap[team.id] ?? contractsMap[team.name];
      if (c) {
        team.contract = {
          contractUrl: String(c.contractUrl ?? team.contract.contractUrl ?? ''),
          summary: String(c.summary ?? team.contract.summary ?? ''),
          keyHighlights: Array.isArray(c.keyHighlights)
            ? c.keyHighlights.map(String)
            : team.contract.keyHighlights,
          basalamObligations: c.basalamObligations
            ? normalizeObligations(c.basalamObligations)
            : team.contract.basalamObligations,
          partnerObligations: c.partnerObligations
            ? normalizeObligations(c.partnerObligations)
            : team.contract.partnerObligations,
          kpis: c.kpis ? normalizeKpis(c.kpis) : team.contract.kpis,
        };
      }
    }
  }

  // Merge persistent server store overrides so AI analyses, custom Cap Table colors/names, and KPIs survive reloads without re-running AI
  try {
    const store = await fetchServerStore();
    for (let i = 0; i < teams.length; i++) {
      const team = teams[i];
      const saved = (store.teams[team.id] ?? store.teams[team.name]) as
        | Partial<TeamRecord>
        | undefined;
      if (!saved) continue;

      const savedContract = saved.contract;
      const sheetHasContract =
        Boolean(team.contract.summary) ||
        team.contract.kpis.length > 0 ||
        team.contract.keyHighlights.length > 0;
      const savedHasContract =
        Boolean(savedContract?.summary) ||
        (savedContract?.kpis?.length ?? 0) > 0 ||
        (savedContract?.keyHighlights?.length ?? 0) > 0;

      teams[i] = {
        ...team,
        ...(saved.stage ? { stage: saved.stage } : {}),
        ...(saved.pillar ? { pillar: saved.pillar } : {}),
        ...(saved.source ? { source: saved.source } : {}),
        ...(saved.injectionType ? { injectionType: saved.injectionType } : {}),
        ...(typeof saved.isStarred === 'boolean' ? { isStarred: saved.isStarred } : {}),
        ...(saved.driveUrl ? { driveUrl: saved.driveUrl } : {}),
        ...(typeof saved.estimatedValuation === 'number' && saved.estimatedValuation > 0
          ? { estimatedValuation: saved.estimatedValuation }
          : {}),
        ...(typeof saved.registeredCapital === 'number' && saved.registeredCapital > 0
          ? { registeredCapital: saved.registeredCapital }
          : {}),
        ...(typeof saved.investmentAmount === 'number' && saved.investmentAmount > 0
          ? { investmentAmount: saved.investmentAmount }
          : {}),
        ...(saved.revenueShare ? { revenueShare: saved.revenueShare } : {}),
        ...(typeof saved.gmv === 'number' && saved.gmv > 0 ? { gmv: saved.gmv } : {}),
        ...(typeof saved.priorityOrder === 'number'
          ? { priorityOrder: saved.priorityOrder }
          : {}),
        ...(Array.isArray(saved.capTable) && saved.capTable.length > 0
          ? { capTable: saved.capTable }
          : {}),
        ...(Array.isArray(saved.pnlRecords) && saved.pnlRecords.length > 0
          ? {
              pnlRecords: (saved.pnlRecords as unknown as Array<Record<string, unknown>>).map(
                (r) => ({
                  ...(r as unknown as PnlPeriodRecord),
                  nmv: Number(r.nmv ?? r.nmc ?? 0),
                })
              ),
            }
          : {}),
        ...(saved.pnlConfig && typeof saved.pnlConfig === 'object'
          ? { pnlConfig: saved.pnlConfig as PnlSheetConfig }
          : {}),
        ...(saved.statusNote && typeof saved.statusNote === 'object'
          ? { statusNote: saved.statusNote as TeamStatusNote }
          : {}),
        ...(Array.isArray(saved.tasks)
          ? { tasks: saved.tasks as TeamTaskItem[] }
          : {}),
        ...(Array.isArray(saved.nonCashBreakdown)
          ? { nonCashBreakdown: saved.nonCashBreakdown as NonCashServiceItem[] }
          : {}),
        ...(saved.financialTelemetry && typeof saved.financialTelemetry === 'object'
          ? { financialTelemetry: saved.financialTelemetry as TeamFinancialTelemetry }
          : {}),
        contract:
          savedHasContract && (!sheetHasContract || Boolean(savedContract?.lastAnalyzedAt))
            ? {
                contractUrl: savedContract?.contractUrl || team.contract.contractUrl,
                summary: savedContract?.summary || team.contract.summary,
                keyHighlights:
                  savedContract?.keyHighlights?.length
                    ? savedContract.keyHighlights
                    : team.contract.keyHighlights,
                basalamObligations:
                  savedContract?.basalamObligations?.length
                    ? savedContract.basalamObligations
                    : team.contract.basalamObligations,
                partnerObligations:
                  savedContract?.partnerObligations?.length
                    ? savedContract.partnerObligations
                    : team.contract.partnerObligations,
                kpis:
                  savedContract?.kpis?.length
                    ? savedContract.kpis
                    : team.contract.kpis,
                lastAnalyzedAt: savedContract?.lastAnalyzedAt,
              }
            : team.contract,
      };
    }

    // Include any moments stored on server that aren't already in sheet response
    if (Array.isArray(store.moments) && store.moments.length > 0) {
      const existingSignatures = new Set(
        moments.map((m) => `${m.teamName}_${m.date}_${m.summary}`)
      );
      for (const rawM of store.moments) {
        const m = normalizeMoment(rawM, moments.length);
        const sig = `${m.teamName}_${m.date}_${m.summary}`;
        if (!existingSignatures.has(sig)) {
          moments.unshift(m);
          existingSignatures.add(sig);
        }
      }
    }
  } catch {
    // Non-fatal if server store is unavailable
  }

  return {
    teams,
    moments,
    customColumns: (root.customColumns as Record<string, string[]>) ?? undefined,
  };
}

export async function postSheetAction<T = Record<string, unknown>>(
  scriptUrl: string,
  action: string,
  payload: unknown
): Promise<T> {
  const response = await fetch(scriptUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({ action, payload }),
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`خطا در ارسال درخواست ${action} (${response.status})`);
  }

  const text = await response.text();
  if (!text) return {} as T;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (parsed.success === false || parsed.error) {
      throw new Error(String(parsed.error ?? parsed.message ?? 'عملیات در شیت با خطا مواجه شد'));
    }
    return parsed as T;
  } catch (err) {
    if (err instanceof SyntaxError) {
      return { raw: text } as unknown as T;
    }
    throw err;
  }
}

export async function saveFullTeamProfile(scriptUrl: string, team: TeamRecord) {
  return postSheetAction(scriptUrl, 'saveFullTeamProfile', {
    id: team.id,
    teamId: team.id,
    name: team.name,
    teamName: team.name,
    stage: team.stage,
    pillar: team.pillar,
    source: team.source,
    injectionType: team.injectionType,
    isStarred: team.isStarred,
    logoUrl: team.logoUrl,
    driveUrl: team.driveUrl,
    estimatedValuation: team.estimatedValuation,
    registeredCapital: team.registeredCapital,
    investmentAmount: team.investmentAmount,
    revenueShare: team.revenueShare,
    gmv: team.gmv,
    priorityOrder: team.priorityOrder,
    capTable: team.capTable,
    pnlRecords: team.pnlRecords,
    pnlConfig: team.pnlConfig,
    nonCashBreakdown: team.nonCashBreakdown,
    financialTelemetry: team.financialTelemetry,
  });
}

export async function fetchTeamPnlFromSheet(payload: {
  sheetUrl: string;
  sheetName?: string;
}): Promise<ParsedPnlResult> {
  const response = await fetch('/api/pnl/fetch-sheet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as {
    success?: boolean;
    csvText?: string;
    error?: string;
  };
  if (!response.ok || !data.csvText) {
    throw new Error(data.error || 'خطا در دریافت داده‌های P&L از گوگل شیت');
  }
  return parsePnlFromDelimitedText(data.csvText, 'sheet');
}

export async function addNewMoment(
  scriptUrl: string,
  moment: Omit<MomentRecord, 'id'> & { id?: string }
) {
  return postSheetAction(scriptUrl, 'addNewMoment', {
    ...moment,
    team: moment.teamName,
    description: moment.summary,
    reporter: moment.author,
    gregorianDate: moment.gregorianDate || moment.date,
    jalaliDate: moment.jalaliDate || '',
  });
}

export async function updateKanbanBoardMoveInSheet(
  scriptUrl: string,
  payload: {
    teamId: string;
    teamName: string;
    basis: string;
    targetColumn: string;
    newPriorityOrder: number;
    orderedTeamIds?: string[];
  }
) {
  return postSheetAction(scriptUrl, 'updateKanbanBoardMoveInSheet', payload);
}

export async function toggleTeamStarInSheet(
  scriptUrl: string,
  payload: { teamId: string; teamName: string; isStarred: boolean }
) {
  return postSheetAction(scriptUrl, 'toggleTeamStarInSheet', payload);
}

export async function saveTeamContractAndKpis(
  scriptUrl: string,
  payload: { teamId: string; teamName: string; contract: ContractAnalysis }
) {
  return postSheetAction(scriptUrl, 'saveTeamContractAndKpis', {
    teamId: payload.teamId,
    teamName: payload.teamName,
    contractUrl: payload.contract.contractUrl,
    summary: payload.contract.summary,
    keyHighlights: payload.contract.keyHighlights,
    basalamObligations: payload.contract.basalamObligations,
    partnerObligations: payload.contract.partnerObligations,
    kpis: payload.contract.kpis,
    contract: payload.contract,
  });
}

export async function analyzeContractViaGasBackend(
  scriptUrl: string,
  payload: { contractUrl: string; rawText: string; fileId?: string; teamId?: string; teamName?: string }
): Promise<Partial<ContractAnalysis> & { extractedText?: string; rawText?: string }> {
  const fileId = payload.fileId ?? extractDriveFileId(payload.contractUrl);
  const res = await postSheetAction<Record<string, unknown>>(
    scriptUrl,
    'analyzeContractDocument',
    {
      contractUrl: payload.contractUrl,
      rawText: payload.rawText,
      fileId,
      teamId: payload.teamId,
      teamName: payload.teamName,
    }
  );

  const data = (res.data && typeof res.data === 'object' ? res.data : res.analysis ?? res) as Record<
    string,
    unknown
  >;

  return {
    contractUrl: payload.contractUrl,
    summary: data.summary ? String(data.summary) : undefined,
    keyHighlights: Array.isArray(data.keyHighlights)
      ? data.keyHighlights.map(String)
      : undefined,
    basalamObligations: data.basalamObligations
      ? normalizeObligations(data.basalamObligations)
      : undefined,
    partnerObligations: data.partnerObligations
      ? normalizeObligations(data.partnerObligations)
      : undefined,
    kpis: data.kpis ? normalizeKpis(data.kpis) : undefined,
    extractedText: data.extractedText
      ? String(data.extractedText)
      : data.content
      ? String(data.content)
      : undefined,
    rawText: data.rawText ? String(data.rawText) : undefined,
  };
}

export async function fetchServerStore(): Promise<{
  teams: Record<string, Record<string, unknown>>;
  moments: Array<Record<string, unknown>>;
}> {
  const res = await fetch('/api/store');
  if (!res.ok) return { teams: {}, moments: [] };
  return (await res.json()) as {
    teams: Record<string, Record<string, unknown>>;
    moments: Array<Record<string, unknown>>;
  };
}

export async function saveTeamToServerStore(team: Partial<TeamRecord> & { id: string }) {
  try {
    await fetch('/api/store/team', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(team),
    });
  } catch {
    // non-fatal
  }
}

export async function saveMomentToServerStore(moment: MomentRecord) {
  try {
    await fetch('/api/store/moment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(moment),
    });
  } catch {
    // non-fatal
  }
}

export interface GeminiContractResult {
  contract: ContractAnalysis;
  extractedCapTable?: CapTableColumn[];
  extractedFinancials?: {
    estimatedValuation?: number;
    registeredCapital?: number;
    investmentAmount?: number;
    revenueShare?: string;
  };
}

function buildCapTableFromAi(
  rawCapTable: unknown,
  existingCapTable?: CapTableColumn[]
): CapTableColumn[] | undefined {
  if (!Array.isArray(rawCapTable) || rawCapTable.length === 0) return undefined;

  const existingById = new Map((existingCapTable ?? []).map((c) => [c.id, c]));

  const cols: CapTableColumn[] = rawCapTable
    .map((entry, idx): CapTableColumn | null => {
      if (!entry || typeof entry !== 'object') return null;
      const obj = entry as Record<string, unknown>;
      const role = String(obj.role ?? 'other').toLowerCase();
      const label = String(obj.label ?? '').trim();
      const pct = parseNumericValue(obj.percentage, 0);

      let id = generateId(`cap_${idx}`);
      if (role === 'founders' || label.includes('کارآفرین') || label.includes('تیم')) {
        id = 'founders';
      } else if (role === 'basalam' || label.includes('باسلام')) {
        id = 'basalam';
      } else if (role === 'stf' || label.toUpperCase().includes('STF')) {
        id = 'stf';
      }

      const prevCol = existingById.get(id);
      const rawSh = Array.isArray(obj.shareholders) ? obj.shareholders : [];
      const shareholders = rawSh
        .map((s, sIdx) => {
          if (!s || typeof s !== 'object') return null;
          const so = s as Record<string, unknown>;
          const name = String(so.name ?? '').trim();
          if (!name) return null;
          return {
            id: generateId(`sh_${idx}_${sIdx}`),
            name,
            percentage: parseNumericValue(so.percentage, 0),
          };
        })
        .filter((x): x is { id: string; name: string; percentage: number } => x !== null);

      const finalPct =
        shareholders.length > 0 && pct === 0
          ? Number(shareholders.reduce((a, s) => a + s.percentage, 0).toFixed(2))
          : pct;

      return {
        id,
        label:
          label ||
          (id === 'founders'
            ? 'تیم کارآفرین'
            : id === 'basalam'
            ? 'باسلام'
            : id === 'stf'
            ? 'STF'
            : `سهامدار ${idx + 1}`),
        color: prevCol?.color || CAP_TABLE_PALETTE[idx % CAP_TABLE_PALETTE.length],
        percentage: finalPct,
        shareholders,
      };
    })
    .filter((c): c is CapTableColumn => c !== null);

  if (cols.length === 0) return undefined;

  // Deduplicate IDs if AI produced two 'founders' or two 'other'
  const seen = new Set<string>();
  const deduped = cols.map((c, idx) => {
    if (!seen.has(c.id)) {
      seen.add(c.id);
      return c;
    }
    const uniqueId = generateId(`cap_${idx}`);
    seen.add(uniqueId);
    return { ...c, id: uniqueId };
  });

  return deduped;
}

export async function analyzeContractWithGemini(payload: {
  fileBase64?: string;
  mimeType?: string;
  rawText?: string;
  contractUrl?: string;
  teamName?: string;
  existingCapTable?: CapTableColumn[];
}): Promise<GeminiContractResult> {
  const response = await fetch('/api/analyze-contract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as {
    success?: boolean;
    analysis?: Record<string, unknown>;
    error?: string;
  };

  if (!response.ok || !data.analysis) {
    throw new Error(data.error || 'خطا در دریافت تحلیل از سرویس هوش مصنوعی');
  }

  const raw = data.analysis;
  const contract: ContractAnalysis = {
    contractUrl: payload.contractUrl ?? '',
    summary: String(raw.summary ?? ''),
    keyHighlights: Array.isArray(raw.keyHighlights)
      ? raw.keyHighlights.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [],
    basalamObligations: normalizeObligations(raw.basalamObligations),
    partnerObligations: normalizeObligations(raw.partnerObligations),
    kpis: normalizeKpis(raw.kpis),
    lastAnalyzedAt: new Date().toLocaleDateString('fa-IR'),
  };

  const extractedCapTable = buildCapTableFromAi(raw.capTable, payload.existingCapTable);

  const rawFin = raw.financials as Record<string, unknown> | undefined;
  const extractedFinancials =
    rawFin && typeof rawFin === 'object'
      ? {
          estimatedValuation: parseNumericValue(rawFin.estimatedValuation, 0) || undefined,
          registeredCapital: parseNumericValue(rawFin.registeredCapital, 0) || undefined,
          investmentAmount: parseNumericValue(rawFin.investmentAmount, 0) || undefined,
          revenueShare: rawFin.revenueShare ? String(rawFin.revenueShare).trim() : undefined,
        }
      : undefined;

  return {
    contract,
    extractedCapTable,
    extractedFinancials,
  };
}

export async function analyzeTeamStatusWithGemini(payload: {
  teamName: string;
  stage: string;
  pillar: string;
  source: string;
  moments: Array<{
    date: string;
    jalaliDate?: string;
    gregorianDate?: string;
    type: string;
    author: string;
    counterparty?: string;
    summary: string;
    nextSteps?: string;
  }>;
  contractSummary?: string;
  pendingObligations?: string[];
}): Promise<{
  currentStatus: string;
  teamAction: string;
  followUpAction: string;
  updatedAt: string;
  analyzedMomentsCount: number;
}> {
  const response = await fetch('/api/analyze-team-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as {
    success?: boolean;
    statusNote?: {
      currentStatus: string;
      teamAction: string;
      followUpAction: string;
      updatedAt: string;
      analyzedMomentsCount: number;
    };
    error?: string;
  };

  if (!response.ok || !data.statusNote) {
    throw new Error(data.error || 'خطا در دریافت تحلیل وضعیت تیم از هوش مصنوعی');
  }

  return data.statusNote;
}

export interface ExtractedAiTask {
  title: string;
  description: string;
  targetSection: 'followUpAction' | 'teamAction';
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  assignees: string[];
  dueDate: string;
  sourceMomentRef?: string;
}

export async function extractTasksFromReportsWithGemini(payload: {
  teamName: string;
  stage?: string;
  pillar?: string;
  moments: Array<{
    id?: string;
    date?: string;
    jalaliDate?: string;
    gregorianDate?: string;
    type?: string;
    author?: string;
    counterparty?: string;
    summary: string;
    nextSteps?: string;
  }>;
  existingTaskTitles?: string[];
}): Promise<ExtractedAiTask[]> {
  const response = await fetch('/api/extract-tasks-from-reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as {
    success?: boolean;
    tasks?: ExtractedAiTask[];
    error?: string;
  };

  if (!response.ok || !Array.isArray(data.tasks)) {
    throw new Error(data.error || 'خطا در استخراج هوشمند تسک از گزارش‌ها');
  }

  return data.tasks;
}

export function normalizeTeamMatchKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f\s\-_./()«»]+/g, '');
}

function resolveMatchedTeamId(
  rawMatchedId: string,
  detectedName: string,
  teams: TeamRecord[],
  fallbackTeamId?: string
): string {
  const byExactId = teams.find((t) => t.id === rawMatchedId);
  if (byExactId) return byExactId.id;

  const targetKey = normalizeTeamMatchKey(detectedName);
  if (targetKey) {
    const exactNameMatch = teams.find((t) => normalizeTeamMatchKey(t.name) === targetKey);
    if (exactNameMatch) return exactNameMatch.id;

    const partialMatch = teams.find((t) => {
      const tk = normalizeTeamMatchKey(t.name);
      return tk.length >= 3 && (tk.includes(targetKey) || targetKey.includes(tk));
    });
    if (partialMatch) return partialMatch.id;
  }

  if (fallbackTeamId && teams.some((t) => t.id === fallbackTeamId)) {
    return fallbackTeamId;
  }
  return '';
}

export async function ingestMeetingMinutesWithGemini(payload: {
  url?: string;
  fileBase64?: string;
  fileName?: string;
  mimeType?: string;
  rawText?: string;
  targetTeamId?: string;
  targetTeamName?: string;
  portfolioTeams: TeamRecord[];
  knownPeople?: string[];
}): Promise<MeetingIngestPreview> {
  const response = await fetch('/api/ingest-meeting-minutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: payload.url,
      fileBase64: payload.fileBase64,
      fileName: payload.fileName,
      mimeType: payload.mimeType,
      rawText: payload.rawText,
      targetTeamId: payload.targetTeamId,
      targetTeamName: payload.targetTeamName,
      portfolioTeams: payload.portfolioTeams.map((t) => ({
        id: t.id,
        name: t.name,
        stage: t.stage,
        pillar: t.pillar,
      })),
      knownPeople: payload.knownPeople ?? [],
    }),
  });

  const data = (await response.json()) as {
    success?: boolean;
    preview?: {
      meetingTitle?: string;
      meetingDate?: string;
      meetingType?: string;
      author?: string;
      reports?: Array<{
        detectedTeamName?: string;
        matchedTeamId?: string;
        date?: string;
        type?: string;
        author?: string;
        summary?: string;
      }>;
      tasks?: Array<{
        detectedTeamName?: string;
        matchedTeamId?: string;
        title?: string;
        description?: string;
        targetSection?: string;
        priority?: string;
        assignees?: string[];
        dueDate?: string;
      }>;
    };
    error?: string;
  };

  if (!response.ok || !data.preview) {
    throw new Error(data.error || 'خطا در تحلیل صورت‌جلسه با هوش مصنوعی');
  }

  const p = data.preview;
  const fallbackDate =
    String(p.meetingDate ?? '').trim() || new Date().toLocaleDateString('fa-IR');
  const fallbackType = String(p.meetingType ?? '').trim() || 'جلسه';
  const fallbackAuthor = String(p.author ?? '').trim() || 'تیم سرمایه‌گذاری';

  const reports = (Array.isArray(p.reports) ? p.reports : [])
    .map((r, idx) => {
      const detectedTeamName = String(r.detectedTeamName ?? '').trim() || 'نامشخص';
      const matchedTeamId = resolveMatchedTeamId(
        String(r.matchedTeamId ?? '').trim(),
        detectedTeamName,
        payload.portfolioTeams,
        payload.targetTeamId
      );
      const summary = String(r.summary ?? '').trim();
      if (!summary) return null;
      return {
        id: generateId(`rep_${idx}`),
        included: true,
        detectedTeamName,
        matchedTeamId,
        date: String(r.date ?? '').trim() || fallbackDate,
        type: String(r.type ?? '').trim() || fallbackType,
        author: String(r.author ?? '').trim() || fallbackAuthor,
        summary,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const tasks = (Array.isArray(p.tasks) ? p.tasks : [])
    .map((t, idx) => {
      const detectedTeamName = String(t.detectedTeamName ?? '').trim() || 'نامشخص';
      const matchedTeamId = resolveMatchedTeamId(
        String(t.matchedTeamId ?? '').trim(),
        detectedTeamName,
        payload.portfolioTeams,
        payload.targetTeamId
      );
      const title = String(t.title ?? '').trim();
      if (!title) return null;
      return {
        id: generateId(`mtask_${idx}`),
        included: true,
        detectedTeamName,
        matchedTeamId,
        title,
        description: String(t.description ?? '').trim(),
        targetSection:
          t.targetSection === 'teamAction'
            ? ('teamAction' as const)
            : ('followUpAction' as const),
        priority:
          t.priority === 'HIGH' || t.priority === 'LOW'
            ? (t.priority as 'HIGH' | 'LOW')
            : ('MEDIUM' as const),
        assignees: Array.isArray(t.assignees)
          ? t.assignees.map((a) => String(a ?? '').trim()).filter(Boolean)
          : [],
        dueDate: String(t.dueDate ?? '').trim(),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return {
    meetingTitle: String(p.meetingTitle ?? '').trim() || 'گزارش جلسه جدید',
    meetingDate: fallbackDate,
    meetingType: fallbackType,
    author: fallbackAuthor,
    reports,
    tasks,
  };
}

