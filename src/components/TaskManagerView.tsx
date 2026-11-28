import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpLeft,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Filter,
  Flame,
  FolderKanban,
  Kanban,
  Layers,
  ListChecks,
  ListTree,
  MessageSquareText,
  Plus,
  Search,
  Sparkles,
  Star,
  StickyNote,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  LIFECYCLE_STAGES,
  MomentRecord,
  TaskPriority,
  TaskReportEntry,
  TaskStatus,
  TaskTargetNoteSection,
  TeamRecord,
} from '../types/portfolio';
import { formatNumber } from '../utils/formatters';
import {
  AggregatedTaskSource,
  aggregateAllPortfolioTasks,
  collectKnownPeople,
  UnifiedTaskItem,
} from '../utils/taskSync';
import { AiTaskExtractModal } from './AiTaskExtractModal';
import { TaskDateField } from './TaskDateField';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import { TeamLogo } from './TeamLogo';

export type TaskGroupByMode =
  | 'status'
  | 'team'
  | 'assignee'
  | 'source'
  | 'priority'
  | 'stage';

export type TaskViewLayout = 'list' | 'board';

interface TaskManagerViewProps {
  teams: TeamRecord[];
  moments: MomentRecord[];
  onOpenTeamProfile: (teamId: string) => void;
  onOpenMeetingIngest?: () => void;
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
  onImportAiTasks: (
    teamId: string,
    tasks: Array<{
      title: string;
      description: string;
      priority: TaskPriority;
      dueDate?: string;
      assignees: string[];
      targetSection: TaskTargetNoteSection;
    }>
  ) => Promise<void>;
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
}

const STATUS_META: Record<
  TaskStatus,
  { label: string; badgeClass: string; order: number }
> = {
  IN_PROGRESS: {
    label: 'در حال پیگیری',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    order: 1,
  },
  PENDING: {
    label: 'در انتظار اقدام',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    order: 2,
  },
  DONE: {
    label: 'انجام شده',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    order: 3,
  },
};

const PRIORITY_META: Record<
  TaskPriority,
  { label: string; badgeClass: string; order: number }
> = {
  HIGH: {
    label: 'فوری',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
    order: 1,
  },
  MEDIUM: {
    label: 'متوسط',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    order: 2,
  },
  LOW: {
    label: 'عادی',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    order: 3,
  },
};

const SOURCE_BADGE_MAP: Record<AggregatedTaskSource, string> = {
  sticky_followup: 'bg-amber-50 text-amber-900 border-amber-200',
  sticky_team: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  contract_partner: 'bg-violet-50 text-violet-800 border-violet-200',
  contract_basalam: 'bg-sky-50 text-sky-800 border-sky-200',
  moment_nextstep: 'bg-orange-50 text-orange-800 border-orange-200',
  contract_kpi: 'bg-slate-100 text-slate-700 border-slate-200',
};

function getAvatarTone(name: string): string {
  const tones = [
    'bg-orange-100 text-orange-800',
    'bg-sky-100 text-sky-800',
    'bg-emerald-100 text-emerald-800',
    'bg-violet-100 text-violet-800',
    'bg-amber-100 text-amber-900',
  ];
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return tones[sum % tones.length];
}

