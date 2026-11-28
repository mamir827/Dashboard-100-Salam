import { useState } from 'react';
import { Loader2, PlusCircle, X } from 'lucide-react';
import { LIFECYCLE_STAGES, LifecycleStage, TeamRecord } from '../types/portfolio';
import { createDefaultCapTable, generateId, toEnglishDigits } from '../utils/formatters';

interface AddTeamModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateTeam: (team: TeamRecord) => Promise<void>;
}

export function AddTeamModal({ isOpen, onClose, onCreateTeam }: AddTeamModalProps) {
  const [name, setName] = useState('');
  const [stage, setStage] = useState<LifecycleStage>('Watch list');
  const [pillar, setPillar] = useState('لجستیک و زنجیره تامین');
  const [source, setSource] = useState('Capex');
  const [injectionType, setInjectionType] = useState('Cash');
  const [investmentAmount, setInvestmentAmount] = useState('0');
  const [estimatedValuation, setEstimatedValuation] = useState('0');
  const [registeredCapital, setRegisteredCapital] = useState('0');
  const [driveUrl, setDriveUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    setIsSubmitting(true);

    try {
      const newTeam: TeamRecord = {
        id: generateId('team'),
        name: name.trim(),
        stage,
        pillar: pillar.trim() || 'عمومی',
        source,
        injectionType,
        isStarred: false,
        logoUrl: '',
        driveUrl: driveUrl.trim(),
        investmentAmount: parseFloat(toEnglishDigits(investmentAmount)) || 0,
        estimatedValuation: parseFloat(toEnglishDigits(estimatedValuation)) || 0,
        registeredCapital: parseFloat(toEnglishDigits(registeredCapital)) || 0,
        revenueShare: '۰٪',
        gmv: 0,
        priorityOrder: 0,
        capTable: createDefaultCapTable(),
        contract: {
          contractUrl: '',
          summary: '',
          keyHighlights: [],
          basalamObligations: [],
          partnerObligations: [],
          kpis: [],
        },
      };
      await onCreateTeam(newTeam);
      setName('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'خطا در ثبت تیم جدید');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200/90 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-orange-50 border border-orange-200/80 flex items-center justify-center">
              <PlusCircle className="w-4 h-4 text-orange-600" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                ثبت استارتاپ / تیم جدید در پرتفوی
              </h2>
              <p className="text-[11px] text-slate-500">
                اطلاعات اولیه تیم در شیت و حافظه ابری ذخیره خواهد شد
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                نام تیم / استارتاپ *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثلاً سلام‌بار"
                className="w-full text-sm px-3.5 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                مرحله چرخه عمر
              </label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as LifecycleStage)}
                className="w-full text-xs font-semibold px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
              >
                {LIFECYCLE_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                پیلار (Pillar)
              </label>
              <input
                type="text"
                value={pillar}
                onChange={(e) => setPillar(e.target.value)}
                className="w-full text-xs px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                مدل سورس
              </label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full text-xs font-semibold px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
              >
                <option value="Capex">Capex</option>
                <option value="External-Venture">External-Venture</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                حالت تزریق (Injection)
              </label>
              <select
                value={injectionType}
                onChange={(e) => setInjectionType(e.target.value)}
                className="w-full text-xs font-semibold px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
              >
                <option value="Cash">Cash</option>
                <option value="non-Cash">non-Cash</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                سرمایه درخواستی/تزریق (م.ت)
              </label>
              <input
                type="text"
                dir="ltr"
                value={investmentAmount}
                onChange={(e) => setInvestmentAmount(e.target.value)}
                className="w-full font-mono-ltr text-left text-xs font-semibold px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                ارزش‌گذاری حدودی (م.ت)
              </label>
              <input
                type="text"
                dir="ltr"
                value={estimatedValuation}
                onChange={(e) => setEstimatedValuation(e.target.value)}
                className="w-full font-mono-ltr text-left text-xs font-semibold px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                سرمایه ثبتی (م.ت)
              </label>
              <input
                type="text"
                dir="ltr"
                value={registeredCapital}
                onChange={(e) => setRegisteredCapital(e.target.value)}
                className="w-full font-mono-ltr text-left text-xs font-semibold px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                لینک پوشه گوگل درایو
              </label>
              <input
                type="url"
                dir="ltr"
                value={driveUrl}
                onChange={(e) => setDriveUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="w-full font-mono-ltr text-left text-xs px-3 py-2.5 bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              ذخیره تیم در فضای ابری
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
