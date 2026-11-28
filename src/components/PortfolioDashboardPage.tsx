import { useEffect, useMemo, useRef } from 'react';
import Chart from 'chart.js/auto';
import {
  AlertTriangle,
  ArrowUpLeft,
  Flame,
  Gem,
  Layers,
  Pencil,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  LIFECYCLE_STAGES,
  NON_CASH_CATEGORIES,
  TeamRecord,
  TeamSubPage,
} from '../types/portfolio';
import { formatNumber } from '../utils/formatters';
import {
  formatBillionOrMillion,
  getBasalamEquityValue,
  getBasalamOwnershipPct,
  getTeamCapitalSplit,
  getTeamMomGrowthInfo,
  getTeamNonCashSummary,
  getTeamRunwayInfo,
} from '../utils/portfolioMetrics';
import { TeamLogo } from './TeamLogo';

interface PortfolioDashboardPageProps {
  allTeams: TeamRecord[];
  onOpenTeamProfile: (teamId: string, subPage?: TeamSubPage) => void;
  onOpenTeamsBoard: () => void;
}

export function PortfolioDashboardPage({
  allTeams,
  onOpenTeamProfile,
  onOpenTeamsBoard,
}: PortfolioDashboardPageProps) {
  const capitalChartRef = useRef<HTMLCanvasElement | null>(null);
  const capitalChartInstance = useRef<Chart | null>(null);
  const growthChartRef = useRef<HTMLCanvasElement | null>(null);
  const growthChartInstance = useRef<Chart | null>(null);

  // Strictly active Portfolio stage teams
  const portfolioTeams = useMemo(
    () =>
      allTeams
        .filter((t) => t.stage === 'Portfolio')
        .sort((a, b) => b.estimatedValuation - a.estimatedValuation),
    [allTeams]
  );

  // Core Portfolio Aggregate KPIs
  const portfolioSummary = useMemo(() => {
    let totalValuation = 0;
    let totalBasalamEquityValue = 0;
    let totalCashInjected = 0;
    let totalNonCashInjected = 0;
    let totalInjected = 0;
    let totalNonCashAllocated = 0;
    let totalNonCashConsumed = 0;

    let criticalRunwayCount = 0;
    let warningRunwayCount = 0;
    let healthyRunwayCount = 0;
    let missingRunwayCount = 0;

    const growthValues: number[] = [];

    for (const team of portfolioTeams) {
      totalValuation += Number(team.estimatedValuation) || 0;
      totalBasalamEquityValue += getBasalamEquityValue(team);

      const split = getTeamCapitalSplit(team);
      totalCashInjected += split.cashInjected;
      totalNonCashInjected += split.nonCashInjected;
      totalInjected += split.totalInjected;

      const nc = getTeamNonCashSummary(team);
      totalNonCashAllocated += nc.allocatedTotal;
      totalNonCashConsumed += nc.consumedTotal;

      const runway = getTeamRunwayInfo(team);
      if (runway.status === 'critical') criticalRunwayCount++;
      else if (runway.status === 'warning') warningRunwayCount++;
      else if (runway.status === 'healthy') healthyRunwayCount++;
      else missingRunwayCount++;

      const mom = getTeamMomGrowthInfo(team);
      if (mom.value !== null) {
        growthValues.push(mom.value);
      }
    }

    const avgMomGrowth =
      growthValues.length > 0
        ? growthValues.reduce((s, v) => s + v, 0) / growthValues.length
        : null;

    const portfolioMoic =
      totalInjected > 0 ? totalBasalamEquityValue / totalInjected : null;

    const overallMoic =
      totalInjected > 0 ? totalValuation / totalInjected : null;

    const nonCashDenom = Math.max(totalNonCashInjected, totalNonCashAllocated);
    const nonCashConsumptionPct =
      nonCashDenom > 0 ? Math.round((totalNonCashConsumed / nonCashDenom) * 100) : 0;

    return {
      totalValuation,
      totalBasalamEquityValue,
      totalCashInjected,
      totalNonCashInjected,
      totalInjected,
      totalNonCashAllocated,
      totalNonCashConsumed,
      nonCashConsumptionPct,
      criticalRunwayCount,
      warningRunwayCount,
      healthyRunwayCount,
      missingRunwayCount,
      avgMomGrowth,
      portfolioMoic,
      overallMoic,
    };
  }, [portfolioTeams]);

  // Investment Funnel across all stages
  const funnelData = useMemo(() => {
    const maxCount = Math.max(
      1,
      ...LIFECYCLE_STAGES.map(
        (s) => allTeams.filter((t) => t.stage === s.key).length
      )
    );
    return LIFECYCLE_STAGES.map((stage) => {
      const stageTeams = allTeams.filter((t) => t.stage === stage.key);
      const capital = stageTeams.reduce(
        (sum, t) => sum + (Number(t.investmentAmount) || 0),
        0
      );
      const pctOfMax =
        stageTeams.length > 0
          ? Math.max(14, Math.round((stageTeams.length / maxCount) * 100))
          : 6;
      const pctOfAll =
        allTeams.length > 0
          ? Math.round((stageTeams.length / allTeams.length) * 100)
          : 0;

      return {
        ...stage,
        count: stageTeams.length,
        capital,
        pctOfMax,
        pctOfAll,
      };
    });
  }, [allTeams]);

  // Runway Heatmap rows sorted most urgent first
  const runwayHeatmapRows = useMemo(() => {
    const rank: Record<string, number> = {
      critical: 0,
      warning: 1,
      missing: 2,
      healthy: 3,
    };

    return portfolioTeams
      .map((team) => ({
        team,
        runway: getTeamRunwayInfo(team),
        mom: getTeamMomGrowthInfo(team),
        split: getTeamCapitalSplit(team),
      }))
      .sort((a, b) => {
        const ra = rank[a.runway.status] ?? 4;
        const rb = rank[b.runway.status] ?? 4;
        if (ra !== rb) return ra - rb;
        const ma = a.runway.runwayMonths ?? 9999;
        const mb = b.runway.runwayMonths ?? 9999;
        return ma - mb;
      });
  }, [portfolioTeams]);

  // MoM Growth rows sorted descending
  const growthRankedRows = useMemo(() => {
    return portfolioTeams
      .map((team) => ({
        team,
        mom: getTeamMomGrowthInfo(team),
      }))
      .sort((a, b) => (b.mom.value ?? -9999) - (a.mom.value ?? -9999));
  }, [portfolioTeams]);

  // Non-Cash Services Rollup across Portfolio teams
  const portfolioNonCashByCategory = useMemo(() => {
    const map = new Map<
      string,
      { allocated: number; consumed: number; teams: Set<string> }
    >();
    for (const cat of NON_CASH_CATEGORIES) {
      map.set(cat, { allocated: 0, consumed: 0, teams: new Set() });
    }

    for (const team of portfolioTeams) {
      for (const item of team.nonCashBreakdown ?? []) {
        const cat = item.category || 'سایر خدمات';
        const prev = map.get(cat) ?? {
          allocated: 0,
          consumed: 0,
          teams: new Set<string>(),
        };
        prev.allocated += Number(item.allocatedAmount) || 0;
        prev.consumed += Number(item.consumedAmount) || 0;
        prev.teams.add(team.name);
        map.set(cat, prev);
      }
    }

    return Array.from(map.entries())
      .map(([category, data]) => ({
        category,
        allocated: data.allocated,
        consumed: data.consumed,
        teamNames: Array.from(data.teams),
      }))
      .filter((row) => row.allocated > 0 || row.consumed > 0)
      .sort((a, b) => b.allocated - a.allocated);
  }, [portfolioTeams]);

  // Chart 1: Injected Capital vs Current Valuation & Basalam Share Value
  useEffect(() => {
    const canvas = capitalChartRef.current;
    if (!canvas) return;
    if (capitalChartInstance.current) {
      capitalChartInstance.current.destroy();
      capitalChartInstance.current = null;
    }
    if (portfolioTeams.length === 0) return;

    Chart.defaults.font.family = "'Vazirmatn', system-ui, sans-serif";
    const chartTeams = portfolioTeams.slice(0, 10);

    capitalChartInstance.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: chartTeams.map((t) => t.name),
        datasets: [
          {
            label: 'سرمایه تزریق‌شده (نقد + غیرنقدی)',
            data: chartTeams.map((t) => getTeamCapitalSplit(t).totalInjected),
            backgroundColor: '#F97316',
            borderRadius: 6,
          },
          {
            label: 'ارزش سهم باسلام (م.ت)',
            data: chartTeams.map((t) => Math.round(getBasalamEquityValue(t))),
            backgroundColor: '#0F172A',
            borderRadius: 6,
          },
          {
            label: 'ارزش کل فعلی تیم (م.ت)',
            data: chartTeams.map((t) => Number(t.estimatedValuation) || 0),
            backgroundColor: '#CBD5E1',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            rtl: true,
            labels: {
              boxWidth: 10,
              usePointStyle: true,
              pointStyle: 'circle',
              font: { size: 11 },
              color: '#475569',
            },
          },
          tooltip: {
            rtl: true,
            backgroundColor: '#0F172A',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) =>
                `${ctx.dataset.label}: ${formatBillionOrMillion(Number(ctx.parsed.y) || 0)}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 11 }, color: '#334155' },
          },
          y: {
            beginAtZero: true,
            grid: { color: '#F1F5F9' },
            ticks: {
              font: { size: 10 },
              color: '#64748B',
              callback: (v) => formatNumber(Number(v), 0),
            },
          },
        },
      },
    });

    return () => {
      if (capitalChartInstance.current) {
        capitalChartInstance.current.destroy();
        capitalChartInstance.current = null;
      }
    };
  }, [portfolioTeams]);

  // Chart 2: MoM Growth Rate Comparison
  useEffect(() => {
    const canvas = growthChartRef.current;
    if (!canvas) return;
    if (growthChartInstance.current) {
      growthChartInstance.current.destroy();
      growthChartInstance.current = null;
    }

    const withGrowth = growthRankedRows.filter((r) => r.mom.value !== null);
    if (withGrowth.length === 0) return;

    Chart.defaults.font.family = "'Vazirmatn', system-ui, sans-serif";
    growthChartInstance.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: withGrowth.map((r) => r.team.name),
        datasets: [
          {
            label: 'نرخ رشد ماهانه (٪)',
            data: withGrowth.map((r) => r.mom.value ?? 0),
            backgroundColor: withGrowth.map((r) =>
              (r.mom.value ?? 0) >= 0 ? '#10B981' : '#EF4444'
            ),
            borderRadius: 6,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            rtl: true,
            backgroundColor: '#0F172A',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) =>
                `رشد ماهانه: ${formatNumber(Number(ctx.parsed.x) || 0, 1)}٪`,
            },
          },
        },
        scales: {
          x: {
            grid: { color: '#F1F5F9' },
            ticks: {
              font: { size: 10 },
              color: '#64748B',
              callback: (v) => `${v}%`,
            },
          },
          y: {
            grid: { display: false },
            ticks: { font: { size: 11, weight: 'bold' }, color: '#1E293B' },
          },
        },
      },
    });

    return () => {
      if (growthChartInstance.current) {
        growthChartInstance.current.destroy();
        growthChartInstance.current = null;
      }
    };
  }, [growthRankedRows]);

  return (
    <div className="space-y-6">
      {/* Urgent Runway Alert Banner if any Portfolio team is under 6 months */}
      {portfolioSummary.criticalRunwayCount > 0 && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            <div className="text-xs sm:text-sm text-red-900">
              <strong>هشدار فوری نقدینگی (Runway زیر ۶ ماه): </strong>
              <span>
                {formatNumber(portfolioSummary.criticalRunwayCount, 0)} تیم در پرتفوی فعال، باند فرود نقدی کمتر از ۶ ماه دارند و نیازمند بررسی یا تامین نقدینگی هستند.
              </span>
            </div>
          </div>
          <span className="text-xs font-extrabold text-red-700 tabular-nums">
            اولویت اول بررسی هیئت‌مدیره
          </span>
        </div>
      )}

      {/* 1. Top 4 Executive Portfolio KPIs (Strictly Active Portfolio Stage) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="exec-card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              ارزش کل پرتفوی فعال ({formatNumber(portfolioTeams.length, 0)} تیم)
            </span>
            <Gem className="w-4 h-4 text-orange-600" />
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatBillionOrMillion(portfolioSummary.totalValuation)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              ارزش سهم باسلام در پرتفو:{' '}
              <strong className="text-slate-900">
                {formatBillionOrMillion(portfolioSummary.totalBasalamEquityValue)}
              </strong>
            </div>
          </div>
        </div>

        <div className="exec-card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              سرمایه تزریق‌شده در برابر ارزش فعلی
            </span>
            <Wallet className="w-4 h-4 text-sky-600" />
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-2 tabular-nums">
              <span className="text-xl sm:text-2xl font-extrabold text-slate-900">
                {formatBillionOrMillion(portfolioSummary.totalInjected)}
              </span>
              {portfolioSummary.overallMoic !== null && (
                <span className="text-xs font-extrabold text-emerald-700">
                  {formatNumber(portfolioSummary.overallMoic, 1)}x کل
                  {portfolioSummary.portfolioMoic !== null
                    ? ` · ${formatNumber(portfolioSummary.portfolioMoic, 2)}x سهم باسلام`
                    : ''}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              نقدی: {formatBillionOrMillion(portfolioSummary.totalCashInjected).replace(' تومان', '')} · غیرنقدی:{' '}
              {formatBillionOrMillion(portfolioSummary.totalNonCashInjected).replace(' تومان', '')}
            </div>
          </div>
        </div>

        <div className="exec-card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              وضعیت باند فرود و رشد ماهانه
            </span>
            <Flame className="w-4 h-4 text-red-500" />
          </div>
          <div>
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-xl sm:text-2xl font-extrabold text-slate-900">
                {portfolioSummary.avgMomGrowth !== null
                  ? `${formatNumber(portfolioSummary.avgMomGrowth, 1)}٪`
                  : '—'}
              </span>
              <span className="text-xs text-slate-500">میانگین رشد MoM</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold mt-2 tabular-nums">
              <span className="text-red-700">
                {formatNumber(portfolioSummary.criticalRunwayCount, 0)} بحرانی
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-amber-700">
                {formatNumber(portfolioSummary.warningRunwayCount, 0)} احتیاط
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-emerald-700">
                {formatNumber(portfolioSummary.healthyRunwayCount, 0)} ایمن
              </span>
            </div>
          </div>
        </div>

        <div className="exec-card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              تعهد و مصرف خدمات غیرنقدی
            </span>
            <Layers className="w-4 h-4 text-emerald-600" />
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatBillionOrMillion(portfolioSummary.totalNonCashInjected)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              تفکیک‌شده: {formatBillionOrMillion(portfolioSummary.totalNonCashAllocated).replace(' تومان', '')} · مصرف:{' '}
              <strong className="text-emerald-700">
                {formatNumber(portfolioSummary.nonCashConsumptionPct, 0)}٪
              </strong>
            </div>
          </div>
        </div>
      </section>

      {portfolioTeams.length === 0 ? (
        <section className="exec-card rounded-2xl py-12 px-6 text-center space-y-3">
          <p className="text-sm font-extrabold text-slate-900">
            در حال حاضر هیچ تیمی در مرحله «۴- Portfolio» ثبت نشده است
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto leading-6">
            این داشبورد منحصراً تیم‌هایی را نمایش می‌دهد که مرحله آن‌ها روی <strong>۴- Portfolio</strong> تنظیم شده باشد. با انتقال تیم‌های قراردادشده به مرحله پورتفوی در برد تیم‌ها، تمام نمودارها و شاخص‌ها خودکار فعال می‌شوند.
          </p>
          <button
            type="button"
            onClick={onOpenTeamsBoard}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl cursor-pointer"
          >
            رفتن به برد تیم‌ها برای مدیریت مراحل
          </button>
        </section>
      ) : (
        <>
          {/* 2. Charts Row 1: Capital Injected vs Valuation + Investment Funnel */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 exec-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    سرمایه تزریق‌شده در برابر ارزش فعلی و سهم باسلام
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    مقایسه آورده کل (نقدی + غیرنقدی) با ارزش فعلی تیم‌های حاضر در پرتفو
                  </p>
                </div>
                <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                  واحد: میلیون تومان
                </span>
              </div>

              <div className="h-72 relative">
                <canvas ref={capitalChartRef} />
              </div>
            </div>

            <div className="lg:col-span-5 exec-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    وضعیت قیف سرمایه‌گذاری (Funnel)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ورودی تیم‌ها از رصد اولیه تا پرتفوی فعال و خروج
                  </p>
                </div>
                <span className="text-xs font-bold text-slate-700 tabular-nums">
                  کل اکوسیستم: {formatNumber(allTeams.length, 0)} تیم
                </span>
              </div>

              <div className="space-y-3">
                {funnelData.map((stage) => {
                  const isPortfolioStage = stage.key === 'Portfolio';
                  return (
                    <div key={stage.key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-extrabold ${
                              isPortfolioStage ? 'text-orange-600' : 'text-slate-900'
                            }`}
                          >
                            {stage.label}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            ({stage.persianTitle})
                          </span>
                        </div>
                        <div className="tabular-nums text-slate-700 font-semibold">
                          {formatNumber(stage.count, 0)} تیم ({formatNumber(stage.pctOfAll, 0)}٪)
                          {stage.capital > 0 && (
                            <span className="text-[11px] text-slate-400 mr-2">
                              · {formatBillionOrMillion(stage.capital).replace(' تومان', '')}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="w-full h-3 bg-slate-100 rounded-lg overflow-hidden flex items-center">
                        <div
                          style={{ width: `${stage.pctOfMax}%` }}
                          className={`h-full rounded-lg transition-all ${
                            isPortfolioStage
                              ? 'bg-orange-600'
                              : stage.key === 'Exit'
                              ? 'bg-emerald-600'
                              : 'bg-slate-800'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. Runway & Burn Rate Heatmap Table */}
          <section className="exec-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  شاخص باند فرود (Runway &amp; Burn Rate Heatmap)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  پایش رنگی نقدینگی و نرخ سوخت ماهانه تیم‌های پرتفو — قرمز: زیر ۶ ماه (فوری) · زرد: ۶ تا ۱۲ ماه · سبز: بالای ۱۲ ماه / سودده
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1.5 text-red-700">
                  <span className="w-3 h-3 rounded bg-red-500 inline-block" />
                  زیر ۶ ماه
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-800">
                  <span className="w-3 h-3 rounded bg-amber-400 inline-block" />
                  ۶ تا ۱۲ ماه
                </span>
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <span className="w-3 h-3 rounded bg-emerald-500 inline-block" />
                  بالای ۱۲ ماه / سودده
                </span>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200/80 rounded-2xl">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">تیم پرتفوی</th>
                    <th className="py-3 px-4 whitespace-nowrap">موجودی نقد</th>
                    <th className="py-3 px-4 whitespace-nowrap">سوخت ماهانه (Burn)</th>
                    <th className="py-3 px-4 whitespace-nowrap">شاخص حرارتی Runway</th>
                    <th className="py-3 px-4 whitespace-nowrap">رشد ماهانه MoM</th>
                    <th className="py-3 px-4 text-left whitespace-nowrap">به‌روزرسانی دیتا</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {runwayHeatmapRows.map(({ team, runway, mom }) => {
                    const heatCellClass =
                      runway.status === 'critical'
                        ? 'bg-red-100 text-red-900 border-red-300'
                        : runway.status === 'warning'
                        ? 'bg-amber-100 text-amber-950 border-amber-300'
                        : runway.status === 'healthy'
                        ? 'bg-emerald-100 text-emerald-950 border-emerald-300'
                        : 'bg-slate-100 text-slate-600 border-slate-200';

                    const heatBarWidth =
                      runway.status === 'missing'
                        ? 0
                        : runway.runwayMonths === Infinity
                        ? 100
                        : Math.min(
                            100,
                            Math.max(8, ((runway.runwayMonths ?? 0) / 18) * 100)
                          );

                    const heatBarColor =
                      runway.status === 'critical'
                        ? 'bg-red-600'
                        : runway.status === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-600';

                    return (
                      <tr key={team.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onOpenTeamProfile(team.id, 'overview')}
                            className="inline-flex items-center gap-2.5 text-right group cursor-pointer"
                          >
                            <TeamLogo
                              logoUrl={team.logoUrl}
                              name={team.name}
                              size="sm"
                            />
                            <div>
                              <div className="font-extrabold text-slate-900 group-hover:text-orange-600 transition-colors">
                                {team.name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {team.pillar}
                              </div>
                            </div>
                          </button>
                        </td>

                        <td className="py-3 px-4 font-bold text-slate-800 tabular-nums whitespace-nowrap">
                          {runway.status === 'missing'
                            ? '—'
                            : formatBillionOrMillion(runway.cashBalance)}
                        </td>

                        <td className="py-3 px-4 font-bold text-slate-800 tabular-nums whitespace-nowrap">
                          {runway.status === 'missing'
                            ? '—'
                            : runway.monthlyBurnRate <= 0
                            ? '۰ (سربه‌سر / سودده)'
                            : formatBillionOrMillion(runway.monthlyBurnRate)}
                        </td>

                        <td className="py-3 px-4 min-w-[230px]">
                          <div
                            className={`px-3 py-2 rounded-xl border ${heatCellClass} space-y-1.5`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold tabular-nums">
                              <span>{runway.label}</span>
                              {runway.status === 'healthy' && (
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              )}
                              {runway.status === 'critical' && (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              )}
                            </div>
                            {runway.status !== 'missing' && (
                              <div className="w-full h-1.5 bg-white/70 rounded-full overflow-hidden">
                                <div
                                  style={{ width: `${heatBarWidth}%` }}
                                  className={`h-full rounded-full ${heatBarColor}`}
                                />
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                          {mom.value === null ? (
                            <span className="text-slate-400">ثبت نشده</span>
                          ) : (
                            <span
                              className={`font-extrabold ${
                                mom.value >= 0 ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {mom.value >= 0 ? '+' : ''}
                              {formatNumber(mom.value, 1)}٪
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-left whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenTeamProfile(team.id, 'financials')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-orange-50 hover:text-orange-800 border border-slate-200/80 hover:border-orange-200 rounded-xl transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 text-orange-600" />
                            {runway.status === 'missing'
                              ? 'ثبت Runway و غیرنقدی'
                              : 'ویرایش مالی'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* 4. Row 2: MoM Growth Comparison + Portfolio Non-Cash Services Rollup */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 exec-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    مقایسه نرخ رشد ماهانه (MoM Growth)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    براساس عدد ثبت‌شده در تب مالی یا رشد GMV آخرین دوره P&amp;L
                  </p>
                </div>
              </div>

              {growthRankedRows.every((r) => r.mom.value === null) ? (
                <div className="py-12 text-center bg-slate-50/70 border border-dashed border-slate-200 rounded-2xl text-xs text-slate-500">
                  برای مشاهده مقایسه رشد، نرخ رشد ماهانه را در تب «مالی و غیرنقدی» هر تیم ثبت کنید یا گزارش P&amp;L وارد نمایید.
                </div>
              ) : (
                <div className="h-64 relative">
                  <canvas ref={growthChartRef} />
                </div>
              )}
            </div>

            <div className="lg:col-span-6 exec-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-orange-600" />
                    تجمیع خدمات غیرنقدی باسلام در پرتفو
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    مجموع تعهدات غیرنقدی تخصیص‌یافته و مصرف‌شده به تفکیک سرفصل خدمت
                  </p>
                </div>
              </div>

              {portfolioNonCashByCategory.length === 0 ? (
                <div className="py-12 text-center bg-slate-50/70 border border-dashed border-slate-200 rounded-2xl text-xs text-slate-500 space-y-2">
                  <p>هنوز ردیف تفکیک غیرنقدی در تیم‌های پرتفو ثبت نشده است.</p>
                  <p className="text-[11px] text-slate-400">
                    وارد تب «مالی و غیرنقدی» تیم‌ها شوید و سهم تبلیغات، زیرساخت، فضای کار و... را ثبت کنید.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {portfolioNonCashByCategory.map((row) => {
                    const pct =
                      row.allocated > 0
                        ? Math.min(100, Math.round((row.consumed / row.allocated) * 100))
                        : 0;
                    return (
                      <div
                        key={row.category}
                        className="p-3.5 bg-slate-50/75 border border-slate-200/80 rounded-xl space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-extrabold text-slate-900">
                            {row.category}
                          </span>
                          <span className="tabular-nums font-bold text-slate-700">
                            {formatBillionOrMillion(row.allocated)}
                            <span className="text-[11px] font-normal text-slate-500 mr-1.5">
                              (مصرف: {formatNumber(pct, 0)}٪)
                            </span>
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full bg-orange-600 rounded-full"
                          />
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          تیم‌ها: {row.teamNames.join('، ')}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* 5. Active Portfolio Teams Directory Strip */}
          <section className="exec-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  نمای سریع تیم‌های پرتفوی باسلام ({formatNumber(portfolioTeams.length, 0)} تیم)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  دسترسی یک‌کلیکی به پروفایل تیم یا صفحه تفکیک مالی، Runway و غیرنقدی
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {portfolioTeams.map((team) => {
                const basalamPct = getBasalamOwnershipPct(team);
                const split = getTeamCapitalSplit(team);
                const runway = getTeamRunwayInfo(team);
                const mom = getTeamMomGrowthInfo(team);

                return (
                  <div
                    key={team.id}
                    className="p-4 bg-slate-50/70 border border-slate-200/90 rounded-2xl flex flex-col justify-between gap-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamLogo
                          logoUrl={team.logoUrl}
                          name={team.name}
                          size="md"
                        />
                        <div className="min-w-0">
                          <h4 className="text-sm font-extrabold text-slate-900 truncate">
                            {team.name}
                          </h4>
                          <div className="text-[11px] text-slate-500 truncate">
                            {team.pillar} · {team.injectionType}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold text-orange-700 tabular-nums shrink-0">
                        سهم باسلام: {formatNumber(basalamPct, 1)}٪
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-[11px] tabular-nums">
                      <div className="p-2.5 bg-white border border-slate-200/70 rounded-xl">
                        <div className="text-slate-400">ارزش‌گذاری فعلی</div>
                        <div className="font-extrabold text-slate-900 mt-0.5">
                          {formatBillionOrMillion(team.estimatedValuation)}
                        </div>
                      </div>
                      <div className="p-2.5 bg-white border border-slate-200/70 rounded-xl">
                        <div className="text-slate-400">تزریق کل (نقد / غیرنقدی)</div>
                        <div className="font-extrabold text-slate-900 mt-0.5">
                          {formatBillionOrMillion(split.totalInjected)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-200/70">
                      <div className="flex items-center gap-2 tabular-nums">
                        <span
                          className={`font-bold ${
                            runway.status === 'critical'
                              ? 'text-red-600'
                              : runway.status === 'warning'
                              ? 'text-amber-700'
                              : runway.status === 'healthy'
                              ? 'text-emerald-700'
                              : 'text-slate-400'
                          }`}
                        >
                          Runway: {runway.label}
                        </span>
                        {mom.value !== null && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="font-bold text-slate-700">
                              MoM: {mom.value >= 0 ? '+' : ''}
                              {formatNumber(mom.value, 1)}٪
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenTeamProfile(team.id, 'overview')}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-bold text-slate-800 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors cursor-pointer"
                      >
                        پروفایل تیم
                        <ArrowUpLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTeamProfile(team.id, 'financials')}
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        مالی و غیرنقدی
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
