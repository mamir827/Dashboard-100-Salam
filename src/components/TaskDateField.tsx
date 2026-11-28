import { useRef } from 'react';
import { Calendar, X } from 'lucide-react';

export function getQuickJalaliDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

function isoDateToJalali(iso: string): string {
  if (!iso) return '';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

interface TaskDateFieldProps {
  label?: string;
  value: string;
  onChange: (nextVal: string) => void;
  placeholder?: string;
  showPresets?: boolean;
  presets?: Array<'today' | 'tomorrow' | 'nextWeek'>;
  compact?: boolean;
}

export function TaskDateField({
  label,
  value,
  onChange,
  placeholder = 'انتخاب تاریخ...',
  showPresets = true,
  presets = ['today', 'tomorrow', 'nextWeek'],
  compact = false,
}: TaskDateFieldProps) {
  const nativeDateRef = useRef<HTMLInputElement | null>(null);

  const openNativePicker = () => {
    const input = nativeDateRef.current;
    if (!input) return;
    if (typeof input.showPicker === 'function') {
      try {
        input.showPicker();
        return;
      } catch {
        // Fallback below
      }
    }
    input.focus();
    input.click();
  };

  return (
    <div className="space-y-1">
      {(label || showPresets) && (
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label className="text-[11px] font-bold text-slate-600">{label}</label>
          ) : (
            <span />
          )}
          {showPresets && (
            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-orange-600">
              {presets.includes('today') && (
                <button
                  type="button"
                  onClick={() => onChange(getQuickJalaliDate(0))}
                  className="hover:underline cursor-pointer"
                >
                  امروز
                </button>
              )}
              {presets.includes('tomorrow') && (
                <button
                  type="button"
                  onClick={() => onChange(getQuickJalaliDate(1))}
                  className="hover:underline cursor-pointer"
                >
                  فردا
                </button>
              )}
              {presets.includes('nextWeek') && (
                <button
                  type="button"
                  onClick={() => onChange(getQuickJalaliDate(7))}
                  className="hover:underline cursor-pointer"
                >
                  هفته بعد
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="relative flex items-center">
        <button
          type="button"
          onClick={openNativePicker}
          title="انتخاب از تقویم"
          className="absolute right-2 p-1 text-slate-400 hover:text-orange-600 rounded-md cursor-pointer z-10"
        >
          <Calendar className="w-3.5 h-3.5" />
        </button>

        <input
          ref={nativeDateRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            if (e.target.value) {
              onChange(isoDateToJalali(e.target.value));
            }
          }}
          className="sr-only"
        />

        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full pr-8 ${value ? 'pl-7' : 'pl-2.5'} ${
            compact ? 'py-1.5 text-[11px]' : 'py-2 text-xs'
          } bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-orange-600 tabular-nums`}
        />

        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            title="حذف تاریخ"
            className="absolute left-2 p-0.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}
