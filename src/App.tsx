import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  ArrowUpLeft,
  BarChart3,
  Bot,
  Calendar,
  CloudUpload,
  FileText,
  Gem,
  Kanban,
  Layers,
  Loader2,
  LogIn,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Table2,
  X,
} from 'lucide-react';
import {
  auth,
  connectGoogleSheetsAccount,
  getCachedSheetsAccessToken,
  googleProvider,
  subscribeToSheetsTokenChange,
} from './firebase';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  BackupSheetConfig,
  checkUserWorkspaceAccess,
  createMomentInFirestore,
  deleteWeeklyReviewInFirestore,
  getCanonicalTeamDocId,
  removeTeamMemberFromFirestore,
  saveBackupSheetConfigInFirestore,
  saveWorkspaceColumnsInFirestore,
  subscribeToPortfolioCloud,
  subscribeToTeamMembers,
  subscribeToWeeklyReviews,
  subscribeToWorkspaceConfig,
  TeamMemberRecord,
  TeamMemberRole,
  upsertTeamInFirestore,
  upsertTeamMemberInFirestore,
  upsertWeeklyReviewInFirestore,
  WorkspaceAccessState,
} from './services/firestoreSync';
import {
  createDedicatedBackupSpreadsheet,
  readBackupFromGoogleSheet,
  SheetsAuthExpiredError,
  syncPortfolioToBackupSheet,
} from './services/googleSheetsBackup';
import { AddTeamModal } from './components/AddTeamModal';
import { AnalyticalTeamsTable } from './components/AnalyticalTeamsTable';
import { CloudAndAccessModal, CloudModalTab } from './components/CloudAndAccessModal';
import { EquityMatrixView } from './components/EquityMatrixView';
import { HeaderAndPriorityBar } from './components/HeaderAndPriorityBar';
import { KanbanBoard } from './components/KanbanBoard';
import { MacroChartsRow } from './components/MacroChartsRow';
import {
  MeetingCommitPayload,
  MeetingCommitResult,
  MeetingMinutesIngestPanel,
} from './components/MeetingMinutesIngestPanel';
import { PortfolioDashboardPage } from './components/PortfolioDashboardPage';
import { TaskManagerView } from './components/TaskManagerView';
import { TeamLogo } from './components/TeamLogo';
import { TeamProfileView } from './components/TeamProfileView';
import { WeeklyPortfolioReviewPage } from './components/WeeklyPortfolioReviewPage';
import {
  addNewMoment,
  fetchDashboardData,
  getSavedScriptUrl,
  normalizeTeamMatchKey,
  saveFullTeamProfile,
  saveScriptUrl,
  saveTeamContractAndKpis,
  toggleTeamStarInSheet,
  updateKanbanBoardMoveInSheet,
} from './services/sheetsApi';
import {
  BasalamDeliveredStatus,
  ContractAnalysis,
  KanbanBasis,
  LIFECYCLE_STAGES,
  LifecycleStage,
  MacroTabView,
  MomentRecord,
  ObligationStatus,
  TaskPriority,
  TaskReportEntry,
  TaskStatus,
  TaskTargetNoteSection,
  TeamBrowseSubView,
  TeamRecord,
  TeamSubPage,
  TeamTaskItem,
  WeeklyReviewSession,
} from './types/portfolio';
import {
  createDefaultCapTable,
  doesMomentBelongToTeam,
  formatCurrencyMillion,
  formatNumber,
  generateId,
} from './utils/formatters';
import {
  collectKnownPeople,
  resolveEffectiveNoteTasks,
  syncStatusNoteFromTasks,
  UnifiedTaskItem,
} from './utils/taskSync';

interface ToastMessage {
  id: string;
  type: 'success' | 'error';
  text: string;
}

