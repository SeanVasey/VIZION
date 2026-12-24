import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/Toast";
import { useUIStore } from "@/stores/ui";
import { useEnhanceViewStore, type EnhanceView } from "@/stores/enhance-view";

/**
 * The composer's order (ADR-0021): what to do on top, the prompt under it, the
 * button at the thumb. DOM order is the thing pinned, because it is what the
 * eye, the tab key and a screen reader share.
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
vi.mock("@/components/media/AttachmentTray", () => ({
  AttachmentTray: () => <button type="button">Attach media</button>,
}));
vi.mock("@/components/diff/TransformationDiff", () => ({
  TransformationDiff: ({ onEdit }: { onEdit?: () => void }) => (
    <button type="button" data-testid="result-view" onClick={onEdit}>
      result
    </button>
  ),
}));

import { EnhanceComposer } from "@/components/editor/EnhanceComposer";

const tree = () => (
  <ToastProvider>
    <EnhanceComposer />
  </ToastProvider>
);

/** True when every element comes before the next one in the document. */
function inOrder(...els: Element[]): boolean {
  return els.every(
    (el, i) =>
      i === 0 ||
      Boolean(els[i - 1]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
  );
}

const field = () => screen.getByLabelText("Prompt input");
const enhance = () => screen.getByRole("button", { name: /enhance/i });

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, "clipboard", {
    value: { readText: vi.fn(async () => "pasted") },
    configurable: true,
  });
  useEnhanceViewStore.setState({ view: null });
  useUIStore.setState({
    editorDraft: "",
    activeMode: "polish",
    autoTarget: false,
    targetModel: "opus_5_6",
    thinkingLevel: null,
    reformatFormat: null,
  });
});

function seedResult(input: string) {
  useEnhanceViewStore.setState({
    view: {
      submitted: { input, mode: "polish", target: "opus_5_6" },
      result: { output: "y" },
    } as unknown as EnhanceView,
  });
}

describe("composer order", () => {
  it("runs modes, model and thinking, prompt, ways in, ENHANCE", () => {
    render(tree());
    expect(
      inOrder(
        screen.getByRole("radiogroup", { name: "Enhancement mode" }),
        screen.getByRole("button", { name: /^Target model:/ }),
        screen.getByRole("slider", { name: "Thinking depth" }),
        field(),
        screen.getByRole("button", { name: "Paste from clipboard" }),
        screen.getByRole("button", { name: "Try a template" }),
        screen.getByRole("button", { name: "Attach media" }),
        enhance(),
      ),
    ).toBe(true);
  });

  it("puts a mode's own options directly under the modes", () => {
    useUIStore.setState({ activeMode: "reformat" });
    render(tree());
    expect(
      inOrder(
        screen.getByRole("radiogroup", { name: "Enhancement mode" }),
        screen.getByRole("group", { name: "Output shape" }),
        screen.getByRole("button", { name: /^Target model:/ }),
      ),
    ).toBe(true);
  });

  it("makes ENHANCE the full width of the composer", () => {
    render(tree());
    expect(enhance().className).toContain("w-full");
  });
});

describe("ways into an empty prompt", () => {
  it("offers Paste without needing the field focused first", () => {
    render(tree());
    expect(field()).not.toHaveFocus();
    expect(
      screen.getByRole("button", { name: "Paste from clipboard" }),
    ).toBeInTheDocument();
  });

  it("leaves Paste out of the server render, which cannot know", () => {
    // Node has a `navigator` but no clipboard, so a render-time check gives
    // the server and the browser different trees and React discards the page.
    const html = renderToString(tree());
    expect(html).toContain("Try a template");
    expect(html).not.toContain("Paste from clipboard");
  });
});

describe("Clear", () => {
  const clear = () => screen.queryByRole("button", { name: /clear/i });

  it("is absent while there is nothing to clear", () => {
    render(tree());
    expect(clear()).toBeNull();
  });

  it("appears with a draft, beside the token estimate", () => {
    render(tree());
    fireEvent.change(field(), { target: { value: "twelve chars" } });
    expect(clear()).not.toBeNull();
    expect(screen.getByText(/≈3 tokens/)).toBeInTheDocument();
  });

  it("stays while a finished result is waiting behind the composer", () => {
    seedResult("x");
    useUIStore.setState({ editorDraft: "something new" });
    render(tree());
    expect(clear()).not.toBeNull();
  });

  it("hands a keyboard user back to the field, since the button goes away", () => {
    render(tree());
    fireEvent.change(field(), { target: { value: "gone" } });
    clear()!.focus();
    fireEvent.click(clear()!, { detail: 0 });
    expect(clear()).toBeNull();
    expect(field()).toHaveFocus();
  });
});

describe("composer and result are two screens", () => {
  it("shows the result alone while the draft is what produced it", () => {
    seedResult("same words");
    useUIStore.setState({ editorDraft: "same words" });
    render(tree());
    expect(screen.getByTestId("result-view")).toBeInTheDocument();
    expect(screen.queryByLabelText("Prompt input")).toBeNull();
  });

  it("opens on the composer when the draft has moved on", () => {
    // A prompt resumed from the library, or typed before leaving, must not
    // open hidden behind an old result.
    seedResult("old words");
    useUIStore.setState({ editorDraft: "new words" });
    render(tree());
    expect(field()).toHaveValue("new words");
    expect(screen.queryByTestId("result-view")).toBeNull();
  });

  it("goes back and forth without losing either", () => {
    seedResult("same words");
    useUIStore.setState({ editorDraft: "same words" });
    render(tree());
    fireEvent.click(screen.getByTestId("result-view")); // Edit prompt
    fireEvent.change(field(), { target: { value: "same words, more" } });
    fireEvent.click(screen.getByRole("button", { name: "Back to your result" }));
    expect(screen.getByTestId("result-view")).toBeInTheDocument();
    expect(useUIStore.getState().editorDraft).toBe("same words, more");
  });
});

describe("Thinking dial", () => {
  const dial = () => screen.queryByRole("slider", { name: "Thinking depth" });

  it("is hidden for a pinned model that has no depth to set, and keeps the level", () => {
    useUIStore.setState({ targetModel: "sonar", thinkingLevel: "high" });
    render(tree());
    expect(dial()).toBeNull();
    expect(useUIStore.getState().thinkingLevel).toBe("high");
  });

  it("shows under Auto whatever the fallback model is", () => {
    // Auto may land on a model that has one.
    useUIStore.setState({ targetModel: "sonar", autoTarget: true });
    render(tree());
    expect(dial()).not.toBeNull();
  });
});
