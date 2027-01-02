import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/Toast";
import { useUIStore } from "@/stores/ui";
import { useEnhanceViewStore } from "@/stores/enhance-view";
import type { EnhanceRequest } from "@/lib/enhance/use-enhance";

/**
 * The thinking slider as the composer wires it (ADR-0024): what it stores, what
 * it sends, and how it sits beside the model control. How it drags is
 * stop-slider.test.tsx's.
 */
const mockMutation = {
  isPending: false,
  isError: false as boolean,
  error: null as unknown,
  stream: {
    active: false,
    step: "waiting",
    partialOutput: "",
    tokenIn: 0,
    tokenOut: 0,
    costUsd: 0,
  },
  mutate: vi.fn(),
  reset: vi.fn(),
};
vi.mock("@/lib/enhance/use-enhance", () => ({ useEnhance: () => mockMutation }));
vi.mock("@/components/media/AttachmentTray", () => ({ AttachmentTray: () => null }));
vi.mock("@/components/diff/TransformationDiff", () => ({
  TransformationDiff: () => null,
}));
// Mounted whenever a test puts the mutation in flight; its scroll-into-view
// effect wants matchMedia, which this jsdom setup doesn't provide — and the
// rail tests assert on the overlay, never on the streaming surface itself.
vi.mock("@/components/diff/StreamingResult", () => ({
  StreamingResult: () => null,
}));

import { EnhanceComposer } from "@/components/editor/EnhanceComposer";

function renderComposer() {
  return render(
    <ToastProvider>
      <EnhanceComposer />
    </ToastProvider>,
  );
}

function submit(text = "deepen this") {
  fireEvent.change(screen.getByLabelText("Prompt input"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: /enhance/i }));
  return mockMutation.mutate.mock.calls.at(-1)![0] as EnhanceRequest;
}

const thinkingTrigger = () => screen.getByRole("slider", { name: "Thinking depth" });
const autoSwitch = () => screen.getByRole("switch", { name: "Auto thinking depth" });
/** The printed level, or null when Auto has folded it away. */
const printed = () => {
  const reading = document.querySelector("[data-dial-reading]")!;
  return reading.hasAttribute("data-auto")
    ? null
    : reading.querySelector("[data-dial-level]")!.textContent;
};
const targetTrigger = () => screen.getByRole("button", { name: /^Target model:/ });

beforeEach(() => {
  useEnhanceViewStore.setState({ view: null });
  vi.clearAllMocks();
  // Tests may put the mock mutation in flight; start each one at rest.
  mockMutation.isPending = false;
  mockMutation.stream.active = false;
  useUIStore.setState({
    editorDraft: "",
    activeMode: "polish",
    autoTarget: false,
    targetModel: "opus_5_6",
    thinkingLevel: null,
  });
});

describe("the thinking slider's place in the composer", () => {
  it("prints the level at the model's size, on the model's line", () => {
    const { container } = renderComposer();
    const line = container.querySelector("[data-composer-options]")!;
    const word = container.querySelector("[data-dial-level]")!.closest("p")!;
    for (const el of [targetTrigger(), thinkingTrigger(), word]) {
      expect(line.contains(el)).toBe(true);
    }
    const sizes = (el: Element) =>
      el.className.match(/(?:min-\[390px\]:)?text-(?:\[[\d.]+rem\]|base)/g);
    expect(sizes(word)).toHaveLength(2);
    expect(sizes(word)).toEqual(sizes(targetTrigger()));
    // The model's name yields, never the level.
    expect(line.className).toContain("grid-cols-[minmax(0,1fr)_auto]");
    expect(thinkingTrigger().parentElement!.className).toContain("col-span-2");
  });

  it("uses no native form control (the iOS 16px floor)", () => {
    const { container } = renderComposer();
    expect(container.querySelector("select")).toBeNull();
    expect(container.querySelector("input[type=range]")).toBeNull();
  });

  it("opens nothing: a tap sets the level in place", () => {
    renderComposer();
    const before = document.body.children.length;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 426, 26),
    );
    // 426px wide, so 400px of travel from 13: High is two thirds along it.
    const tap = { pointerId: 1, clientX: 280, clientY: 20, button: 0 };
    fireEvent.pointerDown(thinkingTrigger(), tap);
    expect(document.body.children.length).toBe(before);
    fireEvent.pointerUp(thinkingTrigger(), tap);
    vi.restoreAllMocks();
    expect(document.body.children.length).toBe(before);
    expect(useUIStore.getState().thinkingLevel).toBe("high");
  });

  it("changes the word during a drag and stores nothing until release", () => {
    renderComposer();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 426, 26),
    );
    const at = (clientX: number) => ({ pointerId: 1, clientX, clientY: 20, button: 0 });
    expect(printed()).toBeNull();
    fireEvent.pointerDown(thinkingTrigger(), at(13));
    fireEvent.pointerMove(thinkingTrigger(), at(290));
    expect(printed()).toBe("High");
    expect(useUIStore.getState().thinkingLevel).toBeNull();
    fireEvent.pointerCancel(thinkingTrigger(), at(290));
    expect(printed()).toBeNull();
    vi.restoreAllMocks();
  });
});

