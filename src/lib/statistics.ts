import type { CodexSessionInfo } from "../../shared/types";

export type DateGrouping = "none" | "year" | "month" | "week" | "date";
export type ProjectGrouping = "none" | "project";
export type RankGrouping = "project" | "model" | "date" | "week" | "month";

export interface TokenTotals {
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  reasoning_output_tokens: number;
  total_tokens: number;
}

export interface DailyTokenStat {
  date: string;
  tokens: number;
  totals: TokenTotals;
  sessions: number;
  projects: Set<string>;
}

export interface HeatmapDay {
  date: string;
  tokens: number;
  sessions: number;
  level: number;
}

export interface MonthLabel {
  month: string;
  column: number;
}

export interface YearHeatmap {
  days: HeatmapDay[];
  leadingBlanks: number;
  weekCount: number;
  monthLabels: MonthLabel[];
  maxTokens: number;
}

export interface TokenGroupFilters {
  startDate: string;
  endDate: string;
  project: string;
  dateGrouping: DateGrouping;
  projectGrouping: ProjectGrouping;
}

export interface TokenGroupRow {
  key: string;
  dateGroup: string | null;
  project: string | null;
  totals: TokenTotals;
  tokens: number;
  sessions: number;
}

export interface RankedGroup {
  key: string;
  label: string;
  totals: TokenTotals;
  tokens: number;
  sessions: number;
}

export interface RankedSession {
  session: CodexSessionInfo;
  label: string;
  project: string;
  date: string;
  model: string;
  totals: TokenTotals;
  tokens: number;
  durationMs: number | null;
}

export interface DayDrilldown {
  date: string;
  sessions: RankedSession[];
  topSessions: RankedSession[];
  projects: RankedGroup[];
  modelBreakdown: RankedGroup[];
  totals: TokenTotals;
}

export interface PeriodComparison {
  id: string;
  label: string;
  currentLabel: string;
  previousLabel: string;
  currentTokens: number;
  previousTokens: number;
  currentShare: number;
  previousShare: number;
  deltaTokens: number;
  deltaPercent: number | null;
  deltaShare: number;
}

const DATE_GROUP_RE = /^\d{4}\/\d{2}\/\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const TOP_LIMIT = 5;

export const EMPTY_TOKEN_TOTALS: TokenTotals = {
  input_tokens: 0,
  cached_input_tokens: 0,
  output_tokens: 0,
  reasoning_output_tokens: 0,
  total_tokens: 0,
};

export function projectNameFromSession(session: Pick<CodexSessionInfo, "cwd">): string {
  if (!session.cwd) return "unknown";
  const normalized = session.cwd.replaceAll("\\", "/");
  const parts = normalized.split("/").filter(Boolean);
  return parts.at(-1) ?? "unknown";
}

export function dateKeyFromSession(
  session: Pick<CodexSessionInfo, "date_group" | "start_time">,
): string {
  if (DATE_GROUP_RE.test(session.date_group)) {
    return session.date_group.replaceAll("/", "-");
  }

  const date = new Date(session.start_time);
  if (Number.isNaN(date.getTime())) return "unknown";
  return date.toISOString().slice(0, 10);
}

export function getAvailableYears(sessions: CodexSessionInfo[]): number[] {
  const years = new Set<number>();
  for (const session of sessions) {
    const date = dateKeyFromSession(session);
    const year = Number(date.slice(0, 4));
    if (Number.isFinite(year)) years.add(year);
  }

  if (years.size === 0) years.add(new Date().getFullYear());
  return Array.from(years).toSorted((a, b) => b - a);
}

export function listProjectNames(sessions: CodexSessionInfo[]): string[] {
  return Array.from(new Set(sessions.map(projectNameFromSession))).toSorted((a, b) =>
    a.localeCompare(b),
  );
}

export function tokenTotalsFromSession(
  session: Pick<
    CodexSessionInfo,
    | "input_tokens"
    | "cached_input_tokens"
    | "output_tokens"
    | "reasoning_output_tokens"
    | "total_tokens"
  >,
): TokenTotals {
  return {
    input_tokens: session.input_tokens ?? 0,
    cached_input_tokens: session.cached_input_tokens ?? 0,
    output_tokens: session.output_tokens ?? 0,
    reasoning_output_tokens: session.reasoning_output_tokens ?? 0,
    total_tokens: session.total_tokens ?? 0,
  };
}

export function sumTokenTotals(sessions: CodexSessionInfo[]): TokenTotals {
  return sessions.reduce(
    (totals, session) => addTokenTotals(totals, tokenTotalsFromSession(session)),
    EMPTY_TOKEN_TOTALS,
  );
}

