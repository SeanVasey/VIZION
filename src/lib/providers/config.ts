import "server-only";
import type { TargetModelId } from "@/lib/constants";
import type { EffortVocabulary } from "@/lib/providers/errors";

/** The developers whose APIs we call. A subset of `Developer`: the others only
 *  name saved prompts (constants.ts RETIRED_MODELS). */
export type Provider = "anthropic" | "openai";

interface TargetConfig {
  provider: Provider;
  /** Model string actually sent to the provider — overridable via env (D9). */
  model: string;
  /** USD per 1M input / output tokens, for the cost cap — and, since the
   *  score-based router landed, for Auto's cost ranking (manifest.ts reads
   *  these live, so a PRICE_* override re-ranks Auto too). */
  priceIn: number;
  priceOut: number;
  /** ISO date the prices and model string were last checked against the
   *  vendor's own page (META-01). Bump on every re-verify; models.test.tsx
   *  pins presence + format, deliberately NOT age — a test that starts
   *  failing by calendar time breaks "ship-ready every commit". */
  pricesVerifiedAt: string;
  /** Which effort words THIS model's API accepts — the shape the adapter
   *  translates the app's ladder onto (`providerEffort`, errors.ts). Per
   *  target, not per provider: GPT-6.3 Astra stops at `xhigh` on the endpoint
   *  we call where its siblings go on to `max`. */
  effort: EffortVocabulary;
}

/**
 * Target → provider + model-string mapping. Model strings live here (env-
 * overridable) so swapping a model is config, not a refactor (FINAL_PLAN D9).
 * Every default is the vendor's own id for the named product; any of them
 * can be pointed at another deployed string via its MODEL_* variable.
 *
 * A MODEL_* override OUTLIVES a roster move: the slot keeps the variable
 * name, so a deployment that still sets MODEL_OPUS=claude-opus-5 goes on
 * calling Opus 5 under the Opus 5.6 label and price. After a roster bump,
 * clear the overrides you no longer mean (docs/runbooks/providers.md).
 */
