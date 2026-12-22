import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { DEFAULT_TARGET, type TargetModelId } from "@/lib/constants";
import {
  TARGETS,
  PROVIDER_KEY_ENV,
  PROVIDER_MAX_RETRIES,
  MEDIA_TIMEOUT_MS,
} from "@/lib/providers/config";
import {
  ProviderError,
  ProviderNotConfiguredError,
  providerEffort,
} from "@/lib/providers/errors";
import {
  MEDIA_EXTRACT_SYSTEM,
  parseMediaAttributes,
  parseMediaText,
} from "@/lib/media/extract";
import type { MediaAttributes } from "@/lib/media/types";

/**
 * Vision analysis by the user's SELECTED target model — one `describeImage`
 * fanning out per provider, mirroring the enhance adapter. The system prompt
 * and expected response shape vary by analysis INTENT (attribute extraction,
 * style-only, faithful transcription) — every provider path sends the same
 * spec and the parse happens once at the tail. Server-side only.
 */

interface VisionResult {
  attrs: Partial<MediaAttributes>;
  /** Transcription — present only for `expect: "text"` analyses. */
  text?: string;
  tokenIn: number;
  tokenOut: number;
  /** The provider omitted usage, so the zero counts are a default, not a
   *  measurement — surfaced so cost is never displayed as exact (INV-04). */
  usageEstimated?: boolean;
}

interface VisionOptions {
  /** System prompt override (defaults to MEDIA_EXTRACT_SYSTEM). */
  system?: string;
  /** What the response parses as (defaults to "attributes"). */
  expect?: "attributes" | "text";
}

interface VisionSpec {
  system: string;
  userText: string;
}

/** Raw provider response — parsed once by describeImage. */
interface RawVision {
  raw: string;
  tokenIn: number;
  tokenOut: number;
  /** True when the response carried no usage block (counts defaulted to 0). */
  usageEstimated?: boolean;
}

type AnthropicImageMediaType = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

/**
 * Headroom for a one-shot image analysis on a REASONING model.
 *
 * Every model on the roster reasons, and most cannot stop: reasoning is
 * billed against the output cap first, so a cap sized for the JSON alone can
 * be spent before any JSON is written — which returns empty attributes with
 * no error.
 */
const VISION_MAX_TOKENS = 4096;

async function describeAnthropic(
  base64: string,
  mediaType: string,
  model: string,
  spec: VisionSpec,
  effort?: string,
): Promise<RawVision> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new ProviderNotConfiguredError("anthropic");

  const client = new Anthropic({
    apiKey,
    timeout: MEDIA_TIMEOUT_MS,
    maxRetries: PROVIDER_MAX_RETRIES,
  });
  const response = await client.messages.create({
    model,
    max_tokens: VISION_MAX_TOKENS,
    // `output_config.effort` is the GA depth control; this SDK version's
    // types predate it and unknown body keys pass through (anthropic.ts).
    ...(effort ? ({ output_config: { effort } } as object) : {}),
    system: spec.system,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: mediaType as AnthropicImageMediaType,
              data: base64,
            },
          },
          { type: "text", text: spec.userText },
        ],
      },
    ],
  });
  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return {
    raw: text,
    tokenIn: response.usage.input_tokens,
    tokenOut: response.usage.output_tokens,
  };
}

async function describeOpenAI(
  base64: string,
  mediaType: string,
  model: string,
  spec: VisionSpec,
  effort?: string,
): Promise<RawVision> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new ProviderNotConfiguredError("openai");

  const client = new OpenAI({
    apiKey,
    timeout: MEDIA_TIMEOUT_MS,
    maxRetries: PROVIDER_MAX_RETRIES,
  });
  const response = await client.chat.completions.create({
    model,
    max_completion_tokens: VISION_MAX_TOKENS,
    ...(effort ? ({ reasoning_effort: effort } as object) : {}),
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: spec.system },
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: { url: `data:${mediaType};base64,${base64}` },
          },
          { type: "text", text: spec.userText },
        ],
      },
    ],
  });
  return {
    raw: response.choices[0]?.message?.content ?? "",
    tokenIn: response.usage?.prompt_tokens ?? 0,
    tokenOut: response.usage?.completion_tokens ?? 0,
    ...(response.usage ? {} : { usageEstimated: true }),
  };
}

/** Fallback priority when the selected model's provider can't run vision —
 *  the original design analyzed on Opus, so Anthropic stays first. */
const VISION_FALLBACK_ORDER: readonly TargetModelId[] = [DEFAULT_TARGET, "gpt_6_2_sol"];

/**
 * A failure the deployment (not the image) caused: missing key, a key the
 * provider rejects (401/403 — e.g. a restricted key without model access), or
 * an unknown model string (404). These are worth retrying on another provider;
 * 4xx about the request itself or 5xx transients are not.
 */
export function isVisionConfigError(error: unknown): boolean {
  if (error instanceof ProviderNotConfiguredError) return true;
  return (
    error instanceof ProviderError &&
    (error.status === 401 || error.status === 403 || error.status === 404)
  );
}

/** First fallback target on a *different* provider that has a key configured,
 *  or null when the failed provider is the only one available. */
export function visionFallbackTarget(failed: TargetModelId): TargetModelId | null {
  const failedProvider = TARGETS[failed].provider;
  for (const target of VISION_FALLBACK_ORDER) {
    const provider = TARGETS[target].provider;
    if (provider === failedProvider) continue;
    if (process.env[PROVIDER_KEY_ENV[provider]]) return target;
  }
  return null;
}

/** Analyze an image with the given target model's provider. `opts` selects
 *  the analysis intent (attribute extraction by default; style-only or
 *  faithful transcription via system/expect). */
export async function describeImage(
  base64: string,
  mediaType: string,
  target: TargetModelId,
  opts?: VisionOptions,
): Promise<VisionResult> {
  const cfg = TARGETS[target];
  const expect = opts?.expect ?? "attributes";
  const spec: VisionSpec = {
    system: opts?.system ?? MEDIA_EXTRACT_SYSTEM,
    userText:
      expect === "text"
        ? "Transcribe the legible text as JSON."
        : "Extract the attributes as JSON.",
  };
  // An image analysis is a bounded extraction under a 55s wall, not a
  // reasoning job: ask for the LOWEST effort rather than the vendor default.
  const effort = providerEffort(cfg.effort, "low");
  const finish = (r: RawVision): VisionResult => ({
    ...(expect === "text"
      ? { attrs: {}, text: parseMediaText(r.raw) }
      : { attrs: parseMediaAttributes(r.raw) }),
    tokenIn: r.tokenIn,
    tokenOut: r.tokenOut,
    ...(r.usageEstimated ? { usageEstimated: true } : {}),
  });

  try {
    switch (cfg.provider) {
      case "anthropic":
        return finish(
          await describeAnthropic(base64, mediaType, cfg.model, spec, effort),
        );
      case "openai":
        return finish(await describeOpenAI(base64, mediaType, cfg.model, spec, effort));
    }
  } catch (error) {
    if (error instanceof ProviderNotConfiguredError || error instanceof ProviderError) {
      throw error;
    }
    if (error instanceof Anthropic.APIError || error instanceof OpenAI.APIError) {
      throw new ProviderError(
        cfg.provider,
        `Vision request failed: ${error.message}`,
        error.status,
      );
    }
    throw new ProviderError(
      cfg.provider,
      error instanceof Error ? error.message : "Unknown vision error.",
    );
  }
}
