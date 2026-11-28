import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Briefcase,
  Check,
  ClipboardCopy,
  Eye,
  FilePenLine,
  HelpCircle,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Scale,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  CommitteeSeatId,
  CommitteeVerdict,
  InvestmentCommitteeMemberReview,
  InvestmentMemoData,
  MomentRecord,
  TeamRecord,
} from '../types/portfolio';
import { formatCurrencyMillion, formatNumber } from '../utils/formatters';
import {
  formatBillionOrMillion,
  getTeamNonCashSummary,
  getTeamRunwayInfo,
} from '../utils/portfolioMetrics';

interface TeamInvestmentMemoSubPageProps {
  team: TeamRecord;
  teamMoments: MomentRecord[];
  onChange: (updatedTeam: TeamRecord) => void;
  onSave: (updatedTeam: TeamRecord) => Promise<void>;
}

interface MemoFieldConfig {
  key: keyof Pick<
    InvestmentMemoData,
    | 'oneLiner'
    | 'corePainAndCurrentSolution'
    | 'tenXAdvantage'
    | 'focusAndExclusions'
    | 'techAndOpsArchitecture'
    | 'scalabilityBottleneck'
    | 'growthFlywheel'
    | 'realMarketSize'
    | 'competitorsAndSubstitutes'
    | 'supplierAndCustomerPower'
    | 'revenueModel'
    | 'currentTraction'
    | 'unitEconomics'
    | 'liquidityAndRunway'
    | 'teamAndTrackRecord'
    | 'capTableSummary'
    | 'macroAndRegulatoryRisks'
    | 'theAsk'
  >;
  label: string;
  hint: string;
  rows?: number;
}

interface MemoSectionConfig {
  number: string;
  seatId: CommitteeSeatId;
  title: string;
  committeeCredit: string;
  fields: MemoFieldConfig[];
}