export const TARGETS: Record<TargetModelId, TargetConfig> = {
  // Every row below was checked against the vendor's own model page on
  // 2026-12-22. Where a vendor lists a promotional rate beside the base one,
  // carry the BASE rate: overcounting is the safe side of a spend limit.
  fable_5_2: {
    provider: "anthropic",
    // Dateless ids are their own pinned snapshot from the 4.6 generation on.
    model: strEnv("MODEL_FABLE", "claude-fable-5-2"),
    priceIn: numEnv("PRICE_FABLE_IN", 8),
    priceOut: numEnv("PRICE_FABLE_OUT", 40),
    pricesVerifiedAt: "2026-12-22",
    effort: "five",
  },
  opus_5_6: {
    provider: "anthropic",
    // Same $4/$20 as 5.5. Thinking cannot be disabled and the vendor default
    // effort is `medium` — immaterial here, since the route always resolves a
    // level and sends it. Needs 30-day data retention on the Anthropic
    // organization: under zero retention this id answers 400.
    model: strEnv("MODEL_OPUS", "claude-opus-5-6"),
    priceIn: numEnv("PRICE_OPUS_IN", 4),
    priceOut: numEnv("PRICE_OPUS_OUT", 20),
    pricesVerifiedAt: "2026-12-22",
    effort: "five",
  },
  sonnet_5_6: {
    provider: "anthropic",
    model: strEnv("MODEL_SONNET", "claude-sonnet-5-6"),
    priceIn: numEnv("PRICE_SONNET_IN", 2),
    priceOut: numEnv("PRICE_SONNET_OUT", 10),
    pricesVerifiedAt: "2026-12-22",
    effort: "five",
  },
  haiku_5_5: {
    provider: "anthropic",
    // The small tier. $0.10/$0.50 holds for prompts up to 100K tokens (it
    // is $0.50/$2.50 beyond) — a boundary MAX_INPUT_CHARS keeps two orders
    // of magnitude away.
    model: strEnv("MODEL_HAIKU", "claude-haiku-5-5"),
    priceIn: numEnv("PRICE_HAIKU_IN", 0.1),
    priceOut: numEnv("PRICE_HAIKU_OUT", 0.5),
    pricesVerifiedAt: "2026-12-22",
    effort: "five",
  },
  gpt_6_3_astra: {
    provider: "openai",
    // developers.openai.com/api/docs/models/gpt-6.3-astra: $8/$40, 128k max
    // output. On Chat Completions, which this adapter calls, reasoning_effort
    // is low · medium · high · xhigh; `max` is a Responses API value and can
    // come back as HTTP 400 `unsupported_value` (guides/reasoning). The
    // long-context rate starts at 272K input tokens, unreachable under
    // MAX_INPUT_CHARS.
    model: strEnv("MODEL_GPT_ASTRA", "gpt-6.3-astra"),
    priceIn: numEnv("PRICE_GPT_ASTRA_IN", 8),
    priceOut: numEnv("PRICE_GPT_ASTRA_OUT", 40),
    pricesVerifiedAt: "2026-12-22",
    effort: "toXhigh",
  },
  gpt_6_2_sol: {
    provider: "openai",
    // The everyday flagship. Rejects effort `none`, which is never sent.
    model: strEnv("MODEL_GPT", "gpt-6.2-sol"),
    priceIn: numEnv("PRICE_GPT_IN", 2),
    priceOut: numEnv("PRICE_GPT_OUT", 10),
    pricesVerifiedAt: "2026-12-22",
    effort: "five",
  },
  gpt_6_1_terra: {
    provider: "openai",
    // The balanced mid tier, still on 6.1: $1/$5.
    model: strEnv("MODEL_GPT_TERRA", "gpt-6.1-terra"),
    priceIn: numEnv("PRICE_GPT_TERRA_IN", 1),
    priceOut: numEnv("PRICE_GPT_TERRA_OUT", 5),
    pricesVerifiedAt: "2026-12-22",
    effort: "five",
  },
  gpt_6_luna: {
    provider: "openai",
    // The small tier, still on 6: $0.10/$0.50 standard (the $0.05/$0.25
    // figure on the pricing page is the Flex/Batch rate, which this adapter
    // does not use).
    model: strEnv("MODEL_GPT_LUNA", "gpt-6-luna"),
    priceIn: numEnv("PRICE_GPT_LUNA_IN", 0.1),
    priceOut: numEnv("PRICE_GPT_LUNA_OUT", 0.5),
    pricesVerifiedAt: "2026-12-22",
    effort: "five",
  },
};

/** A string env override, or the fallback when it is unset OR EMPTY.
 *  `.env.example` lists every MODEL_* name with a blank value, and a file
 *  copied from it sets each one to "" — which `??` passes straight through,
 *  sending an empty model id on every call. Blank means "use the default". */
export function strEnv(name: string, fallback: string): string {
  const v = process.env[name]?.trim();
  return v ? v : fallback;
}

