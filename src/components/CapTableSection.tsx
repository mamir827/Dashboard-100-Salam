import { useEffect, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { AlertCircle, CheckCircle2, PieChart, Plus, Trash2, UserPlus } from 'lucide-react';
import { CapTableColumn } from '../types/portfolio';
import {
  CAP_TABLE_PALETTE,
  formatNumber,
  generateId,
  toEnglishDigits,
} from '../utils/formatters';

interface CapTableSectionProps {
  capTable: CapTableColumn[];
  onChange: (updated: CapTableColumn[]) => void;
}

export function CapTableSection({ capTable, onChange }: CapTableSectionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);
  const [newColName, setNewColName] = useState('');
  const [showAddCol, setShowAddCol] = useState(false);

  const [rawDrafts, setRawDrafts] = useState<Record<string, string>>({});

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
            data: capTable.map((c) => Math.max(0, c.percentage)),
            backgroundColor: capTable.map(
              (c, idx) => c.color || CAP_TABLE_PALETTE[idx % CAP_TABLE_PALETTE.length]
            ),
            borderWidth: 2.5,
            borderColor: '#FFFFFF',
            hoverOffset: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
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
            rtl: true,
            backgroundColor: '#0F172A',
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (ctx) => `${ctx.label}: ${formatNumber(Number(ctx.parsed))}٪`,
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

  const handleColPercentageChange = (colId: string, rawVal: string) => {
    const normalized = toEnglishDigits(rawVal).replace(/[^0-9.]/g, '');
    setRawDrafts((prev) => ({ ...prev, [`col_${colId}`]: normalized }));

    const parsed = normalized === '' || normalized === '.' ? 0 : parseFloat(normalized);
    onChange(
      capTable.map((col) =>
        col.id === colId
          ? { ...col, percentage: Number.isFinite(parsed) ? parsed : 0 }
          : col
      )
    );
  };

  const handleAddColumn = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newColName.trim();
    if (!label) return;
    const nextColor = CAP_TABLE_PALETTE[capTable.length % CAP_TABLE_PALETTE.length];
    const remaining = Math.max(0, Number((100 - totalPercent).toFixed(2)));
    onChange([
      ...capTable,
      {
        id: generateId('capcol'),
        label,
        color: nextColor,
        percentage: remaining,
        shareholders: [],
      },
    ]);
    setNewColName('');
    setShowAddCol(false);
  };

  const handleRemoveColumn = (colId: string) => {
    if (capTable.length <= 1) return;
    onChange(capTable.filter((c) => c.id !== colId));
  };

  const handleAddShareholder = (colId: string) => {
    onChange(
      capTable.map((col) => {
        if (col.id !== colId) return col;
        return {
          ...col,
          shareholders: [
            ...col.shareholders,
            { id: generateId('sh'), name: '', percentage: 0 },
          ],
        };
      })
    );
  };

  const handleShareholderNameChange = (colId: string, shId: string, name: string) => {
    onChange(
      capTable.map((col) => {
        if (col.id !== colId) return col;
        return {
          ...col,
          shareholders: col.shareholders.map((sh) =>
            sh.id === shId ? { ...sh, name } : sh
          ),
        };
      })
    );
  };

  const handleShareholderPercentChange = (colId: string, shId: string, rawVal: string) => {
    const normalized = toEnglishDigits(rawVal).replace(/[^0-9.]/g, '');
    setRawDrafts((prev) => ({ ...prev, [`sh_${shId}`]: normalized }));
    const parsed = normalized === '' || normalized === '.' ? 0 : parseFloat(normalized);
    const val = Number.isFinite(parsed) ? parsed : 0;

    onChange(
      capTable.map((col) => {
        if (col.id !== colId) return col;
        const updatedShareholders = col.shareholders.map((sh) =>
          sh.id === shId ? { ...sh, percentage: val } : sh
        );
        const sumShareholders = Number(
          updatedShareholders.reduce((a, s) => a + s.percentage, 0).toFixed(2)
        );
        return {
          ...col,
          shareholders: updatedShareholders,
          percentage: sumShareholders,
        };
      })
    );
  };

  const handleRemoveShareholder = (colId: string, shId: string) => {
    onChange(
      capTable.map((col) => {
        if (col.id !== colId) return col;
        const remaining = col.shareholders.filter((sh) => sh.id !== shId);
        const sumShareholders =
          remaining.length > 0
            ? Number(remaining.reduce((a, s) => a + s.percentage, 0).toFixed(2))
            : col.percentage;
        return {
          ...col,
          shareholders: remaining,
          percentage: sumShareholders,
        };
      })
    );
  };

  const isBaseColumn = (id: string) =>
    id === 'founders' || id === 'basalam' || id === 'stf';

  return (
    <section className="exec-card rounded-2xl p-6 print-break-inside-avoid">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200/70 flex items-center justify-center shrink-0">
            <PieChart className="w-4 h-4 text-orange-600" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              ساختار سهام (Cap Table)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              جمع کل ستون‌های سهامداری الزاماً باید برابر ۱۰۰٪ باشد
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold tabular-nums border ${
              isTotalValid
                ? 'bg-emerald-50/90 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {isTotalValid ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>مجموع کل: {formatNumber(totalPercent, 2)}٪</span>
            {!isTotalValid && (
              <span className="text-[11px] font-normal">
                (اختلاف: {formatNumber(Number((100 - totalPercent).toFixed(2)), 2)}٪)
              </span>
            )}
          </div>

          {showAddCol ? (
            <form onSubmit={handleAddColumn} className="flex items-center gap-1.5 no-print">
              <input
                type="text"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="عنوان سهامدار جدید..."
                autoFocus
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-orange-600"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 rounded-xl hover:bg-orange-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                افزودن
              </button>
              <button
                type="button"
                onClick={() => setShowAddCol(false)}
                className="px-2.5 py-1.5 text-xs text-slate-600 bg-slate-100 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                لغو
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddCol(true)}
              className="no-print inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/70 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-orange-600" />
              افزودن سهامدار / ستون جدید
            </button>
          )}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Doughnut Chart */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center bg-slate-50/60 border border-slate-200/70 rounded-2xl p-4">
          <div className="w-full h-64 relative">
            <canvas ref={canvasRef} />
          </div>
        </div>

        {/* Cap Table Columns */}
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {capTable.map((col, idx) => {
            const hasShareholders = col.shareholders.length > 0;
            const colDraft = rawDrafts[`col_${col.id}`];
            const colValue = colDraft !== undefined ? colDraft : String(col.percentage);

            return (
              <div
                key={col.id}
                className="border border-slate-200/90 rounded-2xl p-4 bg-slate-50/60 flex flex-col justify-between gap-3.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <label
                        title="تغییر رنگ سهامدار"
                        className="relative w-6 h-6 rounded-lg border border-slate-300 shrink-0 cursor-pointer overflow-hidden shadow-2xs"
                        style={{
                          backgroundColor:
                            col.color || CAP_TABLE_PALETTE[idx % CAP_TABLE_PALETTE.length],
                        }}
                      >
                        <input
                          type="color"
                          value={col.color || CAP_TABLE_PALETTE[idx % CAP_TABLE_PALETTE.length]}
                          onChange={(e) =>
                            onChange(
                              capTable.map((c) =>
                                c.id === col.id ? { ...c, color: e.target.value } : c
                              )
                            )
                          }
                          aria-label={`انتخاب رنگ برای ${col.label}`}
                          className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                        />
                      </label>
                      <input
                        type="text"
                        value={col.label}
                        onChange={(e) =>
                          onChange(
                            capTable.map((c) =>
                              c.id === col.id ? { ...c, label: e.target.value } : c
                            )
                          )
                        }
                        placeholder="نام سهامدار / گروه..."
                        className="w-full min-w-0 px-2 py-1 text-sm font-extrabold text-slate-900 bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-200 focus:border-orange-600 rounded-lg focus:outline-none transition-colors"
                      />
                    </div>

                    {!isBaseColumn(col.id) && (
                      <button
                        type="button"
                        onClick={() => handleRemoveColumn(col.id)}
                        title="حذف این ستون"
                        className="no-print p-1 text-slate-400 hover:text-red-600 rounded-md transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      disabled={hasShareholders}
                      value={hasShareholders ? String(col.percentage) : colValue}
                      onChange={(e) => handleColPercentageChange(col.id, e.target.value)}
                      onBlur={() =>
                        setRawDrafts((prev) => {
                          const next = { ...prev };
                          delete next[`col_${col.id}`];
                          return next;
                        })
                      }
                      className={`w-full font-mono-ltr text-left text-base font-extrabold px-3 py-2 border rounded-xl focus:outline-none ${
                        hasShareholders
                          ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                          : 'bg-white text-slate-900 border-slate-200 focus:border-orange-600'
                      }`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                      ٪
                    </span>
                  </div>
                  {hasShareholders && (
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      جمع خودکار از سهامداران زیرمجموعه
                    </p>
                  )}

                  {col.shareholders.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-200/80 space-y-2">
                      {col.shareholders.map((sh) => {
                        const shDraft = rawDrafts[`sh_${sh.id}`];
                        const shVal = shDraft !== undefined ? shDraft : String(sh.percentage);
                        return (
                          <div key={sh.id} className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={sh.name}
                              onChange={(e) =>
                                handleShareholderNameChange(col.id, sh.id, e.target.value)
                              }
                              placeholder="نام سهامدار"
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                            />
                            <input
                              type="text"
                              inputMode="decimal"
                              dir="ltr"
                              value={shVal}
                              onChange={(e) =>
                                handleShareholderPercentChange(col.id, sh.id, e.target.value)
                              }
                              onBlur={() =>
                                setRawDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[`sh_${sh.id}`];
                                  return next;
                                })
                              }
                              className="w-16 font-mono-ltr text-left text-xs font-bold px-2 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveShareholder(col.id, sh.id)}
                              className="no-print p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                              title="حذف سهامدار"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleAddShareholder(col.id)}
                  className="no-print w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:border-slate-300 rounded-xl transition-colors cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5 text-slate-500" />
                  افزودن نام سهامدار
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
