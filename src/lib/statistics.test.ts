import { describe, expect, it } from "vitest";
import type { CodexSessionInfo } from "../../shared/types";
import {
  buildDayDrilldown,
  buildPeriodComparisons,
  buildRankedGroups,
  buildTokenGroupRows,
  buildYearHeatmap,
  dateKeyFromSession,
  getAvailableYears,
  projectNameFromSession,
  sumTokenTotals,
} from "./statistics";

function makeSession(overrides: Partial<CodexSessionInfo> = {}): CodexSessionInfo {
  return {
    id: "session-1",
    path: "/sessions/2026/05/26/rollout.jsonl",
    cwd: "/Users/user/codex-trace",
    git_branch: null,
    originator: null,
    model: "gpt-5",
    cli_version: null,
    thread_name: null,
    turn_count: 1,
    start_time: "2026-05-26T10:00:00Z",
    end_time: null,
    input_tokens: 60,
    cached_input_tokens: 10,
    output_tokens: 30,
    reasoning_output_tokens: 5,
    total_tokens: 100,
    is_ongoing: false,
    is_external_worker: false,
    is_inline_worker: false,
    worker_nickname: null,
    worker_role: null,
    spawned_worker_ids: [],
    date_group: "2026/05/26",
    ai_title: null,
    is_headless: false,
    ...overrides,
  };
}

describe("statistics helpers", () => {
  it("uses the last cwd folder as the project name", () => {
    expect(projectNameFromSession(makeSession({ cwd: "C:\\Users\\me\\IdeaProjects\\app" }))).toBe(
      "app",
    );
  });

  it("uses date_group as the stable day key", () => {
    expect(dateKeyFromSession(makeSession({ date_group: "2026/01/03" }))).toBe("2026-01-03");
  });

  it("returns available years newest first", () => {
    expect(
      getAvailableYears([
        makeSession({ date_group: "2025/12/31" }),
        makeSession({ date_group: "2026/01/01" }),
      ]),
    ).toEqual([2026, 2025]);
  });

  it("builds daily heatmap totals for the selected year", () => {
    const heatmap = buildYearHeatmap(
      [
        makeSession({ date_group: "2026/05/26", total_tokens: 200 }),
        makeSession({ date_group: "2026/05/26", total_tokens: 300 }),
        makeSession({ date_group: "2026/05/27", total_tokens: 100 }),
      ],
      2026,
    );

    const may26 = heatmap.days.find((day) => day.date === "2026-05-26");
    const may27 = heatmap.days.find((day) => day.date === "2026-05-27");

    expect(may26?.tokens).toBe(500);
    expect(may26?.sessions).toBe(2);
    expect(may26?.level).toBe(4);
    expect(may27?.level).toBe(1);
  });

  it("filters and groups token usage by date and project independently", () => {
    const rows = buildTokenGroupRows(
      [
        makeSession({
          id: "a",
          cwd: "/repo/app",
          date_group: "2026/05/26",
          total_tokens: 200,
        }),
        makeSession({
          id: "b",
          cwd: "/repo/api",
          date_group: "2026/05/26",
          total_tokens: 50,
        }),
        makeSession({
          id: "c",
          cwd: "/repo/app",
          date_group: "2026/06/01",
          total_tokens: 100,
        }),
      ],
      {
        startDate: "2026-05-01",
        endDate: "2026-05-31",
        project: "app",
        dateGrouping: "date",
        projectGrouping: "project",
      },
    );

    expect(rows).toEqual([
      {
        key: "2026-05-26|app",
        dateGroup: "2026-05-26",
        project: "app",
        totals: {
          input_tokens: 60,
          cached_input_tokens: 10,
          output_tokens: 30,
          reasoning_output_tokens: 5,
          total_tokens: 200,
        },
        tokens: 200,
        sessions: 1,
      },
    ]);
  });

  it("sums token breakdown fields while preserving total tokens", () => {
    expect(
      sumTokenTotals([
        makeSession({
          input_tokens: 100,
          cached_input_tokens: 20,
          output_tokens: 40,
          total_tokens: 140,
        }),
        makeSession({
          input_tokens: 50,
          cached_input_tokens: 10,
          output_tokens: 25,
          reasoning_output_tokens: 5,
          total_tokens: 80,
        }),
      ]),
    ).toEqual({
      input_tokens: 150,
      cached_input_tokens: 30,
      output_tokens: 65,
      reasoning_output_tokens: 10,
      total_tokens: 220,
    });
  });

  it("builds day drilldown data for sessions, projects, tokens, and models", () => {
    const drilldown = buildDayDrilldown(
      [
        makeSession({ id: "a", cwd: "/repo/app", model: "gpt-5", total_tokens: 200 }),
        makeSession({ id: "b", cwd: "/repo/api", model: "o4-mini", total_tokens: 50 }),
        makeSession({ id: "c", cwd: "/repo/app", date_group: "2026/05/27", total_tokens: 100 }),
      ],
      "2026-05-26",
    );

    expect(drilldown.sessions).toHaveLength(2);
    expect(drilldown.projects.map((project) => project.label)).toEqual(["app", "api"]);
    expect(drilldown.modelBreakdown.map((model) => model.label)).toEqual(["gpt-5", "o4-mini"]);
    expect(drilldown.totals.total_tokens).toBe(250);
  });

  it("ranks groups by token usage", () => {
    const rows = buildRankedGroups(
      [
        makeSession({ cwd: "/repo/app", total_tokens: 100 }),
        makeSession({ cwd: "/repo/api", total_tokens: 300 }),
      ],
      "project",
    );

    expect(rows.map((row) => row.label)).toEqual(["api", "app"]);
  });

  it("compares default and selected ranges as shares of all tokens", () => {
    const comparisons = buildPeriodComparisons(
      [
        makeSession({ date_group: "2026/05/25", total_tokens: 100 }),
        makeSession({ date_group: "2026/05/18", total_tokens: 50 }),
        makeSession({ date_group: "2026/05/01", total_tokens: 50 }),
      ],
      { startDate: "2026-05-25", endDate: "2026-05-25" },
      new Date("2026-05-27T12:00:00Z"),
    );

    const week = comparisons.find((comparison) => comparison.id === "week");
    const selected = comparisons.find((comparison) => comparison.id === "selected");

    expect(week?.currentShare).toBe(50);
    expect(week?.previousShare).toBe(25);
    expect(selected?.currentTokens).toBe(100);
    expect(selected?.previousTokens).toBe(0);
  });
});
