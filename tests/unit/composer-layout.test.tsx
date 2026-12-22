import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/Toast";
import { useUIStore } from "@/stores/ui";
import { useEnhanceViewStore, type EnhanceView } from "@/stores/enhance-view";

/**
 * The composer's order (ADR-0019): the prompt first, then what to do with it.
 *
 * The field used to open under a header, an ornament, the mode grid and two
 * settings rails, two thirds of the way down a phone. DOM order is the thing
 * pinned, because it is what the eye, the tab key and a screen reader share.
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
  TransformationDiff: () => null,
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
    targetModel: "opus_5_5",
    thinkingLevel: null,
    reformatFormat: null,
    dialTipSeen: true,
  });
});

describe("composer order", () => {
  it("runs prompt, ways in, modes, model and thinking, ENHANCE", () => {
    render(tree());
    expect(
      inOrder(
        field(),
        screen.getByRole("button", { name: "Paste from clipboard" }),
        screen.getByRole("button", { name: "Try a template" }),
        screen.getByRole("button", { name: "Attach media" }),
        screen.getByRole("radiogroup", { name: "Enhancement mode" }),
        screen.getByRole("button", { name: /^Target model:/ }),
        screen.getByRole("slider", { name: "Thinking depth" }),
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

  it("stays for a finished result after the draft was emptied by hand", () => {
    useEnhanceViewStore.setState({
      view: {
        submitted: { input: "x", mode: "polish", target: "opus_5_5" },
        result: { output: "y" },
      } as unknown as EnhanceView,
    });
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
