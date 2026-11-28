import {
  BasalamDeliveredStatus,
  LifecycleStage,
  MomentRecord,
  ObligationStatus,
  TaskPriority,
  TaskReportEntry,
  TaskStatus,
  TaskTargetNoteSection,
  TeamRecord,
  TeamStatusNote,
  TeamTaskItem,
} from '../types/portfolio';
import { doesMomentBelongToTeam, generateId, normalizePersianMatch } from './formatters';

export type AggregatedTaskSource =
  | 'sticky_followup'
  | 'sticky_team'
  | 'contract_partner'
  | 'contract_basalam'
  | 'moment_nextstep'
  | 'contract_kpi';

export interface UnifiedTaskItem {
  id: string;
  source: AggregatedTaskSource;
  sourceLabel: string;
  teamId: string;
  teamName: string;
  teamLogoUrl: string;
  teamStage: LifecycleStage;
  teamPillar: string;
  teamIsStarred: boolean;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  startDate?: string;
  dueDate?: string;
  assignees: string[];
  reports: TaskReportEntry[];
  subtitle?: string;
  targetSection?: TaskTargetNoteSection;
  editable: boolean;
  deletable: boolean;
  /** Underlying entity ID for updates */
  entityId: string;
  /** Linked moment ID when tracking Moment nextSteps / extracted report actions */
  linkedMomentId?: string;
  /** Linked contract/KPI override key stored inside team.tasks */
  linkedEntityKey?: string;
  /** Original Moment ID when AI or parser extracted this task */
  sourceMomentId?: string;
}

interface ParsedNoteLine {
  title: string;
  description?: string;
  status: TaskStatus;
  dueDate?: string;
  assignees?: string[];
}

const PLACEHOLDER_LINES = new Set([
  '',
  '—',
  '-',
  '--',
  'ندارد',
  'موردی نیست',
  'موردی ثبت نشده',
  'موردی ثبت نشده است',
  'خالی',
]);

