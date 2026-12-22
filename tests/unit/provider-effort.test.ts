import { afterEach, describe, expect, it, vi } from "vitest";
import { TARGET_MODELS, THINKING_LADDER, THINKING_LEVELS } from "@/lib/constants";
import { TARGETS } from "@/lib/providers/config";
import {
  describeProviderFailure,
  isDeepEffort,
  providerEffort,
  type EffortVocabulary,
} from "@/lib/providers/errors";
import { buildOpenAIParams } from "@/lib/providers/openai";

/**
 * The one translation table from the app's ladder onto every API's
 * reasoning vocabulary (ADR-0018). Two properties are load-bearing and both
 * are pinned for EVERY vocabulary rather than spot-checked: the mapping is
 * monotone (a higher stop never sends a lower provider value), and the ends
 * are honest — Low is the provider's cheapest word, Max its costliest — so
 * the peak caption's "highest cost" is never a lie on a three-valued API.
 */
const VOCABULARIES: EffortVocabulary[] = ["five", "toXhigh"];

/** Each vocabulary's words, cheapest first — the order the vendors' own docs
 *  list them in. A vocabulary is a SHAPE (errors.ts): who uses it is
 *  config.ts's business, pinned separately below. */
const RANK: Record<EffortVocabulary, string[]> = {
  five: ["low", "medium", "high", "xhigh", "max"],
  toXhigh: ["low", "medium", "high", "xhigh"],
};

describe("providerEffort", () => {
  it("sends nothing for Auto", () => {
    for (const v of VOCABULARIES) expect(providerEffort(v, undefined)).toBeUndefined();
  });

  it.each(VOCABULARIES)("%s: only ever emits a word the provider accepts", (v) => {
    for (const level of THINKING_LEVELS) {
      expect(RANK[v], `${v}/${level}`).toContain(providerEffort(v, level));
    }
  });

  it.each(VOCABULARIES)("%s: is monotone up the ladder", (v) => {
    let last = -1;
    for (const level of THINKING_LADDER) {
      const rank = RANK[v].indexOf(providerEffort(v, level)!);
      expect(rank, `${v}/${level}`).toBeGreaterThanOrEqual(last);
      last = rank;
    }
  });

  it.each(VOCABULARIES)(
    "%s: keeps the ends honest — Low cheapest, Max costliest",
    (v) => {
      expect(providerEffort(v, "low")).toBe(RANK[v][0]);
      expect(providerEffort(v, "max")).toBe(RANK[v][RANK[v].length - 1]);
    },
  );

  it("lands Max on xhigh where the endpoint stops there, and nowhere else", () => {
    expect(providerEffort("toXhigh", "max")).toBe("xhigh");
    expect(providerEffort("five", "max")).toBe("max");
    // xhigh is a real word on both, so a legacy xhigh rides through.
    expect(providerEffort("five", "xhigh")).toBe("xhigh");
    expect(providerEffort("toXhigh", "xhigh")).toBe("xhigh");
    expect(providerEffort("five", "minimal")).toBe("low");
  });
});

describe("the roster's vocabularies (config.ts)", () => {
  it("never sends a model a word its API rejects — every target, every level", () => {
    // The property that matters end to end: for each roster model, each
    // level the dial can produce translates to a word in that model's own
    // documented set. RANK is the set per shape; config.ts assigns the shape.
    for (const m of TARGET_MODELS) {
      const vocabulary = TARGETS[m.id].effort;
      for (const level of THINKING_LEVELS) {
        expect(RANK[vocabulary], `${m.id}/${level}`).toContain(
          providerEffort(vocabulary, level),
        );
      }
    }
  });

  it("pins each model's shape to what its docs listed on 2026-12-22", () => {
    const shapes = Object.fromEntries(
      TARGET_MODELS.map((m) => [m.id, TARGETS[m.id].effort]),
    );
    expect(shapes).toEqual({
      fable_5_2: "five",
      opus_5_6: "five",
      sonnet_5_6: "five",
      haiku_5_5: "five",
      // Chat Completions takes low … xhigh for this one; `max` is Responses-only.
      gpt_6_3_astra: "toXhigh",
      gpt_6_2_sol: "five",
      gpt_6_1_terra: "five",
      gpt_6_luna: "five",
    });
  });
});

describe("isDeepEffort", () => {
  it("is the two top ladder stops (and the legacy xhigh), nothing else", () => {
    expect(isDeepEffort(undefined)).toBe(false);
    expect(isDeepEffort("minimal")).toBe(false);
    expect(isDeepEffort("low")).toBe(false);
    expect(isDeepEffort("medium")).toBe(false);
    expect(isDeepEffort("high")).toBe(true);
    expect(isDeepEffort("xhigh")).toBe(true);
    expect(isDeepEffort("max")).toBe(true);
  });
});

describe("first-party request builders carry the translated word", () => {
  it("OpenAI: max and xhigh ride the wire, and the deep tier gets headroom", () => {
    expect(buildOpenAIParams("gpt-6.2-sol", "s", "i", "max").reasoning_effort).toBe(
      "max",
    );
    expect(
      buildOpenAIParams("gpt-6.3-astra", "s", "i", "max", "toXhigh").reasoning_effort,
    ).toBe("xhigh");
    expect(buildOpenAIParams("gpt-6.2-sol", "s", "i", "max").max_completion_tokens).toBe(
      32_000,
    );
    expect(buildOpenAIParams("gpt-6.2-sol", "s", "i", "low").max_completion_tokens).toBe(
      16_000,
    );
    expect("reasoning_effort" in buildOpenAIParams("gpt-6.2-sol", "s", "i")).toBe(false);
  });

  it("OpenAI: never sends `none` — GPT-6.2 Sol rejects it", () => {
    for (const level of THINKING_LEVELS) {
      expect(
        buildOpenAIParams("gpt-6.3-astra", "s", "i", level).reasoning_effort,
      ).not.toBe("none");
    }
  });
});

describe("describeProviderFailure", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("names the key and the env var on a 401/403 — the 'no body' screenshot", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const msg = describeProviderFailure(
      "openai",
      "GPT",
      "OPENAI_API_KEY",
      401,
      "401 status code (no body)",
    );
    expect(msg).toContain("GPT request failed: 401 status code (no body)");
    expect(msg).toContain("OPENAI_API_KEY");
    expect(msg).toMatch(/refused the server's API key/);
    expect(console.warn).toHaveBeenCalledWith(
      "[openai] upstream error",
      401,
      expect.any(String),
    );
  });

  it("points a 404 at the MODEL_* override, not the key", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const msg = describeProviderFailure(
      "anthropic",
      "Anthropic",
      "ANTHROPIC_API_KEY",
      404,
      "model not found",
    );
    expect(msg).toContain("MODEL_*");
    expect(msg).not.toContain("refused the server's API key");
  });

  it("relays every other status bare", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(describeProviderFailure("openai", "GPT", "OPENAI_API_KEY", 500, "boom")).toBe(
      "GPT request failed: boom",
    );
    expect(
      describeProviderFailure("openai", "GPT", "OPENAI_API_KEY", undefined, "boom"),
    ).toBe("GPT request failed: boom");
  });
});
