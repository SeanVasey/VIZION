import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/Toast";
import { useUIStore } from "@/stores/ui";

/**
 * Attach, its help, and the storage switch.
 *
 * Attach is one of three pills under the prompt (ADR-0019). What happens to a
 * file, and whether the original is kept, sit behind the `?` beside it: the
 * words were a permanent paragraph once, and the switch a permanent chip. The
 * switch must stay reachable BEFORE anything is attached, because it applies at
 * upload time.
 */
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({ select: async () => ({ data: [], error: null }) }),
  }),
}));

import { AttachmentTray } from "@/components/media/AttachmentTray";

const BLURB = /Images are analyzed/;
const helpToggle = () =>
  screen.getByRole("button", { name: "What happens to attached media?" });
const attachButton = () => screen.getByRole("button", { name: /Attach media/ });

function renderTray() {
  return render(
    <ToastProvider>
      <AttachmentTray />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useUIStore.setState({ mediaStoreByDefault: true, targetModel: "opus_5_6" });
});

describe("attach rail", () => {
  it("keeps the capability blurb behind the ? until it is asked for", () => {
    renderTray();
    expect(screen.queryByText(BLURB)).toBeNull();
    expect(helpToggle()).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(helpToggle());
    expect(screen.getByText(BLURB)).toBeInTheDocument();
    expect(helpToggle()).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(helpToggle());
    expect(screen.queryByText(BLURB)).toBeNull();
  });

  it("points aria-controls at the panel it actually opens", () => {
    renderTray();
    fireEvent.click(helpToggle());
    const panel = document.getElementById(helpToggle().getAttribute("aria-controls")!);
    expect(panel).toContainElement(screen.getByText(BLURB));
  });

  it("closes the panel on Escape from the button that opened it", () => {
    renderTray();
    fireEvent.click(helpToggle());
    fireEvent.keyDown(helpToggle(), { key: "Escape" });
    expect(screen.queryByText(BLURB)).toBeNull();
  });

  it("gives the attach control the size of a real button, not a text link", () => {
    renderTray();
    const cls = attachButton().className;
    // `.tool-word` is where the size lives, shared with Paste and Template.
    expect(cls).toContain("tool-word");
    const css = readFileSync(join(__dirname, "../../src/styles/globals.css"), "utf8");
    const rule = /\.tool-word\s*\{([^}]*)\}/.exec(css)![1]!;
    expect(rule).toMatch(/min-height:\s*(44px|2\.75rem)/);
    expect(cls).not.toContain("text-xs");
  });

  it("closes from inside the panel too, and hands focus back to the ?", () => {
    renderTray();
    fireEvent.click(helpToggle());
    const dial = screen.getByRole("button", { name: /^Originals/ });
    dial.focus();
    fireEvent.keyDown(dial, { key: "Escape" });
    expect(screen.queryByText(BLURB)).toBeNull();
    expect(helpToggle()).toHaveFocus();
  });

  it("offers the originals switch before anything is attached", () => {
    renderTray();
    expect(screen.queryByRole("button", { name: /^Originals/ })).toBeNull();
    fireEvent.click(helpToggle());

    const dial = screen.getByRole("button", { name: /^Originals/ });
    expect(dial).toHaveAttribute("aria-pressed", "true");
    expect(dial).toHaveTextContent("stored");
    expect(dial.className).toContain("min-h-[44px]");
    // Never the CTA treatment: it reports a preference.
    expect(dial.className).not.toContain("bg-laser");
    // Stored = filled dot (decorative; the word carries the state).
    expect(dial.querySelector(".bg-pulse")).not.toBeNull();

    fireEvent.click(dial);
    expect(useUIStore.getState().mediaStoreByDefault).toBe(false);
    const off = screen.getByRole("button", { name: /^Originals/ });
    expect(off).toHaveAttribute("aria-pressed", "false");
    expect(off).toHaveTextContent("not kept");
    // Not-kept = hollow dot, so the state never rides on color alone.
    expect(off.querySelector(".bg-pulse")).toBeNull();
    expect(off.querySelector(".border-silver")).not.toBeNull();
  });
});