export function nowPersianTimestamp(): string {
  return new Date().toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function nowPersianDateOnly(): string {
  return new Date().toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

function stripMarkdown(input: string): string {
  return input
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

/**
 * Splits a raw action line into a concise title and an explanatory subtitle.
 * Handles explicit separators (`:` / `—` / `-`) or long report sentences gracefully.
 */
export function deriveTitleAndSubtitle(
  rawText: string,
  fallbackContext?: string
): { title: string; description: string } {
  const clean = stripMarkdown(rawText).replace(/\s+/g, ' ').trim();
  if (!clean) return { title: 'تسک پیگیری', description: fallbackContext || '' };

  // Pattern 1: "تیتر کوتاه: توضیح کامل"
  const colonIdx = clean.indexOf(':');
  if (colonIdx > 3 && colonIdx <= 55 && clean.length - colonIdx > 6) {
    const head = clean.slice(0, colonIdx).trim();
    const tail = clean.slice(colonIdx + 1).trim();
    return {
      title: head,
      description: fallbackContext ? `${tail}\n(${fallbackContext})` : tail,
    };
  }

  // Pattern 2: "تیتر کوتاه — توضیح کامل" or " - "
  const dashMatch = clean.match(/^(.{4,50}?)\s+[–—-]\s+(.{6,})$/);
  if (dashMatch) {
    const head = dashMatch[1].trim();
    const tail = dashMatch[2].trim();
    return {
      title: head,
      description: fallbackContext ? `${tail}\n(${fallbackContext})` : tail,
    };
  }

  // Pattern 3: Long text without explicit separator -> crisp 7-word title + full text as subtitle
  const words = clean.split(' ');
  if (words.length > 8 || clean.length > 58) {
    const shortTitle = `${words.slice(0, 7).join(' ')}...`;
    return {
      title: shortTitle,
      description: fallbackContext ? `${clean}\n(${fallbackContext})` : clean,
    };
  }

  return {
    title: clean,
    description: fallbackContext || '',
  };
}

/**
 * Extracts up to 2 high-signal actionable items from a report's narrative summary
 * when explicit `nextSteps` is absent (as is common in imported Google Sheets reports).
 */
export function extractActionItemsFromReportSummary(summary?: string): string[] {
  if (!summary || !summary.trim()) return [];
  const cleaned = stripMarkdown(summary);
  const lines = cleaned
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 16);

  const actionMarkers = [
    'جمع‌بندی',
    'جمعبندی',
    'مقرر شد',
    'قرار شد',
    'توافق شد',
    'پیشنهاد می‌شود',
    'پیشنهاد میشود',
    'باید',
    'لازم است',
    'اقدام',
    'پیگیری',
    'ارسال',
    'تحویل',
    'ارائه',
    'بررسی شود',
    'منتظر',
    'نیاز به',
    'پایلوت',
  ];

  const candidates: string[] = [];
  const seenNorm = new Set<string>();

  // First pass: check explicit conclusion / action sentences (prioritize bottom-up or marker-rich)
  for (const line of lines) {
    const strippedLine = line
      .replace(/^[•\-*▪▫◦✓✔☑☐]+\s*/u, '')
      .replace(/^[0-9۰-۹]+[.)\-:]\s*/u, '')
      .trim();
    if (strippedLine.length < 18) continue;

    const hasMarker = actionMarkers.some((m) => strippedLine.includes(m));
    if (hasMarker) {
      const norm = normalizePersianMatch(strippedLine.slice(0, 60));
      if (!seenNorm.has(norm)) {
        seenNorm.add(norm);
        candidates.push(strippedLine);
      }
    }
  }

  // Prefer lines starting with جمع‌بندی / مقرر / قرار / پیشنهاد first, up to 2 per report
  if (candidates.length > 0) {
    candidates.sort((a, b) => {
      const score = (s: string) =>
        s.startsWith('جمع‌بندی') || s.startsWith('جمعبندی') || s.includes('مقرر شد') || s.includes('پیشنهاد می‌شود')
          ? 2
          : s.includes('باید') || s.includes('قرار شد')
          ? 1
          : 0;
      return score(b) - score(a);
    });
    return candidates.slice(0, 2);
  }

  // Fallback: take the last substantive sentence/paragraph (usually the report takeaway)
  const fallbackLine = lines[lines.length - 1];
  if (fallbackLine && fallbackLine.length >= 18) {
    return [fallbackLine];
  }
  return [];
}

export function parseLinesFromNoteSection(text?: string): ParsedNoteLine[] {
  if (!text) return [];
  const rawLines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const results: ParsedNoteLine[] = [];
  for (const raw of rawLines) {
    let cleaned = raw
      .replace(/^[•\-*▪▫◦✓✔☑☐]+\s*/u, '')
      .replace(/^[0-9۰-۹]+[.)\-:]\s*/u, '')
      .trim();

    let status: TaskStatus = 'PENDING';
    const donePrefixRegex = /^(?:\[انجام شد\]|انجام شد\s*[:\-–]?)\s*/u;
    if (/^[✓✔☑]/u.test(raw) || donePrefixRegex.test(cleaned)) {
      status = 'DONE';
      cleaned = cleaned.replace(donePrefixRegex, '').trim();
    }

    let dueDate: string | undefined;
    const dueMatch = cleaned.match(/\(سررسید:\s*([^)]+)\)\s*$/u);
    if (dueMatch) {
      dueDate = dueMatch[1].trim();
      cleaned = cleaned.replace(/\(سررسید:\s*([^)]+)\)\s*$/u, '').trim();
    }

    let assignees: string[] | undefined;
    const assigneeMatch = cleaned.match(/\[مسئول:\s*([^\]]+)\]\s*$/u);
    if (assigneeMatch) {
      assignees = assigneeMatch[1]
        .split(/[،,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      cleaned = cleaned.replace(/\[مسئول:\s*([^\]]+)\]\s*$/u, '').trim();
    }

    if (!cleaned || PLACEHOLDER_LINES.has(cleaned)) continue;
    results.push({ title: cleaned, status, dueDate, assignees });
  }
  return results;
}

