import { useEffect, useMemo, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import {
  ArrowRight,
  Calculator,
  Check,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  PnlGranularity,
  PnlPeriodRecord,
  PnlSheetConfig,
  TeamRecord,
} from '../types/portfolio';
import { fetchTeamPnlFromSheet } from '../services/sheetsApi';
import {
  formatCurrencyMillion,
  formatNumber,
  generateId,
  toEnglishDigits,
} from '../utils/formatters';
import { PNL_SAMPLE_CSV, parsePnlFromDelimitedText } from '../utils/pnlParser';
import { TeamLogo } from './TeamLogo';

interface TeamPnlPageProps {
  team: TeamRecord;
  onBackToProfile: () => void;
  onSavePnl: (
    records: PnlPeriodRecord[],
    config: PnlSheetConfig
  ) => Promise<void>;
}

type GranularityFilter = 'all' | PnlGranularity;

const GRANULARITY_LABELS: Record<PnlGranularity, string> = {
  weekly: 'هفتگی',
  monthly: 'ماهانه',
  quarterly: 'فصلی',
  yearly: 'سالانه',
};

const PNL_TOOLTIP_STYLE = {
  rtl: true,
  backgroundColor: '#0F172A',
  titleColor: '#F8FAFC',
  bodyColor: '#E2E8F0',
  padding: 10,
  cornerRadius: 8,
  displayColors: true,
  boxPadding: 4,
};

function calcGrowthPct(current: number, previous: number | undefined): number | null {
  if (previous === undefined || previous === 0) return null;
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));
}