export function buildDailyTokenStats(sessions: CodexSessionInfo[]): Map<string, DailyTokenStat> {
  const stats = new Map<string, DailyTokenStat>();

  for (const session of sessions) {
    const date = dateKeyFromSession(session);
    if (date === "unknown") continue;

    const existing =
      stats.get(date) ??
      ({
        date,
        tokens: 0,
        totals: EMPTY_TOKEN_TOTALS,
        sessions: 0,
        projects: new Set<string>(),
      } satisfies DailyTokenStat);

    existing.totals = addTokenTotals(existing.totals, tokenTotalsFromSession(session));
    existing.tokens = existing.totals.total_tokens;
    existing.sessions += 1;
    existing.projects.add(projectNameFromSession(session));
    stats.set(date, existing);
  }

  return stats;
}

export function buildYearHeatmap(sessions: CodexSessionInfo[], year: number): YearHeatmap {
  const daily = buildDailyTokenStats(sessions);
  const days = listDaysInYear(year);
  const maxTokens = days.reduce((max, date) => Math.max(max, daily.get(date)?.tokens ?? 0), 0);
  const leadingBlanks = new Date(Date.UTC(year, 0, 1)).getUTCDay();
  const totalCells = leadingBlanks + days.length;
  const weekCount = Math.ceil(totalCells / 7);

  return {
    days: days.map((date) => {
      const stat = daily.get(date);
      const tokens = stat?.tokens ?? 0;
      return {
        date,
        tokens,
        sessions: stat?.sessions ?? 0,
        level: tokenLevel(tokens, maxTokens),
      };
    }),
    leadingBlanks,
    weekCount,
    monthLabels: buildMonthLabels(year),
    maxTokens,
  };
}

export function buildDayDrilldown(
  sessions: CodexSessionInfo[],
  date: string,
  limit = TOP_LIMIT,
): DayDrilldown {
  const daySessions = sessions.filter((session) => dateKeyFromSession(session) === date);
  return {
    date,
    sessions: daySessions
      .map(sessionToRankedSession)
      .toSorted((a, b) => b.session.start_time.localeCompare(a.session.start_time)),
    topSessions: buildRankedSessions(daySessions, limit),
    projects: buildRankedGroups(daySessions, "project", limit),
    modelBreakdown: buildRankedGroups(daySessions, "model", limit),
    totals: sumTokenTotals(daySessions),
  };
}

export function buildTokenGroupRows(
  sessions: CodexSessionInfo[],
  filters: TokenGroupFilters,
): TokenGroupRow[] {
  const grouped = new Map<string, TokenGroupRow>();
  const groupByDate = filters.dateGrouping !== "none";
  const groupByProject = filters.projectGrouping === "project";

  for (const session of filterSessionsByRangeAndProject(sessions, filters)) {
    const date = dateKeyFromSession(session);
    const project = projectNameFromSession(session);
    const dateGroup = groupByDate ? groupDate(date, filters.dateGrouping) : null;
    const projectGroup = groupByProject ? project : null;
    const key = `${dateGroup ?? "all"}|${projectGroup ?? "all"}`;
    const row =
      grouped.get(key) ??
      ({
        key,
        dateGroup,
        project: projectGroup,
        totals: EMPTY_TOKEN_TOTALS,
        tokens: 0,
        sessions: 0,
      } satisfies TokenGroupRow);

    row.totals = addTokenTotals(row.totals, tokenTotalsFromSession(session));
    row.tokens = row.totals.total_tokens;
    row.sessions += 1;
    grouped.set(key, row);
  }

  return Array.from(grouped.values()).toSorted(compareRows);
}

export function buildRankedGroups(
  sessions: CodexSessionInfo[],
  grouping: RankGrouping,
  limit = TOP_LIMIT,
): RankedGroup[] {
  const grouped = new Map<string, RankedGroup>();

  for (const session of sessions) {
    const key = rankingKey(session, grouping);
    if (!key) continue;
    const label = rankingLabel(key, grouping);
    const row =
      grouped.get(key) ??
      ({
        key,
        label,
        totals: EMPTY_TOKEN_TOTALS,
        tokens: 0,
        sessions: 0,
      } satisfies RankedGroup);

    row.totals = addTokenTotals(row.totals, tokenTotalsFromSession(session));
    row.tokens = row.totals.total_tokens;
    row.sessions += 1;
    grouped.set(key, row);
  }

  return Array.from(grouped.values()).toSorted(compareRankedGroups).slice(0, limit);
}

