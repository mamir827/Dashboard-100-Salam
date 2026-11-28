import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  FolderKanban,
  Layers,
  LayoutTemplate,
  Loader2,
  Pencil,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  MomentRecord,
  TeamRecord,
  WeeklyDynamicSlide,
  WeeklyReviewSession,
  WeeklySlideLayoutVariant,
} from '../types/portfolio';
import {
  doesMomentBelongToTeam,
  formatCurrencyMillion,
  formatNumber,
  generateId,
} from '../utils/formatters';
import { getTeamRunwayInfo } from '../utils/portfolioMetrics';
import {
  formatSignedPnlValue,
  generateWeeklyDynamicSlide,
  getTeamLatestPnlSummary,
} from '../services/weeklyReviewApi';
import { TeamLogo } from './TeamLogo';
import {
  WEEKLY_SLIDE_LAYOUT_META,
  WeeklyDynamicSlideCanvas,
} from './WeeklyDynamicSlideCanvas';

interface WeeklyPortfolioReviewPageProps {
  teams: TeamRecord[];
  moments: MomentRecord[];
  sessions: WeeklyReviewSession[];
  isReadOnly?: boolean;
  initialReviewId?: string | null;
  initialTeamId?: string | null;
  onClearInitialSelection?: () => void;
  onSaveSession: (session: WeeklyReviewSession) => Promise<string>;
  onDeleteSession: (reviewId: string) => Promise<void>;
  onOpenFullTeamProfile: (teamId: string, returnContext: { reviewId: string; teamId: string }) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function getDefaultPersianDate(): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function WeeklyPortfolioReviewPage({
  teams,
  moments,
  sessions,
  isReadOnly = false,
  initialReviewId = null,
  initialTeamId = null,
  onClearInitialSelection,
  onSaveSession,
  onDeleteSession,
  onOpenFullTeamProfile,
  onNotify,
}: WeeklyPortfolioReviewPageProps) {
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialReviewId ?? sessions[0]?.id ?? null
  );
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(initialTeamId ?? null);

  // Session creation / editing UI
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [newSessionDate, setNewSessionDate] = useState(() => getDefaultPersianDate());
  const [copyFromLatest, setCopyFromLatest] = useState(true);
  const [isSavingSessionMeta, setIsSavingSessionMeta] = useState(false);

