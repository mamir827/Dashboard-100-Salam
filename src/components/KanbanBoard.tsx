import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Plus,
  Star,
} from 'lucide-react';
import {
  KanbanBasis,
  LIFECYCLE_STAGES,
  TeamRecord,
} from '../types/portfolio';
import {
  formatCurrencyMillion,
  formatNumber,
  getBasalamEquity,
} from '../utils/formatters';
import { TeamLogo } from './TeamLogo';

interface KanbanBoardProps {
  teams: TeamRecord[];
  customColumnsByBasis: Record<KanbanBasis, string[]>;
  onAddColumn: (basis: KanbanBasis, columnName: string) => void;
  onMoveTeam: (
    team: TeamRecord,
    basis: KanbanBasis,
    targetColumn: string,
    newPriorityOrder: number,
    orderedTeamIdsInColumn: string[]
  ) => void;
  onReorderTeam: (
    team: TeamRecord,
    basis: KanbanBasis,
    columnKey: string,
    direction: 'up' | 'down'
  ) => void;
  onToggleStar: (team: TeamRecord) => void;
  onOpenTeamProfile: (teamId: string) => void;
}

export function KanbanBoard({
  teams,
  customColumnsByBasis,
  onAddColumn,
  onMoveTeam,
  onReorderTeam,
  onToggleStar,
  onOpenTeamProfile,
}: KanbanBoardProps) {
  const [basis, setBasis] = useState<KanbanBasis>('stage');
  const [draggedTeamId, setDraggedTeamId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [newColumnName, setNewColumnName] = useState('');
  const [showAddCol, setShowAddCol] = useState(false);

  const getTeamColumnKey = (team: TeamRecord): string => {
    if (basis === 'stage') return team.stage;
    if (basis === 'pillar') return team.pillar || 'عمومی';
    return team.source || 'Capex';
  };

  const computedColumns = (() => {
    const baseCols: string[] =
      basis === 'stage'
        ? LIFECYCLE_STAGES.map((s) => s.key)
        : basis === 'source'
        ? ['Capex', 'External-Venture']
        : [];

    const existingFromTeams = teams.map((t) => getTeamColumnKey(t));
    const customCols = customColumnsByBasis[basis] ?? [];
    const merged = [...baseCols];

    [...existingFromTeams, ...customCols].forEach((col) => {
      if (col && !merged.includes(col)) {
        merged.push(col);
      }
    });

    if (merged.length === 0) {
      merged.push('عمومی');
    }
    return merged;
  })();

  const handleCreateColumn = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColumnName.trim();
    if (!trimmed) return;
    onAddColumn(basis, trimmed);
    setNewColumnName('');
    setShowAddCol(false);
  };

  const handleDropOnColumn = (targetCol: string) => {
    setDragOverCol(null);
    if (!draggedTeamId) return;
    const draggedTeam = teams.find((t) => t.id === draggedTeamId);
    setDraggedTeamId(null);
    if (!draggedTeam) return;

    const currentCol = getTeamColumnKey(draggedTeam);
    if (currentCol === targetCol) return;

    const colTeams = teams
      .filter((t) => getTeamColumnKey(t) === targetCol)
      .sort((a, b) => a.priorityOrder - b.priorityOrder);

    const newOrder = colTeams.length > 0 ? colTeams[colTeams.length - 1].priorityOrder + 1 : 0;
    const orderedIds = [...colTeams.map((t) => t.id), draggedTeam.id];

    onMoveTeam(draggedTeam, basis, targetCol, newOrder, orderedIds);
  };

  const getStageLabel = (colKey: string) => {
    if (basis !== 'stage') return colKey;
    const found = LIFECYCLE_STAGES.find((s) => s.key === colKey);
    return found ? found.label : colKey;
  };

  const getStagePersianSub = (colKey: string) => {
    if (basis !== 'stage') return null;
    const found = LIFECYCLE_STAGES.find((s) => s.key === colKey);
    return found ? found.persianTitle : null;
  };

  return (
    <div className="space-y-4">
      {/* Kanban Toolbar */}
      <div className="exec-card rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-slate-600">مبنای دسته‌بندی ستون‌ها:</span>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setBasis('stage')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                basis === 'stage'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              مراحل ۵گانه (Stage)
            </button>
            <button
              type="button"
              onClick={() => setBasis('pillar')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                basis === 'pillar'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              پیلارها (Pillar)
            </button>
            <button
              type="button"
              onClick={() => setBasis('source')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                basis === 'source'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              مدل سورس (Capex / EV)
            </button>
          </div>
        </div>

        <div>
          {showAddCol ? (
            <form onSubmit={handleCreateColumn} className="flex items-center gap-2">
              <input
                type="text"
                value={newColumnName}
                onChange={(e) => setNewColumnName(e.target.value)}
                placeholder="نام ستون جدید..."
                autoFocus
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-orange-600 focus:bg-white"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                افزودن
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddCol(false);
                  setNewColumnName('');
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                لغو
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddCol(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/70 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-orange-600" />
              افزودن ستون جدید
            </button>
          )}
        </div>
      </div>

      {/* Kanban Columns */}
      <div className="flex gap-4 overflow-x-auto pb-4 items-start">
        {computedColumns.map((colKey) => {
          const colTeams = teams
            .filter((t) => getTeamColumnKey(t) === colKey)
            .sort((a, b) => a.priorityOrder - b.priorityOrder);

          const colCapital = colTeams.reduce((sum, t) => sum + t.investmentAmount, 0);
          const persianSub = getStagePersianSub(colKey);
          const isOver = dragOverCol === colKey;

          return (
            <div
              key={colKey}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverCol !== colKey) setDragOverCol(colKey);
              }}
              onDragLeave={() => {
                if (dragOverCol === colKey) setDragOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnColumn(colKey);
              }}
              className={`min-w-[298px] w-[308px] shrink-0 rounded-2xl border transition-all p-3.5 ${
                isOver
                  ? 'bg-orange-50/80 border-orange-400 ring-2 ring-orange-500/15'
                  : 'bg-slate-200/45 border-slate-200/90'
              }`}
            >
              {/* Column Header */}
              <div className="pb-3 mb-3 border-b border-slate-200/90">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-slate-900 truncate">
                    {getStageLabel(colKey)}
                  </h4>
                  <span className="text-xs font-bold text-slate-700 bg-white border border-slate-200/90 px-2 py-0.5 rounded-lg tabular-nums shrink-0">
                    {formatNumber(colTeams.length, 0)} تیم
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>{persianSub ?? 'دسته‌بندی فعال'}</span>
                  <span>{formatCurrencyMillion(colCapital)} م.ت</span>
                </div>
              </div>

              {/* Cards */}
              <div className="space-y-2.5 min-h-[120px]">
                {colTeams.length === 0 ? (
                  <div className="border border-dashed border-slate-300/90 rounded-xl py-10 px-3 text-center text-xs text-slate-400 bg-white/40">
                    کارت تیم را به این ستون بکشید
                  </div>
                ) : (
                  colTeams.map((team, idx) => {
                    const basalamEq = getBasalamEquity(team.capTable);
                    return (
                      <div
                        key={team.id}
                        draggable
                        onDragStart={() => setDraggedTeamId(team.id)}
                        onDragEnd={() => {
                          setDraggedTeamId(null);
                          setDragOverCol(null);
                        }}
                        className={`bg-white border border-slate-200/90 rounded-xl p-3.5 transition-all hover:border-orange-300 hover:shadow-sm ${
                          draggedTeamId === team.id ? 'opacity-40 scale-[0.98]' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <GripVertical
                              className="w-4 h-4 text-slate-300 hover:text-slate-500 shrink-0 cursor-grab"
                              aria-hidden="true"
                            />
                            <TeamLogo logoUrl={team.logoUrl} name={team.name} size="sm" />
                            <button
                              type="button"
                              onClick={() => onOpenTeamProfile(team.id)}
                              className="text-sm font-bold text-slate-900 hover:text-orange-600 transition-colors truncate text-right cursor-pointer"
                            >
                              {team.name}
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onToggleStar(team)}
                            title={team.isStarred ? 'حذف از اولویت بالا' : 'افزودن به اولویت بالا'}
                            className="p-1 text-slate-400 hover:text-amber-500 transition-colors shrink-0 cursor-pointer"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                team.isStarred ? 'text-amber-500 fill-amber-500' : ''
                              }`}
                            />
                          </button>
                        </div>

                        {/* Unboxed quiet metadata */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500">
                          <span>{team.pillar}</span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span>{team.source}</span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span>{team.injectionType}</span>
                        </div>

                        {/* Financial summary & priority reorder */}
                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                          <div className="text-xs text-slate-600 tabular-nums">
                            <span>سرمایه: </span>
                            <strong className="text-slate-900">
                              {formatCurrencyMillion(team.investmentAmount)}
                            </strong>
                            <span className="text-[11px] text-slate-400"> م.ت</span>
                            <span className="mx-1.5 text-slate-200">|</span>
                            <span>باسلام: </span>
                            <strong className="text-orange-600">
                              {formatNumber(basalamEq)}٪
                            </strong>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onReorderTeam(team, basis, colKey, 'up')}
                              title="افزایش اولویت"
                              className="p-1 text-slate-400 hover:text-slate-900 disabled:opacity-25 rounded-md hover:bg-slate-100 cursor-pointer disabled:cursor-default"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === colTeams.length - 1}
                              onClick={() => onReorderTeam(team, basis, colKey, 'down')}
                              title="کاهش اولویت"
                              className="p-1 text-slate-400 hover:text-slate-900 disabled:opacity-25 rounded-md hover:bg-slate-100 cursor-pointer disabled:cursor-default"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
