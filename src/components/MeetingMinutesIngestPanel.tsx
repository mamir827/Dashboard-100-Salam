import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FileUp,
  FolderOpen,
  Link2,
  ListChecks,
  Loader2,
  MessageSquareText,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  IngestedReportDraft,
  IngestedTaskDraft,
  MeetingIngestPreview,
  TaskPriority,
  TaskTargetNoteSection,
  TeamRecord,
} from '../types/portfolio';
import { ingestMeetingMinutesWithGemini } from '../services/sheetsApi';
import { formatNumber } from '../utils/formatters';
import { TaskDateField } from './TaskDateField';

export interface MeetingCommitPayload {
  reports: Array<{
    teamId: string;
    createNewTeamName?: string;
    date: string;
    type: string;
    author: string;
    summary: string;
  }>;
  tasks: Array<{
    teamId: string;
    createNewTeamName?: string;
    title: string;
    description: string;
    targetSection: TaskTargetNoteSection;
    priority: TaskPriority;
    assignees: string[];
    dueDate: string;
  }>;
}

export interface MeetingCommitResult {
  savedReportsCount: number;
  savedTasksCount: number;
  affectedTeams: Array<{ id: string; name: string }>;
}

interface MeetingMinutesIngestPanelProps {
  teams: TeamRecord[];
  knownPeople: string[];
  targetTeam?: TeamRecord | null;
  onCommitIngest: (payload: MeetingCommitPayload) => Promise<MeetingCommitResult>;
  onOpenTeamProfile?: (teamId: string, subPage?: 'overview' | 'tasks' | 'reports') => void;
  onOpenTaskManager?: () => void;
  onClose?: () => void;
}

type InputMode = 'url' | 'file' | 'text';
type PreviewFilter = 'all' | 'reports' | 'tasks';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('خطا در خواندن فایل انتخاب‌شده'));
    reader.readAsDataURL(file);
  });
}

const CREATE_NEW_TEAM_VALUE = '__CREATE_NEW_TEAM__';

