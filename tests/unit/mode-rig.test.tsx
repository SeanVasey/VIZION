import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ModeRig } from "@/components/editor/ModeRig";
import { MODE_BLURB } from "@/lib/enhance/modes";

function visibleBlurb(): string | undefined {
  const helper = document.getElementById("mode-help-strip");
  const shown = helper?.querySelector('p[aria-hidden="false"]');
  return shown?.textContent ?? undefined;
}

describe("ModeRig", () => {
  it("renders a radiogroup with the active cell checked and the Adapt label", () => {
    render(<ModeRig activeMode="clarify" onSelect={() => {}} />);
    expect(screen.getByRole("radiogroup")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /clarify/i })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("radio", { name: /adapt/i })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: /^target$/i })).toBeNull();
  });

  it("shows the active mode's helper text as plain secondary text (no card)", () => {
    render(<ModeRig activeMode="condense" onSelect={() => {}} />);
    expect(visibleBlurb()).toBe(MODE_BLURB.condense);
    // The audit demoted the onyx card: the helper must not be a bordered surface.
    //
    // This assertion used to match only `bg-onyx|border-hair` — two literal
    // Tailwind names — which made it vacuous the moment a card arrived by a
    // different route: a panel class draws its border and fill from a CSS rule,
    // so the class string stays "clean" while the rendered element is
    // unmistakably a card. jsdom does not apply the stylesheet, so the honest
    // check here is the CLASS CONTRACT: name every panel class and forbid it.
    const helper = document.getElementById("mode-help-strip")!;
    const classes = helper.className.split(/\s+/);
    for (const cardTier of ["glass", "glass-solid"]) {
      expect(
        classes,
        `#mode-help-strip must not wear the ${cardTier} tier — the 2026-07 audit ` +
          `demoted this helper from a card, and every panel class restores one.`,
      ).not.toContain(cardTier);
    }
    expect(helper.className).not.toMatch(/bg-onyx|border-hair|border\b|shadow-/);
  });

  it("selects with arrow keys (roving radiogroup)", () => {
    const onSelect = vi.fn();
    render(<ModeRig activeMode="clarify" onSelect={onSelect} />);
    fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "ArrowRight" });
    expect(onSelect).toHaveBeenCalledWith("polish");
  });

  it("names the chosen mode at full size, and only for the eye", () => {
    const { container, rerender } = render(
      <ModeRig activeMode="clarify" onSelect={() => {}} />,
    );
    const name = () => container.querySelector("[data-mode-name]")!;
    expect(name().textContent).toMatch(/clarify/i);
    // The radio already says it; saying it twice is noise.
    expect(name()).toHaveAttribute("aria-hidden", "true");
    rerender(<ModeRig activeMode="target" onSelect={() => {}} />);
    expect(name().textContent).toMatch(/adapt/i);
  });

  it("names every icon, since no word is printed under it", () => {
    render(<ModeRig activeMode="clarify" onSelect={() => {}} />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(6);
    for (const r of radios) {
      expect(r).toHaveAccessibleName();
      expect(r).toHaveAttribute("title");
    }
  });

  it("fills one disc, whichever mode is chosen", () => {
    const { container } = render(<ModeRig activeMode="clarify" onSelect={() => {}} />);
    expect(container.querySelectorAll("[data-mode-disc]")).toHaveLength(1);
  });
});
