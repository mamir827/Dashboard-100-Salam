import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  CapTableColumn,
  CommitteeSeatId,
  CommitteeVerdict,
  ContractAnalysis,
  InvestmentMemoData,
  KanbanBasis,
  LIFECYCLE_STAGES,
  LifecycleStage,
  MomentRecord,
  NonCashServiceItem,
  PnlPeriodRecord,
  PnlSheetConfig,
  TeamFinancialTelemetry,
  TeamRecord,
  TeamStatusNote,
  TeamTaskItem,
  WeeklyDynamicSlide,
  WeeklyReviewSession,
  WeeklySlideBlock,
  WeeklySlideChartPoint,
  WeeklySlideLayoutVariant,
  WeeklySlideMetric,
  WeeklySlideTone,
  WeeklyTeamSlideEntry,
} from '../types/portfolio';

export const ADMIN_BOOTSTRAP_EMAIL = 'mamir.mabodi@gmail.com';

export type TeamMemberRole = 'editor' | 'viewer' | 'team_editor' | 'team_viewer';

export interface TeamMemberRecord {
  email: string;
  name: string;
  role: TeamMemberRole;
  allowedTeamIds: string[];
  addedBy: string;
  createdAtMs?: number;
}

export interface WorkspaceAccessState {
  isAuthorized: boolean;
  isAdmin: boolean;
  isTeamScoped: boolean;
  allowedTeamIds: string[];
  role: 'admin' | 'editor' | 'viewer' | 'team_editor' | 'team_viewer' | 'unauthorized';
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function toSafeFirestoreId(raw: string, fallback = 'doc'): string {
  const trimmed = raw.trim();
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(trimmed)) {
    return trimmed;
  }
  const asciiPart = trimmed
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (asciiPart && /^[a-zA-Z0-9_-]+$/.test(asciiPart) && asciiPart.length >= 2) {
    return asciiPart.slice(0, 120);
  }
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${fallback}_${(hash >>> 0).toString(36)}`;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = String(val ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

const VALID_STAGES = new Set<string>(LIFECYCLE_STAGES.map((s) => s.key));

function sanitizeCapTable(capTable: CapTableColumn[]): CapTableColumn[] {
  return (capTable ?? []).slice(0, 30).map((col, idx) => ({
    id: toSafeFirestoreId(col.id || `col_${idx}`, `col_${idx}`),
    label: clampStr(col.label || `گروه ${idx + 1}`, 120),
    color: clampStr(col.color || '#EA580C', 30),
    percentage: Number.isFinite(Number(col.percentage)) ? Number(col.percentage) : 0,
    shareholders: (col.shareholders ?? []).slice(0, 40).map((sh, sIdx) => ({
      id: toSafeFirestoreId(sh.id || `sh_${idx}_${sIdx}`, `sh_${idx}_${sIdx}`),
      name: clampStr(sh.name, 120),
      percentage: Number.isFinite(Number(sh.percentage)) ? Number(sh.percentage) : 0,
    })),
  }));
}

function sanitizeContract(contract: ContractAnalysis): ContractAnalysis {
  const out: ContractAnalysis = {
    contractUrl: clampStr(contract.contractUrl, 1500),
    summary: clampStr(contract.summary, 30000),
    keyHighlights: (contract.keyHighlights ?? [])
      .slice(0, 100)
      .map((h) => clampStr(h, 1000))
      .filter(Boolean),
    basalamObligations: (contract.basalamObligations ?? []).slice(0, 100).map((o, i) => ({
      id: toSafeFirestoreId(o.id || `bo_${i}`, 'bo'),
      text: clampStr(o.text, 1000),
      status: o.status === 'DONE' || o.status === 'IN_PROGRESS' ? o.status : 'PENDING',
    })),
    partnerObligations: (contract.partnerObligations ?? []).slice(0, 100).map((o, i) => ({
      id: toSafeFirestoreId(o.id || `po_${i}`, 'po'),
      text: clampStr(o.text, 1000),
      status: o.status === 'DONE' || o.status === 'IN_PROGRESS' ? o.status : 'PENDING',
    })),
    kpis: (contract.kpis ?? []).slice(0, 100).map((k, i) => ({
      id: toSafeFirestoreId(k.id || `kpi_${i}`, 'kpi'),
      title: clampStr(k.title, 300),
      unit: clampStr(k.unit, 60),
      target: Number.isFinite(Number(k.target)) ? Number(k.target) : 0,
      achieved: Number.isFinite(Number(k.achieved)) ? Number(k.achieved) : 0,
      tranche: clampStr(k.tranche, 120),
      basalamDeliverable: clampStr(k.basalamDeliverable, 400),
      basalamDeliveredStatus:
        k.basalamDeliveredStatus === 'PAID' || k.basalamDeliveredStatus === 'PARTIAL'
          ? k.basalamDeliveredStatus
          : 'UNPAID',
    })),
  };
  if (contract.lastAnalyzedAt) {
    out.lastAnalyzedAt = clampStr(contract.lastAnalyzedAt, 100);
  }
  return out;
}

function sanitizePnlRecords(records?: PnlPeriodRecord[]): PnlPeriodRecord[] {
  return (records ?? []).slice(0, 200).map((r, idx) => {
    const rec: PnlPeriodRecord = {
      id: toSafeFirestoreId(r.id || `pnl_${idx}`, 'pnl'),
      period: clampStr(r.period || `دوره ${idx + 1}`, 100),
      granularity:
        r.granularity === 'weekly' ||
        r.granularity === 'monthly' ||
        r.granularity === 'quarterly' ||
        r.granularity === 'yearly'
          ? r.granularity
          : 'monthly',
      startDate: clampStr(r.startDate ?? '', 40),
      endDate: clampStr(r.endDate ?? '', 40),
      gmv: Number.isFinite(Number(r.gmv)) ? Number(r.gmv) : 0,
      orders: Number.isFinite(Number(r.orders)) ? Number(r.orders) : 0,
      aov: Number.isFinite(Number(r.aov)) ? Number(r.aov) : 0,
      nmv: Number.isFinite(Number(r.nmv)) ? Number(r.nmv) : 0,
      totalRevenueShare: Number.isFinite(Number(r.totalRevenueShare))
        ? Number(r.totalRevenueShare)
        : 0,
      pc1: Number.isFinite(Number(r.pc1)) ? Number(r.pc1) : 0,
      pc2: Number.isFinite(Number(r.pc2)) ? Number(r.pc2) : 0,
      pc3: Number.isFinite(Number(r.pc3)) ? Number(r.pc3) : 0,
      ebitda: Number.isFinite(Number(r.ebitda)) ? Number(r.ebitda) : 0,
      source: r.source === 'sheet' ? 'sheet' : 'manual',
    };
    if (r.notes) rec.notes = clampStr(r.notes, 500);
    return rec;
  });
}

function sanitizePnlConfig(config?: PnlSheetConfig): PnlSheetConfig {
  const out: PnlSheetConfig = {
    mode:
      config?.mode === 'sheet' || config?.mode === 'hybrid' ? config.mode : 'manual',
    sheetUrl: clampStr(config?.sheetUrl ?? '', 1500),
  };
  if (config?.sheetName) out.sheetName = clampStr(config.sheetName, 200);
  if (config?.unitLabel) out.unitLabel = clampStr(config.unitLabel, 100);
  if (config?.lastSyncedAt) out.lastSyncedAt = clampStr(config.lastSyncedAt, 100);
  return out;
}

function sanitizeStatusNote(note?: TeamStatusNote): TeamStatusNote | undefined {
  if (!note) return undefined;
  const out: TeamStatusNote = {
    currentStatus: clampStr(note.currentStatus, 3000),
    teamAction: clampStr(note.teamAction, 3000),
    followUpAction: clampStr(note.followUpAction, 3000),
  };
  if (note.updatedAt) {
    out.updatedAt = clampStr(note.updatedAt, 100);
  }
  if (note.analyzedMomentsCount !== undefined && Number.isFinite(Number(note.analyzedMomentsCount))) {
    out.analyzedMomentsCount = Number(note.analyzedMomentsCount);
  }
  return out;
}

function sanitizeTasks(tasks?: TeamTaskItem[]): TeamTaskItem[] | undefined {
  if (!Array.isArray(tasks)) return undefined;
  return tasks.slice(0, 200).map((t, idx) => {
    const item: TeamTaskItem = {
      id: toSafeFirestoreId(t.id || `task_${idx}`, 'task'),
      title: clampStr(t.title || 'تسک پیگیری', 300),
      status: t.status === 'DONE' || t.status === 'IN_PROGRESS' ? t.status : 'PENDING',
      priority: t.priority === 'HIGH' || t.priority === 'LOW' ? t.priority : 'MEDIUM',
      targetSection: t.targetSection === 'teamAction' ? 'teamAction' : 'followUpAction',
    };
    if (t.description) item.description = clampStr(t.description, 1500);
    if (t.startDate) item.startDate = clampStr(t.startDate, 40);
    if (t.dueDate) item.dueDate = clampStr(t.dueDate, 40);
    if (Array.isArray(t.assignees) && t.assignees.length > 0) {
      item.assignees = t.assignees
        .slice(0, 15)
        .map((a) => clampStr(a, 60))
        .filter(Boolean);
    }
    if (Array.isArray(t.reports) && t.reports.length > 0) {
      item.reports = t.reports.slice(0, 40).map((r, rIdx) => ({
        id: toSafeFirestoreId(r.id || `tr_${idx}_${rIdx}`, 'tr'),
        author: clampStr(r.author || 'تیم سرمایه‌گذاری', 80),
        date: clampStr(r.date || '', 40),
        text: clampStr(r.text || '', 1500),
        ...(r.createdAt ? { createdAt: clampStr(r.createdAt, 60) } : {}),
      }));
    }
    if (t.linkedMomentId) item.linkedMomentId = clampStr(t.linkedMomentId, 160);
    if (t.linkedEntityKey) item.linkedEntityKey = clampStr(t.linkedEntityKey, 160);
    if (t.sourceMomentId) item.sourceMomentId = clampStr(t.sourceMomentId, 160);
    if (t.createdAt) item.createdAt = clampStr(t.createdAt, 60);
    if (t.updatedAt) item.updatedAt = clampStr(t.updatedAt, 60);
    return item;
  });
}

function sanitizeNonCashBreakdown(
  items?: NonCashServiceItem[]
): NonCashServiceItem[] | undefined {
  if (!Array.isArray(items)) return undefined;
  return items.slice(0, 50).map((item, idx) => {
    const clean: NonCashServiceItem = {
      id: toSafeFirestoreId(item.id || `nc_${idx}`, 'nc'),
      category: clampStr(item.category || 'سایر خدمات', 120),
      title: clampStr(item.title || item.category || 'خدمت غیرنقدی', 200),
      allocatedAmount: Number.isFinite(Number(item.allocatedAmount))
        ? Math.max(0, Number(item.allocatedAmount))
        : 0,
      consumedAmount: Number.isFinite(Number(item.consumedAmount))
        ? Math.max(0, Number(item.consumedAmount))
        : 0,
    };
    if (item.notes) {
      clean.notes = clampStr(item.notes, 500);
    }
    return clean;
  });
}

function sanitizeFinancialTelemetry(
  tel?: TeamFinancialTelemetry
): TeamFinancialTelemetry | undefined {
  if (!tel) return undefined;
  const out: TeamFinancialTelemetry = {
    cashBalance: Number.isFinite(Number(tel.cashBalance)) ? Number(tel.cashBalance) : 0,
    monthlyBurnRate: Number.isFinite(Number(tel.monthlyBurnRate))
      ? Math.max(0, Number(tel.monthlyBurnRate))
      : 0,
    momGrowthPct: Number.isFinite(Number(tel.momGrowthPct)) ? Number(tel.momGrowthPct) : 0,
  };
  if (tel.cashInjected !== undefined && Number.isFinite(Number(tel.cashInjected))) {
    out.cashInjected = Math.max(0, Number(tel.cashInjected));
  }
  if (tel.nonCashTotal !== undefined && Number.isFinite(Number(tel.nonCashTotal))) {
    out.nonCashTotal = Math.max(0, Number(tel.nonCashTotal));
  }
  if (tel.updatedAt) {
    out.updatedAt = clampStr(tel.updatedAt, 100);
  }
  return out;
}

const VALID_SEAT_IDS = new Set<CommitteeSeatId>([
  'thiel_jobs',
  'musk_bezos',
  'porter_andreessen',
  'buffett',
  'dalio',
]);

const VALID_VERDICTS = new Set<CommitteeVerdict>([
  'STRONG_YES',
  'CONDITIONAL',
  'CAUTIOUS',
  'PASS',
]);

function sanitizeInvestmentMemo(
  memo?: InvestmentMemoData
): InvestmentMemoData | undefined {
  if (!memo) return undefined;
  const out: InvestmentMemoData = {
    dealThesisInput: clampStr(memo.dealThesisInput, 6000),
    dealStructureSummary: clampStr(memo.dealStructureSummary, 4000),
    executiveVerdict: clampStr(memo.executiveVerdict, 4000),
    oneLiner: clampStr(memo.oneLiner, 1500),
    corePainAndCurrentSolution: clampStr(memo.corePainAndCurrentSolution, 3000),
    tenXAdvantage: clampStr(memo.tenXAdvantage, 3000),
    focusAndExclusions: clampStr(memo.focusAndExclusions, 3000),
    techAndOpsArchitecture: clampStr(memo.techAndOpsArchitecture, 3000),
    scalabilityBottleneck: clampStr(memo.scalabilityBottleneck, 3000),
    growthFlywheel: clampStr(memo.growthFlywheel, 3000),
    realMarketSize: clampStr(memo.realMarketSize, 3000),
    competitorsAndSubstitutes: clampStr(memo.competitorsAndSubstitutes, 3000),
    supplierAndCustomerPower: clampStr(memo.supplierAndCustomerPower, 3000),
    revenueModel: clampStr(memo.revenueModel, 3000),
    currentTraction: clampStr(memo.currentTraction, 3000),
    unitEconomics: clampStr(memo.unitEconomics, 3000),
    liquidityAndRunway: clampStr(memo.liquidityAndRunway, 3000),
    teamAndTrackRecord: clampStr(memo.teamAndTrackRecord, 3000),
    capTableSummary: clampStr(memo.capTableSummary, 3000),
    macroAndRegulatoryRisks: clampStr(memo.macroAndRegulatoryRisks, 3000),
    theAsk: clampStr(memo.theAsk, 3000),
    committeeReviews: (memo.committeeReviews ?? []).slice(0, 10).map((r) => ({
      id: VALID_SEAT_IDS.has(r.id) ? r.id : 'thiel_jobs',
      seatTitle: clampStr(r.seatTitle, 150),
      lensTitle: clampStr(r.lensTitle, 200),
      verdict: VALID_VERDICTS.has(r.verdict) ? r.verdict : 'CONDITIONAL',
      analysis: clampStr(r.analysis, 2500),
      toughQuestions: (r.toughQuestions ?? [])
        .slice(0, 8)
        .map((q) => clampStr(q, 500))
        .filter(Boolean),
      keyCondition: clampStr(r.keyCondition, 800),
    })),
    dataGaps: (memo.dataGaps ?? [])
      .slice(0, 30)
      .map((g) => clampStr(g, 500))
      .filter(Boolean),
  };
  if (memo.generatedAt) {
    out.generatedAt = clampStr(memo.generatedAt, 100);
  }
  if (memo.updatedAt) {
    out.updatedAt = clampStr(memo.updatedAt, 100);
  }
  if (
    memo.basedOnMomentsCount !== undefined &&
    Number.isFinite(Number(memo.basedOnMomentsCount))
  ) {
    out.basedOnMomentsCount = Math.max(0, Number(memo.basedOnMomentsCount));
  }
  return out;
}

export function getCanonicalTeamDocId(team: Pick<TeamRecord, 'id' | 'name'>): string {
  return toSafeFirestoreId(team.id || team.name, 'team');
}

function normalizeMemberRole(raw: unknown): TeamMemberRole {
  if (
    raw === 'editor' ||
    raw === 'viewer' ||
    raw === 'team_editor' ||
    raw === 'team_viewer'
  ) {
    return raw;
  }
  return 'viewer';
}

function sanitizeAllowedTeamIds(ids?: string[]): string[] {
  if (!Array.isArray(ids)) return [];
  const unique = new Set<string>();
  for (const raw of ids) {
    const clean = toSafeFirestoreId(String(raw ?? ''), 'team');
    if (clean) unique.add(clean);
    if (unique.size >= 20) break;
  }
  return Array.from(unique);
}

export async function checkUserWorkspaceAccess(
  user: User
): Promise<WorkspaceAccessState> {
  if (!user.emailVerified) {
    return {
      isAuthorized: false,
      isAdmin: false,
      isTeamScoped: false,
      allowedTeamIds: [],
      role: 'unauthorized',
    };
  }

  const emailLower = (user.email ?? '').trim().toLowerCase();
  if (emailLower === ADMIN_BOOTSTRAP_EMAIL) {
    return {
      isAuthorized: true,
      isAdmin: true,
      isTeamScoped: false,
      allowedTeamIds: [],
      role: 'admin',
    };
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      return {
        isAuthorized: true,
        isAdmin: true,
        isTeamScoped: false,
        allowedTeamIds: [],
        role: 'admin',
      };
    }
  } catch {
    // Non-admin user reading own admin marker returns false if not present
  }

  if (emailLower) {
    try {
      const memberSnap = await getDoc(doc(db, 'team_members', emailLower));
      if (memberSnap.exists()) {
        const data = memberSnap.data();
        const role = normalizeMemberRole(data.role);
        const allowedTeamIds = sanitizeAllowedTeamIds(
          Array.isArray(data.allowedTeamIds) ? data.allowedTeamIds.map(String) : []
        );
        const isTeamScoped = role === 'team_editor' || role === 'team_viewer';
        if (isTeamScoped && allowedTeamIds.length === 0) {
          return {
            isAuthorized: false,
            isAdmin: false,
            isTeamScoped: true,
            allowedTeamIds: [],
            role: 'unauthorized',
          };
        }
        return {
          isAuthorized: true,
          isAdmin: false,
          isTeamScoped,
          allowedTeamIds,
          role,
        };
      }
    } catch {
      // Not listed
    }
  }

  return {
    isAuthorized: false,
    isAdmin: false,
    isTeamScoped: false,
    allowedTeamIds: [],
    role: 'unauthorized',
  };
}

export function subscribeToTeamMembers(
  onMembers: (members: TeamMemberRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'team_members'),
    (snapshot) => {
      const list: TeamMemberRecord[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const createdTs =
            data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
          return {
            email: String(data.email ?? d.id),
            name: String(data.name ?? ''),
            role: normalizeMemberRole(data.role),
            allowedTeamIds: Array.isArray(data.allowedTeamIds)
              ? data.allowedTeamIds.map(String)
              : [],
            addedBy: String(data.addedBy ?? ''),
            createdAtMs: createdTs,
          };
        })
        .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      onMembers(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'team_members');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function upsertTeamMemberInFirestore(
  adminUser: User,
  rawEmail: string,
  name: string,
  role: TeamMemberRole,
  allowedTeamIds: string[] = []
): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email)) {
    throw new Error('فرمت ایمیل گوگل کاربر معتبر نیست.');
  }
  const isTeamScoped = role === 'team_editor' || role === 'team_viewer';
  const cleanTeamIds = isTeamScoped ? sanitizeAllowedTeamIds(allowedTeamIds) : [];
  if (isTeamScoped && cleanTeamIds.length === 0) {
    throw new Error('برای دسترسی سطح تیم، باید حداقل یک تیم را انتخاب کنید.');
  }

  const path = `team_members/${email}`;
  const ref = doc(db, 'team_members', email);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const existingData = existingSnap.exists() ? existingSnap.data() : null;
  const payload: Record<string, unknown> = {
    email,
    name: clampStr(name || email.split('@')[0], 120),
    role,
    allowedTeamIds: cleanTeamIds,
    addedBy: clampStr(adminUser.email || adminUser.uid, 160),
    createdAt: existingData?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(
      err,
      existingSnap.exists() ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function removeTeamMemberFromFirestore(rawEmail: string): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  const path = `team_members/${email}`;
  try {
    await deleteDoc(doc(db, 'team_members', email));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface BackupSheetConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle?: string;
  autoBackupEnabled: boolean;
  mirrorLegacyGasEnabled?: boolean;
  lastBackupAt?: string;
  lastBackupBy?: string;
  lastBackupTeamsCount?: number;
  lastBackupMomentsCount?: number;
}

function sanitizeBackupSheetConfig(raw: unknown): BackupSheetConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const spreadsheetId = clampStr(obj.spreadsheetId, 200);
  const spreadsheetUrl = clampStr(obj.spreadsheetUrl, 1000);
  if (!spreadsheetId && !spreadsheetUrl && !obj.mirrorLegacyGasEnabled) {
    return null;
  }
  const result: BackupSheetConfig = {
    spreadsheetId,
    spreadsheetUrl,
    autoBackupEnabled: Boolean(obj.autoBackupEnabled),
  };
  const title = clampStr(obj.spreadsheetTitle, 200);
  if (title) result.spreadsheetTitle = title;
  if (typeof obj.mirrorLegacyGasEnabled === 'boolean') {
    result.mirrorLegacyGasEnabled = obj.mirrorLegacyGasEnabled;
  }
  const lastAt = clampStr(obj.lastBackupAt, 100);
  if (lastAt) result.lastBackupAt = lastAt;
  const lastBy = clampStr(obj.lastBackupBy, 160);
  if (lastBy) result.lastBackupBy = lastBy;
  if (typeof obj.lastBackupTeamsCount === 'number' && Number.isFinite(obj.lastBackupTeamsCount)) {
    result.lastBackupTeamsCount = obj.lastBackupTeamsCount;
  }
  if (
    typeof obj.lastBackupMomentsCount === 'number' &&
    Number.isFinite(obj.lastBackupMomentsCount)
  ) {
    result.lastBackupMomentsCount = obj.lastBackupMomentsCount;
  }
  return result;
}

export function subscribeToWorkspaceConfig(
  onConfig: (
    customColumns: Record<KanbanBasis, string[]>,
    backupSheetConfig: BackupSheetConfig | null
  ) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'workspace_config', 'default'),
    (snap) => {
      if (!snap.exists()) {
        onConfig({ stage: [], pillar: [], source: [] }, null);
        return;
      }
      const data = snap.data();
      const cols = data.customColumnsByBasis as Record<string, unknown> | undefined;
      const parsedCols: Record<KanbanBasis, string[]> =
        cols && typeof cols === 'object'
          ? {
              stage: Array.isArray(cols.stage) ? cols.stage.map(String) : [],
              pillar: Array.isArray(cols.pillar) ? cols.pillar.map(String) : [],
              source: Array.isArray(cols.source) ? cols.source.map(String) : [],
            }
          : { stage: [], pillar: [], source: [] };
      const parsedBackup = sanitizeBackupSheetConfig(data.backupSheetConfig);
      onConfig(parsedCols, parsedBackup);
    },
    () => {
      // Optional config doc
    }
  );
}

export async function saveWorkspaceColumnsInFirestore(
  user: User,
  customColumnsByBasis: Record<KanbanBasis, string[]>
): Promise<void> {
  const ref = doc(db, 'workspace_config', 'default');
  try {
    const existingSnap = await getDoc(ref);
    const existingBackup = existingSnap.exists()
      ? sanitizeBackupSheetConfig(existingSnap.data().backupSheetConfig)
      : null;

    const payload: Record<string, unknown> = {
      id: 'default',
      customColumnsByBasis: {
        stage: customColumnsByBasis.stage.slice(0, 30),
        pillar: customColumnsByBasis.pillar.slice(0, 30),
        source: customColumnsByBasis.source.slice(0, 30),
      },
      updatedBy: clampStr(user.email || user.uid, 160),
      updatedAt: serverTimestamp(),
    };
    if (existingBackup) {
      payload.backupSheetConfig = existingBackup;
    }

    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'workspace_config/default');
  }
}

export async function saveBackupSheetConfigInFirestore(
  user: User,
  config: BackupSheetConfig
): Promise<void> {
  const ref = doc(db, 'workspace_config', 'default');
  try {
    const existingSnap = await getDoc(ref);
    const existingCols = existingSnap.exists()
      ? (existingSnap.data().customColumnsByBasis as Record<string, unknown> | undefined)
      : undefined;

    const cleanBackup = sanitizeBackupSheetConfig(config) ?? {
      spreadsheetId: '',
      spreadsheetUrl: '',
      autoBackupEnabled: false,
      mirrorLegacyGasEnabled: Boolean(config.mirrorLegacyGasEnabled),
    };

    await setDoc(ref, {
      id: 'default',
      customColumnsByBasis: {
        stage: Array.isArray(existingCols?.stage) ? existingCols.stage.map(String).slice(0, 30) : [],
        pillar: Array.isArray(existingCols?.pillar)
          ? existingCols.pillar.map(String).slice(0, 30)
          : [],
        source: Array.isArray(existingCols?.source)
          ? existingCols.source.map(String).slice(0, 30)
          : [],
      },
      backupSheetConfig: cleanBackup,
      updatedBy: clampStr(user.email || user.uid, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'workspace_config/default');
  }
}

export async function upsertTeamInFirestore(
  user: User,
  team: TeamRecord,
  options?: { isTeamFounder?: boolean }
): Promise<string> {
  const docId = getCanonicalTeamDocId(team);
  const path = `teams/${docId}`;
  const ref = doc(db, 'teams', docId);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const existingData = existingSnap.exists() ? existingSnap.data() : null;
  const founderExisting = options?.isTeamFounder ? existingData : null;
  const stage: LifecycleStage = VALID_STAGES.has(team.stage) ? team.stage : 'Watch list';

  const payload: Record<string, unknown> = {
    id: docId,
    ownerId: existingData?.ownerId ? String(existingData.ownerId) : user.uid,
    name: founderExisting ? String(founderExisting.name) : clampStr(team.name || 'تیم بدون نام', 200),
    stage: founderExisting ? String(founderExisting.stage) : stage,
    pillar: founderExisting ? String(founderExisting.pillar) : clampStr(team.pillar || 'عمومی', 200),
    source: founderExisting ? String(founderExisting.source) : clampStr(team.source || 'Capex', 100),
    injectionType: founderExisting
      ? String(founderExisting.injectionType)
      : clampStr(team.injectionType || 'Cash', 50),
    isStarred: founderExisting ? Boolean(founderExisting.isStarred) : Boolean(team.isStarred),
    logoUrl: clampStr(team.logoUrl, 1000),
    driveUrl: clampStr(team.driveUrl, 1000),
    estimatedValuation: Number.isFinite(Number(team.estimatedValuation))
      ? Number(team.estimatedValuation)
      : 0,
    registeredCapital: Number.isFinite(Number(team.registeredCapital))
      ? Number(team.registeredCapital)
      : 0,
    investmentAmount: Number.isFinite(Number(team.investmentAmount))
      ? Number(team.investmentAmount)
      : 0,
    revenueShare: clampStr(team.revenueShare || '۰٪', 100),
    gmv: Number.isFinite(Number(team.gmv)) ? Number(team.gmv) : 0,
    priorityOrder: founderExisting
      ? Number(founderExisting.priorityOrder ?? 0)
      : Number.isFinite(Number(team.priorityOrder))
      ? Number(team.priorityOrder)
      : 0,
    capTable: sanitizeCapTable(team.capTable),
    contract: founderExisting ? founderExisting.contract : sanitizeContract(team.contract),
    pnlRecords: sanitizePnlRecords(team.pnlRecords),
    pnlConfig: sanitizePnlConfig(team.pnlConfig),
    createdAt: existingData?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const sanitizedNote = sanitizeStatusNote(team.statusNote);
  if (sanitizedNote) {
    payload.statusNote = sanitizedNote;
  }

  const sanitizedTasks = sanitizeTasks(team.tasks);
  if (sanitizedTasks) {
    payload.tasks = sanitizedTasks;
  }

  const sanitizedNonCash = sanitizeNonCashBreakdown(team.nonCashBreakdown);
  if (sanitizedNonCash) {
    payload.nonCashBreakdown = sanitizedNonCash;
  }

  const sanitizedTelemetry = sanitizeFinancialTelemetry(team.financialTelemetry);
  if (sanitizedTelemetry) {
    payload.financialTelemetry = sanitizedTelemetry;
  }

  if (founderExisting) {
    if (founderExisting.investmentMemo !== undefined) {
      payload.investmentMemo = founderExisting.investmentMemo;
    }
  } else {
    const sanitizedMemo = sanitizeInvestmentMemo(team.investmentMemo);
    if (sanitizedMemo) {
      payload.investmentMemo = sanitizedMemo;
    }
  }

  if (team.description) {
    payload.description = clampStr(team.description, 3000);
  }

  try {
    await setDoc(ref, payload);
    return docId;
  } catch (err) {
    handleFirestoreError(
      err,
      existingSnap.exists() ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function createMomentInFirestore(
  user: User,
  moment: MomentRecord,
  parentTeam?: TeamRecord,
  options?: { isTeamFounder?: boolean }
): Promise<void> {
  const safeTeamId =
    parentTeam && !options?.isTeamFounder
      ? await upsertTeamInFirestore(user, parentTeam)
      : toSafeFirestoreId(parentTeam?.id || moment.teamId || moment.teamName, 'team');

  const docId = toSafeFirestoreId(moment.id, 'moment');
  const path = `moments/${docId}`;
  const ref = doc(db, 'moments', docId);

  const payload = {
    id: docId,
    ownerId: user.uid,
    teamId: safeTeamId,
    teamName: clampStr(moment.teamName || parentTeam?.name || 'تیم', 200),
    date: clampStr(moment.date, 40),
    type: clampStr(moment.type || 'جلسه', 100),
    author: clampStr(moment.author || user.displayName || 'تیم سرمایه‌گذاری', 150),
    summary: clampStr(moment.summary || '—', 5000),
    nextSteps: clampStr(moment.nextSteps ?? '', 2000),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

function mapTeamDocToRecord(docId: string, data: Record<string, unknown>): TeamRecord {
  return {
    id: String(data.id ?? docId),
    name: String(data.name ?? ''),
    stage: (VALID_STAGES.has(String(data.stage)) ? data.stage : 'Watch list') as LifecycleStage,
    pillar: String(data.pillar ?? 'عمومی'),
    source: String(data.source ?? 'Capex'),
    injectionType: String(data.injectionType ?? 'Cash'),
    isStarred: Boolean(data.isStarred),
    logoUrl: String(data.logoUrl ?? ''),
    driveUrl: String(data.driveUrl ?? ''),
    estimatedValuation: Number(data.estimatedValuation ?? 0),
    registeredCapital: Number(data.registeredCapital ?? 0),
    investmentAmount: Number(data.investmentAmount ?? 0),
    revenueShare: String(data.revenueShare ?? '۰٪'),
    gmv: Number(data.gmv ?? 0),
    priorityOrder: Number(data.priorityOrder ?? 0),
    capTable: Array.isArray(data.capTable) ? (data.capTable as CapTableColumn[]) : [],
    contract: (data.contract as ContractAnalysis) ?? {
      contractUrl: '',
      summary: '',
      keyHighlights: [],
      basalamObligations: [],
      partnerObligations: [],
      kpis: [],
    },
    pnlRecords: Array.isArray(data.pnlRecords)
      ? (data.pnlRecords as Array<Record<string, unknown>>).map((r) => ({
          ...(r as unknown as PnlPeriodRecord),
          nmv: Number(r.nmv ?? r.nmc ?? 0),
        }))
      : [],
    pnlConfig: (data.pnlConfig as PnlSheetConfig) ?? undefined,
    statusNote: data.statusNote ? (data.statusNote as TeamStatusNote) : undefined,
    tasks: Array.isArray(data.tasks) ? (data.tasks as TeamTaskItem[]) : undefined,
    nonCashBreakdown: Array.isArray(data.nonCashBreakdown)
      ? (data.nonCashBreakdown as NonCashServiceItem[])
      : undefined,
    financialTelemetry: data.financialTelemetry
      ? (data.financialTelemetry as TeamFinancialTelemetry)
      : undefined,
    investmentMemo: data.investmentMemo
      ? (data.investmentMemo as InvestmentMemoData)
      : undefined,
    description: data.description ? String(data.description) : undefined,
  };
}

function mapMomentDocToRecord(
  docId: string,
  data: Record<string, unknown>
): { _createdMs: number; record: MomentRecord } {
  const createdTs = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
  return {
    _createdMs: createdTs,
    record: {
      id: String(data.id ?? docId),
      teamId: String(data.teamId ?? ''),
      teamName: String(data.teamName ?? ''),
      date: String(data.date ?? ''),
      type: String(data.type ?? 'جلسه'),
      author: String(data.author ?? ''),
      summary: String(data.summary ?? ''),
      nextSteps: data.nextSteps ? String(data.nextSteps) : '',
    },
  };
}

export function subscribeToPortfolioCloud(
  _user: User,
  onTeams: (teams: TeamRecord[]) => void,
  onMoments: (moments: MomentRecord[]) => void,
  onError: (err: Error) => void,
  scopedTeamIds?: string[]
): Unsubscribe {
  // Team-scoped portal mode: subscribe ONLY to the exact allowed team docs and their moments
  if (Array.isArray(scopedTeamIds) && scopedTeamIds.length > 0) {
    const cleanIds = sanitizeAllowedTeamIds(scopedTeamIds);
    const teamsMap = new Map<string, TeamRecord>();
    const momentsByTeam = new Map<string, Array<{ _createdMs: number; record: MomentRecord }>>();
    const unsubs: Unsubscribe[] = [];

    const emitTeams = () => {
      onTeams(Array.from(teamsMap.values()));
    };

    const emitMoments = () => {
      const merged: Array<{ _createdMs: number; record: MomentRecord }> = [];
      for (const arr of momentsByTeam.values()) {
        merged.push(...arr);
      }
      merged.sort((a, b) => b._createdMs - a._createdMs);
      onMoments(merged.map((x) => x.record));
    };

    for (const teamId of cleanIds) {
      const teamRef = doc(db, 'teams', teamId);
      unsubs.push(
        onSnapshot(
          teamRef,
          (snap) => {
            if (snap.exists()) {
              teamsMap.set(teamId, mapTeamDocToRecord(snap.id, snap.data()));
            } else {
              teamsMap.delete(teamId);
            }
            emitTeams();
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.GET, `teams/${teamId}`);
            } catch (e) {
              onError(e instanceof Error ? e : new Error(String(e)));
            }
          }
        )
      );

      const qMoments = query(collection(db, 'moments'), where('teamId', '==', teamId));
      unsubs.push(
        onSnapshot(
          qMoments,
          (snapshot) => {
            const list = snapshot.docs.map((d) => mapMomentDocToRecord(d.id, d.data()));
            momentsByTeam.set(teamId, list);
            emitMoments();
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, `moments?teamId=${teamId}`);
            } catch (e) {
              onError(e instanceof Error ? e : new Error(String(e)));
            }
          }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }

  // Portfolio-wide Basalam colleague / Admin mode
  const teamsRef = collection(db, 'teams');
  const momentsRef = collection(db, 'moments');

  const unsubTeams = onSnapshot(
    teamsRef,
    (snapshot) => {
      const list: TeamRecord[] = snapshot.docs.map((d) =>
        mapTeamDocToRecord(d.id, d.data())
      );
      onTeams(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'teams');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  const unsubMoments = onSnapshot(
    momentsRef,
    (snapshot) => {
      const list: MomentRecord[] = snapshot.docs
        .map((d) => mapMomentDocToRecord(d.id, d.data()))
        .sort((a, b) => b._createdMs - a._createdMs)
        .map((x) => x.record);
      onMoments(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'moments');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  return () => {
    unsubTeams();
    unsubMoments();
  };
}

const VALID_SLIDE_LAYOUTS = new Set<WeeklySlideLayoutVariant>([
  'growth_spotlight',
  'risk_turnaround',
  'decision_brief',
  'execution_sprint',
  'executive_pulse',
]);

const VALID_SLIDE_TONES = new Set<WeeklySlideTone>([
  'positive',
  'neutral',
  'warning',
  'critical',
]);

function sanitizeSlideMetric(m: Partial<WeeklySlideMetric> | undefined): WeeklySlideMetric {
  const out: WeeklySlideMetric = {
    label: clampStr(m?.label || 'شاخص', 120),
    value: clampStr(m?.value || '—', 120),
  };
  if (m?.delta) out.delta = clampStr(m.delta, 80);
  if (m?.note) out.note = clampStr(m.note, 200);
  if (m?.tone && VALID_SLIDE_TONES.has(m.tone)) out.tone = m.tone;
  return out;
}

function sanitizeSlideBlock(b: Partial<WeeklySlideBlock> | undefined): WeeklySlideBlock {
  const out: WeeklySlideBlock = {
    title: clampStr(b?.title || 'مورد', 160),
    detail: clampStr(b?.detail || '', 600),
  };
  if (b?.tag) out.tag = clampStr(b.tag, 60);
  if (b?.progressPct !== undefined && Number.isFinite(Number(b.progressPct))) {
    out.progressPct = Math.max(0, Math.min(100, Math.round(Number(b.progressPct))));
  }
  return out;
}

function sanitizeSlideChartSeries(
  series?: WeeklySlideChartPoint[]
): WeeklySlideChartPoint[] | undefined {
  if (!Array.isArray(series) || series.length === 0) return undefined;
  return series.slice(0, 12).map((pt, idx) => {
    const clean: WeeklySlideChartPoint = {
      label: clampStr(pt.label || `دوره ${idx + 1}`, 40),
      primaryValue: Number.isFinite(Number(pt.primaryValue)) ? Number(pt.primaryValue) : 0,
    };
    if (pt.secondaryValue !== undefined && Number.isFinite(Number(pt.secondaryValue))) {
      clean.secondaryValue = Number(pt.secondaryValue);
    }
    return clean;
  });
}

function sanitizeWeeklyDynamicSlide(slide?: WeeklyDynamicSlide): WeeklyDynamicSlide | undefined {
  if (!slide) return undefined;
  const layoutVariant: WeeklySlideLayoutVariant = VALID_SLIDE_LAYOUTS.has(slide.layoutVariant)
    ? slide.layoutVariant
    : 'executive_pulse';
  const tone: WeeklySlideTone = VALID_SLIDE_TONES.has(slide.tone) ? slide.tone : 'neutral';

  const clean: WeeklyDynamicSlide = {
    layoutVariant,
    layoutReason: clampStr(slide.layoutReason, 300),
    tone,
    statusLabel: clampStr(slide.statusLabel || 'گزارش هفتگی', 80),
    headline: clampStr(slide.headline || 'به‌روزرسانی هفتگی تیم', 240),
    subheadline: clampStr(slide.subheadline, 600),
    heroStat: sanitizeSlideMetric(slide.heroStat),
    metrics: (slide.metrics ?? []).slice(0, 6).map((m) => sanitizeSlideMetric(m)),
    historyComparisonTitle: clampStr(slide.historyComparisonTitle || 'مقایسه با روند گذشته', 140),
    historyComparisonBody: clampStr(slide.historyComparisonBody, 1200),
    primarySectionTitle: clampStr(slide.primarySectionTitle || 'محورهای کلیدی', 140),
    primaryItems: (slide.primaryItems ?? []).slice(0, 6).map((b) => sanitizeSlideBlock(b)),
    secondarySectionTitle: clampStr(slide.secondarySectionTitle || 'ریسک‌ها و گلوگاه‌ها', 140),
    secondaryItems: (slide.secondaryItems ?? []).slice(0, 6).map((b) => sanitizeSlideBlock(b)),
    decisionTitle: clampStr(slide.decisionTitle || 'تصمیم و اقدام هفته آینده', 140),
    decisionAsk: clampStr(slide.decisionAsk, 1000),
  };

  if (slide.chartTitle) clean.chartTitle = clampStr(slide.chartTitle, 140);
  if (slide.chartUnit) clean.chartUnit = clampStr(slide.chartUnit, 60);
  const cleanChart = sanitizeSlideChartSeries(slide.chartSeries);
  if (cleanChart) clean.chartSeries = cleanChart;
  if (slide.generatedAt) clean.generatedAt = clampStr(slide.generatedAt, 100);
  if (slide.editedAt) clean.editedAt = clampStr(slide.editedAt, 100);

  return clean;
}

function sanitizeWeeklyEntries(
  entries: Record<string, WeeklyTeamSlideEntry> | undefined
): Record<string, WeeklyTeamSlideEntry> {
  const result: Record<string, WeeklyTeamSlideEntry> = {};
  if (!entries || typeof entries !== 'object') return result;

  let count = 0;
  for (const [rawKey, entry] of Object.entries(entries)) {
    if (count >= 60) break;
    const safeTeamId = toSafeFirestoreId(entry?.teamId || rawKey, 'team');
    if (!safeTeamId) continue;

    const cleanEntry: WeeklyTeamSlideEntry = {
      teamId: safeTeamId,
      weeklyBriefText: clampStr(entry?.weeklyBriefText ?? '', 5000),
    };
    const cleanSlide = sanitizeWeeklyDynamicSlide(entry?.slide);
    if (cleanSlide) cleanEntry.slide = cleanSlide;
    if (entry?.updatedAt) cleanEntry.updatedAt = clampStr(entry.updatedAt, 100);

    result[safeTeamId] = cleanEntry;
    count++;
  }
  return result;
}

export function subscribeToWeeklyReviews(
  onSessions: (sessions: WeeklyReviewSession[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'weekly_reviews'),
    (snapshot) => {
      const list: WeeklyReviewSession[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          const createdAtMs =
            data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : 0;
          const updatedAtMs =
            data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : createdAtMs;
          const rawTeamIds = Array.isArray(data.teamIds) ? data.teamIds.map(String) : [];
          const rawEntries =
            data.entriesByTeamId && typeof data.entriesByTeamId === 'object'
              ? (data.entriesByTeamId as Record<string, WeeklyTeamSlideEntry>)
              : {};
          return {
            id: String(data.id ?? d.id),
            ownerId: String(data.ownerId ?? ''),
            title: String(data.title ?? 'جلسه هفتگی پرتفو'),
            meetingDate: String(data.meetingDate ?? ''),
            notes: data.notes ? String(data.notes) : undefined,
            teamIds: rawTeamIds,
            entriesByTeamId: rawEntries,
            createdAtMs,
            updatedAtMs,
          };
        })
        .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      onSessions(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'weekly_reviews');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function upsertWeeklyReviewInFirestore(
  user: User,
  session: WeeklyReviewSession
): Promise<string> {
  const docId = toSafeFirestoreId(session.id || `week_${Date.now()}`, 'week');
  const path = `weekly_reviews/${docId}`;
  const ref = doc(db, 'weekly_reviews', docId);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  const existingData = existingSnap.exists() ? existingSnap.data() : null;
  const cleanTeamIds: string[] = [];
  const seen = new Set<string>();
  for (const tid of session.teamIds ?? []) {
    const clean = toSafeFirestoreId(String(tid), 'team');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      cleanTeamIds.push(clean);
    }
    if (cleanTeamIds.length >= 60) break;
  }

  const payload: Record<string, unknown> = {
    id: docId,
    ownerId: existingData?.ownerId ? String(existingData.ownerId) : user.uid,
    title: clampStr(session.title || 'جلسه هفتگی پرتفو', 200),
    meetingDate: clampStr(session.meetingDate || '', 60),
    teamIds: cleanTeamIds,
    entriesByTeamId: sanitizeWeeklyEntries(session.entriesByTeamId),
    createdAt: existingData?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (session.notes !== undefined && session.notes.trim()) {
    payload.notes = clampStr(session.notes, 3000);
  }

  try {
    await setDoc(ref, payload);
    return docId;
  } catch (err) {
    handleFirestoreError(
      err,
      existingSnap.exists() ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteWeeklyReviewInFirestore(reviewId: string): Promise<void> {
  const docId = toSafeFirestoreId(reviewId, 'week');
  const path = `weekly_reviews/${docId}`;
  try {
    await deleteDoc(doc(db, 'weekly_reviews', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