export function numEnv(name: string, fallback: number): number {
  const v = process.env[name];
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/** Cost in USD for a call, from token counts and the target's pricing. */
export function computeCost(
  target: TargetModelId,
  tokenIn: number,
  tokenOut: number,
): number {
  const { priceIn, priceOut } = TARGETS[target];
  const cost = (tokenIn / 1_000_000) * priceIn + (tokenOut / 1_000_000) * priceOut;
  // Round to 6 dp to match the numeric(10,6) column.
  return Math.round(cost * 1_000_000) / 1_000_000;
}

/**
 * Uniform provider connection policy (PRV-002). A provider connection that
 * outlives the route's maxDuration is killed by the platform, which skips the
 * finally-block that settles/releases the spend hold. Every adapter therefore
 * bounds its own request UNDER the window, and zero SDK retries — an invisible
 * retry both risks running past the window and can double-bill upstream
 * without a ledger row.
 *
 * WHAT THE SDK `timeout` COVERS, measured rather than assumed. In both
 * vendored SDKs the timer is armed around `fetch()` and cleared as soon as
 * that promise settles (openai/src/core.ts:597-602;
 * @anthropic-ai/sdk/src/client.ts:729-733). A streaming `fetch()` resolves at
 * the RESPONSE HEADERS, so `timeout` bounds connect-and-headers and nothing
 * after. Once the first byte lands, the SDK stops bounding the stream.
 *
 * That corrects an earlier claim in this file that `timeout` was a
 * whole-request deadline covering the body read. It never was — which means
 * the old `PROVIDER_TIMEOUT_MS = 55_000` was NOT what truncated long runs
 * mid-stream. The route's `maxDuration = 60` was: the platform killed the
 * whole function. Hence the raised window is the primary fix, not a secondary
 * one, and the two budgets below cover what the SDK does not:
 *
 *   IDLE  — time since the last token, enforced by withIdleTimeout. A hung
 *           connection dies fast; a stream that keeps producing is never
 *           interrupted. This is the one that should fire in anger.
 *   TOTAL — an ABSOLUTE wall across the whole invocation, taken ONCE by the
 *           route at entry (so its own preflight counts) and enforced by
 *           withIdleTimeout, and as the SDK clients'
 *           connect-and-headers `timeout`. It cannot live on the SDK client
 *           alone, because that timer is already gone by the time the body
 *           streams; a continuously productive stream would otherwise outlive
 *           it and be killed by the platform instead, skipping the route's
 *           finally block and stranding the spend hold.
 *
 * TOTAL IS A WALL, NOT A DURATION TO RE-USE — and that distinction is the
 * whole lesson of PR #91, where six review rounds each moved the timer one
 * layer outward while the layer below went on arming a fresh full-length one
 * from this constant. Two budgets that each read 285_000 do not add up to 285
 * seconds; they add up to 570. So this value is converted to an absolute
 * deadline in exactly one place — `providerDeadline()` — and every timer below
 * that is cut from `remainingMs(deadline)`. Nothing else may read it as a
 * duration, and `tests/unit/provider-policy.test.ts` fails the build if
 * anything does. Sized under the route's maxDuration (300s).
 */
export const PROVIDER_IDLE_MS = numEnv("PROVIDER_IDLE_MS", 60_000);
export const PROVIDER_TOTAL_MS = numEnv("PROVIDER_TOTAL_MS", 285_000);
export const PROVIDER_MAX_RETRIES = 0;

/**
 * The MEDIA path keeps a single whole-request deadline, and should.
 *
 * /api/media is a bounded one-shot analysis (max_tokens 1024-4096) whose route
 * still declares maxDuration=60, and nothing about it streams to the user. The
 * failure the split above fixes — a healthy long generation cut mid-flight —
 * cannot occur here, so a flat deadline under the platform window is the
 * simpler correct policy. Deliberately a separate constant: sharing one with
 * the enhance path is what let a value sized for bounded calls govern
 * unbounded streaming ones.
 */
export const MEDIA_TIMEOUT_MS = numEnv("MEDIA_TIMEOUT_MS", 55_000);

/** Per-user limits (env-overridable). Enforced on every model route. */
export const RATE_LIMIT_PER_MIN = numEnv("RATE_LIMIT_PER_MIN", 20);
export const COST_CAP_USD_PER_DAY = numEnv("COST_CAP_USD_PER_DAY", 2);

/** Env var holding each provider's API key (keys are server-side only). */
export const PROVIDER_KEY_ENV: Record<Provider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
};

/** Whether a target's provider has its key set — lets routes fail a missing
 *  key as a plain pre-stream 503 instead of discovering it mid-stream. */
export function isProviderConfigured(target: TargetModelId): boolean {
  return Boolean(process.env[PROVIDER_KEY_ENV[TARGETS[target].provider]]);
}
