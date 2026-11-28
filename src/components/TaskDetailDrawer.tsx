import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpLeft,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  Loader2,
  MessageSquarePlus,
  Plus,
  Send,
  StickyNote,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  TaskPriority,
  TaskReportEntry,
  TaskStatus,
  TaskTargetNoteSection,
} from '../types/portfolio';
import { formatNumber, generateId } from '../utils/formatters';
import { nowPersianDateOnly, UnifiedTaskItem } from '../utils/taskSync';
import { TaskDateField } from './TaskDateField';
import { TeamLogo } from './TeamLogo';

interface TaskDetailDrawerProps {
  task: UnifiedTaskItem | null;
  knownPeople: string[];
  onClose: () => void;
  onOpenTeamProfile: (teamId: string) => void;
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

function getAvatarColor(name: string): string {
  const palette = [
    'bg-orange-100 text-orange-800 border-orange-200',
    'bg-sky-100 text-sky-800 border-sky-200',
    'bg-emerald-100 text-emerald-800 border-emerald-200',
    'bg-violet-100 text-violet-800 border-violet-200',
    'bg-amber-100 text-amber-900 border-amber-200',
    'bg-rose-100 text-rose-800 border-rose-200',
  ];
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return palette[sum % palette.length];
}

export function TaskDetailDrawer({
  task,
  knownPeople,
  onClose,
  onOpenTeamProfile,
  onUpdateTask,
  onDeleteTask,
}: TaskDetailDrawerProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>('PENDING');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [assignees, setAssignees] = useState<string[]>([]);
  const [reports, setReports] = useState<TaskReportEntry[]>([]);
  const [targetSection, setTargetSection] =
    useState<TaskTargetNoteSection>('followUpAction');

  const [newAssigneeInput, setNewAssigneeInput] = useState('');
  const [isSavingMeta, setIsSavingMeta] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  // Inline Task Report Form
  const [reportAuthor, setReportAuthor] = useState('تیم سرمایه‌گذاری');
  const [reportDate, setReportDate] = useState(() => nowPersianDateOnly());
  const [reportText, setReportText] = useState('');
  const [isAddingReport, setIsAddingReport] = useState(false);

  // Reset form state ONLY when switching to a different task ID
  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description ?? '');
    setStatus(task.status);
    setPriority(task.priority);
    setStartDate(task.startDate ?? '');
    setDueDate(task.dueDate ?? '');
    setAssignees(task.assignees ?? []);
    setReports(task.reports ?? []);
    setTargetSection(task.targetSection ?? 'followUpAction');
    setNewAssigneeInput('');
    setSaveNotice(null);
    setDrawerError(null);
    setReportText('');
    setReportDate(nowPersianDateOnly());
  }, [task?.id]);

  // Sync external reports/status/assignees updates cleanly without wiping typed text
  useEffect(() => {
    if (!task) return;
    setReports(task.reports ?? []);
    setStatus(task.status);
    setPriority(task.priority);
    setAssignees(task.assignees ?? []);
  }, [task?.reports, task?.status, task?.priority, task?.assignees]);

  if (!task) return null;

  const isStickySynced =
    task.source === 'sticky_followup' || task.source === 'sticky_team';

  const handleSaveChanges = async (overridePatch?: {
    status?: TaskStatus;
    priority?: TaskPriority;
    assignees?: string[];
    startDate?: string;
    dueDate?: string;
    reports?: TaskReportEntry[];
    targetSection?: TaskTargetNoteSection;
  }) => {
    const cleanTitle = title.trim() || task.title;
    setIsSavingMeta(true);
    setSaveNotice(null);
    setDrawerError(null);
    try {
      await onUpdateTask(task, {
        title: cleanTitle,
        description: description.trim(),
        status: overridePatch?.status ?? status,
        priority: overridePatch?.priority ?? priority,
        startDate:
          overridePatch?.startDate !== undefined
            ? overridePatch.startDate
            : startDate.trim(),
        dueDate:
          overridePatch?.dueDate !== undefined ? overridePatch.dueDate : dueDate.trim(),
        assignees: overridePatch?.assignees ?? assignees,
        ...(overridePatch?.reports !== undefined
          ? { reports: overridePatch.reports }
          : {}),
        ...(isStickySynced
          ? { targetSection: overridePatch?.targetSection ?? targetSection }
          : {}),
      });
      setSaveNotice('تغییرات ذخیره شد.');
      window.setTimeout(() => setSaveNotice(null), 2200);
    } catch (err: unknown) {
      setDrawerError(err instanceof Error ? err.message : 'خطا در ذخیره تغییرات تسک');
    } finally {
      setIsSavingMeta(false);
    }
  };

  const handleAddAssignee = async (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    if (assignees.includes(clean)) {
      setNewAssigneeInput('');
      return;
    }
    const next = [...assignees, clean];
    setAssignees(next);
    setNewAssigneeInput('');
    await handleSaveChanges({ assignees: next });
  };

  const handleRemoveAssignee = async (name: string) => {
    const next = assignees.filter((a) => a !== name);
    setAssignees(next);
    await handleSaveChanges({ assignees: next });
  };

  const handleAddReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportText.trim()) return;
    setIsAddingReport(true);
    setDrawerError(null);
    try {
      const entry: TaskReportEntry = {
        id: generateId('trep'),
        author: reportAuthor.trim() || 'تیم سرمایه‌گذاری',
        date: reportDate.trim() || nowPersianDateOnly(),
        text: reportText.trim(),
        createdAt: new Date().toISOString(),
      };
      const nextReports = [entry, ...reports];
      setReports(nextReports);
      // Persist any pending meta edits alongside the new report atomically
      await onUpdateTask(task, {
        title: title.trim() || task.title,
        description: description.trim(),
        status,
        priority,
        startDate: startDate.trim(),
        dueDate: dueDate.trim(),
        assignees,
        reports: nextReports,
        ...(isStickySynced ? { targetSection } : {}),
      });
      setReportText('');
      setReportDate(nowPersianDateOnly());
      setSaveNotice('گزارش جدید داخل تسک ثبت شد.');
      window.setTimeout(() => setSaveNotice(null), 2200);
    } catch (err: unknown) {
      setDrawerError(err instanceof Error ? err.message : 'خطا در ثبت گزارش داخل تسک');
    } finally {
      setIsAddingReport(false);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    const nextReports = reports.filter((r) => r.id !== reportId);
    setReports(nextReports);
    await handleSaveChanges({ reports: nextReports });
  };

  const suggestedPeople = knownPeople.filter((p) => !assignees.includes(p)).slice(0, 10);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="جزئیات و گزارش‌های تسک"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[1.5px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white h-full shadow-2xl border-r border-slate-200 flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-200/90 bg-slate-50/75 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onOpenTeamProfile(task.teamId)}
              className="inline-flex items-center gap-2 px-2.5 py-1 bg-white border border-slate-200 hover:border-orange-300 rounded-xl text-xs font-bold text-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <TeamLogo logoUrl={task.teamLogoUrl} name={task.teamName} size="sm" />
              <span>{task.teamName}</span>
              <ArrowUpLeft className="w-3.5 h-3.5 text-orange-600" />
            </button>

            <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600 truncate">
              {task.sourceLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const nextStatus: TaskStatus = status === 'DONE' ? 'PENDING' : 'DONE';
                setStatus(nextStatus);
                await handleSaveChanges({ status: nextStatus });
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                status === 'DONE'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-500'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {status === 'DONE' ? 'انجام شد' : 'تکمیل تسک'}
            </button>

            {task.deletable && (
              <button
                type="button"
                onClick={async () => {
                  await onDeleteTask(task);
                  onClose();
                }}
                title="حذف تسک"
                className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              title="بستن"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {drawerError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{drawerError}</span>
            </div>
          )}

          {/* 1. Title & Subtitle / Description */}
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">
                تیتر تسک
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full text-base sm:text-lg font-extrabold text-slate-900 bg-slate-50/50 border border-slate-200 focus:border-orange-600 focus:bg-white rounded-xl px-3 py-2 focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 mb-1">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                سوتیتر و توضیحات تکمیلی
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="جزئیات، هدف، لینک یا پیش‌نیازهای انجام این تسک را اینجا بنویسید (امکان زدن Enter برای چند خط)..."
                className="w-full text-xs sm:text-sm text-slate-700 bg-slate-50/80 border border-slate-200 rounded-xl p-3 focus:outline-none focus:border-orange-600 focus:bg-white leading-6 resize-y"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              {isStickySynced ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                  <StickyNote className="w-3.5 h-3.5 text-amber-700" />
                  همگام دوطرفه با کاغذ یادداشت تیم
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">
                  {task.subtitle || 'ذخیره‌سازی مستقیم اطلاعات تسک، تاریخ و گزارش‌ها'}
                </span>
              )}

              <div className="flex items-center gap-2">
                {saveNotice && (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    {saveNotice}
                  </span>
                )}
                <button
                  type="button"
                  disabled={isSavingMeta}
                  onClick={() => handleSaveChanges()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isSavingMeta ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  ذخیره تغییرات تسک
                </button>
              </div>
            </div>
          </div>

          {/* 2. Properties Card (Dates with Calendar, Status, Priority, Assignees) */}
          <div className="bg-slate-50/80 border border-slate-200/90 rounded-2xl p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Status */}
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 mb-1">
                  <Clock className="w-3.5 h-3.5 text-sky-600" />
                  وضعیت پیگیری
                </label>
                <select
                  value={status}
                  onChange={async (e) => {
                    const next = e.target.value as TaskStatus;
                    setStatus(next);
                    await handleSaveChanges({ status: next });
                  }}
                  className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                >
                  <option value="PENDING">در انتظار اقدام</option>
                  <option value="IN_PROGRESS">در حال پیگیری</option>
                  <option value="DONE">انجام شده</option>
                </select>
              </div>

              {/* Priority */}
              <div>
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 mb-1">
                  <Flame className="w-3.5 h-3.5 text-red-600" />
                  اولویت
                </label>
                <select
                  value={priority}
                  onChange={async (e) => {
                    const next = e.target.value as TaskPriority;
                    setPriority(next);
                    await handleSaveChanges({ priority: next });
                  }}
                  className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                >
                  <option value="HIGH">فوری (امروز)</option>
                  <option value="MEDIUM">متوسط</option>
                  <option value="LOW">عادی</option>
                </select>
              </div>

              {/* Start Date with Calendar Picker */}
              <TaskDateField
                label="تاریخ شروع"
                value={startDate}
                onChange={(val) => {
                  setStartDate(val);
                  handleSaveChanges({ startDate: val });
                }}
                placeholder="انتخاب یا تایپ تاریخ شروع..."
                presets={['today']}
              />

              {/* Due Date with Calendar Picker */}
              <TaskDateField
                label="تاریخ سررسید / پیگیری"
                value={dueDate}
                onChange={(val) => {
                  setDueDate(val);
                  handleSaveChanges({ dueDate: val });
                }}
                placeholder="انتخاب یا تایپ سررسید..."
                presets={['today', 'tomorrow', 'nextWeek']}
              />
            </div>

            {isStickySynced && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  بخش نمایش در کاغذ یادداشت تیم
                </label>
                <select
                  value={targetSection}
                  onChange={async (e) => {
                    const next = e.target.value as TaskTargetNoteSection;
                    setTargetSection(next);
                    await handleSaveChanges({ targetSection: next });
                  }}
                  className="w-full sm:w-1/2 px-3 py-2 text-xs font-semibold bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                >
                  <option value="followUpAction">مواردی که باسلام باید پیگیری کند</option>
                  <option value="teamAction">کاری که تیم باید انجام دهد</option>
                </select>
              </div>
            )}

            {/* Assignees / People */}
            <div className="pt-2 border-t border-slate-200/70 space-y-2">
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                افراد مسئول و مرتبط با این تسک
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                {assignees.length === 0 ? (
                  <span className="text-[11px] text-slate-400">
                    هنوز شخصی به این تسک اضافه نشده است.
                  </span>
                ) : (
                  assignees.map((person) => (
                    <span
                      key={person}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs font-semibold ${getAvatarColor(
                        person
                      )}`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white/80 flex items-center justify-center text-[10px] font-extrabold">
                        {person.slice(0, 1)}
                      </span>
                      <span>{person}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAssignee(person)}
                        className="hover:text-red-700 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <UserPlus className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={newAssigneeInput}
                    onChange={(e) => setNewAssigneeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddAssignee(newAssigneeInput);
                      }
                    }}
                    placeholder="نام فرد یا نقش را بنویسید و Enter بزنید..."
                    className="w-full pr-9 pl-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleAddAssignee(newAssigneeInput)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:border-orange-500 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  افزودن نفر
                </button>
              </div>

              {suggestedPeople.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-slate-400">افزودن سریع:</span>
                  {suggestedPeople.map((person) => (
                    <button
                      key={person}
                      type="button"
                      onClick={() => handleAddAssignee(person)}
                      className="px-2 py-0.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 hover:border-orange-400 hover:text-orange-700 rounded-lg transition-colors cursor-pointer"
                    >
                      + {person}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 3. Inside-Task Reports & Activity Log */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="w-4 h-4 text-orange-600" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  گزارش‌ها و پیگیری‌های داخل تسک
                </h3>
                <span className="px-2 py-0.5 text-[11px] font-bold bg-slate-100 text-slate-700 rounded-lg tabular-nums">
                  {formatNumber(reports.length, 0)} گزارش
                </span>
              </div>
            </div>

            {/* Write Report Inside Task */}
            <form
              onSubmit={handleAddReportSubmit}
              className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">
                    ثبت‌کننده گزارش
                  </label>
                  <input
                    type="text"
                    value={reportAuthor}
                    onChange={(e) => setReportAuthor(e.target.value)}
                    placeholder="نام شما..."
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
                  />
                </div>
                <TaskDateField
                  label="تاریخ گزارش"
                  value={reportDate}
                  onChange={setReportDate}
                  placeholder="انتخاب تاریخ..."
                  presets={['today']}
                  compact
                />
              </div>

              <textarea
                rows={3}
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                placeholder="گزارش پیگیری، نتیجه تماس یا پیشرفت این تسک را بنویسید (با Enter به خط بعدی بروید)..."
                className="w-full text-xs sm:text-sm bg-white border border-slate-200 rounded-xl p-3 focus:outline-none focus:border-orange-600 leading-6 resize-y"
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isAddingReport || !reportText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isAddingReport ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  ثبت گزارش داخل تسک
                </button>
              </div>
            </form>

            {/* Reports Timeline */}
            {reports.length === 0 ? (
              <div className="py-6 text-center border border-dashed border-slate-200 rounded-2xl text-xs text-slate-400">
                هنوز گزارشی برای این تسک ثبت نشده است. اولین گزارش پیگیری را از فرم بالا بنویسید.
              </div>
            ) : (
              <div className="space-y-2.5">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-3.5 bg-white border border-slate-200/90 rounded-2xl space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{rep.author}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500 tabular-nums">{rep.date}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteReport(rep.id)}
                        title="حذف این گزارش"
                        className="p-1 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-800 leading-6 whitespace-pre-line">
                      {rep.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
