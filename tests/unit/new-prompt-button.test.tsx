import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/Toast";
import { isDraftsView, parseLibraryParams } from "@/lib/library/paging";

const routerMock = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

const draftActions = vi.hoisted(() => ({
  // Typed to the action's full result shape, not inferred from the happy path —
  // otherwise the failure cases below don't typecheck.
  saveDraftAction: vi.fn(
    async (): Promise<{
      ok: boolean;
      draftId?: string;
      error?: string;
      unavailable?: boolean;
    }> => ({ ok: true, draftId: "d1" }),
  ),
}));
vi.mock("@/lib/drafts/actions", () => draftActions);

import { NewPromptButton } from "@/components/nav/NewPromptButton";
import { useUIStore } from "@/stores/ui";

function renderButton() {
  return render(
    <ToastProvider>
      <NewPromptButton />
    </ToastProvider>,
  );
}

const button = () => screen.getByRole("button", { name: "New prompt" });

beforeEach(() => {
  vi.clearAllMocks();
  draftActions.saveDraftAction.mockResolvedValue({ ok: true, draftId: "d1" });
  useUIStore.setState({
    editorDraft: "",
    targetModel: "opus_5_6",
    activeMode: "clarify",
  });
});

describe("Library drafts view", () => {
  it("parses view=drafts and is distinguishable from prompt views", () => {
    expect(parseLibraryParams({ view: "drafts" }).view).toBe("drafts");
    expect(isDraftsView(parseLibraryParams({ view: "drafts" }))).toBe(true);
    // The prompt views must NOT read as drafts — queryLibraryPage is skipped
    // on the strength of this predicate, so a false positive would blank the
    // library and a false negative would list prompts under "Drafts".
    for (const view of ["all", "favorites", "archived", undefined]) {
      expect(isDraftsView(parseLibraryParams(view ? { view } : {}))).toBe(false);
    }
  });
});

describe("New prompt button", () => {
  it("goes straight to the composer when there is nothing to lose", () => {
    renderButton();
    fireEvent.click(button());
    expect(routerMock.push).toHaveBeenCalledWith("/enhance");
    // No dialog in front of a one-tap action that cannot cost anything.
    expect(screen.queryByText("Save this draft?")).toBeNull();
  });

  it("asks before destroying an in-progress draft", () => {
    useUIStore.setState({ editorDraft: "half-written prompt" });
    renderButton();
    fireEvent.click(button());
    expect(screen.getByText("Save this draft?")).toBeTruthy();
    expect(routerMock.push).not.toHaveBeenCalled();
    expect(useUIStore.getState().editorDraft).toBe("half-written prompt");
  });

  it("saves the whole composer state, then clears and navigates", async () => {
    useUIStore.setState({
      editorDraft: "keep me",
      targetModel: "sonnet_5_6",
      activeMode: "expand",
      thinkingLevel: "high",
    });
    renderButton();
    fireEvent.click(button());
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await vi.waitFor(() =>
      expect(draftActions.saveDraftAction).toHaveBeenCalledWith({
        body: "keep me",
        target: "sonnet_5_6",
        mode: "expand",
        // Resuming into a different model would change what the user gets
        // back, so the target's dial rides along with the body.
        thinkingLevel: "high",
      }),
    );
    await vi.waitFor(() => expect(useUIStore.getState().editorDraft).toBe(""));
    expect(routerMock.push).toHaveBeenCalledWith("/enhance");
  });

  it("KEEPS the draft when the save fails", async () => {
    // The worst outcome available here is destroying the work the user just
    // asked to preserve. A failed save must not navigate either.
    draftActions.saveDraftAction.mockResolvedValue({
      ok: false,
      error: "Couldn't save that draft.",
    });
    useUIStore.setState({ editorDraft: "precious" });
    renderButton();
    fireEvent.click(button());
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await vi.waitFor(() => expect(draftActions.saveDraftAction).toHaveBeenCalled());
    expect(useUIStore.getState().editorDraft).toBe("precious");
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("treats a missing drafts table as a failed save, not a successful one", async () => {
    draftActions.saveDraftAction.mockResolvedValue({ ok: false, unavailable: true });
    useUIStore.setState({ editorDraft: "precious" });
    renderButton();
    fireEvent.click(button());
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await vi.waitFor(() => expect(draftActions.saveDraftAction).toHaveBeenCalled());
    expect(useUIStore.getState().editorDraft).toBe("precious");
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("discards undoably — there is no server copy to fall back on", async () => {
    useUIStore.setState({ editorDraft: "throwaway" });
    renderButton();
    fireEvent.click(button());
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));

    await vi.waitFor(() => expect(useUIStore.getState().editorDraft).toBe(""));
    expect(draftActions.saveDraftAction).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(useUIStore.getState().editorDraft).toBe("throwaway");
  });

  it("cancel leaves everything exactly as it was", () => {
    useUIStore.setState({ editorDraft: "untouched" });
    renderButton();
    fireEvent.click(button());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(useUIStore.getState().editorDraft).toBe("untouched");
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("is a full-size target in the bar, never floating over the page", () => {
    renderButton();
    const cls = button().className;
    expect(cls).toContain("h-11 w-11");
    expect(cls).not.toMatch(/\b(fixed|absolute|sticky)\b/);
    // A utility shadow would outrank the base focus ring and erase it.
    expect(cls).not.toMatch(/\bshadow-/);
  });
});
