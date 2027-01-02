import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import {
  DEFAULT_TARGET,
  RENAMED_TARGET_IDS,
  RETIRED_MODELS,
  resolveStoredTargetId,
  resolveTargetId,
  TARGET_MODELS,
  TARGET_DEVELOPER,
  TARGET_HAS_THINKING,
  THINKING_LADDER,
  THINKING_LEVELS,
  THINKING_LEVEL_LABEL,
  DEVELOPER_ORDER,
  DEVELOPER_LABEL,
  normalizeThinkingLevel,
  type Developer,
} from "@/lib/constants";
import { DeveloperIcon } from "@/components/models/DeveloperIcon";
import { TARGETS } from "@/lib/providers/config";
import { TARGET_ROUTING } from "@/lib/providers/manifest";

describe("model roster ordering", () => {
  it("offers every developer's current models, each on the vendor's own id (2026-12-24)", () => {
    // Ids are case-sensitive and not derivable from the label: Helium's has no
    // "4", MiniMax capitalizes, Perplexity prefixes. A wrong one 404s every call.
    expect(TARGET_MODELS.map((m) => [m.label, TARGETS[m.id].model])).toEqual([
      ["Fable 5.2", "claude-fable-5-2"],
      ["Opus 5.6", "claude-opus-5-6"],
      ["Sonnet 5.6", "claude-sonnet-5-6"],
      ["Haiku 5.5", "claude-haiku-5-5"],
      ["GPT-6.3 Astra", "gpt-6.3-astra"],
      ["GPT-6.2 Sol", "gpt-6.2-sol"],
      ["GPT-6.1 Terra", "gpt-6.1-terra"],
      ["GPT-6 Luna", "gpt-6-luna"],
      ["DeepSeek V4 Pro", "deepseek-v4-pro"],
      ["Gemini 4 Carbon", "gemini-4-carbon"],
      ["Gemini 4 Neon", "gemini-4-neon"],
      ["Gemini 4 Helium", "gemini-helium"],
      ["Muse Wonder 1.0", "muse-wonder-1.0"],
      ["Muse Spark 1.3", "muse-spark-1.3"],
      ["MiniMax M4", "MiniMax-M4"],
      ["MiniMax M3.1 Flash", "MiniMax-M3.1-Flash"],
      ["Mistral Large 4", "mistral-large-4-0"],
      ["Mistral 5 Flash", "mistral-5-flash"],
      ["Mistral 5 Nano", "mistral-5-nano"],
      ["Kimi K3.1 Pro", "kimi-k3.1-pro"],
      ["Kimi K3.2 Flash", "kimi-k3.2-flash"],
      ["Hydra 1 Flash", "perplexity/hydra-1-flash"],
      ["Sonar", "perplexity/sonar"],
      ["Qwen4 Max", "qwen4-max"],
      ["Grok 4.7", "grok-4.7"],
      ["GLM-5.4", "glm-5.4"],
    ]);
    expect(new Set(TARGET_MODELS.map((m) => m.developer))).toEqual(
      new Set(DEVELOPER_ORDER),
    );
  });

  it("tells the client which models have a thinking dial, from the server's own record", () => {
    // The composer hides the dial on this map; the route sends a level on it.
    for (const m of TARGET_MODELS)
      expect(TARGET_HAS_THINKING[m.id], m.id).toBe(TARGETS[m.id].effort !== undefined);
  });

  it("groups models by developer in the locked order (Anthropic, OpenAI, then alphabetical)", () => {
    // Developers must appear in DEVELOPER_ORDER, each as one contiguous group.
    const seen: Developer[] = TARGET_MODELS.map((m) => m.developer).filter(
      (d, i, arr) => i === 0 || arr[i - 1] !== d,
    );
    const expected = DEVELOPER_ORDER.filter((d) => seen.includes(d));
    expect(seen).toEqual(expected);
  });

  it("locks Anthropic and OpenAI first, then the rest alphabetically", () => {
    expect(DEVELOPER_ORDER.slice(0, 2)).toEqual(["anthropic", "openai"]);
    const rest = DEVELOPER_ORDER.slice(2);
    expect(rest).toEqual([...rest].sort());
  });

  it("puts the best Anthropic model first (Fable 5 before Opus 5.6 before Sonnet 5.6)", () => {
    const ids = TARGET_MODELS.map((m) => m.id);
    expect(ids.indexOf("fable_5_2")).toBeLessThan(ids.indexOf("opus_5_6"));
    expect(ids.indexOf("opus_5_6")).toBeLessThan(ids.indexOf("sonnet_5_6"));
    expect(ids[0]).toBe("fable_5_2");
  });

  it("maps every target id to its developer", () => {
    for (const m of TARGET_MODELS) {
      expect(TARGET_DEVELOPER[m.id]).toBe(m.developer);
      expect(DEVELOPER_LABEL[m.developer]).toBeTruthy();
    }
  });

  it("puts the best OpenAI tier first (Astra, then Sol before Terra before Luna)", () => {
    // OpenAI's own tiering: Astra on top, then flagship
    // / balanced mid / small. The roster briefly had Terra and Luna swapped
    // — pinned so the picker's "best first within each developer" promise
    // stays true.
    const ids = TARGET_MODELS.map((m) => m.id);
    expect(ids.indexOf("gpt_6_3_astra")).toBeLessThan(ids.indexOf("gpt_6_2_sol"));
    expect(ids.indexOf("gpt_6_2_sol")).toBeLessThan(ids.indexOf("gpt_6_1_terra"));
    expect(ids.indexOf("gpt_6_1_terra")).toBeLessThan(ids.indexOf("gpt_6_luna"));
  });

  it("keeps the client-safe developer field in sync with the server provider config", () => {
    // TARGETS (server) and TARGET_MODELS.developer (client) are separate
    // records by design — this pins them together so they can't drift.
    for (const m of TARGET_MODELS) {
      expect(TARGETS[m.id].provider).toBe(m.developer);
      expect(TARGETS[m.id].model).toBeTruthy();
      expect(TARGETS[m.id].priceIn).toBeGreaterThan(0);
      expect(TARGETS[m.id].priceOut).toBeGreaterThan(0);
    }
  });

  it("stamps every price row with a parseable verification date (META-01)", () => {
    // Presence + format only, deliberately NOT age: a test that starts
    // failing by calendar time breaks "ship-ready every commit". Staleness is
    // a runbook review item, not a build gate.
    for (const m of TARGET_MODELS) {
      const stamp = TARGETS[m.id].pricesVerifiedAt;
      expect(typeof stamp).toBe("string");
      expect(Number.isFinite(Date.parse(stamp))).toBe(true);
    }
  });

  it("gives every roster model routing facts with a sane strength", () => {
    // Belt-and-braces beside the Record type: the compiler catches a missing
    // entry, this catches a nonsense one (strength outside the documented
    // 1-10 editorial scale would silently warp every ladder).
    for (const m of TARGET_MODELS) {
      const facts = TARGET_ROUTING[m.id];
      expect(facts).toBeDefined();
      expect(Number.isInteger(facts.strength)).toBe(true);
      expect(facts.strength).toBeGreaterThanOrEqual(1);
      expect(facts.strength).toBeLessThanOrEqual(10);
    }
  });
});

