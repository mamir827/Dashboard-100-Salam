import { Gem, Star } from 'lucide-react';
import { TeamRecord } from '../types/portfolio';
import {
  CAP_TABLE_PALETTE,
  formatCurrencyMillion,
  formatNumber,
} from '../utils/formatters';
import { TeamLogo } from './TeamLogo';

interface EquityMatrixViewProps {
  teams: TeamRecord[];
  onOpenTeamProfile: (teamId: string) => void;
  onToggleStar: (team: TeamRecord) => void;
}

export function EquityMatrixView({
  teams,
  onOpenTeamProfile,
  onToggleStar,
}: EquityMatrixViewProps) {
  return (
    <div className="exec-card rounded-2xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200/90 flex flex-wrap items-center justify-between gap-3 bg-white">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200/70 flex items-center justify-center shrink-0">
            <Gem className="w-4 h-4 text-orange-600" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              ماتریس جامع سهام و سرمایه‌گذاری تیم‌ها
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ترکیب سهامداری ۱۰۰٪ هر تیم به همراه سرمایه درخواستی/تزریق، ارزش‌گذاری حدودی و سرمایه ثبتی
            </p>
          </div>
        </div>
        <div className="text-xs font-medium text-slate-500 tabular-nums">
          نمایش <strong className="text-slate-900">{formatNumber(teams.length, 0)}</strong> تیم
        </div>
      </div>

      {teams.length === 0 ? (
        <div className="py-16 text-center text-sm text-slate-500">
          تیمی مطابق فیلترهای فعلی یافت نشد.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-3.5 px-4 w-12 text-center">اولویت</th>
                <th className="py-3.5 px-4 min-w-[190px]">نام تیم و مرحله</th>
                <th className="py-3.5 px-4 min-w-[130px]">پیلار</th>
                <th className="py-3.5 px-4 min-w-[130px]">مدل سورس</th>
                <th className="py-3.5 px-5 min-w-[440px]">
                  ساختار سهام ۱۰۰٪ و شاخص‌های سرمایه (میلیون تومان)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {teams.map((team) => {
                const totalEq = team.capTable.reduce((acc, c) => acc + c.percentage, 0) || 100;

                return (
                  <tr
                    key={team.id}
                    className="hover:bg-slate-50/60 transition-colors align-top"
                  >
                    <td className="py-5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => onToggleStar(team)}
                        className="p-1.5 text-slate-400 hover:text-amber-500 transition-colors cursor-pointer rounded-lg hover:bg-amber-50"
                        title={team.isStarred ? 'حذف از اولویت بالا' : 'افزودن به اولویت بالا'}
                      >
                        <Star
                          className={`w-4 h-4 ${
                            team.isStarred ? 'text-amber-500 fill-amber-500' : ''
                          }`}
                        />
                      </button>
                    </td>

                    <td className="py-5 px-4">
                      <div className="flex items-center gap-3">
                        <TeamLogo logoUrl={team.logoUrl} name={team.name} size="md" />
                        <div>
                          <button
                            type="button"
                            onClick={() => onOpenTeamProfile(team.id)}
                            className="text-sm font-extrabold text-slate-900 hover:text-orange-600 transition-colors text-right cursor-pointer"
                          >
                            {team.name}
                          </button>
                          <div className="text-xs font-medium text-slate-500 mt-0.5">
                            {team.stage}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-5 px-4 text-xs sm:text-sm text-slate-700 font-medium">
                      {team.pillar}
                    </td>

                    <td className="py-5 px-4 text-xs sm:text-sm text-slate-700">
                      <span className="font-semibold text-slate-900">{team.source}</span>
                      <span className="block text-xs text-slate-500 mt-0.5">
                        {team.injectionType}
                      </span>
                    </td>

                    <td className="py-5 px-5">
                      <div className="space-y-2.5">
                        {/* 100% Horizontal Stacked Equity Line */}
                        <div
                          className="w-full h-8 rounded-xl overflow-hidden flex border border-slate-200/90 bg-slate-100 shadow-2xs"
                          role="img"
                          aria-label={`ترکیب سهام ${team.name}`}
                        >
                          {team.capTable.map((col, idx) => {
                            const widthPct = Math.max(0, (col.percentage / totalEq) * 100);
                            if (widthPct <= 0) return null;
                            const bgColor =
                              col.color || CAP_TABLE_PALETTE[idx % CAP_TABLE_PALETTE.length];
                            return (
                              <div
                                key={col.id}
                                style={{ width: `${widthPct}%`, backgroundColor: bgColor }}
                                title={`${col.label}: ${formatNumber(col.percentage)}٪`}
                                className="h-full flex items-center justify-center text-[11px] font-bold text-white px-1.5 truncate tabular-nums border-l border-white/25 first:border-l-0 transition-all"
                              >
                                {widthPct >= 10 ? `${formatNumber(col.percentage)}٪` : ''}
                              </div>
                            );
                          })}
                        </div>

                        {/* Clean inline legend */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          {team.capTable.map((col, idx) => (
                            <span
                              key={col.id}
                              className="inline-flex items-center gap-1.5 tabular-nums"
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor:
                                    col.color || CAP_TABLE_PALETTE[idx % CAP_TABLE_PALETTE.length],
                                }}
                              />
                              <span>{col.label}:</span>
                              <strong className="text-slate-900">
                                {formatNumber(col.percentage)}٪
                              </strong>
                            </span>
                          ))}
                        </div>

                        {/* Hairline-divided financial summary beneath equity bar */}
                        <div className="pt-2.5 mt-2 border-t border-slate-100 grid grid-cols-3 divide-x divide-x-reverse divide-slate-200/80 text-xs">
                          <div className="pl-3">
                            <span className="text-[11px] text-slate-500 block">
                              سرمایه درخواستی / تزریق
                            </span>
                            <span className="font-bold text-slate-900 tabular-nums mt-0.5 block">
                              {formatCurrencyMillion(team.investmentAmount)}{' '}
                              <span className="text-[11px] font-normal text-slate-400">م.ت</span>
                            </span>
                          </div>
                          <div className="px-3">
                            <span className="text-[11px] text-slate-500 block">
                              ارزش‌گذاری حدودی
                            </span>
                            <span className="font-bold text-slate-900 tabular-nums mt-0.5 block">
                              {formatCurrencyMillion(team.estimatedValuation)}{' '}
                              <span className="text-[11px] font-normal text-slate-400">م.ت</span>
                            </span>
                          </div>
                          <div className="pr-3">
                            <span className="text-[11px] text-slate-500 block">سرمایه ثبتی</span>
                            <span className="font-bold text-slate-900 tabular-nums mt-0.5 block">
                              {formatCurrencyMillion(team.registeredCapital)}{' '}
                              <span className="text-[11px] font-normal text-slate-400">م.ت</span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
