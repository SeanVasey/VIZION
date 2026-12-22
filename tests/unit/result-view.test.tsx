import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/Toast";
import { diffWords } from "@/lib/enhance/diff";
import type { EnhanceResponse } from "@/lib/enhance/use-enhance";

const savePromptAction = vi.fn(
  async (..._args: unknown[]): Promise<Record<string, unknown>> => ({
    ok: true,
    promptId: "p1",
  }),
);
const addVersionAction = vi.fn(async (..._args: unknown[]) => ({
  ok: true,
  promptId: "p1",
}));
vi.mock("@/lib/library/actions", () => ({
  savePromptAction: (...args: unknown[]) => savePromptAction(...args),
  addVersionAction: (...args: unknown[]) => addVersionAction(...args),
  logShareAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/pwa/outbox", () => ({
  enqueueOutbox: vi.fn(async () => {}),
}));

import { TransformationDiff } from "@/components/diff/TransformationDiff";

function makeResult(
  input: string,
  output: string,
  extra: Partial<EnhanceResponse> = {},
): EnhanceResponse {
  return {
    output,
    rationale: "Tightened the ask.",
    diff: diffWords(input, output),
    tokenIn: 10,
    tokenOut: 20,
    modelUsed: "test-model",
    costUsd: 0.001,
    usage: { todayCost: 0.01, capUsd: 2 },
    ...extra,
  };
}

let clipboardWrite: ReturnType<typeof vi.fn>;

// Global stubs must be torn down even when a test fails mid-body.
afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  clipboardWrite = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: clipboardWrite },
    configurable: true,
  });
});

function renderView(props: Partial<Parameters<typeof TransformationDiff>[0]> = {}) {
  const input = props.input ?? "write a summary";
  const result = props.result ?? makeResult(input, "write a concise summary");
  return render(
    <ToastProvider>
      <TransformationDiff
        input={input}
        mode={props.mode ?? "clarify"}
        target={props.target ?? "opus_5_6"}
        result={result}
        {...props}
      />
    </ToastProvider>,
  );
}

/** Everything rarer than Copy, Save and Refine is one tap behind More. */
function more(name: string) {
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name }));
}

const shown = () => document.querySelector("[data-result-side]")!;