export function TaskManagerView({
  teams,
  moments,
  onOpenTeamProfile,
  onOpenMeetingIngest,
  onAddTask,
  onImportAiTasks,
  onUpdateTask,
  onDeleteTask,
}: TaskManagerViewProps) {
  const [viewLayout, setViewLayout] = useState<TaskViewLayout>('list');
  const [groupBy, setGroupBy] = useState<TaskGroupByMode>('status');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTeamFilter, setSelectedTeamFilter] = useState<string>('ALL');
  const [selectedSourceFilter, setSelectedSourceFilter] = useState<string>('ALL');
  const [selectedPriorityFilter, setSelectedPriorityFilter] = useState<string>('ALL');
  const [selectedAssigneeFilter, setSelectedAssigneeFilter] = useState<string>('ALL');
  const [onlyUrgent, setOnlyUrgent] = useState(false);
  const [hideDone, setHideDone] = useState(false);

  // Add Task Form State
  const [isComposerOpen, setIsComposerOpen] = useState(true);
  const [newTeamId, setNewTeamId] = useState<string>(() => teams[0]?.id ?? '');
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newTargetSection, setNewTargetSection] =
    useState<TaskTargetNoteSection>('followUpAction');
  const [newPriority, setNewPriority] = useState<TaskPriority>('HIGH');
  const [newStartDate, setNewStartDate] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newAssignees, setNewAssignees] = useState<string[]>([]);
  const [newAssigneeInput, setNewAssigneeInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Drawer & AI Modal State
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [busyTaskIds, setBusyTaskIds] = useState<Record<string, boolean>>({});

  const effectiveAddTeamId = useMemo(() => {
    if (newTeamId && teams.some((t) => t.id === newTeamId)) return newTeamId;
    return teams[0]?.id ?? '';
  }, [newTeamId, teams]);

  const sortedTeamsForSelect = useMemo(
    () =>
      [...teams].sort((a, b) => {
        if (a.isStarred !== b.isStarred) return a.isStarred ? -1 : 1;
        return a.name.localeCompare(b.name, 'fa');
      }),
    [teams]
  );

  const allTasks = useMemo(
    () => aggregateAllPortfolioTasks(teams, moments),
    [teams, moments]
  );

  const knownPeople = useMemo(
    () => collectKnownPeople(teams, moments),
    [teams, moments]
  );

  const activeTask = useMemo(
    () => (activeTaskId ? allTasks.find((t) => t.id === activeTaskId) ?? null : null),
    [allTasks, activeTaskId]
  );

  const kpiStats = useMemo(() => {
    const open = allTasks.filter((t) => t.status !== 'DONE');
    const done = allTasks.filter((t) => t.status === 'DONE');
    const urgent = open.filter(
      (t) => t.priority === 'HIGH' || t.source === 'sticky_followup'
    );
    const stickyCount = open.filter(
      (t) => t.source === 'sticky_followup' || t.source === 'sticky_team'
    ).length;
    const reportsCount = allTasks.reduce((sum, t) => sum + t.reports.length, 0);

    return {
      openCount: open.length,
      urgentCount: urgent.length,
      stickyCount,
      reportsCount,
      doneCount: done.length,
    };
  }, [allTasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTasks
      .filter((t) => {
        if (hideDone && t.status === 'DONE') return false;
        if (onlyUrgent && t.priority !== 'HIGH') return false;
        if (selectedTeamFilter !== 'ALL' && t.teamId !== selectedTeamFilter) return false;
        if (selectedSourceFilter !== 'ALL' && t.source !== selectedSourceFilter) return false;
        if (selectedPriorityFilter !== 'ALL' && t.priority !== selectedPriorityFilter)
          return false;
        if (selectedAssigneeFilter !== 'ALL') {
          if (selectedAssigneeFilter === '__UNASSIGNED__') {
            if (t.assignees.length > 0) return false;
          } else if (!t.assignees.includes(selectedAssigneeFilter)) {
            return false;
          }
        }
        if (q) {
          const hay = `${t.title} ${t.description ?? ''} ${t.teamName} ${t.sourceLabel} ${
            t.subtitle ?? ''
          } ${t.assignees.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const sDiff = STATUS_META[a.status].order - STATUS_META[b.status].order;
        if (sDiff !== 0) return sDiff;
        const pDiff = PRIORITY_META[a.priority].order - PRIORITY_META[b.priority].order;
        if (pDiff !== 0) return pDiff;
        if (a.teamIsStarred !== b.teamIsStarred) return a.teamIsStarred ? -1 : 1;
        return a.teamName.localeCompare(b.teamName, 'fa');
      });
  }, [
    allTasks,
    hideDone,
    onlyUrgent,
    selectedTeamFilter,
    selectedSourceFilter,
    selectedPriorityFilter,
    selectedAssigneeFilter,
    searchQuery,
  ]);

  const groupedTasks = useMemo(() => {
    const groups: Array<{
      key: string;
      title: string;
      subtitle?: string;
      team?: TeamRecord;
      tasks: UnifiedTaskItem[];
    }> = [];

    if (groupBy === 'status') {
      const order: TaskStatus[] = ['IN_PROGRESS', 'PENDING', 'DONE'];
      for (const st of order) {
        const list = filteredTasks.filter((t) => t.status === st);
        if (list.length > 0 || (!hideDone && st !== 'DONE')) {
          groups.push({
            key: st,
            title: STATUS_META[st].label,
            tasks: list,
          });
        }
      }
      return groups;
    }

    if (groupBy === 'priority') {
      const order: TaskPriority[] = ['HIGH', 'MEDIUM', 'LOW'];
      for (const p of order) {
        const list = filteredTasks.filter((t) => t.priority === p);
        if (list.length > 0) {
          groups.push({
            key: p,
            title: `اولویت ${PRIORITY_META[p].label}`,
            tasks: list,
          });
        }
      }
      return groups;
    }

    if (groupBy === 'assignee') {
      const personMap = new Map<string, UnifiedTaskItem[]>();
      const unassigned: UnifiedTaskItem[] = [];
      for (const t of filteredTasks) {
        if (t.assignees.length === 0) {
          unassigned.push(t);
        } else {
          for (const person of t.assignees) {
            const arr = personMap.get(person) ?? [];
            arr.push(t);
            personMap.set(person, arr);
          }
        }
      }
      for (const person of Array.from(personMap.keys()).sort((a, b) =>
        a.localeCompare(b, 'fa')
      )) {
        groups.push({
          key: `person_${person}`,
          title: person,
          subtitle: 'تسک‌های محول‌شده به این شخص',
          tasks: personMap.get(person) ?? [],
        });
      }
      if (unassigned.length > 0) {
        groups.push({
          key: 'person_unassigned',
          title: 'بدون مسئول مشخص',
          subtitle: 'روی هر تسک کلیک کنید تا نفر اضافه نمایید',
          tasks: unassigned,
        });
      }
      return groups;
    }

    if (groupBy === 'source') {
      const sourceOrder: Array<{
        key: AggregatedTaskSource;
        title: string;
        subtitle: string;
      }> = [
        {
          key: 'sticky_followup',
          title: 'موارد پیگیری باسلام (یادداشت تیم)',
          subtitle: 'همگام‌سازی دوطرفه با باکس پیگیری کاغذ یادداشت تیم',
        },
        {
          key: 'sticky_team',
          title: 'اقدامات پیش‌روی تیم (یادداشت تیم)',
          subtitle: 'همگام‌سازی دوطرفه با باکس اقدام تیم در کاغذ یادداشت',
        },
        {
          key: 'moment_nextstep',
          title: 'اقدامات استخراج‌شده از گزارش جلسات',
          subtitle: 'با تیتر و سوتیتر توضیحی و امکان ثبت گزارش داخل تسک',
        },
        {
          key: 'contract_partner',
          title: 'تعهدات طرف مقابل در قرارداد',
          subtitle: 'استخراج‌شده از بخش قرارداد و تعهدات تیم‌ها',
        },
        {
          key: 'contract_basalam',
          title: 'تعهدات باسلام در قرارداد',
          subtitle: 'تعهدات سمت باسلام در قراردادهای ثبت‌شده',
        },
        {
          key: 'contract_kpi',
          title: 'تحویل‌دادنی‌های KPI قرارداد',
          subtitle: 'ترنچ‌ها و تعهدات مرتبط با شاخص‌های کلیدی عملکرد',
        },
      ];
      for (const src of sourceOrder) {
        const list = filteredTasks.filter((t) => t.source === src.key);
        if (list.length > 0) {
          groups.push({
            key: src.key,
            title: src.title,
            subtitle: src.subtitle,
            tasks: list,
          });
        }
      }
      return groups;
    }

    if (groupBy === 'stage') {
      for (const st of LIFECYCLE_STAGES) {
        const list = filteredTasks.filter((t) => t.teamStage === st.key);
        if (list.length > 0) {
          groups.push({
            key: st.key,
            title: `${st.label} · ${st.persianTitle}`,
            tasks: list,
          });
        }
      }
      return groups;
    }

    // groupBy === 'team'
    const map = new Map<string, UnifiedTaskItem[]>();
    for (const task of filteredTasks) {
      const existing = map.get(task.teamId) ?? [];
      existing.push(task);
      map.set(task.teamId, existing);
    }

    const teamLookup = new Map(teams.map((t) => [t.id, t]));
    const orderedTeamIds = Array.from(map.keys()).sort((idA, idB) => {
      const tA = teamLookup.get(idA);
      const tB = teamLookup.get(idB);
      if (tA?.isStarred !== tB?.isStarred) return tA?.isStarred ? -1 : 1;
      return (tA?.name ?? '').localeCompare(tB?.name ?? '', 'fa');
    });

    for (const tId of orderedTeamIds) {
      const t = teamLookup.get(tId);
      const list = map.get(tId) ?? [];
      groups.push({
        key: tId,
        title: t?.name ?? list[0]?.teamName ?? 'تیم',
        subtitle: t ? `${t.stage} · ${t.pillar}` : undefined,
        team: t,
        tasks: list,
      });
    }

    return groups;
  }, [filteredTasks, groupBy, hideDone, teams]);

  const handleAddNewAssigneeTag = () => {
    const clean = newAssigneeInput.trim();
    if (!clean) return;
    if (!newAssignees.includes(clean)) {
      setNewAssignees((prev) => [...prev, clean]);
    }
    setNewAssigneeInput('');
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!effectiveAddTeamId) {
      setFormError('ابتدا یک تیم را انتخاب کنید.');
      return;
    }
    if (!newTitle.trim()) {
      setFormError('تیتر تسک را وارد کنید.');
      return;
    }

    const finalAssignees = newAssigneeInput.trim()
      ? Array.from(new Set([...newAssignees, newAssigneeInput.trim()]))
      : newAssignees;

    setIsSubmitting(true);
    try {
      await onAddTask({
        teamId: effectiveAddTeamId,
        title: newTitle.trim(),
        description: newDescription.trim() || undefined,
        priority: newPriority,
        startDate: newStartDate.trim() || undefined,
        dueDate: newDueDate.trim() || undefined,
        assignees: finalAssignees.length > 0 ? finalAssignees : undefined,
        targetSection: newTargetSection,
      });
      setNewTitle('');
      setNewDescription('');
      setNewStartDate('');
      setNewDueDate('');
      setNewAssignees([]);
      setNewAssigneeInput('');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'خطا در ثبت تسک جدید');
    } finally {
      setIsSubmitting(false);
    }
  };

  const runTaskUpdate = async (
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
    setBusyTaskIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      await onUpdateTask(task, patch);
    } finally {
      setBusyTaskIds((prev) => ({ ...prev, [task.id]: false }));
    }
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedTeamFilter !== 'ALL' ||
    selectedSourceFilter !== 'ALL' ||
    selectedPriorityFilter !== 'ALL' ||
    selectedAssigneeFilter !== 'ALL' ||
    onlyUrgent ||
    hideDone;

  const renderTaskRow = (task: UnifiedTaskItem, compactBoard = false) => {
    const isBusy = Boolean(busyTaskIds[task.id]);
    const isDone = task.status === 'DONE';

    return (
      <div
        key={task.id}
        className={`group ${
          compactBoard
            ? 'p-3.5 bg-white border border-slate-200/90 hover:border-orange-300 rounded-2xl shadow-2xs space-y-2.5'
            : 'px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3'
        } transition-colors ${isDone ? 'bg-slate-50/55' : 'hover:bg-slate-50/75'}`}
      >
        {/* Main Clickable Content */}
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              runTaskUpdate(task, {
                status: isDone ? 'PENDING' : 'DONE',
              })
            }
            title={isDone ? 'بازگرداندن به در انتظار' : 'تکمیل تسک'}
            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isDone
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-white border-slate-300 hover:border-orange-600 text-transparent'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
          </button>

          <div
            onClick={() => setActiveTaskId(task.id)}
            className="flex-1 min-w-0 space-y-1 cursor-pointer"
          >
            {/* Title */}
            <div className="flex items-center gap-2">
              <p
                className={`text-xs sm:text-sm leading-6 transition-colors group-hover:text-orange-700 ${
                  isDone ? 'line-through text-slate-400' : 'font-extrabold text-slate-900'
                }`}
              >
                {task.title}
              </p>
            </div>

            {/* Subtitle / Description */}
            {task.description && (
              <p className="text-xs text-slate-500 leading-5 line-clamp-2 whitespace-pre-line">
                {task.description}
              </p>
            )}

            {/* Metadata Badges Row */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenTeamProfile(task.teamId);
                }}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-slate-100 hover:bg-orange-50 text-slate-800 hover:text-orange-800 border border-slate-200/80 rounded-lg font-semibold transition-colors cursor-pointer"
              >
                <TeamLogo logoUrl={task.teamLogoUrl} name={task.teamName} size="sm" />
                <span>{task.teamName}</span>
              </button>

              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-lg border font-semibold ${
                  SOURCE_BADGE_MAP[task.source]
                }`}
              >
                {task.sourceLabel}
              </span>

              {/* Assignees */}
              {task.assignees.map((person) => (
                <span
                  key={person}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-200 rounded-lg text-slate-700 font-semibold"
                >
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-extrabold ${getAvatarTone(
                      person
                    )}`}
                  >
                    {person.slice(0, 1)}
                  </span>
                  {person}
                </span>
              ))}

              {/* Start & Due Dates */}
              {(task.startDate || task.dueDate) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-orange-50/70 border border-orange-200/80 rounded-lg text-orange-900 font-semibold tabular-nums">
                  <Calendar className="w-3 h-3 text-orange-600" />
                  {task.dueDate
                    ? task.startDate
                      ? `${task.startDate} → ${task.dueDate}`
                      : `سررسید: ${task.dueDate}`
                    : `شروع: ${task.startDate}`}
                </span>
              )}

              {/* Inside-Task Reports Count */}
              {task.reports.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-sky-50 border border-sky-200 rounded-lg text-sky-900 font-bold tabular-nums">
                  <MessageSquareText className="w-3 h-3 text-sky-600" />
                  {formatNumber(task.reports.length, 0)} گزارش
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Controls */}
        <div
          className={`flex flex-wrap items-center gap-1.5 shrink-0 ${
            compactBoard ? 'pt-2 border-t border-slate-100 justify-between' : 'pr-8 lg:pr-0'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <select
              disabled={isBusy}
              value={task.priority}
              onChange={(e) =>
                runTaskUpdate(task, {
                  priority: e.target.value as TaskPriority,
                })
              }
              className={`px-2 py-1 text-[11px] font-bold border rounded-lg focus:outline-none cursor-pointer ${
                PRIORITY_META[task.priority].badgeClass
              }`}
            >
              <option value="HIGH">فوری</option>
              <option value="MEDIUM">متوسط</option>
              <option value="LOW">عادی</option>
            </select>

            <select
              disabled={isBusy}
              value={task.status}
              onChange={(e) =>
                runTaskUpdate(task, {
                  status: e.target.value as TaskStatus,
                })
              }
              className={`px-2.5 py-1 text-[11px] font-bold border rounded-lg focus:outline-none cursor-pointer ${
                STATUS_META[task.status].badgeClass
              }`}
            >
              <option value="PENDING">در انتظار اقدام</option>
              <option value="IN_PROGRESS">در حال پیگیری</option>
              <option value="DONE">انجام شده</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setActiveTaskId(task.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-900 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            باز کردن و گزارش
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. Summary KPI Row */}
      <section
        aria-label="خلاصه تسک‌های پیگیری پرتفوی"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5"
      >
        <div className="exec-card rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>کل تسک‌های باز</span>
            <ListChecks className="w-4 h-4 text-orange-600" />
          </div>
          <div className="mt-3 text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatNumber(kpiStats.openCount, 0)}
            <span className="text-xs font-medium text-slate-500 mr-1.5">مورد</span>
          </div>
        </div>

        <div className="exec-card rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>پیگیری‌های فوری روزانه</span>
            <Flame className="w-4 h-4 text-red-600" />
          </div>
          <div className="mt-3 text-2xl font-extrabold text-red-700 tabular-nums">
            {formatNumber(kpiStats.urgentCount, 0)}
            <span className="text-xs font-medium text-slate-500 mr-1.5">مورد</span>
          </div>
        </div>

        <div className="exec-card rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>متصل به یادداشت تیم‌ها</span>
            <StickyNote className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-3 text-2xl font-extrabold text-amber-900 tabular-nums">
            {formatNumber(kpiStats.stickyCount, 0)}
            <span className="text-xs font-medium text-slate-500 mr-1.5">مورد</span>
          </div>
        </div>

        <div className="exec-card rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>گزارش‌های داخل تسک‌ها</span>
            <ClipboardList className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-3 text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatNumber(kpiStats.reportsCount, 0)}
            <span className="text-xs font-medium text-slate-500 mr-1.5">گزارش</span>
          </div>
        </div>

        <div className="exec-card rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>تکمیل‌شده</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-3 text-2xl font-extrabold text-emerald-700 tabular-nums">
            {formatNumber(kpiStats.doneCount, 0)}
            <span className="text-xs font-medium text-slate-500 mr-1.5">مورد</span>
          </div>
        </div>
      </section>

      {/* 2. Standalone Task Creator + AI Report Extraction Trigger */}
      <section className="exec-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setIsComposerOpen((p) => !p)}
            className="flex items-center gap-2.5 text-right cursor-pointer"
          >
            <span className="w-8 h-8 rounded-xl bg-orange-50 border border-orange-200/80 text-orange-600 flex items-center justify-center shrink-0">
              <Plus className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                افزودن تسک جدید با تیتر، سوتیتر، تاریخ و افراد (همگام دوطرفه با یادداشت تیم)
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                روی هر تسک در لیست پایین کلیک کنید تا باز شود و داخل آن گزارش بنویسید، تاریخ بگذارید یا نفر اضافه کنید.
              </p>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenMeetingIngest && (
              <button
                type="button"
                onClick={onOpenMeetingIngest}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-orange-800 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-orange-600" />
                ورود لینک / صورت‌جلسه با AI
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsAiModalOpen(true)}
              disabled={teams.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <Bot className="w-4 h-4 text-orange-400" />
              استخراج هوشمند تسک از گزارش‌ها با AI
            </button>
          </div>
        </div>

        {isComposerOpen && (
          <form onSubmit={handleAddSubmit} className="space-y-3 pt-2 border-t border-slate-100">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              {/* Team Selector */}
              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  تیم مرتبط
                </label>
                <select
                  value={effectiveAddTeamId}
                  onChange={(e) => setNewTeamId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
                >
                  {sortedTeamsForSelect.length === 0 ? (
                    <option value="">تیمی موجود نیست</option>
                  ) : (
                    sortedTeamsForSelect.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.isStarred ? '★ ' : ''}
                        {t.name} ({t.stage})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Title */}
              <div className="md:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  تیتر کوتاه تسک
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="مثلاً: ارسال صورت مالی آبان و پیش‌بینی فروش"
                  className="w-full px-3.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
                />
              </div>

              {/* Target Sticky Note Section */}
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  بخش در یادداشت تیم
                </label>
                <select
                  value={newTargetSection}
                  onChange={(e) =>
                    setNewTargetSection(e.target.value as TaskTargetNoteSection)
                  }
                  className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
                >
                  <option value="followUpAction">مورد پیگیری باسلام</option>
                  <option value="teamAction">کار پیش‌روی تیم</option>
                </select>
              </div>

              {/* Priority */}
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  اولویت
                </label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                  className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
                >
                  <option value="HIGH">فوری (امروز)</option>
                  <option value="MEDIUM">متوسط</option>
                  <option value="LOW">عادی</option>
                </select>
              </div>
            </div>

            {/* Subtitle / Description + Dates + Assignees */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-6">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  سوتیتر / توضیح تکمیلی (اختیاری)
                </label>
                <textarea
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="جزئیات بیشتر، نکات قراردادی یا پیش‌نیازهای انجام این تسک..."
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white resize-y"
                />
              </div>

              {/* Assignees */}
              <div className="md:col-span-3 space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-600">
                  افراد / مسئولین
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <UserPlus className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={newAssigneeInput}
                      onChange={(e) => setNewAssigneeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddNewAssigneeTag();
                        }
                      }}
                      placeholder="نام نفر + Enter"
                      className="w-full pr-8 pl-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddNewAssigneeTag}
                    className="px-2.5 py-2 text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl cursor-pointer"
                  >
                    +
                  </button>
                </div>
                {newAssignees.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {newAssignees.map((p) => (
                      <span
                        key={p}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-orange-50 text-orange-800 border border-orange-200 rounded-lg"
                      >
                        {p}
                        <button
                          type="button"
                          onClick={() =>
                            setNewAssignees((prev) => prev.filter((x) => x !== p))
                          }
                          className="cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Dates with Calendar Picker */}
              <div className="md:col-span-3 grid grid-cols-2 gap-1.5 items-end">
                <TaskDateField
                  label="تاریخ شروع"
                  value={newStartDate}
                  onChange={setNewStartDate}
                  placeholder="شروع..."
                  presets={['today']}
                  compact
                />
                <TaskDateField
                  label="سررسید"
                  value={newDueDate}
                  onChange={setNewDueDate}
                  placeholder="سررسید..."
                  presets={['today', 'tomorrow']}
                  compact
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {knownPeople.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                  <span>افزودن سریع نفر:</span>
                  {knownPeople.slice(0, 6).map((person) => (
                    <button
                      key={person}
                      type="button"
                      onClick={() =>
                        setNewAssignees((prev) =>
                          prev.includes(person) ? prev : [...prev, person]
                        )
                      }
                      className="px-2 py-0.5 bg-slate-100 hover:bg-orange-50 hover:text-orange-700 rounded-lg transition-colors cursor-pointer"
                    >
                      + {person}
                    </button>
                  ))}
                </div>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={isSubmitting || teams.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {isSubmitting ? 'در حال ثبت...' : 'افزودن تسک و ثبت در یادداشت تیم'}
              </button>
            </div>

            {formError && (
              <div className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}
          </form>
        )}
      </section>

      {/* 3. Layout Switcher, Categorization Models & Filters Toolbar */}
      <section className="exec-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Group-By Model + List/Board Layout */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* List vs Kanban Board Switcher */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-900 rounded-xl">
              <button
                type="button"
                onClick={() => setViewLayout('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewLayout === 'list'
                    ? 'bg-white text-slate-900'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ListTree className="w-3.5 h-3.5" />
                لیست هوشمند
              </button>
              <button
                type="button"
                onClick={() => setViewLayout('board')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewLayout === 'board'
                    ? 'bg-white text-slate-900'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Kanban className="w-3.5 h-3.5" />
                بُرد وضعیت
              </button>
            </div>

            {viewLayout === 'list' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 ml-1">
                  <Layers className="w-4 h-4 text-orange-600" />
                  دسته‌بندی:
                </span>
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl">
                  {(
                    [
                      { key: 'status', label: 'وضعیت', icon: Clock },
                      { key: 'team', label: 'تیم', icon: Users },
                      { key: 'assignee', label: 'مسئول (نفر)', icon: UserPlus },
                      { key: 'source', label: 'منبع تسک', icon: FolderKanban },
                      { key: 'priority', label: 'اولویت', icon: Flame },
                      { key: 'stage', label: 'مرحله', icon: Sparkles },
                    ] as Array<{ key: TaskGroupByMode; label: string; icon: typeof Clock }>
                  ).map((mode) => {
                    const Icon = mode.icon;
                    const active = groupBy === mode.key;
                    return (
                      <button
                        key={mode.key}
                        type="button"
                        onClick={() => setGroupBy(mode.key)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon
                          className={`w-3.5 h-3.5 ${
                            active ? 'text-orange-600' : 'text-slate-400'
                          }`}
                        />
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Quick View Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyUrgent((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                onlyUrgent
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-red-300'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              فقط پیگیری‌های فوری
            </button>

            <button
              type="button"
              onClick={() => setHideDone((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hideDone
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {hideDone ? 'نمایش انجام‌شده‌ها' : 'مخفی‌سازی انجام‌شده‌ها'}
            </button>
          </div>
        </div>

        {/* Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در تیتر، سوتیتر، تیم یا نفر..."
              className="w-full pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={selectedTeamFilter}
              onChange={(e) => setSelectedTeamFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
            >
              <option value="ALL">همه تیم‌ها ({formatNumber(teams.length, 0)})</option>
              {sortedTeamsForSelect.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <select
            value={selectedAssigneeFilter}
            onChange={(e) => setSelectedAssigneeFilter(e.target.value)}
            className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
          >
            <option value="ALL">همه افراد / مسئولین</option>
            <option value="__UNASSIGNED__">بدون مسئول</option>
            {knownPeople.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={selectedSourceFilter}
            onChange={(e) => setSelectedSourceFilter(e.target.value)}
            className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
          >
            <option value="ALL">همه منابع تسک</option>
            <option value="sticky_followup">یادداشت پیگیری باسلام</option>
            <option value="sticky_team">یادداشت اقدام تیم</option>
            <option value="moment_nextstep">اقدام گزارش جلسه</option>
            <option value="contract_partner">تعهد طرف مقابل (قرارداد)</option>
            <option value="contract_basalam">تعهد باسلام (قرارداد)</option>
            <option value="contract_kpi">تحویل‌دادنی KPI قرارداد</option>
          </select>

          <div className="flex items-center gap-2">
            <select
              value={selectedPriorityFilter}
              onChange={(e) => setSelectedPriorityFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
            >
              <option value="ALL">همه اولویت‌ها</option>
              <option value="HIGH">فوری</option>
              <option value="MEDIUM">متوسط</option>
              <option value="LOW">عادی</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedTeamFilter('ALL');
                  setSelectedSourceFilter('ALL');
                  setSelectedPriorityFilter('ALL');
                  setSelectedAssigneeFilter('ALL');
                  setOnlyUrgent(false);
                  setHideDone(false);
                }}
                title="پاک‌کردن فیلترها"
                className="px-2.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                حذف
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 4. Task List or Board View */}
      {filteredTasks.length === 0 ? (
        <div className="exec-card rounded-2xl py-16 px-4 text-center space-y-3">
          <p className="text-sm font-bold text-slate-800">
            هیچ تسک یا مورد پیگیری مطابق فیلترهای فعلی یافت نشد.
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            می‌توانید تسک جدیدی بسازید یا از دکمه «استخراج هوشمند تسک از گزارش‌ها با AI» استفاده کنید.
          </p>
        </div>
      ) : viewLayout === 'board' ? (
        /* Kanban Status Board View */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {(['PENDING', 'IN_PROGRESS', 'DONE'] as TaskStatus[]).map((st) => {
            if (hideDone && st === 'DONE') return null;
            const colTasks = filteredTasks.filter((t) => t.status === st);
            return (
              <section
                key={st}
                className="bg-slate-100/80 border border-slate-200/90 rounded-2xl p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between px-1">
                  <span
                    className={`px-2.5 py-1 text-xs font-extrabold border rounded-xl ${STATUS_META[st].badgeClass}`}
                  >
                    {STATUS_META[st].label}
                  </span>
                  <span className="text-xs font-bold text-slate-500 tabular-nums">
                    {formatNumber(colTasks.length, 0)} تسک
                  </span>
                </div>

                {colTasks.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                    موردی در این ستون نیست
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {colTasks.map((task) => renderTaskRow(task, true))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        /* Grouped List View */
        <div className="space-y-5">
          {groupedTasks.map((group) => {
            const openInGroup = group.tasks.filter((t) => t.status !== 'DONE').length;
            return (
              <section key={group.key} className="exec-card rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {group.team && (
                      <TeamLogo
                        logoUrl={group.team.logoUrl}
                        name={group.team.name}
                        size="sm"
                      />
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {group.title}
                        </h3>
                        {group.team?.isStarred && (
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                        )}
                      </div>
                      {group.subtitle && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {group.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 text-[11px] font-bold bg-white border border-slate-200 rounded-lg text-slate-700 tabular-nums">
                      {formatNumber(openInGroup, 0)} باز از{' '}
                      {formatNumber(group.tasks.length, 0)}
                    </span>
                    {group.team && (
                      <button
                        type="button"
                        onClick={() => onOpenTeamProfile(group.team!.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        صفحه تیم و یادداشت
                        <ArrowUpLeft className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {group.tasks.length === 0 ? (
                  <div className="px-5 py-6 text-xs text-slate-400">
                    موردی در این بخش وجود ندارد.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {group.tasks.map((task) => renderTaskRow(task, false))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Slide-Over Task Detail & Reports Drawer */}
      <TaskDetailDrawer
        task={activeTask}
        knownPeople={knownPeople}
        onClose={() => setActiveTaskId(null)}
        onOpenTeamProfile={onOpenTeamProfile}
        onUpdateTask={onUpdateTask}
        onDeleteTask={onDeleteTask}
      />

      {/* AI Task Extraction Preview Modal */}
      <AiTaskExtractModal
        isOpen={isAiModalOpen}
        teams={teams}
        moments={moments}
        initialTeamId={
          selectedTeamFilter !== 'ALL' ? selectedTeamFilter : effectiveAddTeamId
        }
        onClose={() => setIsAiModalOpen(false)}
        onImportTasks={onImportAiTasks}
      />
    </div>
  );
}