function formatNoteSectionFromTasks(tasks: TeamTaskItem[]): string {
  if (tasks.length === 0) return '';
  const active = tasks.filter((t) => t.status !== 'DONE');
  const done = tasks.filter((t) => t.status === 'DONE');

  const formatLine = (t: TeamTaskItem) => {
    const assigneeSuffix =
      t.assignees && t.assignees.length > 0 ? ` [مسئول: ${t.assignees.join('، ')}]` : '';
    const dueSuffix = t.dueDate?.trim() ? ` (سررسید: ${t.dueDate.trim()})` : '';
    if (t.status === 'DONE') {
      return `✓ [انجام شد] ${t.title.trim()}${assigneeSuffix}${dueSuffix}`;
    }
    return `- ${t.title.trim()}${assigneeSuffix}${dueSuffix}`;
  };

  return [...active.map(formatLine), ...done.map(formatLine)].join('\n');
}

/**
 * Reconciles `team.tasks` when `statusNote` is saved manually or via Gemini AI.
 * Preserves linked tracking items plus matching task descriptions, assignees, dates, and reports.
 */
export function syncTasksFromStatusNote(
  existingTasks: TeamTaskItem[] | undefined,
  note: TeamStatusNote
): TeamTaskItem[] {
  const existing = Array.isArray(existingTasks) ? existingTasks : [];
  const linkedTrackers = existing.filter(
    (t) => Boolean(t.linkedMomentId) || Boolean(t.linkedEntityKey)
  );
  const existingNoteTasks = existing.filter(
    (t) => !t.linkedMomentId && !t.linkedEntityKey
  );

  const bySectionAndTitle = new Map<string, TeamTaskItem>();
  const byTitleOnly = new Map<string, TeamTaskItem>();
  for (const t of existingNoteTasks) {
    const normTitle = normalizePersianMatch(t.title);
    if (!normTitle) continue;
    bySectionAndTitle.set(`${t.targetSection}::${normTitle}`, t);
    if (!byTitleOnly.has(normTitle)) {
      byTitleOnly.set(normTitle, t);
    }
  }

  const nowIso = new Date().toISOString();
  const nextNoteTasks: TeamTaskItem[] = [];
  const seenKeys = new Set<string>();

  const ingestSection = (rawText: string, section: TaskTargetNoteSection) => {
    const parsed = parseLinesFromNoteSection(rawText);
    for (const item of parsed) {
      const derived = deriveTitleAndSubtitle(item.title);
      const normRaw = normalizePersianMatch(item.title);
      const normTitle = normalizePersianMatch(derived.title);
      const dedupeKey = `${section}::${normTitle}`;
      if (!normTitle || seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const matched =
        bySectionAndTitle.get(dedupeKey) ??
        bySectionAndTitle.get(`${section}::${normRaw}`) ??
        byTitleOnly.get(normTitle) ??
        byTitleOnly.get(normRaw);

      const nextStatus: TaskStatus =
        item.status === 'DONE'
          ? 'DONE'
          : matched && matched.status === 'IN_PROGRESS'
          ? 'IN_PROGRESS'
          : 'PENDING';

      const finalDescription = matched?.description || derived.description || undefined;

      nextNoteTasks.push({
        id: matched?.id ?? generateId('task'),
        title: matched?.title || derived.title,
        ...(finalDescription ? { description: finalDescription } : {}),
        status: nextStatus,
        priority: matched?.priority ?? (section === 'followUpAction' ? 'HIGH' : 'MEDIUM'),
        ...(matched?.startDate ? { startDate: matched.startDate } : {}),
        ...(item.dueDate || matched?.dueDate
          ? { dueDate: item.dueDate || matched?.dueDate }
          : {}),
        ...(item.assignees?.length || matched?.assignees?.length
          ? { assignees: item.assignees?.length ? item.assignees : matched?.assignees }
          : {}),
        ...(matched?.reports?.length ? { reports: matched.reports } : {}),
        ...(matched?.sourceMomentId ? { sourceMomentId: matched.sourceMomentId } : {}),
        targetSection: section,
        createdAt: matched?.createdAt ?? nowIso,
        updatedAt: nowIso,
      });
    }
  };

  ingestSection(note.followUpAction, 'followUpAction');
  ingestSection(note.teamAction, 'teamAction');

  return [...nextNoteTasks, ...linkedTrackers];
}

/**
 * Rebuilds `statusNote.followUpAction` and `statusNote.teamAction` whenever `team.tasks`
 * are created, toggled, edited, or deleted in the Task Manager or Sticky Note checklist.
 */
export function syncStatusNoteFromTasks(
  existingNote: TeamStatusNote | undefined,
  updatedTasks: TeamTaskItem[],
  momentsCount?: number
): TeamStatusNote {
  const noteTasks = updatedTasks.filter(
    (t) => !t.linkedMomentId && !t.linkedEntityKey
  );
  const followUpTasks = noteTasks.filter((t) => t.targetSection === 'followUpAction');
  const teamActionTasks = noteTasks.filter((t) => t.targetSection === 'teamAction');

  return {
    currentStatus: existingNote?.currentStatus ?? '',
    followUpAction: formatNoteSectionFromTasks(followUpTasks),
    teamAction: formatNoteSectionFromTasks(teamActionTasks),
    analyzedMomentsCount: existingNote?.analyzedMomentsCount ?? momentsCount,
    updatedAt: nowPersianTimestamp(),
  };
}

/**
 * Resolves effective sticky-note tasks for a team, transparently parsing legacy
 * `statusNote` text lines if `team.tasks` has not yet been populated.
 */
export function resolveEffectiveNoteTasks(team: TeamRecord): TeamTaskItem[] {
  const existingNoteTasks = (team.tasks ?? []).filter(
    (t) => !t.linkedMomentId && !t.linkedEntityKey
  );
  if (existingNoteTasks.length > 0) {
    return existingNoteTasks;
  }

  if (!team.statusNote) return [];
  const legacyTasks: TeamTaskItem[] = [];
  const seen = new Set<string>();

  const addFromText = (
    text: string | undefined,
    section: TaskTargetNoteSection,
    idxPrefix: string
  ) => {
    const parsed = parseLinesFromNoteSection(text);
    parsed.forEach((line, idx) => {
      const derived = deriveTitleAndSubtitle(line.title);
      const key = `${section}::${normalizePersianMatch(derived.title)}`;
      if (seen.has(key)) return;
      seen.add(key);
      legacyTasks.push({
        id: `note_${team.id}_${idxPrefix}_${idx}`,
        title: derived.title,
        ...(derived.description ? { description: derived.description } : {}),
        status: line.status,
        priority: section === 'followUpAction' ? 'HIGH' : 'MEDIUM',
        ...(line.dueDate ? { dueDate: line.dueDate } : {}),
        ...(line.assignees ? { assignees: line.assignees } : {}),
        targetSection: section,
      });
    });
  };

  addFromText(team.statusNote.followUpAction, 'followUpAction', 'fu');
  addFromText(team.statusNote.teamAction, 'teamAction', 'ta');
  return legacyTasks;
}

function mapObligationToTaskStatus(status: ObligationStatus): TaskStatus {
  if (status === 'DONE') return 'DONE';
  if (status === 'IN_PROGRESS') return 'IN_PROGRESS';
  return 'PENDING';
}

function mapKpiStatusToTaskStatus(status: BasalamDeliveredStatus): TaskStatus {
  if (status === 'PAID') return 'DONE';
  if (status === 'PARTIAL') return 'IN_PROGRESS';
  return 'PENDING';
}

export function getSourceLabel(source: AggregatedTaskSource): string {
  switch (source) {
    case 'sticky_followup':
      return 'یادداشت پیگیری باسلام';
    case 'sticky_team':
      return 'یادداشت اقدام تیم';
    case 'contract_partner':
      return 'تعهد طرف مقابل (قرارداد)';
    case 'contract_basalam':
      return 'تعهد باسلام (قرارداد)';
    case 'moment_nextstep':
      return 'اقدام گزارش جلسه';
    case 'contract_kpi':
      return 'تحویل‌دادنی KPI قرارداد';
  }
}

/**
 * Collects unique person names across teams (teamOwner/gpOwner/founder/boardMembers),
 * moments, task assignees, and task reports for smart autocomplete & filtering.
 */
export function collectKnownPeople(teams: TeamRecord[], moments: MomentRecord[]): string[] {
  const names = new Set<string>();
  const addSplit = (raw?: string) => {
    if (!raw) return;
    for (const part of raw.split(/[،,/|]/)) {
      const clean = part.trim();
      if (clean && clean !== '—' && clean !== '-' && clean !== 'تیم سرمایه‌گذاری') {
        names.add(clean);
      }
    }
  };

  for (const t of teams) {
    addSplit(t.teamOwner);
    addSplit(t.gpOwner);
    addSplit(t.founder);
    addSplit(t.boardMembers);
    for (const task of t.tasks ?? []) {
      for (const a of task.assignees ?? []) {
        if (a.trim()) names.add(a.trim());
      }
      for (const r of task.reports ?? []) {
        if (r.author?.trim() && r.author.trim() !== 'تیم سرمایه‌گذاری') {
          names.add(r.author.trim());
        }
      }
    }
  }
  for (const m of moments) {
    if (m.author?.trim() && m.author.trim() !== 'تیم سرمایه‌گذاری') {
      names.add(m.author.trim());
    }
    addSplit(m.counterparty);
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b, 'fa'));
}