const MEMO_SECTIONS: MemoSectionConfig[] = [
  {
    number: '۱',
    seatId: 'thiel_jobs',
    title: 'هویت، مساله و ادعای انحصاری',
    committeeCredit: 'خوراک پیتر تیل و استیو جابز',
    fields: [
      {
        key: 'oneLiner',
        label: 'تعریف یک‌خطی محصول',
        hint: 'دقیقاً چه می‌کنند؟',
        rows: 2,
      },
      {
        key: 'corePainAndCurrentSolution',
        label: 'درد اصلی و راه‌حل فعلی بازار',
        hint: 'مشتریان الان بدون این محصول چطور کارشان را راه می‌اندازند؟',
        rows: 3,
      },
      {
        key: 'tenXAdvantage',
        label: 'برتری ۱۰ برابری (نه ۱۰ درصدی)',
        hint: 'چرا این راه‌حل به شکل رادیکالی از رقبا بهتر، ارزان‌تر یا سریع‌تر است؟',
        rows: 3,
      },
      {
        key: 'focusAndExclusions',
        label: 'تمرکز و حذف‌ها',
        hint: 'تیم تصمیم گرفته وارد چه بخش‌هایی نشود و روی چه فیچر واحدی متمرکز بماند؟',
        rows: 3,
      },
    ],
  },
  {
    number: '۲',
    seatId: 'musk_bezos',
    title: 'عملیات، زیرساخت و تکنولوژی',
    committeeCredit: 'خوراک ایلان ماسک و جف بزوس',
    fields: [
      {
        key: 'techAndOpsArchitecture',
        label: 'معماری فنی و عملیاتی',
        hint: 'محصول چطور ساخته و تحویل داده می‌شود؟ آیا تکنولوژی عمیق دارد یا صرفاً عملیات است؟',
        rows: 3,
      },
      {
        key: 'scalabilityBottleneck',
        label: 'گلوگاه اصلی مقیاس‌پذیری',
        hint: 'اگر فردا تقاضا ۱۰۰ برابر شود، کجای سیستم اول می‌شکند؟',
        rows: 3,
      },
      {
        key: 'growthFlywheel',
        label: 'چرخه رشد (Flywheel)',
        hint: 'چطور اضافه شدن هر مشتری جدید، جذب مشتری بعدی را ارزان‌تر یا محصول را بهتر می‌کند؟',
        rows: 3,
      },
    ],
  },
  {
    number: '۳',
    seatId: 'porter_andreessen',
    title: 'بازار و زمین بازی رقابتی',
    committeeCredit: 'خوراک مایکل پورتر و مارک اندریسن',
    fields: [
      {
        key: 'realMarketSize',
        label: 'اندازه بازار واقعی و قابل دسترس',
        hint: 'پتانسیل سقف درآمدی این بازار چقدر است؟',
        rows: 3,
      },
      {
        key: 'competitorsAndSubstitutes',
        label: 'رقبای مستقیم و جایگزین‌ها',
        hint: 'چه کسانی همین الان در این زمین بازی می‌کنند و چرا غول‌های فعلی این کار را نمی‌کنند؟',
        rows: 3,
      },
      {
        key: 'supplierAndCustomerPower',
        label: 'قدرت تامین‌کنندگان و مشتریان',
        hint: 'آیا تیم به یک تامین‌کننده یا پلتفرم خاص وابسته است؟ آیا مشتریان به راحتی جایگزینش می‌کنند؟',
        rows: 3,
      },
    ],
  },
  {
    number: '۴',
    seatId: 'buffett',
    title: 'موتور مالی و اقتصاد واحد',
    committeeCredit: 'خوراک وارن بافت',
    fields: [
      {
        key: 'revenueModel',
        label: 'مدل درآمدی',
        hint: 'چطور پول درمی‌آورند؟ کارمزد، اشتراک، فروش مستقیم و...',
        rows: 3,
      },
      {
        key: 'currentTraction',
        label: 'متریک‌های کلیدی فعلی (Traction)',
        hint: 'درآمد ماهانه (MRR/GMV)، تعداد مشتریان فعال، نرخ رشد ماهانه',
        rows: 3,
      },
      {
        key: 'unitEconomics',
        label: 'اقتصاد واحد (Unit Economics)',
        hint: 'هزینه جذب هر مشتری (CAC)، ارزش طول عمر مشتری (LTV)، حاشیه سود ناخالص و خالص',
        rows: 3,
      },
      {
        key: 'liquidityAndRunway',
        label: 'وضعیت نقدینگی',
        hint: 'نرخ پول‌سوزی ماهانه (Burn Rate) و نقطه سر‌به‌سر',
        rows: 3,
      },
    ],
  },
  {
    number: '۵',
    seatId: 'dalio',
    title: 'تیم، سهامداری و ریسک‌های کلان',
    committeeCredit: 'خوراک ری دالیو',
    fields: [
      {
        key: 'teamAndTrackRecord',
        label: 'ترکیب تیم و سوابق',
        hint: 'هم‌بنیانگذاران چه کسانی هستند، چه تخصصی دارند و چند وقت است با هم کار می‌کنند؟',
        rows: 3,
      },
      {
        key: 'capTableSummary',
        label: 'جدول سهامداری (Cap Table)',
        hint: 'ترکیب فعلی سهام و سرمایه‌گذاران قبلی',
        rows: 3,
      },
      {
        key: 'macroAndRegulatoryRisks',
        label: 'ریسک‌های محیطی و رگولاتوری',
        hint: 'وابستگی به مجوزهای دولتی، نرخ ارز، قیمت انرژی یا قوانین خاص',
        rows: 3,
      },
      {
        key: 'theAsk',
        label: 'خواسته تیم از ما (The Ask)',
        hint: 'چقدر سرمایه یا چه نوع آورده‌ای می‌خواهند و در ازای چه درصدی؟ پول دقیقاً کجا خرج می‌شود؟',
        rows: 3,
      },
    ],
  },
];

const DEFAULT_COMMITTEE_SEATS: ReadonlyArray<{
  id: CommitteeSeatId;
  seatTitle: string;
  lensTitle: string;
}> = [
  {
    id: 'thiel_jobs',
    seatTitle: 'پیتر تیل و استیو جابز',
    lensTitle: 'هویت، انحصار و برتری ۱۰ برابری',
  },
  {
    id: 'musk_bezos',
    seatTitle: 'ایلان ماسک و جف بزوس',
    lensTitle: 'عملیات، زیرساخت و مقیاس‌پذیری',
  },
  {
    id: 'porter_andreessen',
    seatTitle: 'مایکل پورتر و مارک اندریسن',
    lensTitle: 'بازار و زمین بازی رقابتی',
  },
  {
    id: 'buffett',
    seatTitle: 'وارن بافت',
    lensTitle: 'موتور مالی و اقتصاد واحد',
  },
  {
    id: 'dalio',
    seatTitle: 'ری دالیو',
    lensTitle: 'تیم، سهامداری و ریسک‌های کلان',
  },
];

