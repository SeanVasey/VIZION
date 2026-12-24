import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  describeImage,
  isVisionConfigError,
  supportsVision,
  visionFallbackTarget,
} from "@/lib/providers/vision";
import { ProviderError, ProviderNotConfiguredError } from "@/lib/providers/errors";

const KEY_ENVS = [
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "GOOGLE_API_KEY",
  "MISTRAL_API_KEY",
  "XAI_API_KEY",
  "META_API_KEY",
  "MOONSHOT_API_KEY",
  "PERPLEXITY_API_KEY",
  "MINIMAX_API_KEY",
  "DASHSCOPE_API_KEY",
  "ZAI_API_KEY",
] as const;

describe("isVisionConfigError", () => {
  it("flags a missing key and rejected/unknown-model provider statuses", () => {
    expect(isVisionConfigError(new ProviderNotConfiguredError("anthropic"))).toBe(true);
    expect(isVisionConfigError(new ProviderError("openai", "401 nope", 401))).toBe(true);
    expect(isVisionConfigError(new ProviderError("openai", "403 nope", 403))).toBe(true);
    expect(isVisionConfigError(new ProviderError("xai", "404 no model", 404))).toBe(true);
  });

  it("does not flag request/transient failures", () => {
    expect(isVisionConfigError(new ProviderError("openai", "400 bad image", 400))).toBe(
      false,
    );
    expect(isVisionConfigError(new ProviderError("openai", "429 slow down", 429))).toBe(
      false,
    );
    expect(isVisionConfigError(new ProviderError("google", "500 oops", 500))).toBe(false);
    expect(isVisionConfigError(new ProviderError("mistral", "no status"))).toBe(false);
    expect(isVisionConfigError(new Error("network"))).toBe(false);
  });
});

describe("ProviderError", () => {
  it("carries the upstream HTTP status", () => {
    const e = new ProviderError("openai", "401 insufficient permissions", 401);
    expect(e.status).toBe(401);
    expect(e.provider).toBe("openai");
  });
});

describe("visionFallbackTarget", () => {
  beforeEach(() => {
    // Start from a clean slate — empty string reads as "not configured".
    for (const k of KEY_ENVS) vi.stubEnv(k, "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("picks the first configured target on a different provider", () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    vi.stubEnv("MISTRAL_API_KEY", "m-test");
    expect(visionFallbackTarget("fable_5_2")).toBe("gpt_6_2_sol");
  });

  it("prefers the Anthropic (Opus) fallback when available", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "a-test");
    vi.stubEnv("GOOGLE_API_KEY", "g-test");
    expect(visionFallbackTarget("grok_4_7")).toBe("opus_5_6");
  });

  it("never falls back within the failed provider (same key would fail again)", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "a-test");
    // fable_5_2 and opus_5_6 share the anthropic key — no other provider is up.
    expect(visionFallbackTarget("fable_5_2")).toBeNull();
    expect(visionFallbackTarget("opus_5_6")).toBeNull();
  });

  it("returns null when nothing is configured", () => {
    expect(visionFallbackTarget("gpt_6_2_sol")).toBeNull();
  });

  it("offers the new vision-capable providers as a last resort", () => {
    vi.stubEnv("MOONSHOT_API_KEY", "k-test");
    expect(visionFallbackTarget("minimax_m3_1_flash")).toBe("kimi_k3_1_pro");
  });

  it("works down the whole chain, one provider at a time", () => {
    vi.stubEnv("ZAI_API_KEY", "z-test");
    expect(visionFallbackTarget("deepseek_v4")).toBe("glm_5_4");
    vi.stubEnv("MINIMAX_API_KEY", "m3-test");
    expect(visionFallbackTarget("deepseek_v4")).toBe("minimax_m3_1_flash");
    vi.stubEnv("DASHSCOPE_API_KEY", "q-test");
    expect(visionFallbackTarget("deepseek_v4")).toBe("qwen4_max");
  });
});

describe("supportsVision", () => {
  it("flags text-only models so the route can redirect up front", () => {
    expect(supportsVision("deepseek_v4")).toBe(false);
    // Perplexity documents no image input for its own two models.
    expect(supportsVision("sonar")).toBe(false);
    expect(supportsVision("hydra_1_flash")).toBe(false);
  });

  it("keeps the multimodal targets on their own provider", () => {
    expect(supportsVision("opus_5_6")).toBe(true);
    expect(supportsVision("sonnet_5_6")).toBe(true);
    expect(supportsVision("muse_spark_1_3")).toBe(true);
    expect(supportsVision("kimi_k3_1_pro")).toBe(true);
    expect(supportsVision("gpt_6_luna")).toBe(true);
    expect(supportsVision("gpt_6_1_terra")).toBe(true);
    expect(supportsVision("glm_5_4")).toBe(true);
    // 2026-08 additions: both flagships take image_url content parts natively
    // (verified against platform.minimax.io and Model Studio's model page).
    expect(supportsVision("minimax_m3_1_flash")).toBe(true);
    expect(supportsVision("qwen4_max")).toBe(true);
  });
});

describe("describeImage — Gemini error bodies", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("keeps the HTTP status when the error body isn't JSON (gateway HTML page)", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "g-test");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        json: () => Promise.reject(new SyntaxError("Unexpected token '<'")),
      }),
    );

    let caught: unknown;
    try {
      await describeImage("AAAA", "image/png", "gemini_helium");
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ProviderError);
    expect((caught as ProviderError).status).toBe(401);
    // The whole point: the fallback classifier must still see it as config-shaped.
    expect(isVisionConfigError(caught)).toBe(true);
  });
});

describe("describeImage — reasoning headroom on a one-shot call", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  /** Capture the JSON body of the one Gemini call a describeImage makes. */
  async function geminiBodyFor(target: "gemini_4_carbon" | "gemini_helium") {
    vi.stubEnv("GOOGLE_API_KEY", "g-test");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          candidates: [{ content: { parts: [{ text: "{}" }] } }],
          usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 },
        }),
    });
    vi.stubGlobal("fetch", fetchMock);
    await describeImage("AAAA", "image/png", target);
    const init = fetchMock.mock.calls[0]![1] as { body: string };
    return {
      url: fetchMock.mock.calls[0]![0] as string,
      body: JSON.parse(init.body) as {
        generationConfig: { thinkingConfig?: { thinkingLevel?: string } };
      },
    };
  }

  it("asks Gemini for its LOWEST thinking level, on the right model", async () => {
    // An image analysis is a bounded extraction under a 55s wall — it must
    // not inherit a vendor default of `high`. LOW is a value every Gemini model
    // on the roster accepts.
    const helium = await geminiBodyFor("gemini_helium");
    expect(helium.url).toContain("gemini-helium");
    expect(helium.body.generationConfig.thinkingConfig?.thinkingLevel).toBe("LOW");
    const carbon = await geminiBodyFor("gemini_4_carbon");
    expect(carbon.url).toContain("gemini-4-carbon");
    expect(carbon.body.generationConfig.thinkingConfig?.thinkingLevel).toBe("LOW");
  });
});