describe("thinking levels", () => {
  it("offers ONE four-stop ladder, drawn in order from the wire vocabulary", () => {
    // ADR-0018: the dial is the same for every model. The ladder is a
    // strictly ascending subset of THINKING_LEVELS with Max at the top and
    // Low at the bottom, and every stop has a display label.
    expect([...THINKING_LADDER]).toEqual(["low", "medium", "high", "max"]);
    const positions = THINKING_LADDER.map((l) => THINKING_LEVELS.indexOf(l));
    expect(positions).not.toContain(-1);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    for (const l of THINKING_LADDER) expect(THINKING_LEVEL_LABEL[l]).toBeTruthy();
  });

  it("folds every wire level onto the ladder, monotonically", () => {
    // `minimal` (Gemini 3.6's old floor) and `xhigh` (Anthropic's second ultra
    // tier) are legacy stops: each lands on its ladder neighbour, and a
    // higher wire level never folds below a lower one.
    const ladderIndex = (l: (typeof THINKING_LADDER)[number]) =>
      THINKING_LADDER.indexOf(l);
    let last = -1;
    for (const level of THINKING_LEVELS) {
      const folded = ladderIndex(normalizeThinkingLevel(level));
      expect(folded).toBeGreaterThanOrEqual(last);
      last = folded;
    }
    expect(normalizeThinkingLevel("minimal")).toBe("low");
    expect(normalizeThinkingLevel("xhigh")).toBe("high");
    for (const l of THINKING_LADDER) expect(normalizeThinkingLevel(l)).toBe(l);
  });
});

