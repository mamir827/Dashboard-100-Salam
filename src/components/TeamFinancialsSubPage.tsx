import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Coins,
  Flame,
  Layers,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  NON_CASH_CATEGORIES,
  NonCashServiceCategory,
  NonCashServiceItem,
  TeamFinancialTelemetry,
  TeamRecord,
} from '../types/portfolio';
import { formatNumber, generateId, toEnglishDigits } from '../utils/formatters';
import {
  formatBillionOrMillion,
  getTeamNonCashSummary,
  getTeamRunwayInfo,
} from '../utils/portfolioMetrics';

interface TeamFinancialsSubPageProps {
  team: TeamRecord;
  onChange: (updated: TeamRecord) => void;
  onSave: (updated: TeamRecord) => Promise<void>;
  onOpenPnl?: () => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  'تبلیغات و بازاریابی': '#F97316',
  'زیرساخت فنی و سرور': '#0EA5E9',
  'فضای کار اشتراکی': '#10B981',
  'لجستیک و عملیات': '#8B5CF6',
  'منابع انسانی و منتورینگ': '#EC4899',
  'حقوقی، مالی و برندینگ': '#F59E0B',
  'سایر خدمات': '#64748B',
};

const QUICK_NON_CASH_PRESETS: Array<{
  category: NonCashServiceCategory;
  title: string;
}> = [
  { category: 'تبلیغات و بازاریابی', title: 'کمپین تبلیغاتی و ترافیک باسلام' },
  { category: 'زیرساخت فنی و سرور', title: 'زیرساخت ابری، سرور و DevOps' },
  { category: 'فضای کار اشتراکی', title: 'فضای کار اشتراکی و استقرار تیم' },
  { category: 'لجستیک و عملیات', title: 'خدمات انبارداری و ارسال' },
  { category: 'منابع انسانی و منتورینگ', title: 'جذب نیرو، منتورینگ و منابع انسانی' },
  { category: 'حقوقی، مالی و برندینگ', title: 'پشتیبانی حقوقی، حسابرسی و برندینگ' },
];

