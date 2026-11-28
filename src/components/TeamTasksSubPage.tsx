import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  Clock,
  Flame,
  ListChecks,
  Loader2,
  MessageSquareText,
  Plus,
  Search,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  MomentRecord,
  TaskPriority,
  TaskReportEntry,
  TaskStatus,
  TaskTargetNoteSection,
  TeamRecord,
} from '../types/portfolio';
import { formatNumber } from '../utils/formatters';
import { aggregateAllPortfolioTasks, UnifiedTaskItem } from '../utils/taskSync';
import { TaskDateField } from './TaskDateField';

interface TeamTasksSubPageProps {
  team: TeamRecord;
  teamMoments: MomentRecord[];
  knownPeople: string[];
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
  onSelectTask: (taskId: string) => void;
  onOpenAiIngest?: () => void;
}

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  HIGH: 'فوری',
  MEDIUM: 'متوسط',
  LOW: 'عادی',
};

const PRIORITY_CLASS: Record<TaskPriority, string> = {
  HIGH: 'bg-red-50 text-red-700 border-red-200',
  MEDIUM: 'bg-orange-50 text-orange-800 border-orange-200',
  LOW: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function TeamTasksSubPage({
  team,
  teamMoments,
  knownPeople,
  onAddTask,
  onUpdateTask,
  onSelectTask,
  onOpenAiIngest,
}: TeamTasksSubPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'DONE'>('ALL');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | 'followUpAction' | 'teamAction'>('ALL');

  // Composer State
  const [showComposer, setShowComposer] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetSection, setTargetSection] = useState<TaskTargetNoteSection>('followUpAction');
  const [priority, setPriority] = useState<TaskPriority>('HIGH');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [assignees, setAssignees] = useState<string[]>([]);
  const [assigneeInput, setAssigneeInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  const teamTasks = useMemo(
    () => aggregateAllPortfolioTasks([team], teamMoments),
    [team, teamMoments]
  );

  const stats = useMemo(() => {
    const open = teamTasks.filter((t) => t.status !== 'DONE').length;
    const done = teamTasks.filter((t) => t.status === 'DONE').length;
    const urgent = teamTasks.filter((t) => t.status !== 'DONE' && t.priority === 'HIGH').length;
    return { total: teamTasks.length, open, done, urgent };
  }, [teamTasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teamTasks.filter((t) => {
      if (statusFilter === 'OPEN' && t.status === 'DONE') return false;
      if (statusFilter === 'DONE' && t.status !== 'DONE') return false;
      if (sectionFilter !== 'ALL' && t.targetSection !== sectionFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description ?? '').toLowerCase().includes(q) ||
        t.assignees.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [teamTasks, statusFilter, sectionFilter, searchQuery]);

  const handleToggleDone = async (task: UnifiedTaskItem) => {
    setBusyIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      await onUpdateTask(task, {
        status: task.status === 'DONE' ? 'PENDING' : 'DONE',
      });
    } finally {
      setBusyIds((prev) => ({ ...prev, [task.id]: false }));
    }
  };

  const handleAddPerson = (name: string) => {
    const cleaned = name.trim();
    if (!cleaned) return;
    if (!assignees.includes(cleaned)) {
      setAssignees((prev) => [...prev, cleaned]);
    }
    setAssigneeInput('');
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('عنوان تسک را وارد کنید.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddTask({
        teamId: team.id,
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
        startDate: startDate.trim() || undefined,
        dueDate: dueDate.trim() || undefined,
        assignees: assignees.length > 0 ? assignees : undefined,
        targetSection,
      });
      setTitle('');
      setDescription('');
      setStartDate('');
      setDueDate('');
      setAssignees([]);
      setShowComposer(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'خطا در ثبت تسک جدید');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary Strip */}
      <section className="exec-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mb-1 tabular-nums">
            <span>{formatNumber(stats.open, 0)} تسک باز</span>
            <span aria-hidden="true">·</span>
            <span className="text-red-700 font-semibold">
              {formatNumber(stats.urgent, 0)} فوری
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 font-semibold">
              {formatNumber(stats.done, 0)} انجام‌شده
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
            تسک‌ها و پیگیری‌های «{team.name}»
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            تمامی تسک‌های یادداشت تیم، مصوبات جلسات و تعهدات قراردادی این تیم با همگام‌سازی دوطرفه با تسک‌منیجر کل
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenAiIngest && (
            <button
              type="button"
              onClick={onOpenAiIngest}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-orange-600" />
              استخراج از صورت‌جلسه با AI
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowComposer((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showComposer ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {showComposer ? 'بستن فرم' : 'افزودن تسک جدید'}
          </button>
        </div>
      </section>

      {/* Collapsible Task Composer */}
      {showComposer && (
        <form
          onSubmit={handleCreateSubmit}
          className="exec-card rounded-2xl p-5 space-y-4 border-orange-200/80"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-3">
            <ListChecks className="w-4 h-4 text-orange-600" />
            <span>ثبت تسک جدید برای «{team.name}» (در یادداشت تیم و تسک‌منیجر همگام می‌شود)</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">
                تیتر تسک *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثلاً: دریافت گزارش مالی سه‌ماهه و اصلاح مدل ارزش‌گذاری"
                className="w-full text-xs sm:text-sm px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">
                سوتیتر و جزییات تکمیلی (اختیاری)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="شرح دقیق‌تر، اعداد هدف یا شرط انجام کار..."
                className="w-full text-xs px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600 resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                مسئول پیگیری در یادداشت
              </label>
              <select
                value={targetSection}
                onChange={(e) => setTargetSection(e.target.value as TaskTargetNoteSection)}
                className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
              >
                <option value="followUpAction">پیگیری باسلام / تیم سرمایه‌گذاری</option>
                <option value="teamAction">اقدام خود تیم استارتاپ</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                اولویت
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
              >
                <option value="HIGH">فوری</option>
                <option value="MEDIUM">متوسط</option>
                <option value="LOW">عادی</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                تاریخ شروع
              </label>
              <TaskDateField
                value={startDate}
                onChange={setStartDate}
                placeholder="انتخاب تاریخ شروع"
                compact={true}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                سررسید (ددلاین)
              </label>
              <TaskDateField
                value={dueDate}
                onChange={setDueDate}
                placeholder="انتخاب تاریخ سررسید"
                compact={true}
              />
            </div>
          </div>

          {/* Assignees */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-600">
              افراد مسئول
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {assignees.map((p) => (
                <span
                  key={p}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
                >
                  {p}
                  <button
                    type="button"
                    onClick={() => setAssignees((prev) => prev.filter((a) => a !== p))}
                    className="text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <div className="inline-flex items-center gap-1.5">
                <input
                  type="text"
                  list="team-subpage-people"
                  value={assigneeInput}
                  onChange={(e) => setAssigneeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddPerson(assigneeInput);
                    }
                  }}
                  placeholder="نام فرد + Enter..."
                  className="w-40 text-xs px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                />
                <datalist id="team-subpage-people">
                  {knownPeople.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
                <button
                  type="button"
                  onClick={() => handleAddPerson(assigneeInput)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  افزودن
                </button>
              </div>
            </div>
          </div>

          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              ثبت تسک
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="exec-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl">
            {(
              [
                { key: 'ALL', label: 'همه' },
                { key: 'OPEN', label: 'در انتظار / فعال' },
                { key: 'DONE', label: 'انجام‌شده' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setStatusFilter(item.key)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === item.key
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <select
            value={sectionFilter}
            onChange={(e) =>
              setSectionFilter(e.target.value as 'ALL' | 'followUpAction' | 'teamAction')
            }
            className="text-xs font-semibold px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
          >
            <option value="ALL">همه بخش‌ها</option>
            <option value="followUpAction">پیگیری باسلام (ما)</option>
            <option value="teamAction">اقدام تیم استارتاپ</option>
          </select>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجو در تسک‌های تیم..."
            className="w-full pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
          />
        </div>
      </div>

      {/* Tasks List */}
      {filteredTasks.length === 0 ? (
        <div className="exec-card rounded-2xl py-14 px-6 text-center space-y-3">
          <ListChecks className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            تسکی با فیلترهای فعلی برای «{team.name}» یافت نشد
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            می‌توانید همین حالا تسک جدید اضافه کنید یا صورت‌جلسه‌های تیم را با AI بخوانید تا تسک‌ها به‌صورت خودکار استخراج شوند.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowComposer(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              افزودن اولین تسک
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredTasks.map((task) => {
            const done = task.status === 'DONE';
            const isBusy = Boolean(busyIds[task.id]);
            return (
              <div
                key={task.id}
                className={`exec-card rounded-2xl p-4 flex items-start gap-3.5 transition-colors hover:border-orange-300 ${
                  done ? 'opacity-70 bg-slate-50/70' : 'bg-white'
                }`}
              >
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleToggleDone(task)}
                  className={`mt-1 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    done
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white border-slate-300 hover:border-orange-600 text-transparent'
                  }`}
                  title={done ? 'بازگرداندن به در انتظار' : 'تکمیل شد'}
                >
                  {isBusy ? (
                    <Loader2 className="w-3 h-3 animate-spin text-orange-600" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                </button>

                <div
                  onClick={() => onSelectTask(task.id)}
                  className="flex-1 min-w-0 cursor-pointer space-y-1.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <h3
                        className={`text-sm font-extrabold leading-6 ${
                          done ? 'line-through text-slate-400' : 'text-slate-900 hover:text-orange-700'
                        }`}
                      >
                        {task.title}
                      </h3>
                      {task.description && (
                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                          {task.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 text-[11px] font-bold border rounded-md ${
                          PRIORITY_CLASS[task.priority]
                        }`}
                      >
                        {task.priority === 'HIGH' && <Flame className="w-3 h-3 inline ml-1" />}
                        {PRIORITY_LABEL[task.priority]}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-0.5 tabular-nums">
                    <span>{task.sourceLabel}</span>
                    {(task.startDate || task.dueDate) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                          <Calendar className="w-3 h-3 text-orange-600" />
                          {task.startDate && task.dueDate
                            ? `${task.startDate} تا ${task.dueDate}`
                            : task.dueDate
                            ? `سررسید: ${task.dueDate}`
                            : `شروع: ${task.startDate}`}
                        </span>
                      </>
                    )}
                    {task.assignees.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                          <Users className="w-3 h-3 text-slate-400" />
                          {task.assignees.join('، ')}
                        </span>
                      </>
                    )}
                    {task.reports.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-sky-700">
                          <MessageSquareText className="w-3 h-3" />
                          {formatNumber(task.reports.length, 0)} گزارش ثبت‌شده
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="text-orange-600 font-semibold inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      باز کردن جزئیات و گزارش‌ها
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
