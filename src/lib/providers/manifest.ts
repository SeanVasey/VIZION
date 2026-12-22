import "server-only";
import type { TargetModelId } from "@/lib/constants";
import { TARGETS } from "@/lib/providers/config";

/**
 * Per-target ROUTING facts — the data Auto ranks the roster with.
 *
 * A deliberate partial delivery of PROD-05 (capability manifest): this file
 * consolidates only what routing needs — strength and speed —
 * beside the pricing and effort vocabulary that live in `config.ts`.
 *
 * `strength` is an EDITORIAL rank — an opinion held in one reviewable place,
 * not a benchmark claim. Each entry carries a one-line rationale sourced from
 * the vendor's own positioning (checked 2026-12-22); re-rank here, never
 * inline in the router.
 */

/** Latency posture at default settings — light-tier jobs reward `fast`. */
export type SpeedClass = "fast" | "standard" | "deliberate";

interface RoutingFacts {
  /** Editorial capability rank, 1–10 (10 = the strongest thing we route). */
  strength: number;
  speed: SpeedClass;
}

/** Typed as a full Record: a new roster entry is a compile error here, not a
 *  silent hole in Auto's ladders. */
export const TARGET_ROUTING: Record<TargetModelId, RoutingFacts> = {
  // Anthropic's most capable model — the reasoning ceiling of the roster.
  fable_5_2: { strength: 10, speed: "deliberate" },
  // Flagship Opus: frontier quality at half Fable's price.
  opus_5_6: { strength: 9, speed: "deliberate" },
  // Near-Opus judgement with the best latency of the larger Claude tiers.
  sonnet_5_6: { strength: 8, speed: "fast" },
  // Anthropic's small tier: quick and very cheap, for bounded jobs.
  haiku_5_5: { strength: 6, speed: "fast" },
  // OpenAI's frontier tier — "for your hardest projects"; Fable-class price.
  gpt_6_3_astra: { strength: 10, speed: "deliberate" },
  // OpenAI's everyday flagship: OpenAI puts it within half a point of Astra
  // on its coding eval at a quarter of the token price.
  gpt_6_2_sol: { strength: 9, speed: "standard" },
  // The small, cost-efficient GPT tier (the family's throughput model).
  gpt_6_luna: { strength: 5, speed: "fast" },
  // The balanced mid tier, positioned by OpenAI as fast and high-volume.
  gpt_6_1_terra: { strength: 7, speed: "fast" },
};

/**
 * Blended $/1M at a documented 1:1 in:out token mix. Output prices run 3–5×
 * input across the roster, so the ranking is insensitive to the exact ratio —
 * the constant is an editorial simplification, stated rather than hidden.
 *
 * Reads the LIVE `TARGETS` prices, so a `PRICE_*` env override re-ranks Auto
 * as well as re-pricing the cost cap — a price change is a routing change now
 * (docs/runbooks/providers.md). The alternative (static defaults here) would
 * let Auto rank by prices the cap no longer charges.
 */
export function blendedPrice(target: TargetModelId): number {
  const { priceIn, priceOut } = TARGETS[target];
  return (priceIn + priceOut) / 2;
}