describe("DeveloperIcon", () => {
  it.each(DEVELOPER_ORDER)("renders a currentColor mark for %s", (developer) => {
    const { container } = render(<DeveloperIcon developer={developer} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.getAttribute("aria-hidden")).toBe("true");
    const path = svg!.querySelector("path");
    expect(path).not.toBeNull();
    // Theme green comes from the parent's text colour — never a hardcoded fill.
    expect(path!.getAttribute("fill")).toBe("currentColor");
    expect(path!.getAttribute("d")).toMatch(/^M/);
  });

  it("wears each brand's own colours with `brand`, and the text colour where it has none", () => {
    const fills = (developer: (typeof DEVELOPER_ORDER)[number]) => {
      const { container } = render(<DeveloperIcon developer={developer} brand />);
      const used = [...container.querySelectorAll("path")].map(
        (p) => p.getAttribute("fill")!,
      );
      // A gradient's reference resolves inside its own svg.
      for (const fill of used.filter((f) => f.startsWith("url(")))
        expect(container.querySelector(`[id="${fill.slice(5, -1)}"]`)).not.toBeNull();
      return used.map((f) => (f.startsWith("url(") ? "gradient" : f));
    };
    expect(Object.fromEntries(DEVELOPER_ORDER.map((d) => [d, fills(d)]))).toEqual({
      anthropic: ["#d97757"],
      openai: ["currentColor"],
      deepseek: ["#4d6bfe"],
      google: ["#3186ff", "gradient", "gradient", "gradient"],
      meta: ["#0082fb"],
      minimax: ["#e73562"],
      mistral: ["gradient"],
      moonshot: ["currentColor", "#027aff"],
      perplexity: ["#1fb8cd"],
      qwen: ["#615ced"],
      xai: ["currentColor"],
      zai: ["currentColor"],
    });
  });

  it("gives two marks on one page their own gradients", () => {
    // Every Gemini row draws one. A shared id would leave all but the first
    // blank once the first is gone.
    const { container } = render(
      <>
        <DeveloperIcon developer="google" brand />
        <DeveloperIcon developer="google" brand />
      </>,
    );
    const ids = [...container.querySelectorAll("linearGradient")].map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("accepts a size/colour className", () => {
    const { container } = render(
      <DeveloperIcon developer="anthropic" className="h-3.5 w-3.5 text-accent" />,
    );
    expect(container.querySelector("svg")!.getAttribute("class")).toContain(
      "text-accent",
    );
  });

  it("keeps Meta's slot on the thesvg.org infinity mark", () => {
    // Pinned because this mark was once swapped for a hand-drawn glyph:
    // developer marks identify the developer, not the model in the slot.
    // Signature = the opening move + both inner counters of meta/mono.svg.
    const { container } = render(<DeveloperIcon developer="meta" />);
    const d = container.querySelector("path")!.getAttribute("d")!;
    expect(container.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(d.startsWith("M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113")).toBe(true);
    expect(d).toContain("zm10.16 2.053c1.147 0 2.188.758 2.992 1.999");
    expect(d).toContain("zm-10.201.553c1.265 0 2.058.791 2.675 1.446");
  });
});

describe("resolveTargetId", () => {
  it("passes a live id through and moves a retired one to its successor", () => {
    // A tab open across a roster deploy presents last roster's id. That is not
    // a bad request.
    expect(resolveTargetId("opus_5_6")).toBe("opus_5_6");
    expect(resolveTargetId("opus_5_5")).toBe("opus_5_6");
    expect(resolveTargetId("glm_5_3")).toBe("glm_5_4");
    // Retired in one roster, back in the next: itself again.
    expect(resolveTargetId("grok_4_7")).toBe("grok_4_7");
    // Renamed, then retired: both steps in one call.
    expect(resolveTargetId("opus_5")).toBe("opus_5_6");
    expect(resolveTargetId("gemini_pro_3_1")).toBe("gemini_helium");
    const live = new Set<string>(TARGET_MODELS.map((m) => m.id));
    expect(live.has(DEFAULT_TARGET)).toBe(true);
    for (const id of [
      ...Object.keys(RENAMED_TARGET_IDS),
      ...RETIRED_MODELS.map((m) => m.id),
    ]) {
      expect(live.has(id), `${id} is both live and retired`).toBe(false);
      expect(live.has(resolveTargetId(id)!), id).toBe(true);
    }
  });

  it("refuses anything that was never a target — including object keys", () => {
    for (const bad of ["", "auto", "bogus", "constructor", "toString", "__proto__"]) {
      expect(resolveTargetId(bad), bad).toBeUndefined();
      expect(resolveStoredTargetId(bad), bad).toBeUndefined();
    }
    for (const bad of [undefined, null, 5, {}, ["opus_5_6"]])
      expect(resolveTargetId(bad)).toBeUndefined();
  });
});

describe("resolveStoredTargetId", () => {
  it("keeps the model that wrote a result, and only updates renamed labels", () => {
    expect(resolveStoredTargetId("glm_5_3")).toBe("glm_5_3");
    expect(resolveStoredTargetId("opus_5_5")).toBe("opus_5_5");
    expect(resolveStoredTargetId("opus_5")).toBe("opus_5_5");
  });
});

describe("strEnv", () => {
  it("treats a blank override as unset — a copied .env.example must not blank a model id", async () => {
    const { strEnv } = await import("@/lib/providers/config");
    const prev = process.env.VIZION_TEST_STR;
    try {
      delete process.env.VIZION_TEST_STR;
      expect(strEnv("VIZION_TEST_STR", "fallback")).toBe("fallback");
      process.env.VIZION_TEST_STR = "";
      expect(strEnv("VIZION_TEST_STR", "fallback")).toBe("fallback");
      process.env.VIZION_TEST_STR = "   ";
      expect(strEnv("VIZION_TEST_STR", "fallback")).toBe("fallback");
      process.env.VIZION_TEST_STR = "custom-model";
      expect(strEnv("VIZION_TEST_STR", "fallback")).toBe("custom-model");
    } finally {
      if (prev === undefined) delete process.env.VIZION_TEST_STR;
      else process.env.VIZION_TEST_STR = prev;
    }
  });

  it("gives every roster target a non-empty model id", () => {
    for (const m of TARGET_MODELS)
      expect(TARGETS[m.id].model.length, m.id).toBeGreaterThan(0);
  });
});
