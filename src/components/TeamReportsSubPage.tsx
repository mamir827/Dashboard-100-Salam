import { useMemo, useState } from 'react';
import {
  Calendar,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { MomentRecord, TeamRecord } from '../types/portfolio';
import { formatNumber } from '../utils/formatters';
import {
  MeetingCommitPayload,
  MeetingCommitResult,
  MeetingMinutesIngestPanel,
} from './MeetingMinutesIngestPanel';

interface TeamReportsSubPageProps {
  team: TeamRecord;
  allTeams: TeamRecord[];
  teamMoments: MomentRecord[];
  knownPeople: string[];
  onAddMoment: (payload: {
    teamId: string;
    teamName: string;
    date: string;
    type: string;
    author: string;
    summary: string;
    nextSteps: string;
  }) => Promise<void>;
  onCommitMeetingIngest: (payload: MeetingCommitPayload) => Promise<MeetingCommitResult>;
  onOpenTeamProfile?: (teamId: string, subPage?: 'overview' | 'tasks' | 'reports') => void;
  onOpenTaskManager?: () => void;
}

export function TeamReportsSubPage({
  team,
  allTeams,
  teamMoments,
  knownPeople,
  onAddMoment,
  onCommitMeetingIngest,
  onOpenTeamProfile,
  onOpenTaskManager,
}: TeamReportsSubPageProps) {
  const [showManualForm, setShowManualForm] = useState(false);
  const [showAiIngest, setShowAiIngest] = useState(false);

  const [momentType, setMomentType] = useState('جلسه هفتگی');
  const [momentAuthor, setMomentAuthor] = useState('تیم سرمایه‌گذاری');
  const [momentDate, setMomentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [momentSummary, setMomentSummary] = useState('');
  const [momentNextSteps, setMomentNextSteps] = useState('');
  const [isAddingMoment, setIsAddingMoment] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const distinctTypes = useMemo(() => {
    const set = new Set<string>();
    for (const m of teamMoments) {
      if (m.type.trim()) set.add(m.type.trim());
    }
    return Array.from(set);
  }, [teamMoments]);

  const filteredMoments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teamMoments.filter((m) => {
      if (typeFilter !== 'ALL' && m.type.trim() !== typeFilter) return false;
      if (!q) return true;
      return (
        m.summary.toLowerCase().includes(q) ||
        (m.nextSteps ?? '').toLowerCase().includes(q) ||
        m.author.toLowerCase().includes(q) ||
        m.type.toLowerCase().includes(q)
      );
    });
  }, [teamMoments, typeFilter, searchQuery]);

  const handleMomentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!momentSummary.trim()) return;
    setIsAddingMoment(true);
    try {
      await onAddMoment({
        teamId: team.id,
        teamName: team.name,
        date: momentDate,
        type: momentType,
        author: momentAuthor.trim() || 'تیم سرمایه‌گذاری',
        summary: momentSummary.trim(),
        nextSteps: momentNextSteps.trim(),
      });
      setMomentSummary('');
      setMomentNextSteps('');
      setShowManualForm(false);
    } finally {
      setIsAddingMoment(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <section className="exec-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1 tabular-nums">
            <span>{formatNumber(teamMoments.length, 0)} گزارش ثبت‌شده</span>
            <span aria-hidden="true">·</span>
            <span>همگام‌سازی مستقیم با تب 1-Moments</span>
          </div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
            گزارش‌های جلسات و تعاملات «{team.name}»
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            آرشیو گزارش‌های جلسات، تماس‌ها و تحلیل‌های تیم به صورت مجزا از لیست تسک‌ها
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowAiIngest((prev) => !prev);
              setShowManualForm(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showAiIngest
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200/80'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-orange-500" />
            {showAiIngest ? 'بستن ورود با AI' : 'خواندن فایل / لینک صورت‌جلسه با AI'}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowManualForm((prev) => !prev);
              setShowAiIngest(false);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showManualForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {showManualForm ? 'بستن فرم ثبت' : 'ثبت گزارش جدید'}
          </button>
        </div>
      </section>

      {/* AI Meeting Minutes Reader scoped to this team (with multi-team auto-routing still active!) */}
      {showAiIngest && (
        <MeetingMinutesIngestPanel
          teams={allTeams}
          knownPeople={knownPeople}
          targetTeam={team}
          onCommitIngest={onCommitMeetingIngest}
          onOpenTeamProfile={onOpenTeamProfile}
          onOpenTaskManager={onOpenTaskManager}
          onClose={() => setShowAiIngest(false)}
        />
      )}

      {/* Manual Report Composer */}
      {showManualForm && (
        <form
          onSubmit={handleMomentSubmit}
          className="exec-card rounded-2xl p-5 space-y-3.5 border-orange-200/80"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-3">
            <MessageSquarePlus className="w-4 h-4 text-orange-600" />
            <span>ثبت گزارش جلسه یا تماس جدید برای «{team.name}»</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ</label>
              <input
                type="date"
                dir="ltr"
                value={momentDate}
                onChange={(e) => setMomentDate(e.target.value)}
                className="w-full font-mono-ltr text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                نوع تعامل
              </label>
              <select
                value={momentType}
                onChange={(e) => setMomentType(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
              >
                <option value="جلسه هفتگی">جلسه هفتگی</option>
                <option value="تماس پیگیری">تماس پیگیری</option>
                <option value="کمیته سرمایه‌گذاری">کمیته سرمایه‌گذاری</option>
                <option value="گزارش عملکرد">گزارش عملکرد</option>
                <option value="سایر">سایر</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                ثبت‌کننده
              </label>
              <input
                type="text"
                value={momentAuthor}
                onChange={(e) => setMomentAuthor(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-bold text-slate-600">
                متن و خلاصه گزارش *
              </label>
              <span className="text-[11px] text-slate-400">
                برای بند جدید Enter بزنید
              </span>
            </div>
            <textarea
              rows={5}
              required
              value={momentSummary}
              onChange={(e) => setMomentSummary(e.target.value)}
              placeholder="شرح مذاکرات، آمار مطرح‌شده، چالش‌ها و جمع‌بندی جلسه..."
              className="w-full text-xs sm:text-sm px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600 leading-relaxed resize-y"
            />
          </div>

          <div className="flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-bold text-slate-600 mb-1">
                جمع‌بندی اقدامات بعدی (اختیاری)
              </label>
              <textarea
                rows={2}
                value={momentNextSteps}
                onChange={(e) => setMomentNextSteps(e.target.value)}
                placeholder="بندهای اقدام بعدی ذکرشده در جلسه..."
                className="w-full text-xs px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600 leading-relaxed resize-y"
              />
            </div>

            <button
              type="submit"
              disabled={isAddingMoment}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {isAddingMoment ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <MessageSquarePlus className="w-4 h-4" />
              )}
              ثبت گزارش در شیت
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      {teamMoments.length > 0 && (
        <div className="exec-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="text-xs font-semibold px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
            >
              <option value="ALL">همه انواع گزارش</option>
              {distinctTypes.map((tp) => (
                <option key={tp} value={tp}>
                  {tp}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در متن گزارش‌ها و ثبت‌کننده..."
              className="w-full pr-9 pl-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-orange-600"
            />
          </div>
        </div>
      )}

      {/* Timeline List */}
      {filteredMoments.length === 0 ? (
        <div className="exec-card rounded-2xl py-14 px-6 text-center space-y-3">
          <MessageSquareText className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            {teamMoments.length === 0
              ? `هنوز گزارشی برای «${team.name}» ثبت نشده است.`
              : 'گزارشی با این فیلتر جستجو یافت نشد.'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            می‌توانید گزارش جدید را به صورت دستی بنویسید یا لینک/فایل صورت‌جلسه را بدهید تا AI گزارش و تسک‌هایش را تفکیک کند.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredMoments.map((m) => (
            <article
              key={m.id}
              className="exec-card rounded-2xl p-5 space-y-3 print-break-inside-avoid"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-slate-900">{m.type}</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span>ثبت‌کننده: {m.author || 'نامشخص'}</span>
                  {m.counterparty && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span>طرف مقابل: {m.counterparty}</span>
                    </>
                  )}
                </div>
                <div className="inline-flex items-center gap-1.5 font-mono-ltr text-[11px] font-semibold text-slate-700 bg-slate-100/90 px-2.5 py-1 rounded-lg">
                  <Calendar className="w-3 h-3 text-slate-400" />
                  <span>{m.date || m.gregorianDate || '—'}</span>
                </div>
              </div>

              <p className="text-sm text-slate-800 leading-7 whitespace-pre-line">
                {m.summary || '— (بدون متن گزارش)'}
              </p>

              {m.nextSteps && (
                <div className="text-xs text-slate-700 pt-3 border-t border-slate-100 whitespace-pre-line leading-6">
                  <strong className="text-slate-900">اقدامات بعدی: </strong>
                  {m.nextSteps}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
