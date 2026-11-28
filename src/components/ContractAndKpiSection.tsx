import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  FileUp,
  Link2,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  BasalamDeliveredStatus,
  CapTableColumn,
  ContractAnalysis,
  KpiItem,
  ObligationItem,
  ObligationStatus,
} from '../types/portfolio';
import {
  analyzeContractViaGasBackend,
  analyzeContractWithGemini,
  GeminiContractResult,
} from '../services/sheetsApi';
import {
  extractDriveFileId,
  formatNumber,
  generateId,
  toEnglishDigits,
} from '../utils/formatters';

interface ContractAndKpiSectionProps {
  teamId: string;
  teamName: string;
  scriptUrl: string;
  contract: ContractAnalysis;
  existingCapTable: CapTableColumn[];
  hideSummaryAndHighlights?: boolean;
  onChange: (updated: ContractAnalysis) => void;
  onApplyAiResult: (result: GeminiContractResult) => Promise<void>;
  onSaveToSheet: (contract: ContractAnalysis) => Promise<void>;
  isSaving: boolean;
}

export function ContractAndKpiSection({
  teamId,
  teamName,
  scriptUrl,
  contract,
  existingCapTable,
  hideSummaryAndHighlights = false,
  onChange,
  onApplyAiResult,
  onSaveToSheet,
  isSaving,
}: ContractAndKpiSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [selectedFilePayload, setSelectedFilePayload] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [isAnalyzingGas, setIsAnalyzingGas] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisNotice, setAnalysisNotice] = useState<string | null>(null);

  const [newHighlight, setNewHighlight] = useState('');
  const [newBasalamObl, setNewBasalamObl] = useState('');
  const [newPartnerObl, setNewPartnerObl] = useState('');

  const [kpiDrafts, setKpiDrafts] = useState<Record<string, string>>({});

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalysisError(null);
    setSelectedFileName(file.name);

    const isText =
      file.type.startsWith('text/') ||
      file.name.endsWith('.txt') ||
      file.name.endsWith('.md') ||
      file.name.endsWith('.csv');

    if (isText) {
      const reader = new FileReader();
      reader.onload = () => {
        setRawText(String(reader.result ?? ''));
        setSelectedFilePayload(null);
      };
      reader.readAsText(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result ?? '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setSelectedFilePayload({
          base64,
          mimeType: file.type || 'application/pdf',
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAnalyzeWithGemini = async () => {
    setAnalysisError(null);
    setAnalysisNotice(null);
    if (!selectedFilePayload && !rawText.trim() && !contract.contractUrl.trim()) {
      setAnalysisError(
        'لطفاً ابتدا فایل قرارداد (PDF یا متنی) را آپلود کنید، لینک گوگل درایو بگذارید یا متن قرارداد را وارد نمایید.'
      );
      return;
    }

    setIsAnalyzingAi(true);
    try {
      const result = await analyzeContractWithGemini({
        fileBase64: selectedFilePayload?.base64,
        mimeType: selectedFilePayload?.mimeType,
        rawText: rawText.trim() || undefined,
        contractUrl: contract.contractUrl.trim() || undefined,
        teamName,
        existingCapTable,
      });
      await onApplyAiResult({
        ...result,
        contract: {
          ...result.contract,
          contractUrl: contract.contractUrl,
        },
      });
      setAnalysisNotice(
        result.extractedCapTable?.length
          ? 'قرارداد تحلیل شد، جدول سهام بر اساس قرارداد اصلاح گردید و داده‌ها به صورت خودکار روی سرور ذخیره شدند (نیازی به تحلیل مجدد نیست).'
          : 'قرارداد تحلیل شد و به صورت خودکار روی سرور ذخیره گردید (نیازی به تحلیل مجدد نیست).'
      );
    } catch (err: unknown) {
      setAnalysisError(err instanceof Error ? err.message : 'خطا در تحلیل قرارداد با هوش مصنوعی');
    } finally {
      setIsAnalyzingAi(false);
    }
  };

  const handleAnalyzeViaGas = async () => {
    setAnalysisError(null);
    setAnalysisNotice(null);
    if (!contract.contractUrl.trim() && !rawText.trim()) {
      setAnalysisError('لطفاً لینک گوگل درایو قرارداد یا متن قرارداد را وارد کنید.');
      return;
    }

    setIsAnalyzingGas(true);
    try {
      const fileId = extractDriveFileId(contract.contractUrl);
      const gasRes = await analyzeContractViaGasBackend(scriptUrl, {
        contractUrl: contract.contractUrl,
        rawText: rawText.trim(),
        fileId,
        teamId,
        teamName,
      });

      if (gasRes.summary || (gasRes.kpis && gasRes.kpis.length > 0)) {
        const updatedContract: ContractAnalysis = {
          contractUrl: contract.contractUrl,
          summary: gasRes.summary ?? contract.summary,
          keyHighlights: gasRes.keyHighlights ?? contract.keyHighlights,
          basalamObligations: gasRes.basalamObligations ?? contract.basalamObligations,
          partnerObligations: gasRes.partnerObligations ?? contract.partnerObligations,
          kpis: gasRes.kpis ?? contract.kpis,
          lastAnalyzedAt: new Date().toLocaleDateString('fa-IR'),
        };
        await onApplyAiResult({ contract: updatedContract });
        setAnalysisNotice('فایل قرارداد از گوگل درایو خوانده شد و به صورت خودکار ذخیره گردید.');
      } else if (gasRes.extractedText || gasRes.rawText) {
        const extracted = gasRes.extractedText ?? gasRes.rawText ?? '';
        setRawText(extracted);
        const result = await analyzeContractWithGemini({
          rawText: extracted,
          contractUrl: contract.contractUrl,
          teamName,
          existingCapTable,
        });
        await onApplyAiResult({
          ...result,
          contract: {
            ...result.contract,
            contractUrl: contract.contractUrl,
          },
        });
        setAnalysisNotice(
          result.extractedCapTable?.length
            ? 'متن قرارداد از گوگل درایو استخراج، جدول سهام بر اساس قرارداد اصلاح و روی سرور ذخیره شد.'
            : 'متن قرارداد از گوگل درایو استخراج، با Gemini AI تحلیل و روی سرور ذخیره شد.'
        );
      } else {
        setAnalysisNotice('درخواست به بک‌اند شیت ارسال شد.');
      }
    } catch (gasErr: unknown) {
      const gasMessage = gasErr instanceof Error ? gasErr.message : '';
      if (contract.contractUrl.trim()) {
        try {
          const result = await analyzeContractWithGemini({
            contractUrl: contract.contractUrl.trim(),
            rawText: rawText.trim() || undefined,
            teamName,
            existingCapTable,
          });
          await onApplyAiResult({
            ...result,
            contract: {
              ...result.contract,
              contractUrl: contract.contractUrl,
            },
          });
          setAnalysisNotice(
            result.extractedCapTable?.length
              ? 'فایل قرارداد دریافت، جدول سهام بر اساس قرارداد اصلاح و روی سرور ذخیره شد.'
              : 'فایل قرارداد مستقیماً دریافت، با Gemini AI تحلیل و روی سرور ذخیره شد.'
          );
          return;
        } catch (fallbackErr: unknown) {
          const fallbackMsg =
            fallbackErr instanceof Error ? fallbackErr.message : gasMessage;
          setAnalysisError(
            gasMessage.includes('DriveApp.getFileById')
              ? `بک‌اند گوگل شیت هنوز مجوز دسترسی به Google Drive (DriveApp.getFileById) را ندارد و لینک فایل نیز عمومی نیست. برای رفع مشکل یکی از این کارها را انجام دهید: ۱) دسترسی فایل را در گوگل درایو روی «Anyone with the link» بگذارید، ۲) در ویرایشگر Apps Script یک‌بار مجوز DriveApp را تایید و New deployment بگیرید، یا ۳) فایل PDF را مستقیماً آپلود کنید.`
              : fallbackMsg
          );
          return;
        }
      }
      setAnalysisError(gasMessage || 'خطا در خواندن قرارداد از بک‌اند شیت');
    } finally {
      setIsAnalyzingGas(false);
    }
  };

  const updateObligationStatus = (
    listKey: 'basalamObligations' | 'partnerObligations',
    itemId: string,
    status: ObligationStatus
  ) => {
    onChange({
      ...contract,
      [listKey]: contract[listKey].map((item) =>
        item.id === itemId ? { ...item, status } : item
      ),
    });
  };

  const addObligation = (
    listKey: 'basalamObligations' | 'partnerObligations',
    text: string,
    clearFn: (v: string) => void
  ) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const item: ObligationItem = {
      id: generateId('obl'),
      text: trimmed,
      status: 'PENDING',
    };
    onChange({
      ...contract,
      [listKey]: [...contract[listKey], item],
    });
    clearFn('');
  };

  const removeObligation = (
    listKey: 'basalamObligations' | 'partnerObligations',
    itemId: string
  ) => {
    onChange({
      ...contract,
      [listKey]: contract[listKey].filter((i) => i.id !== itemId),
    });
  };

  const handleAddKpi = () => {
    const newKpi: KpiItem = {
      id: generateId('kpi'),
      title: 'شاخص جدید',
      unit: 'عدد',
      target: 100,
      achieved: 0,
      tranche: 'قسط اول',
      basalamDeliverable: '',
      basalamDeliveredStatus: 'UNPAID',
    };
    onChange({
      ...contract,
      kpis: [...contract.kpis, newKpi],
    });
  };

  const updateKpiField = <K extends keyof KpiItem>(
    kpiId: string,
    field: K,
    value: KpiItem[K]
  ) => {
    onChange({
      ...contract,
      kpis: contract.kpis.map((k) => (k.id === kpiId ? { ...k, [field]: value } : k)),
    });
  };

  const handleKpiNumericChange = (
    kpiId: string,
    field: 'target' | 'achieved',
    rawVal: string
  ) => {
    const normalized = toEnglishDigits(rawVal).replace(/[^0-9.]/g, '');
    setKpiDrafts((prev) => ({ ...prev, [`${kpiId}_${field}`]: normalized }));
    const parsed = normalized === '' || normalized === '.' ? 0 : parseFloat(normalized);
    updateKpiField(kpiId, field, Number.isFinite(parsed) ? parsed : 0);
  };

  const removeKpi = (kpiId: string) => {
    onChange({
      ...contract,
      kpis: contract.kpis.filter((k) => k.id !== kpiId),
    });
  };

  const renderStatusButton = (
    status: BasalamDeliveredStatus,
    onSelect: (s: BasalamDeliveredStatus) => void
  ) => {
    return (
      <select
        value={status}
        onChange={(e) => onSelect(e.target.value as BasalamDeliveredStatus)}
        className={`px-2.5 py-1.5 text-xs font-semibold rounded-xl border focus:outline-none cursor-pointer ${
          status === 'PAID'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : status === 'PARTIAL'
            ? 'bg-amber-50 text-amber-800 border-amber-200'
            : 'bg-red-50 text-red-800 border-red-200'
        }`}
      >
        <option value="UNPAID">داده نشده</option>
        <option value="PARTIAL">بخشی داده شده</option>
        <option value="PAID">کامل داده شده</option>
      </select>
    );
  };

  return (
    <section className="exec-card rounded-2xl p-6 space-y-6">
      {/* Header & Save */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200/70 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-orange-600" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              تحلیل هوشمند قرارداد، تعهدات طرفین و جدول تحقق KPIها
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              خواندن از گوگل درایو یا آپلود مستقیم فایل PDF/متن برای استخراج تعهدات و شاخص‌های کلیدی
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isSaving}
          onClick={() => onSaveToSheet(contract)}
          className="no-print inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          ذخیره قرارداد و KPIها در شیت
        </button>
      </div>

      {/* Analyzer Inputs Box */}
      <div className="no-print bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-6">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              لینک مستقیم قرارداد در گوگل درایو
            </label>
            <div className="relative">
              <Link2 className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                dir="ltr"
                value={contract.contractUrl}
                onChange={(e) => onChange({ ...contract, contractUrl: e.target.value })}
                placeholder="https://drive.google.com/file/d/..."
                className="w-full font-mono-ltr text-xs pr-9 pl-3 py-2.5 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md,.csv,application/pdf,text/plain"
              onChange={handleFilePick}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-4 h-4 text-orange-600 shrink-0" />
              <span className="truncate">
                {selectedFileName ? selectedFileName : 'آپلود فایل قرارداد (PDF / متن)'}
              </span>
            </button>
          </div>

          <div className="lg:col-span-3 flex items-center gap-2">
            <button
              type="button"
              disabled={isAnalyzingGas || isAnalyzingAi}
              onClick={handleAnalyzeViaGas}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              {isAnalyzingGas ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              خواندن از درایو
            </button>
            <button
              type="button"
              disabled={isAnalyzingAi || isAnalyzingGas}
              onClick={handleAnalyzeWithGemini}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              {isAnalyzingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Bot className="w-3.5 h-3.5" />
              )}
              تحلیل با Gemini AI
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            یا متن قرارداد را مستقیماً اینجا جای‌گذاری کنید (اختیاری):
          </label>
          <textarea
            rows={3}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="متن مفاد قرارداد، درصد سهام، تعهدات و شاخص‌ها..."
            className="w-full text-xs p-3 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 leading-relaxed"
          />
        </div>

        {analysisError && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>{analysisError}</span>
          </div>
        )}
        {analysisNotice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{analysisNotice}</span>
          </div>
        )}
      </div>

      {!hideSummaryAndHighlights && (
        <>
          <div className="space-y-2 print-break-inside-avoid">
            <label className="block text-sm font-bold text-slate-900">
              خلاصه مدیریتی قرارداد (موضوع، مدل مالی، Cap Table / Vesting / Cliff)
            </label>
            <textarea
              rows={4}
              value={contract.summary}
              onChange={(e) => onChange({ ...contract, summary: e.target.value })}
              placeholder="هنوز خلاصه قرارداد ثبت یا تحلیل نشده است..."
              className="w-full text-sm p-3.5 bg-slate-50/60 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white leading-7 text-slate-800"
            />
          </div>

          <div className="space-y-3 print-break-inside-avoid">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                نکات کلیدی، شروط سهامداری و ریسک‌های حقوقی / مالی
              </h4>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {contract.keyHighlights.map((item, idx) => (
                <div
                  key={`${idx}_${item.slice(0, 12)}`}
                  className="flex items-start justify-between gap-2 p-3 bg-amber-50/50 border border-amber-200/80 rounded-xl text-xs text-slate-800 leading-relaxed"
                >
                  <span>{item}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...contract,
                        keyHighlights: contract.keyHighlights.filter((_, i) => i !== idx),
                      })
                    }
                    className="no-print text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                    title="حذف نکته"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="no-print flex items-center gap-2">
              <input
                type="text"
                value={newHighlight}
                onChange={(e) => setNewHighlight(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (newHighlight.trim()) {
                      onChange({
                        ...contract,
                        keyHighlights: [...contract.keyHighlights, newHighlight.trim()],
                      });
                      setNewHighlight('');
                    }
                  }
                }}
                placeholder="افزودن نکته استراتژیک یا ریسک حقوقی جدید..."
                className="flex-1 text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newHighlight.trim()) return;
                  onChange({
                    ...contract,
                    keyHighlights: [...contract.keyHighlights, newHighlight.trim()],
                  });
                  setNewHighlight('');
                }}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                افزودن نکته
              </button>
            </div>
          </div>
        </>
      )}

      {/* Two Separate Obligation Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 print-break-inside-avoid">
        {/* Basalam Obligations */}
        <div className="border border-emerald-200/80 bg-emerald-50/35 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <h4 className="text-sm font-extrabold text-emerald-950">
              تعهدات باسلام (مالی، زیرساختی و عملیاتی)
            </h4>
          </div>
          <div className="space-y-2">
            {contract.basalamObligations.length === 0 ? (
              <p className="text-xs text-slate-500">تعهدی ثبت نشده است.</p>
            ) : (
              contract.basalamObligations.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-emerald-200/70 rounded-xl p-3 flex items-start justify-between gap-2.5"
                >
                  <span className="text-xs text-slate-800 leading-relaxed flex-1">
                    {item.text}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      value={item.status}
                      onChange={(e) =>
                        updateObligationStatus(
                          'basalamObligations',
                          item.id,
                          e.target.value as ObligationStatus
                        )
                      }
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border cursor-pointer ${
                        item.status === 'DONE'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : item.status === 'IN_PROGRESS'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      <option value="PENDING">انجام نشده</option>
                      <option value="IN_PROGRESS">در حال انجام</option>
                      <option value="DONE">انجام شده</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeObligation('basalamObligations', item.id)}
                      className="no-print p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="no-print flex items-center gap-2 pt-1">
            <input
              type="text"
              value={newBasalamObl}
              onChange={(e) => setNewBasalamObl(e.target.value)}
              placeholder="افزودن تعهد جدید باسلام..."
              className="flex-1 text-xs px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-600"
            />
            <button
              type="button"
              onClick={() =>
                addObligation('basalamObligations', newBasalamObl, setNewBasalamObl)
              }
              className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              افزودن
            </button>
          </div>
        </div>

        {/* Partner Obligations */}
        <div className="border border-sky-200/80 bg-sky-50/35 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-sky-700 shrink-0" />
            <h4 className="text-sm font-extrabold text-sky-950">
              تعهدات طرف مقابل (تحویل‌دادنی‌ها و تضامین)
            </h4>
          </div>
          <div className="space-y-2">
            {contract.partnerObligations.length === 0 ? (
              <p className="text-xs text-slate-500">تعهدی ثبت نشده است.</p>
            ) : (
              contract.partnerObligations.map((item) => (
                <div
                  key={item.id}
                  className="bg-white border border-sky-200/70 rounded-xl p-3 flex items-start justify-between gap-2.5"
                >
                  <span className="text-xs text-slate-800 leading-relaxed flex-1">
                    {item.text}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      value={item.status}
                      onChange={(e) =>
                        updateObligationStatus(
                          'partnerObligations',
                          item.id,
                          e.target.value as ObligationStatus
                        )
                      }
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border cursor-pointer ${
                        item.status === 'DONE'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : item.status === 'IN_PROGRESS'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      <option value="PENDING">انجام نشده</option>
                      <option value="IN_PROGRESS">در حال انجام</option>
                      <option value="DONE">انجام شده</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeObligation('partnerObligations', item.id)}
                      className="no-print p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="no-print flex items-center gap-2 pt-1">
            <input
              type="text"
              value={newPartnerObl}
              onChange={(e) => setNewPartnerObl(e.target.value)}
              placeholder="افزودن تعهد جدید طرف مقابل..."
              className="flex-1 text-xs px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-sky-600"
            />
            <button
              type="button"
              onClick={() =>
                addObligation('partnerObligations', newPartnerObl, setNewPartnerObl)
              }
              className="px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
            >
              افزودن
            </button>
          </div>
        </div>
      </div>

      {/* Smart KPIs Table */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-slate-900">
              جدول هوشمند شاخص‌های کلیدی عملکرد (KPIs) و وضعیت پرداخت باسلام
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              مقدار و درصد «محقق نشده» به صورت خودکار محاسبه و با نوار دو رنگ نمایش داده می‌شود
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddKpi}
            className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/70 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-orange-600" />
            افزودن KPI جدید
          </button>
        </div>

        <div className="overflow-x-auto border border-slate-200/90 rounded-2xl">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-3.5 px-3 min-w-[180px]">شرح KPI</th>
                <th className="py-3.5 px-2.5 w-24">واحد</th>
                <th className="py-3.5 px-2.5 w-28 text-left">هدف قرارداد</th>
                <th className="py-3.5 px-2.5 w-32 text-left">محقق شده</th>
                <th className="py-3.5 px-2.5 w-32 text-left">محقق نشده</th>
                <th className="py-3.5 px-3 min-w-[160px]">نوار پیشرفت</th>
                <th className="py-3.5 px-3 min-w-[180px]">تعهد باسلام در ازای KPI</th>
                <th className="py-3.5 px-3 w-40">وضعیت پرداخت</th>
                <th className="py-3.5 px-2 w-10 no-print"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 text-xs">
              {contract.kpis.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    هنوز شاخص عملکردی ثبت نشده است. از تحلیل هوشمند قرارداد یا دکمه «افزودن KPI جدید» استفاده کنید.
                  </td>
                </tr>
              ) : (
                contract.kpis.map((kpi) => {
                  const target = Math.max(0, Number(kpi.target) || 0);
                  const achieved = Math.max(0, Number(kpi.achieved) || 0);
                  const remaining = Math.max(0, Number((target - achieved).toFixed(2)));
                  const achievedPct =
                    target > 0 ? Math.min(100, Number(((achieved / target) * 100).toFixed(1))) : 0;
                  const remainingPct = Math.max(0, Number((100 - achievedPct).toFixed(1)));

                  const targetDraft = kpiDrafts[`${kpi.id}_target`];
                  const achievedDraft = kpiDrafts[`${kpi.id}_achieved`];

                  return (
                    <tr key={kpi.id} className="hover:bg-slate-50/70 align-middle">
                      <td className="py-3 px-3">
                        <input
                          type="text"
                          value={kpi.title}
                          onChange={(e) => updateKpiField(kpi.id, 'title', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                        {kpi.tranche && (
                          <span className="block text-[11px] text-slate-500 mt-1">
                            مرحله/ترانش: {kpi.tranche}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-2.5">
                        <input
                          type="text"
                          value={kpi.unit}
                          onChange={(e) => updateKpiField(kpi.id, 'unit', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>

                      <td className="py-3 px-2.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          value={targetDraft !== undefined ? targetDraft : String(kpi.target)}
                          onChange={(e) =>
                            handleKpiNumericChange(kpi.id, 'target', e.target.value)
                          }
                          onBlur={() =>
                            setKpiDrafts((prev) => {
                              const next = { ...prev };
                              delete next[`${kpi.id}_target`];
                              return next;
                            })
                          }
                          className="w-full font-mono-ltr text-left px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>

                      <td className="py-3 px-2.5">
                        <div className="space-y-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            dir="ltr"
                            value={
                              achievedDraft !== undefined
                                ? achievedDraft
                                : String(kpi.achieved)
                            }
                            onChange={(e) =>
                              handleKpiNumericChange(kpi.id, 'achieved', e.target.value)
                            }
                            onBlur={() =>
                              setKpiDrafts((prev) => {
                                const next = { ...prev };
                                delete next[`${kpi.id}_achieved`];
                                return next;
                              })
                            }
                            className="w-full font-mono-ltr text-left px-2.5 py-1.5 text-xs font-bold text-emerald-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                          />
                          <div className="text-left text-[11px] font-bold text-emerald-700 tabular-nums">
                            {formatNumber(achievedPct)}٪ محقق شده
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-2.5 text-left tabular-nums">
                        <div className="font-bold text-red-600 text-xs">
                          {formatNumber(remaining, 2)}
                        </div>
                        <div className="text-[11px] text-red-500">
                          {formatNumber(remainingPct)}٪ مانده
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div
                          className="w-full h-3.5 rounded-full overflow-hidden flex border border-slate-200 bg-red-500"
                          title={`محقق شده: ${achievedPct}% | مانده: ${remainingPct}%`}
                        >
                          <div
                            style={{ width: `${achievedPct}%` }}
                            className="h-full bg-emerald-600 transition-all"
                          />
                          <div
                            style={{ width: `${remainingPct}%` }}
                            className="h-full bg-red-500 transition-all"
                          />
                        </div>
                        <div className="flex justify-between text-[10px] mt-1 tabular-nums text-slate-500">
                          <span className="text-emerald-700 font-semibold">
                            {formatNumber(achievedPct)}٪
                          </span>
                          <span className="text-red-600 font-semibold">
                            {formatNumber(remainingPct)}٪
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <input
                          type="text"
                          value={kpi.basalamDeliverable}
                          onChange={(e) =>
                            updateKpiField(kpi.id, 'basalamDeliverable', e.target.value)
                          }
                          placeholder="مثلاً قسط اول ۵۰۰ م.ت..."
                          className="w-full px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-orange-600"
                        />
                      </td>

                      <td className="py-3 px-3">
                        {renderStatusButton(kpi.basalamDeliveredStatus, (val) =>
                          updateKpiField(kpi.id, 'basalamDeliveredStatus', val)
                        )}
                      </td>

                      <td className="py-3 px-2 text-center no-print">
                        <button
                          type="button"
                          onClick={() => removeKpi(kpi.id)}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          title="حذف KPI"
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
      </div>

      {contract.lastAnalyzedAt && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Clock className="w-3.5 h-3.5" />
          <span>آخرین تحلیل: {contract.lastAnalyzedAt}</span>
        </div>
      )}
    </section>
  );
}
