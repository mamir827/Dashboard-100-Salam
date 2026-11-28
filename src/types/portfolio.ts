export type LifecycleStage =
  | 'Watch list'
  | 'Negotiate'
  | 'Contract'
  | 'Portfolio'
  | 'Exit';

export const LIFECYCLE_STAGES: ReadonlyArray<{
  key: LifecycleStage;
  order: number;
  label: string;
  persianTitle: string;
}> = [
  { key: 'Watch list', order: 1, label: '۱- Watch list', persianTitle: 'رصد و پایش' },
  { key: 'Negotiate', order: 2, label: '۲- Negotiate', persianTitle: 'مذاکره' },
  { key: 'Contract', order: 3, label: '۳- Contract', persianTitle: 'عقد قرارداد' },
  { key: 'Portfolio', order: 4, label: '۴- Portfolio', persianTitle: 'پرتفوی فعال' },
  { key: 'Exit', order: 5, label: '۵- Exit', persianTitle: 'خروج' },
];

export type KanbanBasis = 'stage' | 'pillar' | 'source';

export type BasalamDeliveredStatus = 'UNPAID' | 'PARTIAL' | 'PAID';

export type ObligationStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE';

export interface ShareholderEntry {
  id: string;
  name: string;
  percentage: number;
}

export interface CapTableColumn {
  id: string;
  label: string;
  color: string;
  percentage: number;
  shareholders: ShareholderEntry[];
}

export interface ObligationItem {
  id: string;
  text: string;
  status: ObligationStatus;
}

export interface KpiItem {
  id: string;
  title: string;
  unit: string;
  target: number;
  achieved: number;
  tranche: string;
  basalamDeliverable: string;
  basalamDeliveredStatus: BasalamDeliveredStatus;
}

export interface ContractAnalysis {
  contractUrl: string;
  summary: string;
  keyHighlights: string[];
  basalamObligations: ObligationItem[];
  partnerObligations: ObligationItem[];
  kpis: KpiItem[];
  lastAnalyzedAt?: string;
}

export type PnlGranularity = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export interface PnlPeriodRecord {
  id: string;
  period: string;
  granularity: PnlGranularity;
  startDate?: string;
  endDate?: string;
  gmv: number;
  orders: number;
  aov: number;
  nmv: number;
  totalRevenueShare: number;
  pc1: number;
  pc2: number;
  pc3: number;
  ebitda: number;
  source?: 'manual' | 'sheet';
  notes?: string;
}

export interface PnlSheetConfig {
  mode: 'manual' | 'sheet' | 'hybrid';
  sheetUrl: string;
  sheetName?: string;
  unitLabel?: string;
  lastSyncedAt?: string;
}

export interface TeamStatusNote {
  currentStatus: string;
  teamAction: string;
  followUpAction: string;
  updatedAt?: string;
  analyzedMomentsCount?: number;
}

export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE';
export type TaskPriority = 'HIGH' | 'MEDIUM' | 'LOW';
export type TaskTargetNoteSection = 'followUpAction' | 'teamAction';

export interface TaskReportEntry {
  id: string;
  author: string;
  date: string;
  text: string;
  createdAt?: string;
}

