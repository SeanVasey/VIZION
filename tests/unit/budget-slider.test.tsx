import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/Toast";
import { useUIStore } from "@/stores/ui";
import { useEnhanceViewStore } from "@/stores/enhance-view";

/**
 * How Auto routes: Budget, Balanced, Quality, inside the model sheet under the
 * Auto card it tunes (ADR-0014, ADR-0022).
 *
 * The wire constant AUTO_PREFERENCES is quality-first; the slider shows
 * cheapest first. A drag must store the preference under the finger, not its
 * mirror image. How the slider itself drags is stop-slider.test.tsx's.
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
// effect wants matchMedia, which this jsdom setup doesn't provide — and these
// tests assert on the capsule, never on the streaming surface itself.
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

const targetTrigger = () => screen.getByRole("button", { name: /^Target model:/ });
const tuningDial = () => screen.getByRole("slider", { name: "Auto routing preference" });
const openSheet = () => {
  fireEvent.click(targetTrigger());
  return screen.getByRole("dialog", { name: "Target model" });
};

/** Drag from the current stop by `steps`. jsdom has no layout, so the track is
 *  given 400px of travel: 200px per stop. */
function drag(steps: number) {
  const box = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(0, 0, 426, 26));
  const dial = tuningDial();
  const from = 13 + 200 * Number(dial.getAttribute("aria-valuenow"));
  const at = (clientX: number) => ({ pointerId: 1, clientX, clientY: 20, button: 0 });
  fireEvent.pointerDown(dial, at(from));
  if (steps) fireEvent.pointerMove(dial, at(from + steps * 200));
  fireEvent.pointerUp(dial, at(from + steps * 200));
  box.mockRestore();
}

beforeEach(() => {
  useEnhanceViewStore.setState({ view: null });
  vi.clearAllMocks();
  // Reset here, not at the end of the test that sets it: a failing assertion
  // would otherwise leave the mutation in flight and take the rest of the
  // file down with it.
  mockMutation.isPending = false;
  mockMutation.stream.active = false;
  useUIStore.setState({
    editorDraft: "",
    activeMode: "polish",
    autoTarget: true,
    autoPreference: "balanced",
    targetModel: "opus_5_6",
    thinkingLevel: null,
  });
});
describe("where the routing slider lives", () => {
  it("sits inside the model sheet, not on the composer", () => {
    renderComposer();
    expect(screen.queryByRole("slider", { name: "Auto routing preference" })).toBeNull();
    const dialog = openSheet();
    expect(dialog.contains(tuningDial())).toBe(true);
  });

  it("still names the live preference on the model control", () => {
    // The slider is behind a sheet, so this is the only place the choice shows
    // without opening anything.
    renderComposer();
    expect(targetTrigger()).toHaveTextContent("Auto · Balanced");
    openSheet();
    drag(1);
    expect(targetTrigger()).toHaveTextContent("Auto · Quality");
    expect(screen.getByRole("dialog", { name: "Target model" })).toBeInTheDocument();
  });

  it("declares the ARIA slider contract, cheapest-first", () => {
    renderComposer();
    openSheet();
    const dial = tuningDial();
    expect(dial.getAttribute("aria-valuemin")).toBe("0");
    expect(dial.getAttribute("aria-valuemax")).toBe("2");
    expect(dial.getAttribute("aria-valuenow")).toBe("1"); // balanced, the middle
    expect(dial.getAttribute("aria-valuetext")).toBe("Balanced");
  });

  it("offers the three presets cheapest first", () => {
    renderComposer();
    openSheet();
    expect(
      [...tuningDial().querySelectorAll("[data-stop]")].map((d) =>
        d.getAttribute("data-stop"),
      ),
    ).toEqual(["budget", "balanced", "quality"]);
  });
});

describe("what it stores", () => {
  it("drags right to Quality and commits the preference under the finger", () => {
    renderComposer();
    openSheet();
    // balanced (index 1) anchors under the finger; one step right = quality.
    drag(1);
    const s = useUIStore.getState();
    expect(s.autoPreference).toBe("quality");
    // The dial tunes HOW Auto routes — and turning it is choosing Auto, the
    // shortcut the Segmented was. It never picks a MODEL.
    expect(s.autoTarget).toBe(true);
    expect(s.targetModel).toBe("opus_5_6");
  });

  it("drags left to Budget — the un-reversed mapping would land Quality", () => {
    renderComposer();
    openSheet();
    drag(-1);
    expect(useUIStore.getState().autoPreference).toBe("budget");
  });

  it("turns Auto ON when it commits from a plain-model state", () => {
    useUIStore.setState({ autoTarget: false });
    renderComposer();
    openSheet();
    drag(1);
    const s = useUIStore.getState();
    expect(s.autoTarget).toBe(true);
    expect(s.autoPreference).toBe("quality");
  });

  it("turns Auto on even when the committed stop is the one already stored", () => {
    // The default case, and the one a de-duplication guard silently broke
    // (Codex review, PR #109): Auto off, preference already Balanced, user
    // opens the dial and commits Balanced. `onChange` here is not a plain
    // setter — it also turns Auto on — so "nothing changed, skip it" dropped
    // the half that mattered. Deliberately choosing a stop is an act whether
    // or not it moves the value.
    useUIStore.setState({ autoTarget: false, autoPreference: "balanced" });
    renderComposer();
    openSheet();
    drag(0); // release on the anchor stop — no travel at all
    const s = useUIStore.getState();
    expect(s.autoTarget).toBe(true);
    expect(s.autoPreference).toBe("balanced");
  });

  it("does NOT flip Auto on from an arrow that cannot move", () => {
    // The one interaction that can fail to be a choice. A key that did
    // nothing visible must not flip a mode — so movement is checked before
    // the commit, rather than the commit checking for change.
    useUIStore.setState({ autoTarget: false, autoPreference: "quality" });
    renderComposer();
    openSheet();
    const dial = tuningDial();
    dial.focus();
    fireEvent.keyDown(dial, { key: "ArrowRight" }); // already at the top
    expect(useUIStore.getState().autoTarget).toBe(false);
    // …but a step that DOES move is a choice, and turns Auto on.
    fireEvent.keyDown(tuningDial(), { key: "ArrowLeft" });
    const s = useUIStore.getState();
    expect(s.autoTarget).toBe(true);
    expect(s.autoPreference).toBe("balanced");
  });

  it("steps on the arrow keys without disturbing the model radiogroup", () => {
    // The dial renders INSIDE the sheet's radiogroup, whose roving handler
    // claims the same arrows and would otherwise yank focus onto a model row
    // mid-adjust (Codex review, PR #96 — written for the Segmented, and more
    // load-bearing now that arrows ARE this control's whole keyboard
    // contract).
    renderComposer();
    openSheet();
    const dial = tuningDial();
    dial.focus();
    fireEvent.keyDown(dial, { key: "ArrowRight" });
    expect(useUIStore.getState().autoPreference).toBe("quality");
    expect(document.activeElement).toBe(tuningDial());
    fireEvent.keyDown(tuningDial(), { key: "Home" });
    expect(useUIStore.getState().autoPreference).toBe("budget");
    expect(document.activeElement).toBe(tuningDial());
  });
});
