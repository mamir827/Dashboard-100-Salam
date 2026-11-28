import {
  MomentRecord,
  PnlPeriodRecord,
  TeamRecord,
  WeeklyDynamicSlide,
  WeeklySlideLayoutVariant,
} from '../types/portfolio';
import { doesMomentBelongToTeam, formatCurrencyMillion } from '../utils/formatters';
import { getTeamNonCashSummary, getTeamRunwayInfo } from '../utils/portfolioMetrics';

export interface TeamLatestPnlSummary {
  hasPnl: boolean;
  periodLabel: string;
  revenueLabel: string;
  revenueValue: number;
  profitLabel: string;
  profitValue: number;
  unitLabel: string;
}

export function getTeamLatestPnlSummary(team: TeamRecord): TeamLatestPnlSummary {
  const records = team.pnlRecords ?? [];
  const unitLabel = team.pnlConfig?.unitLabel?.trim() || 'م.ت';

  if (records.length === 0) {
    if (team.gmv > 0) {
      return {
        hasPnl: false,
        periodLabel: 'آخرین GMV ثبت‌شده',
        revenueLabel: 'GMV',
        revenueValue: team.gmv,
        profitLabel: 'سود/زیان P&L',
        profitValue: 0,
        unitLabel: 'م.ت',
      };
    }
    return {
      hasPnl: false,
      periodLabel: '',
      revenueLabel: 'درآمد P&L',
      revenueValue: 0,
      profitLabel: 'سود/زیان',
      profitValue: 0,
      unitLabel,
    };
  }

  // Pick the most recent P&L record (records are usually chronological; prefer latest by endDate or last entry)
  const latest: PnlPeriodRecord = records[records.length - 1];
  const primaryRev =
    latest.totalRevenueShare !== 0
      ? latest.totalRevenueShare
      : latest.nmv !== 0
      ? latest.nmv
      : latest.gmv;
  const revLabel =
    latest.totalRevenueShare !== 0
      ? 'درآمد'
      : latest.nmv !== 0
      ? 'NMV'
      : 'GMV';

  const netProfit = latest.ebitda !== 0 ? latest.ebitda : latest.pc3;
  const profLabel = latest.ebitda !== 0 ? 'سود/زیان (EBITDA)' : 'سود عملیاتی (PC3)';

  return {
    hasPnl: true,
    periodLabel: latest.period || 'آخرین دوره',
    revenueLabel: revLabel,
    revenueValue: primaryRev,
    profitLabel: profLabel,
    profitValue: netProfit,
    unitLabel,
  };
}

export function buildTeamHistoricalContext(
  team: TeamRecord,
  allMoments: MomentRecord[]
): Record<string, unknown> {
  const teamMoments = allMoments
    .filter((m) => doesMomentBelongToTeam(m, team))
    .slice(0, 8)
    .map((m) => ({
      date: m.jalaliDate || m.date,
      type: m.type,
      author: m.author,
      summary: m.summary.slice(0, 500),
      nextSteps: (m.nextSteps || '').slice(0, 300),
    }));

  const runway = getTeamRunwayInfo(team);
  const nonCash = getTeamNonCashSummary(team);

  const pnlHistory = (team.pnlRecords ?? []).slice(-6).map((r) => ({
    period: r.period,
    granularity: r.granularity,
    gmv: r.gmv,
    orders: r.orders,
    nmv: r.nmv,
    revenue: r.totalRevenueShare,
    pc3: r.pc3,
    ebitda: r.ebitda,
    notes: r.notes || '',
  }));

  const tasks = team.tasks ?? [];
  const openTasks = tasks
    .filter((t) => t.status !== 'DONE')
    .slice(0, 10)
    .map((t) => ({
      title: t.title,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate || '',
      section: t.targetSection,
    }));

  const kpis = (team.contract?.kpis ?? []).slice(0, 8).map((k) => ({
    title: k.title,
    target: k.target,
    achieved: k.achieved,
    unit: k.unit,
    progressPct: k.target > 0 ? Math.round((k.achieved / k.target) * 100) : 0,
    basalamDeliveredStatus: k.basalamDeliveredStatus,
  }));

  const basalamShare = (team.capTable ?? [])
    .filter((c) => /باسلام|basalam/i.test(c.label))
    .reduce((sum, c) => sum + (Number(c.percentage) || 0), 0);

  return {
    name: team.name,
    stage: team.stage,
    pillar: team.pillar,
    source: team.source,
    injectionType: team.injectionType,
    financialsMillionTomans: {
      estimatedValuation: team.estimatedValuation,
      investmentAmount: team.investmentAmount,
      latestGmv: team.gmv,
      revenueShare: team.revenueShare,
      basalamOwnershipPct: basalamShare,
      cashBalance: team.financialTelemetry?.cashBalance ?? null,
      monthlyBurnRate: team.financialTelemetry?.monthlyBurnRate ?? null,
      momGrowthPct: team.financialTelemetry?.momGrowthPct ?? null,
      runwayMonths: runway.runwayMonths,
      runwayLabel: runway.label,
      nonCashAllocated: nonCash.allocatedTotal,
      nonCashConsumed: nonCash.consumedTotal,
    },
    pnlUnitLabel: team.pnlConfig?.unitLabel || 'میلیون تومان',
    pnlRecentPeriods: pnlHistory,
    currentStatusNote: team.statusNote
      ? {
          currentStatus: team.statusNote.currentStatus,
          teamAction: team.statusNote.teamAction,
          followUpAction: team.statusNote.followUpAction,
        }
      : null,
    contractKpis: kpis,
    openTasksCount: tasks.filter((t) => t.status !== 'DONE').length,
    doneTasksCount: tasks.filter((t) => t.status === 'DONE').length,
    openTasksSample: openTasks,
    recentMeetings: teamMoments,
    investmentMemoSummary: team.investmentMemo
      ? {
          oneLiner: team.investmentMemo.oneLiner,
          executiveVerdict: team.investmentMemo.executiveVerdict,
          theAsk: team.investmentMemo.theAsk,
        }
      : null,
  };
}

export async function generateWeeklyDynamicSlide(params: {
  weeklyBriefText: string;
  preferredLayoutVariant?: WeeklySlideLayoutVariant;
  meetingTitle: string;
  meetingDate: string;
  team: TeamRecord;
  allMoments: MomentRecord[];
}): Promise<WeeklyDynamicSlide> {
  const teamContext = buildTeamHistoricalContext(params.team, params.allMoments);

  const response = await fetch('/api/generate-weekly-slide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      weeklyBriefText: params.weeklyBriefText,
      preferredLayoutVariant: params.preferredLayoutVariant,
      meetingTitle: params.meetingTitle,
      meetingDate: params.meetingDate,
      teamContext,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    slide?: WeeklyDynamicSlide;
    error?: string;
  };

  if (!response.ok || !data.slide) {
    throw new Error(data.error || 'خطا در تولید تک‌اسلاید هوشمند با هوش مصنوعی');
  }

  return data.slide;
}

export function formatSignedPnlValue(val: number): string {
  if (!Number.isFinite(val) || val === 0) return '۰';
  const absFormatted = formatCurrencyMillion(Math.abs(val));
  return val > 0 ? `+${absFormatted}` : `−${absFormatted}`;
}
