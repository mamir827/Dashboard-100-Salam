import { useEffect, useRef } from 'react';
import Chart, { ChartConfiguration } from 'chart.js/auto';
import { LIFECYCLE_STAGES, TeamRecord } from '../types/portfolio';
import { formatNumber } from '../utils/formatters';

interface MacroChartsRowProps {
  teams: TeamRecord[];
}

function useChartCanvas(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  buildConfig: () => ChartConfiguration | null,
  deps: unknown[]
) {
  const chartInstance = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (chartInstance.current) {
      chartInstance.current.destroy();
      chartInstance.current = null;
    }
    const config = buildConfig();
    if (!config) return;

    Chart.defaults.font.family = "'Vazirmatn', system-ui, sans-serif";
    Chart.defaults.color = '#64748B';
    chartInstance.current = new Chart(canvas, config);

    return () => {
      if (chartInstance.current) {
        chartInstance.current.destroy();
        chartInstance.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

const CHART_PALETTE = [
  '#EA580C',
  '#0F172A',
  '#0284C7',
  '#059669',
  '#D97706',
  '#6366F1',
  '#0D9488',
  '#E11D48',
];

const TOOLTIP_STYLE = {
  rtl: true,
  backgroundColor: '#0F172A',
  titleColor: '#F8FAFC',
  bodyColor: '#E2E8F0',
  padding: 10,
  cornerRadius: 8,
  displayColors: true,
  boxPadding: 4,
};

export function MacroChartsRow({ teams }: MacroChartsRowProps) {
  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pillarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const injectionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // 1. ترکیب مراحل تیم‌ها
  useChartCanvas(
    stageCanvasRef,
    () => {
      const counts = LIFECYCLE_STAGES.map(
        (st) => teams.filter((t) => t.stage === st.key).length
      );
      return {
        type: 'bar',
        data: {
          labels: LIFECYCLE_STAGES.map((s) => s.key),
          datasets: [
            {
              label: 'تعداد تیم',
              data: counts,
              backgroundColor: ['#64748B', '#D97706', '#0284C7', '#EA580C', '#059669'],
              borderRadius: 7,
              borderSkipped: false,
              maxBarThickness: 28,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              ...TOOLTIP_STYLE,
              callbacks: {
                label: (ctx) => `${formatNumber(Number(ctx.parsed.y))} تیم`,
              },
            },
          },
          scales: {
            y: {
              beginAtZero: true,
              border: { display: false },
              ticks: { stepSize: 1, precision: 0, font: { size: 11 }, color: '#94A3B8' },
              grid: { color: '#F1F5F9' },
            },
            x: {
              border: { display: false },
              ticks: { font: { size: 10, weight: 600 }, color: '#475569' },
              grid: { display: false },
            },
          },
        },
      };
    },
    [teams]
  );

  // 2. ترکیب تیم‌ها بر اساس پیلار
  useChartCanvas(
    pillarCanvasRef,
    () => {
      const pillarMap = new Map<string, number>();
      teams.forEach((t) => {
        const key = t.pillar || 'نامشخص';
        pillarMap.set(key, (pillarMap.get(key) ?? 0) + 1);
      });
      const entries = Array.from(pillarMap.entries()).sort((a, b) => b[1] - a[1]);
      return {
        type: 'doughnut',
        data: {
          labels: entries.map(([label]) => label),
          datasets: [
            {
              data: entries.map(([, val]) => val),
              backgroundColor: entries.map((_, i) => CHART_PALETTE[i % CHART_PALETTE.length]),
              borderWidth: 2.5,
              borderColor: '#FFFFFF',
              hoverOffset: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          plugins: {
            legend: {
              position: 'bottom',
              rtl: true,
              labels: {
                boxWidth: 8,
                boxHeight: 8,
                usePointStyle: true,
                pointStyle: 'circle',
                font: { size: 11 },
                padding: 12,
                color: '#475569',
              },
            },
            tooltip: {
              ...TOOLTIP_STYLE,
              callbacks: {
                label: (ctx) => `${ctx.label}: ${formatNumber(Number(ctx.parsed))} تیم`,
              },
            },
          },
        },
      };
    },
    [teams]
  );

  // 3. آمار Injection (Cash / non-Cash)
  useChartCanvas(
    injectionCanvasRef,
    () => {
      const cashCount = teams.filter(
        (t) => t.injectionType.toLowerCase() === 'cash'
      ).length;
      const nonCashCount = teams.filter(
        (t) => t.injectionType.toLowerCase() !== 'cash'
      ).length;
      return {
        type: 'doughnut',
        data: {
          labels: ['Cash (نقدی)', 'non-Cash (غیرنقدی)'],
          datasets: [
            {
              data: [cashCount, nonCashCount],
              backgroundColor: ['#059669', '#0284C7'],
              borderWidth: 2.5,
              borderColor: '#FFFFFF',
              hoverOffset: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '56%',
          plugins: {
            legend: {
              position: 'bottom',
              rtl: true,
              labels: {
                boxWidth: 8,
                boxHeight: 8,
                usePointStyle: true,
                pointStyle: 'circle',
                font: { size: 11 },
                padding: 14,
                color: '#475569',
              },
            },
            tooltip: {
              ...TOOLTIP_STYLE,
              callbacks: {
                label: (ctx) => `${ctx.label}: ${formatNumber(Number(ctx.parsed))} تیم`,
              },
            },
          },
        },
      };
    },
    [teams]
  );

  // 4. تفکیک سورس (Capex vs External-Venture)
  useChartCanvas(
    sourceCanvasRef,
    () => {
      const capexCount = teams.filter((t) =>
        t.source.toLowerCase().includes('capex')
      ).length;
      const extCount = teams.filter(
        (t) => !t.source.toLowerCase().includes('capex')
      ).length;
      return {
        type: 'doughnut',
        data: {
          labels: ['Capex', 'External-Venture'],
          datasets: [
            {
              data: [capexCount, extCount],
              backgroundColor: ['#0F172A', '#EA580C'],
              borderWidth: 2.5,
              borderColor: '#FFFFFF',
              hoverOffset: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          plugins: {
            legend: {
              position: 'bottom',
              rtl: true,
              labels: {
                boxWidth: 8,
                boxHeight: 8,
                usePointStyle: true,
                pointStyle: 'circle',
                font: { size: 11 },
                padding: 14,
                color: '#475569',
              },
            },
            tooltip: {
              ...TOOLTIP_STYLE,
              callbacks: {
                label: (ctx) => `${ctx.label}: ${formatNumber(Number(ctx.parsed))} تیم`,
              },
            },
          },
        },
      };
    },
    [teams]
  );

  return (
    <section
      aria-label="نمودارهای تحلیلی پرتفوی"
      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"
    >
      <div className="exec-card rounded-2xl p-5 flex flex-col">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">ترکیب مراحل تیم‌ها</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              توزیع استارتاپ‌ها در چرخه عمر ۵گانه
            </p>
          </div>
          <span className="text-[11px] font-bold text-slate-400 tabular-nums">
            {formatNumber(teams.length, 0)} تیم
          </span>
        </div>
        <div className="h-52 relative">
          <canvas ref={stageCanvasRef} />
        </div>
      </div>

      <div className="exec-card rounded-2xl p-5 flex flex-col">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">ترکیب بر اساس پیلار</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              تمرکز استراتژیک پرتفوی در پیلارها
            </p>
          </div>
        </div>
        <div className="h-52 relative">
          <canvas ref={pillarCanvasRef} />
        </div>
      </div>

      <div className="exec-card rounded-2xl p-5 flex flex-col">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">آمار مدل تزریق سرمایه</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              نسبت تزریق Cash در برابر non-Cash
            </p>
          </div>
        </div>
        <div className="h-52 relative">
          <canvas ref={injectionCanvasRef} />
        </div>
      </div>

      <div className="exec-card rounded-2xl p-5 flex flex-col">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">تفکیک سورس سرمایه‌گذاری</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              سهم Capex در برابر External-Venture
            </p>
          </div>
        </div>
        <div className="h-52 relative">
          <canvas ref={sourceCanvasRef} />
        </div>
      </div>
    </section>
  );
}
