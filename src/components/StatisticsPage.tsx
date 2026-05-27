import { useEffect, useMemo, useState } from "react";
import type { CodexSessionInfo } from "../../shared/types";
import { formatDuration, formatTokens } from "../../shared/format";
import { formatExactTime } from "../lib/format";
import {
  buildDayDrilldown,
  buildLongestSessions,
  buildPeriodComparisons,
  buildRankedGroups,
  buildRankedSessions,
  buildTokenGroupRows,
  buildYearHeatmap,
  formatDateGroupLabel,
  getAvailableYears,
  listProjectNames,
  sumTokenTotals,
  type DateGrouping,
  type DayDrilldown,
  type PeriodComparison,
  type ProjectGrouping,
  type RankedGroup,
  type RankedSession,
  type TokenGroupFilters,
  type TokenTotals,
} from "../lib/statistics";

interface StatisticsPageProps {
  sessions: CodexSessionInfo[];
  loading: boolean;
}

const defaultFilters: TokenGroupFilters = {
  startDate: "",
  endDate: "",
  project: "",
  dateGrouping: "date",
  projectGrouping: "project",
};

const weekdayLabels = [
  { key: "sun", label: "" },
  { key: "mon", label: "Mon" },
  { key: "tue", label: "" },
  { key: "wed", label: "Wed" },
  { key: "thu", label: "" },
  { key: "fri", label: "Fri" },
  { key: "sat", label: "" },
];