export function buildRankedSessions(
  sessions: CodexSessionInfo[],
  limit = TOP_LIMIT,
): RankedSession[] {
  return sessions
    .map(sessionToRankedSession)
    .toSorted((a, b) => b.tokens - a.tokens)
    .slice(0, limit);
}

export function buildLongestSessions(
  sessions: CodexSessionInfo[],
  limit = TOP_LIMIT,
): RankedSession[] {
  return sessions
    .map(sessionToRankedSession)
    .filter((session) => session.durationMs !== null)
    .toSorted((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0))
    .slice(0, limit);
}

export function buildPeriodComparisons(
  sessions: CodexSessionInfo[],
  filters: Pick<TokenGroupFilters, "startDate" | "endDate">,
  now = new Date(),
): PeriodComparison[] {
  const today = dateKeyFromDate(now);
  const weekStart = startOfWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const previousWeekEnd = addDays(weekStart, -1);
  const previousWeekStart = addDays(previousWeekEnd, -6);
  const monthStart = today.slice(0, 8) + "01";
  const monthEnd = endOfMonth(monthStart);
  const previousMonthEnd = addDays(monthStart, -1);
  const previousMonthStart = previousMonthEnd.slice(0, 8) + "01";

  const comparisons = [
    buildComparison(
      "week",
      "This Week",
      weekStart,
      weekEnd,
      previousWeekStart,
      previousWeekEnd,
      sessions,
    ),
    buildComparison(
      "month",
      "This Month",
      monthStart,
      monthEnd,
      previousMonthStart,
      previousMonthEnd,
      sessions,
    ),
  ];

  if (filters.startDate && filters.endDate && filters.startDate <= filters.endDate) {
    const previous = previousSameLengthRange(filters.startDate, filters.endDate);
    comparisons.push(
      buildComparison(
        "selected",
        "Selected Range",
        filters.startDate,
        filters.endDate,
        previous.start,
        previous.end,
        sessions,
      ),
    );
  }

  return comparisons;
}

export function formatDateGroupLabel(value: string | null, grouping: DateGrouping): string {
  if (!value) return "All dates";
  if (grouping === "year") return value;
  if (grouping === "month") return value;
  if (grouping === "week") return value;
  return value;
}

export function sessionDurationMs(session: Pick<CodexSessionInfo, "start_time" | "end_time">) {
  if (!session.end_time) return null;
  const started = new Date(session.start_time).getTime();
  const ended = new Date(session.end_time).getTime();
  if (Number.isNaN(started) || Number.isNaN(ended) || ended < started) return null;
  return ended - started;
}

function filterSessionsByRangeAndProject(
  sessions: CodexSessionInfo[],
  filters: TokenGroupFilters,
): CodexSessionInfo[] {
  return sessions.filter((session) => {
    const date = dateKeyFromSession(session);
    if (date === "unknown") return false;
    if (filters.startDate && date < filters.startDate) return false;
    if (filters.endDate && date > filters.endDate) return false;
    return !filters.project || projectNameFromSession(session) === filters.project;
  });
}

function addTokenTotals(a: TokenTotals, b: TokenTotals): TokenTotals {
  return {
    input_tokens: a.input_tokens + b.input_tokens,
    cached_input_tokens: a.cached_input_tokens + b.cached_input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    reasoning_output_tokens: a.reasoning_output_tokens + b.reasoning_output_tokens,
    total_tokens: a.total_tokens + b.total_tokens,
  };
}

function listDaysInYear(year: number): string[] {
  const dates: string[] = [];
  const cursor = Date.UTC(year, 0, 1);
  const nextYear = Date.UTC(year + 1, 0, 1);

  for (let time = cursor; time < nextYear; time += DAY_MS) {
    dates.push(new Date(time).toISOString().slice(0, 10));
  }

  return dates;
}

function buildMonthLabels(year: number): MonthLabel[] {
  const formatter = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
  const leadingBlanks = new Date(Date.UTC(year, 0, 1)).getUTCDay();

  return Array.from({ length: 12 }, (_, monthIndex) => {
    const monthStart = Date.UTC(year, monthIndex, 1);
    const yearStart = Date.UTC(year, 0, 1);
    const dayIndex = Math.floor((monthStart - yearStart) / DAY_MS);
    const column = Math.floor((leadingBlanks + dayIndex) / 7) + 1;
    return {
      month: formatter.format(new Date(monthStart)),
      column,
    };
  });
}

function tokenLevel(tokens: number, maxTokens: number): number {
  if (tokens <= 0 || maxTokens <= 0) return 0;
  return Math.max(1, Math.ceil((tokens / maxTokens) * 4));
}