export interface TeamTaskItem {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  startDate?: string;
  dueDate?: string;
  assignees?: string[];
  reports?: TaskReportEntry[];
  targetSection: TaskTargetNoteSection;
  linkedMomentId?: string;
  linkedEntityKey?: string;
  sourceMomentId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type NonCashServiceCategory =
  | 'تبلیغات و بازاریابی'
  | 'زیرساخت فنی و سرور'
  | 'فضای کار اشتراکی'
  | 'لجستیک و عملیات'
  | 'منابع انسانی و منتورینگ'
  | 'حقوقی، مالی و برندینگ'
  | 'سایر خدمات';

export const NON_CASH_CATEGORIES: ReadonlyArray<NonCashServiceCategory> = [
  'تبلیغات و بازاریابی',
  'زیرساخت فنی و سرور',
  'فضای کار اشتراکی',
  'لجستیک و عملیات',
  'منابع انسانی و منتورینگ',
  'حقوقی، مالی و برندینگ',
  'سایر خدمات',
];

export interface NonCashServiceItem {
  id: string;
  category: string;
  title: string;
  allocatedAmount: number; // میلیون تومان
  consumedAmount: number; // میلیون تومان
  notes?: string;
}

export interface TeamFinancialTelemetry {
  cashBalance: number; // موجودی نقد فعلی (میلیون تومان)
  monthlyBurnRate: number; // نرخ سوخت ماهانه / Burn Rate (میلیون تومان در ماه)
  momGrowthPct: number; // نرخ رشد ماهانه (٪)
  cashInjected?: number; // سرمایه نقدی تزریق‌شده (میلیون تومان)
  nonCashTotal?: number; // سقف کل تعهد غیرنقدی قرارداد (میلیون تومان)
  updatedAt?: string;
}

export type CommitteeSeatId =
  | 'thiel_jobs'
  | 'musk_bezos'
  | 'porter_andreessen'
  | 'buffett'
  | 'dalio';

export type CommitteeVerdict =
  | 'STRONG_YES'
  | 'CONDITIONAL'
  | 'CAUTIOUS'
  | 'PASS';

export interface InvestmentCommitteeMemberReview {
  id: CommitteeSeatId;
  seatTitle: string;
  lensTitle: string;
  verdict: CommitteeVerdict;
  analysis: string;
  toughQuestions: string[];
  keyCondition: string;
}

export interface InvestmentMemoData {
  dealThesisInput: string;
  dealStructureSummary: string;
  executiveVerdict: string;
  // Section 1: هویت، مساله و ادعای انحصاری (پیتر تیل و استیو جابز)
  oneLiner: string;
  corePainAndCurrentSolution: string;
  tenXAdvantage: string;
  focusAndExclusions: string;
  // Section 2: عملیات، زیرساخت و تکنولوژی (ایلان ماسک و جف بزوس)
  techAndOpsArchitecture: string;
  scalabilityBottleneck: string;
  growthFlywheel: string;
  // Section 3: بازار و زمین بازی رقابتی (مایکل پورتر و مارک اندریسن)
  realMarketSize: string;
  competitorsAndSubstitutes: string;
  supplierAndCustomerPower: string;
  // Section 4: موتور مالی و اقتصاد واحد (وارن بافت)
  revenueModel: string;
  currentTraction: string;
  unitEconomics: string;
  liquidityAndRunway: string;
  // Section 5: تیم، سهامداری و ریسک‌های کلان (ری دالیو)
  teamAndTrackRecord: string;
  capTableSummary: string;
  macroAndRegulatoryRisks: string;
  theAsk: string;
  committeeReviews: InvestmentCommitteeMemberReview[];
  dataGaps: string[];
  generatedAt?: string;
  updatedAt?: string;
  basedOnMomentsCount?: number;
}

export interface TeamRecord {
  id: string;
  name: string;
  stage: LifecycleStage;
  pillar: string;
  source: string; // e.g., 'Capex' | 'External-Venture'
  injectionType: string; // e.g., 'Cash' | 'non-Cash'
  isStarred: boolean;
  logoUrl: string;
  driveUrl: string;
  estimatedValuation: number; // میلیون تومان
  registeredCapital: number; // میلیون تومان
  investmentAmount: number; // میلیون تومان
  revenueShare: string;
  gmv: number; // میلیون تومان
  priorityOrder: number;
  capTable: CapTableColumn[];
  contract: ContractAnalysis;
  pnlRecords?: PnlPeriodRecord[];
  pnlConfig?: PnlSheetConfig;
  statusNote?: TeamStatusNote;
  tasks?: TeamTaskItem[];
  nonCashBreakdown?: NonCashServiceItem[];
  financialTelemetry?: TeamFinancialTelemetry;
  investmentMemo?: InvestmentMemoData;
  description?: string;
  teamOwner?: string;
  gpOwner?: string;
  founder?: string;
  boardMembers?: string;
  sheetStatus?: string;
  rawRow?: Record<string, unknown>;
}

export interface MomentRecord {
  id: string;
  teamId: string;
  teamName: string;
  date: string;
  jalaliDate?: string;
  gregorianDate?: string;
  type: string;
  author: string;
  counterparty?: string;
  summary: string;
  nextSteps?: string;
}

export type MacroTabView =
  | 'portfolio'
  | 'teams'
  | 'overview'
  | 'tasks'
  | 'meetings'
  | 'weekly';

export type WeeklySlideLayoutVariant =
  | 'growth_spotlight'
  | 'risk_turnaround'
  | 'decision_brief'
  | 'execution_sprint'
  | 'executive_pulse';

export type WeeklySlideTone = 'positive' | 'neutral' | 'warning' | 'critical';

export interface WeeklySlideMetric {
  label: string;
  value: string;
  delta?: string;
  note?: string;
  tone?: WeeklySlideTone;
}

export interface WeeklySlideChartPoint {
  label: string;
  primaryValue: number;
  secondaryValue?: number;
}

export interface WeeklySlideBlock {
  title: string;
  detail: string;
  tag?: string;
  progressPct?: number;
}

export interface WeeklyDynamicSlide {
  layoutVariant: WeeklySlideLayoutVariant;
  layoutReason: string;
  tone: WeeklySlideTone;
  statusLabel: string;
  headline: string;
  subheadline: string;
  heroStat: WeeklySlideMetric;
  metrics: WeeklySlideMetric[];
  historyComparisonTitle: string;
  historyComparisonBody: string;
  primarySectionTitle: string;
  primaryItems: WeeklySlideBlock[];
  secondarySectionTitle: string;
  secondaryItems: WeeklySlideBlock[];
  decisionTitle: string;
  decisionAsk: string;
  chartTitle?: string;
  chartUnit?: string;
  chartSeries?: WeeklySlideChartPoint[];
  generatedAt?: string;
  editedAt?: string;
}

export interface WeeklyTeamSlideEntry {
  teamId: string;
  weeklyBriefText: string;
  slide?: WeeklyDynamicSlide;
  updatedAt?: string;
}

export interface WeeklyReviewSession {
  id: string;
  ownerId: string;
  title: string;
  meetingDate: string;
  notes?: string;
  teamIds: string[];
  entriesByTeamId: Record<string, WeeklyTeamSlideEntry>;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type TeamBrowseSubView = 'kanban' | 'matrix' | 'table';

export type TeamSubPage =
  | 'overview'
  | 'financials'
  | 'tasks'
  | 'reports'
  | 'memo'
  | 'contracts'
  | 'pnl'
  | 'drive';

export interface IngestedReportDraft {
  id: string;
  included: boolean;
  detectedTeamName: string;
  matchedTeamId: string;
  createNewTeam?: boolean;
  date: string;
  type: string;
  author: string;
  summary: string;
}

export interface IngestedTaskDraft {
  id: string;
  included: boolean;
  detectedTeamName: string;
  matchedTeamId: string;
  createNewTeam?: boolean;
  title: string;
  description: string;
  targetSection: TaskTargetNoteSection;
  priority: TaskPriority;
  assignees: string[];
  dueDate: string;
}

export interface MeetingIngestPreview {
  meetingTitle: string;
  meetingDate: string;
  meetingType: string;
  author: string;
  reports: IngestedReportDraft[];
  tasks: IngestedTaskDraft[];
}