const VERDICT_META: Record<
  CommitteeVerdict,
  { label: string; textClass: string; bgClass: string }
> = {
  STRONG_YES: {
    label: 'تایید قاطع برای سرمایه‌گذاری',
    textClass: 'text-emerald-800',
    bgClass: 'bg-emerald-50 border-emerald-200',
  },
  CONDITIONAL: {
    label: 'تایید مشروط به رفع شروط دیل',
    textClass: 'text-amber-800',
    bgClass: 'bg-amber-50 border-amber-200',
  },
  CAUTIOUS: {
    label: 'نیازمند ارزیابی عمیق‌تر (Due Diligence)',
    textClass: 'text-orange-800',
    bgClass: 'bg-orange-50 border-orange-200',
  },
  PASS: {
    label: 'توصیه به عدم ورود در شرایط فعلی',
    textClass: 'text-red-800',
    bgClass: 'bg-red-50 border-red-200',
  },
};

function createEmptyMemo(): InvestmentMemoData {
  return {
    dealThesisInput: '',
    dealStructureSummary: '',
    executiveVerdict: '',
    oneLiner: '',
    corePainAndCurrentSolution: '',
    tenXAdvantage: '',
    focusAndExclusions: '',
    techAndOpsArchitecture: '',
    scalabilityBottleneck: '',
    growthFlywheel: '',
    realMarketSize: '',
    competitorsAndSubstitutes: '',
    supplierAndCustomerPower: '',
    revenueModel: '',
    currentTraction: '',
    unitEconomics: '',
    liquidityAndRunway: '',
    teamAndTrackRecord: '',
    capTableSummary: '',
    macroAndRegulatoryRisks: '',
    theAsk: '',
    committeeReviews: [],
    dataGaps: [],
  };
}