export function StatisticsPage({ sessions, loading }: StatisticsPageProps) {
  const years = useMemo(() => getAvailableYears(sessions), [sessions]);
  const [selectedYear, setSelectedYear] = useState(() => years[0] ?? new Date().getFullYear());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [filters, setFilters] = useState<TokenGroupFilters>(defaultFilters);

  useEffect(() => {
    if (!years.includes(selectedYear)) {
      setSelectedYear(years[0] ?? new Date().getFullYear());
    }
  }, [selectedYear, years]);

  useEffect(() => {
    if (selectedDay && !selectedDay.startsWith(String(selectedYear))) {
      setSelectedDay(null);
    }
  }, [selectedDay, selectedYear]);

  const projectNames = useMemo(() => listProjectNames(sessions), [sessions]);
  const heatmap = useMemo(() => buildYearHeatmap(sessions, selectedYear), [selectedYear, sessions]);
  const rows = useMemo(() => buildTokenGroupRows(sessions, filters), [filters, sessions]);
  const totalBreakdown = useMemo(() => sumTokenTotals(sessions), [sessions]);
  const comparisons = useMemo(() => buildPeriodComparisons(sessions, filters), [filters, sessions]);
  const selectedDayDrilldown = useMemo(
    () => (selectedDay ? buildDayDrilldown(sessions, selectedDay, 8) : null),
    [selectedDay, sessions],
  );
  const rankings = useMemo(
    () => ({
      projects: buildRankedGroups(sessions, "project", 5),
      sessions: buildRankedSessions(sessions, 5),
      days: buildRankedGroups(sessions, "date", 5),
      weeks: buildRankedGroups(sessions, "week", 5),
      months: buildRankedGroups(sessions, "month", 5),
      models: buildRankedGroups(sessions, "model", 5),
      longestSessions: buildLongestSessions(sessions, 5),
    }),
    [sessions],
  );

  const yearTokens = useMemo(
    () => heatmap.days.reduce((sum, day) => sum + day.tokens, 0),
    [heatmap.days],
  );
  const groupedTokens = rows.reduce((sum, row) => sum + row.tokens, 0);
  const groupedSessions = rows.reduce((sum, row) => sum + row.sessions, 0);
  const showDateColumn = filters.dateGrouping !== "none";
  const showProjectColumn = filters.projectGrouping === "project";
  const hasScopeColumn = !showDateColumn && !showProjectColumn;
  const blankCells = Array.from({ length: heatmap.leadingBlanks }, (_, index) => index);
  const tableColumnCount =
    7 + Number(showDateColumn) + Number(showProjectColumn) + Number(hasScopeColumn);

  return (
    <div className="statistics-page">
      <div className="statistics-page__header">
        <div>
          <h1 className="statistics-page__title">Token Statistics</h1>
          <div className="statistics-page__subtitle">
            {sessions.length} sessions, {formatTokens(totalBreakdown.total_tokens)} tokens indexed
          </div>
        </div>
        {loading && <div className="statistics-page__loading">Refreshing...</div>}
      </div>

      <TokenBreakdown totals={totalBreakdown} />
      <ComparisonGrid comparisons={comparisons} />

      <section className="statistics-section" aria-labelledby="year-heatmap-title">
        <div className="statistics-section__header">
          <div>
            <h2 id="year-heatmap-title" className="statistics-section__title">
              Daily Usage
            </h2>
            <div className="statistics-section__meta">
              {formatTokens(yearTokens)} tokens in {selectedYear}
            </div>
          </div>
          <label className="statistics-field statistics-field--compact" htmlFor="statistics-year">
            <span className="statistics-field__label">Year</span>
            <select
              id="statistics-year"
              aria-label="Year"
              className="statistics-field__control"
              value={selectedYear}
              onChange={(event) => setSelectedYear(Number(event.target.value))}
            >
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="statistics-heatmap" aria-label={`Daily token usage for ${selectedYear}`}>
          <div
            className="statistics-heatmap__months"
            style={{ gridTemplateColumns: `repeat(${heatmap.weekCount}, 11px)` }}
          >
            {heatmap.monthLabels.map((label) => (
              <span
                key={`${label.month}-${label.column}`}
                className="statistics-heatmap__month"
                style={{ gridColumn: label.column }}
              >
                {label.month}
              </span>
            ))}
          </div>
          <div className="statistics-heatmap__body">
            <div className="statistics-heatmap__weekdays">
              {weekdayLabels.map((day) => (
                <span key={day.key}>{day.label}</span>
              ))}
            </div>
            <div className="statistics-heatmap__grid">
              {blankCells.map((index) => (
                <span key={`blank-${index}`} className="statistics-heatmap__blank" />
              ))}
              {heatmap.days.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  className={[
                    "statistics-heatmap__day",
                    `statistics-heatmap__day--level-${day.level}`,
                    selectedDay === day.date ? "statistics-heatmap__day--selected" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  title={`${day.date}: ${day.tokens.toLocaleString()} tokens across ${day.sessions} sessions`}
                  aria-label={`${day.date}: ${day.tokens.toLocaleString()} tokens`}
                  onClick={() => setSelectedDay(day.date)}
                />
              ))}
            </div>
          </div>
          <div className="statistics-heatmap__legend" aria-hidden="true">
            <span>Less</span>
            {[0, 1, 2, 3, 4].map((level) => (
              <span
                key={level}
                className={`statistics-heatmap__legend-cell statistics-heatmap__day--level-${level}`}
              />
            ))}
            <span>More</span>
          </div>
        </div>

        {selectedDayDrilldown && <DayDrilldownPanel drilldown={selectedDayDrilldown} />}
      </section>

      <section className="statistics-section" aria-labelledby="ranked-statistics-title">
        <div className="statistics-section__header">
          <div>
            <h2 id="ranked-statistics-title" className="statistics-section__title">
              Top Usage
            </h2>
            <div className="statistics-section__meta">Ranked by total tokens</div>
          </div>
        </div>
        <div className="statistics-rank-grid">
          <RankedGroupList title="Top Projects" rows={rankings.projects} />
          <RankedSessionList title="Top Sessions" rows={rankings.sessions} metric="tokens" />
          <RankedGroupList title="Top Days" rows={rankings.days} />
          <RankedGroupList title="Top Weeks" rows={rankings.weeks} />
          <RankedGroupList title="Top Months" rows={rankings.months} />
          <RankedGroupList title="Top Models" rows={rankings.models} />
          <RankedSessionList
            title="Longest Sessions"
            rows={rankings.longestSessions}
            metric="duration"
          />
        </div>
      </section>

      <section className="statistics-section" aria-labelledby="grouped-statistics-title">
        <div className="statistics-section__header statistics-section__header--stacked">
          <div>
            <h2 id="grouped-statistics-title" className="statistics-section__title">
              Grouped Statistics
            </h2>
            <div className="statistics-section__meta">
              {formatTokens(groupedTokens)} tokens across {groupedSessions} sessions
            </div>
          </div>

          <div className="statistics-filters">
            <label className="statistics-field" htmlFor="statistics-filter-start">
              <span className="statistics-field__label">From</span>
              <input
                id="statistics-filter-start"
                aria-label="From"
                className="statistics-field__control"
                type="date"
                value={filters.startDate}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, startDate: event.target.value }))
                }
              />
            </label>
            <label className="statistics-field" htmlFor="statistics-filter-end">
              <span className="statistics-field__label">To</span>
              <input
                id="statistics-filter-end"
                aria-label="To"
                className="statistics-field__control"
                type="date"
                value={filters.endDate}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, endDate: event.target.value }))
                }
              />
            </label>
            <label className="statistics-field" htmlFor="statistics-filter-project">
              <span className="statistics-field__label">Project</span>
              <select
                id="statistics-filter-project"
                aria-label="Project"
                className="statistics-field__control"
                value={filters.project}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, project: event.target.value }))
                }
              >
                <option value="">All projects</option>
                {projectNames.map((project) => (
                  <option key={project} value={project}>
                    {project}
                  </option>
                ))}
              </select>
            </label>
            <label className="statistics-field" htmlFor="statistics-group-dates">
              <span className="statistics-field__label">Group dates</span>
              <select
                id="statistics-group-dates"
                aria-label="Group dates"
                className="statistics-field__control"
                value={filters.dateGrouping}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    dateGrouping: event.target.value as DateGrouping,
                  }))
                }
              >
                <option value="none">None</option>
                <option value="year">Year</option>
                <option value="month">Month</option>
                <option value="week">Week</option>
                <option value="date">Date</option>
              </select>
            </label>
            <label className="statistics-field" htmlFor="statistics-group-projects">
              <span className="statistics-field__label">Group projects</span>
              <select
                id="statistics-group-projects"
                aria-label="Group projects"
                className="statistics-field__control"
                value={filters.projectGrouping}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    projectGrouping: event.target.value as ProjectGrouping,
                  }))
                }
              >
                <option value="none">None</option>
                <option value="project">Project</option>
              </select>
            </label>
            <button
              type="button"
              className="statistics-filters__reset"
              onClick={() => setFilters(defaultFilters)}
            >
              Reset
            </button>
          </div>
        </div>

        <div className="statistics-table-wrap">
          <table className="statistics-table">
            <thead>
              <tr>
                {hasScopeColumn && <th>Scope</th>}
                {showDateColumn && <th>Date group</th>}
                {showProjectColumn && <th>Project</th>}
                <th>Sessions</th>
                <th>Input</th>
                <th>Cached</th>
                <th>Output</th>
                <th>Reasoning</th>
                <th>Total</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={tableColumnCount} className="statistics-table__empty">
                    No token usage matches the selected filters
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.key}>
                  {hasScopeColumn && <td>All usage</td>}
                  {showDateColumn && (
                    <td>{formatDateGroupLabel(row.dateGroup, filters.dateGrouping)}</td>
                  )}
                  {showProjectColumn && <td>{row.project ?? "All projects"}</td>}
                  <td>{row.sessions.toLocaleString()}</td>
                  <td>{row.totals.input_tokens.toLocaleString()}</td>
                  <td>{row.totals.cached_input_tokens.toLocaleString()}</td>
                  <td>{row.totals.output_tokens.toLocaleString()}</td>
                  <td>{row.totals.reasoning_output_tokens.toLocaleString()}</td>
                  <td className="statistics-table__tokens">{row.tokens.toLocaleString()}</td>
                  <td>{formatShare(row.tokens, groupedTokens)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function TokenBreakdown({ totals }: { totals: TokenTotals }) {
  const items = [
    { label: "Total", value: totals.total_tokens },
    { label: "Input", value: totals.input_tokens },
    { label: "Cached Input", value: totals.cached_input_tokens },
    { label: "Output", value: totals.output_tokens },
    { label: "Reasoning", value: totals.reasoning_output_tokens },
  ];

  return (
    <section className="statistics-summary" aria-label="Token breakdown">
      {items.map((item) => (
        <div key={item.label} className="statistics-summary__item">
          <span className="statistics-summary__label">{item.label}</span>
          <span className="statistics-summary__value">{formatTokens(item.value)}</span>
        </div>
      ))}
    </section>
  );
}

function ComparisonGrid({ comparisons }: { comparisons: PeriodComparison[] }) {
  return (
    <section className="statistics-comparisons" aria-label="Period comparisons">
      {comparisons.map((comparison) => (
        <div key={comparison.id} className="statistics-comparison">
          <div className="statistics-comparison__label">{comparison.label}</div>
          <div className="statistics-comparison__value">{comparison.currentShare.toFixed(1)}%</div>
          <div className="statistics-comparison__meta">
            {formatTokens(comparison.currentTokens)} of all tokens
          </div>
          <div className={comparisonDeltaClass(comparison.deltaShare)}>
            {formatSignedPercent(comparison.deltaShare)} pts vs previous
          </div>
          <div className="statistics-comparison__range">
            {comparison.currentLabel} vs {comparison.previousLabel}
          </div>
        </div>
      ))}
    </section>
  );
}

function DayDrilldownPanel({ drilldown }: { drilldown: DayDrilldown }) {
  return (
    <div className="statistics-drilldown">
      <div className="statistics-drilldown__header">
        <div>
          <h3 className="statistics-drilldown__title">{drilldown.date}</h3>
          <div className="statistics-section__meta">
            {formatTokens(drilldown.totals.total_tokens)} tokens, {drilldown.sessions.length}{" "}
            sessions shown
          </div>
        </div>
        <div className="statistics-drilldown__totals">
          <span>in {formatTokens(drilldown.totals.input_tokens)}</span>
          <span>cache {formatTokens(drilldown.totals.cached_input_tokens)}</span>
          <span>out {formatTokens(drilldown.totals.output_tokens)}</span>
          <span>reasoning {formatTokens(drilldown.totals.reasoning_output_tokens)}</span>
        </div>
      </div>

      <div className="statistics-drilldown__grid">
        <RankedSessionList
          title="Sessions From This Day"
          rows={drilldown.sessions}
          metric="tokens"
        />
        <RankedSessionList
          title="Top Expensive Sessions"
          rows={drilldown.topSessions}
          metric="tokens"
        />
        <RankedGroupList title="Projects Used" rows={drilldown.projects} />
        <RankedGroupList title="Model Breakdown" rows={drilldown.modelBreakdown} />
      </div>
    </div>
  );
}

function RankedGroupList({ title, rows }: { title: string; rows: RankedGroup[] }) {
  return (
    <div className="statistics-rank">
      <h3 className="statistics-rank__title">{title}</h3>
      {rows.length === 0 && <div className="statistics-rank__empty">No data</div>}
      {rows.map((row) => (
        <div key={row.key} className="statistics-rank__row">
          <div className="statistics-rank__main">
            <span className="statistics-rank__label">{row.label}</span>
            <span className="statistics-rank__meta">{row.sessions} sessions</span>
          </div>
          <span className="statistics-rank__value">{formatTokens(row.tokens)}</span>
        </div>
      ))}
    </div>
  );
}

function RankedSessionList({
  title,
  rows,
  metric,
}: {
  title: string;
  rows: RankedSession[];
  metric: "tokens" | "duration";
}) {
  return (
    <div className="statistics-rank">
      <h3 className="statistics-rank__title">{title}</h3>
      {rows.length === 0 && <div className="statistics-rank__empty">No data</div>}
      {rows.map((row) => (
        <div key={row.session.path} className="statistics-rank__row">
          <div className="statistics-rank__main">
            <span className="statistics-rank__label">{row.label}</span>
            <span className="statistics-rank__meta">
              {row.project} · {row.model} · {formatExactTime(row.session.start_time)}
            </span>
          </div>
          <span className="statistics-rank__value">
            {metric === "duration" ? formatDuration(row.durationMs ?? 0) : formatTokens(row.tokens)}
          </span>
        </div>
      ))}
    </div>
  );
}

function formatShare(tokens: number, total: number): string {
  if (total <= 0) return "0%";
  return `${((tokens / total) * 100).toFixed(1)}%`;
}

function formatSignedPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}`;
}

function comparisonDeltaClass(delta: number): string {
  if (delta > 0) return "statistics-comparison__delta statistics-comparison__delta--up";
  if (delta < 0) return "statistics-comparison__delta statistics-comparison__delta--down";
  return "statistics-comparison__delta";
}