export function TeamPnlPage({
  team,
  onBackToProfile,
  onSavePnl,
}: TeamPnlPageProps) {
  const [records, setRecords] = useState<PnlPeriodRecord[]>(() => team.pnlRecords ?? []);
  const [config, setConfig] = useState<PnlSheetConfig>(
    () =>
      team.pnlConfig ?? {
        mode: 'manual',
        sheetUrl: '',
        sheetName: '',
        unitLabel: 'میلیون تومان',
      }
  );
  const [granularityFilter, setGranularityFilter] = useState<GranularityFilter>('all');
  const [rawDrafts, setRawDrafts] = useState<Record<string, string>>({});

  const [isSyncingSheet, setIsSyncingSheet] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const revenueCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const profitCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ordersCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartsRef = useRef<Chart[]>([]);

  useEffect(() => {
    setRecords(team.pnlRecords ?? []);
    setConfig(
      team.pnlConfig ?? {
        mode: 'manual',
        sheetUrl: '',
        sheetName: '',
        unitLabel: 'میلیون تومان',
      }
    );
    setRawDrafts({});
    setNotice(null);
    setError(null);
  }, [team]);

  const filteredRecords = useMemo(() => {
    if (granularityFilter === 'all') return records;
    return records.filter((r) => r.granularity === granularityFilter);
  }, [records, granularityFilter]);

  const latest = filteredRecords[filteredRecords.length - 1];
  const prev =
    filteredRecords.length >= 2 ? filteredRecords[filteredRecords.length - 2] : undefined;

  useEffect(() => {
    chartsRef.current.forEach((c) => c.destroy());
    chartsRef.current = [];

    if (filteredRecords.length === 0) return;

    Chart.defaults.font.family = "'Vazirmatn', system-ui, sans-serif";
    Chart.defaults.color = '#64748B';
    const labels = filteredRecords.map((r) => r.period);

    if (revenueCanvasRef.current) {
      chartsRef.current.push(
        new Chart(revenueCanvasRef.current, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'GMV',
                data: filteredRecords.map((r) => r.gmv),
                borderColor: '#EA580C',
                backgroundColor: 'rgba(234, 88, 12, 0.1)',
                borderWidth: 2.5,
                tension: 0.28,
                fill: true,
                pointRadius: 4,
              },
              {
                label: 'NMV',
                data: filteredRecords.map((r) => r.nmv),
                borderColor: '#0F172A',
                backgroundColor: 'rgba(15, 23, 42, 0.05)',
                borderWidth: 2,
                borderDash: [4, 4],
                tension: 0.28,
                fill: false,
                pointRadius: 3.5,
              },
              {
                label: 'Total Revenue Share',
                data: filteredRecords.map((r) => r.totalRevenueShare),
                borderColor: '#0284C7',
                backgroundColor: 'rgba(2, 132, 199, 0.08)',
                borderWidth: 2.5,
                tension: 0.28,
                fill: false,
                pointRadius: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'top',
                rtl: true,
                labels: {
                  boxWidth: 8,
                  boxHeight: 8,
                  usePointStyle: true,
                  pointStyle: 'circle',
                  font: { size: 11 },
                },
              },
              tooltip: {
                ...PNL_TOOLTIP_STYLE,
                callbacks: {
                  afterTitle: (items) => {
                    const idx = items[0]?.dataIndex ?? -1;
                    const rec = idx >= 0 ? filteredRecords[idx] : undefined;
                    if (!rec || (!rec.startDate && !rec.endDate)) return '';
                    return `بازه: ${rec.startDate || '—'} تا ${rec.endDate || '—'}`;
                  },
                  label: (ctx) => `${ctx.dataset.label}: ${formatNumber(Number(ctx.parsed.y), 2)} م.ت`,
                },
              },
            },
            scales: {
              y: {
                border: { display: false },
                ticks: { callback: (v) => formatNumber(Number(v), 0), color: '#94A3B8' },
                grid: { color: '#F1F5F9' },
              },
              x: { border: { display: false }, grid: { display: false } },
            },
          },
        })
      );
    }

    if (profitCanvasRef.current) {
      chartsRef.current.push(
        new Chart(profitCanvasRef.current, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                type: 'line' as const,
                label: 'PC1',
                data: filteredRecords.map((r) => r.pc1),
                borderColor: '#0EA5E9',
                borderWidth: 2,
                tension: 0.28,
                pointRadius: 3,
              },
              {
                type: 'line' as const,
                label: 'PC2',
                data: filteredRecords.map((r) => r.pc2),
                borderColor: '#8B5CF6',
                borderWidth: 2,
                tension: 0.28,
                pointRadius: 3,
              },
              {
                type: 'line' as const,
                label: 'PC3',
                data: filteredRecords.map((r) => r.pc3),
                borderColor: '#F59E0B',
                borderWidth: 2.2,
                tension: 0.28,
                pointRadius: 3.5,
              },
              {
                type: 'bar' as const,
                label: 'EBITDA',
                data: filteredRecords.map((r) => r.ebitda),
                backgroundColor: filteredRecords.map((r) =>
                  r.ebitda >= 0 ? 'rgba(5, 150, 105, 0.8)' : 'rgba(220, 38, 38, 0.8)'
                ),
                borderRadius: 6,
                barPercentage: 0.48,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'top',
                rtl: true,
                labels: {
                  boxWidth: 8,
                  boxHeight: 8,
                  usePointStyle: true,
                  pointStyle: 'circle',
                  font: { size: 11 },
                },
              },
              tooltip: {
                ...PNL_TOOLTIP_STYLE,
                callbacks: {
                  afterTitle: (items) => {
                    const idx = items[0]?.dataIndex ?? -1;
                    const rec = idx >= 0 ? filteredRecords[idx] : undefined;
                    if (!rec || (!rec.startDate && !rec.endDate)) return '';
                    return `بازه: ${rec.startDate || '—'} تا ${rec.endDate || '—'}`;
                  },
                  label: (ctx) => `${ctx.dataset.label}: ${formatNumber(Number(ctx.parsed.y), 2)} م.ت`,
                },
              },
            },
            scales: {
              y: {
                border: { display: false },
                ticks: { callback: (v) => formatNumber(Number(v), 0), color: '#94A3B8' },
                grid: {
                  color: (ctx) => (ctx.tick.value === 0 ? '#64748B' : '#F1F5F9'),
                  lineWidth: (ctx) => (ctx.tick.value === 0 ? 1.5 : 1),
                },
              },
              x: { border: { display: false }, grid: { display: false } },
            },
          },
        })
      );
    }

    if (ordersCanvasRef.current) {
      chartsRef.current.push(
        new Chart(ordersCanvasRef.current, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                type: 'bar' as const,
                label: 'Order (تعداد)',
                data: filteredRecords.map((r) => r.orders),
                backgroundColor: 'rgba(15, 23, 42, 0.14)',
                borderColor: '#334155',
                borderWidth: 1,
                borderRadius: 6,
                yAxisID: 'yOrders',
                barPercentage: 0.5,
              },
              {
                type: 'line' as const,
                label: 'AOV (میانگین سبد)',
                data: filteredRecords.map((r) => r.aov),
                borderColor: '#EA580C',
                backgroundColor: '#EA580C',
                borderWidth: 2.5,
                tension: 0.28,
                pointRadius: 4,
                yAxisID: 'yAov',
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'top',
                rtl: true,
                labels: {
                  boxWidth: 8,
                  boxHeight: 8,
                  usePointStyle: true,
                  pointStyle: 'circle',
                  font: { size: 11 },
                },
              },
              tooltip: {
                ...PNL_TOOLTIP_STYLE,
                callbacks: {
                  afterTitle: (items) => {
                    const idx = items[0]?.dataIndex ?? -1;
                    const rec = idx >= 0 ? filteredRecords[idx] : undefined;
                    if (!rec || (!rec.startDate && !rec.endDate)) return '';
                    return `بازه: ${rec.startDate || '—'} تا ${rec.endDate || '—'}`;
                  },
                },
              },
            },
            scales: {
              yOrders: {
                type: 'linear',
                position: 'right',
                border: { display: false },
                title: { display: true, text: 'Order', font: { size: 10 } },
                ticks: { callback: (v) => formatNumber(Number(v), 0), color: '#94A3B8' },
                grid: { color: '#F1F5F9' },
              },
              yAov: {
                type: 'linear',
                position: 'left',
                border: { display: false },
                title: { display: true, text: 'AOV', font: { size: 10 } },
                ticks: { callback: (v) => formatNumber(Number(v), 2), color: '#94A3B8' },
                grid: { drawOnChartArea: false },
              },
              x: { border: { display: false }, grid: { display: false } },
            },
          },
        })
      );
    }

    return () => {
      chartsRef.current.forEach((c) => c.destroy());
      chartsRef.current = [];
    };
  }, [filteredRecords]);

  const persistRecords = async (
    nextRecords: PnlPeriodRecord[],
    nextConfig: PnlSheetConfig,
    successMsg?: string
  ) => {
    setIsSaving(true);
    setError(null);
    try {
      await onSavePnl(nextRecords, nextConfig);
      if (successMsg) setNotice(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره‌سازی داده‌های P&L');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSyncSheet = async (mergeMode: 'replace' | 'merge') => {
    setError(null);
    setNotice(null);
    if (!config.sheetUrl.trim()) {
      setError('لطفاً ابتدا لینک Google Sheets این تیم را وارد کنید.');
      return;
    }

    setIsSyncingSheet(true);
    try {
      const parsed = await fetchTeamPnlFromSheet({
        sheetUrl: config.sheetUrl.trim(),
        sheetName: config.sheetName?.trim() || undefined,
      });

      let nextRecords: PnlPeriodRecord[];
      if (mergeMode === 'replace' || records.length === 0) {
        nextRecords = parsed.records;
      } else {
        const byPeriod = new Map<string, PnlPeriodRecord>();
        records.forEach((r) => byPeriod.set(r.period.trim(), r));
        parsed.records.forEach((r) => {
          const existing = byPeriod.get(r.period.trim());
          byPeriod.set(r.period.trim(), existing ? { ...r, id: existing.id } : r);
        });
        nextRecords = Array.from(byPeriod.values());
      }

      const nextConfig: PnlSheetConfig = {
        ...config,
        mode: records.some((r) => r.source === 'manual') && mergeMode === 'merge' ? 'hybrid' : 'sheet',
        lastSyncedAt: new Date().toLocaleString('fa-IR'),
      };

      setRecords(nextRecords);
      setConfig(nextConfig);
      setRawDrafts({});
      await persistRecords(
        nextRecords,
        nextConfig,
        `${formatNumber(parsed.records.length, 0)} دوره مالی از شیت با موفقیت خوانده و ذخیره شد (حالت تشخیص داده‌شده: ${
          parsed.layout === 'rows-as-metrics' ? 'مدل مالی استاندارد (ردیف = شاخص)' : 'جدول ردیفی (ردیف = دوره)'
        }).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در همگام‌سازی شیت P&L');
    } finally {
      setIsSyncingSheet(false);
    }
  };

  const handleImportDelimited = async (text: string, source: 'manual' | 'sheet') => {
    setError(null);
    setNotice(null);
    try {
      const parsed = parsePnlFromDelimitedText(text, source);
      const nextRecords = [...records];
      const indexByPeriod = new Map(nextRecords.map((r, idx) => [r.period.trim(), idx]));
      parsed.records.forEach((rec) => {
        const idx = indexByPeriod.get(rec.period.trim());
        if (idx !== undefined) {
          nextRecords[idx] = { ...rec, id: nextRecords[idx].id };
        } else {
          nextRecords.push(rec);
        }
      });

      const nextConfig: PnlSheetConfig = {
        ...config,
        mode: config.sheetUrl ? 'hybrid' : 'manual',
      };
      setRecords(nextRecords);
      setConfig(nextConfig);
      setShowPasteBox(false);
      setPasteText('');
      await persistRecords(
        nextRecords,
        nextConfig,
        `${formatNumber(parsed.records.length, 0)} دوره مالی با موفقیت وارد و ذخیره شد.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فرمت جدول واردشده قابل تشخیص نبود.');
    }
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleImportDelimited(String(reader.result ?? ''), 'manual');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadSampleCsv = () => {
    const blob = new Blob(['\uFEFF' + PNL_SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pnl-template-${team.name}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddEmptyPeriod = () => {
    const nextGranularity: PnlGranularity =
      granularityFilter === 'all' ? 'weekly' : granularityFilter;
    const newRec: PnlPeriodRecord = {
      id: generateId('pnl'),
      period: `دوره ${records.length + 1}`,
      granularity: nextGranularity,
      startDate: '',
      endDate: '',
      gmv: 0,
      orders: 0,
      aov: 0,
      nmv: 0,
      totalRevenueShare: 0,
      pc1: 0,
      pc2: 0,
      pc3: 0,
      ebitda: 0,
      source: 'manual',
    };
    setRecords((prev) => [...prev, newRec]);
  };

  const handleNumericCellChange = (
    recId: string,
    field: keyof Pick<
      PnlPeriodRecord,
      'gmv' | 'orders' | 'aov' | 'nmv' | 'totalRevenueShare' | 'pc1' | 'pc2' | 'pc3' | 'ebitda'
    >,
    rawVal: string
  ) => {
    const normalized = toEnglishDigits(rawVal).replace(/[^0-9.-]/g, '');
    setRawDrafts((prev) => ({ ...prev, [`${recId}_${field}`]: normalized }));
    const parsed =
      normalized === '' || normalized === '-' || normalized === '.' || normalized === '-.'
        ? 0
        : parseFloat(normalized);
    const numVal = Number.isFinite(parsed) ? parsed : 0;

    setRecords((prev) =>
      prev.map((r) => (r.id === recId ? { ...r, [field]: numVal, source: 'manual' } : r))
    );
  };

  const handleAutoCalcAov = (recId: string) => {
    setRecords((prev) =>
      prev.map((r) => {
        if (r.id !== recId) return r;
        const computed = r.orders > 0 ? Number((r.gmv / r.orders).toFixed(3)) : 0;
        return { ...r, aov: computed };
      })
    );
    setRawDrafts((prev) => {
      const next = { ...prev };
      delete next[`${recId}_aov`];
      return next;
    });
  };

  const renderKpiCard = (
    label: string,
    value: number,
    prevValue: number | undefined,
    unitSuffix: string,
    allowNegativeColor = false
  ) => {
    const growth = calcGrowthPct(value, prevValue);
    const isNeg = allowNegativeColor && value < 0;

    return (
      <div className="exec-card rounded-2xl p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-500">{label}</span>
          {growth !== null && (
            <span
              className={`inline-flex items-center gap-0.5 text-[10px] font-bold tabular-nums ${
                growth >= 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {growth >= 0 ? (
                <TrendingUp className="w-3 h-3" />
              ) : (
                <TrendingDown className="w-3 h-3" />
              )}
              {growth > 0 ? '+' : ''}
              {formatNumber(growth, 1)}٪
            </span>
          )}
        </div>
        <div
          className={`text-lg font-extrabold tabular-nums ${
            isNeg
              ? 'text-red-600'
              : allowNegativeColor && value > 0
              ? 'text-emerald-700'
              : 'text-slate-900'
          }`}
        >
          {formatNumber(value, 2)}
          <span className="text-[11px] font-normal text-slate-400 mr-1">{unitSuffix}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToProfile}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            بازگشت به پروفایل تیم
          </button>
          <div className="flex items-center gap-3">
            <TeamLogo logoUrl={team.logoUrl} name={team.name} size="md" />
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                گزارش P&L و مدل مالی «{team.name}»
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                پایش روند دوره‌ای GMV، Order، AOV، NMV، Total Revenue Share، PC1، PC2، PC3 و EBITDA
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={isSaving}
          onClick={() =>
            persistRecords(
              records,
              config,
              'گزارش P&L و تنظیمات مدل مالی تیم با موفقیت ذخیره شد.'
            )
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          ذخیره P&L روی سرور و شیت
        </button>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs font-medium text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-medium text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Google Sheet Connection & Import Controls */}
      <section className="exec-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200/70 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4 text-orange-600" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                منبع داده‌های مالی (اتصال زنده به Google Sheets یا ورود دستی)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                هم جداول ستونی و هم مدل‌های مالی استاندارد (ردیف = شاخص‌ها، ستون = دوره‌ها) به‌صورت خودکار شناسایی می‌شوند
              </p>
            </div>
          </div>
          {config.lastSyncedAt && (
            <span className="text-[11px] font-medium text-slate-500">
              آخرین همگام‌سازی شیت: {config.lastSyncedAt}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-6">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              لینک گوگل شیت P&L تیم (اختیاری)
            </label>
            <input
              type="url"
              dir="ltr"
              value={config.sheetUrl}
              onChange={(e) => setConfig((prev) => ({ ...prev, sheetUrl: e.target.value }))}
              placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0"
              className="w-full font-mono-ltr text-xs px-3 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              نام تب شیت (اختیاری)
            </label>
            <input
              type="text"
              value={config.sheetName ?? ''}
              onChange={(e) => setConfig((prev) => ({ ...prev, sheetName: e.target.value }))}
              placeholder="مثلاً P&L"
              className="w-full text-xs px-3 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
            />
          </div>

          <div className="lg:col-span-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSyncingSheet}
              onClick={() => handleSyncSheet('replace')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              {isSyncingSheet ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              خواندن و جایگزینی از شیت
            </button>
            <button
              type="button"
              disabled={isSyncingSheet}
              onClick={() => handleSyncSheet('merge')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              ادغام با داده‌های فعلی
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/60 rounded-xl cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-orange-600" />
            چسباندن مستقیم از اکسل / گوگل شیت
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.txt"
            onChange={handleCsvUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/60 rounded-xl cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-orange-600" />
            آپلود فایل CSV
          </button>

          <button
            type="button"
            onClick={handleDownloadSampleCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            دانلود فایل نمونه P&L
          </button>
        </div>

        {showPasteBox && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              جدول را از Google Sheets یا Excel کپی (Ctrl+C) و اینجا Paste (Ctrl+V) کنید:
            </label>
            <textarea
              rows={5}
              dir="ltr"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={`Period\tGMV\tOrder\tAOV\tNMV\tTotal Revenue Share\tPC1\tPC2\tPC3\tEBITDA\n1403-01\t1200\t2400\t0.5\t1050\t96\t72\t48\t25\t12`}
              className="w-full font-mono-ltr text-xs p-3 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="px-3.5 py-1.5 text-xs text-slate-600 bg-white border border-slate-300 rounded-xl cursor-pointer"
              >
                بستن
              </button>
              <button
                type="button"
                onClick={() => handleImportDelimited(pasteText, 'manual')}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-xl cursor-pointer"
              >
                تحلیل و افزودن به جدول P&L
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Granularity Filter & Snapshot */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 border border-slate-200/80 rounded-2xl">
          {(
            [
              { key: 'all', label: 'همه دوره‌ها' },
              { key: 'weekly', label: 'هفتگی' },
              { key: 'monthly', label: 'ماهانه' },
              { key: 'quarterly', label: 'فصلی' },
              { key: 'yearly', label: 'سالانه' },
            ] as Array<{ key: GranularityFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setGranularityFilter(tab.key)}
              className={`px-4 py-1.5 text-xs font-bold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                granularityFilter === tab.key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {latest && (
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
            <span>
              آخرین دوره: <strong className="text-slate-900">{latest.period}</strong>
              <span className="mr-1.5 text-[11px] text-slate-500">
                ({GRANULARITY_LABELS[latest.granularity]})
              </span>
            </span>
            {(latest.startDate || latest.endDate) && (
              <span className="font-mono-ltr text-[11px] bg-white border border-slate-200 px-2.5 py-0.5 rounded-lg text-slate-700">
                {latest.startDate || '—'} → {latest.endDate || '—'}
              </span>
            )}
            {latest.gmv > 0 && (
              <span className="tabular-nums">
                حاشیه EBITDA:{' '}
                <strong className={latest.ebitda >= 0 ? 'text-emerald-700' : 'text-red-600'}>
                  {formatNumber((latest.ebitda / latest.gmv) * 100, 1)}٪
                </strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Latest Period 9-Metric KPI Strip */}
      {latest && (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-3">
          {renderKpiCard('GMV', latest.gmv, prev?.gmv, 'م.ت')}
          {renderKpiCard('Order', latest.orders, prev?.orders, 'سفارش')}
          {renderKpiCard('AOV', latest.aov, prev?.aov, 'م.ت')}
          {renderKpiCard('NMV', latest.nmv, prev?.nmv, 'م.ت', true)}
          {renderKpiCard('Total Rev. Share', latest.totalRevenueShare, prev?.totalRevenueShare, 'م.ت')}
          {renderKpiCard('PC1', latest.pc1, prev?.pc1, 'م.ت', true)}
          {renderKpiCard('PC2', latest.pc2, prev?.pc2, 'م.ت', true)}
          {renderKpiCard('PC3', latest.pc3, prev?.pc3, 'م.ت', true)}
          {renderKpiCard('EBITDA', latest.ebitda, prev?.ebitda, 'م.ت', true)}
        </section>
      )}

      {/* Charts Section */}
      {filteredRecords.length > 0 ? (
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <div className="exec-card rounded-2xl p-5">
            <h3 className="text-sm font-bold text-slate-900">
              روند رشد فروش و درآمد (GMV, NMV, Rev Share)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5 mb-3">
              پایش مسیر رشد ناخالص فروش و درآمد خالص در طول زمان
            </p>
            <div className="h-64 relative">
              <canvas ref={revenueCanvasRef} />
            </div>
          </div>

          <div className="exec-card rounded-2xl p-5">
            <h3 className="text-sm font-bold text-slate-900">
              مسیر سودآوری و حاشیه سود (PC1, PC2, PC3, EBITDA)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5 mb-3">
              نقطه سر به سر (خط صفر)، روند بهبود یا افت سود عملیاتی
            </p>
            <div className="h-64 relative">
              <canvas ref={profitCanvasRef} />
            </div>
          </div>

          <div className="exec-card rounded-2xl p-5">
            <h3 className="text-sm font-bold text-slate-900">
              روند عملیاتی سفارش‌ها و سبد خرید (Order & AOV)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5 mb-3">
              مقایسه حجم سفارش‌ها با میانگین ارزش هر سفارش
            </p>
            <div className="h-64 relative">
              <canvas ref={ordersCanvasRef} />
            </div>
          </div>
        </section>
      ) : (
        <div className="exec-card border-dashed rounded-2xl py-12 px-4 text-center space-y-2">
          <p className="text-sm font-bold text-slate-800">
            هنوز داده‌ای برای نمایش نمودار روند P&L در این بازه ثبت نشده است
          </p>
          <p className="text-xs text-slate-500">
            لینک گوگل شیت تیم را متصل کنید، جدول را از اکسل Paste کنید یا با دکمه «افزودن دوره جدید» به صورت دستی وارد نمایید.
          </p>
        </div>
      )}

      {/* Editable P&L Period Table */}
      <section className="exec-card rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/90 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              جدول دوره‌ای P&L کسب‌وکار (قابل ویرایش دستی و همگام با شیت)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ارقام مالی بر حسب میلیون تومان و اعداد با تایپ چپ‌به‌راست (LTR) ثبت می‌شوند
            </p>
          </div>

          <button
            type="button"
            onClick={handleAddEmptyPeriod}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            افزودن دوره جدید
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-3.5 px-3 min-w-[125px]">دوره زمانی</th>
                <th className="py-3.5 px-2 w-24">نوع بازه</th>
                <th className="py-3.5 px-2 min-w-[105px]">از تاریخ</th>
                <th className="py-3.5 px-2 min-w-[105px]">تا تاریخ</th>
                <th className="py-3.5 px-2.5 min-w-[100px] text-left">GMV</th>
                <th className="py-3.5 px-2.5 min-w-[90px] text-left">Order</th>
                <th className="py-3.5 px-2.5 min-w-[110px] text-left">AOV</th>
                <th className="py-3.5 px-2.5 min-w-[95px] text-left">NMV</th>
                <th className="py-3.5 px-2.5 min-w-[115px] text-left">Total Rev. Share</th>
                <th className="py-3.5 px-2.5 min-w-[90px] text-left">PC1</th>
                <th className="py-3.5 px-2.5 min-w-[90px] text-left">PC2</th>
                <th className="py-3.5 px-2.5 min-w-[90px] text-left">PC3</th>
                <th className="py-3.5 px-2.5 min-w-[100px] text-left">EBITDA</th>
                <th className="py-3.5 px-2 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-10 text-center text-slate-500">
                    ردیفی وجود ندارد. روی «افزودن دوره جدید» کلیک کنید یا از گوگل شیت بخوانید.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const renderNumInput = (
                    field: keyof Pick<
                      PnlPeriodRecord,
                      | 'gmv'
                      | 'orders'
                      | 'aov'
                      | 'nmv'
                      | 'totalRevenueShare'
                      | 'pc1'
                      | 'pc2'
                      | 'pc3'
                      | 'ebitda'
                    >,
                    highlightNeg = false
                  ) => {
                    const draftVal = rawDrafts[`${rec.id}_${field}`];
                    const val = draftVal !== undefined ? draftVal : String(rec[field]);
                    const isNeg = highlightNeg && rec[field] < 0;
                    const isPos = highlightNeg && rec[field] > 0;
                    return (
                      <input
                        type="text"
                        inputMode="decimal"
                        dir="ltr"
                        value={val}
                        onChange={(e) => handleNumericCellChange(rec.id, field, e.target.value)}
                        onBlur={() =>
                          setRawDrafts((prev) => {
                            const next = { ...prev };
                            delete next[`${rec.id}_${field}`];
                            return next;
                          })
                        }
                        className={`w-full font-mono-ltr text-left px-2 py-1.5 text-xs font-bold border rounded-lg focus:outline-none focus:border-orange-600 ${
                          isNeg
                            ? 'text-red-700 bg-red-50/50 border-red-200'
                            : isPos
                            ? 'text-emerald-700 bg-emerald-50/40 border-emerald-200'
                            : 'text-slate-900 bg-white border-slate-200'
                        }`}
                      />
                    );
                  };

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          value={rec.period}
                          onChange={(e) =>
                            setRecords((prev) =>
                              prev.map((r) =>
                                r.id === rec.id ? { ...r, period: e.target.value } : r
                              )
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <select
                          value={rec.granularity}
                          onChange={(e) =>
                            setRecords((prev) =>
                              prev.map((r) =>
                                r.id === rec.id
                                  ? { ...r, granularity: e.target.value as PnlGranularity }
                                  : r
                              )
                            )
                          }
                          className="w-full px-2 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        >
                          <option value="weekly">{GRANULARITY_LABELS.weekly}</option>
                          <option value="monthly">{GRANULARITY_LABELS.monthly}</option>
                          <option value="quarterly">{GRANULARITY_LABELS.quarterly}</option>
                          <option value="yearly">{GRANULARITY_LABELS.yearly}</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="text"
                          dir="ltr"
                          value={rec.startDate ?? ''}
                          onChange={(e) =>
                            setRecords((prev) =>
                              prev.map((r) =>
                                r.id === rec.id ? { ...r, startDate: e.target.value } : r
                              )
                            )
                          }
                          placeholder="1403/01/01"
                          className="w-full font-mono-ltr text-left px-2 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="text"
                          dir="ltr"
                          value={rec.endDate ?? ''}
                          onChange={(e) =>
                            setRecords((prev) =>
                              prev.map((r) =>
                                r.id === rec.id ? { ...r, endDate: e.target.value } : r
                              )
                            )
                          }
                          placeholder="1403/01/07"
                          className="w-full font-mono-ltr text-left px-2 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>
                      <td className="py-2.5 px-2.5">{renderNumInput('gmv')}</td>
                      <td className="py-2.5 px-2.5">{renderNumInput('orders')}</td>
                      <td className="py-2.5 px-2.5">
                        <div className="flex items-center gap-1">
                          {renderNumInput('aov')}
                          <button
                            type="button"
                            onClick={() => handleAutoCalcAov(rec.id)}
                            title="محاسبه خودکار AOV = GMV ÷ Order"
                            className="p-1.5 text-slate-400 hover:text-orange-600 bg-slate-100 rounded-lg cursor-pointer shrink-0"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5">{renderNumInput('nmv', true)}</td>
                      <td className="py-2.5 px-2.5">{renderNumInput('totalRevenueShare')}</td>
                      <td className="py-2.5 px-2.5">{renderNumInput('pc1', true)}</td>
                      <td className="py-2.5 px-2.5">{renderNumInput('pc2', true)}</td>
                      <td className="py-2.5 px-2.5">{renderNumInput('pc3', true)}</td>
                      <td className="py-2.5 px-2.5">{renderNumInput('ebitda', true)}</td>
                      <td className="py-2.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setRecords((prev) => prev.filter((r) => r.id !== rec.id))
                          }
                          title="حذف این دوره"
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredRecords.length > 0 && (
          <div className="px-6 py-3.5 bg-slate-50/90 border-t border-slate-200 flex flex-wrap items-center gap-6 text-xs text-slate-600 tabular-nums">
            <span>
              مجموع GMV:{' '}
              <strong className="text-slate-900">
                {formatCurrencyMillion(filteredRecords.reduce((a, r) => a + r.gmv, 0))} م.ت
              </strong>
            </span>
            <span>
              مجموع Order:{' '}
              <strong className="text-slate-900">
                {formatNumber(filteredRecords.reduce((a, r) => a + r.orders, 0), 0)}
              </strong>
            </span>
            <span>
              مجموع Revenue Share:{' '}
              <strong className="text-slate-900">
                {formatCurrencyMillion(filteredRecords.reduce((a, r) => a + r.totalRevenueShare, 0))} م.ت
              </strong>
            </span>
            <span>
              مجموع EBITDA:{' '}
              <strong
                className={
                  filteredRecords.reduce((a, r) => a + r.ebitda, 0) >= 0
                    ? 'text-emerald-700'
                    : 'text-red-600'
                }
              >
                {formatCurrencyMillion(filteredRecords.reduce((a, r) => a + r.ebitda, 0))} م.ت
              </strong>
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