export function MeetingMinutesIngestPanel({
  teams,
  knownPeople,
  targetTeam,
  onCommitIngest,
  onOpenTeamProfile,
  onOpenTaskManager,
  onClose,
}: MeetingMinutesIngestPanelProps) {
  const [inputMode, setInputMode] = useState<InputMode>('url');
  const [docUrl, setDocUrl] = useState('');
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    base64: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<MeetingIngestPreview | null>(null);
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');
  const [commitResult, setCommitResult] = useState<MeetingCommitResult | null>(null);

  // Per-task assignee input popover state
  const [addingAssigneeTaskId, setAddingAssigneeTaskId] = useState<string | null>(null);
  const [assigneeInputVal, setAssigneeInputVal] = useState('');

  const sortedTeams = useMemo(
    () =>
      [...teams].sort((a, b) => {
        if (a.isStarred !== b.isStarred) return a.isStarred ? -1 : 1;
        return a.name.localeCompare(b.name, 'fa');
      }),
    [teams]
  );

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const base64 = await readFileAsBase64(file);
      setSelectedFile({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'خطا در خواندن فایل');
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCommitResult(null);

    if (inputMode === 'url' && !docUrl.trim()) {
      setError('لطفاً لینک Google Docs یا Google Drive فایل صورت‌جلسه را وارد کنید.');
      return;
    }
    if (inputMode === 'file' && !selectedFile) {
      setError('لطفاً فایل صورت‌جلسه (.docx، .pdf یا .txt) را انتخاب کنید.');
      return;
    }
    if (inputMode === 'text' && !rawText.trim()) {
      setError('لطفاً متن یا رونویس صورت‌جلسه را وارد کنید.');
      return;
    }

    setIsAnalyzing(true);
    try {
      const res = await ingestMeetingMinutesWithGemini({
        url: inputMode === 'url' ? docUrl.trim() : undefined,
        fileBase64: inputMode === 'file' ? selectedFile?.base64 : undefined,
        fileName: inputMode === 'file' ? selectedFile?.name : undefined,
        mimeType: inputMode === 'file' ? selectedFile?.mimeType : undefined,
        rawText: inputMode === 'text' ? rawText.trim() : undefined,
        targetTeamId: targetTeam?.id,
        targetTeamName: targetTeam?.name,
        portfolioTeams: teams,
        knownPeople,
      });

      if (res.reports.length === 0 && res.tasks.length === 0) {
        setError('هوش مصنوعی نتوانست گزارش یا تسک مشخصی از این متن استخراج کند.');
        return;
      }

      setPreview(res);
      setPreviewFilter('all');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'خطا در خواندن و تحلیل صورت‌جلسه با هوش مصنوعی'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const updateReport = (id: string, patch: Partial<IngestedReportDraft>) => {
    setPreview((prev) =>
      prev
        ? {
            ...prev,
            reports: prev.reports.map((r) => (r.id === id ? { ...r, ...patch } : r)),
          }
        : null
    );
  };

  const removeReport = (id: string) => {
    setPreview((prev) =>
      prev
        ? { ...prev, reports: prev.reports.filter((r) => r.id !== id) }
        : null
    );
  };

  const updateTask = (id: string, patch: Partial<IngestedTaskDraft>) => {
    setPreview((prev) =>
      prev
        ? {
            ...prev,
            tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
          }
        : null
    );
  };

  const removeTask = (id: string) => {
    setPreview((prev) =>
      prev ? { ...prev, tasks: prev.tasks.filter((t) => t.id !== id) } : null
    );
  };

  const handleAddAssigneeToTask = (taskId: string, person: string) => {
    const cleaned = person.trim();
    if (!cleaned || !preview) return;
    const task = preview.tasks.find((t) => t.id === taskId);
    if (!task) return;
    if (!task.assignees.includes(cleaned)) {
      updateTask(taskId, { assignees: [...task.assignees, cleaned] });
    }
    setAssigneeInputVal('');
    setAddingAssigneeTaskId(null);
  };

  const handleTeamSelectChange = (
    kind: 'report' | 'task',
    itemId: string,
    selectedValue: string
  ) => {
    if (selectedValue === CREATE_NEW_TEAM_VALUE) {
      if (kind === 'report') {
        updateReport(itemId, { matchedTeamId: '', createNewTeam: true });
      } else {
        updateTask(itemId, { matchedTeamId: '', createNewTeam: true });
      }
      return;
    }

    if (kind === 'report') {
      updateReport(itemId, { matchedTeamId: selectedValue, createNewTeam: false });
    } else {
      updateTask(itemId, { matchedTeamId: selectedValue, createNewTeam: false });
    }
  };

  const includedReports = useMemo(
    () => (preview ? preview.reports.filter((r) => r.included) : []),
    [preview]
  );
  const includedTasks = useMemo(
    () => (preview ? preview.tasks.filter((t) => t.included) : []),
    [preview]
  );

  const unresolvedCount = useMemo(() => {
    const repUnresolved = includedReports.filter(
      (r) => !r.matchedTeamId && !r.createNewTeam
    ).length;
    const taskUnresolved = includedTasks.filter(
      (t) => !t.matchedTeamId && !t.createNewTeam
    ).length;
    return repUnresolved + taskUnresolved;
  }, [includedReports, includedTasks]);

  const affectedTeamsPreviewCount = useMemo(() => {
    const keys = new Set<string>();
    for (const r of includedReports) {
      keys.add(r.matchedTeamId || (r.createNewTeam ? `new:${r.detectedTeamName}` : ''));
    }
    for (const t of includedTasks) {
      keys.add(t.matchedTeamId || (t.createNewTeam ? `new:${t.detectedTeamName}` : ''));
    }
    keys.delete('');
    return keys.size;
  }, [includedReports, includedTasks]);

  const handleCommit = async () => {
    if (!preview) return;
    setError(null);

    if (includedReports.length === 0 && includedTasks.length === 0) {
      setError('حداقل یک گزارش یا یک تسک را برای ثبت نهایی انتخاب کنید.');
      return;
    }

    if (unresolvedCount > 0) {
      setError(
        `${formatNumber(unresolvedCount, 0)} مورد هنوز به هیچ تیمی متصل نشده است. لطفاً تیم مربوط به آن را از منو انتخاب کنید یا گزینه «+ ایجاد تیم جدید» را بزنید.`
      );
      return;
    }

    setIsCommitting(true);
    try {
      const res = await onCommitIngest({
        reports: includedReports.map((r) => ({
          teamId: r.matchedTeamId,
          ...(r.createNewTeam ? { createNewTeamName: r.detectedTeamName } : {}),
          date: r.date.trim() || preview.meetingDate,
          type: r.type.trim() || preview.meetingType,
          author: r.author.trim() || preview.author,
          summary: r.summary.trim(),
        })),
        tasks: includedTasks.map((t) => ({
          teamId: t.matchedTeamId,
          ...(t.createNewTeam ? { createNewTeamName: t.detectedTeamName } : {}),
          title: t.title.trim(),
          description: t.description.trim(),
          targetSection: t.targetSection,
          priority: t.priority,
          assignees: t.assignees,
          dueDate: t.dueDate.trim(),
        })),
      });
      setCommitResult(res);
      setPreview(null);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'خطا در ثبت گزارش‌ها و تسک‌ها'
      );
    } finally {
      setIsCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Surface */}
      <div className="exec-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-orange-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                خواندن صورت‌جلسه و تفکیک هوشمند گزارش و تسک با AI
                {targetTeam ? ` — ویژه «${targetTeam.name}»` : ''}
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                لینک گوگل داکس/درایو، فایل Word/PDF/متنی یا متن صورت‌جلسه (چه تک‌تیمی و چه جلسه پرتفو با چند تیم مختلف) را بگذارید؛ هوش مصنوعی گزارش‌های تحلیلی را از تسک‌های اجرایی جدا کرده و هر مورد را به تیم خودش متصل می‌کند. پیش از ثبت نهایی، می‌توانید تمام موارد را ویرایش یا حذف کنید.
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              title="بستن"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Commit Confirmation Banner */}
        {commitResult && (
          <div className="p-5 bg-emerald-50/90 border border-emerald-200 rounded-2xl space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-extrabold text-emerald-950">
                    ثبت هوشمند با موفقیت انجام شد
                  </div>
                  <p className="text-xs text-emerald-800 mt-0.5 tabular-nums">
                    {formatNumber(commitResult.savedReportsCount, 0)} گزارش در تایم‌لاین جلسات و{' '}
                    {formatNumber(commitResult.savedTasksCount, 0)} تسک در تسک‌منیجر و یادداشت تیم برای{' '}
                    {formatNumber(commitResult.affectedTeams.length, 0)} تیم ذخیره شد.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCommitResult(null)}
                className="text-emerald-700 hover:text-emerald-950 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {commitResult.affectedTeams.map((t) =>
                onOpenTeamProfile ? (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onOpenTeamProfile(t.id, 'reports')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-950 bg-white border border-emerald-200 hover:border-orange-400 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-orange-600" />
                    مشاهده صفحه «{t.name}»
                  </button>
                ) : null
              )}
              {onOpenTaskManager && (
                <button
                  type="button"
                  onClick={onOpenTaskManager}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ListChecks className="w-3.5 h-3.5 text-orange-400" />
                  رفتن به تسک‌منیجر
                </button>
              )}
            </div>
          </div>
        )}

        {/* Step 1: Input Form (shown when not reviewing preview) */}
        {!preview && (
          <form onSubmit={handleAnalyze} className="space-y-4">
            {/* Clean 3-way input selector */}
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setInputMode('url');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  inputMode === 'url'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Link2 className="w-3.5 h-3.5 text-orange-600" />
                لینک گوگل داکس / درایو
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode('file');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  inputMode === 'file'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileUp className="w-3.5 h-3.5 text-orange-600" />
                آپلود فایل (.docx / .pdf / .txt)
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode('text');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  inputMode === 'text'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-orange-600" />
                متن مستقیم صورت‌جلسه
              </button>
            </div>

            {inputMode === 'url' && (
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  لینک فایل صورت‌جلسه (Google Docs یا Google Drive)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  placeholder="https://docs.google.com/document/d/...  or  https://drive.google.com/file/d/..."
                  className="w-full font-mono-ltr text-xs px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
                />
                <p className="text-[11px] text-slate-500">
                  برای خواندن مستقیم از گوگل داکس/درایو، سطح دسترسی لینک فایل روی «Anyone with the link (Viewer)» باشد. اگر فایل خصوصی است، از تب «آپلود فایل» یا «متن مستقیم» استفاده کنید.
                </p>
              </div>
            )}

            {inputMode === 'file' && (
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.csv,.pdf,.docx"
                  onChange={handleFilePick}
                  className="hidden"
                />
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-300 hover:border-orange-500 bg-slate-50/70 hover:bg-orange-50/30 rounded-2xl p-6 text-center transition-colors cursor-pointer"
                >
                  <FileUp className="w-7 h-7 text-orange-600 mx-auto mb-2" />
                  {selectedFile ? (
                    <div className="space-y-1">
                      <p className="text-xs font-extrabold text-slate-900">
                        فایل انتخاب‌شده: {selectedFile.name}
                      </p>
                      <p className="text-[11px] text-emerald-700 font-semibold">
                        آماده تحلیل توسط هوش مصنوعی (برای تغییر فایل کلیک کنید)
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-slate-800">
                        برای انتخاب فایل صورت‌جلسه کلیک کنید
                      </p>
                      <p className="text-[11px] text-slate-500">
                        پشتیبانی از فایل‌های Word (.docx)، فایل متنی (.txt / .md) و PDF
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {inputMode === 'text' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  متن کامل صورت‌جلسه یا رونویس گفتگو
                </label>
                <textarea
                  rows={8}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="متن کامل صورت‌جلسه تک‌تیمی یا جلسه کمیته پرتفوی چندتیمی را اینجا قرار دهید..."
                  className="w-full text-xs sm:text-sm px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600 leading-7 resize-y"
                />
              </div>
            )}

            {error && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-[11px] text-slate-500">
                هوش مصنوعی متن را با فهرست {formatNumber(teams.length, 0)} تیم پرتفوی تطبیق داده و پیش‌نمایش قابل‌ویرایش نمایش می‌دهد.
              </div>
              <button
                type="submit"
                disabled={isAnalyzing}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    در حال خواندن و تفکیک تیم‌ها، گزارش‌ها و تسک‌ها...
                  </>
                ) : (
                  <>
                    <Bot className="w-4 h-4" />
                    تحلیل فایل و نمایش پیش‌نمایش
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Step 2: Interactive Preview & Edit Before Final Commit */}
      {preview && (
        <div className="space-y-4">
          {/* Preview Summary & Metadata Editor */}
          <div className="exec-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1 tabular-nums">
                  <span>پیش‌نمایش قابل ویرایش</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-slate-900">
                    {formatNumber(includedReports.length, 0)} گزارش جلسه
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-orange-700">
                    {formatNumber(includedTasks.length, 0)} تسک اجرایی
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    تعداد تیم‌های شناسایی‌شده: {formatNumber(affectedTeamsPreviewCount, 0)} تیم
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {preview.meetingTitle}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  تحلیل لینک/فایل دیگر
                </button>
                <button
                  type="button"
                  disabled={isCommitting || (includedReports.length === 0 && includedTasks.length === 0)}
                  onClick={handleCommit}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {isCommitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  تایید و ثبت نهایی ({formatNumber(includedReports.length, 0)} گزارش ·{' '}
                  {formatNumber(includedTasks.length, 0)} تسک)
                </button>
              </div>
            </div>

            {/* Editable Meeting Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  تاریخ جلسه
                </label>
                <input
                  type="text"
                  value={preview.meetingDate}
                  onChange={(e) =>
                    setPreview((prev) =>
                      prev ? { ...prev, meetingDate: e.target.value } : null
                    )
                  }
                  className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  نوع جلسه
                </label>
                <input
                  type="text"
                  value={preview.meetingType}
                  onChange={(e) =>
                    setPreview((prev) =>
                      prev ? { ...prev, meetingType: e.target.value } : null
                    )
                  }
                  className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  ثبت‌کننده / دبیر جلسه
                </label>
                <input
                  type="text"
                  value={preview.author}
                  onChange={(e) =>
                    setPreview((prev) =>
                      prev ? { ...prev, author: e.target.value } : null
                    )
                  }
                  className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
                />
              </div>
            </div>

            {/* Preview Filter Segmented Control */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl">
                <button
                  type="button"
                  onClick={() => setPreviewFilter('all')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    previewFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  همه موارد ({formatNumber(preview.reports.length + preview.tasks.length, 0)})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFilter('reports')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    previewFilter === 'reports'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  فقط گزارش‌های جلسات ({formatNumber(preview.reports.length, 0)})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFilter('tasks')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    previewFilter === 'tasks'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  فقط تسک‌ها و مصوبات ({formatNumber(preview.tasks.length, 0)})
                </button>
              </div>

              {unresolvedCount > 0 && (
                <span className="text-xs font-bold text-amber-800">
                  {formatNumber(unresolvedCount, 0)} مورد نیازمند انتخاب تیم مقصد یا ساخت تیم جدید است
                </span>
              )}
            </div>

            {error && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Reports Section */}
          {(previewFilter === 'all' || previewFilter === 'reports') &&
            preview.reports.length > 0 && (
              <div className="exec-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <MessageSquareText className="w-4 h-4 text-sky-600" />
                    <h4 className="text-sm font-extrabold text-slate-900">
                      بخش اول: گزارش‌های جلسه ({formatNumber(preview.reports.length, 0)} مورد)
                    </h4>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    در بخش «گزارش‌های جلسات» هر تیم و تب 1-Moments ذخیره می‌شود
                  </span>
                </div>

                <div className="space-y-3">
                  {preview.reports.map((rep) => {
                    const needsTeam = rep.included && !rep.matchedTeamId && !rep.createNewTeam;
                    return (
                      <div
                        key={rep.id}
                        className={`p-4 rounded-xl border transition-colors space-y-3 ${
                          !rep.included
                            ? 'bg-slate-50/50 border-slate-200/70 opacity-60'
                            : needsTeam
                            ? 'bg-amber-50/40 border-amber-300'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={rep.included}
                              onChange={(e) =>
                                updateReport(rep.id, { included: e.target.checked })
                              }
                              className="w-4 h-4 accent-orange-600 rounded cursor-pointer"
                            />
                            <div className="flex items-center gap-1.5 text-xs">
                              <span className="font-bold text-slate-700">تیم مقصد:</span>
                              <select
                                value={
                                  rep.createNewTeam
                                    ? CREATE_NEW_TEAM_VALUE
                                    : rep.matchedTeamId
                                }
                                onChange={(e) =>
                                  handleTeamSelectChange('report', rep.id, e.target.value)
                                }
                                className={`px-2.5 py-1.5 text-xs font-bold rounded-lg border focus:outline-none focus:border-orange-600 ${
                                  needsTeam
                                    ? 'bg-amber-50 border-amber-400 text-amber-950'
                                    : 'bg-slate-50 border-slate-200 text-slate-900'
                                }`}
                              >
                                <option value="">
                                  — انتخاب تیم (تشخیص AI: {rep.detectedTeamName}) —
                                </option>
                                <option value={CREATE_NEW_TEAM_VALUE}>
                                  + ایجاد تیم جدید با نام «{rep.detectedTeamName}»
                                </option>
                                {sortedTeams.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} ({t.stage})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <span className="text-[11px] text-slate-500">
                              تشخیص متن: {rep.detectedTeamName}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={rep.date}
                              onChange={(e) =>
                                updateReport(rep.id, { date: e.target.value })
                              }
                              placeholder="تاریخ"
                              className="w-28 text-[11px] px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                            />
                            <input
                              type="text"
                              value={rep.type}
                              onChange={(e) =>
                                updateReport(rep.id, { type: e.target.value })
                              }
                              placeholder="نوع جلسه"
                              className="w-28 text-[11px] px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                            />
                            <button
                              type="button"
                              onClick={() => removeReport(rep.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title="حذف این گزارش از پیش‌نمایش"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={4}
                          value={rep.summary}
                          onChange={(e) =>
                            updateReport(rep.id, { summary: e.target.value })
                          }
                          className="w-full text-xs sm:text-sm px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600 leading-7 text-slate-800 resize-y"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          {/* Tasks Section */}
          {(previewFilter === 'all' || previewFilter === 'tasks') &&
            preview.tasks.length > 0 && (
              <div className="exec-card rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-orange-600" />
                    <h4 className="text-sm font-extrabold text-slate-900">
                      بخش دوم: تسک‌ها و مصوبات عملیاتی ({formatNumber(preview.tasks.length, 0)} تسک)
                    </h4>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    در تسک‌منیجر و یادداشت وضعیت هر تیم ثبت و همگام‌سازی دوطرفه می‌شود
                  </span>
                </div>

                <div className="space-y-3">
                  {preview.tasks.map((task) => {
                    const needsTeam = task.included && !task.matchedTeamId && !task.createNewTeam;
                    return (
                      <div
                        key={task.id}
                        className={`p-4 rounded-xl border transition-colors space-y-3 ${
                          !task.included
                            ? 'bg-slate-50/50 border-slate-200/70 opacity-60'
                            : needsTeam
                            ? 'bg-amber-50/40 border-amber-300'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        {/* Task Row 1: Include + Team + Section + Priority + Delete */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="checkbox"
                              checked={task.included}
                              onChange={(e) =>
                                updateTask(task.id, { included: e.target.checked })
                              }
                              className="w-4 h-4 accent-orange-600 rounded cursor-pointer"
                            />
                            <select
                              value={
                                task.createNewTeam
                                  ? CREATE_NEW_TEAM_VALUE
                                  : task.matchedTeamId
                              }
                              onChange={(e) =>
                                handleTeamSelectChange('task', task.id, e.target.value)
                              }
                              className={`px-2.5 py-1 text-xs font-bold rounded-lg border focus:outline-none focus:border-orange-600 ${
                                needsTeam
                                  ? 'bg-amber-50 border-amber-400 text-amber-950'
                                  : 'bg-slate-50 border-slate-200 text-slate-900'
                              }`}
                            >
                              <option value="">
                                — تیم ({task.detectedTeamName}) —
                              </option>
                              <option value={CREATE_NEW_TEAM_VALUE}>
                                + ایجاد تیم «{task.detectedTeamName}»
                              </option>
                              {sortedTeams.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>

                            <select
                              value={task.targetSection}
                              onChange={(e) =>
                                updateTask(task.id, {
                                  targetSection: e.target.value as TaskTargetNoteSection,
                                })
                              }
                              className="px-2 py-1 text-[11px] font-semibold bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                            >
                              <option value="followUpAction">پیگیری باسلام (ما)</option>
                              <option value="teamAction">اقدام تیم استارتاپ</option>
                            </select>

                            <select
                              value={task.priority}
                              onChange={(e) =>
                                updateTask(task.id, {
                                  priority: e.target.value as TaskPriority,
                                })
                              }
                              className="px-2 py-1 text-[11px] font-semibold bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                            >
                              <option value="HIGH">فوری</option>
                              <option value="MEDIUM">متوسط</option>
                              <option value="LOW">عادی</option>
                            </select>
                          </div>

                          <button
                            type="button"
                            onClick={() => removeTask(task.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="حذف این تسک"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Task Row 2: Title + Description */}
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={task.title}
                            onChange={(e) => updateTask(task.id, { title: e.target.value })}
                            placeholder="تیتر کوتاه تسک..."
                            className="w-full text-xs sm:text-sm font-extrabold text-slate-900 px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
                          />
                          <textarea
                            rows={2}
                            value={task.description}
                            onChange={(e) =>
                              updateTask(task.id, { description: e.target.value })
                            }
                            placeholder="سوتیتر و جزییات تکمیلی تسک..."
                            className="w-full text-xs text-slate-700 px-3 py-2 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600 leading-relaxed resize-y"
                          />
                        </div>

                        {/* Task Row 3: Due Date + Assignees */}
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                          <div className="w-56">
                            <TaskDateField
                              value={task.dueDate}
                              onChange={(val) => updateTask(task.id, { dueDate: val })}
                              placeholder="سررسید / مهلت اقدام"
                              compact={true}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 flex-1">
                            <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            {task.assignees.map((person) => (
                              <span
                                key={person}
                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-200 rounded-md text-[11px] font-semibold text-slate-800"
                              >
                                {person}
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateTask(task.id, {
                                      assignees: task.assignees.filter((a) => a !== person),
                                    })
                                  }
                                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}

                            {addingAssigneeTaskId === task.id ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="text"
                                  list={`ingest-people-${task.id}`}
                                  value={assigneeInputVal}
                                  onChange={(e) => setAssigneeInputVal(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAddAssigneeToTask(task.id, assigneeInputVal);
                                    }
                                    if (e.key === 'Escape') {
                                      setAddingAssigneeTaskId(null);
                                      setAssigneeInputVal('');
                                    }
                                  }}
                                  placeholder="نام مسئول..."
                                  autoFocus
                                  className="w-32 text-[11px] px-2 py-1 bg-white border border-orange-400 rounded-lg focus:outline-none"
                                />
                                <datalist id={`ingest-people-${task.id}`}>
                                  {knownPeople.map((p) => (
                                    <option key={p} value={p} />
                                  ))}
                                </datalist>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleAddAssigneeToTask(task.id, assigneeInputVal)
                                  }
                                  className="px-2 py-1 text-[11px] font-bold text-white bg-slate-900 rounded-lg cursor-pointer"
                                >
                                  افزودن
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setAddingAssigneeTaskId(task.id);
                                  setAssigneeInputVal('');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-orange-700 hover:bg-orange-50 rounded-lg transition-colors cursor-pointer"
                              >
                                <UserPlus className="w-3 h-3" />
                                افزودن مسئول
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      )}
    </div>
  );
}