function groupDate(date: string, grouping: DateGrouping): string {
  switch (grouping) {
    case "year":
      return date.slice(0, 4);
    case "month":
      return date.slice(0, 7);
    case "week":
      return isoWeekKey(date);
    case "date":
      return date;
    case "none":
      return "All dates";
  }
}

function isoWeekKey(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayNumber = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNumber);
  const weekYear = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${weekYear}-W${String(week).padStart(2, "0")}`;
}

function rankingKey(session: CodexSessionInfo, grouping: RankGrouping): string {
  const date = dateKeyFromSession(session);
  switch (grouping) {
    case "project":
      return projectNameFromSession(session);
    case "model":
      return session.model || "unknown";
    case "date":
      return date;
    case "week":
      return date === "unknown" ? "" : isoWeekKey(date);
    case "month":
      return date === "unknown" ? "" : date.slice(0, 7);
  }
}

function rankingLabel(key: string, grouping: RankGrouping): string {
  if (grouping === "model" && key === "unknown") return "unknown model";
  return key;
}

function sessionToRankedSession(session: CodexSessionInfo): RankedSession {
  const project = projectNameFromSession(session);
  const date = dateKeyFromSession(session);
  const totals = tokenTotalsFromSession(session);
  return {
    session,
    label: session.thread_name || session.ai_title || project || session.id.slice(0, 8),
    project,
    date,
    model: session.model || "unknown model",
    totals,
    tokens: totals.total_tokens,
    durationMs: sessionDurationMs(session),
  };
}

function compareRows(a: TokenGroupRow, b: TokenGroupRow): number {
  if (a.dateGroup && b.dateGroup && a.dateGroup !== b.dateGroup) {
    return b.dateGroup.localeCompare(a.dateGroup);
  }
  if (a.dateGroup && !b.dateGroup) return -1;
  if (!a.dateGroup && b.dateGroup) return 1;
  if (a.project && b.project && a.project !== b.project) return a.project.localeCompare(b.project);
  if (a.project && !b.project) return -1;
  if (!a.project && b.project) return 1;
  return b.tokens - a.tokens;
}

function compareRankedGroups(a: RankedGroup, b: RankedGroup): number {
  if (a.tokens !== b.tokens) return b.tokens - a.tokens;
  return a.label.localeCompare(b.label);
}

function dateKeyFromDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateFromKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function addDays(dateKey: string, days: number): string {
  const date = dateFromKey(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function startOfWeek(dateKey: string): string {
  const date = dateFromKey(dateKey);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - day + 1);
  return date.toISOString().slice(0, 10);
}

function endOfMonth(monthStart: string): string {
  const [year, month] = monthStart.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function previousSameLengthRange(start: string, end: string): { start: string; end: string } {
  const days = Math.max(
    1,
    Math.round((dateFromKey(end).getTime() - dateFromKey(start).getTime()) / DAY_MS) + 1,
  );
  const previousEnd = addDays(start, -1);
  return {
    start: addDays(previousEnd, -days + 1),
    end: previousEnd,
  };
}

function buildComparison(
  id: string,
  label: string,
  currentStart: string,
  currentEnd: string,
  previousStart: string,
  previousEnd: string,
  sessions: CodexSessionInfo[],
): PeriodComparison {
  const totalTokens = sumTokenTotals(sessions).total_tokens;
  const currentTokens = sumTokensInRange(sessions, currentStart, currentEnd);
  const previousTokens = sumTokensInRange(sessions, previousStart, previousEnd);
  const currentShare = share(currentTokens, totalTokens);
  const previousShare = share(previousTokens, totalTokens);

  return {
    id,
    label,
    currentLabel: formatRangeLabel(currentStart, currentEnd),
    previousLabel: formatRangeLabel(previousStart, previousEnd),
    currentTokens,
    previousTokens,
    currentShare,
    previousShare,
    deltaTokens: currentTokens - previousTokens,
    deltaPercent:
      previousTokens > 0 ? ((currentTokens - previousTokens) / previousTokens) * 100 : null,
    deltaShare: currentShare - previousShare,
  };
}

function sumTokensInRange(
  sessions: CodexSessionInfo[],
  startDate: string,
  endDate: string,
): number {
  return sessions.reduce((sum, session) => {
    const date = dateKeyFromSession(session);
    if (date === "unknown" || date < startDate || date > endDate) return sum;
    return sum + (session.total_tokens ?? 0);
  }, 0);
}

function share(value: number, total: number): number {
  return total > 0 ? (value / total) * 100 : 0;
}

function formatRangeLabel(start: string, end: string): string {
  return start === end ? start : `${start} - ${end}`;
}
