import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  Loader2,
  Plus,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  MomentRecord,
  TaskPriority,
  TaskTargetNoteSection,
  TeamRecord,
} from '../types/portfolio';
import {
  ExtractedAiTask,
  extractTasksFromReportsWithGemini,
} from '../services/sheetsApi';
import { doesMomentBelongToTeam, formatNumber } from '../utils/formatters';
import { resolveEffectiveNoteTasks } from '../utils/taskSync';
import { TaskDateField } from './TaskDateField';

interface DraftExtractedTask extends ExtractedAiTask {
  teamId: string;
  teamName: string;
  selected: boolean;
}

interface AiTaskExtractModalProps {
  isOpen: boolean;
  teams: TeamRecord[];
  moments: MomentRecord[];
  initialTeamId?: string;
  onClose: () => void;
  onImportTasks: (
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
}

const ALL_REPORTED_TEAMS = '__ALL_REPORTED_TEAMS__';

export function AiTaskExtractModal({
  isOpen,
  teams,
  moments,
  initialTeamId,
  onClose,
  onImportTasks,
}: AiTaskExtractModalProps) {
  const teamsWithReports = useMemo(
    () =>
      teams
        .map((team) => ({
          team,
          moments: moments.filter((m) => doesMomentBelongToTeam(m, team)),
        }))
        .filter((entry) => entry.moments.length > 0)
        .sort((a, b) => b.moments.length - a.moments.length),
    [teams, moments]
  );

  const [selectedTeamId, setSelectedTeamId] = useState<string>(
    () => initialTeamId || teamsWithReports[0]?.team.id || teams[0]?.id || ''
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progressText, setProgressText] = useState<string>('');
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftTasks, setDraftTasks] = useState<DraftExtractedTask[]>([]);
  const [assigneeInputByIdx, setAssigneeInputByIdx] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    if (initialTeamId && teams.some((t) => t.id === initialTeamId)) {
      setSelectedTeamId(initialTeamId);
    } else if (teamsWithReports.length > 0) {
      setSelectedTeamId(teamsWithReports[0].team.id);
    }
    setError(null);
    setProgressText('');
    setDraftTasks([]);
    setAssigneeInputByIdx({});
  }, [isOpen, initialTeamId, teams, teamsWithReports]);

  const isBatchAll = selectedTeamId === ALL_REPORTED_TEAMS;

  const effectiveTeamId = useMemo(() => {
    if (isBatchAll) return ALL_REPORTED_TEAMS;
    if (selectedTeamId && teams.some((t) => t.id === selectedTeamId)) {
      return selectedTeamId;
    }
    return teamsWithReports[0]?.team.id ?? teams[0]?.id ?? '';
  }, [isBatchAll, selectedTeamId, teams, teamsWithReports]);

  const selectedTeam = useMemo(
    () =>
      isBatchAll ? null : teams.find((t) => t.id === effectiveTeamId) ?? null,
    [isBatchAll, teams, effectiveTeamId]
  );

  const teamMoments = useMemo(() => {
    if (isBatchAll) return moments;
    if (!selectedTeam) return [];
    return moments.filter((m) => doesMomentBelongToTeam(m, selectedTeam));
  }, [isBatchAll, moments, selectedTeam]);

  if (!isOpen) return null;

  const handleAnalyze = async () => {
    setError(null);
    setDraftTasks([]);

    const targets = isBatchAll
      ? teamsWithReports.slice(0, 12)
      : selectedTeam
      ? [{ team: selectedTeam, moments: teamMoments }]
      : [];

    if (targets.length === 0 || targets.every((t) => t.moments.length === 0)) {
      setError('هیچ گزارشی برای استخراج تسک در این انتخاب یافت نشد.');
      return;
    }

    setIsAnalyzing(true);
    try {
      const collected: DraftExtractedTask[] = [];
      for (let i = 0; i < targets.length; i++) {
        const entry = targets[i];
        if (entry.moments.length === 0) continue;
        setProgressText(
          isBatchAll
            ? `در حال تحلیل تیم «${entry.team.name}» (${formatNumber(i + 1, 0)} از ${formatNumber(
                targets.length,
                0
              )})...`
            : `در حال خواندن ${formatNumber(entry.moments.length, 0)} گزارش «${entry.team.name}»...`
        );

        const existingTitles = resolveEffectiveNoteTasks(entry.team).map((t) => t.title);
        const extracted = await extractTasksFromReportsWithGemini({
          teamName: entry.team.name,
          stage: entry.team.stage,
          pillar: entry.team.pillar,
          moments: entry.moments.map((m) => ({
            id: m.id,
            date: m.date,
            jalaliDate: m.jalaliDate,
            gregorianDate: m.gregorianDate,
            type: m.type,
            author: m.author,
            counterparty: m.counterparty,
            summary: m.summary,
            nextSteps: m.nextSteps,
          })),
          existingTaskTitles: existingTitles,
        });

        for (const item of extracted) {
          collected.push({
            ...item,
            assignees:
              item.assignees.length > 0
                ? item.assignees
                : entry.team.teamOwner
                ? [entry.team.teamOwner]
                : [],
            teamId: entry.team.id,
            teamName: entry.team.name,
            selected: true,
          });
        }
      }

      setDraftTasks(collected);
      if (collected.length === 0) {
        setError('گزارش‌ها بررسی شد؛ تسک جدید غیرتکراری یافت نشد.');
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'خطا در تحلیل گزارش‌ها با هوش مصنوعی'
      );
    } finally {
      setIsAnalyzing(false);
      setProgressText('');
    }
  };

  const handleImport = async () => {
    const chosen = draftTasks.filter((t) => t.selected && t.title.trim());
    if (chosen.length === 0) return;

    setIsImporting(true);
    try {
      const groupedByTeam = new Map<string, DraftExtractedTask[]>();
      for (const t of chosen) {
        const arr = groupedByTeam.get(t.teamId) ?? [];
        arr.push(t);
        groupedByTeam.set(t.teamId, arr);
      }

      for (const [tId, list] of groupedByTeam.entries()) {
        await onImportTasks(
          tId,
          list.map((t) => ({
            title: t.title.trim(),
            description: t.description.trim(),
            priority: t.priority,
            dueDate: t.dueDate.trim() || undefined,
            assignees: t.assignees,
            targetSection: t.targetSection,
          }))
        );
      }

      setDraftTasks([]);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره تسک‌های استخراج‌شده');
    } finally {
      setIsImporting(false);
    }
  };

  const selectedCount = draftTasks.filter((t) => t.selected).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="استخراج هوشمند تسک از گزارش‌ها با AI"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/75 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                استخراج هوشمند تسک از گزارش‌ها با AI
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                تحلیل کامل گزارش‌های جلسات و تبدیل آن‌ها به تسک‌های ساختاریافته با تیتر، سوتیتر، مسئول و سررسید
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-xl cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Team Picker & Trigger */}
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-end justify-between gap-3 bg-white">
          <div className="flex-1 min-w-[240px]">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              انتخاب تیم یا تحلیل دسته‌جمعی تیم‌های دارای گزارش
            </label>
            <select
              value={effectiveTeamId}
              onChange={(e) => {
                setSelectedTeamId(e.target.value);
                setDraftTasks([]);
                setError(null);
              }}
              className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
            >
              {teamsWithReports.length > 1 && (
                <option value={ALL_REPORTED_TEAMS}>
                  تحلیل دسته‌جمعی تیم‌های دارای گزارش (تا ۱۲ تیم اول از{' '}
                  {formatNumber(teamsWithReports.length, 0)} تیم)
                </option>
              )}
              {teamsWithReports.map(({ team, moments: mList }) => (
                <option key={team.id} value={team.id}>
                  {team.name} ({formatNumber(mList.length, 0)} گزارش ثبت‌شده)
                </option>
              ))}
              {teams
                .filter((t) => !teamsWithReports.some((r) => r.team.id === t.id))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} (بدون گزارش)
                  </option>
                ))}
            </select>
          </div>

          <button
            type="button"
            disabled={isAnalyzing || (!isBatchAll && !selectedTeam)}
            onClick={handleAnalyze}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAnalyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {isAnalyzing
              ? progressText || 'در حال خواندن گزارش‌ها...'
              : isBatchAll
              ? 'استخراج هوشمند از تیم‌های دارای گزارش'
              : `استخراج تسک از ${formatNumber(teamMoments.length, 0)} گزارش`}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {draftTasks.length === 0 && !isAnalyzing ? (
            <div className="py-12 text-center space-y-2 text-slate-500">
              <p className="text-sm font-bold text-slate-800">
                تیم موردنظر (یا تحلیل دسته‌جمعی) را انتخاب کنید و دکمه استخراج را بزنید
              </p>
              <p className="text-xs max-w-xl mx-auto leading-relaxed">
                در حال حاضر{' '}
                <strong className="text-slate-900">
                  {formatNumber(teamsWithReports.length, 0)} تیم
                </strong>{' '}
                دارای گزارش جلسه هستند. هوش مصنوعی متن کامل گزارش‌ها را می‌خواند و تسک‌ها را با تیتر کوتاه، سوتیتر توضیحی، افراد مسئول و سررسید می‌سازد.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {draftTasks.map((item, idx) => (
                <div
                  key={idx}
                  className={`p-4 rounded-2xl border transition-all space-y-3 ${
                    item.selected
                      ? 'bg-white border-orange-300 shadow-2xs'
                      : 'bg-slate-50/70 border-slate-200 opacity-65'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftTasks((prev) =>
                          prev.map((d, i) =>
                            i === idx ? { ...d, selected: !d.selected } : d
                          )
                        )
                      }
                      className={`mt-1 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                        item.selected
                          ? 'bg-orange-600 border-orange-600 text-white'
                          : 'bg-white border-slate-300 text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>

                    <div className="flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200 rounded-lg">
                          {item.teamName}
                        </span>
                        {item.sourceMomentRef && (
                          <span className="text-[11px] text-slate-400">
                            منبع: {item.sourceMomentRef}
                          </span>
                        )}
                      </div>

                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) =>
                          setDraftTasks((prev) =>
                            prev.map((d, i) =>
                              i === idx ? { ...d, title: e.target.value } : d
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-sm font-extrabold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                      />

                      <textarea
                        rows={2}
                        value={item.description}
                        onChange={(e) =>
                          setDraftTasks((prev) =>
                            prev.map((d, i) =>
                              i === idx ? { ...d, description: e.target.value } : d
                            )
                          )
                        }
                        placeholder="سوتیتر و توضیح تسک..."
                        className="w-full px-2.5 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600 resize-y"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-[11px]">
                        <div className="sm:col-span-3">
                          <select
                            value={item.targetSection}
                            onChange={(e) =>
                              setDraftTasks((prev) =>
                                prev.map((d, i) =>
                                  i === idx
                                    ? {
                                        ...d,
                                        targetSection: e.target
                                          .value as TaskTargetNoteSection,
                                      }
                                    : d
                                )
                              )
                            }
                            className="w-full px-2 py-1.5 font-semibold bg-amber-50 border border-amber-200 text-amber-900 rounded-xl"
                          >
                            <option value="followUpAction">یادداشت: پیگیری باسلام</option>
                            <option value="teamAction">یادداشت: اقدام تیم</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <select
                            value={item.priority}
                            onChange={(e) =>
                              setDraftTasks((prev) =>
                                prev.map((d, i) =>
                                  i === idx
                                    ? { ...d, priority: e.target.value as TaskPriority }
                                    : d
                                )
                              )
                            }
                            className="w-full px-2 py-1.5 font-semibold bg-slate-100 border border-slate-200 text-slate-800 rounded-xl"
                          >
                            <option value="HIGH">فوری</option>
                            <option value="MEDIUM">متوسط</option>
                            <option value="LOW">عادی</option>
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <TaskDateField
                            value={item.dueDate}
                            onChange={(nextDue) =>
                              setDraftTasks((prev) =>
                                prev.map((d, i) =>
                                  i === idx ? { ...d, dueDate: nextDue } : d
                                )
                              )
                            }
                            placeholder="سررسید..."
                            showPresets={false}
                            compact
                          />
                        </div>

                        <div className="sm:col-span-4 flex flex-wrap items-center gap-1">
                          {item.assignees.map((person) => (
                            <span
                              key={person}
                              className="inline-flex items-center gap-1 px-2 py-1 bg-sky-50 border border-sky-200 text-sky-900 rounded-lg font-semibold"
                            >
                              <Users className="w-3 h-3" />
                              {person}
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftTasks((prev) =>
                                    prev.map((d, i) =>
                                      i === idx
                                        ? {
                                            ...d,
                                            assignees: d.assignees.filter(
                                              (a) => a !== person
                                            ),
                                          }
                                        : d
                                    )
                                  )
                                }
                                className="hover:text-red-600 cursor-pointer"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </span>
                          ))}
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              value={assigneeInputByIdx[idx] ?? ''}
                              onChange={(e) =>
                                setAssigneeInputByIdx((p) => ({
                                  ...p,
                                  [idx]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const name = (assigneeInputByIdx[idx] ?? '').trim();
                                  if (!name) return;
                                  setDraftTasks((prev) =>
                                    prev.map((d, i) =>
                                      i === idx && !d.assignees.includes(name)
                                        ? { ...d, assignees: [...d.assignees, name] }
                                        : d
                                    )
                                  );
                                  setAssigneeInputByIdx((p) => ({ ...p, [idx]: '' }));
                                }
                              }}
                              placeholder="+ نفر"
                              className="w-20 px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const name = (assigneeInputByIdx[idx] ?? '').trim();
                                if (!name) return;
                                setDraftTasks((prev) =>
                                  prev.map((d, i) =>
                                    i === idx && !d.assignees.includes(name)
                                      ? { ...d, assignees: [...d.assignees, name] }
                                      : d
                                  )
                                );
                                setAssigneeInputByIdx((p) => ({ ...p, [idx]: '' }));
                              }}
                              className="p-1 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        {draftTasks.length > 0 && (
          <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-600 tabular-nums">
              {formatNumber(selectedCount, 0)} تسک انتخاب شده برای ثبت دوطرفه در تسک‌منیجر و یادداشت تیم
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={isImporting || selectedCount === 0}
                onClick={handleImport}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl disabled:opacity-50 cursor-pointer"
              >
                {isImporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                افزودن {formatNumber(selectedCount, 0)} تسک
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