function buildMarkdownDossier(team: TeamRecord, memo: InvestmentMemoData): string {
  const lines: string[] = [
    `# پرونده ورودی میز سرمایه‌گذاری: ${team.name}`,
    '',
  ];

  if (memo.dealStructureSummary.trim()) {
    lines.push('## جمع‌بندی ساختار دیل پیشنهادی');
    lines.push(memo.dealStructureSummary.trim());
    lines.push('');
  }

  if (memo.executiveVerdict.trim()) {
    lines.push('## اجماع کمیته سرمایه‌گذاری');
    lines.push(memo.executiveVerdict.trim());
    lines.push('');
  }

  for (const section of MEMO_SECTIONS) {
    lines.push(`## ${section.number}. ${section.title} (${section.committeeCredit})`);
    for (const field of section.fields) {
      const value = memo[field.key]?.trim() || '—';
      lines.push(`- **${field.label}:** ${value}`);
    }
    lines.push('');
  }

  if (memo.committeeReviews.length > 0) {
    lines.push('## نظرات تخصصی اعضای کمیته سرمایه‌گذاری');
    for (const review of memo.committeeReviews) {
      const verdictText = VERDICT_META[review.verdict]?.label ?? review.verdict;
      lines.push(`### ${review.seatTitle} (${review.lensTitle}) — ${verdictText}`);
      lines.push(review.analysis);
      if (review.keyCondition) {
        lines.push(`- **شرط کلیدی دیل:** ${review.keyCondition}`);
      }
      if (review.toughQuestions.length > 0) {
        lines.push('- **سوالات کلیدی برای تیم:**');
        review.toughQuestions.forEach((q) => lines.push(`  - ${q}`));
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function TeamInvestmentMemoSubPage({
  team,
  teamMoments,
  onChange,
  onSave,
}: TeamInvestmentMemoSubPageProps) {
  const [memo, setMemo] = useState<InvestmentMemoData>(
    () => team.investmentMemo ?? createEmptyMemo()
  );
  const [viewMode, setViewMode] = useState<'edit' | 'investor'>('edit');
  const [selectedSeat, setSelectedSeat] = useState<CommitteeSeatId | 'all'>('all');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  useEffect(() => {
    setMemo(team.investmentMemo ?? createEmptyMemo());
    setErrorMsg(null);
    setNoticeMsg(null);
  }, [team.id, team.investmentMemo]);

  const runwayInfo = useMemo(() => getTeamRunwayInfo(team), [team]);
  const nonCashSummary = useMemo(() => getTeamNonCashSummary(team), [team]);

  const hasGeneratedContent = useMemo(
    () =>
      Boolean(
        memo.oneLiner.trim() ||
          memo.dealStructureSummary.trim() ||
          memo.committeeReviews.length > 0
      ),
    [memo]
  );

  const updateMemoField = <K extends keyof InvestmentMemoData>(
    key: K,
    value: InvestmentMemoData[K]
  ) => {
    const nextMemo: InvestmentMemoData = {
      ...memo,
      [key]: value,
      updatedAt: new Date().toISOString(),
    };
    setMemo(nextMemo);
    onChange({
      ...team,
      investmentMemo: nextMemo,
    });
  };

  const handleGenerateMemo = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setIsGenerating(true);

    try {
      const response = await fetch('/api/generate-investment-memo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          team,
          moments: teamMoments,
          dealThesisInput: memo.dealThesisInput,
          existingMemo: hasGeneratedContent ? memo : undefined,
        }),
      });

      const data = (await response.json()) as {
        success?: boolean;
        memo?: InvestmentMemoData;
        error?: string;
      };

      if (!response.ok || !data.memo) {
        throw new Error(
          data.error || 'خطا در تدوین طرح توجیهی توسط کمیته سرمایه‌گذاری'
        );
      }

      const nextMemo: InvestmentMemoData = {
        ...createEmptyMemo(),
        ...data.memo,
        dealThesisInput: memo.dealThesisInput,
      };
      const updatedTeam: TeamRecord = {
        ...team,
        investmentMemo: nextMemo,
      };

      setMemo(nextMemo);
      onChange(updatedTeam);

      try {
        await onSave(updatedTeam);
        setNoticeMsg(
          `طرح توجیهی بر اساس ${formatNumber(teamMoments.length, 0)} گزارش و استراتژی دیل شما تدوین و در حافظه ابری ذخیره شد.`
        );
      } catch (saveErr: unknown) {
        setNoticeMsg(
          'طرح توجیهی تولید شد، اما در ذخیره خودکار ابری خطایی رخ داد. می‌توانید مجدداً دکمه «ذخیره در کلود» را بزنید.'
        );
        console.warn(saveErr);
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'خطا در ارتباط با سرور برای تشکیل جلسه کمیته سرمایه‌گذاری'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleManualSave = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setIsSaving(true);
    try {
      const nextMemo: InvestmentMemoData = {
        ...memo,
        updatedAt: new Date().toISOString(),
      };
      const updatedTeam: TeamRecord = {
        ...team,
        investmentMemo: nextMemo,
      };
      setMemo(nextMemo);
      onChange(updatedTeam);
      await onSave(updatedTeam);
      setNoticeMsg('تغییرات پرونده میز سرمایه‌گذاری با موفقیت در حافظه ابری ذخیره شد.');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'خطا در ذخیره‌سازی طرح توجیهی'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyMarkdown = async () => {
    const md = buildMarkdownDossier(team, memo);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 2500);
    } catch {
      setErrorMsg('امکان کپی خودکار در کلیپ‌بورد مرورگر وجود نداشت.');
    }
  };

  const visibleReviews: InvestmentCommitteeMemberReview[] = useMemo(() => {
    if (selectedSeat === 'all') return memo.committeeReviews;
    return memo.committeeReviews.filter((r) => r.id === selectedSeat);
  }, [memo.committeeReviews, selectedSeat]);

  const pnlCount = team.pnlRecords?.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Deal Strategy & IC Generation Desk (Hidden in print) */}
      <section className="no-print exec-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-slate-900 text-orange-400 flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  میز سرمایه‌گذاری و طرح توجیهی — {team.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  استراتژی دیل خود را بنویسید تا ۵ کرسی کمیته سرمایه‌گذاری با ترکیب گزارش‌ها، قرارداد، سهامداری و داده‌های مالی، پرونده آماده ارائه به سرمایه‌گذاران تدوین کنند.
                </p>
              </div>
            </div>

            {/* Clean unboxed context metadata */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 pt-1 tabular-nums">
              <span>{formatNumber(teamMoments.length, 0)} گزارش جلسه</span>
              <span aria-hidden="true">·</span>
              <span>
                ارزش‌گذاری: {formatCurrencyMillion(team.estimatedValuation)} م.ت
              </span>
              <span aria-hidden="true">·</span>
              <span>
                سرمایه‌گذاری: {formatCurrencyMillion(team.investmentAmount)} م.ت
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatNumber(pnlCount, 0)} دوره P&amp;L</span>
              {nonCashSummary.contractNonCashTotal > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    خدمات غیرنقدی:{' '}
                    {formatBillionOrMillion(nonCashSummary.contractNonCashTotal)}
                  </span>
                </>
              )}
              {memo.generatedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    آخرین تدوین:{' '}
                    {new Date(memo.generatedAt).toLocaleDateString('fa-IR')}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'edit'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FilePenLine className="w-3.5 h-3.5" />
                ویرایش و تدوین
              </button>
              <button
                type="button"
                onClick={() => setViewMode('investor')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'investor'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                نسخه ارائه سرمایه‌گذار
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedMarkdown ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <ClipboardCopy className="w-3.5 h-3.5 text-slate-500" />
              )}
              {copiedMarkdown ? 'کپی شد' : 'کپی متن کامل'}
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('investor');
                setTimeout(() => window.print(), 120);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              خروجی PDF
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={handleManualSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              ذخیره در کلود
            </button>
          </div>
        </div>

        {/* User's Deal Strategy Input */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="deal-thesis-input"
              className="text-sm font-bold text-slate-900 flex items-center gap-2"
            >
              <Briefcase className="w-4 h-4 text-orange-600" />
              نحوه دیل و استراتژی پیشنهادی شما با این تیم
            </label>
            <span className="text-[11px] text-slate-500">
              شرایط ارزش‌گذاری، ترکیب نقدی/غیرنقدی، ترانش‌های KPI و زاویه اقناع سرمایه‌گذار را بنویسید
            </span>
          </div>

          <textarea
            id="deal-thesis-input"
            rows={4}
            value={memo.dealThesisInput}
            onChange={(e) => updateMemoField('dealThesisInput', e.target.value)}
            placeholder={`مثال: می‌خواهیم با ${team.name} روی ارزش‌گذاری فعلی با ترکیب ۳۰٪ نقدی و ۷۰٪ خدمات غیرنقدی (تبلیغات باسلام + زیرساخت ابری) وارد شویم؛ آزادسازی ترانش دوم مشروط به رسیدن به نرخ رشد ماهانه ۲۰٪ و بهبود حاشیه سود PC2 باشد. هدف ارائه این فایل به سرمایه‌گذاران راند بعدی و کمیته هیئت‌مدیره است...`}
            className="w-full text-sm p-4 bg-slate-50/75 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white leading-7 text-slate-800 transition-colors"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-500">
              اعضای حاضر در کمیته: پیتر تیل و استیو جابز · ایلان ماسک و جف بزوس · مایکل پورتر و مارک اندریسن · وارن بافت · ری دالیو
            </div>

            <button
              type="button"
              disabled={isGenerating}
              onClick={handleGenerateMemo}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  کمیته در حال تحلیل گزارش‌ها و تدوین پرونده است...
                </>
              ) : hasGeneratedContent ? (
                <>
                  <RefreshCw className="w-4 h-4" />
                  بروزرسانی طرح توجیهی با آخرین گزارش‌ها و دیل جدید
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  تشکیل جلسه کمیته و نگارش طرح توجیهی کامل
                </>
              )}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {noticeMsg && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-800 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{noticeMsg}</span>
          </div>
        )}
      </section>

      {/* Investment Committee 5-Chair Bench */}
      {memo.committeeReviews.length > 0 && (
        <section className="exec-card rounded-2xl p-6 space-y-5 print-break-inside-avoid">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200/80 text-orange-700 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  صورت‌جلسه و قضاوت ۵ کرسی کمیته سرمایه‌گذاری
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  تحلیل مستقل هر کرسی، شرط کلیدی ورود به دیل و سوالات چالشی برای جلسه با بنیانگذاران
                </p>
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setSelectedSeat('all')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedSeat === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                همه ۵ کرسی
              </button>
              {DEFAULT_COMMITTEE_SEATS.map((seat) => (
                <button
                  key={seat.id}
                  type="button"
                  onClick={() => setSelectedSeat(seat.id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedSeat === seat.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {seat.seatTitle}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleReviews.map((review) => {
              const verdictInfo =
                VERDICT_META[review.verdict] ?? VERDICT_META.CONDITIONAL;
              return (
                <article
                  key={review.id}
                  className="p-5 bg-slate-50/70 border border-slate-200/90 rounded-xl space-y-3.5 print-break-inside-avoid"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-200/70">
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900">
                        {review.seatTitle}
                      </h4>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {review.lensTitle}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${verdictInfo.bgClass} ${verdictInfo.textClass}`}
                    >
                      {verdictInfo.label}
                    </span>
                  </div>

                  <p className="text-xs sm:text-[13px] text-slate-700 leading-7 whitespace-pre-line">
                    {review.analysis}
                  </p>

                  {review.keyCondition && (
                    <div className="p-3 bg-white border border-slate-200/80 rounded-lg space-y-1">
                      <div className="text-[11px] font-bold text-slate-500">
                        شرط کلیدی این کرسی برای دیل
                      </div>
                      <p className="text-xs font-semibold text-slate-900 leading-6">
                        {review.keyCondition}
                      </p>
                    </div>
                  )}

                  {review.toughQuestions.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
                        <HelpCircle className="w-3.5 h-3.5 text-orange-600" />
                        سوالات چالشی برای بنیانگذاران
                      </div>
                      <ul className="space-y-1.5 pr-4 list-disc text-xs text-slate-700 leading-6">
                        {review.toughQuestions.map((q, qIdx) => (
                          <li key={`${review.id}_q_${qIdx}`}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Investor Dossier Document (# پرونده ورودی میز سرمایه‌گذاری) */}
      <article className="exec-card rounded-2xl p-6 sm:p-8 space-y-8">
        {/* Document Header & Executive Snapshot */}
        <header className="pb-6 border-b border-slate-200 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-orange-600">
                پرتفوی سرمایه‌گذاری ۱۰۰ سلام و باسلام · طرح توجیهی کمیته سرمایه‌گذاری
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                پرونده ورودی میز سرمایه‌گذاری: {team.name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
                <span>مرحله: {team.stage}</span>
                <span aria-hidden="true">·</span>
                <span>حوزه: {team.pillar}</span>
                <span aria-hidden="true">·</span>
                <span>مدل سرمایه: {team.source} ({team.injectionType})</span>
                <span aria-hidden="true">·</span>
                <span>
                  تاریخ سند:{' '}
                  {new Date(memo.updatedAt || Date.now()).toLocaleDateString('fa-IR')}
                </span>
              </div>
            </div>
          </div>

          {/* Concise Executive Financial Metrics Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1">
            <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
              <div className="text-[11px] font-semibold text-slate-500">
                ارزش‌گذاری تخمینی
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-1 tabular-nums">
                {formatBillionOrMillion(team.estimatedValuation)}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
              <div className="text-[11px] font-semibold text-slate-500">
                سرمایه‌گذاری کل
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-1 tabular-nums">
                {formatBillionOrMillion(team.investmentAmount)}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
              <div className="text-[11px] font-semibold text-slate-500">
                آخرین GMV
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-1 tabular-nums">
                {team.gmv > 0 ? formatBillionOrMillion(team.gmv) : 'ثبت نشده'}
              </div>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
              <div className="text-[11px] font-semibold text-slate-500">
                باند فرود نقدینگی (Runway)
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-1 tabular-nums">
                {runwayInfo.runwayMonths !== null
                  ? `${formatNumber(runwayInfo.runwayMonths, 1)} ماه`
                  : runwayInfo.label}
              </div>
            </div>
          </div>

          {/* Deal Structure & Executive Consensus */}
          {(viewMode === 'edit' ||
            memo.dealStructureSummary.trim() ||
            memo.executiveVerdict.trim()) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
              <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-xl space-y-2">
                <label className="block text-xs font-extrabold text-slate-900">
                  ساختار دیل پیشنهادی برای سرمایه‌گذاران
                </label>
                {viewMode === 'edit' ? (
                  <textarea
                    rows={4}
                    value={memo.dealStructureSummary}
                    onChange={(e) =>
                      updateMemoField('dealStructureSummary', e.target.value)
                    }
                    placeholder="جمع‌بندی ساختار دیل، مدل ورود و منطق جذابیت برای سرمایه‌گذاران..."
                    className="w-full text-xs sm:text-sm p-3 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600 leading-7 text-slate-800"
                  />
                ) : (
                  <p className="text-sm text-slate-800 leading-7 whitespace-pre-line">
                    {memo.dealStructureSummary || '—'}
                  </p>
                )}
              </div>

              <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-xl space-y-2">
                <label className="block text-xs font-extrabold text-slate-900">
                  اجماع و جمع‌بندی نهایی کمیته سرمایه‌گذاری
                </label>
                {viewMode === 'edit' ? (
                  <textarea
                    rows={4}
                    value={memo.executiveVerdict}
                    onChange={(e) =>
                      updateMemoField('executiveVerdict', e.target.value)
                    }
                    placeholder="جمع‌بندی کمیته سرمایه‌گذاری درباره نقاط قوت، ریسک اصلی و پیشنهاد تصمیم..."
                    className="w-full text-xs sm:text-sm p-3 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600 leading-7 text-slate-800"
                  />
                ) : (
                  <p className="text-sm text-slate-800 leading-7 whitespace-pre-line">
                    {memo.executiveVerdict || '—'}
                  </p>
                )}
              </div>
            </div>
          )}
        </header>

        {/* Empty Prompt Callout when nothing generated yet in investor view */}
        {!hasGeneratedContent && viewMode === 'investor' && (
          <div className="py-12 text-center space-y-3 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
            <Bot className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-bold text-slate-800">
              هنوز طرح توجیهی برای {team.name} تدوین نشده است
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-6">
              در کادر بالا نحوه دیل مدنظر خود را بنویسید و روی «تشکیل جلسه کمیته و نگارش طرح توجیهی کامل» کلیک کنید تا ۵ کرسی کمیته، فایل کامل را آماده کنند.
            </p>
          </div>
        )}

        {/* The 5 Structured Sections */}
        <div className="space-y-8">
          {MEMO_SECTIONS.map((section) => (
            <section
              key={section.seatId}
              className="space-y-4 pb-7 border-b border-slate-100 last:border-b-0 last:pb-0 print-break-inside-avoid"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  {section.number}. {section.title}
                </h2>
                <span className="text-xs font-semibold text-orange-700">
                  {section.committeeCredit}
                </span>
              </div>

              <div className="space-y-4">
                {section.fields.map((field) => {
                  const val = memo[field.key];
                  return (
                    <div key={field.key} className="space-y-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <label
                          htmlFor={`memo-${field.key}`}
                          className="text-sm font-bold text-slate-900"
                        >
                          {field.label}
                        </label>
                        {viewMode === 'edit' && (
                          <span className="text-[11px] text-slate-500">
                            {field.hint}
                          </span>
                        )}
                      </div>

                      {viewMode === 'edit' ? (
                        <textarea
                          id={`memo-${field.key}`}
                          rows={field.rows ?? 3}
                          value={val}
                          onChange={(e) =>
                            updateMemoField(field.key, e.target.value)
                          }
                          placeholder={field.hint}
                          className="w-full text-sm p-3.5 bg-slate-50/60 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white leading-7 text-slate-800 transition-colors"
                        />
                      ) : (
                        <div className="text-sm text-slate-700 leading-7 whitespace-pre-line pr-1">
                          {val.trim() || (
                            <span className="text-slate-400 italic">
                              تکمیل نشده ({field.hint})
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </article>

      {/* Data Gaps Checklist (Internal only — hidden in print) */}
      {memo.dataGaps.length > 0 && (
        <section className="no-print exec-card rounded-2xl p-6 space-y-3.5">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                شکاف‌های اطلاعاتی نیازمند شفاف‌سازی پیش از ارسال به سرمایه‌گذار
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                این موارد در گزارش‌های فعلی تیم موجود نبود و کمیته از عددسازی پرهیز کرده است؛ پیش از ارائه نهایی از بنیانگذاران استعلام بگیرید.
              </p>
            </div>
          </div>

          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
            {memo.dataGaps.map((gap, idx) => (
              <li
                key={`gap_${idx}`}
                className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-xl text-xs text-slate-800 leading-6"
              >
                {gap}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