export function TeamFinancialsSubPage({
  team,
  onChange,
  onSave,
  onOpenPnl,
}: TeamFinancialsSubPageProps) {
  const [rawDrafts, setRawDrafts] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const telemetry: TeamFinancialTelemetry = team.financialTelemetry ?? {
    cashBalance: 0,
    monthlyBurnRate: 0,
    momGrowthPct: 0,
    cashInjected: undefined,
    nonCashTotal: undefined,
  };

  const breakdown = team.nonCashBreakdown ?? [];
  const runwayInfo = useMemo(() => getTeamRunwayInfo(team), [team]);
  const nonCashSummary = useMemo(() => getTeamNonCashSummary(team), [team]);

  const pnlRecords = team.pnlRecords ?? [];
  const computedPnlMom = useMemo(() => {
    if (pnlRecords.length < 2) return null;
    const prev = Number(pnlRecords[pnlRecords.length - 2]?.gmv) || 0;
    const curr = Number(pnlRecords[pnlRecords.length - 1]?.gmv) || 0;
    if (prev <= 0) return null;
    return Number((((curr - prev) / prev) * 100).toFixed(1));
  }, [pnlRecords]);

  const updateTelemetry = (patch: Partial<TeamFinancialTelemetry>) => {
    onChange({
      ...team,
      financialTelemetry: {
        ...telemetry,
        ...patch,
        updatedAt: new Date().toISOString(),
      },
    });
  };

  const handleTelemetryNumericChange = (
    field: 'cashBalance' | 'monthlyBurnRate' | 'momGrowthPct' | 'cashInjected' | 'nonCashTotal',
    rawVal: string,
    allowNegative = false
  ) => {
    const pattern = allowNegative ? /[^0-9.-]/g : /[^0-9.]/g;
    const normalized = toEnglishDigits(rawVal).replace(pattern, '');
    setRawDrafts((prev) => ({ ...prev, [`tel_${field}`]: normalized }));

    if (
      (field === 'cashInjected' || field === 'nonCashTotal') &&
      normalized.trim() === ''
    ) {
      updateTelemetry({ [field]: undefined });
      return;
    }

    const parsed =
      normalized === '' || normalized === '.' || normalized === '-'
        ? 0
        : parseFloat(normalized);
    updateTelemetry({ [field]: Number.isFinite(parsed) ? parsed : 0 });
  };

  const updateBreakdown = (nextItems: NonCashServiceItem[]) => {
    onChange({
      ...team,
      nonCashBreakdown: nextItems,
    });
  };

  const handleAddServiceRow = (
    category: NonCashServiceCategory = 'تبلیغات و بازاریابی',
    title = ''
  ) => {
    const remaining = Math.max(0, nonCashSummary.unallocatedAmount);
    const nextItem: NonCashServiceItem = {
      id: generateId('nc'),
      category,
      title,
      allocatedAmount: remaining > 0 ? remaining : 0,
      consumedAmount: 0,
      notes: '',
    };
    updateBreakdown([...breakdown, nextItem]);
  };

  const handleServiceNumericChange = (
    itemId: string,
    field: 'allocatedAmount' | 'consumedAmount',
    rawVal: string
  ) => {
    const normalized = toEnglishDigits(rawVal).replace(/[^0-9.]/g, '');
    setRawDrafts((prev) => ({ ...prev, [`${itemId}_${field}`]: normalized }));
    const parsed = normalized === '' || normalized === '.' ? 0 : parseFloat(normalized);
    const safeVal = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    updateBreakdown(
      breakdown.map((it) => (it.id === itemId ? { ...it, [field]: safeVal } : it))
    );
  };

  const categoryTotals = useMemo(() => {
    const map = new Map<string, { allocated: number; consumed: number }>();
    for (const item of breakdown) {
      const cat = item.category || 'سایر خدمات';
      const prev = map.get(cat) ?? { allocated: 0, consumed: 0 };
      map.set(cat, {
        allocated: prev.allocated + (Number(item.allocatedAmount) || 0),
        consumed: prev.consumed + (Number(item.consumedAmount) || 0),
      });
    }
    return Array.from(map.entries())
      .map(([category, vals]) => ({ category, ...vals }))
      .sort((a, b) => b.allocated - a.allocated);
  }, [breakdown]);

  const handleSaveClick = async () => {
    setSaveError(null);
    setSaveNotice(null);
    setIsSaving(true);
    try {
      const stamped: TeamRecord = {
        ...team,
        financialTelemetry: {
          ...telemetry,
          updatedAt: new Date().toISOString(),
        },
      };
      onChange(stamped);
      await onSave(stamped);
      setSaveNotice(
        'شاخص‌های نقدینگی (Runway)، نرخ رشد و تفکیک خدمات غیرنقدی با موفقیت ذخیره شد.'
      );
    } catch (err: unknown) {
      setSaveError(
        err instanceof Error ? err.message : 'خطا در ذخیره‌سازی اطلاعات مالی'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const runwayBannerClass =
    runwayInfo.status === 'critical'
      ? 'bg-red-50 border-red-200 text-red-900'
      : runwayInfo.status === 'warning'
      ? 'bg-amber-50 border-amber-200 text-amber-950'
      : runwayInfo.status === 'healthy'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
      : 'bg-slate-50 border-slate-200 text-slate-700';

  return (
    <div className="space-y-6">
      {/* Top Action & Save Strip */}
      <section className="exec-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
            شاخص‌های مالی، باند فرود (Runway) و تفکیک خدمات غیرنقدی — {team.name}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            تمام مبالغ به <strong>میلیون تومان</strong> ثبت می‌شوند (مثلاً ۸۰ میلیارد تومان ={' '}
            <code className="font-mono-ltr">80000</code>) و مستقیماً در داشبورد «پرتفوی ۱۰۰ سلام» نمایش داده می‌شوند.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenPnl && (
            <button
              type="button"
              onClick={onOpenPnl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/70 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 text-orange-600" />
              مشاهده P&amp;L تیم
            </button>
          )}
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveClick}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            ذخیره شاخص‌های مالی و غیرنقدی
          </button>
        </div>
      </section>

      {saveError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs font-semibold text-red-700">
          {saveError}
        </div>
      )}
      {saveNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* Section 1: Cash, Burn Rate, Runway & Growth */}
      <section className="exec-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200/70 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-orange-600" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                نقدینگی، نرخ سوخت ماهانه (Burn Rate) و نرخ رشد
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                مبنای محاسبه نقشه حرارتی Runway و نمودار رشد ماهانه در داشبورد پرتفوی
              </p>
            </div>
          </div>

          <div
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 tabular-nums ${runwayBannerClass}`}
          >
            {runwayInfo.status === 'critical' ? (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 shrink-0 opacity-80" />
            )}
            <span>باند فرود (Runway): {runwayInfo.label}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-slate-50/75 border border-slate-200/80 rounded-2xl space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              موجودی نقد فعلی تیم (میلیون تومان)
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={
                rawDrafts.tel_cashBalance !== undefined
                  ? rawDrafts.tel_cashBalance
                  : String(telemetry.cashBalance ?? 0)
              }
              onChange={(e) =>
                handleTelemetryNumericChange('cashBalance', e.target.value)
              }
              onBlur={() =>
                setRawDrafts((prev) => {
                  const next = { ...prev };
                  delete next.tel_cashBalance;
                  return next;
                })
              }
              className="w-full font-mono-ltr text-left text-base font-extrabold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
            />
            <div className="text-[11px] text-slate-500 tabular-nums">
              معادل: {formatBillionOrMillion(telemetry.cashBalance || 0)}
            </div>
          </div>

          <div className="p-4 bg-slate-50/75 border border-slate-200/80 rounded-2xl space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              نرخ سوخت ماهانه / Burn Rate (م.ت)
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={
                rawDrafts.tel_monthlyBurnRate !== undefined
                  ? rawDrafts.tel_monthlyBurnRate
                  : String(telemetry.monthlyBurnRate ?? 0)
              }
              onChange={(e) =>
                handleTelemetryNumericChange('monthlyBurnRate', e.target.value)
              }
              onBlur={() =>
                setRawDrafts((prev) => {
                  const next = { ...prev };
                  delete next.tel_monthlyBurnRate;
                  return next;
                })
              }
              className="w-full font-mono-ltr text-left text-base font-extrabold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
            />
            <div className="text-[11px] text-slate-500 tabular-nums">
              سوخت ماهانه: {formatBillionOrMillion(telemetry.monthlyBurnRate || 0)}
            </div>
          </div>

          <div className="p-4 bg-slate-50/75 border border-slate-200/80 rounded-2xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-700">
                نرخ رشد ماهانه MoM (٪)
              </label>
              {computedPnlMom !== null && (
                <button
                  type="button"
                  onClick={() => updateTelemetry({ momGrowthPct: computedPnlMom })}
                  className="text-[10px] font-bold text-orange-700 hover:text-orange-800 cursor-pointer"
                >
                  محاسبه از P&amp;L ({formatNumber(computedPnlMom, 1)}٪)
                </button>
              )}
            </div>
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={
                  rawDrafts.tel_momGrowthPct !== undefined
                    ? rawDrafts.tel_momGrowthPct
                    : String(telemetry.momGrowthPct ?? 0)
                }
                onChange={(e) =>
                  handleTelemetryNumericChange('momGrowthPct', e.target.value, true)
                }
                onBlur={() =>
                  setRawDrafts((prev) => {
                    const next = { ...prev };
                    delete next.tel_momGrowthPct;
                    return next;
                  })
                }
                className="w-full font-mono-ltr text-left text-base font-extrabold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
              />
              <TrendingUp className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              رشد فروش / تراکنش ماه‌به‌ماه
            </div>
          </div>

          <div className="p-4 bg-slate-50/75 border border-slate-200/80 rounded-2xl space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              سرمایه نقدی تزریق‌شده (اختیاری - م.ت)
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              placeholder="خودکار از کل سرمایه"
              value={
                rawDrafts.tel_cashInjected !== undefined
                  ? rawDrafts.tel_cashInjected
                  : telemetry.cashInjected !== undefined
                  ? String(telemetry.cashInjected)
                  : ''
              }
              onChange={(e) =>
                handleTelemetryNumericChange('cashInjected', e.target.value)
              }
              onBlur={() =>
                setRawDrafts((prev) => {
                  const next = { ...prev };
                  delete next.tel_cashInjected;
                  return next;
                })
              }
              className="w-full font-mono-ltr text-left text-base font-extrabold px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
            />
            <div className="text-[11px] text-slate-500 tabular-nums">
              {telemetry.cashInjected !== undefined
                ? formatBillionOrMillion(telemetry.cashInjected)
                : 'اگر خالی باشد = سرمایه کل منهای غیرنقدی'}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Non-Cash Services Breakdown */}
      <section className="exec-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-orange-400 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                تفکیک خدمات غیرنقدی باسلام (Non-Cash Services Breakdown)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                مشخص کنید عدد تعهد غیرنقدی قرارداد دقیقاً بابت چه خدماتی (تبلیغات، زیرساخت، فضای کار و...) تخصیص یافته و چه میزان مصرف شده است
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
            <Coins className="w-4 h-4 text-orange-600 shrink-0" />
            <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
              سقف تعهد غیرنقدی قرارداد (م.ت):
            </label>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              placeholder={String(team.investmentAmount || 0)}
              value={
                rawDrafts.tel_nonCashTotal !== undefined
                  ? rawDrafts.tel_nonCashTotal
                  : telemetry.nonCashTotal !== undefined
                  ? String(telemetry.nonCashTotal)
                  : ''
              }
              onChange={(e) =>
                handleTelemetryNumericChange('nonCashTotal', e.target.value)
              }
              onBlur={() =>
                setRawDrafts((prev) => {
                  const next = { ...prev };
                  delete next.tel_nonCashTotal;
                  return next;
                })
              }
              className="w-28 font-mono-ltr text-left text-sm font-extrabold px-2.5 py-1 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-orange-600"
            />
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl">
            <div className="text-[11px] font-semibold text-slate-500">
              تعهد غیرنقدی قرارداد
            </div>
            <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
              {formatBillionOrMillion(nonCashSummary.contractNonCashTotal)}
            </div>
          </div>

          <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl">
            <div className="text-[11px] font-semibold text-slate-500">
              تخصیص‌یافته در سرفصل‌ها
            </div>
            <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
              {formatBillionOrMillion(nonCashSummary.allocatedTotal)}
            </div>
          </div>

          <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl">
            <div className="text-[11px] font-semibold text-slate-500">
              مصرف‌شده تا امروز ({formatNumber(nonCashSummary.utilizationPct, 0)}٪)
            </div>
            <div className="text-lg font-extrabold text-emerald-700 mt-1 tabular-nums">
              {formatBillionOrMillion(nonCashSummary.consumedTotal)}
            </div>
          </div>

          <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl">
            <div className="text-[11px] font-semibold text-slate-500">
              باقیمانده تخصیص‌نیافته
            </div>
            <div
              className={`text-lg font-extrabold mt-1 tabular-nums ${
                nonCashSummary.unallocatedAmount > 0
                  ? 'text-orange-700'
                  : 'text-slate-700'
              }`}
            >
              {formatBillionOrMillion(nonCashSummary.unallocatedAmount)}
            </div>
          </div>
        </div>

        {/* Stacked Distribution Bar across Categories */}
        {categoryTotals.length > 0 && nonCashSummary.allocatedTotal > 0 && (
          <div className="p-4 bg-slate-50/70 border border-slate-200/80 rounded-2xl space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span>سهم دسته‌بندی خدمات از بودجه غیرنقدی</span>
              <span className="tabular-nums text-slate-500 font-normal">
                مجموع تخصیص: {formatBillionOrMillion(nonCashSummary.allocatedTotal)}
              </span>
            </div>
            <div className="w-full h-3.5 bg-slate-200 rounded-full overflow-hidden flex">
              {categoryTotals.map((cat) => {
                const denom = Math.max(
                  nonCashSummary.contractNonCashTotal,
                  nonCashSummary.allocatedTotal,
                  1
                );
                const pct = Math.max(2, (cat.allocated / denom) * 100);
                return (
                  <div
                    key={cat.category}
                    title={`${cat.category}: ${formatBillionOrMillion(cat.allocated)}`}
                    style={{
                      width: `${pct}%`,
                      backgroundColor: CATEGORY_COLORS[cat.category] ?? '#64748B',
                    }}
                    className="h-full border-l border-white/60 last:border-l-0"
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-700">
              {categoryTotals.map((cat) => (
                <div key={cat.category} className="inline-flex items-center gap-1.5 tabular-nums">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: CATEGORY_COLORS[cat.category] ?? '#64748B',
                    }}
                  />
                  <span className="font-semibold">{cat.category}:</span>
                  <span>{formatBillionOrMillion(cat.allocated)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Quick Preset Chips + Manual Add */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 ml-1">
              افزودن سریع سرفصل:
            </span>
            {QUICK_NON_CASH_PRESETS.map((preset) => (
              <button
                key={preset.category}
                type="button"
                onClick={() => handleAddServiceRow(preset.category, preset.title)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-orange-50 hover:text-orange-800 border border-slate-200/80 hover:border-orange-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-orange-600" />
                {preset.category}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleAddServiceRow('تبلیغات و بازاریابی', '')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-orange-400" />
            ردیف غیرنقدی جدید
          </button>
        </div>

        {/* Non-Cash Line Items Table */}
        {breakdown.length === 0 ? (
          <div className="py-10 px-4 text-center bg-slate-50/70 border border-dashed border-slate-300 rounded-2xl space-y-2">
            <p className="text-sm font-bold text-slate-800">
              هنوز جزئیات خدمات غیرنقدی برای این تیم ثبت نشده است
            </p>
            <p className="text-xs text-slate-500 max-w-lg mx-auto leading-6">
              مثلاً اگر ۸۰ میلیارد تومان (۸۰٬۰۰۰ میلیون تومان) سرمایه غیرنقدی در قرارداد آمده، با دکمه‌های بالا مشخص کنید چقدر برای تبلیغات، زیرساخت فنی، فضای کار اشتراکی یا منتورینگ تخصیص داده شده است.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200/90 rounded-2xl">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                  <th className="py-3 px-3.5 whitespace-nowrap">دسته‌بندی خدمت</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">شرح دقیق خدمت</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">تخصیص‌یافته (م.ت)</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">مصرف‌شده (م.ت)</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">نرخ مصرف</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">توضیحات</th>
                  <th className="py-3 px-2.5 text-center whitespace-nowrap">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {breakdown.map((item) => {
                  const alloc = Number(item.allocatedAmount) || 0;
                  const cons = Number(item.consumedAmount) || 0;
                  const itemPct =
                    alloc > 0 ? Math.min(100, Math.round((cons / alloc) * 100)) : 0;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 min-w-[165px]">
                        <select
                          value={item.category}
                          onChange={(e) =>
                            updateBreakdown(
                              breakdown.map((it) =>
                                it.id === item.id
                                  ? { ...it, category: e.target.value }
                                  : it
                              )
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        >
                          {NON_CASH_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-2.5 px-3 min-w-[190px]">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            updateBreakdown(
                              breakdown.map((it) =>
                                it.id === item.id
                                  ? { ...it, title: e.target.value }
                                  : it
                              )
                            )
                          }
                          placeholder="مثلاً تبلیغات بنری، سرور ابری..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>

                      <td className="py-2.5 px-3 w-36">
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          value={
                            rawDrafts[`${item.id}_allocatedAmount`] !== undefined
                              ? rawDrafts[`${item.id}_allocatedAmount`]
                              : String(item.allocatedAmount ?? 0)
                          }
                          onChange={(e) =>
                            handleServiceNumericChange(
                              item.id,
                              'allocatedAmount',
                              e.target.value
                            )
                          }
                          onBlur={() =>
                            setRawDrafts((prev) => {
                              const next = { ...prev };
                              delete next[`${item.id}_allocatedAmount`];
                              return next;
                            })
                          }
                          className="w-full font-mono-ltr text-left text-xs font-extrabold px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>

                      <td className="py-2.5 px-3 w-36">
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          value={
                            rawDrafts[`${item.id}_consumedAmount`] !== undefined
                              ? rawDrafts[`${item.id}_consumedAmount`]
                              : String(item.consumedAmount ?? 0)
                          }
                          onChange={(e) =>
                            handleServiceNumericChange(
                              item.id,
                              'consumedAmount',
                              e.target.value
                            )
                          }
                          onBlur={() =>
                            setRawDrafts((prev) => {
                              const next = { ...prev };
                              delete next[`${item.id}_consumedAmount`];
                              return next;
                            })
                          }
                          className="w-full font-mono-ltr text-left text-xs font-bold px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>

                      <td className="py-2.5 px-3 w-28 tabular-nums">
                        <div className="text-[11px] font-bold text-slate-700 mb-1">
                          {formatNumber(itemPct, 0)}٪
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${itemPct}%` }}
                            className="h-full bg-emerald-500 rounded-full"
                          />
                        </div>
                      </td>

                      <td className="py-2.5 px-3 min-w-[160px]">
                        <input
                          type="text"
                          value={item.notes ?? ''}
                          onChange={(e) =>
                            updateBreakdown(
                              breakdown.map((it) =>
                                it.id === item.id
                                  ? { ...it, notes: e.target.value }
                                  : it
                              )
                            )
                          }
                          placeholder="یادداشت یا دوره مصرف..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>

                      <td className="py-2.5 px-2.5 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            updateBreakdown(breakdown.filter((it) => it.id !== item.id))
                          }
                          title="حذف ردیف"
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
