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

  it("keeps the blur where content really scrolls underneath", () => {
    // The header and bottom nav are translucent over moving text. Without
    // their blur the text reads straight through them.
    expect(RULES).toMatch(
      /\.glass-chrome::before,\s*\.glass-nav::before\s*\{[^}]*backdrop-filter:\s*blur/,
    );
  });
});
