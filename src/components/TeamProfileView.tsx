import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Flame,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  Loader2,
  MessageSquareText,
  Pencil,
  PieChart,
  Plus,
  Printer,
  Save,
  Scale,
  Star,
  Trash2,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  ContractAnalysis,
  LIFECYCLE_STAGES,
  LifecycleStage,
  MomentRecord,
  PnlPeriodRecord,
  PnlSheetConfig,
  TaskPriority,
  TaskReportEntry,
  TaskStatus,
  TaskTargetNoteSection,
  TeamRecord,
  TeamStatusNote,
  TeamSubPage,
  TeamTaskItem,
} from '../types/portfolio';
import { GeminiContractResult } from '../services/sheetsApi';
import {
  doesMomentBelongToTeam,
  formatCurrencyMillion,
  formatNumber,
  toEnglishDigits,
} from '../utils/formatters';
import {
  formatBillionOrMillion,
  getTeamNonCashSummary,
  getTeamRunwayInfo,
} from '../utils/portfolioMetrics';
import { aggregateAllPortfolioTasks, UnifiedTaskItem } from '../utils/taskSync';
import { CapTableCornerCard } from './CapTableCornerCard';
import { CapTableSection } from './CapTableSection';
import { ContractAndKpiSection } from './ContractAndKpiSection';
import {
  MeetingCommitPayload,
  MeetingCommitResult,
} from './MeetingMinutesIngestPanel';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import { TeamDriveDataRoomSubPage } from './TeamDriveDataRoomSubPage';
import { TeamFinancialsSubPage } from './TeamFinancialsSubPage';
import { TeamInvestmentMemoSubPage } from './TeamInvestmentMemoSubPage';
import { TeamLogo } from './TeamLogo';
import { TeamPnlPage } from './TeamPnlPage';
import { TeamReportsSubPage } from './TeamReportsSubPage';
import { TeamStatusStickyNote } from './TeamStatusStickyNote';
import { TeamTasksSubPage } from './TeamTasksSubPage';

interface TeamProfileViewProps {
  team: TeamRecord;
  allTeams: TeamRecord[];
  moments: MomentRecord[];
  knownPeople: string[];
  scriptUrl: string;
  initialSubPage?: TeamSubPage;
  isTeamPortalMode?: boolean;
  isReadOnly?: boolean;
  isAdmin?: boolean;
  onOpenTeamAccessModal?: (teamId: string) => void;
  backLabel?: string;
  onBack: () => void;
  onToggleStar: (team: TeamRecord) => Promise<void>;
  onSaveFullProfile: (updatedTeam: TeamRecord) => Promise<void>;
  onSaveContractAndKpis: (
    teamId: string,
    teamName: string,
    contract: ContractAnalysis
  ) => Promise<void>;
  onAutoPersistAiAnalysis: (updatedTeam: TeamRecord) => Promise<void>;
  onSaveStatusNote: (updatedTeam: TeamRecord) => Promise<void>;
  onAddTask: (payload: {
    teamId: string;
    title: string;
    description?: string;
    priority: TaskPriority;
    startDate?: string;
    dueDate?: string;
    assignees?: string[];
    targetSection: TaskTargetNoteSection;
  }) => Promise<void>;
  onUpdateTask: (
    task: UnifiedTaskItem,
    patch: {
      title?: string;
      description?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      startDate?: string;
      dueDate?: string;
      assignees?: string[];
      reports?: TaskReportEntry[];
      targetSection?: TaskTargetNoteSection;
    }
  ) => Promise<void>;
  onDeleteTask: (task: UnifiedTaskItem) => Promise<void>;
  onAddMoment: (payload: {
    teamId: string;
    teamName: string;
    date: string;
    type: string;
    author: string;
    summary: string;
    nextSteps: string;
  }) => Promise<void>;
  onCommitMeetingIngest: (
    payload: MeetingCommitPayload
  ) => Promise<MeetingCommitResult>;
  onOpenTeamProfile?: (
    teamId: string,
    subPage?: TeamSubPage
  ) => void;
  onOpenTaskManager?: () => void;
  onOpenMeetingsIngest?: () => void;
}