describe("the thinking level", () => {
  it("shows Auto until a depth is picked, then the chosen label", () => {
    const { rerender } = renderComposer();
    expect(thinkingTrigger()).toHaveAttribute("aria-valuetext", "Auto");
    expect(autoSwitch()).toHaveAttribute("aria-checked", "true");
    useUIStore.setState({ thinkingLevel: "max" });
    rerender(
      <ToastProvider>
        <EnhanceComposer />
      </ToastProvider>,
    );
    expect(thinkingTrigger().getAttribute("aria-valuetext")).toMatch(/^Max/);
    expect(autoSwitch()).toHaveAttribute("aria-checked", "false");
  });

  it("steps the ladder on the arrow keys, stores it, and sends it", () => {
    // The keyboard path is what retired the sheet: the whole ladder is on
    // the control, so reaching a value never requires opening anything.
    renderComposer();
    // Auto is not a rung. The first step leaves it for Medium.
    fireEvent.keyDown(thinkingTrigger(), { key: "ArrowRight" });
    expect(useUIStore.getState().thinkingLevel).toBe("medium");
    fireEvent.keyDown(thinkingTrigger(), { key: "ArrowRight" });
    expect(useUIStore.getState().thinkingLevel).toBe("high");
    expect(submit().thinkingLevel).toBe("high");
  });

  it("jumps the ends with Home/End and clamps past them", () => {
    renderComposer();
    fireEvent.keyDown(thinkingTrigger(), { key: "End" });
    expect(useUIStore.getState().thinkingLevel).toBe("max");
    // Already at the top: another step is a no-op, not an overflow.
    fireEvent.keyDown(thinkingTrigger(), { key: "ArrowRight" });
    expect(useUIStore.getState().thinkingLevel).toBe("max");
    fireEvent.keyDown(thinkingTrigger(), { key: "Home" });
    expect(useUIStore.getState().thinkingLevel).toBe("low");
  });

  it("clears back to Auto, which sends no level at all", () => {
    useUIStore.setState({ thinkingLevel: "low" });
    renderComposer();
    fireEvent.click(autoSwitch());
    expect(useUIStore.getState().thinkingLevel).toBeNull();
    expect(submit()).not.toHaveProperty("thinkingLevel");
  });

  it("goes back from Auto to the level it came from", () => {
    useUIStore.setState({ thinkingLevel: "high" });
    renderComposer();
    fireEvent.click(autoSwitch());
    expect(useUIStore.getState().thinkingLevel).toBeNull();
    fireEvent.click(autoSwitch());
    expect(useUIStore.getState().thinkingLevel).toBe("high");
  });

  it("prints the stored level", () => {
    useUIStore.setState({ thinkingLevel: "max" });
    renderComposer();
    expect(printed()).toBe("Max");
    act(() => useUIStore.setState({ thinkingLevel: "high" }));
    expect(printed()).toBe("High");
    // The switch says Auto, so the word does not say it again.
    act(() => useUIStore.setState({ thinkingLevel: null }));
    expect(printed()).toBeNull();
  });

  it("offers the SAME ladder for every model", () => {
    // ADR-0018: one four-stop ladder, whatever the target. Every model tops
    // out at Max and starts at Low; the ADAPTER translates.
    const { rerender } = renderComposer();
    fireEvent.keyDown(thinkingTrigger(), { key: "End" });
    expect(thinkingTrigger().getAttribute("aria-valuetext")).toMatch(/^Max/);
    expect(thinkingTrigger().getAttribute("aria-valuemax")).toBe("3");

    for (const targetModel of ["gpt_6_3_astra", "haiku_5_5", "gpt_6_luna"] as const) {
      useUIStore.setState({ targetModel });
      rerender(
        <ToastProvider>
          <EnhanceComposer />
        </ToastProvider>,
      );
      // The level SURVIVES the switch — the dial no longer forgets per model.
      expect(thinkingTrigger().getAttribute("aria-valuemax")).toBe("3");
      expect(thinkingTrigger().getAttribute("aria-valuetext")).toMatch(/^Max/);
      expect(submit().thinkingLevel).toBe("max");
    }
  });

  it("keeps the dial under Auto", () => {
    useUIStore.setState({ autoTarget: true });
    renderComposer();
    expect(thinkingTrigger()).toBeInTheDocument();
    fireEvent.keyDown(thinkingTrigger(), { key: "ArrowRight" });
    fireEvent.keyDown(thinkingTrigger(), { key: "ArrowRight" });
    const req = submit();
    expect(req.auto).toBe(true);
    expect(req.thinkingLevel).toBe("high");
  });

  it("drops a failed run's error when the model, mode or routing changes", () => {
    // "GPT request failed: 401" must not keep sitting under a composer
    // now aimed at Opus — a setting that hangs around past its relevance
    // (owner, 2026-09-11). The mutation's error state resets on the change.
    mockMutation.isError = true;
    mockMutation.error = { message: "GPT request failed: 401", status: 502 };
    useUIStore.setState({ targetModel: "gpt_6_2_sol" });
    renderComposer();
    expect(screen.getByRole("alert")).toHaveTextContent("GPT request failed");
    expect(mockMutation.reset).not.toHaveBeenCalled();
    act(() => useUIStore.setState({ targetModel: "opus_5_6" }));
    expect(mockMutation.reset).toHaveBeenCalledTimes(1);
    mockMutation.isError = false;
    mockMutation.error = null;
  });
});

