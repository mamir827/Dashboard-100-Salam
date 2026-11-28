import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckSquare,
  ClipboardCheck,
  Loader2,
  MapPin,
  Pencil,
  RefreshCw,
  StickyNote,
  X,
} from 'lucide-react';
import {
  MomentRecord,
  TaskTargetNoteSection,
  TeamRecord,
  TeamStatusNote,
  TeamTaskItem,
} from '../types/portfolio';
import { analyzeTeamStatusWithGemini } from '../services/sheetsApi';
import { formatNumber, generateId } from '../utils/formatters';
import {
  resolveEffectiveNoteTasks,
  syncStatusNoteFromTasks,
  syncTasksFromStatusNote,
} from '../utils/taskSync';

interface TeamStatusStickyNoteProps {
  team: TeamRecord;
  teamMoments: MomentRecord[];
  onSaveStatusNote: (note: TeamStatusNote, tasks?: TeamTaskItem[]) => Promise<void>;
  onOpenTask?: (task: TeamTaskItem) => void;
  onJumpToMoments?: () => void;
  onOpenTaskManager?: () => void;
}

export function TeamStatusStickyNote({
  team,
  teamMoments,
  onSaveStatusNote,
  onOpenTask,
  onJumpToMoments,
  onOpenTaskManager,
}: TeamStatusStickyNoteProps) {
  const statusNote = team.statusNote;
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSavingManual, setIsSavingManual] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editCurrentStatus, setEditCurrentStatus] = useState(statusNote?.currentStatus ?? '');
  const [editTeamAction, setEditTeamAction] = useState(statusNote?.teamAction ?? '');
  const [editFollowUpAction, setEditFollowUpAction] = useState(
    statusNote?.followUpAction ?? ''
  );

  useEffect(() => {
    setEditCurrentStatus(statusNote?.currentStatus ?? '');
    setEditTeamAction(statusNote?.teamAction ?? '');
    setEditFollowUpAction(statusNote?.followUpAction ?? '');
    setIsEditing(false);
    setError(null);
  }, [team.id, statusNote]);

  const hasNoteContent = Boolean(
    statusNote &&
      (statusNote.currentStatus.trim() ||
        statusNote.teamAction.trim() ||
        statusNote.followUpAction.trim())
  );

  const newMomentsCount =
    statusNote?.analyzedMomentsCount !== undefined
      ? Math.max(0, teamMoments.length - statusNote.analyzedMomentsCount)
      : 0;

  const handleAnalyzeClick = async () => {
    setError(null);
    if (teamMoments.length === 0) {
      setError(
        'هنوز گزارشی برای این تیم ثبت نشده است. ابتدا در بخش «گزارش جلسه / تماس» پایین صفحه، گزارش‌های تیم را وارد کنید.'
      );
      return;
    }

    setIsAnalyzing(true);
    try {
      const pendingObligations = (team.contract?.partnerObligations ?? [])
        .filter((o) => o.status !== 'DONE')
        .map((o) => o.text);

      const generated = await analyzeTeamStatusWithGemini({
        teamName: team.name,
        stage: team.stage,
        pillar: team.pillar,
        source: team.source,
        moments: teamMoments.map((m) => ({
          date: m.date,
          jalaliDate: m.jalaliDate,
          gregorianDate: m.gregorianDate,
          type: m.type,
          author: m.author,
          counterparty: m.counterparty,
          summary: m.summary,
          nextSteps: m.nextSteps,
        })),
        contractSummary: team.contract?.summary,
        pendingObligations,
      });

      const syncedTasks = syncTasksFromStatusNote(team.tasks, generated);
      await onSaveStatusNote(generated, syncedTasks);
      setIsEditing(false);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'خطا در تحلیل گزارش‌های تیم با هوش مصنوعی'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveManualClick = async () => {
    setError(null);
    setIsSavingManual(true);
    try {
      const updatedNote: TeamStatusNote = {
        currentStatus: editCurrentStatus.trim(),
        teamAction: editTeamAction.trim(),
        followUpAction: editFollowUpAction.trim(),
        analyzedMomentsCount: statusNote?.analyzedMomentsCount ?? teamMoments.length,
        updatedAt: new Date().toLocaleDateString('fa-IR', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      const syncedTasks = syncTasksFromStatusNote(team.tasks, updatedNote);
      await onSaveStatusNote(updatedNote, syncedTasks);
      setIsEditing(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره یادداشت وضعیت تیم');
    } finally {
      setIsSavingManual(false);
    }
  };

  const noteTasks = resolveEffectiveNoteTasks(team);
  const teamActionTasks = noteTasks.filter((t) => t.targetSection === 'teamAction');
  const followUpTasks = noteTasks.filter((t) => t.targetSection === 'followUpAction');

  const handleToggleChecklistTask = async (taskId: string) => {
    const linkedTrackers = (team.tasks ?? []).filter(
      (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
    );
    const updatedNoteTasks: TeamTaskItem[] = noteTasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            status: t.status === 'DONE' ? 'PENDING' : 'DONE',
            updatedAt: new Date().toISOString(),
          }
        : t
    );
    const mergedTasks = [...updatedNoteTasks, ...linkedTrackers];
    const nextNote = syncStatusNoteFromTasks(statusNote, mergedTasks, teamMoments.length);
    await onSaveStatusNote(nextNote, mergedTasks);
  };

  const [quickAddSection, setQuickAddSection] = useState<TaskTargetNoteSection | null>(null);
  const [quickAddTitle, setQuickAddTitle] = useState('');

  const handleQuickAddSubmit = async (section: TaskTargetNoteSection) => {
    const title = quickAddTitle.trim();
    if (!title) return;
    const linkedTrackers = (team.tasks ?? []).filter(
      (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
    );
    const newItem: TeamTaskItem = {
      id: generateId('task'),
      title,
      status: 'PENDING',
      priority: section === 'followUpAction' ? 'HIGH' : 'MEDIUM',
      targetSection: section,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const mergedTasks = [newItem, ...noteTasks, ...linkedTrackers];
    const nextNote = syncStatusNoteFromTasks(statusNote, mergedTasks, teamMoments.length);
    await onSaveStatusNote(nextNote, mergedTasks);
    setQuickAddTitle('');
    setQuickAddSection(null);
  };

  return (
    <section
      aria-label="یادداشت آخرین وضعیت تیم و موارد پیگیری"
      className="relative paper-note-surface rounded-2xl overflow-hidden print-break-inside-avoid"
    >
      {/* Tactile Masking Tape Strip */}
      <div
        aria-hidden="true"
        className="w-28 h-2.5 bg-amber-200/75 border-x border-b border-amber-300/70 rounded-b-md mx-auto"
      />

      {/* Sticky Note Header */}
      <div className="px-6 pt-3 pb-4 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <StickyNote className="w-4 h-4 text-amber-700 shrink-0" />
            <h2 className="text-sm sm:text-base font-extrabold text-amber-950">
              یادداشت خلاصه آخرین وضعیت تیم و پیگیری‌ها
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-amber-900/75">
            <span>
              تعداد گزارش‌های ثبت‌شده:{' '}
              <strong className="tabular-nums text-amber-950">
                {formatNumber(teamMoments.length, 0)}
              </strong>
            </span>
            {statusNote?.updatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>آخرین تحلیل: {statusNote.updatedAt}</span>
              </>
            )}
            {newMomentsCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-orange-700">
                  {formatNumber(newMomentsCount, 0)} گزارش جدید پس از آخرین تحلیل ثبت شده است
                </span>
              </>
            )}
          </div>
        </div>

        {/* Sticky Note Actions */}
        <div className="no-print flex flex-wrap items-center gap-2">
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditCurrentStatus(statusNote?.currentStatus ?? '');
                  setEditTeamAction(statusNote?.teamAction ?? '');
                  setEditFollowUpAction(statusNote?.followUpAction ?? '');
                  setIsEditing(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white/90 border border-amber-300 hover:bg-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                انصراف
              </button>
              <button
                type="button"
                disabled={isSavingManual}
                onClick={handleSaveManualClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {isSavingManual ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                ذخیره یادداشت
              </button>
            </>
          ) : (
            <>
              {onOpenTaskManager && (
                <button
                  type="button"
                  onClick={onOpenTaskManager}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white/90 border border-amber-300/90 hover:bg-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-orange-600" />
                  مشاهده در تسک‌منیجر
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white/90 border border-amber-300/90 hover:bg-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-amber-700" />
                ویرایش دستی یادداشت
              </button>

              <button
                type="button"
                disabled={isAnalyzing}
                onClick={handleAnalyzeClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              >
                {isAnalyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : hasNoteContent ? (
                  <RefreshCw className="w-3.5 h-3.5" />
                ) : (
                  <Bot className="w-3.5 h-3.5" />
                )}
                {isAnalyzing
                  ? 'در حال خواندن گزارش‌ها...'
                  : hasNoteContent
                  ? 'به‌روزرسانی تحلیل گزارش‌ها با AI'
                  : 'تحلیل گزارش‌ها با AI'}
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          {teamMoments.length === 0 && onJumpToMoments && (
            <button
              type="button"
              onClick={onJumpToMoments}
              className="px-2.5 py-1 text-xs font-semibold text-red-800 bg-white border border-red-200 hover:bg-red-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              رفتن به بخش گزارش‌ها
            </button>
          )}
        </div>
      )}

      {/* Body */}
      {isEditing ? (
        <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <MapPin className="w-3.5 h-3.5 text-orange-600" />
              الان تیم در چه نقطه‌ای است؟
            </label>
            <textarea
              rows={4}
              value={editCurrentStatus}
              onChange={(e) => setEditCurrentStatus(e.target.value)}
              placeholder="جمع‌بندی آخرین وضعیت فعلی تیم..."
              className="w-full text-xs sm:text-sm p-3 bg-white border border-amber-300 rounded-xl focus:outline-none focus:border-orange-600 leading-6 text-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <CheckSquare className="w-3.5 h-3.5 text-emerald-700" />
              کاری که تیم باید انجام دهد:
            </label>
            <textarea
              rows={4}
              value={editTeamAction}
              onChange={(e) => setEditTeamAction(e.target.value)}
              placeholder="اقدامات و تحویل‌دادنی‌های پیش‌روی تیم..."
              className="w-full text-xs sm:text-sm p-3 bg-white border border-amber-300 rounded-xl focus:outline-none focus:border-orange-600 leading-6 text-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <ClipboardCheck className="w-3.5 h-3.5 text-red-700" />
              موردی که ما باید پیگیری کنیم:
            </label>
            <textarea
              rows={4}
              value={editFollowUpAction}
              onChange={(e) => setEditFollowUpAction(e.target.value)}
              placeholder="موارد باز، ددلاین‌ها و نکات نیازمند پیگیری از سمت باسلام..."
              className="w-full text-xs sm:text-sm p-3 bg-white border border-amber-300 rounded-xl focus:outline-none focus:border-orange-600 leading-6 text-slate-900"
            />
          </div>
        </div>
      ) : hasNoteContent ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-amber-200/80">
          {/* 1. Current Point */}
          <div className="p-6 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
              <MapPin className="w-4 h-4 text-orange-600 shrink-0" />
              <span>نقطه فعلی و آخرین وضعیت تیم</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-800 leading-7 whitespace-pre-line">
              {statusNote?.currentStatus || '—'}
            </p>
          </div>

          {/* 2. Team Next Action */}
          <div className="p-6 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>کاری که تیم الان باید انجام دهد</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuickAddSection(quickAddSection === 'teamAction' ? null : 'teamAction');
                  setQuickAddTitle('');
                }}
                className="no-print text-[11px] font-semibold text-amber-800 hover:text-orange-700 cursor-pointer"
              >
                + افزودن تسک
              </button>
            </div>

            {quickAddSection === 'teamAction' && (
              <div className="no-print flex items-center gap-1.5">
                <input
                  type="text"
                  value={quickAddTitle}
                  onChange={(e) => setQuickAddTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickAddSubmit('teamAction');
                    }
                  }}
                  placeholder="عنوان اقدام تیم..."
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-orange-600"
                />
                <button
                  type="button"
                  onClick={() => handleQuickAddSubmit('teamAction')}
                  className="px-2.5 py-1.5 text-[11px] font-bold text-white bg-slate-900 rounded-lg cursor-pointer"
                >
                  ثبت
                </button>
              </div>
            )}

            {teamActionTasks.length > 0 ? (
              <ul className="space-y-2">
                {teamActionTasks.map((t) => {
                  const done = t.status === 'DONE';
                  return (
                    <li key={t.id} className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleChecklistTask(t.id)}
                        className={`no-print mt-1 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                          done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white border-amber-400 hover:border-orange-600 text-transparent'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <div
                        onClick={() => onOpenTask?.(t)}
                        className={`space-y-0.5 min-w-0 flex-1 ${
                          onOpenTask ? 'cursor-pointer group/stask' : ''
                        }`}
                      >
                        <div
                          className={`text-xs sm:text-sm leading-6 font-semibold ${
                            done
                              ? 'line-through text-slate-400'
                              : 'text-slate-800 group-hover/stask:text-orange-700'
                          }`}
                        >
                          {t.title}
                          {t.dueDate && (
                            <span className="text-[11px] font-medium text-amber-800 mr-1.5 tabular-nums">
                              ({t.dueDate})
                            </span>
                          )}
                        </div>
                        {t.description && (
                          <p className="text-[11px] text-amber-900/75 leading-5 line-clamp-2">
                            {t.description}
                          </p>
                        )}
                        {((t.assignees && t.assignees.length > 0) ||
                          (t.reports && t.reports.length > 0)) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            {t.assignees?.map((a) => (
                              <span
                                key={a}
                                className="px-1.5 py-0.5 bg-white/80 border border-amber-200 rounded text-amber-950 font-semibold"
                              >
                                {a}
                              </span>
                            ))}
                            {t.reports && t.reports.length > 0 && (
                              <span className="px-1.5 py-0.5 bg-sky-50 border border-sky-200 rounded text-sky-900 font-semibold tabular-nums">
                                {formatNumber(t.reports.length, 0)} گزارش
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs sm:text-sm text-slate-800 leading-7 whitespace-pre-line">
                {statusNote?.teamAction || '—'}
              </p>
            )}
          </div>

          {/* 3. Basalam Follow-up */}
          <div className="p-6 space-y-2.5 bg-amber-100/35">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                <ClipboardCheck className="w-4 h-4 text-red-700 shrink-0" />
                <span>مواردی که باید از تیم پیگیری کنیم</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuickAddSection(
                    quickAddSection === 'followUpAction' ? null : 'followUpAction'
                  );
                  setQuickAddTitle('');
                }}
                className="no-print text-[11px] font-semibold text-amber-800 hover:text-orange-700 cursor-pointer"
              >
                + افزودن پیگیری
              </button>
            </div>

            {quickAddSection === 'followUpAction' && (
              <div className="no-print flex items-center gap-1.5">
                <input
                  type="text"
                  value={quickAddTitle}
                  onChange={(e) => setQuickAddTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickAddSubmit('followUpAction');
                    }
                  }}
                  placeholder="مورد پیگیری باسلام..."
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-orange-600"
                />
                <button
                  type="button"
                  onClick={() => handleQuickAddSubmit('followUpAction')}
                  className="px-2.5 py-1.5 text-[11px] font-bold text-white bg-slate-900 rounded-lg cursor-pointer"
                >
                  ثبت
                </button>
              </div>
            )}

            {followUpTasks.length > 0 ? (
              <ul className="space-y-2">
                {followUpTasks.map((t) => {
                  const done = t.status === 'DONE';
                  return (
                    <li key={t.id} className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleChecklistTask(t.id)}
                        className={`no-print mt-1 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                          done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white border-amber-400 hover:border-orange-600 text-transparent'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <div
                        onClick={() => onOpenTask?.(t)}
                        className={`space-y-0.5 min-w-0 flex-1 ${
                          onOpenTask ? 'cursor-pointer group/stask' : ''
                        }`}
                      >
                        <div
                          className={`text-xs sm:text-sm leading-6 font-semibold ${
                            done
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 group-hover/stask:text-orange-700'
                          }`}
                        >
                          {t.title}
                          {t.dueDate && (
                            <span className="text-[11px] font-medium text-amber-800 mr-1.5 tabular-nums">
                              ({t.dueDate})
                            </span>
                          )}
                        </div>
                        {t.description && (
                          <p className="text-[11px] text-amber-900/75 leading-5 line-clamp-2">
                            {t.description}
                          </p>
                        )}
                        {((t.assignees && t.assignees.length > 0) ||
                          (t.reports && t.reports.length > 0)) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            {t.assignees?.map((a) => (
                              <span
                                key={a}
                                className="px-1.5 py-0.5 bg-white/80 border border-amber-200 rounded text-amber-950 font-semibold"
                              >
                                {a}
                              </span>
                            ))}
                            {t.reports && t.reports.length > 0 && (
                              <span className="px-1.5 py-0.5 bg-sky-50 border border-sky-200 rounded text-sky-900 font-semibold tabular-nums">
                                {formatNumber(t.reports.length, 0)} گزارش
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs sm:text-sm text-slate-900 leading-7 whitespace-pre-line font-medium">
                {statusNote?.followUpAction || '—'}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="px-6 py-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-sm font-bold text-amber-950">
              {teamMoments.length > 0
                ? `${formatNumber(teamMoments.length, 0)} گزارش برای «${team.name}» ثبت شده است؛ هنوز یادداشت وضعیت ساخته نشده است.`
                : `هنوز گزارشی برای «${team.name}» ثبت نشده است.`}
            </p>
            <p className="text-xs text-amber-900/80 leading-relaxed">
              {teamMoments.length > 0
                ? 'با کلیک روی «تحلیل گزارش‌ها با AI»، هوش مصنوعی تمام گزارش‌های ثبت‌شده این تیم را می‌خواند و نقطه فعلی، کارهای پیش‌روی تیم و موارد پیگیری را روی این کاغذ یادداشت می‌نویسد.'
                : 'ابتدا گزارش جلسات و تعاملات این تیم را در بخش گزارش‌ها ثبت کنید تا AI بتواند آخرین وضعیت و موارد پیگیری را خلاصه کند، یا همین حالا به صورت دستی یادداشت بنویسید.'}
            </p>
          </div>

          <div className="no-print flex items-center gap-2">
            {teamMoments.length === 0 && onJumpToMoments && (
              <button
                type="button"
                onClick={onJumpToMoments}
                className="px-3.5 py-2 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100/50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                ثبت اولین گزارش تیم
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
