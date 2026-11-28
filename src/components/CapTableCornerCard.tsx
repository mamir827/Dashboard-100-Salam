import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import { AlertCircle, ArrowUpLeft, CheckCircle2, PieChart } from 'lucide-react';
import { CapTableColumn } from '../types/portfolio';
import { CAP_TABLE_PALETTE, formatNumber } from '../utils/formatters';
import { formatBillionOrMillion } from '../utils/portfolioMetrics';

interface CapTableCornerCardProps {
  capTable: CapTableColumn[];
  estimatedValuation: number;
  onOpenFullCapTable: () => void;
}

export function CapTableCornerCard({
  capTable,
  estimatedValuation,
  onOpenFullCapTable,
}: CapTableCornerCardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  const totalPercent = Number(
    capTable.reduce((acc, col) => acc + (Number(col.percentage) || 0), 0).toFixed(2)
  );
  const isTotalValid = Math.abs(totalPercent - 100) < 0.01;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    Chart.defaults.font.family = "'Vazirmatn', system-ui, sans-serif";
    chartRef.current = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: capTable.map((c) => c.label),
        datasets: [
          {
            data: capTable.map((c) => Math.max(0, Number(c.percentage) || 0)),
            backgroundColor: capTable.map(
              (c, idx) => c.color || CAP_TABLE_PALETTE[idx % CAP_TABLE_PALETTE.length]
            ),
            borderWidth: 2,
            borderColor: '#FFFFFF',
            hoverOffset: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: { display: false },
          tooltip: {
            rtl: true,
            backgroundColor: '#0F172A',
            padding: 8,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => `${ctx.label}: ${formatNumber(Number(ctx.parsed), 1)}٪`,
            },
          },
        },
      },
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [capTable]);

  return (
    <div className="bg-slate-50/75 border border-slate-200/90 rounded-2xl p-4 flex flex-col justify-between gap-3.5 h-full">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
        <div className="flex items-center gap-2 min-w-0">
          <PieChart className="w-4 h-4 text-orange-600 shrink-0" />
          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
            ساختار سهام (Cap Table)
          </h4>
        </div>

        <span
          className={`inline-flex items-center gap-1 text-[11px] font-bold tabular-nums shrink-0 ${
            isTotalValid ? 'text-emerald-700' : 'text-red-600'
          }`}
        >
          {isTotalValid ? (
            <CheckCircle2 className="w-3.5 h-3.5" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5" />
          )}
          {formatNumber(totalPercent, 1)}٪
        </span>
      </div>

      <div className="flex items-center gap-4">
        <div className="w-28 h-28 shrink-0 relative">
          <canvas ref={canvasRef} />
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          {capTable.map((col, idx) => {
            const pct = Math.max(0, Number(col.percentage) || 0);
            const stakeValue =
              estimatedValuation > 0 ? (estimatedValuation * pct) / 100 : 0;
            const color =
              col.color || CAP_TABLE_PALETTE[idx % CAP_TABLE_PALETTE.length];

            return (
              <div
                key={col.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span className="font-semibold text-slate-800 truncate">
                    {col.label}
                  </span>
                </div>
                <div className="text-left tabular-nums shrink-0">
                  <span className="font-extrabold text-slate-900">
                    {formatNumber(pct, 1)}٪
                  </span>
                  {stakeValue > 0 && (
                    <span className="hidden sm:inline text-[10px] text-slate-500 mr-1.5">
                      ({formatBillionOrMillion(stakeValue).replace(' تومان', '')})
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="no-print pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500 truncate">
          {capTable.some((c) => c.shareholders.length > 0)
            ? `${formatNumber(
                capTable.reduce((s, c) => s + c.shareholders.length, 0),
                0
              )} سهامدار ثبت‌شده`
            : 'تغییر یا تفکیک سهامداران'}
        </span>
        <button
          type="button"
          onClick={onOpenFullCapTable}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-700 hover:text-orange-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          ویرایش کامل در تب سهامداری
          <ArrowUpLeft className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