describe("the prompt field (2026-09 form pass)", () => {
  it("counts the draft against the route's own ceiling and disables ENHANCE past it", () => {
    renderComposer();
    const field = screen.getByLabelText("Prompt input");
    // Below a third of the limit the count stays out of the way.
    fireEvent.change(field, { target: { value: "short" } });
    expect(document.querySelector("[data-composer-chars]")).toBeNull();
    // Approaching it, the count appears against the SAME number the route
    // 413s on…
    fireEvent.change(field, { target: { value: "x".repeat(7_000) } });
    expect(document.querySelector("[data-composer-chars]")!.textContent).toContain(
      "7,000 / 20,000",
    );
    expect(screen.getByRole("button", { name: /enhance/i })).toBeEnabled();
    // …and past it the primary disables and nothing is sent.
    fireEvent.change(field, { target: { value: "x".repeat(20_001) } });
    expect(document.querySelector("[data-composer-chars]")!.className).toContain(
      "text-flare",
    );
    expect(screen.getByRole("button", { name: /enhance/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /enhance/i }));
    expect(mockMutation.mutate).not.toHaveBeenCalled();
  });

  it("runs on ⌘/Ctrl+Enter and keeps plain Enter as a newline", () => {
    renderComposer();
    const field = screen.getByLabelText("Prompt input");
    fireEvent.change(field, { target: { value: "make this better" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(mockMutation.mutate).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Enter", metaKey: true });
    expect(mockMutation.mutate).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
    expect(mockMutation.mutate).toHaveBeenCalledTimes(2);
  });

  it("sizes itself to its content instead of a fixed eight rows", () => {
    // The field grows with the draft between a floor and a viewport cap
    // (measured, not guessed) and never carries a drag handle that would
    // fight the measurement.
    renderComposer();
    const field = screen.getByLabelText("Prompt input") as HTMLTextAreaElement;
    expect(field.className).toContain("resize-none");
    expect(field.className).not.toContain("resize-y");
    // A MINIMUM, because the field also stretches to fill the page.
    expect(Number.parseFloat(field.style.minHeight)).toBeGreaterThanOrEqual(96);
    expect(field.className).toContain("flex-1");
  });

  it("keeps the action rail sticky above the bottom nav, outside any scroll container", () => {
    // A long draft used to push ENHANCE a screen below the field. The rail
    // sticks to the page scroll, which only works while no ancestor inside the
    // composer is a scroll container — `overflow-hidden` makes one, and
    // `overflow-clip` does not.
    const { container } = renderComposer();
    const rail = container.querySelector<HTMLElement>("[data-composer-rail]")!;
    expect(rail.className).toContain("sticky");
    expect(rail.style.bottom).toContain("--bottom-nav-h");
    // Opaque: it can float over the controls above it.
    expect(rail.className).toContain("bar-ground");
    for (let el = rail.parentElement; el && el !== container; el = el.parentElement) {
      expect(el.className).not.toMatch(/overflow-(hidden|auto|scroll)/);
    }
  });
});