export function TeamProfileView({
  team,
  allTeams,
  moments,
  knownPeople,
  scriptUrl,
  initialSubPage = 'overview',
  isTeamPortalMode = false,
  isReadOnly = false,
  isAdmin = false,
  onOpenTeamAccessModal,
  backLabel,
  onBack,
  onToggleStar,
  onSaveFullProfile,
  onSaveContractAndKpis,
  onAutoPersistAiAnalysis,
  onSaveStatusNote,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
  onAddMoment,
  onCommitMeetingIngest,
  onOpenTeamProfile,
  onOpenTaskManager,
  onOpenMeetingsIngest,
}: TeamProfileViewProps) {
  const [draft, setDraft] = useState<TeamRecord>(team);
  const [activeSubPage, setActiveSubPage] = useState<TeamSubPage>(initialSubPage);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [editingDrive, setEditingDrive] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingContract, setIsSavingContract] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [newHighlightBottom, setNewHighlightBottom] = useState('');
  const [metricDrafts, setMetricDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    setDraft(team);
    setMetricDrafts({});
    setProfileNotice(null);
    setProfileError(null);
  }, [team]);

  useEffect(() => {
    setActiveSubPage(
      isTeamPortalMode && initialSubPage === 'memo' ? 'overview' : initialSubPage
    );
  }, [team.id, initialSubPage, isTeamPortalMode]);

  const teamMoments = useMemo(
    () =>
      moments
        .filter((m) => doesMomentBelongToTeam(m, draft))
        .sort((a, b) => {
          const da = toEnglishDigits(a.gregorianDate || a.date || '');
          const db = toEnglishDigits(b.gregorianDate || b.date || '');
          return db.localeCompare(da);
        }),
    [moments, draft]
  );

  const teamTasks = useMemo(
    () => aggregateAllPortfolioTasks([draft], teamMoments),
    [draft, teamMoments]
  );

  const openTasksCount = useMemo(
    () => teamTasks.filter((t) => t.status !== 'DONE').length,
    [teamTasks]
  );

  const activeTask = useMemo(
    () =>
      activeTaskId
        ? teamTasks.find((t) => t.id === activeTaskId || t.entityId === activeTaskId) ?? null
        : null,
    [teamTasks, activeTaskId]
  );

  const handleNumericMetricChange = (
    field: 'estimatedValuation' | 'registeredCapital' | 'investmentAmount',
    rawVal: string
  ) => {
    const normalized = toEnglishDigits(rawVal).replace(/[^0-9.]/g, '');
    setMetricDrafts((prev) => ({ ...prev, [field]: normalized }));
    const parsed = normalized === '' || normalized === '.' ? 0 : parseFloat(normalized);
    setDraft((prev) => ({
      ...prev,
      [field]: Number.isFinite(parsed) ? parsed : 0,
    }));
  };

  const handleSavePnl = async (
    pnlRecords: PnlPeriodRecord[],
    pnlConfig: PnlSheetConfig
  ) => {
    const latestPnl = pnlRecords[pnlRecords.length - 1];
    const updatedTeam: TeamRecord = {
      ...draft,
      pnlRecords,
      pnlConfig,
      ...(latestPnl ? { gmv: latestPnl.gmv } : {}),
    };
    setDraft(updatedTeam);
    await onSaveFullProfile(updatedTeam);
  };

  const handleSaveProfileClick = async () => {
    setProfileError(null);
    setProfileNotice(null);
    const totalCap = draft.capTable.reduce((acc, col) => acc + col.percentage, 0);
    if (Math.abs(totalCap - 100) >= 0.01) {
      setProfileError(
        `جمع کل سهام (Cap Table) باید دقیقاً ۱۰۰٪ باشد (جمع فعلی: ${totalCap.toFixed(1)}٪).`
      );
      return;
    }

    setIsSavingProfile(true);
    try {
      await onSaveFullProfile(draft);
      setProfileNotice(
        'پروفایل تیم، ساختار سهام و شاخص‌های مالی با موفقیت در حافظه ابری ذخیره شد.'
      );
    } catch (err: unknown) {
      setProfileError(
        err instanceof Error ? err.message : 'خطا در ذخیره‌سازی پروفایل تیم'
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSaveContractClick = async (contract: ContractAnalysis) => {
    setIsSavingContract(true);
    try {
      await onSaveContractAndKpis(draft.id, draft.name, contract);
      setDraft((prev) => ({ ...prev, contract }));
    } finally {
      setIsSavingContract(false);
    }
  };

  const handleApplyAiResult = async (result: GeminiContractResult) => {
    const fin = result.extractedFinancials;
    const nextDraft: TeamRecord = {
      ...draft,
      contract: result.contract,
      ...(result.extractedCapTable && result.extractedCapTable.length > 0
        ? { capTable: result.extractedCapTable }
        : {}),
      ...(fin?.estimatedValuation && fin.estimatedValuation > 0
        ? { estimatedValuation: fin.estimatedValuation }
        : {}),
      ...(fin?.registeredCapital && fin.registeredCapital > 0
        ? { registeredCapital: fin.registeredCapital }
        : {}),
      ...(fin?.investmentAmount && fin.investmentAmount > 0
        ? { investmentAmount: fin.investmentAmount }
        : {}),
      ...(fin?.revenueShare ? { revenueShare: fin.revenueShare } : {}),
    };
    setDraft(nextDraft);
    setMetricDrafts({});
    await onAutoPersistAiAnalysis(nextDraft);
  };

  if (activeSubPage === 'pnl') {
    return (
      <TeamPnlPage
        team={draft}
        onBackToProfile={() => setActiveSubPage('overview')}
        onSavePnl={handleSavePnl}
      />
    );
  }

  const pnlRecords = draft.pnlRecords ?? [];
  const latestPnl = pnlRecords[pnlRecords.length - 1];
  const teamRunway = useMemo(() => getTeamRunwayInfo(draft), [draft]);
  const teamNonCash = useMemo(() => getTeamNonCashSummary(draft), [draft]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5 print-container">
      {/* Print-only Header */}
      <div className="hidden print-only border-b-2 border-slate-900 pb-3 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              پروفایل سرمایه‌گذاری تیم {draft.name}
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              پرتفوی سرمایه‌گذاری ۱۰۰ سلام و باسلام · تاریخ چاپ:{' '}
              {new Date().toLocaleDateString('fa-IR')}
            </p>
          </div>
          <div className="text-left text-xs text-slate-700">
            <div>مرحله: {draft.stage}</div>
            <div>
              پیلار: {draft.pillar} | سورس: {draft.source}
            </div>
          </div>
        </div>
      </div>

      {/* Team Portal Context Banner */}
      {isTeamPortalMode && (
        <div className="no-print p-4 bg-white border border-slate-200/90 rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-extrabold text-slate-900">
              پنل اختصاصی تیم {draft.name}
            </div>
            <p className="text-[11px] text-slate-500">
              {isReadOnly
                ? 'حساب شما در حالت مشاهده (فقط‌خواندنی) است و می‌توانید وضعیت، گزارش‌ها و شاخص‌های مالی تیم خود را بررسی کنید.'
                : 'می‌توانید گزارش P&L، شاخص‌های مالی و نقدینگی، وضعیت تیم و تسک‌ها را تکمیل و ذخیره کنید تا مستقیماً روی داشبورد ۱۰۰ سلام همگام‌سازی شود.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveSubPage('pnl')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              تکمیل گزارش P&amp;L
            </button>
            <button
              type="button"
              onClick={() => setActiveSubPage('financials')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 text-orange-600" />
              نقدینگی و غیرنقدی
            </button>
          </div>
        </div>
      )}

      {/* Top Navigation & Sub-Pages Switcher */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {!isTeamPortalMode && (
            <button
              type="button"
              onClick={onBack}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                backLabel
                  ? 'text-white bg-slate-900 hover:bg-orange-600'
                  : 'text-slate-700 bg-white border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <ArrowRight className="w-4 h-4" />
              {backLabel || 'بازگشت'}
            </button>
          )}

          <nav
            aria-label="صفحات داخلی تیم"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/75 border border-slate-200/80 rounded-2xl"
          >
            <button
              type="button"
              onClick={() => setActiveSubPage('overview')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubPage === 'overview'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5 text-orange-600" />
              نمای کلی و وضعیت
            </button>

            <button
              type="button"
              onClick={() => setActiveSubPage('financials')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubPage === 'financials'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-orange-600" />
              مالی و غیرنقدی
            </button>

            <button
              type="button"
              onClick={() => setActiveSubPage('tasks')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeSubPage === 'tasks'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 text-orange-600" />
              تسک‌ها ({formatNumber(openTasksCount, 0)})
            </button>

            <button
              type="button"
              onClick={() => setActiveSubPage('reports')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                activeSubPage === 'reports'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5 text-orange-600" />
              گزارش‌های جلسات ({formatNumber(teamMoments.length, 0)})
            </button>

            {!isTeamPortalMode && (
              <button
                type="button"
                onClick={() => setActiveSubPage('memo')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSubPage === 'memo'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Scale className="w-3.5 h-3.5 text-orange-600" />
                میز سرمایه‌گذاری
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveSubPage('contracts')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubPage === 'contracts'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PieChart className="w-3.5 h-3.5 text-orange-600" />
              قرارداد و سهامداری
            </button>

            <button
              type="button"
              onClick={() => setActiveSubPage('pnl')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 text-orange-600" />
              گزارش P&L
            </button>

            <button
              type="button"
              onClick={() => setActiveSubPage('drive')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSubPage === 'drive'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5 text-orange-600" />
              فایل‌ها و درایو
            </button>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && !isTeamPortalMode && onOpenTeamAccessModal && (
            <button
              type="button"
              onClick={() => onOpenTeamAccessModal(draft.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              دسترسی اعضای این تیم
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            چاپ (PDF)
          </button>

          {!isReadOnly && (
            <button
              type="button"
              disabled={isSavingProfile}
              onClick={handleSaveProfileClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {isSavingProfile ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              ذخیره تغییرات پروفایل
            </button>
          )}
        </div>
      </div>

      {profileError && (
        <div className="no-print p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs font-medium text-red-700">
          {profileError}
        </div>
      )}
      {profileNotice && (
        <div className="no-print p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-medium text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{profileNotice}</span>
        </div>
      )}

      {/* SUB-PAGE 1: OVERVIEW (Sticky Note + Team Identity + Capital Metrics + Quick Summary) */}
      {activeSubPage === 'overview' && (
        <div className="space-y-6">
          {/* Top Paper Sticky Note: AI Latest Status & Follow-up Summary */}
          <TeamStatusStickyNote
            team={draft}
            teamMoments={teamMoments}
            onSaveStatusNote={async (note: TeamStatusNote, tasks?: TeamTaskItem[]) => {
              const updatedTeam: TeamRecord = {
                ...draft,
                statusNote: note,
                ...(tasks ? { tasks } : {}),
              };
              setDraft(updatedTeam);
              await onSaveStatusNote(updatedTeam);
            }}
            onOpenTask={(clickedTask) => setActiveTaskId(clickedTask.id)}
            onJumpToMoments={() => setActiveSubPage('reports')}
            onOpenTaskManager={onOpenTaskManager}
          />

          {/* Team Identity Hero Card */}
          <section className="exec-card rounded-2xl p-6 print-break-inside-avoid">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div className="flex items-start gap-4">
                <TeamLogo logoUrl={draft.logoUrl} name={draft.name} size="lg" />
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                      {draft.name}
                    </h1>
                    {!isTeamPortalMode && (
                      <button
                        type="button"
                        onClick={() => {
                          const updatedStar = !draft.isStarred;
                          setDraft((prev) => ({ ...prev, isStarred: updatedStar }));
                          onToggleStar({ ...draft, isStarred: updatedStar });
                        }}
                        className={`no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          draft.isStarred
                            ? 'bg-amber-50 text-amber-900 border-amber-300'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-amber-300'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            draft.isStarred ? 'text-amber-500 fill-amber-500' : ''
                          }`}
                        />
                        {draft.isStarred ? 'در نوار اولویت بالا' : 'افزودن به اولویت بالا'}
                      </button>
                    )}
                  </div>

                  {isTeamPortalMode ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span>پیلار: <strong className="text-slate-900">{draft.pillar}</strong></span>
                      <span aria-hidden="true">·</span>
                      <span>سورس: <strong className="text-slate-900">{draft.source}</strong></span>
                      <span aria-hidden="true">·</span>
                      <span>مدل تزریق: <strong className="text-slate-900">{draft.injectionType}</strong></span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <label className="inline-flex items-center gap-1.5 text-slate-600">
                        <span className="font-medium">پیلار:</span>
                        <input
                          type="text"
                          value={draft.pillar}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, pillar: e.target.value }))
                          }
                          className="px-2.5 py-1 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg w-36 focus:outline-none focus:border-orange-600 focus:bg-white"
                        />
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-slate-600">
                        <span className="font-medium">سورس:</span>
                        <select
                          value={draft.source}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, source: e.target.value }))
                          }
                          className="px-2.5 py-1 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600 focus:bg-white"
                        >
                          <option value="Capex">Capex</option>
                          <option value="External-Venture">External-Venture</option>
                        </select>
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-slate-600">
                        <span className="font-medium">مدل تزریق:</span>
                        <select
                          value={draft.injectionType}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              injectionType: e.target.value,
                            }))
                          }
                          className="px-2.5 py-1 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600 focus:bg-white"
                        >
                          <option value="Cash">Cash</option>
                          <option value="non-Cash">non-Cash</option>
                        </select>
                      </label>
                    </div>
                  )}

                  {(draft.founder || draft.teamOwner || draft.gpOwner) && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-0.5">
                      {draft.founder && <span>بنیان‌گذار: {draft.founder}</span>}
                      {draft.founder && (draft.teamOwner || draft.gpOwner) && (
                        <span aria-hidden="true">·</span>
                      )}
                      {draft.teamOwner && <span>مسئول تیم: {draft.teamOwner}</span>}
                      {draft.teamOwner && draft.gpOwner && (
                        <span aria-hidden="true">·</span>
                      )}
                      {draft.gpOwner && <span>راهبر: {draft.gpOwner}</span>}
                    </div>
                  )}
                </div>
              </div>

              {/* Google Drive Folder Action */}
              <div className="no-print flex flex-col items-end gap-2">
                <div className="flex items-center gap-2">
                  {draft.driveUrl ? (
                    <a
                      href={draft.driveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/70 rounded-xl transition-colors whitespace-nowrap shrink-0"
                    >
                      <FolderOpen className="w-4 h-4 text-orange-600" />
                      پوشه اسناد تیم در گوگل درایو
                      <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingDrive(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/70 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4 text-slate-500" />
                      افزودن لینک گوگل درایو
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setEditingDrive((prev) => !prev)}
                    title="ویرایش لینک گوگل درایو"
                    className="p-2 text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/70 rounded-xl transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>

                {editingDrive && (
                  <div className="flex items-center gap-2 w-full sm:w-96">
                    <input
                      type="url"
                      dir="ltr"
                      value={draft.driveUrl}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, driveUrl: e.target.value }))
                      }
                      placeholder="https://drive.google.com/drive/folders/..."
                      className="flex-1 font-mono-ltr text-xs px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-orange-600"
                    />
                    <button
                      type="button"
                      onClick={() => setEditingDrive(false)}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      تایید
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 5-Stage Lifecycle Stepper */}
            <div className="mt-6 pt-5 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-500 mb-3">
                مرحله فعلی تیم در چرخه عمر سرمایه‌گذاری:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {LIFECYCLE_STAGES.map((stage) => {
                  const currentOrder =
                    LIFECYCLE_STAGES.find((s) => s.key === draft.stage)?.order ?? 1;
                  const isCurrent = draft.stage === stage.key;
                  const isPassed = stage.order < currentOrder;

                  return (
                    <button
                      key={stage.key}
                      type="button"
                      disabled={isTeamPortalMode || isReadOnly}
                      onClick={() =>
                        !isTeamPortalMode &&
                        !isReadOnly &&
                        setDraft((prev) => ({
                          ...prev,
                          stage: stage.key as LifecycleStage,
                        }))
                      }
                      className={`px-3.5 py-3 rounded-xl border text-right transition-all ${
                        isTeamPortalMode || isReadOnly ? 'cursor-default' : 'cursor-pointer'
                      } ${
                        isCurrent
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : isPassed
                          ? 'bg-emerald-50/80 text-emerald-950 border-emerald-200 hover:border-emerald-300'
                          : 'bg-slate-50/70 text-slate-600 border-slate-200/80 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-extrabold whitespace-nowrap ${
                            isCurrent ? 'text-orange-400' : ''
                          }`}
                        >
                          {stage.label}
                        </span>
                        <span
                          className={`text-[10px] font-bold tabular-nums ${
                            isCurrent
                              ? 'text-slate-400'
                              : isPassed
                              ? 'text-emerald-600'
                              : 'text-slate-400'
                          }`}
                        >
                          {isPassed ? '✓' : `۰${stage.order.toLocaleString('fa-IR')}`}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] mt-1 ${
                          isCurrent
                            ? 'text-slate-300'
                            : isPassed
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {stage.persianTitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Capital & Valuation Indicators + Compact Cap Table in Corner */}
          <section className="exec-card rounded-2xl p-6 print-break-inside-avoid">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4 text-slate-700" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  شاخص‌های سرمایه، ارزش‌گذاری و ساختار سهام
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ارقام عددی به میلیون تومان و با تایپ چپ‌به‌راست ذخیره می‌شوند
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl flex flex-col justify-between">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-2">
                      ارزش‌گذاری حدودی (م.ت)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={
                        metricDrafts.estimatedValuation !== undefined
                          ? metricDrafts.estimatedValuation
                          : String(draft.estimatedValuation)
                      }
                      onChange={(e) =>
                        handleNumericMetricChange('estimatedValuation', e.target.value)
                      }
                      onBlur={() =>
                        setMetricDrafts((prev) => {
                          const next = { ...prev };
                          delete next.estimatedValuation;
                          return next;
                        })
                      }
                      className="w-full font-mono-ltr text-left text-base font-extrabold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2 tabular-nums">
                    {formatCurrencyMillion(draft.estimatedValuation)} میلیون تومان
                  </div>
                </div>

                <div className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl flex flex-col justify-between">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-2">
                      سرمایه ثبتی (م.ت)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={
                        metricDrafts.registeredCapital !== undefined
                          ? metricDrafts.registeredCapital
                          : String(draft.registeredCapital)
                      }
                      onChange={(e) =>
                        handleNumericMetricChange('registeredCapital', e.target.value)
                      }
                      onBlur={() =>
                        setMetricDrafts((prev) => {
                          const next = { ...prev };
                          delete next.registeredCapital;
                          return next;
                        })
                      }
                      className="w-full font-mono-ltr text-left text-base font-extrabold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2 tabular-nums">
                    {formatCurrencyMillion(draft.registeredCapital)} میلیون تومان
                  </div>
                </div>

                <div className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl flex flex-col justify-between">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-2">
                      مبلغ سرمایه‌گذاری (م.ت)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={
                        metricDrafts.investmentAmount !== undefined
                          ? metricDrafts.investmentAmount
                          : String(draft.investmentAmount)
                      }
                      onChange={(e) =>
                        handleNumericMetricChange('investmentAmount', e.target.value)
                      }
                      onBlur={() =>
                        setMetricDrafts((prev) => {
                          const next = { ...prev };
                          delete next.investmentAmount;
                          return next;
                        })
                      }
                      className="w-full font-mono-ltr text-left text-base font-extrabold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2 tabular-nums">
                    {formatCurrencyMillion(draft.investmentAmount)} میلیون تومان
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <CapTableCornerCard
                  capTable={draft.capTable}
                  estimatedValuation={draft.estimatedValuation}
                  onOpenFullCapTable={() => setActiveSubPage('contracts')}
                />
              </div>
            </div>
          </section>

          {/* Compact 6-Section Summary Strip (Jump to Separated Sub-Pages) */}
          <section className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <button
              type="button"
              onClick={() => setActiveSubPage('financials')}
              className="exec-card rounded-2xl p-4 text-right hover:border-orange-300 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>Runway و غیرنقدی</span>
                <Flame className="w-4 h-4 text-orange-600" />
              </div>
              <div className="text-base font-extrabold text-slate-900 tabular-nums truncate">
                {teamRunway.label}
              </div>
              <div className="text-[11px] text-slate-500 truncate tabular-nums">
                {teamNonCash.contractNonCashTotal > 0
                  ? `غیرنقدی: ${formatBillionOrMillion(teamNonCash.contractNonCashTotal).replace(' تومان', '')}`
                  : 'ثبت Burn، رشد و خدمات غیرنقدی'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubPage('tasks')}
              className="exec-card rounded-2xl p-4 text-right hover:border-orange-300 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>تسک‌ها و پیگیری‌ها</span>
                <ListChecks className="w-4 h-4 text-orange-600" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                {formatNumber(openTasksCount, 0)} تسک باز
              </div>
              <div className="text-[11px] text-slate-500">
                کل تسک‌ها: {formatNumber(teamTasks.length, 0)} · صفحه تسک‌های تیم
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubPage('reports')}
              className="exec-card rounded-2xl p-4 text-right hover:border-orange-300 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>گزارش‌های جلسات</span>
                <MessageSquareText className="w-4 h-4 text-sky-600" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                {formatNumber(teamMoments.length, 0)} گزارش ثبت‌شده
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {teamMoments[0]?.date
                  ? `آخرین گزارش: ${teamMoments[0].date}`
                  : 'مشاهده تایم‌لاین گزارش‌ها'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubPage('contracts')}
              className="exec-card rounded-2xl p-4 text-right hover:border-orange-300 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>قرارداد و سهامداری</span>
                <FileText className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                {formatNumber(draft.contract.kpis.length, 0)} شاخص تعهد
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {draft.contract.summary
                  ? 'قرارداد تحلیل‌شده · Cap Table'
                  : 'بارگذاری قرارداد و سهام'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubPage('pnl')}
              className="exec-card rounded-2xl p-4 text-right hover:border-orange-300 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>گزارش P&L و مالی</span>
                <FileSpreadsheet className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                {latestPnl
                  ? `${formatNumber(latestPnl.gmv, 1)} GMV`
                  : `${formatNumber(pnlRecords.length, 0)} دوره`}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {latestPnl
                  ? `آخرین دوره: ${latestPnl.period}`
                  : 'اتصال شیت یا ثبت P&L'}
              </div>
            </button>

            {!isTeamPortalMode && (
              <button
                type="button"
                onClick={() => setActiveSubPage('memo')}
                className="exec-card rounded-2xl p-4 text-right hover:border-orange-300 transition-colors cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span>میز سرمایه‌گذاری (طرح توجیهی)</span>
                  <Scale className="w-4 h-4 text-orange-600" />
                </div>
                <div className="text-base font-extrabold text-slate-900 truncate">
                  {draft.investmentMemo?.oneLiner
                    ? 'پرونده آماده ارائه'
                    : 'تشکیل کمیته ۵ نفره'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {draft.investmentMemo?.generatedAt
                    ? `تدوین‌شده در ${new Date(draft.investmentMemo.generatedAt).toLocaleDateString('fa-IR')}`
                    : 'نگارش دیل و طرح توجیهی با گزارش‌ها'}
                </div>
              </button>
            )}
          </section>
        </div>
      )}

      {/* SUB-PAGE 1B: DEDICATED PER-TEAM FINANCIAL TELEMETRY & NON-CASH BREAKDOWN */}
      {activeSubPage === 'financials' && (
        <TeamFinancialsSubPage
          team={draft}
          onChange={setDraft}
          onSave={onSaveFullProfile}
          onOpenPnl={() => setActiveSubPage('pnl')}
        />
      )}

      {/* SUB-PAGE 2: DEDICATED PER-TEAM TASKS PAGE */}
      {activeSubPage === 'tasks' && (
        <TeamTasksSubPage
          team={draft}
          teamMoments={teamMoments}
          knownPeople={knownPeople}
          onAddTask={onAddTask}
          onUpdateTask={onUpdateTask}
          onSelectTask={(taskId) => setActiveTaskId(taskId)}
          onOpenAiIngest={isTeamPortalMode ? undefined : onOpenMeetingsIngest}
        />
      )}

      {/* SUB-PAGE 3: DEDICATED PER-TEAM REPORTS PAGE */}
      {activeSubPage === 'reports' && (
        <TeamReportsSubPage
          team={draft}
          allTeams={allTeams}
          teamMoments={teamMoments}
          knownPeople={knownPeople}
          onAddMoment={onAddMoment}
          onCommitMeetingIngest={onCommitMeetingIngest}
          onOpenTeamProfile={onOpenTeamProfile}
          onOpenTaskManager={isTeamPortalMode ? undefined : onOpenTaskManager}
        />
      )}

      {/* SUB-PAGE 3B: DEDICATED INVESTMENT COMMITTEE & FEASIBILITY MEMO PAGE (Basalam internal only) */}
      {activeSubPage === 'memo' && !isTeamPortalMode && (
        <TeamInvestmentMemoSubPage
          team={draft}
          teamMoments={teamMoments}
          onChange={setDraft}
          onSave={onSaveFullProfile}
        />
      )}

      {/* SUB-PAGE 4: CONTRACTS & CAP TABLE */}
      {activeSubPage === 'contracts' && (
        <div className="space-y-6">
          <CapTableSection
            capTable={draft.capTable}
            onChange={(updated) => setDraft((prev) => ({ ...prev, capTable: updated }))}
          />

          <ContractAndKpiSection
            teamId={draft.id}
            teamName={draft.name}
            scriptUrl={scriptUrl}
            contract={draft.contract}
            existingCapTable={draft.capTable}
            hideSummaryAndHighlights={true}
            onChange={(updated) => setDraft((prev) => ({ ...prev, contract: updated }))}
            onApplyAiResult={handleApplyAiResult}
            onSaveToSheet={handleSaveContractClick}
            isSaving={isSavingContract}
          />

          {/* Executive Summary & Key Highlights / Legal Risks */}
          <section className="exec-card rounded-2xl p-6 space-y-5 print-break-inside-avoid">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    خلاصه مدیریتی قرارداد و نکات کلیدی / ریسک‌های حقوقی و مالی
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    مرور جامع مفاد سهامداری (Vesting / Cliff)، مدل مالی و ریسک‌های استخراج‌شده از قرارداد
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isSavingContract}
                onClick={() => handleSaveContractClick(draft.contract)}
                className="no-print inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {isSavingContract ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                ذخیره خلاصه و نکات قرارداد
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-bold text-slate-900">
                خلاصه مدیریتی قرارداد (موضوع، مدل مالی، Cap Table / Vesting / Cliff)
              </label>
              <textarea
                rows={4}
                value={draft.contract.summary}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    contract: { ...prev.contract, summary: e.target.value },
                  }))
                }
                placeholder="هنوز خلاصه قرارداد ثبت یا تحلیل نشده است..."
                className="w-full text-sm p-4 bg-slate-50/70 border border-slate-200 rounded-2xl focus:outline-none focus:border-orange-600 focus:bg-white leading-7 text-slate-800"
              />
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                نکات کلیدی، شروط سهامداری و ریسک‌های حقوقی / مالی
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {draft.contract.keyHighlights.map((item, idx) => (
                  <div
                    key={`${idx}_${item.slice(0, 12)}`}
                    className="flex items-start justify-between gap-2 p-3.5 bg-amber-50/50 border border-amber-200/80 rounded-xl text-xs text-slate-800 leading-relaxed"
                  >
                    <span>{item}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          contract: {
                            ...prev.contract,
                            keyHighlights: prev.contract.keyHighlights.filter(
                              (_, i) => i !== idx
                            ),
                          },
                        }))
                      }
                      className="no-print text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                      title="حذف نکته"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="no-print flex items-center gap-2">
                <input
                  type="text"
                  value={newHighlightBottom}
                  onChange={(e) => setNewHighlightBottom(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (newHighlightBottom.trim()) {
                        setDraft((prev) => ({
                          ...prev,
                          contract: {
                            ...prev.contract,
                            keyHighlights: [
                              ...prev.contract.keyHighlights,
                              newHighlightBottom.trim(),
                            ],
                          },
                        }));
                        setNewHighlightBottom('');
                      }
                    }
                  }}
                  placeholder="افزودن نکته استراتژیک یا ریسک حقوقی جدید..."
                  className="flex-1 text-xs px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newHighlightBottom.trim()) return;
                    setDraft((prev) => ({
                      ...prev,
                      contract: {
                        ...prev.contract,
                        keyHighlights: [
                          ...prev.contract.keyHighlights,
                          newHighlightBottom.trim(),
                        ],
                      },
                    }));
                    setNewHighlightBottom('');
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  افزودن نکته
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* SUB-PAGE 8: GOOGLE DRIVE DATA ROOM */}
      {activeSubPage === 'drive' && (
        <TeamDriveDataRoomSubPage
          team={draft}
          isReadOnly={isReadOnly}
          onUpdateTeamDriveUrl={async (driveUrl) => {
            const nextTeam: TeamRecord = { ...draft, driveUrl };
            setDraft(nextTeam);
            await onSaveFullProfile(nextTeam);
          }}
        />
      )}

      {/* Slide-over Task Detail & Reports Drawer (works from both Overview Sticky Note & Team Tasks Sub-page) */}
      <TaskDetailDrawer
        task={activeTask}
        knownPeople={knownPeople}
        onClose={() => setActiveTaskId(null)}
        onOpenTeamProfile={() => setActiveTaskId(null)}
        onUpdateTask={onUpdateTask}
        onDeleteTask={onDeleteTask}
      />
    </div>
  );
}
