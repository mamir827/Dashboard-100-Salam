import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpLeft,
  Check,
  CheckCircle2,
  Compass,
  GitBranch,
  History,
  ListChecks,
  Plus,
  Scale,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  TeamRecord,
  WeeklyDynamicSlide,
  WeeklySlideBlock,
  WeeklySlideChartPoint,
  WeeklySlideLayoutVariant,
  WeeklySlideMetric,
  WeeklySlideTone,
} from '../types/portfolio';
import { formatNumber } from '../utils/formatters';
import { TeamLogo } from './TeamLogo';

export const WEEKLY_SLIDE_LAYOUT_META: ReadonlyArray<{
  key: WeeklySlideLayoutVariant;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    key: 'growth_spotlight',
    label: 'جهش رشد و مومنتوم',
    shortLabel: 'رشد و مومنتوم',
    description: 'مناسب برای رکورد فروش، رشد شتابان و نمایش نمودار روند',
  },
  {
    key: 'risk_turnaround',
    label: 'هشدار نقدینگی و ریسک',
    shortLabel: 'ریسک و اصلاح',
    description: 'مناسب برای ران‌وی کوتاه، چالش بحرانی و برنامه اصلاح فوری',
  },
  {
    key: 'decision_brief',
    label: 'میز تصمیم‌گیری و دیل',
    shortLabel: 'تصمیم و مصوبه',
    description: 'مناسب برای طرح سوال تصمیم‌گیری، مقایسه گزینه‌ها و مصوبه جلسه',
  },
  {
    key: 'execution_sprint',
    label: 'اسپرینت اجرا و تحویل',
    shortLabel: 'اجرا و KPI',
    description: 'مناسب برای پایش پیشرفت KPIها، تحویل محصول و موانع باز',
  },
  {
    key: 'executive_pulse',
    label: 'نمای متعادل مدیریتی',
    shortLabel: 'نمای متعادل',
    description: 'مرور جامع و متوازن مالی، مقایسه با تاریخچه و اولویت بعدی',
  },
];

interface WeeklyDynamicSlideCanvasProps {
  team: TeamRecord;
  slide: WeeklyDynamicSlide;
  meetingTitle: string;
  meetingDate: string;
  slideIndex: number;
  totalSlides: number;
  isEditing: boolean;
  isSavingEdit?: boolean;
  onSaveEdit: (updatedSlide: WeeklyDynamicSlide) => Promise<void>;
  onCancelEdit: () => void;
}

function getToneClasses(tone?: WeeklySlideTone): {
  text: string;
  surface: string;
  border: string;
  bar: string;
} {
  switch (tone) {
    case 'positive':
      return {
        text: 'text-emerald-700',
        surface: 'bg-emerald-50/75',
        border: 'border-emerald-200/90',
        bar: 'bg-emerald-600',
      };
    case 'warning':
      return {
        text: 'text-amber-700',
        surface: 'bg-amber-50/80',
        border: 'border-amber-200/90',
        bar: 'bg-amber-500',
      };
    case 'critical':
      return {
        text: 'text-red-700',
        surface: 'bg-red-50/80',
        border: 'border-red-200/90',
        bar: 'bg-red-600',
      };
    default:
      return {
        text: 'text-slate-700',
        surface: 'bg-slate-50/90',
        border: 'border-slate-200/90',
        bar: 'bg-slate-900',
      };
  }
}