export function aggregateAllPortfolioTasks(
  teams: TeamRecord[],
  moments: MomentRecord[]
): UnifiedTaskItem[] {
  const items: UnifiedTaskItem[] = [];

  for (const team of teams) {
    const momentTrackers = new Map<string, TeamTaskItem>();
    const entityTrackers = new Map<string, TeamTaskItem>();
    for (const t of team.tasks ?? []) {
      if (t.linkedMomentId) {
        momentTrackers.set(t.linkedMomentId, t);
      }
      if (t.linkedEntityKey) {
        entityTrackers.set(t.linkedEntityKey, t);
      }
    }

    // 1. Sticky Note & Manual / AI Follow-up Tasks (Bi-directional with TeamStatusStickyNote)
    const noteTasks = resolveEffectiveNoteTasks(team);
    for (const task of noteTasks) {
      const source: AggregatedTaskSource =
        task.targetSection === 'teamAction' ? 'sticky_team' : 'sticky_followup';
      items.push({
        id: `sticky::${team.id}::${task.id}`,
        source,
        sourceLabel: getSourceLabel(source),
        teamId: team.id,
        teamName: team.name,
        teamLogoUrl: team.logoUrl,
        teamStage: team.stage,
        teamPillar: team.pillar,
        teamIsStarred: team.isStarred,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        startDate: task.startDate,
        dueDate: task.dueDate,
        assignees: task.assignees ?? [],
        reports: task.reports ?? [],
        targetSection: task.targetSection,
        sourceMomentId: task.sourceMomentId,
        editable: true,
        deletable: true,
        entityId: task.id,
      });
    }

    // 2. Contract Partner Obligations
    for (const ob of team.contract?.partnerObligations ?? []) {
      if (!ob.text?.trim()) continue;
      const trackerKey = `partner_ob_${ob.id}`;
      const tracker = entityTrackers.get(trackerKey);
      const derived = deriveTitleAndSubtitle(ob.text.trim(), 'تعهد طرف مقابل در قرارداد');

      items.push({
        id: `partner_ob::${team.id}::${ob.id}`,
        source: 'contract_partner',
        sourceLabel: getSourceLabel('contract_partner'),
        teamId: team.id,
        teamName: team.name,
        teamLogoUrl: team.logoUrl,
        teamStage: team.stage,
        teamPillar: team.pillar,
        teamIsStarred: team.isStarred,
        title: tracker?.title || derived.title,
        description: tracker?.description ?? derived.description,
        status: mapObligationToTaskStatus(ob.status),
        priority: tracker?.priority ?? (ob.status === 'DONE' ? 'LOW' : 'MEDIUM'),
        startDate: tracker?.startDate,
        dueDate: tracker?.dueDate,
        assignees: tracker?.assignees ?? (team.teamOwner ? [team.teamOwner] : []),
        reports: tracker?.reports ?? [],
        subtitle: 'قرارداد و تعهدات',
        editable: true,
        deletable: false,
        entityId: ob.id,
        linkedEntityKey: trackerKey,
      });
    }

    // 3. Contract Basalam Obligations
    for (const ob of team.contract?.basalamObligations ?? []) {
      if (!ob.text?.trim()) continue;
      const trackerKey = `basalam_ob_${ob.id}`;
      const tracker = entityTrackers.get(trackerKey);
      const derived = deriveTitleAndSubtitle(ob.text.trim(), 'تعهد باسلام در قرارداد');

      items.push({
        id: `basalam_ob::${team.id}::${ob.id}`,
        source: 'contract_basalam',
        sourceLabel: getSourceLabel('contract_basalam'),
        teamId: team.id,
        teamName: team.name,
        teamLogoUrl: team.logoUrl,
        teamStage: team.stage,
        teamPillar: team.pillar,
        teamIsStarred: team.isStarred,
        title: tracker?.title || derived.title,
        description: tracker?.description ?? derived.description,
        status: mapObligationToTaskStatus(ob.status),
        priority: tracker?.priority ?? (ob.status === 'DONE' ? 'LOW' : 'MEDIUM'),
        startDate: tracker?.startDate,
        dueDate: tracker?.dueDate,
        assignees: tracker?.assignees ?? (team.teamOwner ? [team.teamOwner] : []),
        reports: tracker?.reports ?? [],
        subtitle: 'تعهدات باسلام در قرارداد',
        editable: true,
        deletable: false,
        entityId: ob.id,
        linkedEntityKey: trackerKey,
      });
    }

    // 4. Contract KPI Deliverables
    for (const kpi of team.contract?.kpis ?? []) {
      if (!kpi.title?.trim() && !kpi.basalamDeliverable?.trim()) continue;
      const trackerKey = `kpi_${kpi.id}`;
      const tracker = entityTrackers.get(trackerKey);
      const defaultTitle = kpi.title?.trim() || 'تحقق شاخص قرارداد';
      const defaultDesc = kpi.basalamDeliverable?.trim()
        ? `تحویل‌دادنی باسلام: ${kpi.basalamDeliverable}${kpi.tranche ? ` | ترنچ: ${kpi.tranche}` : ''}`
        : kpi.tranche
        ? `ترنچ قرارداد: ${kpi.tranche}`
        : 'شاخص کلیدی عملکرد قرارداد';

      items.push({
        id: `kpi::${team.id}::${kpi.id}`,
        source: 'contract_kpi',
        sourceLabel: getSourceLabel('contract_kpi'),
        teamId: team.id,
        teamName: team.name,
        teamLogoUrl: team.logoUrl,
        teamStage: team.stage,
        teamPillar: team.pillar,
        teamIsStarred: team.isStarred,
        title: tracker?.title || defaultTitle,
        description: tracker?.description ?? defaultDesc,
        status: mapKpiStatusToTaskStatus(kpi.basalamDeliveredStatus),
        priority:
          tracker?.priority ??
          (kpi.basalamDeliveredStatus === 'PAID' ? 'LOW' : 'MEDIUM'),
        startDate: tracker?.startDate,
        dueDate: tracker?.dueDate,
        assignees: tracker?.assignees ?? (team.teamOwner ? [team.teamOwner] : []),
        reports: tracker?.reports ?? [],
        subtitle: kpi.tranche ? `ترنچ: ${kpi.tranche}` : 'KPI قرارداد',
        editable: true,
        deletable: false,
        entityId: kpi.id,
        linkedEntityKey: trackerKey,
      });
    }

    // 5. Moments Action Items (both explicit `nextSteps` AND action items extracted from `summary`)
    const teamMoments = moments
      .filter((m) => doesMomentBelongToTeam(m, team))
      .sort((a, b) =>
        String(b.gregorianDate || b.date || '').localeCompare(
          String(a.gregorianDate || a.date || '')
        )
      );

    for (const m of teamMoments) {
      const explicitLines = m.nextSteps?.trim()
        ? parseLinesFromNoteSection(m.nextSteps)
        : [];
      const summaryLines =
        explicitLines.length === 0
          ? extractActionItemsFromReportSummary(m.summary).map((text) => ({
              title: text,
              status: 'PENDING' as TaskStatus,
              dueDate: undefined,
              assignees: undefined,
            }))
          : [];

      const lines = explicitLines.length > 0 ? explicitLines : summaryLines;
      if (lines.length === 0) continue;

      const momentContext = `گزارش ${m.type} مورخ ${m.jalaliDate || m.date}${
        m.author ? ` (${m.author})` : ''
      }`;
      const defaultPeople = Array.from(
        new Set(
          [team.teamOwner, m.counterparty, m.author]
            .map((x) => (x ?? '').trim())
            .filter((x) => Boolean(x) && x !== 'تیم سرمایه‌گذاری')
        )
      ).slice(0, 2);

      lines.forEach((line, lineIdx) => {
        const linkedKey = `mom_${m.id}_${lineIdx}`;
        const tracker = momentTrackers.get(linkedKey);
        const status: TaskStatus = tracker?.status ?? line.status;
        const derived = deriveTitleAndSubtitle(line.title, momentContext);
        const fallbackDesc =
          derived.description !== momentContext
            ? derived.description
            : m.summary?.trim()
            ? `${momentContext}\nخلاصه گزارش: ${stripMarkdown(m.summary).slice(0, 240)}${
                m.summary.trim().length > 240 ? '...' : ''
              }`
            : momentContext;

        items.push({
          id: `moment::${team.id}::${linkedKey}`,
          source: 'moment_nextstep',
          sourceLabel: getSourceLabel('moment_nextstep'),
          teamId: team.id,
          teamName: team.name,
          teamLogoUrl: team.logoUrl,
          teamStage: team.stage,
          teamPillar: team.pillar,
          teamIsStarred: team.isStarred,
          title: tracker?.title || derived.title,
          description: tracker?.description ?? fallbackDesc,
          status,
          priority: tracker?.priority ?? (status === 'DONE' ? 'LOW' : 'HIGH'),
          startDate: tracker?.startDate ?? (m.jalaliDate || m.date || undefined),
          dueDate: tracker?.dueDate ?? line.dueDate,
          assignees:
            tracker?.assignees ??
            (line.assignees?.length ? line.assignees : defaultPeople),
          reports: tracker?.reports ?? [],
          subtitle: momentContext,
          editable: true,
          deletable: false,
          entityId: linkedKey,
          linkedMomentId: linkedKey,
          sourceMomentId: m.id,
        });
      });
    }
  }

  return items;
}
