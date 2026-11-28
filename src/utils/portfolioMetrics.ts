import { NonCashServiceItem, TeamRecord } from '../types/portfolio';

export type RunwayHealthStatus = 'critical' | 'warning' | 'healthy' | 'missing';

export interface TeamRunwayInfo {
  status: RunwayHealthStatus;
  cashBalance: number;
  monthlyBurnRate: number;
  runwayMonths: number | null; // Infinity means profitable / zero burn with positive cash
  label: string;
}

export interface TeamNonCashSummary {
  items: NonCashServiceItem[];
  contractNonCashTotal: number;
  allocatedTotal: number;
  consumedTotal: number;
  unallocatedAmount: number;
  utilizationPct: number;
}

export function getBasalamOwnershipPct(team: TeamRecord): number {
  const col = team.capTable.find(
    (c) =>
      c.id === 'basalam' ||
      c.label.includes('باسلام') ||
      c.label.toLowerCase().includes('basalam')
  );
  return col ? Math.max(0, Number(col.percentage) || 0) : 0;
}

export function getBasalamEquityValue(team: TeamRecord): number {
  const pct = getBasalamOwnershipPct(team);
  return (Number(team.estimatedValuation) || 0) * (pct / 100);
}

export function getTeamNonCashSummary(team: TeamRecord): TeamNonCashSummary {
  const items = Array.isArray(team.nonCashBreakdown) ? team.nonCashBreakdown : [];
  const allocatedTotal = items.reduce(
    (sum, item) => sum + (Number(item.allocatedAmount) || 0),
    0
  );
  const consumedTotal = items.reduce(
    (sum, item) => sum + (Number(item.consumedAmount) || 0),
    0
  );

  const explicitNonCashTotal = Number(team.financialTelemetry?.nonCashTotal) || 0;
  const isNonCashModel = team.injectionType.toLowerCase().includes('non');
  const contractNonCashTotal =
    explicitNonCashTotal > 0
      ? explicitNonCashTotal
      : allocatedTotal > 0
      ? allocatedTotal
      : isNonCashModel
      ? Number(team.investmentAmount) || 0
      : 0;

  const unallocatedAmount = Math.max(0, contractNonCashTotal - allocatedTotal);
  const denom = contractNonCashTotal > 0 ? contractNonCashTotal : allocatedTotal;
  const utilizationPct =
    denom > 0 ? Math.min(100, Math.round((consumedTotal / denom) * 100)) : 0;

  return {
    items,
    contractNonCashTotal,
    allocatedTotal,
    consumedTotal,
    unallocatedAmount,
    utilizationPct,
  };
}

export function getTeamCapitalSplit(team: TeamRecord): {
  cashInjected: number;
  nonCashInjected: number;
  totalInjected: number;
} {
  const nonCash = getTeamNonCashSummary(team).contractNonCashTotal;
  const explicitCash = team.financialTelemetry?.cashInjected;
  const hasExplicitCash = explicitCash !== undefined && Number.isFinite(Number(explicitCash));
  const baseInvestment = Number(team.investmentAmount) || 0;

  const cashInjected = hasExplicitCash
    ? Math.max(0, Number(explicitCash))
    : Math.max(0, baseInvestment - nonCash);

  const totalInjected = Math.max(baseInvestment, cashInjected + nonCash);
  return {
    cashInjected,
    nonCashInjected: nonCash,
    totalInjected,
  };
}

export function getTeamRunwayInfo(team: TeamRecord): TeamRunwayInfo {
  const tel = team.financialTelemetry;
  if (!tel) {
    return {
      status: 'missing',
      cashBalance: 0,
      monthlyBurnRate: 0,
      runwayMonths: null,
      label: 'داده ثبت نشده',
    };
  }

  const cash = Number(tel.cashBalance) || 0;
  const burn = Number(tel.monthlyBurnRate) || 0;

  const hasUpdated = Boolean(tel.updatedAt) || cash > 0 || burn > 0;
  if (!hasUpdated) {
    return {
      status: 'missing',
      cashBalance: 0,
      monthlyBurnRate: 0,
      runwayMonths: null,
      label: 'داده ثبت نشده',
    };
  }

  if (burn <= 0) {
    return {
      status: 'healthy',
      cashBalance: cash,
      monthlyBurnRate: burn,
      runwayMonths: Infinity,
      label: 'بدون سوخت (سربه‌سر / سودده)',
    };
  }

  const months = cash / burn;
  if (months < 6) {
    return {
      status: 'critical',
      cashBalance: cash,
      monthlyBurnRate: burn,
      runwayMonths: months,
      label: `${months.toFixed(1)} ماه (هشدار فوری)`,
    };
  }
  if (months < 12) {
    return {
      status: 'warning',
      cashBalance: cash,
      monthlyBurnRate: burn,
      runwayMonths: months,
      label: `${months.toFixed(1)} ماه (احتیاط)`,
    };
  }
  return {
    status: 'healthy',
    cashBalance: cash,
    monthlyBurnRate: burn,
    runwayMonths: months,
    label: `${months.toFixed(1)} ماه (ایمن)`,
  };
}

export function getTeamMomGrowthInfo(team: TeamRecord): {
  value: number | null;
  source: 'manual' | 'pnl' | 'none';
} {
  const tel = team.financialTelemetry;
  if (tel && (Boolean(tel.updatedAt) || (Number(tel.momGrowthPct) || 0) !== 0)) {
    return {
      value: Number(tel.momGrowthPct) || 0,
      source: 'manual',
    };
  }

  const pnl = team.pnlRecords ?? [];
  if (pnl.length >= 2) {
    const prev = Number(pnl[pnl.length - 2]?.gmv) || 0;
    const curr = Number(pnl[pnl.length - 1]?.gmv) || 0;
    if (prev > 0) {
      return {
        value: Number((((curr - prev) / prev) * 100).toFixed(1)),
        source: 'pnl',
      };
    }
  }

  return { value: null, source: 'none' };
}

export function formatBillionOrMillion(millionTomans: number): string {
  const abs = Math.abs(millionTomans);
  if (abs >= 1000) {
    const b = millionTomans / 1000;
    return `${b.toLocaleString('fa-IR', { maximumFractionDigits: 2 })} میلیارد تومان`;
  }
  return `${millionTomans.toLocaleString('fa-IR', { maximumFractionDigits: 1 })} میلیون تومان`;
}