function SlideTrendBarChart({
  title,
  unit,
  series,
  accentClass = 'bg-orange-600',
}: {
  title?: string;
  unit?: string;
  series?: WeeklySlideChartPoint[];
  accentClass?: string;
}) {
  if (!series || series.length === 0) return null;

  const maxPrimary = Math.max(
    1,
    ...series.map((p) => Math.abs(Number(p.primaryValue) || 0))
  );

  return (
    <div className="p-4 sm:p-5 bg-slate-50/80 border border-slate-200/80 rounded-2xl flex flex-col justify-between gap-3 h-full">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-extrabold text-slate-900">
          {title || 'روند مالی دوره‌های اخیر'}
        </span>
        {unit && <span className="text-[11px] text-slate-500">{unit}</span>}
      </div>

      <div className="grid grid-flow-col auto-cols-fr items-end gap-2.5 h-32 pt-4">
        {series.map((pt, idx) => {
          const val = Number(pt.primaryValue) || 0;
          const heightPct = Math.max(10, Math.round((Math.abs(val) / maxPrimary) * 100));
          const isLast = idx === series.length - 1;
          const sec = pt.secondaryValue;
          return (
            <div key={`${pt.label}-${idx}`} className="flex flex-col items-center justify-end h-full gap-1.5 min-w-0">
              <span className="text-[10px] font-bold text-slate-700 tabular-nums truncate max-w-full">
                {formatNumber(val, val >= 100 ? 0 : 1)}
              </span>
              <div className="w-full max-w-[34px] flex-1 flex items-end">
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-t-md transition-all ${
                    isLast ? accentClass : 'bg-slate-300/90'
                  }`}
                />
              </div>
              <div className="text-center w-full">
                <span className="block text-[10px] font-semibold text-slate-600 truncate">
                  {pt.label}
                </span>
                {sec !== undefined && Number.isFinite(sec) && (
                  <span
                    className={`block text-[9px] font-bold tabular-nums ${
                      sec >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {sec >= 0 ? `+${formatNumber(sec, 0)}` : `−${formatNumber(Math.abs(sec), 0)}`}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WeeklyDynamicSlideCanvas({
  team,
  slide,
  meetingTitle,
  meetingDate,
  slideIndex,
  totalSlides,
  isEditing,
  isSavingEdit = false,
  onSaveEdit,
  onCancelEdit,
}: WeeklyDynamicSlideCanvasProps) {
  const [draft, setDraft] = useState<WeeklyDynamicSlide>(slide);

  useEffect(() => {
    setDraft(slide);
  }, [slide]);

  const activeSlide = isEditing ? draft : slide;
  const toneStyle = getToneClasses(activeSlide.tone);
  const heroToneStyle = getToneClasses(activeSlide.heroStat.tone ?? activeSlide.tone);
  const layoutMeta =
    WEEKLY_SLIDE_LAYOUT_META.find((l) => l.key === activeSlide.layoutVariant) ??
    WEEKLY_SLIDE_LAYOUT_META[4];

  const updateMetric = (index: number, patch: Partial<WeeklySlideMetric>) => {
    setDraft((prev) => ({
      ...prev,
      metrics: prev.metrics.map((m, i) => (i === index ? { ...m, ...patch } : m)),
    }));
  };

  const addMetric = () => {
    setDraft((prev) => ({
      ...prev,
      metrics: [
        ...prev.metrics,
        { label: 'شاخص جدید', value: '—', delta: '', note: '', tone: 'neutral' },
      ],
    }));
  };

  const removeMetric = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      metrics: prev.metrics.filter((_, i) => i !== index),
    }));
  };

  const updateBlockItem = (
    listKey: 'primaryItems' | 'secondaryItems',
    index: number,
    patch: Partial<WeeklySlideBlock>
  ) => {
    setDraft((prev) => ({
      ...prev,
      [listKey]: prev[listKey].map((item, i) =>
        i === index ? { ...item, ...patch } : item
      ),
    }));
  };

  const addBlockItem = (listKey: 'primaryItems' | 'secondaryItems') => {
    setDraft((prev) => ({
      ...prev,
      [listKey]: [
        ...prev[listKey],
        {
          title: 'عنوان مورد جدید',
          detail: 'توضیح کوتاه یک‌خطی...',
          ...(activeSlide.layoutVariant === 'execution_sprint' && listKey === 'primaryItems'
            ? { progressPct: 50 }
            : {}),
        },
      ],
    }));
  };

  const removeBlockItem = (listKey: 'primaryItems' | 'secondaryItems', index: number) => {
    setDraft((prev) => ({
      ...prev,
      [listKey]: prev[listKey].filter((_, i) => i !== index),
    }));
  };

  const handleSave = async () => {
    await onSaveEdit({
      ...draft,
      editedAt: new Date().toISOString(),
    });
  };

  const renderSlideHeader = () => (
    <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200/80">
      <div className="flex items-center gap-3.5 min-w-0">
        <TeamLogo logoUrl={team.logoUrl} name={team.name} size="lg" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-extrabold text-slate-900 text-sm sm:text-base">
              {team.name}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>{team.stage}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>{team.pillar}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-1">
            <span>{meetingTitle}</span>
            {meetingDate && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="tabular-nums">{meetingDate}</span>
              </>
            )}
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="text-slate-600 font-semibold">قالب: {layoutMeta.label}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        {isEditing ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={draft.statusLabel}
              onChange={(e) => setDraft((p) => ({ ...p, statusLabel: e.target.value }))}
              className="px-2.5 py-1 text-xs font-bold border border-slate-300 rounded-lg bg-white text-slate-900 w-36 focus:outline-none focus:border-orange-600"
              placeholder="وضعیت کوتاه"
            />
            <select
              value={draft.tone}
              onChange={(e) =>
                setDraft((p) => ({ ...p, tone: e.target.value as WeeklySlideTone }))
              }
              className="px-2 py-1 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-orange-600"
            >
              <option value="positive">مثبت (سبز)</option>
              <option value="neutral">عادی (خنثی)</option>
              <option value="warning">نیازمند توجه (کهربایی)</option>
              <option value="critical">بحرانی (قرمز)</option>
            </select>
          </div>
        ) : (
          <div className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${toneStyle.text}`}>
            {activeSlide.tone === 'positive' && <TrendingUp className="w-4 h-4 shrink-0" />}
            {activeSlide.tone === 'warning' && <AlertTriangle className="w-4 h-4 shrink-0" />}
            {activeSlide.tone === 'critical' && <AlertTriangle className="w-4 h-4 shrink-0" />}
            {activeSlide.tone === 'neutral' && <Compass className="w-4 h-4 shrink-0" />}
            <span>{activeSlide.statusLabel}</span>
          </div>
        )}

        <span className="text-xs font-bold text-slate-400 tabular-nums border-r border-slate-200 pr-4">
          {formatNumber(slideIndex + 1, 0)} / {formatNumber(totalSlides, 0)}
        </span>
      </div>
    </header>
  );

  const renderHeadlineBlock = (large = false) => (
    <div className="space-y-2">
      {isEditing ? (
        <>
          <input
            type="text"
            value={draft.headline}
            onChange={(e) => setDraft((p) => ({ ...p, headline: e.target.value }))}
            className="w-full px-3 py-2 text-lg sm:text-xl font-extrabold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-orange-600"
            placeholder="تیتر اصلی اسلاید..."
          />
          <textarea
            rows={2}
            value={draft.subheadline}
            onChange={(e) => setDraft((p) => ({ ...p, subheadline: e.target.value }))}
            className="w-full px-3 py-2 text-sm text-slate-700 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-orange-600 leading-6"
            placeholder="خلاصه دوخطی مدیریتی..."
          />
        </>
      ) : (
        <>
          <h2
            className={`font-extrabold text-slate-900 tracking-tight leading-snug [text-wrap:balance] ${
              large ? 'text-2xl sm:text-[28px]' : 'text-xl sm:text-2xl'
            }`}
          >
            {activeSlide.headline}
          </h2>
          {activeSlide.subheadline && (
            <p className="text-sm text-slate-600 leading-7 max-w-3xl">
              {activeSlide.subheadline}
            </p>
          )}
        </>
      )}
    </div>
  );

  const renderHeroStat = (emphasis: 'accent' | 'alert' | 'neutral' = 'accent') => {
    const surfaceClass =
      emphasis === 'alert'
        ? `${heroToneStyle.surface} ${heroToneStyle.border}`
        : emphasis === 'accent'
        ? 'bg-slate-900 text-white border-slate-900'
        : 'bg-slate-50/90 border-slate-200/90';

    const labelClass = emphasis === 'accent' ? 'text-slate-300' : 'text-slate-500';
    const valueClass =
      emphasis === 'accent'
        ? 'text-white'
        : emphasis === 'alert'
        ? heroToneStyle.text
        : 'text-slate-900';
    const deltaClass =
      emphasis === 'accent'
        ? 'text-orange-400'
        : activeSlide.heroStat.tone
        ? getToneClasses(activeSlide.heroStat.tone).text
        : 'text-orange-700';

    if (isEditing) {
      return (
        <div className="p-4 bg-slate-50 border border-slate-300 rounded-2xl space-y-2">
          <span className="text-[11px] font-bold text-slate-500 block">شاخص کانونی اسلاید</span>
          <input
            type="text"
            value={draft.heroStat.label}
            onChange={(e) =>
              setDraft((p) => ({ ...p, heroStat: { ...p.heroStat, label: e.target.value } }))
            }
            className="w-full px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
            placeholder="عنوان شاخص"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={draft.heroStat.value}
              onChange={(e) =>
                setDraft((p) => ({ ...p, heroStat: { ...p.heroStat, value: e.target.value } }))
              }
              className="px-2.5 py-1.5 text-sm font-extrabold bg-white border border-slate-300 rounded-lg tabular-nums"
              placeholder="مقدار عددی"
            />
            <input
              type="text"
              value={draft.heroStat.delta ?? ''}
              onChange={(e) =>
                setDraft((p) => ({ ...p, heroStat: { ...p.heroStat, delta: e.target.value } }))
              }
              className="px-2.5 py-1.5 text-xs font-bold bg-white border border-slate-300 rounded-lg tabular-nums"
              placeholder="تغییر / دلتا"
            />
          </div>
          <input
            type="text"
            value={draft.heroStat.note ?? ''}
            onChange={(e) =>
              setDraft((p) => ({ ...p, heroStat: { ...p.heroStat, note: e.target.value } }))
            }
            className="w-full px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg"
            placeholder="توضیح کوتاه (اختیاری)"
          />
        </div>
      );
    }

    return (
      <div className={`p-5 rounded-2xl border flex flex-col justify-between gap-2 ${surfaceClass}`}>
        <span className={`text-xs font-semibold ${labelClass}`}>
          {activeSlide.heroStat.label}
        </span>
        <div className="flex flex-wrap items-baseline gap-2.5 tabular-nums">
          <span className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${valueClass}`}>
            {activeSlide.heroStat.value}
          </span>
          {activeSlide.heroStat.delta && (
            <span className={`text-xs font-extrabold ${deltaClass}`}>
              {activeSlide.heroStat.delta}
            </span>
          )}
        </div>
        {activeSlide.heroStat.note && (
          <span
            className={`text-xs leading-5 ${
              emphasis === 'accent' ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {activeSlide.heroStat.note}
          </span>
        )}
      </div>
    );
  };

  const renderMetricsStrip = () => (
    <div className="space-y-2">
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200/80 border border-slate-200/80 rounded-2xl bg-slate-50/45 overflow-hidden">
        {activeSlide.metrics.map((metric, idx) => {
          const mTone = getToneClasses(metric.tone);
          return (
            <div key={idx} className="p-4 flex flex-col justify-between gap-1.5 relative">
              {isEditing ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <input
                      type="text"
                      value={metric.label}
                      onChange={(e) => updateMetric(idx, { label: e.target.value })}
                      className="flex-1 px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 rounded-md"
                      placeholder="عنوان"
                    />
                    {draft.metrics.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeMetric(idx)}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        title="حذف شاخص"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={metric.value}
                    onChange={(e) => updateMetric(idx, { value: e.target.value })}
                    className="w-full px-2 py-1 text-sm font-extrabold bg-white border border-slate-300 rounded-md tabular-nums"
                    placeholder="عدد"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={metric.delta ?? ''}
                      onChange={(e) => updateMetric(idx, { delta: e.target.value })}
                      className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded-md tabular-nums"
                      placeholder="دلتا"
                    />
                    <input
                      type="text"
                      value={metric.note ?? ''}
                      onChange={(e) => updateMetric(idx, { note: e.target.value })}
                      className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded-md"
                      placeholder="توضیح"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {metric.label}
                  </span>
                  <div className="flex flex-wrap items-baseline gap-2 tabular-nums">
                    <span className="text-lg sm:text-xl font-extrabold text-slate-900">
                      {metric.value}
                    </span>
                    {metric.delta && (
                      <span className={`text-xs font-bold ${mTone.text}`}>
                        {metric.delta}
                      </span>
                    )}
                  </div>
                  {metric.note && (
                    <span className="text-[11px] text-slate-500 leading-4">
                      {metric.note}
                    </span>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {isEditing && draft.metrics.length < 6 && (
        <button
          type="button"
          onClick={addMetric}
          className="inline-flex items-center gap-1 text-xs font-bold text-orange-700 hover:text-orange-800 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          افزودن شاخص عددی
        </button>
      )}
    </div>
  );

  const renderItemsColumn = (
    listKey: 'primaryItems' | 'secondaryItems',
    titleKey: 'primarySectionTitle' | 'secondarySectionTitle',
    options?: { showProgress?: boolean; emphasis?: 'neutral' | 'warning' | 'positive' }
  ) => {
    const items = activeSlide[listKey];
    const title = activeSlide[titleKey];
    const isWarn = options?.emphasis === 'warning';
    const isPos = options?.emphasis === 'positive';

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
          {isEditing ? (
            <input
              type="text"
              value={draft[titleKey]}
              onChange={(e) => setDraft((p) => ({ ...p, [titleKey]: e.target.value }))}
              className="flex-1 px-2.5 py-1 text-xs font-extrabold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg"
            />
          ) : (
            <h3
              className={`text-xs font-extrabold tracking-tight ${
                isWarn ? 'text-red-800' : isPos ? 'text-emerald-800' : 'text-slate-900'
              }`}
            >
              {title}
            </h3>
          )}
          {isEditing && items.length < 6 && (
            <button
              type="button"
              onClick={() => addBlockItem(listKey)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-700 hover:text-orange-800 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              افزودن
            </button>
          )}
        </div>

        <ul className="space-y-3">
          {items.map((item, idx) => (
            <li key={idx} className="space-y-1.5">
              {isEditing ? (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) => updateBlockItem(listKey, idx, { title: e.target.value })}
                      className="flex-1 px-2 py-1 text-xs font-bold bg-white border border-slate-300 rounded-md"
                      placeholder="عنوان"
                    />
                    {options?.showProgress && (
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={item.progressPct ?? 0}
                        onChange={(e) =>
                          updateBlockItem(listKey, idx, {
                            progressPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-16 px-2 py-1 text-xs font-bold bg-white border border-slate-300 rounded-md tabular-nums"
                        title="درصد پیشرفت"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => removeBlockItem(listKey, idx)}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={item.detail}
                    onChange={(e) => updateBlockItem(listKey, idx, { detail: e.target.value })}
                    className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md leading-5"
                    placeholder="توضیح کوتاه"
                  />
                </div>
              ) : (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs sm:text-[13px] font-bold text-slate-900">
                      <span className="text-slate-400 font-semibold tabular-nums ml-1.5">
                        ۰{(idx + 1).toLocaleString('fa-IR')}.
                      </span>
                      {item.title}
                    </span>
                    {options?.showProgress && item.progressPct !== undefined ? (
                      <span className="text-xs font-extrabold text-orange-700 tabular-nums shrink-0">
                        {formatNumber(item.progressPct, 0)}٪
                      </span>
                    ) : item.tag ? (
                      <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                        {item.tag}
                      </span>
                    ) : null}
                  </div>
                  {item.detail && (
                    <p className="text-xs text-slate-600 leading-5 pr-5">{item.detail}</p>
                  )}
                  {options?.showProgress && item.progressPct !== undefined && (
                    <div className="mr-5 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${Math.max(4, Math.min(100, item.progressPct))}%` }}
                        className={`h-full rounded-full ${
                          item.progressPct >= 80
                            ? 'bg-emerald-600'
                            : item.progressPct >= 45
                            ? 'bg-orange-600'
                            : 'bg-amber-500'
                        }`}
                      />
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  };

  const renderHistoryComparison = (compact = false) => (
    <div
      className={`rounded-2xl border border-slate-200/80 bg-slate-50/70 ${
        compact ? 'p-4 space-y-1.5' : 'p-5 space-y-2'
      }`}
    >
      <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
        <History className="w-3.5 h-3.5 text-orange-600 shrink-0" />
        {isEditing ? (
          <input
            type="text"
            value={draft.historyComparisonTitle}
            onChange={(e) =>
              setDraft((p) => ({ ...p, historyComparisonTitle: e.target.value }))
            }
            className="flex-1 px-2 py-0.5 text-xs font-extrabold bg-white border border-slate-300 rounded-md"
          />
        ) : (
          <span>{activeSlide.historyComparisonTitle}</span>
        )}
      </div>
      {isEditing ? (
        <textarea
          rows={3}
          value={draft.historyComparisonBody}
          onChange={(e) =>
            setDraft((p) => ({ ...p, historyComparisonBody: e.target.value }))
          }
          className="w-full px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-300 rounded-lg leading-6"
        />
      ) : (
        <p className="text-xs sm:text-[13px] text-slate-700 leading-6">
          {activeSlide.historyComparisonBody}
        </p>
      )}
    </div>
  );

  const renderDecisionBanner = (prominent = false) => (
    <div
      className={`rounded-2xl border transition-colors ${
        prominent
          ? 'p-5 sm:p-6 bg-orange-50/70 border-orange-200/90 space-y-2'
          : 'p-4 sm:p-5 bg-slate-900 text-white border-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3'
      }`}
    >
      <div className="space-y-1.5 flex-1">
        <div
          className={`flex items-center gap-1.5 text-xs font-extrabold ${
            prominent ? 'text-orange-800' : 'text-orange-400'
          }`}
        >
          {prominent ? (
            <Scale className="w-4 h-4 shrink-0" />
          ) : (
            <ArrowUpLeft className="w-4 h-4 shrink-0" />
          )}
          {isEditing ? (
            <input
              type="text"
              value={draft.decisionTitle}
              onChange={(e) => setDraft((p) => ({ ...p, decisionTitle: e.target.value }))}
              className="flex-1 px-2 py-0.5 text-xs font-extrabold text-slate-900 bg-white border border-slate-300 rounded-md"
            />
          ) : (
            <span>{activeSlide.decisionTitle}</span>
          )}
        </div>
        {isEditing ? (
          <textarea
            rows={2}
            value={draft.decisionAsk}
            onChange={(e) => setDraft((p) => ({ ...p, decisionAsk: e.target.value }))}
            className="w-full px-2.5 py-1.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg leading-6"
          />
        ) : (
          <p
            className={`leading-6 ${
              prominent
                ? 'text-sm sm:text-base font-bold text-slate-900'
                : 'text-xs sm:text-sm font-semibold text-slate-100'
            }`}
          >
            {activeSlide.decisionAsk}
          </p>
        )}
      </div>
    </div>
  );

  // Render the 5 distinct adaptive layouts
  const renderDynamicBody = () => {
    switch (activeSlide.layoutVariant) {
      case 'growth_spotlight':
        return (
          <div className="space-y-6">
            {/* Top Asymmetric Hero Split: Headline + Giant Hero Stat vs Live Growth Bar Chart */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-between gap-5">
                {renderHeadlineBlock(true)}
                {renderHeroStat('accent')}
              </div>
              <div className="lg:col-span-5">
                {activeSlide.chartSeries && activeSlide.chartSeries.length > 0 ? (
                  <SlideTrendBarChart
                    title={activeSlide.chartTitle}
                    unit={activeSlide.chartUnit}
                    series={activeSlide.chartSeries}
                    accentClass="bg-emerald-600"
                  />
                ) : (
                  renderHistoryComparison()
                )}
              </div>
            </div>

            {renderMetricsStrip()}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div>{renderItemsColumn('primaryItems', 'primarySectionTitle', { emphasis: 'positive' })}</div>
              <div>{renderItemsColumn('secondaryItems', 'secondarySectionTitle')}</div>
              <div className="space-y-4">
                {activeSlide.chartSeries && activeSlide.chartSeries.length > 0 && renderHistoryComparison(true)}
                {renderDecisionBanner(false)}
              </div>
            </div>
          </div>
        );

      case 'risk_turnaround':
        return (
          <div className="space-y-6">
            {/* Alert Diagnostic Top Band */}
            <div className={`p-5 rounded-2xl border grid grid-cols-1 lg:grid-cols-12 gap-5 items-center ${toneStyle.surface} ${toneStyle.border}`}>
              <div className="lg:col-span-8">{renderHeadlineBlock(false)}</div>
              <div className="lg:col-span-4">{renderHeroStat('alert')}</div>
            </div>

            {renderMetricsStrip()}

            {/* Diagnostic Root Causes vs Immediate Recovery Plan */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 space-y-4">
                {renderItemsColumn('primaryItems', 'primarySectionTitle', { emphasis: 'warning' })}
                {renderHistoryComparison(true)}
              </div>
              <div className="lg:col-span-6 space-y-4">
                {renderItemsColumn('secondaryItems', 'secondarySectionTitle', { emphasis: 'positive' })}
                {activeSlide.chartSeries && activeSlide.chartSeries.length > 0 && (
                  <SlideTrendBarChart
                    title={activeSlide.chartTitle}
                    unit={activeSlide.chartUnit}
                    series={activeSlide.chartSeries}
                    accentClass="bg-red-600"
                  />
                )}
              </div>
            </div>

            {renderDecisionBanner(false)}
          </div>
        );

      case 'decision_brief':
        return (
          <div className="space-y-6">
            {/* Headline + Centerpiece Decision Question */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-center">
                {renderHeadlineBlock(false)}
              </div>
              <div className="lg:col-span-5">{renderHeroStat('neutral')}</div>
            </div>

            {renderDecisionBanner(true)}

            {/* Comparison Matrix: Options / Trade-offs vs Supporting Evidence / Risks */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6">
                {renderItemsColumn('primaryItems', 'primarySectionTitle')}
              </div>
              <div className="lg:col-span-6">
                {renderItemsColumn('secondaryItems', 'secondarySectionTitle')}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-8">{renderMetricsStrip()}</div>
              <div className="lg:col-span-4">{renderHistoryComparison(true)}</div>
            </div>
          </div>
        );

      case 'execution_sprint':
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-8">{renderHeadlineBlock(false)}</div>
              <div className="lg:col-span-4">{renderHeroStat('neutral')}</div>
            </div>

            {renderMetricsStrip()}

            {/* Asymmetric Sprint Progress Bars (7 cols) vs Blockers & Dependencies (5 cols) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7">
                {renderItemsColumn('primaryItems', 'primarySectionTitle', {
                  showProgress: true,
                })}
              </div>
              <div className="lg:col-span-5 space-y-4">
                {renderItemsColumn('secondaryItems', 'secondarySectionTitle', {
                  emphasis: 'warning',
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-5">{renderHistoryComparison(true)}</div>
              <div className="lg:col-span-7 flex flex-col justify-center">
                {renderDecisionBanner(false)}
              </div>
            </div>
          </div>
        );

      case 'executive_pulse':
      default:
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-8">{renderHeadlineBlock(true)}</div>
              <div className="lg:col-span-4">{renderHeroStat('accent')}</div>
            </div>

            {renderMetricsStrip()}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                {renderItemsColumn('primaryItems', 'primarySectionTitle', { emphasis: 'positive' })}
                {renderItemsColumn('secondaryItems', 'secondarySectionTitle')}
              </div>
              <div className="lg:col-span-5 space-y-4">
                {activeSlide.chartSeries && activeSlide.chartSeries.length > 0 && (
                  <SlideTrendBarChart
                    title={activeSlide.chartTitle}
                    unit={activeSlide.chartUnit}
                    series={activeSlide.chartSeries}
                    accentClass="bg-orange-600"
                  />
                )}
                {renderHistoryComparison(true)}
              </div>
            </div>

            {renderDecisionBanner(false)}
          </div>
        );
    }
  };

  return (
    <article className="weekly-slide-print-sheet bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 lg:p-10 space-y-6 shadow-xs">
      {/* Inline Edit Mode Action Bar */}
      {isEditing && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 p-3.5 bg-orange-50/90 border border-orange-200 rounded-xl">
          <div className="flex items-center gap-2 text-xs font-bold text-orange-900">
            <ListChecks className="w-4 h-4 text-orange-600 shrink-0" />
            <span>حالت ویرایش مستقیم فعال است — هر متن یا عددی را روی اسلاید اصلاح کرده و ذخیره کنید.</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSavingEdit}
              onClick={onCancelEdit}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              انصراف
            </button>
            <button
              type="button"
              disabled={isSavingEdit}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg disabled:opacity-60 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {isSavingEdit ? 'در حال ذخیره...' : 'ذخیره تغییرات اسلاید'}
            </button>
          </div>
        </div>
      )}

      {renderSlideHeader()}

      {renderDynamicBody()}

      {/* Quiet Editorial Slide Footer */}
      <footer className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-500">۱۰۰ سلام · پرتفوی باسلام</span>
          {activeSlide.layoutReason && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500">{activeSlide.layoutReason}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1">
            {activeSlide.editedAt ? (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                <span>ویرایش‌شده</span>
              </>
            ) : (
              <>
                <GitBranch className="w-3 h-3 text-slate-400" />
                <span>تولیدشده با هوش مصنوعی از متن هفتگی + تاریخچه تیم</span>
              </>
            )}
          </span>
        </div>
      </footer>
    </article>
  );
}