  const [isRenamingSession, setIsRenamingSession] = useState(false);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameDate, setRenameDate] = useState('');
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);

  // Team picker panel
  const [isTeamPickerOpen, setIsTeamPickerOpen] = useState(false);
  const [teamPickerSearch, setTeamPickerSearch] = useState('');
  const [teamPickerOnlyPortfolio, setTeamPickerOnlyPortfolio] = useState(false);

  // Presentation & AI Slide Generator states
  const [briefInputText, setBriefInputText] = useState('');
  const [preferredLayout, setPreferredLayout] = useState<WeeklySlideLayoutVariant | 'auto'>('auto');
  const [isPromptDrawerOpen, setIsPromptDrawerOpen] = useState(false);
  const [isGeneratingSlide, setIsGeneratingSlide] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [isEditingSlide, setIsEditingSlide] = useState(false);
  const [isSavingSlideEdit, setIsSavingSlideEdit] = useState(false);

  // Sync external initial selection (when returning from full TeamProfileView)
  useEffect(() => {
    if (initialReviewId) {
      setActiveSessionId(initialReviewId);
    }
    if (initialTeamId) {
      setSelectedTeamId(initialTeamId);
    }
    if (initialReviewId || initialTeamId) {
      onClearInitialSelection?.();
    }
  }, [initialReviewId, initialTeamId, onClearInitialSelection]);

  // Keep activeSessionId valid when sessions arrive from Firestore
  useEffect(() => {
    if (sessions.length === 0) {
      setActiveSessionId(null);
      setSelectedTeamId(null);
      return;
    }
    if (!activeSessionId || !sessions.some((s) => s.id === activeSessionId)) {
      setActiveSessionId(sessions[0].id);
    }
  }, [sessions, activeSessionId]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [sessions, activeSessionId]
  );

  const teamsById = useMemo(() => {
    const map = new Map<string, TeamRecord>();
    for (const t of teams) map.set(t.id, t);
    return map;
  }, [teams]);

  const selectedSessionTeams = useMemo(() => {
    if (!activeSession) return [];
    return activeSession.teamIds
      .map((id) => teamsById.get(id))
      .filter((t): t is TeamRecord => Boolean(t));
  }, [activeSession, teamsById]);

  const activeTeamIndex = useMemo(() => {
    if (!selectedTeamId) return -1;
    return selectedSessionTeams.findIndex((t) => t.id === selectedTeamId);
  }, [selectedSessionTeams, selectedTeamId]);

  const activeTeam = activeTeamIndex >= 0 ? selectedSessionTeams[activeTeamIndex] : null;
  const activeEntry =
    activeSession && activeTeam ? activeSession.entriesByTeamId[activeTeam.id] : undefined;
  const activeSlide = activeEntry?.slide;

  // Reset brief textarea & editing state when switching presented team
  useEffect(() => {
    if (!activeTeam || !activeSession) return;
    const entry = activeSession.entriesByTeamId[activeTeam.id];
    setBriefInputText(entry?.weeklyBriefText ?? '');
    setPreferredLayout('auto');
    setGenerationError(null);
    setIsEditingSlide(false);
    // Automatically show input drawer if this team has no slide yet
    setIsPromptDrawerOpen(!entry?.slide);
  }, [activeTeam?.id, activeSession?.id]);

  // Keyboard navigation during continuous slide presentation (RTL: ArrowLeft = Next, ArrowRight = Prev)
  useEffect(() => {
    if (!activeTeam || isEditingSlide) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft' && activeTeamIndex < selectedSessionTeams.length - 1) {
        e.preventDefault();
        setSelectedTeamId(selectedSessionTeams[activeTeamIndex + 1].id);
      } else if (e.key === 'ArrowRight' && activeTeamIndex > 0) {
        e.preventDefault();
        setSelectedTeamId(selectedSessionTeams[activeTeamIndex - 1].id);
      } else if (e.key === 'Escape') {
        setSelectedTeamId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTeam, activeTeamIndex, selectedSessionTeams, isEditingSlide]);

  const filteredPickerTeams = useMemo(() => {
    const q = teamPickerSearch.trim().toLowerCase();
    return teams
      .filter((t) => (!teamPickerOnlyPortfolio ? true : t.stage === 'Portfolio'))
      .filter((t) => {
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.pillar.toLowerCase().includes(q) ||
          t.stage.toLowerCase().includes(q)
        );
      });
  }, [teams, teamPickerSearch, teamPickerOnlyPortfolio]);

  const handleCreateSession = async () => {
    const title = newSessionTitle.trim() || `جلسه پرتفو — ${newSessionDate || getDefaultPersianDate()}`;
    const latestSession = sessions[0];
    const defaultTeamIds =
      copyFromLatest && latestSession && latestSession.teamIds.length > 0
        ? [...latestSession.teamIds]
        : teams
            .filter((t) => t.stage === 'Portfolio' || t.isStarred)
            .slice(0, 8)
            .map((t) => t.id);

    const newSession: WeeklyReviewSession = {
      id: generateId('week'),
      ownerId: '',
      title,
      meetingDate: newSessionDate.trim() || getDefaultPersianDate(),
      teamIds: defaultTeamIds,
      entriesByTeamId: {},
    };

    setIsSavingSessionMeta(true);
    try {
      const createdId = await onSaveSession(newSession);
      setActiveSessionId(createdId);
      setSelectedTeamId(null);
      setIsCreatingSession(false);
      setNewSessionTitle('');
      setNewSessionDate(getDefaultPersianDate());
      onNotify('success', `جلسه «${title}» ساخته شد و در آرشیو ابری ذخیره گردید.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'خطا در ایجاد جلسه هفتگی');
    } finally {
      setIsSavingSessionMeta(false);
    }
  };

  const handleSaveRenameSession = async () => {
    if (!activeSession || !renameTitle.trim()) return;
    setIsSavingSessionMeta(true);
    try {
      await onSaveSession({
        ...activeSession,
        title: renameTitle.trim(),
        meetingDate: renameDate.trim(),
      });
      setIsRenamingSession(false);
      onNotify('success', 'عنوان و تاریخ جلسه به‌روزرسانی شد.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'خطا در ویرایش مشخصات جلسه');
    } finally {
      setIsSavingSessionMeta(false);
    }
  };

  const handleConfirmDeleteSession = async (reviewId: string) => {
    try {
      await onDeleteSession(reviewId);
      setConfirmDeleteSessionId(null);
      if (activeSessionId === reviewId) {
        setSelectedTeamId(null);
      }
      onNotify('success', 'جلسه هفتگی از آرشیو ابری حذف شد.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'خطا در حذف جلسه هفتگی');
    }
  };

  const handleToggleTeamInSession = async (teamId: string) => {
    if (!activeSession || isReadOnly) return;
    const exists = activeSession.teamIds.includes(teamId);
    const nextTeamIds = exists
      ? activeSession.teamIds.filter((id) => id !== teamId)
      : [...activeSession.teamIds, teamId];

    try {
      await onSaveSession({
        ...activeSession,
        teamIds: nextTeamIds,
      });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'خطا در ذخیره لیست تیم‌های جلسه');
    }
  };

  const handleMoveTeamOrder = async (teamId: string, direction: 'up' | 'down') => {
    if (!activeSession || isReadOnly) return;
    const idx = activeSession.teamIds.indexOf(teamId);
    if (idx < 0) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= activeSession.teamIds.length) return;

    const nextIds = [...activeSession.teamIds];
    [nextIds[idx], nextIds[targetIdx]] = [nextIds[targetIdx], nextIds[idx]];
    try {
      await onSaveSession({
        ...activeSession,
        teamIds: nextIds,
      });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'خطا در تغییر ترتیب ارائه تیم‌ها');
    }
  };

  const handleGenerateSlide = async () => {
    if (!activeSession || !activeTeam || isReadOnly) return;
    const trimmedBrief = briefInputText.trim();
    if (!trimmedBrief) {
      setGenerationError('لطفاً ابتدا متن گزارش یا محور صحبت این هفته را برای این تیم بنویسید.');
      return;
    }

    setGenerationError(null);
    setIsGeneratingSlide(true);
    try {
      const generatedSlide = await generateWeeklyDynamicSlide({
        weeklyBriefText: trimmedBrief,
        preferredLayoutVariant: preferredLayout === 'auto' ? undefined : preferredLayout,
        meetingTitle: activeSession.title,
        meetingDate: activeSession.meetingDate,
        team: activeTeam,
        allMoments: moments,
      });

      const updatedSession: WeeklyReviewSession = {
        ...activeSession,
        entriesByTeamId: {
          ...activeSession.entriesByTeamId,
          [activeTeam.id]: {
            teamId: activeTeam.id,
            weeklyBriefText: trimmedBrief,
            slide: generatedSlide,
            updatedAt: new Date().toISOString(),
          },
        },
      };

      await onSaveSession(updatedSession);
      setIsPromptDrawerOpen(false);
      setIsEditingSlide(false);
      onNotify('success', `تک‌اسلاید داینامیک «${activeTeam.name}» ساخته و در ابر ذخیره شد.`);
    } catch (err) {
      setGenerationError(
        err instanceof Error ? err.message : 'خطا در تولید اسلاید هوشمند با هوش مصنوعی'
      );
    } finally {
      setIsGeneratingSlide(false);
    }
  };

  const handleSwitchLayoutVariant = async (nextLayout: WeeklySlideLayoutVariant) => {
    if (!activeSession || !activeTeam || !activeSlide || isReadOnly) return;
    if (activeSlide.layoutVariant === nextLayout) return;

    const updatedSlide: WeeklyDynamicSlide = {
      ...activeSlide,
      layoutVariant: nextLayout,
      editedAt: new Date().toISOString(),
    };
    const updatedSession: WeeklyReviewSession = {
      ...activeSession,
      entriesByTeamId: {
        ...activeSession.entriesByTeamId,
        [activeTeam.id]: {
          teamId: activeTeam.id,
          weeklyBriefText: activeEntry?.weeklyBriefText ?? briefInputText,
          slide: updatedSlide,
          updatedAt: new Date().toISOString(),
        },
      },
    };
    try {
      await onSaveSession(updatedSession);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'خطا در تغییر قالب اسلاید');
    }
  };

  const handleSaveInlineSlideEdit = async (editedSlide: WeeklyDynamicSlide) => {
    if (!activeSession || !activeTeam || isReadOnly) return;
    setIsSavingSlideEdit(true);
    try {
      await onSaveSession({
        ...activeSession,
        entriesByTeamId: {
          ...activeSession.entriesByTeamId,
          [activeTeam.id]: {
            teamId: activeTeam.id,
            weeklyBriefText: activeEntry?.weeklyBriefText ?? briefInputText,
            slide: editedSlide,
            updatedAt: new Date().toISOString(),
          },
        },
      });
      setIsEditingSlide(false);
      onNotify('success', 'تغییرات اسلاید در آرشیو ابری ذخیره شد.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'خطا در ذخیره ویرایش اسلاید');
    } finally {
      setIsSavingSlideEdit(false);
    }
  };

  // =========================================================================
  // VIEW 2: FOCUSED SINGLE-SLIDE PRESENTATION VIEW FOR THE CLICKED TEAM
  // =========================================================================
  if (activeSession && activeTeam) {
    const hasPrev = activeTeamIndex > 0;
    const hasNext = activeTeamIndex < selectedSessionTeams.length - 1;
    const teamPnl = getTeamLatestPnlSummary(activeTeam);
    const teamRunway = getTeamRunwayInfo(activeTeam);
    const teamOpenTasksCount = (activeTeam.tasks ?? []).filter((t) => t.status !== 'DONE').length;
    const teamMomentsCount = moments.filter((m) => doesMomentBelongToTeam(m, activeTeam)).length;

    return (
      <div className="space-y-5">
        {/* Top Presentation Control Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-2xl px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedTeamId(null)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              برد جلسه پرتفو
            </button>

            {/* Continuous Deck Prev / Next Controls */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => hasPrev && setSelectedTeamId(selectedSessionTeams[activeTeamIndex - 1].id)}
                title="تیم قبلی (کلید جهت راست)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-white rounded-lg disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default"
              >
                <ChevronRight className="w-3.5 h-3.5" />
                قبلی
              </button>
              <span className="px-2 text-xs font-extrabold text-slate-900 tabular-nums whitespace-nowrap">
                {formatNumber(activeTeamIndex + 1, 0)} از {formatNumber(selectedSessionTeams.length, 0)}
              </span>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => hasNext && setSelectedTeamId(selectedSessionTeams[activeTeamIndex + 1].id)}
                title="تیم بعدی (کلید جهت چپ)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-white rounded-lg disabled:opacity-35 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default"
              >
                بعدی
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Slide Tools: Brief/AI, Inline Edit, Print PDF, Full Team Profile */}
          <div className="flex flex-wrap items-center gap-2">
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => setIsPromptDrawerOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isPromptDrawerOpen
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-orange-300'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                {activeSlide ? 'متن هفتگی و تولید مجدد AI' : 'ورود متن و ساخت اسلاید'}
              </button>
            )}

            {activeSlide && !isReadOnly && (
              <button
                type="button"
                onClick={() => setIsEditingSlide((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isEditingSlide
                    ? 'bg-orange-600 text-white border-orange-600'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                ویرایش روی اسلاید
              </button>
            )}

            {activeSlide && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-500" />
                چاپ / PDF
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                onOpenFullTeamProfile(activeTeam.id, {
                  reviewId: activeSession.id,
                  teamId: activeTeam.id,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              ورود به صفحه کامل تیم
            </button>
          </div>
        </div>

        {/* Manual Adaptive Layout Switcher Strip (instant switch among 5 executive templates) */}
        {activeSlide && !isReadOnly && (
          <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-50 border border-slate-200/80 rounded-2xl">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
              <LayoutTemplate className="w-4 h-4 text-orange-600 shrink-0" />
              <span>تغییر آنی قالب اسلاید:</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {WEEKLY_SLIDE_LAYOUT_META.map((layout) => {
                const isCurrent = activeSlide.layoutVariant === layout.key;
                return (
                  <button
                    key={layout.key}
                    type="button"
                    onClick={() => void handleSwitchLayoutVariant(layout.key)}
                    title={layout.description}
                    className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isCurrent
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    {layout.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Weekly Brief Input & AI Slide Generator Drawer */}
        {isPromptDrawerOpen && !isReadOnly && (
          <section className="no-print bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  ورودی متنی هفتگی برای «{activeTeam.name}»
                </h2>
                <p className="text-xs text-slate-500 leading-5">
                  محور صحبت، خبر مهم یا تصمیم مورد نیاز این هفته را بنویسید؛ هوش مصنوعی با محوریت متن شما و خواندن خودکار تاریخچه تیم (P&amp;L، ران‌وی، گزارش جلسات قبلی، KPIها و تسک‌ها) تک‌اسلاید داینامیک متناسب می‌سازد.
                </p>
              </div>
              {activeSlide && (
                <button
                  type="button"
                  onClick={() => setIsPromptDrawerOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                  title="بستن پنل"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Quiet Live Historical Context Strip (Unboxed typographic metadata) */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600 py-2.5 px-3.5 bg-slate-50 rounded-xl border border-slate-200/70 tabular-nums">
              <span className="font-bold text-slate-800">داده‌های تاریخی متصل به AI:</span>
              <span>
                {teamPnl.hasPnl
                  ? `آخرین P&L (${teamPnl.periodLabel}): ${teamPnl.revenueLabel} ${formatCurrencyMillion(teamPnl.revenueValue)} ${teamPnl.unitLabel} / سود ${formatSignedPnlValue(teamPnl.profitValue)}`
                  : activeTeam.gmv > 0
                  ? `آخرین GMV: ${formatCurrencyMillion(activeTeam.gmv)} م.ت`
                  : 'بدون رکورد P&L'}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>ران‌وی: {teamRunway.label}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>{formatNumber(teamMomentsCount, 0)} گزارش جلسه قبلی</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>{formatNumber(teamOpenTasksCount, 0)} تسک باز</span>
            </div>

            <textarea
              rows={4}
              value={briefInputText}
              onChange={(e) => setBriefInputText(e.target.value)}
              placeholder="مثال: این هفته فروششون نسبت به ماه قبل ۳۵٪ رشد کرده و به سر‌به‌سر عملیاتی نزدیک شدن، اما روی تامین کالا برای کمپین یلدا ۲ میلیارد اعتبار کوتاه‌مدت میخوان. در جلسه پرتفو باید تصمیم بگیریم سقف تسهیلات غیرنقدی رو باز کنیم یا نه..."
              className="w-full p-3.5 text-sm text-slate-900 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600 focus:ring-2 focus:ring-orange-500/15 leading-7"
            />

            {generationError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{generationError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleGenerateSlide()}
                  className="text-xs font-bold text-red-700 underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  تلاش مجدد
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-semibold text-slate-600">
                  مدل چیدمان اسلاید:
                </label>
                <select
                  value={preferredLayout}
                  onChange={(e) =>
                    setPreferredLayout(e.target.value as WeeklySlideLayoutVariant | 'auto')
                  }
                  className="px-3 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                >
                  <option value="auto">انتخاب هوشمند توسط AI متناسب با گزارش (پیشنهادی)</option>
                  {WEEKLY_SLIDE_LAYOUT_META.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={isGeneratingSlide || !briefInputText.trim()}
                onClick={() => void handleGenerateSlide()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-slate-900 hover:bg-orange-600 rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isGeneratingSlide ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    در حال تحلیل تاریخچه و طراحی اسلاید...
                  </>
                ) : activeSlide ? (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    تولید مجدد تک‌اسلاید با AI
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-orange-400" />
                    ساخت تک‌اسلاید داینامیک با AI
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {/* Loading Skeleton during AI Generation */}
        {isGeneratingSlide ? (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-8 space-y-6 animate-pulse">
            <div className="flex items-center justify-between pb-5 border-b border-slate-200/80">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-200" />
                <div className="space-y-2">
                  <div className="h-4 w-40 bg-slate-200 rounded" />
                  <div className="h-3 w-56 bg-slate-100 rounded" />
                </div>
              </div>
              <div className="h-5 w-24 bg-slate-200 rounded" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 space-y-3">
                <div className="h-7 w-3/4 bg-slate-200 rounded" />
                <div className="h-4 w-full bg-slate-100 rounded" />
                <div className="h-4 w-5/6 bg-slate-100 rounded" />
              </div>
              <div className="lg:col-span-4 h-28 bg-slate-200 rounded-2xl" />
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-20 bg-slate-100 rounded-xl" />
              ))}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="h-36 bg-slate-100 rounded-xl" />
              <div className="h-36 bg-slate-100 rounded-xl" />
            </div>
          </div>
        ) : activeSlide ? (
          <WeeklyDynamicSlideCanvas
            team={activeTeam}
            slide={activeSlide}
            meetingTitle={activeSession.title}
            meetingDate={activeSession.meetingDate}
            slideIndex={activeTeamIndex}
            totalSlides={selectedSessionTeams.length}
            isEditing={isEditingSlide}
            isSavingEdit={isSavingSlideEdit}
            onSaveEdit={handleSaveInlineSlideEdit}
            onCancelEdit={() => setIsEditingSlide(false)}
          />
        ) : (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900">
              هنوز تک‌اسلاید این هفته برای «{activeTeam.name}» ساخته نشده است
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto leading-6">
              {isReadOnly
                ? 'اسلاید این تیم هنوز توسط مدیر پرتفو آماده نشده است. می‌توانید مستقیماً وارد صفحه کامل تیم شوید.'
                : 'متن کوتاه گزارش این هفته را در کادر بالا بنویسید و دکمه «ساخت تک‌اسلاید داینامیک با AI» را بزنید تا اسلاید اختصاصی با توجه به تاریخچه تیم طراحی شود.'}
            </p>
          </div>
        )}

        {/* Bottom Quick Team Icon Switcher Strip for Live Q&A */}
        <div className="no-print bg-white border border-slate-200/80 rounded-2xl px-4 py-3 flex items-center gap-3 overflow-x-auto">
          <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap shrink-0 pl-2 border-l border-slate-200">
            تیم‌های این جلسه ({formatNumber(selectedSessionTeams.length, 0)})
          </span>
          <div className="flex items-center gap-2">
            {selectedSessionTeams.map((t, idx) => {
              const isCurrent = t.id === activeTeam.id;
              const hasSlide = Boolean(activeSession.entriesByTeamId[t.id]?.slide);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTeamId(t.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isCurrent
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-white hover:border-slate-300'
                  }`}
                >
                  <span className="text-[10px] opacity-60 tabular-nums">
                    {formatNumber(idx + 1, 0)}
                  </span>
                  <TeamLogo logoUrl={t.logoUrl} name={t.name} size="sm" />
                  <span>{t.name}</span>
                  {hasSlide && (
                    <Check
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isCurrent ? 'text-orange-400' : 'text-emerald-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: WEEKLY PORTFOLIO ARCHIVE HEADER + ICON PRESENTATION BOARD
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Top Archive Switcher & Session Controls */}
      <section className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-slate-900 text-orange-400 flex items-center justify-center shrink-0">
              <FolderKanban className="w-4 h-4" />
            </span>

            {sessions.length > 0 && activeSession ? (
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <select
                  aria-label="انتخاب جلسه هفتگی از آرشیو"
                  value={activeSession.id}
                  onChange={(e) => {
                    setActiveSessionId(e.target.value);
                    setSelectedTeamId(null);
                    setIsRenamingSession(false);
                  }}
                  className="px-3.5 py-2 text-xs sm:text-sm font-extrabold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 max-w-xs sm:max-w-md"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} {s.meetingDate ? `(${s.meetingDate})` : ''} —{' '}
                      {formatNumber(s.teamIds.length, 0)} تیم
                    </option>
                  ))}
                </select>

                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTitle(activeSession.title);
                      setRenameDate(activeSession.meetingDate);
                      setIsRenamingSession((v) => !v);
                    }}
                    title="ویرایش عنوان و تاریخ جلسه"
                    className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                )}

                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteSessionId(activeSession.id)}
                    title="حذف این جلسه از آرشیو"
                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : (
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  آرشیو جلسات هفتگی پرتفو
                </h2>
                <p className="text-xs text-slate-500">
                  هنوز جلسه‌ای ثبت نشده است؛ اولین جلسه هفتگی را بسازید.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeSession && selectedSessionTeams.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTeamId(selectedSessionTeams[0].id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                شروع ارائه پیوسته
              </button>
            )}

            {activeSession && !isReadOnly && (
              <button
                type="button"
                onClick={() => setIsTeamPickerOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isTeamPickerOpen
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-orange-300'
                }`}
              >
                <Users className="w-4 h-4 text-orange-600" />
                انتخاب و ترتیب تیم‌ها ({formatNumber(selectedSessionTeams.length, 0)})
              </button>
            )}

            {!isReadOnly && (
              <button
                type="button"
                onClick={() => {
                  setIsCreatingSession((prev) => !prev);
                  setIsRenamingSession(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                جلسه هفته جدید
              </button>
            )}
          </div>
        </div>

        {/* Inline Rename Session Form */}
        {isRenamingSession && activeSession && !isReadOnly && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={renameTitle}
              onChange={(e) => setRenameTitle(e.target.value)}
              placeholder="عنوان جلسه (مثلاً جلسه پرتفو — هفته دوم آذر)"
              className="flex-1 min-w-[220px] px-3 py-2 text-xs font-bold bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-orange-600"
            />
            <input
              type="text"
              value={renameDate}
              onChange={(e) => setRenameDate(e.target.value)}
              placeholder="تاریخ (مثلاً ۱۴۰۵/۰۹/۰۷)"
              className="w-40 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-orange-600 tabular-nums"
            />
            <button
              type="button"
              disabled={isSavingSessionMeta}
              onClick={() => void handleSaveRenameSession()}
              className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
            >
              ذخیره
            </button>
            <button
              type="button"
              onClick={() => setIsRenamingSession(false)}
              className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              انصراف
            </button>
          </div>
        )}

        {/* Inline Delete Session Confirmation */}
        {confirmDeleteSessionId && activeSession && confirmDeleteSessionId === activeSession.id && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-bold text-red-900">
              آیا از حذف دائمی جلسه «{activeSession.title}» و تمام اسلایدهای آرشیوشده آن مطمئن هستید؟
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteSessionId(null)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteSession(activeSession.id)}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                تایید و حذف جلسه
              </button>
            </div>
          </div>
        )}

        {/* Inline Create New Weekly Session Form */}
        {isCreatingSession && !isReadOnly && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-slate-900">
                ساخت جلسه هفتگی جدید در آرشیو ابری
              </h3>
              <button
                type="button"
                onClick={() => setIsCreatingSession(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <input
                type="text"
                value={newSessionTitle}
                onChange={(e) => setNewSessionTitle(e.target.value)}
                placeholder="مثلاً: جلسه پرتفو — هفته دوم آذر"
                className="sm:col-span-7 px-3.5 py-2 text-xs font-bold bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-orange-600"
              />
              <input
                type="text"
                value={newSessionDate}
                onChange={(e) => setNewSessionDate(e.target.value)}
                placeholder="تاریخ جلسه"
                className="sm:col-span-3 px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-orange-600 tabular-nums"
              />
              <button
                type="button"
                disabled={isSavingSessionMeta}
                onClick={() => void handleCreateSession()}
                className="sm:col-span-2 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl disabled:opacity-60 cursor-pointer"
              >
                {isSavingSessionMeta ? 'در حال ساخت...' : 'ایجاد جلسه'}
              </button>
            </div>
            {sessions.length > 0 && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={copyFromLatest}
                  onChange={(e) => setCopyFromLatest(e.target.checked)}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span>
                  فهرست تیم‌های منتخب آخرین جلسه («{sessions[0].title}») را به این هفته کپی کن
                </span>
              </label>
            )}
          </div>
        )}

        {/* Archived Weeks Quick Strip (when > 1 session exists) */}
        {sessions.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pt-1 border-t border-slate-100">
            <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap shrink-0">
              آرشیو هفته‌ها:
            </span>
            {sessions.slice(0, 8).map((s) => {
              const isCurrent = activeSession?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setActiveSessionId(s.id);
                    setSelectedTeamId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-bold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Calendar className="w-3 h-3 opacity-70" />
                  <span>{s.title}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Collapsible Team Picker & Presentation Order Panel */}
      {activeSession && isTeamPickerOpen && !isReadOnly && (
        <section className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                انتخاب و چیدمان ترتیب تیم‌های ارائه در «{activeSession.title}»
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                تیم‌های مورد نظر این هفته را تیک بزنید و ترتیب نمایش در ارائه پیوسته را تنظیم کنید.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsTeamPickerOpen(false)}
              className="px-3.5 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              بستن انتخابگر
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Right: Search & Toggle Portfolio Teams */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={teamPickerSearch}
                    onChange={(e) => setTeamPickerSearch(e.target.value)}
                    placeholder="جستجوی نام تیم، پیلار یا مرحله..."
                    className="w-full pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setTeamPickerOnlyPortfolio((v) => !v)}
                  className={`px-3 py-2 text-xs font-bold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    teamPickerOnlyPortfolio
                      ? 'bg-orange-50 text-orange-800 border-orange-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
                  }`}
                >
                  فقط مرحله Portfolio
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pl-1">
                {filteredPickerTeams.map((t) => {
                  const isSelected = activeSession.teamIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void handleToggleTeamInSession(t.id)}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-right transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-orange-50/70 border-orange-300 text-slate-900'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamLogo logoUrl={t.logoUrl} name={t.name} size="sm" />
                        <div className="min-w-0">
                          <span className="block text-xs font-bold truncate">{t.name}</span>
                          <span className="block text-[10px] text-slate-500 truncate">
                            {t.stage} · {t.pillar}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-orange-600 border-orange-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Left: Ordered Presentation Queue */}
            <div className="lg:col-span-5 bg-slate-50/80 border border-slate-200/80 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-extrabold text-slate-800">
                <span>ترتیب ارائه تیم‌ها ({formatNumber(selectedSessionTeams.length, 0)})</span>
              </div>
              {selectedSessionTeams.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  هنوز تیمی برای این جلسه انتخاب نشده است.
                </p>
              ) : (
                <ul className="space-y-1.5 max-h-64 overflow-y-auto">
                  {selectedSessionTeams.map((t, idx) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 bg-white border border-slate-200/80 rounded-lg"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-bold text-slate-400 tabular-nums w-5">
                          {formatNumber(idx + 1, 0)}.
                        </span>
                        <TeamLogo logoUrl={t.logoUrl} name={t.name} size="sm" />
                        <span className="text-xs font-bold text-slate-900 truncate">{t.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void handleMoveTeamOrder(t.id, 'up')}
                          className="p-1 text-slate-400 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                          title="بالا"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === selectedSessionTeams.length - 1}
                          onClick={() => void handleMoveTeamOrder(t.id, 'down')}
                          className="p-1 text-slate-400 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                          title="پایین"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleTeamInSession(t.id)}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="حذف از جلسه"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Main Content: Empty State OR Selected Teams Icon Board */}
      {!activeSession ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl py-16 px-6 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-900 text-orange-400 flex items-center justify-center mx-auto">
            <Layers className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              اولین «جلسه هفتگی پرتفو» را بسازید
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 leading-6">
              هر هفته تیم‌های منتخب ارائه را در این صفحه بچینید، برای هر تیم گزارش متنی کوتاه خود را بدهید و با کمک هوش مصنوعی، تک‌اسلایدهای داینامیک آماده ارائه در جلسه بسازید.
            </p>
          </div>
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setIsCreatingSession(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              ساخت اولین جلسه هفتگی
            </button>
          )}
        </div>
      ) : selectedSessionTeams.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl py-14 px-6 text-center space-y-4">
          <p className="text-sm font-extrabold text-slate-900">
            هنوز تیمی برای ارائه در «{activeSession.title}» انتخاب نشده است
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-6">
            تیم‌هایی که قرار است این هفته در جلسه پرتفو ارائه شوند را انتخاب کنید تا به‌صورت آیکون روی برد جلسه قرار بگیرند.
          </p>
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setIsTeamPickerOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-orange-600 rounded-xl transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4" />
              انتخاب تیم‌های این هفته
            </button>
          )}
        </div>
      ) : (
        <section aria-label="برد آیکون تیم‌های جلسه هفتگی" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span className="font-extrabold text-slate-900">{activeSession.title}</span>
              {activeSession.meetingDate && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>{activeSession.meetingDate}</span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                {formatNumber(
                  selectedSessionTeams.filter((t) =>
                    Boolean(activeSession.entriesByTeamId[t.id]?.slide)
                  ).length,
                  0
                )}{' '}
                از {formatNumber(selectedSessionTeams.length, 0)} اسلاید آماده
              </span>
            </div>
            <span>روی آیکون هر تیم کلیک کنید تا ابتدا تک‌اسلاید داینامیک آن باز شود</span>
          </div>

          {/* Spacious Executive Team Icon Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {selectedSessionTeams.map((team, idx) => {
              const entry = activeSession.entriesByTeamId[team.id];
              const slide = entry?.slide;
              const pnl = getTeamLatestPnlSummary(team);
              const layoutInfo = slide
                ? WEEKLY_SLIDE_LAYOUT_META.find((l) => l.key === slide.layoutVariant)
                : null;

              const headlineText =
                slide?.headline ||
                entry?.weeklyBriefText?.trim() ||
                team.statusNote?.currentStatus?.trim() ||
                'برای نوشتن گزارش هفتگی و ساخت تک‌اسلاید AI کلیک کنید';

              const isSlideReady = Boolean(slide);

              return (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => setSelectedTeamId(team.id)}
                  className="group text-right bg-white border border-slate-200/90 hover:border-orange-400 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all hover:shadow-sm cursor-pointer"
                >
                  {/* Top: Prominent Team Icon + Name + Sequence Index */}
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <TeamLogo logoUrl={team.logoUrl} name={team.name} size="lg" />
                        <div className="min-w-0">
                          <h3 className="text-base font-extrabold text-slate-900 group-hover:text-orange-600 transition-colors truncate">
                            {team.name}
                          </h3>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5 truncate">
                            <span>{team.stage}</span>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="truncate">{team.pillar}</span>
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold text-slate-300 group-hover:text-orange-500 tabular-nums shrink-0 transition-colors">
                        {idx + 1 < 10 ? `۰${(idx + 1).toLocaleString('fa-IR')}` : formatNumber(idx + 1, 0)}
                      </span>
                    </div>

                    {/* Confirmed Board Data #1: One-Line Weekly Status Headline */}
                    <div className="space-y-1">
                      {slide?.statusLabel && (
                        <span
                          className={`block text-[11px] font-extrabold ${
                            slide.tone === 'positive'
                              ? 'text-emerald-700'
                              : slide.tone === 'critical'
                              ? 'text-red-700'
                              : slide.tone === 'warning'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {slide.statusLabel}
                        </span>
                      )}
                      <p
                        className={`text-xs sm:text-[13px] leading-6 line-clamp-2 ${
                          isSlideReady ? 'font-bold text-slate-800' : 'text-slate-500'
                        }`}
                      >
                        {headlineText}
                      </p>
                    </div>
                  </div>

                  {/* Confirmed Board Data #2: Latest Revenue & P&L Net Profit/Loss */}
                  <div className="space-y-3 pt-3.5 border-t border-slate-100">
                    <div className="grid grid-cols-2 gap-3 tabular-nums">
                      <div>
                        <span className="block text-[10px] font-semibold text-slate-400">
                          {pnl.hasPnl ? `${pnl.revenueLabel} (${pnl.periodLabel})` : pnl.revenueLabel}
                        </span>
                        <span className="block text-sm font-extrabold text-slate-900 mt-0.5 truncate">
                          {pnl.revenueValue > 0
                            ? `${formatCurrencyMillion(pnl.revenueValue)} ${pnl.unitLabel}`
                            : 'ثبت نشده'}
                        </span>
                      </div>

                      <div>
                        <span className="block text-[10px] font-semibold text-slate-400">
                          سود/زیان P&amp;L
                        </span>
                        <span
                          className={`block text-sm font-extrabold mt-0.5 truncate ${
                            !pnl.hasPnl
                              ? 'text-slate-400'
                              : pnl.profitValue > 0
                              ? 'text-emerald-700'
                              : pnl.profitValue < 0
                              ? 'text-red-600'
                              : 'text-slate-700'
                          }`}
                        >
                          {pnl.hasPnl
                            ? `${formatSignedPnlValue(pnl.profitValue)} ${pnl.unitLabel}`
                            : '—'}
                        </span>
                      </div>
                    </div>

                    {/* Quiet Editorial Footer Row (Zero-Pill) */}
                    <div className="flex items-center justify-between gap-2 text-[11px] pt-2 border-t border-slate-100">
                      <span
                        className={`font-semibold truncate ${
                          isSlideReady ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {isSlideReady
                          ? `اسلاید آماده · ${layoutInfo?.shortLabel || ''}`
                          : 'آماده تولید اسلاید AI'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-slate-700 group-hover:text-orange-600 shrink-0 transition-colors">
                        مشاهده اسلاید
                        <ArrowUpLeft className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
