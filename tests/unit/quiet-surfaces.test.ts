import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The quiet look (ADR-0019).
 *
 * Panels are flat and opaque, nothing moves behind the page, and focus is a
 * ring rather than a glow. Every one of those was once the opposite, and each
 * comes back with a single declaration in a 2,000-line stylesheet, so the
 * absence is what is pinned here.
 */
const ROOT = join(__dirname, "..", "..");
const RULES = readFileSync(join(ROOT, "src", "styles", "globals.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);
const LAYOUT = readFileSync(join(ROOT, "src", "app", "layout.tsx"), "utf8");

/** Declarations of the first rule whose selector list contains `selector`. */
function rule(selector: string): string {
  for (const m of RULES.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]!.split(",").some((s) => s.trim() === selector)) return m[2]!;
  }
  return "";
}

describe("quiet surfaces", () => {
  it.each([".glass", ".glass-solid"])("%s is a flat opaque fill", (selector) => {
    const decls = rule(selector);
    expect(decls, `no ${selector} rule`).not.toBe("");
    // The pre-composited tint: the same colour every contrast test measures.
    expect(decls).toMatch(/background-color:\s*var\(--glass-still\)/);
    expect(decls).toMatch(/border:\s*1px solid var\(--hair\)/);
    expect(decls).not.toMatch(/backdrop-filter|background-image|box-shadow/);
  });

  it("paints nothing behind the page", () => {
    expect(RULES).not.toMatch(/nebula|horizon|ambient-scrim/);
    expect(LAYOUT).not.toMatch(/Nebula/);
    expect(existsSync(join(ROOT, "src", "components", "background"))).toBe(false);
  });

  it("marks focus with a solid ring, not a glow", () => {
    const ring = /--focus-ring:\s*([^;]+);/.exec(RULES);
    expect(ring).not.toBeNull();
    expect(ring![1]).toMatch(/0 0 0 2px var\(--accent-ink\)/);
    expect(ring![1]).not.toMatch(/laser-glow/);
  });

  it("keeps the bars opaque, so nothing needs blurring behind them", () => {
    expect(rule(".bar-ground")).toMatch(/background-color:\s*var\(--bg\)/);
    expect(rule(".laser-panel")).toMatch(/background-color:\s*var\(--laser-fill\)/);
    expect(RULES).not.toMatch(/glass-chrome|glass-nav|fab-glass|data-scrolling/);
  });
});

describe("the green panel", () => {
  it("turns everything placed on it to ink", () => {
    // Laser text on Laser is the failure this scope exists to prevent, so
    // every text role has to be re-pointed, not just the obvious ones.
    const decls = rule(".laser-panel");
    for (const role of ["text", "chalk", "silver", "muted", "accent-ink", "ultra-ink"]) {
      expect(decls, `--${role}`).toMatch(new RegExp(`--${role}:\\s*var\\(--ink-fill\\)`));
    }
    expect(decls).toMatch(/--laser:\s*var\(--ink-fill\)/);
    expect(decls).toMatch(/--on-laser:\s*var\(--laser-fill\)/);
    // A ring in the panel's own ink needs the green gap to be seen on ink.
    expect(decls).toMatch(/--focus-ring:/);
  });

  it("puts ink, not green, behind the iPhone's white clock", () => {
    // The bar's own ground shows only in the safe-area strip above the row.
    expect(rule(".laser-bar")).toMatch(/padding-top:\s*env\(safe-area-inset-top/);
    expect(rule(".laser-bar")).toMatch(
      /background:\s*linear-gradient\(var\(--ink-fill\)/,
    );
  });
});