export default function App() {
  const [scriptUrl, setScriptUrl] = useState<string>(() => getSavedScriptUrl());

  // Firebase Auth & Cloud-First Firestore State
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [accessState, setAccessState] = useState<WorkspaceAccessState>({
    isAuthorized: false,
    isAdmin: false,
    isTeamScoped: false,
    allowedTeamIds: [],
    role: 'unauthorized',
  });
  const [isCheckingAccess, setIsCheckingAccess] = useState<boolean>(false);

  const [cloudTeams, setCloudTeams] = useState<TeamRecord[]>([]);
  const [cloudMoments, setCloudMoments] = useState<MomentRecord[]>([]);
  const [weeklySessions, setWeeklySessions] = useState<WeeklyReviewSession[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberRecord[]>([]);
  const [isCloudTeamsLoaded, setIsCloudTeamsLoaded] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isImportingFromSheet, setIsImportingFromSheet] = useState<boolean>(false);

  const [activeMacroTab, setActiveMacroTab] = useState<MacroTabView>('teams');
  const [teamBrowseSubView, setTeamBrowseSubView] =
    useState<TeamBrowseSubView>('kanban');
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [selectedTeamSubPage, setSelectedTeamSubPage] =
    useState<TeamSubPage>('overview');
  const [returnToWeeklyContext, setReturnToWeeklyContext] = useState<{
    reviewId: string;
    teamId: string;
  } | null>(null);
  const [pendingWeeklySelection, setPendingWeeklySelection] = useState<{
    reviewId: string;
    teamId: string;
  } | null>(null);
  const [stageFilter, setStageFilter] = useState<LifecycleStage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [isScriptModalOpen, setIsScriptModalOpen] = useState(false);
  const [cloudModalInitialTab, setCloudModalInitialTab] =
    useState<CloudModalTab>('access');
  const [preselectedTeamIdForAccess, setPreselectedTeamIdForAccess] = useState<string | null>(null);
  const [isAddTeamModalOpen, setIsAddTeamModalOpen] = useState(false);

  // Automatic Google Sheets Backup & Restore State
  const [backupSheetConfig, setBackupSheetConfig] = useState<BackupSheetConfig | null>(null);
  const [hasSheetsToken, setHasSheetsToken] = useState<boolean>(() =>
    Boolean(getCachedSheetsAccessToken())
  );
  const [isConnectingSheets, setIsConnectingSheets] = useState<boolean>(false);
  const [isBackingUpSheet, setIsBackingUpSheet] = useState<boolean>(false);
  const [isRestoringSheet, setIsRestoringSheet] = useState<boolean>(false);
  const [lastAutoBackupError, setLastAutoBackupError] = useState<string | null>(null);
  const lastSyncedDigestRef = useRef<string | null>(null);

  const [customColumnsByBasis, setCustomColumnsByBasis] = useState<
    Record<KanbanBasis, string[]>
  >({
    stage: [],
    pillar: [],
    source: [],
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      setIsAuthReady(true);
      if (!user) {
        setAccessState({
          isAuthorized: false,
          isAdmin: false,
          isTeamScoped: false,
          allowedTeamIds: [],
          role: 'unauthorized',
        });
        setIsCheckingAccess(false);
        setCloudTeams([]);
        setCloudMoments([]);
        setTeamMembers([]);
        setBackupSheetConfig(null);
        setSelectedTeamId(null);
        setIsCloudTeamsLoaded(false);
        setCloudError(null);
        lastSyncedDigestRef.current = null;
      }
    });
    const unsubSheetsToken = subscribeToSheetsTokenChange((active) => {
      setHasSheetsToken(active);
    });
    return () => {
      unsub();
      unsubSheetsToken();
    };
  }, []);

  const refreshWorkspaceAccess = useCallback(async (user: User) => {
    setIsCheckingAccess(true);
    try {
      const next = await checkUserWorkspaceAccess(user);
      setAccessState(next);
    } catch {
      setAccessState({
        isAuthorized: false,
        isAdmin: false,
        isTeamScoped: false,
        allowedTeamIds: [],
        role: 'unauthorized',
      });
    } finally {
      setIsCheckingAccess(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthReady || !cloudUser) return;
    void refreshWorkspaceAccess(cloudUser);
  }, [isAuthReady, cloudUser, refreshWorkspaceAccess]);

  const allowedTeamIdsKey = accessState.allowedTeamIds.join(',');

  useEffect(() => {
    if (!isAuthReady || !cloudUser || !cloudUser.emailVerified || !accessState.isAuthorized) {
      return;
    }

    setCloudError(null);
    setIsCloudTeamsLoaded(false);

    const scopedIds = accessState.isTeamScoped ? accessState.allowedTeamIds : undefined;
    const unsubPortfolio = subscribeToPortfolioCloud(
      cloudUser,
      (nextTeams) => {
        setCloudTeams(nextTeams);
        setIsCloudTeamsLoaded(true);
      },
      (nextMoments) => {
        setCloudMoments(nextMoments);
      },
      (err) => {
        setCloudError(err.message);
        setIsCloudTeamsLoaded(true);
      },
      scopedIds
    );

    const unsubConfig = !accessState.isTeamScoped
      ? subscribeToWorkspaceConfig((cols, backupCfg) => {
          setCustomColumnsByBasis(cols);
          setBackupSheetConfig(backupCfg);
        })
      : undefined;

    const unsubMembers = accessState.isAdmin
      ? subscribeToTeamMembers(
          (members) => setTeamMembers(members),
          () => {
            // Admin-only listener
          }
        )
      : undefined;

    const unsubWeekly = !accessState.isTeamScoped
      ? subscribeToWeeklyReviews(
          (sessions) => setWeeklySessions(sessions),
          () => {
            // Portfolio-only weekly reviews listener
          }
        )
      : undefined;

    return () => {
      unsubPortfolio();
      unsubConfig?.();
      unsubMembers?.();
      unsubWeekly?.();
    };
  }, [
    isAuthReady,
    cloudUser,
    accessState.isAuthorized,
    accessState.isAdmin,
    accessState.isTeamScoped,
    allowedTeamIdsKey,
  ]);

  const teams = cloudTeams;
  const teamsRef = useRef<TeamRecord[]>(teams);
  teamsRef.current = teams;

  const moments = cloudMoments;

  // Auto-open the assigned team for team-scoped accounts (startup founders / team members)
  useEffect(() => {
    if (!accessState.isTeamScoped) return;
    if (teams.length === 0) {
      setSelectedTeamId(null);
      return;
    }
    if (!selectedTeamId || !teams.some((t) => t.id === selectedTeamId)) {
      setSelectedTeamId(teams[0].id);
    }
  }, [accessState.isTeamScoped, teams, selectedTeamId]);

  const isLoading = Boolean(
    !isAuthReady ||
      (cloudUser && (isCheckingAccess || (accessState.isAuthorized && !isCloudTeamsLoaded)))
  );

  const knownPeople = useMemo(
    () => collectKnownPeople(teams, moments),
    [teams, moments]
  );

  const handleSaveScriptUrl = (newUrl: string) => {
    const saved = saveScriptUrl(newUrl);
    setScriptUrl(saved);
    pushToast('success', 'آدرس وب‌اپ گوگل شیت به‌روزرسانی شد.');
  };

  const handleGoogleSignIn = async () => {
    try {
      const res = await signInWithPopup(auth, googleProvider);
      if (!res.user.emailVerified) {
        pushToast('error', 'ایمیل حساب گوگل تایید نشده است.');
        return;
      }
      setCloudError(null);
      pushToast('success', 'ورود با گوگل انجام شد؛ حافظه ابری دائمی فعال است.');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') return;
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در ورود با حساب گوگل'
      );
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOut(auth);
      pushToast('success', 'از حساب گوگل خارج شدید.');
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در خروج از حساب کاربری'
      );
    }
  };

  const handleImportFromSheetToCloud = async (urlToImport: string) => {
    if (!cloudUser) return;
    if (accessState.role === 'viewer') {
      pushToast('error', 'شما دسترسی مشاهده‌گر (Viewer) دارید و امکان ویرایش ندارید.');
      return;
    }

    setIsImportingFromSheet(true);
    try {
      const data = await fetchDashboardData(urlToImport);
      let importedTeams = 0;
      for (const t of data.teams) {
        await upsertTeamInFirestore(cloudUser, t);
        importedTeams++;
      }

      let importedMoments = 0;
      for (const m of data.moments) {
        const parent = data.teams.find(
          (t) =>
            t.id === m.teamId ||
            getCanonicalTeamDocId(t) === m.teamId ||
            (t.name && m.teamName && t.name.trim() === m.teamName.trim())
        );
        if (parent) {
          await createMomentInFirestore(cloudUser, m, parent);
          importedMoments++;
        }
      }

      if (data.customColumns) {
        const mergedCols: Record<KanbanBasis, string[]> = {
          stage: Array.from(
            new Set([...customColumnsByBasis.stage, ...(data.customColumns.stage ?? [])])
          ),
          pillar: Array.from(
            new Set([...customColumnsByBasis.pillar, ...(data.customColumns.pillar ?? [])])
          ),
          source: Array.from(
            new Set([...customColumnsByBasis.source, ...(data.customColumns.source ?? [])])
          ),
        };
        setCustomColumnsByBasis(mergedCols);
        await saveWorkspaceColumnsInFirestore(cloudUser, mergedCols);
      }

      pushToast(
        'success',
        `${formatNumber(importedTeams, 0)} تیم و ${formatNumber(
          importedMoments,
          0
        )} گزارش با موفقیت از شیت به دیتابیس ابری Firestore منتقل شد.`
      );
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در انتقال داده‌های گوگل شیت به کلود'
      );
    } finally {
      setIsImportingFromSheet(false);
    }
  };

  const isReadOnlyUser =
    accessState.role === 'viewer' || accessState.role === 'team_viewer';

  const assertCanEdit = (): User => {
    if (!cloudUser) {
      throw new Error('لطفاً ابتدا با اکانت گوگل وارد شوید.');
    }
    if (!accessState.isAuthorized) {
      throw new Error('دسترسی شما به فضای ابری هنوز تایید نشده است.');
    }
    if (isReadOnlyUser) {
      throw new Error('حساب شما در نقش مشاهده‌گر است و امکان ویرایش ندارد.');
    }
    return cloudUser;
  };

  const starredTeams = useMemo(
    () => teams.filter((t) => t.isStarred),
    [teams]
  );

  const selectedTeam = useMemo(
    () => teams.find((t) => t.id === selectedTeamId) ?? null,
    [teams, selectedTeamId]
  );

  const filteredTeams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teams.filter((t) => {
      if (stageFilter && t.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.pillar.toLowerCase().includes(q) ||
        t.source.toLowerCase().includes(q) ||
        t.stage.toLowerCase().includes(q)
      );
    });
  }, [teams, stageFilter, searchQuery]);

  const totalPortfolioCapital = useMemo(
    () => teams.reduce((sum, t) => sum + t.investmentAmount, 0),
    [teams]
  );

  const portfolioDataDigest = useMemo(() => {
    if (!isCloudTeamsLoaded) return '';
    return JSON.stringify({
      t: teams.map((t) => {
        const { rawRow: _ignored, ...rest } = t;
        return rest;
      }),
      m: moments,
      c: customColumnsByBasis,
    });
  }, [isCloudTeamsLoaded, teams, moments, customColumnsByBasis]);

  const executeBackupToSpreadsheet = useCallback(
    async (
      targetSpreadsheetId: string,
      options?: {
        silent?: boolean;
        forceAutoBackupEnabled?: boolean;
      }
    ) => {
      if (!cloudUser) {
        throw new Error('لطفاً ابتدا با اکانت گوگل وارد شوید.');
      }
      const accessToken = getCachedSheetsAccessToken();
      if (!accessToken) {
        throw new Error('ابتدا روی «اتصال به گوگل شیت با Google» کلیک کنید.');
      }

      setIsBackingUpSheet(true);
      setLastAutoBackupError(null);
      try {
        const res = await syncPortfolioToBackupSheet({
          accessToken,
          spreadsheetId: targetSpreadsheetId,
          teams: teamsRef.current,
          moments,
          customColumnsByBasis,
          actorEmail: cloudUser.email || cloudUser.uid,
        });

        const nextConfig: BackupSheetConfig = {
          spreadsheetId: res.spreadsheetId,
          spreadsheetUrl: res.spreadsheetUrl,
          spreadsheetTitle: res.spreadsheetTitle,
          autoBackupEnabled:
            options?.forceAutoBackupEnabled !== undefined
              ? options.forceAutoBackupEnabled
              : Boolean(backupSheetConfig?.autoBackupEnabled),
          mirrorLegacyGasEnabled: Boolean(backupSheetConfig?.mirrorLegacyGasEnabled),
          lastBackupAt: res.backedUpAtJalali,
          lastBackupBy: cloudUser.email || cloudUser.uid,
          lastBackupTeamsCount: res.teamsCount,
          lastBackupMomentsCount: res.momentsCount,
        };

        await saveBackupSheetConfigInFirestore(cloudUser, nextConfig);
        setBackupSheetConfig(nextConfig);
        lastSyncedDigestRef.current = portfolioDataDigest;

        if (!options?.silent) {
          pushToast(
            'success',
            `بکاپ کامل (${formatNumber(res.teamsCount, 0)} تیم و ${formatNumber(
              res.momentsCount,
              0
            )} گزارش) در گوگل شیت ذخیره شد.`
          );
        }
      } catch (err: unknown) {
        if (err instanceof SheetsAuthExpiredError) {
          setLastAutoBackupError(err.message);
        } else if (options?.silent) {
          setLastAutoBackupError(
            err instanceof Error
              ? `خطا در بکاپ خودکار گوگل شیت: ${err.message}`
              : 'خطا در بکاپ خودکار گوگل شیت'
          );
        }
        throw err;
      } finally {
        setIsBackingUpSheet(false);
      }
    },
    [
      cloudUser,
      moments,
      customColumnsByBasis,
      backupSheetConfig?.autoBackupEnabled,
      backupSheetConfig?.mirrorLegacyGasEnabled,
      portfolioDataDigest,
      pushToast,
    ]
  );

  // Automatic debounced backup to Google Sheets whenever portfolio data changes while connected
  useEffect(() => {
    if (
      !isCloudTeamsLoaded ||
      !cloudUser ||
      accessState.isTeamScoped ||
      isReadOnlyUser ||
      !hasSheetsToken ||
      !backupSheetConfig?.autoBackupEnabled ||
      !backupSheetConfig.spreadsheetId ||
      isBackingUpSheet ||
      isRestoringSheet ||
      !portfolioDataDigest
    ) {
      return;
    }

    if (lastSyncedDigestRef.current === null) {
      // Baseline snapshot when session initializes; avoid redundant write on initial load unless data changes
      lastSyncedDigestRef.current = portfolioDataDigest;
      return;
    }

    if (lastSyncedDigestRef.current === portfolioDataDigest) {
      return;
    }

    const timer = window.setTimeout(() => {
      void executeBackupToSpreadsheet(backupSheetConfig.spreadsheetId, {
        silent: true,
      }).catch(() => {
        // Error surfaced gently in lastAutoBackupError
      });
    }, 4000);

    return () => window.clearTimeout(timer);
  }, [
    isCloudTeamsLoaded,
    cloudUser,
    accessState.isTeamScoped,
    isReadOnlyUser,
    hasSheetsToken,
    backupSheetConfig?.autoBackupEnabled,
    backupSheetConfig?.spreadsheetId,
    isBackingUpSheet,
    isRestoringSheet,
    portfolioDataDigest,
    executeBackupToSpreadsheet,
  ]);

  const handleConnectSheets = async () => {
    setIsConnectingSheets(true);
    setLastAutoBackupError(null);
    try {
      await connectGoogleSheetsAccount();
      pushToast(
        'success',
        'اتصال مستقیم به گوگل شیت برقرار شد. اکنون می‌توانید شیت بکاپ بسازید یا بکاپ بگیرید.'
      );
    } finally {
      setIsConnectingSheets(false);
    }
  };

  const handleCreateAndBackupSheet = async (title: string) => {
    assertCanEdit();
    const accessToken = getCachedSheetsAccessToken();
    if (!accessToken) {
      throw new Error('ابتدا روی «اتصال به گوگل شیت با Google» کلیک کنید.');
    }
    setIsBackingUpSheet(true);
    try {
      const created = await createDedicatedBackupSpreadsheet(accessToken, title);
      await executeBackupToSpreadsheet(created.spreadsheetId, {
        forceAutoBackupEnabled: true,
      });
    } finally {
      setIsBackingUpSheet(false);
    }
  };

  const handleLinkExistingBackupSheet = async (spreadsheetId: string) => {
    assertCanEdit();
    await executeBackupToSpreadsheet(spreadsheetId, {
      forceAutoBackupEnabled: true,
    });
  };

  const handleRunManualBackup = async () => {
    assertCanEdit();
    if (!backupSheetConfig?.spreadsheetId) {
      throw new Error('هنوز شیت بکاپی تنظیم نشده است.');
    }
    await executeBackupToSpreadsheet(backupSheetConfig.spreadsheetId);
  };

  const handleToggleAutoBackup = async (enabled: boolean) => {
    const user = assertCanEdit();
    if (!backupSheetConfig?.spreadsheetId) {
      throw new Error('ابتدا یک شیت بکاپ بسازید یا متصل کنید.');
    }
    const nextConfig: BackupSheetConfig = {
      ...backupSheetConfig,
      autoBackupEnabled: enabled,
    };
    await saveBackupSheetConfigInFirestore(user, nextConfig);
    setBackupSheetConfig(nextConfig);
    pushToast(
      'success',
      enabled
        ? 'بکاپ خودکار گوگل شیت فعال شد.'
        : 'بکاپ خودکار گوگل شیت غیرفعال شد.'
    );
    if (enabled && hasSheetsToken) {
      await executeBackupToSpreadsheet(backupSheetConfig.spreadsheetId, {
        forceAutoBackupEnabled: true,
      });
    }
  };

  const handleToggleLegacyGasMirror = async (enabled: boolean) => {
    const user = assertCanEdit();
    const nextConfig: BackupSheetConfig = {
      spreadsheetId: backupSheetConfig?.spreadsheetId || '',
      spreadsheetUrl: backupSheetConfig?.spreadsheetUrl || '',
      ...(backupSheetConfig?.spreadsheetTitle
        ? { spreadsheetTitle: backupSheetConfig.spreadsheetTitle }
        : {}),
      autoBackupEnabled: Boolean(backupSheetConfig?.autoBackupEnabled),
      mirrorLegacyGasEnabled: enabled,
      ...(backupSheetConfig?.lastBackupAt
        ? { lastBackupAt: backupSheetConfig.lastBackupAt }
        : {}),
      ...(backupSheetConfig?.lastBackupBy
        ? { lastBackupBy: backupSheetConfig.lastBackupBy }
        : {}),
      ...(backupSheetConfig?.lastBackupTeamsCount !== undefined
        ? { lastBackupTeamsCount: backupSheetConfig.lastBackupTeamsCount }
        : {}),
      ...(backupSheetConfig?.lastBackupMomentsCount !== undefined
        ? { lastBackupMomentsCount: backupSheetConfig.lastBackupMomentsCount }
        : {}),
    };
    await saveBackupSheetConfigInFirestore(user, nextConfig);
    setBackupSheetConfig(nextConfig);
    pushToast(
      'success',
      enabled
        ? 'همگام‌سازی خودکار با شیت اصلی قدیمی (Apps Script) روشن شد.'
        : 'همگام‌سازی با شیت اصلی قدیمی خاموش شد.'
    );
  };

  const handleRestoreFromBackupSheet = async () => {
    const user = assertCanEdit();
    if (accessState.isTeamScoped) {
      throw new Error('بازیابی کل پرتفوی صرفاً توسط تیم سرمایه‌گذاری باسلام انجام می‌شود.');
    }
    if (!backupSheetConfig?.spreadsheetId) {
      throw new Error('هیچ شیت بکاپی برای بازیابی متصل نشده است.');
    }
    const accessToken = getCachedSheetsAccessToken();
    if (!accessToken) {
      throw new Error('ابتدا روی «اتصال به گوگل شیت با Google» کلیک کنید.');
    }

    setIsRestoringSheet(true);
    try {
      const restored = await readBackupFromGoogleSheet(
        accessToken,
        backupSheetConfig.spreadsheetId
      );

      let restoredTeamsCount = 0;
      for (const team of restored.teams) {
        await upsertTeamInFirestore(user, team);
        restoredTeamsCount++;
      }

      let restoredMomentsCount = 0;
      for (const m of restored.moments) {
        const parent = restored.teams.find(
          (t) =>
            t.id === m.teamId ||
            getCanonicalTeamDocId(t) === m.teamId ||
            (t.name && m.teamName && t.name.trim() === m.teamName.trim())
        );
        if (parent) {
          await createMomentInFirestore(user, m, parent);
          restoredMomentsCount++;
        }
      }

      if (restored.customColumnsByBasis) {
        await saveWorkspaceColumnsInFirestore(user, restored.customColumnsByBasis);
      }

      pushToast(
        'success',
        `بازیابی کامل انجام شد: ${formatNumber(restoredTeamsCount, 0)} تیم و ${formatNumber(
          restoredMomentsCount,
          0
        )} گزارش با موفقیت به دیتابیس کلود بازگردانده شدند.`
      );
    } finally {
      setIsRestoringSheet(false);
    }
  };

  const handleToggleStar = async (team: TeamRecord) => {
    try {
      const user = assertCanEdit();
      const nextStarred = !team.isStarred;
      const updatedTeam: TeamRecord = { ...team, isStarred: nextStarred };
      await upsertTeamInFirestore(user, updatedTeam);
      if (backupSheetConfig?.mirrorLegacyGasEnabled && scriptUrl) {
        void toggleTeamStarInSheet(scriptUrl, {
          teamId: team.id,
          teamName: team.name,
          isStarred: nextStarred,
        }).catch(() => {});
      }
      pushToast(
        'success',
        nextStarred
          ? `تیم «${team.name}» به نوار اولویت بالا اضافه شد.`
          : `تیم «${team.name}» از اولویت بالا خارج شد.`
      );
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در ثبت ستاره تیم'
      );
    }
  };

  const handleKanbanMove = async (
    team: TeamRecord,
    basis: KanbanBasis,
    targetColumn: string,
    newPriorityOrder: number,
    _orderedTeamIdsInColumn: string[]
  ) => {
    try {
      const user = assertCanEdit();
      const updatedMovedTeam: TeamRecord =
        basis === 'stage'
          ? { ...team, stage: targetColumn as LifecycleStage, priorityOrder: newPriorityOrder }
          : basis === 'pillar'
          ? { ...team, pillar: targetColumn, priorityOrder: newPriorityOrder }
          : { ...team, source: targetColumn, priorityOrder: newPriorityOrder };

      await upsertTeamInFirestore(user, updatedMovedTeam);
      if (backupSheetConfig?.mirrorLegacyGasEnabled && scriptUrl) {
        void updateKanbanBoardMoveInSheet(scriptUrl, {
          teamId: team.id,
          teamName: team.name,
          basis,
          targetColumn,
          newPriorityOrder,
          orderedTeamIds: _orderedTeamIdsInColumn,
        }).catch(() => {});
      }
      pushToast('success', `جابه‌جایی «${team.name}» در فضای ابری ذخیره شد.`);
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در ذخیره جابه‌جایی کانبان'
      );
    }
  };

  const handleKanbanReorder = async (
    team: TeamRecord,
    basis: KanbanBasis,
    columnKey: string,
    direction: 'up' | 'down'
  ) => {
    try {
      const user = assertCanEdit();
      const getCol = (t: TeamRecord) =>
        basis === 'stage' ? t.stage : basis === 'pillar' ? t.pillar : t.source;

      const colTeams = teams
        .filter((t) => getCol(t) === columnKey)
        .sort((a, b) => a.priorityOrder - b.priorityOrder);

      const idx = colTeams.findIndex((t) => t.id === team.id);
      if (idx === -1) return;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= colTeams.length) return;

      const reordered = [...colTeams];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(swapIdx, 0, moved);

      await Promise.all(
        reordered.map((t, i) => upsertTeamInFirestore(user, { ...t, priorityOrder: i }))
      );
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در تغییر اولویت کارت'
      );
    }
  };

  const handleSaveFullProfile = async (updatedTeam: TeamRecord) => {
    const user = assertCanEdit();
    await upsertTeamInFirestore(user, updatedTeam, {
      isTeamFounder: accessState.isTeamScoped,
    });
    if (backupSheetConfig?.mirrorLegacyGasEnabled && scriptUrl) {
      void saveFullTeamProfile(scriptUrl, updatedTeam).catch(() => {});
    }
    pushToast('success', `اطلاعات تیم «${updatedTeam.name}» با موفقیت در کلود ذخیره شد.`);
  };

  const handleSaveContractAndKpis = async (
    teamId: string,
    _teamName: string,
    contract: ContractAnalysis
  ) => {
    try {
      const user = assertCanEdit();
      if (accessState.isTeamScoped) {
        throw new Error('ویرایش مفاد قرارداد صرفاً توسط تیم سرمایه‌گذاری باسلام انجام می‌شود.');
      }
      const existing = teams.find((t) => t.id === teamId);
      if (!existing) throw new Error('تیم یافت نشد.');
      await upsertTeamInFirestore(user, { ...existing, contract });
      if (backupSheetConfig?.mirrorLegacyGasEnabled && scriptUrl) {
        void saveTeamContractAndKpis(scriptUrl, {
          teamId: existing.id,
          teamName: existing.name,
          contract,
        }).catch(() => {});
      }
      pushToast('success', 'قرارداد، تعهدات و KPIها در کلود ذخیره شد.');
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در ذخیره قرارداد و KPIها'
      );
      throw err;
    }
  };

  const handleAutoPersistAiAnalysis = async (updatedTeam: TeamRecord) => {
    try {
      const user = assertCanEdit();
      if (accessState.isTeamScoped) {
        throw new Error('ویرایش مفاد قرارداد صرفاً توسط تیم سرمایه‌گذاری باسلام انجام می‌شود.');
      }
      await upsertTeamInFirestore(user, updatedTeam);
      if (backupSheetConfig?.mirrorLegacyGasEnabled && scriptUrl) {
        void saveTeamContractAndKpis(scriptUrl, {
          teamId: updatedTeam.id,
          teamName: updatedTeam.name,
          contract: updatedTeam.contract,
        }).catch(() => {});
      }
      pushToast(
        'success',
        `تحلیل قرارداد و جدول سهام «${updatedTeam.name}» در کلود ذخیره شد.`
      );
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در ذخیره خودکار تحلیل قرارداد'
      );
    }
  };

  const handleSaveStatusNote = async (updatedTeam: TeamRecord) => {
    try {
      const user = assertCanEdit();
      await upsertTeamInFirestore(user, updatedTeam, {
        isTeamFounder: accessState.isTeamScoped,
      });
      pushToast('success', `یادداشت وضعیت «${updatedTeam.name}» در کلود ذخیره شد.`);
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در ذخیره یادداشت وضعیت تیم'
      );
      throw err;
    }
  };

  const persistTeamTasksState = async (
    updatedTeam: TeamRecord,
    successToastText?: string
  ) => {
    try {
      const user = assertCanEdit();
      await upsertTeamInFirestore(user, updatedTeam, {
        isTeamFounder: accessState.isTeamScoped,
      });
      if (successToastText) {
        pushToast('success', successToastText);
      }
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در ذخیره‌سازی تسک و یادداشت تیم'
      );
      throw err;
    }
  };

  const handleAddTask = async (payload: {
    teamId: string;
    title: string;
    description?: string;
    priority: TaskPriority;
    startDate?: string;
    dueDate?: string;
    assignees?: string[];
    targetSection: TaskTargetNoteSection;
  }) => {
    const team = teamsRef.current.find((t) => t.id === payload.teamId);
    if (!team) throw new Error('تیم انتخاب‌شده یافت نشد.');

    const noteTasks = resolveEffectiveNoteTasks(team);
    const linkedTrackers = (team.tasks ?? []).filter(
      (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
    );
    const nowIso = new Date().toISOString();

    const created: TeamTaskItem = {
      id: generateId('task'),
      title: payload.title.trim(),
      ...(payload.description?.trim() ? { description: payload.description.trim() } : {}),
      status: 'PENDING',
      priority: payload.priority,
      ...(payload.startDate?.trim() ? { startDate: payload.startDate.trim() } : {}),
      ...(payload.dueDate?.trim() ? { dueDate: payload.dueDate.trim() } : {}),
      ...(payload.assignees?.length ? { assignees: payload.assignees } : {}),
      targetSection: payload.targetSection,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const updatedTasks = [created, ...noteTasks, ...linkedTrackers];
    const teamMomentsCount = moments.filter((m) =>
      doesMomentBelongToTeam(m, team)
    ).length;
    const nextNote = syncStatusNoteFromTasks(
      team.statusNote,
      updatedTasks,
      teamMomentsCount
    );

    await persistTeamTasksState(
      {
        ...team,
        tasks: updatedTasks,
        statusNote: nextNote,
      },
      `تسک جدید برای «${team.name}» ثبت و در یادداشت تیم درج شد.`
    );
  };

  const handleImportAiTasks = async (
    teamId: string,
    imported: Array<{
      title: string;
      description: string;
      priority: TaskPriority;
      dueDate?: string;
      assignees: string[];
      targetSection: TaskTargetNoteSection;
    }>
  ) => {
    const team = teamsRef.current.find((t) => t.id === teamId);
    if (!team) throw new Error('تیم موردنظر یافت نشد.');

    const noteTasks = resolveEffectiveNoteTasks(team);
    const linkedTrackers = (team.tasks ?? []).filter(
      (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
    );
    const nowIso = new Date().toISOString();

    const createdItems: TeamTaskItem[] = imported.map((t) => ({
      id: generateId('aitask'),
      title: t.title.trim(),
      ...(t.description.trim() ? { description: t.description.trim() } : {}),
      status: 'PENDING',
      priority: t.priority,
      ...(t.dueDate?.trim() ? { dueDate: t.dueDate.trim() } : {}),
      ...(t.assignees.length > 0 ? { assignees: t.assignees } : {}),
      targetSection: t.targetSection,
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    const updatedTasks = [...createdItems, ...noteTasks, ...linkedTrackers];
    const teamMomentsCount = moments.filter((m) =>
      doesMomentBelongToTeam(m, team)
    ).length;
    const nextNote = syncStatusNoteFromTasks(
      team.statusNote,
      updatedTasks,
      teamMomentsCount
    );

    await persistTeamTasksState(
      {
        ...team,
        tasks: updatedTasks,
        statusNote: nextNote,
      },
      `${formatNumber(createdItems.length, 0)} تسک هوشمند برای «${team.name}» ثبت و به یادداشت تیم اضافه شد.`
    );
  };

  const handleUpdateTask = async (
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
  ) => {
    const team = teamsRef.current.find((t) => t.id === task.teamId);
    if (!team) return;

    const nowIso = new Date().toISOString();

    if (task.source === 'sticky_followup' || task.source === 'sticky_team') {
      const noteTasks = resolveEffectiveNoteTasks(team);
      const linkedTrackers = (team.tasks ?? []).filter(
        (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
      );

      const updatedNoteTasks: TeamTaskItem[] = noteTasks.map((item) => {
        if (item.id !== task.entityId) return item;
        const nextDue =
          patch.dueDate !== undefined ? patch.dueDate.trim() : item.dueDate;
        const nextStart =
          patch.startDate !== undefined ? patch.startDate.trim() : item.startDate;
        const nextDesc =
          patch.description !== undefined ? patch.description.trim() : item.description;
        const nextAssignees =
          patch.assignees !== undefined ? patch.assignees : item.assignees;
        const nextReports =
          patch.reports !== undefined ? patch.reports : item.reports;

        return {
          ...item,
          title: patch.title !== undefined ? patch.title : item.title,
          ...(nextDesc ? { description: nextDesc } : { description: undefined }),
          status: patch.status !== undefined ? patch.status : item.status,
          priority: patch.priority !== undefined ? patch.priority : item.priority,
          targetSection:
            patch.targetSection !== undefined
              ? patch.targetSection
              : item.targetSection,
          ...(nextStart ? { startDate: nextStart } : { startDate: undefined }),
          ...(nextDue ? { dueDate: nextDue } : { dueDate: undefined }),
          ...(nextAssignees && nextAssignees.length > 0
            ? { assignees: nextAssignees }
            : { assignees: undefined }),
          ...(nextReports && nextReports.length > 0
            ? { reports: nextReports }
            : { reports: undefined }),
          updatedAt: nowIso,
        };
      });

      const updatedTasks = [...updatedNoteTasks, ...linkedTrackers];
      const teamMomentsCount = moments.filter((m) =>
        doesMomentBelongToTeam(m, team)
      ).length;
      const nextNote = syncStatusNoteFromTasks(
        team.statusNote,
        updatedTasks,
        teamMomentsCount
      );

      await persistTeamTasksState({
        ...team,
        tasks: updatedTasks,
        statusNote: nextNote,
      });
      return;
    }

    if (
      task.source === 'contract_partner' ||
      task.source === 'contract_basalam' ||
      task.source === 'contract_kpi'
    ) {
      let nextContract: ContractAnalysis = team.contract;
      let contractChanged = false;

      if (patch.status !== undefined) {
        if (accessState.isTeamScoped) {
          pushToast(
            'error',
            'تغییر وضعیت تعهدات قراردادی صرفاً توسط تیم سرمایه‌گذاری باسلام انجام می‌شود.'
          );
          return;
        }
        contractChanged = true;
        if (task.source === 'contract_partner' || task.source === 'contract_basalam') {
          const nextOblStatus: ObligationStatus =
            patch.status === 'DONE'
              ? 'DONE'
              : patch.status === 'IN_PROGRESS'
              ? 'IN_PROGRESS'
              : 'PENDING';
          nextContract = {
            ...team.contract,
            partnerObligations:
              task.source === 'contract_partner'
                ? team.contract.partnerObligations.map((ob) =>
                    ob.id === task.entityId ? { ...ob, status: nextOblStatus } : ob
                  )
                : team.contract.partnerObligations,
            basalamObligations:
              task.source === 'contract_basalam'
                ? team.contract.basalamObligations.map((ob) =>
                    ob.id === task.entityId ? { ...ob, status: nextOblStatus } : ob
                  )
                : team.contract.basalamObligations,
          };
        } else if (task.source === 'contract_kpi') {
          const nextKpiStatus: BasalamDeliveredStatus =
            patch.status === 'DONE'
              ? 'PAID'
              : patch.status === 'IN_PROGRESS'
              ? 'PARTIAL'
              : 'UNPAID';
          nextContract = {
            ...team.contract,
            kpis: team.contract.kpis.map((k) =>
              k.id === task.entityId
                ? { ...k, basalamDeliveredStatus: nextKpiStatus }
                : k
            ),
          };
        }
      }

      const entityKey = task.linkedEntityKey;
      let nextTasks = team.tasks;

      if (
        entityKey &&
        (patch.title !== undefined ||
          patch.description !== undefined ||
          patch.priority !== undefined ||
          patch.startDate !== undefined ||
          patch.dueDate !== undefined ||
          patch.assignees !== undefined ||
          patch.reports !== undefined)
      ) {
        const noteTasks = resolveEffectiveNoteTasks(team);
        const existingLinked = (team.tasks ?? []).filter(
          (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
        );
        const idx = existingLinked.findIndex((t) => t.linkedEntityKey === entityKey);
        const prevTracker = idx >= 0 ? existingLinked[idx] : undefined;

        const nextStart =
          patch.startDate !== undefined
            ? patch.startDate.trim()
            : prevTracker?.startDate ?? task.startDate;
        const nextDue =
          patch.dueDate !== undefined
            ? patch.dueDate.trim()
            : prevTracker?.dueDate ?? task.dueDate;
        const nextDesc =
          patch.description !== undefined
            ? patch.description.trim()
            : prevTracker?.description ?? task.description;
        const nextAssignees =
          patch.assignees !== undefined
            ? patch.assignees
            : prevTracker?.assignees ?? task.assignees;
        const nextReports =
          patch.reports !== undefined
            ? patch.reports
            : prevTracker?.reports ?? task.reports;

        const trackerItem: TeamTaskItem = {
          id: prevTracker?.id ?? generateId('enttask'),
          title: patch.title !== undefined ? patch.title : prevTracker?.title ?? task.title,
          ...(nextDesc ? { description: nextDesc } : {}),
          status: patch.status ?? task.status,
          priority: patch.priority ?? prevTracker?.priority ?? task.priority,
          ...(nextStart ? { startDate: nextStart } : {}),
          ...(nextDue ? { dueDate: nextDue } : {}),
          ...(nextAssignees && nextAssignees.length > 0
            ? { assignees: nextAssignees }
            : {}),
          ...(nextReports && nextReports.length > 0 ? { reports: nextReports } : {}),
          targetSection: 'followUpAction',
          linkedEntityKey: entityKey,
          createdAt: prevTracker?.createdAt ?? nowIso,
          updatedAt: nowIso,
        };

        const updatedLinked = [...existingLinked];
        if (idx >= 0) {
          updatedLinked[idx] = trackerItem;
        } else {
          updatedLinked.push(trackerItem);
        }
        nextTasks = [...noteTasks, ...updatedLinked];
      }

      await persistTeamTasksState({
        ...team,
        contract: nextContract,
        ...(nextTasks ? { tasks: nextTasks } : {}),
      });

      if (contractChanged) {
        // Cloud update already persisted nextContract above
      }
      return;
    }

    if (task.source === 'moment_nextstep') {
      const noteTasks = resolveEffectiveNoteTasks(team);
      const existingLinked = (team.tasks ?? []).filter(
        (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
      );
      const idx = existingLinked.findIndex((t) => t.linkedMomentId === task.entityId);
      const prevTracker = idx >= 0 ? existingLinked[idx] : undefined;

      const nextStart =
        patch.startDate !== undefined
          ? patch.startDate.trim()
          : prevTracker?.startDate ?? task.startDate;
      const nextDue =
        patch.dueDate !== undefined
          ? patch.dueDate.trim()
          : prevTracker?.dueDate ?? task.dueDate;
      const nextDesc =
        patch.description !== undefined
          ? patch.description.trim()
          : prevTracker?.description ?? task.description;
      const nextAssignees =
        patch.assignees !== undefined
          ? patch.assignees
          : prevTracker?.assignees ?? task.assignees;
      const nextReports =
        patch.reports !== undefined
          ? patch.reports
          : prevTracker?.reports ?? task.reports;

      const nextItem: TeamTaskItem = {
        id: prevTracker?.id ?? generateId('momtask'),
        title: patch.title !== undefined ? patch.title : prevTracker?.title ?? task.title,
        ...(nextDesc ? { description: nextDesc } : {}),
        status: patch.status ?? task.status,
        priority: patch.priority ?? prevTracker?.priority ?? task.priority,
        ...(nextStart ? { startDate: nextStart } : {}),
        ...(nextDue ? { dueDate: nextDue } : {}),
        ...(nextAssignees && nextAssignees.length > 0
          ? { assignees: nextAssignees }
          : {}),
        ...(nextReports && nextReports.length > 0 ? { reports: nextReports } : {}),
        targetSection: 'followUpAction',
        linkedMomentId: task.entityId,
        ...(task.sourceMomentId ? { sourceMomentId: task.sourceMomentId } : {}),
        createdAt: prevTracker?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      const updatedLinked = [...existingLinked];
      if (idx >= 0) {
        updatedLinked[idx] = nextItem;
      } else {
        updatedLinked.push(nextItem);
      }

      await persistTeamTasksState({
        ...team,
        tasks: [...noteTasks, ...updatedLinked],
      });
    }
  };

  const handleDeleteTask = async (task: UnifiedTaskItem) => {
    const team = teamsRef.current.find((t) => t.id === task.teamId);
    if (!team) return;

    const noteTasks = resolveEffectiveNoteTasks(team).filter(
      (item) => item.id !== task.entityId
    );
    const linkedTrackers = (team.tasks ?? []).filter(
      (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
    );
    const updatedTasks = [...noteTasks, ...linkedTrackers];
    const teamMomentsCount = moments.filter((m) =>
      doesMomentBelongToTeam(m, team)
    ).length;
    const nextNote = syncStatusNoteFromTasks(
      team.statusNote,
      updatedTasks,
      teamMomentsCount
    );

    await persistTeamTasksState(
      {
        ...team,
        tasks: updatedTasks,
        statusNote: nextNote,
      },
      `تسک از تسک‌منیجر و یادداشت تیم «${team.name}» حذف شد.`
    );
  };

  const handleAddMoment = async (payload: {
    teamId: string;
    teamName: string;
    date: string;
    type: string;
    author: string;
    summary: string;
    nextSteps: string;
  }) => {
    try {
      const user = assertCanEdit();
      const created: MomentRecord = {
        id: generateId('moment'),
        ...payload,
      };
      const parentTeam = teams.find(
        (t) =>
          t.id === payload.teamId ||
          getCanonicalTeamDocId(t) === payload.teamId ||
          (t.name && payload.teamName && t.name.trim() === payload.teamName.trim())
      );
      await createMomentInFirestore(user, created, parentTeam, {
        isTeamFounder: accessState.isTeamScoped,
      });
      if (backupSheetConfig?.mirrorLegacyGasEnabled && scriptUrl) {
        void addNewMoment(scriptUrl, created).catch(() => {});
      }
      pushToast('success', 'گزارش جدید در فضای ابری ثبت شد.');
    } catch (err: unknown) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'خطا در ثبت گزارش'
      );
      throw err;
    }
  };

  const openTeamProfile = useCallback(
    (teamId: string, subPage: TeamSubPage = 'overview') => {
      setSelectedTeamSubPage(subPage);
      setSelectedTeamId(teamId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleCommitMeetingIngest = async (
    payload: MeetingCommitPayload
  ): Promise<MeetingCommitResult> => {
    const user = assertCanEdit();
    const workingTeams = [...teamsRef.current];
    const newlyCreatedByKey = new Map<string, TeamRecord>();

    const ensureTeamRecord = async (
      rawTeamId: string,
      createNewTeamName?: string
    ): Promise<TeamRecord | null> => {
      if (rawTeamId && rawTeamId !== '__CREATE_NEW_TEAM__') {
        const direct = workingTeams.find((t) => t.id === rawTeamId);
        if (direct) return direct;
      }

      const cleanName = createNewTeamName?.trim();
      if (!cleanName) return null;

      const normalized = normalizeTeamMatchKey(cleanName);
      const existingByName = workingTeams.find(
        (t) => normalizeTeamMatchKey(t.name) === normalized
      );
      if (existingByName) return existingByName;

      if (accessState.isTeamScoped) {
        return workingTeams[0] ?? null;
      }

      if (newlyCreatedByKey.has(normalized)) {
        return newlyCreatedByKey.get(normalized)!;
      }

      const newTeam: TeamRecord = {
        id: generateId('team'),
        name: cleanName,
        stage: 'Watch list',
        pillar: 'عمومی',
        source: '۱۰۰ سلام',
        injectionType: 'Cash',
        isStarred: false,
        logoUrl: '',
        driveUrl: '',
        investmentAmount: 0,
        estimatedValuation: 0,
        registeredCapital: 0,
        revenueShare: '۰٪',
        gmv: 0,
        priorityOrder: 0,
        capTable: createDefaultCapTable(),
        contract: {
          contractUrl: '',
          summary: '',
          keyHighlights: [],
          basalamObligations: [],
          partnerObligations: [],
          kpis: [],
        },
      };

      await upsertTeamInFirestore(user, newTeam);
      workingTeams.unshift(newTeam);
      teamsRef.current = workingTeams;
      newlyCreatedByKey.set(normalized, newTeam);
      return newTeam;
    };

    const affectedMap = new Map<string, { id: string; name: string }>();
    const createdMoments: MomentRecord[] = [];
    let savedReportsCount = 0;

    // 1. Save Reports (moments) atomically to Firestore
    for (const r of payload.reports) {
      const team = await ensureTeamRecord(r.teamId, r.createNewTeamName);
      if (!team) continue;

      affectedMap.set(team.id, { id: team.id, name: team.name });

      const momentPayload = {
        teamId: team.id,
        teamName: team.name,
        date: r.date.trim() || new Date().toLocaleDateString('fa-IR'),
        type: r.type.trim() || 'جلسه پورتفو / تیمی',
        author: r.author.trim() || 'AI صورت‌جلسه',
        summary: r.summary.trim(),
        nextSteps: '',
      };

      const created: MomentRecord = {
        id: generateId('moment'),
        ...momentPayload,
      };

      await createMomentInFirestore(user, created, team, {
        isTeamFounder: accessState.isTeamScoped,
      });
      createdMoments.push(created);
      savedReportsCount++;
    }

    // 2. Group Tasks by target team and batch-persist once per team
    const tasksByTeamId = new Map<
      string,
      Array<MeetingCommitPayload['tasks'][number]>
    >();
    for (const t of payload.tasks) {
      const team = await ensureTeamRecord(t.teamId, t.createNewTeamName);
      if (!team) continue;

      affectedMap.set(team.id, { id: team.id, name: team.name });
      const list = tasksByTeamId.get(team.id) ?? [];
      list.push(t);
      tasksByTeamId.set(team.id, list);
    }

    let savedTasksCount = 0;
    const nowIso = new Date().toISOString();

    for (const [teamId, teamTaskDrafts] of tasksByTeamId.entries()) {
      const latestTeam = teamsRef.current.find((t) => t.id === teamId);
      if (!latestTeam) continue;

      const noteTasks = resolveEffectiveNoteTasks(latestTeam);
      const linkedTrackers = (latestTeam.tasks ?? []).filter(
        (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
      );

      const newItems: TeamTaskItem[] = teamTaskDrafts.map((draft) => ({
        id: generateId('meettask'),
        title: draft.title.trim(),
        ...(draft.description.trim()
          ? { description: draft.description.trim() }
          : {}),
        status: 'PENDING',
        priority: draft.priority,
        ...(draft.dueDate.trim() ? { dueDate: draft.dueDate.trim() } : {}),
        ...(draft.assignees.length > 0 ? { assignees: draft.assignees } : {}),
        targetSection: draft.targetSection,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      const updatedTasks = [...newItems, ...noteTasks, ...linkedTrackers];
      const teamMomentsCount = [...createdMoments, ...moments].filter((m) =>
        doesMomentBelongToTeam(m, latestTeam)
      ).length;
      const nextNote = syncStatusNoteFromTasks(
        latestTeam.statusNote,
        updatedTasks,
        teamMomentsCount
      );

      await persistTeamTasksState({
        ...latestTeam,
        tasks: updatedTasks,
        statusNote: nextNote,
      });

      savedTasksCount += newItems.length;
    }

    const summaryParts: string[] = [];
    if (savedReportsCount > 0) {
      summaryParts.push(`${formatNumber(savedReportsCount, 0)} گزارش`);
    }
    if (savedTasksCount > 0) {
      summaryParts.push(`${formatNumber(savedTasksCount, 0)} تسک`);
    }
    if (summaryParts.length > 0) {
      pushToast(
        'success',
        `${summaryParts.join(' و ')} با موفقیت در ${formatNumber(
          affectedMap.size,
          0
        )} تیم ثبت شد.`
      );
    }

    return {
      savedReportsCount,
      savedTasksCount,
      affectedTeams: Array.from(affectedMap.values()),
    };
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 flex flex-col">
      <HeaderAndPriorityBar
        activeMacroTab={activeMacroTab}
        selectedTeam={selectedTeam}
        starredTeams={starredTeams}
        isLoading={isLoading}
        cloudUser={cloudUser}
        isAuthReady={isAuthReady}
        isTeamPortalMode={accessState.isTeamScoped}
        portalTeams={teams}
        isAutoBackupActive={Boolean(
          backupSheetConfig?.autoBackupEnabled &&
            backupSheetConfig?.spreadsheetId &&
            hasSheetsToken
        )}
        isBackingUpSheet={isBackingUpSheet}
        onSelectMacroTab={(tab) => {
          if (accessState.isTeamScoped) return;
          setReturnToWeeklyContext(null);
          setSelectedTeamId(null);
          setActiveMacroTab(tab);
        }}
        onGoHome={() => {
          if (accessState.isTeamScoped) return;
          setReturnToWeeklyContext(null);
          setSelectedTeamId(null);
        }}
        onSelectTeam={(teamId) => {
          setReturnToWeeklyContext(null);
          openTeamProfile(teamId, 'overview');
        }}
        onRefresh={() => {
          if (cloudUser) {
            void refreshWorkspaceAccess(cloudUser);
            pushToast('success', 'ارتباط بلادرنگ با حافظه ابری برقرار است.');
          }
        }}
        onOpenScriptSettings={() => {
          setPreselectedTeamIdForAccess(null);
          setCloudModalInitialTab('access');
          setIsScriptModalOpen(true);
        }}
        onOpenBackupSettings={() => {
          setPreselectedTeamIdForAccess(null);
          setCloudModalInitialTab('migration');
          setIsScriptModalOpen(true);
        }}
        onSignIn={handleGoogleSignIn}
        onSignOut={handleGoogleSignOut}
      />

      {/* Cloud Status Strip (Viewer notice or Cloud error) */}
      <div className="no-print">
        {isAuthReady && cloudUser && accessState.isAuthorized && isReadOnlyUser && (
          <div className="bg-amber-50/90 border-b border-amber-200 px-4 sm:px-6 py-2">
            <div className="max-w-[1440px] mx-auto text-xs text-amber-950 font-medium">
              {accessState.role === 'team_viewer' ? (
                <>
                  حساب شما در نقش <strong>مشاهده‌گر اختصاصی تیم</strong> متصل است (مشاهده زنده وضعیت و گزارش‌های تیم شما بدون دسترسی ویرایش).
                </>
              ) : (
                <>
                  حساب شما در نقش <strong>مشاهده‌گر (Viewer)</strong> به پرتفوی متصل است (نمایش زنده تمام اطلاعات بدون دسترسی ویرایش).
                </>
              )}
            </div>
          </div>
        )}

        {cloudError && (
          <div className="bg-red-50 border-b border-red-200 px-4 sm:px-6 py-2">
            <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3 text-xs text-red-800">
              <span>خطا در اتصال به حافظه ابری Firestore: {cloudError}</span>
              <button
                type="button"
                onClick={() => setCloudError(null)}
                className="p-1 hover:bg-red-100 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <main className="flex-1">
        {!isAuthReady || (cloudUser && isCheckingAccess) ? (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-24 flex flex-col items-center justify-center gap-3 text-slate-600">
            <Loader2 className="w-7 h-7 animate-spin text-orange-600" />
            <p className="text-sm font-bold">در حال اتصال امن به فضای ابری ۱۰۰ سلام...</p>
          </div>
        ) : !cloudUser ? (
          <div className="max-w-xl mx-auto px-4 sm:px-6 py-20">
            <div className="exec-card rounded-3xl p-8 text-center space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-slate-900 text-orange-400 flex items-center justify-center mx-auto">
                <Layers className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h1 className="text-xl font-extrabold text-slate-900">
                  ورود به سامانه ابری پرتفوی و پنل تیم‌های ۱۰۰ سلام
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 leading-6">
                  همکاران باسلام و اعضای تیم‌های استارتاپی: با ایمیل گوگل مجاز خود وارد شوید تا مستقیماً به داشبورد اختصاصی خود (تکمیل P&L، وضعیت مالی، تسک‌ها و گزارش‌ها) دسترسی داشته باشید.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-2xl shadow-sm transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                ورود با حساب گوگل
              </button>
            </div>
          </div>
        ) : !accessState.isAuthorized ? (
          <div className="max-w-xl mx-auto px-4 sm:px-6 py-20">
            <div className="exec-card rounded-3xl p-8 text-center space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h1 className="text-lg font-extrabold text-slate-900">
                  در انتظار تایید دسترسی
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 leading-6">
                  حساب گوگل شما (<span className="font-mono-ltr font-bold">{cloudUser.email}</span>) هنوز به لیست همکاران یا اعضای مجاز تیم‌ها اضافه نشده است. لطفاً ایمیل خود را به مدیر سیستم (<span className="font-mono-ltr font-bold">{ADMIN_BOOTSTRAP_EMAIL}</span>) بدهید تا دسترسی داشبورد تیم شما را فعال کند.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void refreshWorkspaceAccess(cloudUser)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  بررسی مجدد دسترسی
                </button>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  خروج و تغییر حساب
                </button>
              </div>
            </div>
          </div>
        ) : selectedTeam ? (
          <TeamProfileView
            team={selectedTeam}
            allTeams={teams}
            moments={moments}
            knownPeople={knownPeople}
            scriptUrl={scriptUrl}
            initialSubPage={selectedTeamSubPage}
            isTeamPortalMode={accessState.isTeamScoped}
            isReadOnly={isReadOnlyUser}
            isAdmin={accessState.isAdmin}
            onOpenTeamAccessModal={(teamId) => {
              setPreselectedTeamIdForAccess(teamId);
              setIsScriptModalOpen(true);
            }}
            backLabel={
              returnToWeeklyContext ? 'بازگشت به اسلاید جلسه پرتفو' : undefined
            }
            onBack={() => {
              if (!accessState.isTeamScoped) {
                setSelectedTeamId(null);
                if (returnToWeeklyContext) {
                  setPendingWeeklySelection(returnToWeeklyContext);
                  setReturnToWeeklyContext(null);
                  setActiveMacroTab('weekly');
                }
              }
            }}
            onToggleStar={handleToggleStar}
            onSaveFullProfile={handleSaveFullProfile}
            onSaveContractAndKpis={handleSaveContractAndKpis}
            onAutoPersistAiAnalysis={handleAutoPersistAiAnalysis}
            onSaveStatusNote={handleSaveStatusNote}
            onAddTask={handleAddTask}
            onUpdateTask={handleUpdateTask}
            onDeleteTask={handleDeleteTask}
            onAddMoment={handleAddMoment}
            onCommitMeetingIngest={handleCommitMeetingIngest}
            onOpenTeamProfile={(id, sub) => openTeamProfile(id, sub ?? 'overview')}
            onOpenTaskManager={() => {
              if (accessState.isTeamScoped) {
                setSelectedTeamSubPage('tasks');
                return;
              }
              setSelectedTeamId(null);
              setActiveMacroTab('tasks');
            }}
            onOpenMeetingsIngest={() => {
              if (accessState.isTeamScoped) {
                setSelectedTeamSubPage('reports');
                return;
              }
              setSelectedTeamId(null);
              setActiveMacroTab('meetings');
            }}
          />
        ) : accessState.isTeamScoped ? (
          !isCloudTeamsLoaded ? (
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-24 flex flex-col items-center justify-center gap-3 text-slate-600">
              <Loader2 className="w-7 h-7 animate-spin text-orange-600" />
              <p className="text-sm font-bold">در حال بارگذاری داشبورد اختصاصی تیم شما...</p>
            </div>
          ) : (
            <div className="max-w-xl mx-auto px-4 sm:px-6 py-20">
              <div className="exec-card rounded-3xl p-8 text-center space-y-5">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                  <ShieldAlert className="w-7 h-7" />
                </div>
                <div className="space-y-2">
                  <h1 className="text-lg font-extrabold text-slate-900">
                    تیم اختصاصی شما هنوز متصل نشده است
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 leading-6">
                    دسترسی شما ثبت شده اما پرونده تیم مرتبط با حساب (<span className="font-mono-ltr font-bold">{cloudUser.email}</span>) در فضای ابری پیدا نشد. لطفاً با مدیر پرتفوی (<span className="font-mono-ltr font-bold">{ADMIN_BOOTSTRAP_EMAIL}</span>) هماهنگ کنید تا نام تیم شما را در پنل دسترسی بررسی کند.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void refreshWorkspaceAccess(cloudUser)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    تلاش مجدد
                  </button>
                  <button
                    type="button"
                    onClick={handleGoogleSignOut}
                    className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                  >
                    خروج از حساب
                  </button>
                </div>
              </div>
            </div>
          )
        ) : (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
            {/* Focused Page Header Bar */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-500 mb-1 tabular-nums">
                  <span>پرتفوی فعال: {formatNumber(teams.length, 0)} تیم</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>
                    مجموع سرمایه پرتفوی: {formatCurrencyMillion(totalPortfolioCapital)} میلیون تومان
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                  {activeMacroTab === 'portfolio'
                    ? 'داشبورد پرتفوی باسلام و ۱۰۰ سلام'
                    : activeMacroTab === 'weekly'
                    ? 'جلسه هفتگی پرتفو و تک‌اسلایدهای هوشمند'
                    : activeMacroTab === 'teams'
                    ? 'تیم‌ها و برد پرتفوی'
                    : activeMacroTab === 'overview'
                    ? 'نمای کلی و آمار اکوسیستم'
                    : activeMacroTab === 'tasks'
                    ? 'تسک‌منیجر و پیگیری روزانه'
                    : 'ورود هوشمند صورت‌جلسات و لینک جلسات (AI)'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  {activeMacroTab === 'portfolio'
                    ? 'نمای مدیریتی منحصراً برای تیم‌های مرحله «۴- Portfolio»: ارزش‌گذاری، سرمایه نقدی و غیرنقدی، شاخص باند فرود (Runway)، نرخ رشد و قیف سرمایه‌گذاری'
                    : activeMacroTab === 'weekly'
                    ? 'انتخاب تیم‌های ارائه هر هفته، آرشیو ابری جلسات و ساخت تک‌اسلاید داینامیک با هوش مصنوعی بر اساس متن هفتگی شما و تاریخچه تیم'
                    : activeMacroTab === 'teams'
                    ? 'نمای خلوت و متمرکز برای مرور تیم‌ها؛ با کلیک روی هر تیم، گزارش‌ها، تسک‌ها، قراردادها و P&L در تب‌های مجزا باز می‌شود.'
                    : activeMacroTab === 'overview'
                    ? 'شاخص‌های کلان مراحل رشد، توزیع سرمایه‌گذاری، نمودارهای تحلیلی و نبض آخرین جلسات ثبت‌شده'
                    : activeMacroTab === 'tasks'
                    ? 'تجمیع خودکار تمام پیگیری‌های روزانه، یادداشت تیم‌ها، مصوبات جلسات و تعهدات قراردادی با همگام‌سازی دوطرفه'
                    : 'لینک Google Docs، فایل صورت‌جلسه یا متن جلسه پورتفو/تیمی را بدهید تا AI گزارش را از تسک جدا کند، تیم را بشناسد و پس از پیش‌نمایش در هر تیم ثبت کند.'}
                </p>
              </div>

              {activeMacroTab === 'portfolio' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveMacroTab('teams')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:border-orange-300 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Kanban className="w-4 h-4 text-orange-600" />
                    برد کل تیم‌ها
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMacroTab('tasks')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    پیگیری تسک‌ها
                  </button>
                </div>
              )}

              {activeMacroTab === 'teams' && (
                <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="جستجوی نام تیم، پیلار یا سورس..."
                      className="w-full pr-10 pl-3.5 py-2.5 text-xs bg-white border border-slate-200/90 rounded-xl shadow-2xs focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-500/15 transition-all"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveMacroTab('meetings')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-slate-800 bg-white hover:bg-orange-50 hover:text-orange-800 border border-slate-200/90 hover:border-orange-200 rounded-xl shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Bot className="w-4 h-4 text-orange-600" />
                    ورود صورت‌جلسه AI
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsAddTeamModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    افزودن تیم جدید
                  </button>
                </div>
              )}

              {activeMacroTab === 'overview' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveMacroTab('teams')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:border-orange-300 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Kanban className="w-4 h-4 text-orange-600" />
                    مشاهده برد تیم‌ها
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMacroTab('meetings')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Bot className="w-4 h-4 text-orange-400" />
                    ثبت صورت‌جلسه با AI
                  </button>
                </div>
              )}
            </div>

            {/* Loading Skeleton */}
            {isLoading && teams.length === 0 ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-64 exec-card rounded-2xl bg-white/80"
                    />
                  ))}
                </div>
              </div>
            ) : (
              <>
                {/* PAGE 0: EXECUTIVE PORTFOLIO DASHBOARD (Strictly active Portfolio stage teams) */}
                {activeMacroTab === 'portfolio' && (
                  <PortfolioDashboardPage
                    allTeams={teams}
                    onOpenTeamProfile={(id, sub) => openTeamProfile(id, sub ?? 'overview')}
                    onOpenTeamsBoard={() => setActiveMacroTab('teams')}
                  />
                )}

                {/* PAGE 1: TEAMS & BOARD (Decluttered — no giant KPIs/charts stacked above) */}
                {activeMacroTab === 'teams' && (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/75 border border-slate-200/80 rounded-2xl">
                        <button
                          type="button"
                          onClick={() => setTeamBrowseSubView('kanban')}
                          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                            teamBrowseSubView === 'kanban'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Kanban className="w-4 h-4 text-orange-600" />
                          برد کانبان
                        </button>

                        <button
                          type="button"
                          onClick={() => setTeamBrowseSubView('matrix')}
                          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                            teamBrowseSubView === 'matrix'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Gem className="w-4 h-4 text-orange-600" />
                          ماتریس سهام
                        </button>

                        <button
                          type="button"
                          onClick={() => setTeamBrowseSubView('table')}
                          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                            teamBrowseSubView === 'table'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Table2 className="w-4 h-4 text-orange-600" />
                          جدول تحلیلی
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {stageFilter && (
                          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-900 text-white rounded-xl text-xs">
                            <span>
                              فیلتر مرحله: <strong>{stageFilter}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setStageFilter(null)}
                              className="text-orange-400 hover:text-orange-300 font-bold cursor-pointer"
                            >
                              حذف فیلتر
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => setActiveMacroTab('overview')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <BarChart3 className="w-3.5 h-3.5 text-orange-600" />
                          مشاهده آمار و نمودارها
                        </button>
                      </div>
                    </div>

                    {teams.length === 0 && !isLoading ? (
                      <div className="exec-card rounded-2xl py-16 px-4 text-center space-y-4">
                        <p className="text-sm font-extrabold text-slate-900">
                          فضای ابری پرتفوی آماده است (هنوز تیمی در Firestore ثبت نشده است)
                        </p>
                        <p className="text-xs text-slate-500 max-w-lg mx-auto leading-6">
                          می‌توانید تیم جدیدی بسازید یا با یک کلیک تمام تیم‌ها و گزارش‌های قبلی خود را از گوگل شیت به دیتابیس ابری منتقل کنید تا از این پس همه چیز با سرعت بالا در کلود ذخیره شود.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2.5">
                          <button
                            type="button"
                            disabled={isImportingFromSheet}
                            onClick={() => handleImportFromSheetToCloud(scriptUrl)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl disabled:opacity-60 cursor-pointer"
                          >
                            {isImportingFromSheet ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <CloudUpload className="w-4 h-4" />
                            )}
                            انتقال یک‌باره داده‌های شیت به کلود
                          </button>

                          <button
                            type="button"
                            onClick={() => setIsAddTeamModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            افزودن اولین تیم
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {teamBrowseSubView === 'kanban' && (
                          <KanbanBoard
                            teams={filteredTeams}
                            customColumnsByBasis={customColumnsByBasis}
                            onAddColumn={(basis, colName) => {
                              setCustomColumnsByBasis((prev) => {
                                const next = {
                                  ...prev,
                                  [basis]: prev[basis].includes(colName)
                                    ? prev[basis]
                                    : [...prev[basis], colName],
                                };
                                if (cloudUser && accessState.role !== 'viewer') {
                                  void saveWorkspaceColumnsInFirestore(cloudUser, next);
                                }
                                return next;
                              });
                            }}
                            onMoveTeam={handleKanbanMove}
                            onReorderTeam={handleKanbanReorder}
                            onToggleStar={handleToggleStar}
                            onOpenTeamProfile={(id) => openTeamProfile(id, 'overview')}
                          />
                        )}

                        {teamBrowseSubView === 'matrix' && (
                          <EquityMatrixView
                            teams={filteredTeams}
                            onOpenTeamProfile={(id) => openTeamProfile(id, 'overview')}
                            onToggleStar={handleToggleStar}
                          />
                        )}

                        {teamBrowseSubView === 'table' && (
                          <AnalyticalTeamsTable
                            teams={filteredTeams}
                            onOpenTeamProfile={(id) => openTeamProfile(id, 'overview')}
                            onToggleStar={handleToggleStar}
                          />
                        )}
                      </>
                    )}
                  </section>
                )}

                {/* PAGE 2: EXECUTIVE OVERVIEW & CHARTS */}
                {activeMacroTab === 'overview' && (
                  <div className="space-y-6">
                    {/* 1. 5 Lifecycle Stage KPI Boxes (clicking filters & opens Teams view) */}
                    <section aria-label="مراحل ۵گانه چرخه عمر">
                      <div className="flex items-center justify-between mb-3">
                        <h2 className="text-sm font-extrabold text-slate-900">
                          توزیع تیم‌ها بر اساس ۵ مرحله چرخه عمر
                        </h2>
                        <span className="text-[11px] text-slate-500">
                          با کلیک روی هر مرحله، برد تیم‌های همان مرحله باز می‌شود
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                        {LIFECYCLE_STAGES.map((stage) => {
                          const stageTeams = teams.filter((t) => t.stage === stage.key);
                          const stageCapital = stageTeams.reduce(
                            (sum, t) => sum + t.investmentAmount,
                            0
                          );
                          const sharePct =
                            teams.length > 0
                              ? Math.round((stageTeams.length / teams.length) * 100)
                              : 0;
                          const isActive = stageFilter === stage.key;

                          return (
                            <button
                              key={stage.key}
                              type="button"
                              onClick={() => {
                                setStageFilter((prev) =>
                                  prev === stage.key ? null : stage.key
                                );
                                setActiveMacroTab('teams');
                              }}
                              className={`group text-right p-4 rounded-2xl border transition-all flex flex-col justify-between cursor-pointer ${
                                isActive
                                  ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                                  : 'exec-card text-slate-900 hover:border-orange-300'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <span
                                    className={`text-xs font-extrabold block ${
                                      isActive ? 'text-orange-400' : 'text-orange-600'
                                    }`}
                                  >
                                    {stage.label}
                                  </span>
                                  <span
                                    className={`text-[11px] block mt-0.5 ${
                                      isActive ? 'text-slate-300' : 'text-slate-500'
                                    }`}
                                  >
                                    {stage.persianTitle}
                                  </span>
                                </div>
                                <span
                                  className={`text-[11px] font-bold tabular-nums ${
                                    isActive ? 'text-slate-400' : 'text-slate-300'
                                  }`}
                                >
                                  ۰{stage.order.toLocaleString('fa-IR')}
                                </span>
                              </div>

                              <div className="mt-4 space-y-2.5">
                                <div className="flex items-baseline justify-between gap-2 tabular-nums">
                                  <span className="text-2xl font-extrabold">
                                    {formatNumber(stageTeams.length, 0)}
                                    <span className="text-xs font-normal mr-1 opacity-75">
                                      تیم
                                    </span>
                                  </span>
                                  <span
                                    className={`text-xs font-semibold ${
                                      isActive ? 'text-slate-300' : 'text-slate-600'
                                    }`}
                                  >
                                    {formatCurrencyMillion(stageCapital)} م.ت
                                  </span>
                                </div>

                                <div
                                  className={`w-full h-1 rounded-full overflow-hidden ${
                                    isActive ? 'bg-slate-800' : 'bg-slate-100'
                                  }`}
                                >
                                  <div
                                    style={{
                                      width: `${Math.max(
                                        sharePct,
                                        stageTeams.length > 0 ? 8 : 0
                                      )}%`,
                                    }}
                                    className={`h-full rounded-full transition-all ${
                                      isActive
                                        ? 'bg-orange-500'
                                        : 'bg-slate-900/75 group-hover:bg-orange-600'
                                    }`}
                                  />
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    {/* 2. Four Analytical Charts in One Row */}
                    <MacroChartsRow teams={filteredTeams} />

                    {/* 3. Recent Session Reports Pulse across Portfolio */}
                    <section className="exec-card rounded-2xl p-5 sm:p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-xl bg-slate-900 text-orange-400 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </span>
                          <div>
                            <h2 className="text-sm font-extrabold text-slate-900">
                              نبض تازه‌ترین گزارش‌های جلسات پرتفو
                            </h2>
                            <p className="text-[11px] text-slate-500">
                              کلیک روی هر مورد مستقیماً صفحه گزارش‌های همان تیم را باز می‌کند
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setActiveMacroTab('meetings')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Bot className="w-3.5 h-3.5" />
                          افزودن از لینک صورت‌جلسه
                        </button>
                      </div>

                      {moments.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-500 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                          هنوز گزارشی در پرتفو ثبت نشده است.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                          {moments.slice(0, 6).map((m) => {
                            const matchedTeam = teams.find((t) =>
                              doesMomentBelongToTeam(m, t)
                            );
                            return (
                              <button
                                key={m.id}
                                type="button"
                                disabled={!matchedTeam}
                                onClick={() =>
                                  matchedTeam &&
                                  openTeamProfile(matchedTeam.id, 'reports')
                                }
                                className="text-right p-4 bg-slate-50/75 hover:bg-white border border-slate-200/80 hover:border-orange-300 rounded-xl transition-all flex flex-col justify-between gap-3 disabled:opacity-60 cursor-pointer"
                              >
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <div className="flex items-center gap-1.5 font-extrabold text-slate-900">
                                      {matchedTeam && (
                                        <TeamLogo
                                          logoUrl={matchedTeam.logoUrl}
                                          name={matchedTeam.name}
                                          size="sm"
                                        />
                                      )}
                                      <span>{matchedTeam?.name || m.teamName || 'تیم'}</span>
                                    </div>
                                    <span className="text-slate-500 inline-flex items-center gap-1 tabular-nums">
                                      <Calendar className="w-3 h-3" />
                                      {m.jalaliDate || m.date || '—'}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-700 leading-6 line-clamp-3">
                                    {m.summary}
                                  </p>
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-200/60">
                                  <span>{m.type || 'گزارش'}</span>
                                  <span className="inline-flex items-center gap-1 text-orange-700 font-bold">
                                    صفحه گزارش‌های تیم
                                    <ArrowUpLeft className="w-3 h-3" />
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {/* PAGE 3: GLOBAL TASK MANAGER */}
                {activeMacroTab === 'tasks' && (
                  <TaskManagerView
                    teams={teams}
                    moments={moments}
                    onOpenTeamProfile={(id) => openTeamProfile(id, 'tasks')}
                    onOpenMeetingIngest={() => setActiveMacroTab('meetings')}
                    onAddTask={handleAddTask}
                    onImportAiTasks={handleImportAiTasks}
                    onUpdateTask={handleUpdateTask}
                    onDeleteTask={handleDeleteTask}
                  />
                )}

                {/* PAGE 4: AI MEETING MINUTES READER & ROUTER */}
                {activeMacroTab === 'meetings' && (
                  <MeetingMinutesIngestPanel
                    teams={teams}
                    knownPeople={knownPeople}
                    onCommitIngest={handleCommitMeetingIngest}
                    onOpenTeamProfile={(id, sub) =>
                      openTeamProfile(id, sub ?? 'reports')
                    }
                    onOpenTaskManager={() => setActiveMacroTab('tasks')}
                  />
                )}

                {/* PAGE 5: WEEKLY PORTFOLIO PRESENTATION DECK & AI DYNAMIC SINGLE SLIDES */}
                {activeMacroTab === 'weekly' && (
                  <WeeklyPortfolioReviewPage
                    teams={teams}
                    moments={moments}
                    sessions={weeklySessions}
                    isReadOnly={isReadOnlyUser}
                    initialReviewId={pendingWeeklySelection?.reviewId ?? null}
                    initialTeamId={pendingWeeklySelection?.teamId ?? null}
                    onClearInitialSelection={() => setPendingWeeklySelection(null)}
                    onSaveSession={async (session) => {
                      const user = assertCanEdit();
                      return upsertWeeklyReviewInFirestore(user, session);
                    }}
                    onDeleteSession={async (reviewId) => {
                      assertCanEdit();
                      await deleteWeeklyReviewInFirestore(reviewId);
                    }}
                    onOpenFullTeamProfile={(teamId, ctx) => {
                      setReturnToWeeklyContext(ctx);
                      openTeamProfile(teamId, 'overview');
                    }}
                    onNotify={pushToast}
                  />
                )}
              </>
            )}
          </div>
        )}
      </main>

      {/* Modals */}
      <CloudAndAccessModal
        isOpen={isScriptModalOpen}
        isAdmin={accessState.isAdmin}
        isReadOnly={isReadOnlyUser}
        initialTab={cloudModalInitialTab}
        currentUrl={scriptUrl}
        members={teamMembers}
        teams={teams}
        moments={moments}
        isImportingFromSheet={isImportingFromSheet}
        preselectedTeamId={preselectedTeamIdForAccess}
        hasSheetsToken={hasSheetsToken}
        isConnectingSheets={isConnectingSheets}
        isBackingUpSheet={isBackingUpSheet}
        isRestoringSheet={isRestoringSheet}
        backupSheetConfig={backupSheetConfig}
        lastAutoBackupError={lastAutoBackupError}
        onConnectSheets={handleConnectSheets}
        onCreateAndBackupSheet={handleCreateAndBackupSheet}
        onLinkExistingBackupSheet={handleLinkExistingBackupSheet}
        onRunManualBackup={handleRunManualBackup}
        onToggleAutoBackup={handleToggleAutoBackup}
        onToggleLegacyGasMirror={handleToggleLegacyGasMirror}
        onRestoreFromBackupSheet={handleRestoreFromBackupSheet}
        onClose={() => {
          setIsScriptModalOpen(false);
          setPreselectedTeamIdForAccess(null);
        }}
        onSaveUrl={handleSaveScriptUrl}
        onImportFromSheetToCloud={handleImportFromSheetToCloud}
        onAddOrUpdateMember={async (
          email: string,
          name: string,
          role: TeamMemberRole,
          allowedTeamIds: string[]
        ) => {
          if (!cloudUser) throw new Error('وارد نشده‌اید');
          await upsertTeamMemberInFirestore(cloudUser, email, name, role, allowedTeamIds);
          pushToast('success', `دسترسی ${email} با موفقیت ذخیره شد.`);
        }}
        onRemoveMember={async (email) => {
          await removeTeamMemberFromFirestore(email);
          pushToast('success', `دسترسی ${email} لغو شد.`);
        }}
      />

      <AddTeamModal
        isOpen={isAddTeamModalOpen}
        onClose={() => setIsAddTeamModalOpen(false)}
        onCreateTeam={handleSaveFullProfile}
      />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 max-w-sm no-print"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`px-4 py-3 rounded-2xl shadow-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
                toast.type === 'success'
                  ? 'bg-slate-900 text-white border-slate-800'
                  : 'bg-red-600 text-white border-red-700'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() =>
                  setToasts((prev) => prev.filter((t) => t.id !== toast.id))
                }
                className="text-white/70 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
