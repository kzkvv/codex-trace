import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { ViewToolbar } from "./ViewToolbar";

function renderToolbar(overrides: Partial<ComponentProps<typeof ViewToolbar>> = {}) {
  const props: ComponentProps<typeof ViewToolbar> = {
    view: "picker",
    hasSession: false,
    onGoToSessions: vi.fn(),
    onGoToStatistics: vi.fn(),
    onExpandAll: vi.fn(),
    onCollapseAll: vi.fn(),
    onOpenSettings: vi.fn(),
    ...overrides,
  };
  render(<ViewToolbar {...props} />);
  return props;
}

describe("ViewToolbar", () => {
  it("renders right-side navigation buttons", () => {
    renderToolbar();

    expect(screen.getByRole("button", { name: "Statistics" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sessions" })).toBeInTheDocument();
  });

  it("opens statistics and sessions from the toolbar", () => {
    const props = renderToolbar();

    fireEvent.click(screen.getByRole("button", { name: "Statistics" }));
    fireEvent.click(screen.getByRole("button", { name: "Sessions" }));

    expect(props.onGoToStatistics).toHaveBeenCalledTimes(1);
    expect(props.onGoToSessions).toHaveBeenCalledTimes(1);
  });
});
