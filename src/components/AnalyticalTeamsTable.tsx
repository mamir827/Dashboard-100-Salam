import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Star, Table2 } from 'lucide-react';
import { LIFECYCLE_STAGES, TeamRecord } from '../types/portfolio';
import {
  formatCurrencyMillion,
  formatNumber,
  getBasalamEquity,
} from '../utils/formatters';
import { TeamLogo } from './TeamLogo';

type SortField =
  | 'name'
  | 'stage'
  | 'pillar'
  | 'source'
  | 'injectionType'
  | 'basalamShare'
  | 'investmentAmount'
  | 'estimatedValuation'
  | 'registeredCapital'
  | 'revenueShare'
  | 'gmv';

type SortDirection = 'asc' | 'desc';

interface AnalyticalTeamsTableProps {
  teams: TeamRecord[];
  onOpenTeamProfile: (teamId: string) => void;
  onToggleStar: (team: TeamRecord) => void;
}

const STAGE_ORDER: Record<string, number> = Object.fromEntries(
  LIFECYCLE_STAGES.map((s) => [s.key, s.order])
);

export function AnalyticalTeamsTable({
  teams,
  onOpenTeamProfile,
  onToggleStar,
}: AnalyticalTeamsTableProps) {
  const [sortField, setSortField] = useState<SortField>('stage');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const sortedTeams = useMemo(() => {
    const copy = [...teams];
    const dir = sortDirection === 'asc' ? 1 : -1;

    copy.sort((a, b) => {
      switch (sortField) {
        case 'name':
          return a.name.localeCompare(b.name, 'fa') * dir;
        case 'stage':
          return ((STAGE_ORDER[a.stage] ?? 99) - (STAGE_ORDER[b.stage] ?? 99)) * dir;
        case 'pillar':
          return a.pillar.localeCompare(b.pillar, 'fa') * dir;
        case 'source':
          return a.source.localeCompare(b.source, 'en') * dir;
        case 'injectionType':
          return a.injectionType.localeCompare(b.injectionType, 'en') * dir;
        case 'basalamShare':
          return (getBasalamEquity(a.capTable) - getBasalamEquity(b.capTable)) * dir;
        case 'investmentAmount':
          return (a.investmentAmount - b.investmentAmount) * dir;
        case 'estimatedValuation':
          return (a.estimatedValuation - b.estimatedValuation) * dir;
        case 'registeredCapital':
          return (a.registeredCapital - b.registeredCapital) * dir;
        case 'revenueShare':
          return a.revenueShare.localeCompare(b.revenueShare, 'fa') * dir;
        case 'gmv':
          return (a.gmv - b.gmv) * dir;
        default:
          return 0;
      }
    });

    return copy;
  }, [teams, sortField, sortDirection]);

  const renderSortHeader = (field: SortField, label: string, alignLeft = false) => {
    const isActive = sortField === field;
    return (
      <th
        className={`py-3.5 px-3.5 whitespace-nowrap select-none ${
          alignLeft ? 'text-left' : 'text-right'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSort(field)}
          className={`inline-flex items-center gap-1 font-bold text-xs transition-colors cursor-pointer ${
            isActive ? 'text-orange-600' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span>{label}</span>
          {isActive ? (
            sortDirection === 'asc' ? (
              <ArrowUp className="w-3.5 h-3.5" />
            ) : (
              <ArrowDown className="w-3.5 h-3.5" />
            )
          ) : (
            <ArrowUpDown className="w-3 h-3 text-slate-400" />
          )}
        </button>
      </th>
    );
  };

  return (
    <div className="exec-card rounded-2xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200/90 flex flex-wrap items-center justify-between gap-3 bg-white">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center shrink-0">
            <Table2 className="w-4 h-4 text-slate-700" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              جدول تحلیلی کل تیم‌های پرتفوی
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              برای مرتب‌سازی صعودی یا نزولی، روی عنوان هر ستون کلیک کنید
            </p>
          </div>
        </div>
        <div className="text-xs font-medium text-slate-500 tabular-nums">
          نمایش <strong className="text-slate-900">{formatNumber(sortedTeams.length, 0)}</strong> تیم
        </div>
      </div>

      {sortedTeams.length === 0 ? (
        <div className="py-16 text-center text-sm text-slate-500">
          تیمی برای نمایش در جدول وجود ندارد.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200">
                <th className="py-3.5 px-3 text-center text-xs font-bold text-slate-600 w-10">
                  ستاره
                </th>
                {renderSortHeader('name', 'نام تیم')}
                {renderSortHeader('stage', 'مرحله چرخه عمر')}
                {renderSortHeader('pillar', 'پیلار')}
                {renderSortHeader('source', 'سورس')}
                {renderSortHeader('injectionType', 'تزریق')}
                {renderSortHeader('basalamShare', 'سهم باسلام', true)}
                {renderSortHeader('investmentAmount', 'مبلغ سرمایه‌گذاری', true)}
                {renderSortHeader('estimatedValuation', 'ارزش‌گذاری حدودی', true)}
                {renderSortHeader('registeredCapital', 'سرمایه ثبتی', true)}
                {renderSortHeader('revenueShare', 'تسهیم درآمد', true)}
                {renderSortHeader('gmv', 'GMV', true)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sortedTeams.map((team) => {
                const basalamEq = getBasalamEquity(team.capTable);
                return (
                  <tr
                    key={team.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => onToggleStar(team)}
                        className="p-1 text-slate-400 hover:text-amber-500 cursor-pointer rounded-md hover:bg-amber-50"
                        title={team.isStarred ? 'حذف از اولویت بالا' : 'افزودن به اولویت بالا'}
                      >
                        <Star
                          className={`w-4 h-4 ${
                            team.isStarred ? 'text-amber-500 fill-amber-500' : ''
                          }`}
                        />
                      </button>
                    </td>
                    <td className="py-3.5 px-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <TeamLogo logoUrl={team.logoUrl} name={team.name} size="sm" />
                        <button
                          type="button"
                          onClick={() => onOpenTeamProfile(team.id)}
                          className="font-bold text-slate-900 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          {team.name}
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-3.5 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {team.stage}
                    </td>
                    <td className="py-3.5 px-3.5 text-xs text-slate-600 whitespace-nowrap">
                      {team.pillar}
                    </td>
                    <td className="py-3.5 px-3.5 text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {team.source}
                    </td>
                    <td className="py-3.5 px-3.5 text-xs text-slate-600 whitespace-nowrap">
                      {team.injectionType}
                    </td>
                    <td className="py-3.5 px-3.5 text-left font-bold text-orange-600 tabular-nums whitespace-nowrap">
                      {formatNumber(basalamEq)}٪
                    </td>
                    <td className="py-3.5 px-3.5 text-left text-slate-900 font-semibold tabular-nums whitespace-nowrap">
                      {formatCurrencyMillion(team.investmentAmount)}
                    </td>
                    <td className="py-3.5 px-3.5 text-left text-slate-700 tabular-nums whitespace-nowrap">
                      {formatCurrencyMillion(team.estimatedValuation)}
                    </td>
                    <td className="py-3.5 px-3.5 text-left text-slate-700 tabular-nums whitespace-nowrap">
                      {formatCurrencyMillion(team.registeredCapital)}
                    </td>
                    <td className="py-3.5 px-3.5 text-left text-slate-700 tabular-nums whitespace-nowrap">
                      {team.revenueShare || '—'}
                    </td>
                    <td className="py-3.5 px-3.5 text-left text-slate-900 font-semibold tabular-nums whitespace-nowrap">
                      {formatCurrencyMillion(team.gmv)}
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
