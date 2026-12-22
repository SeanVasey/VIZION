import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { isVisionConfigError, visionFallbackTarget } from "@/lib/providers/vision";
import { ProviderError, ProviderNotConfiguredError } from "@/lib/providers/errors";

const KEY_ENVS = ["ANTHROPIC_API_KEY", "OPENAI_API_KEY"] as const;

describe("isVisionConfigError", () => {
  it("flags a missing key and rejected/unknown-model provider statuses", () => {
    expect(isVisionConfigError(new ProviderNotConfiguredError("anthropic"))).toBe(true);
    expect(isVisionConfigError(new ProviderError("openai", "401 nope", 401))).toBe(true);
    expect(isVisionConfigError(new ProviderError("openai", "403 nope", 403))).toBe(true);
    expect(isVisionConfigError(new ProviderError("openai", "404 no model", 404))).toBe(
      true,
    );
  });

  it("does not flag request/transient failures", () => {
    expect(isVisionConfigError(new ProviderError("openai", "400 bad image", 400))).toBe(
      false,
    );
    expect(isVisionConfigError(new ProviderError("openai", "429 slow down", 429))).toBe(
      false,
    );
    expect(isVisionConfigError(new ProviderError("openai", "500 oops", 500))).toBe(false);
    expect(isVisionConfigError(new ProviderError("openai", "no status"))).toBe(false);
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
    expect(visionFallbackTarget("fable_5_2")).toBe("gpt_6_2_sol");
  });

  it("falls from OpenAI to Opus", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "a-test");
    expect(visionFallbackTarget("gpt_6_luna")).toBe("opus_5_6");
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
});