describe("result view (mobile-first order)", () => {
  it("opens on the enhanced text, with what the model said after it", () => {
    renderView();
    expect(screen.getByRole("button", { name: "Enhanced" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(shown()).toHaveAttribute("data-result-side", "enhanced");
    expect(shown()).toHaveTextContent("write a concise summary");
    expect(
      shown().compareDocumentPosition(screen.getByText("What changed")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("switches to the original, losing none of it, and back", () => {
    const input = `${"lorem ipsum dolor sit amet ".repeat(30)}end`;
    renderView({ input, result: makeResult(input, `${input} improved`) });
    fireEvent.click(screen.getByRole("button", { name: "Original" }));
    expect(shown()).toHaveAttribute("data-result-side", "original");
    expect(shown().textContent).toBe(input);
    expect(screen.getByText("151 words")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Enhanced" }));
    expect(shown()).toHaveAttribute("data-result-side", "enhanced");
  });

  it("marks what was added, and stops when nearly all of it was", () => {
    // Highlighting every line of a rewrite marks nothing.
    const first = renderView();
    expect(shown().querySelector(".mark-added")).not.toBeNull();
    expect(screen.getByText("1 changed section")).toBeTruthy();
    first.unmount();
    renderView({ input: "cat", result: makeResult("cat", "an entirely new request") });
    expect(shown().querySelector(".mark-added")).toBeNull();
    expect(screen.getByText(/Mostly rewritten/)).toBeTruthy();
  });

  it("offers Edit and New only where the composer is there to take them", () => {
    const onEdit = vi.fn();
    const onNew = vi.fn();
    const first = renderView({ onEdit, onNew });
    fireEvent.click(screen.getByRole("button", { name: "New prompt" }));
    expect(onNew).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Original" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit prompt" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    first.unmount();
    renderView();
    expect(screen.queryByRole("button", { name: "New prompt" })).toBeNull();
  });

  it("surfaces a copy failure as an error toast instead of silence", async () => {
    clipboardWrite.mockRejectedValueOnce(new Error("denied"));
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    // Error toast (aria-live, no role now) — present in card + sr-only mirror.
    expect((await screen.findAllByText(/couldn't copy/i)).length).toBeGreaterThanOrEqual(
      1,
    );
  });

  it("Use as draft hands the output to onUse", () => {
    const onUse = vi.fn();
    renderView({ onUse });
    more("Use as draft");
    expect(onUse).toHaveBeenCalledWith("write a concise summary");
  });

  it("keeps the four next steps on one bar above the nav", () => {
    renderView({ onRefine: vi.fn() });
    const bar = document.querySelector<HTMLElement>("[data-result-bar]")!;
    expect(bar.className).toContain("sticky");
    expect(bar.style.bottom).toContain("--bottom-nav-h");
    expect([...bar.querySelectorAll("button")].map((b) => b.textContent)).toEqual([
      "COPY",
      "Save",
      "Refine",
      "More",
    ]);
  });

  it("renders no What-changed heading when the rationale is empty", () => {
    renderView({ result: makeResult("a", "b", { rationale: "" }) });
    expect(screen.queryByText("What changed")).toBeNull();
    // The model/cost meta line still renders regardless.
    expect(screen.getByText(/test-model/)).toBeTruthy();
  });

  it("says the explanation was cut off on a salvaged result", () => {
    renderView({ result: makeResult("a", "b", { rationale: "", salvaged: true }) });
    expect(screen.queryByText("What changed")).toBeNull();
    expect(
      screen.getByText(/explanation was cut off — the prompt above is complete/),
    ).toBeTruthy();
  });

  it("renders the assumptions card only when assumptions exist", () => {
    renderView();
    expect(screen.queryByText("Assumptions made")).toBeNull();
    renderView({
      result: makeResult("a", "b", { assumptions: ["audience is technical"] }),
    });
    expect(screen.getByText("Assumptions made")).toBeTruthy();
    expect(screen.getByText(/audience is technical/)).toBeTruthy();
  });

  it("renders targetNotes in a destination card when present", () => {
    renderView({
      mode: "expand",
      result: makeResult("a", "b c", { targetNotes: "Added XML sections." }),
    });
    expect(screen.getByText("For Opus 5.6")).toBeTruthy();
    expect(screen.getByText("Added XML sections.")).toBeTruthy();
  });

  it("states the shape-preserving honesty line for clarify/polish without notes", () => {
    renderView({ mode: "clarify" });
    expect(screen.getByText(/keeps your prompt/)).toBeTruthy();
    expect(screen.getByText(/no Opus 5.6-specific formatting was applied/)).toBeTruthy();
  });

  it("fires onRefine with the kind and the current output", () => {
    const onRefine = vi.fn();
    renderView({ onRefine });
    fireEvent.click(screen.getByRole("button", { name: "Refine" }));
    fireEvent.click(screen.getByRole("button", { name: "Make shorter" }));
    expect(onRefine).toHaveBeenCalledWith("shorter", "write a concise summary");
  });

  it("closes Refine while a refinement is pending", () => {
    renderView({ onRefine: vi.fn(), refinePending: true });
    expect(screen.getByRole("button", { name: "Refine" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Refining…");
  });
});

describe("duplicate detection at save", () => {
  it("offers Open / Save as new version instead of a second card", async () => {
    savePromptAction.mockResolvedValueOnce({
      ok: false,
      duplicate: { promptId: "p9", title: "Launch email" },
    });
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Save to library" }));
    expect(await screen.findByText(/Already in your library as/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute(
      "href",
      "/library/p9",
    );
    // findBy, not getBy: the button's label is `saving ? "Saving…" : …`, and
    // the save transition can still be pending when the duplicate banner
    // commits — so the settled label has to be waited for, not assumed. A
    // getBy here passes on an idle machine and flakes under suite load.
    fireEvent.click(await screen.findByRole("button", { name: "Save as new version" }));
    expect(addVersionAction).toHaveBeenCalledWith(
      "p9",
      expect.objectContaining({ output: "write a concise summary" }),
    );
    // Resolves into the normal saved state ("Saved" + check glyph — the mark
    // is an aria-hidden SVG now, so the match is on the text alone).
    expect(await screen.findByText(/Saved/)).toBeTruthy();
  });
});

describe("Polish per-change accept/reject", () => {
  const INPUT = "the quick fox";
  const OUTPUT = "the slow fox";

  it("shows the review list only for polish", () => {
    renderView({ mode: "clarify", input: INPUT, result: makeResult(INPUT, OUTPUT) });
    expect(screen.queryByText(/review changes/i)).toBeNull();
    renderView({ mode: "polish", input: INPUT, result: makeResult(INPUT, OUTPUT) });
    expect(screen.getByText("Review changes (1)")).toBeTruthy();
  });

  it("reverting a change makes Copy produce the reconstructed text", async () => {
    renderView({ mode: "polish", input: INPUT, result: makeResult(INPUT, OUTPUT) });
    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    expect(screen.getByText("0/1 changes kept")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(clipboardWrite).toHaveBeenCalledWith(INPUT);
    // Re-keeping restores the model output.
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(clipboardWrite).toHaveBeenLastCalledWith(OUTPUT);
  });

  it("Use as draft consumes the decision-applied output", () => {
    const onUse = vi.fn();
    renderView({
      mode: "polish",
      input: INPUT,
      result: makeResult(INPUT, OUTPUT),
      onUse,
    });
    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    more("Use as draft");
    expect(onUse).toHaveBeenCalledWith(INPUT);
  });

  it("Revert all / Keep all flip every hunk", () => {
    const input = "alpha one beta two gamma";
    const output = "alpha ONE beta TWO gamma";
    renderView({ mode: "polish", input, result: makeResult(input, output) });
    fireEvent.click(screen.getByRole("button", { name: "Revert all" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(clipboardWrite).toHaveBeenLastCalledWith(input);
    fireEvent.click(screen.getByRole("button", { name: "Keep all" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(clipboardWrite).toHaveBeenLastCalledWith(output);
  });

  it("initialRejected seeds the revert set on mount (a navigation remount)", () => {
    // The Codex P1 on PR #85: the view survives navigation but the revert
    // decisions were component state — a remount silently shipped the
    // model's fully-accepted output. The seed must survive the reset effect's
    // first run AND drive every export payload.
    renderView({
      mode: "polish",
      input: INPUT,
      result: makeResult(INPUT, OUTPUT),
      initialRejected: [0],
    });
    expect(screen.getByText("0/1 changes kept")).toBeTruthy();
    // The reverted hunk offers Keep (aria-pressed=false), not Revert.
    expect(screen.getByRole("button", { name: "Keep" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(clipboardWrite).toHaveBeenCalledWith(INPUT);
  });

  it("the initialRejected seed survives a StrictMode double-mount", () => {
    // StrictMode (on in next.config) runs mount effects setup→cleanup→setup.
    // A "skip first run" boolean gate is flipped by the first setup, so the
    // second wrongly reset the seed (a Vercel review catch on PR #85) — the
    // reset must gate on the result REFERENCE changing instead.
    render(
      <StrictMode>
        <ToastProvider>
          <TransformationDiff
            input={INPUT}
            mode="polish"
            target="opus_5_6"
            result={makeResult(INPUT, OUTPUT)}
            initialRejected={[0]}
          />
        </ToastProvider>
      </StrictMode>,
    );
    expect(screen.getByText("0/1 changes kept")).toBeTruthy();
  });

  it("reports every revert-set change through onRejectedChange", () => {
    const onRejectedChange = vi.fn();
    const input = "alpha one beta two gamma";
    const output = "alpha ONE beta TWO gamma";
    renderView({
      mode: "polish",
      input,
      result: makeResult(input, output),
      onRejectedChange,
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Revert" })[0]!);
    expect(onRejectedChange).toHaveBeenLastCalledWith(new Set([0]));
    fireEvent.click(screen.getByRole("button", { name: "Revert all" }));
    expect(onRejectedChange).toHaveBeenLastCalledWith(new Set([0, 1]));
    fireEvent.click(screen.getByRole("button", { name: "Keep all" }));
    expect(onRejectedChange).toHaveBeenLastCalledWith(new Set());
  });
});
