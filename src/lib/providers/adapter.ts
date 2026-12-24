import "server-only";
import type { ModeId, TargetModelId, ThinkingLevel } from "@/lib/constants";
import { TARGETS, computeCost, type Provider } from "@/lib/providers/config";
import {
  ProviderRefusalError,
  REFUSAL_STOPS,
  type ProviderRequestOptions,
  type ProviderStreamChunk,
} from "@/lib/providers/errors";
import {
  buildSystemPrompt,
  parseEnhancePayload,
  refineUserBlock,
  type EnhanceRefine,
} from "@/lib/providers/formatters";
import type { FormatId } from "@/lib/enhance/formats";
import type { LengthId } from "@/lib/enhance/lengths";
import { createEnvelopeScanner } from "@/lib/providers/json-stream";
import { streamAnthropic } from "@/lib/providers/anthropic";
import { streamOpenAI } from "@/lib/providers/openai";
import { streamGoogle } from "@/lib/providers/google";
import { streamMistral } from "@/lib/providers/mistral";
import { streamPerplexity } from "@/lib/providers/perplexity";
import { streamXAI } from "@/lib/providers/xai";
import {
  streamDeepSeek,
  streamMeta,
  streamMiniMax,
  streamMoonshot,
  streamQwen,
  streamZai,
} from "@/lib/providers/openai-compat";

interface EnhanceArgs {
  input: string;
  mode: ModeId;
  target: TargetModelId;
  /** Reasoning depth in the app's ladder vocabulary (validated — and for
   *  Auto, resolved — by the route). Absent = the target has no knob. */
  thinkingLevel?: ThinkingLevel;
  /** Refinement pass over an already-enhanced prompt (validated by the route). */
  refine?: EnhanceRefine;
  /** Reformat's explicit output shape (validated by the route). Inert in any
   *  other mode — buildSystemPrompt gates it. */
  format?: FormatId;
  /** Condense/Expand depth (validated by the route). Inert elsewhere. */
  length?: LengthId;
  /** Absolute epoch-ms wall for the provider call, taken at route entry so the
   *  preflight counts against it. See ProviderRequestOptions.deadline. */
  deadline?: number;
}

export interface EnhanceOutput {
  output: string;
  rationale: string;
  /** Optional envelope extensions (parsed tolerantly — see EnhancePayload). */
  assumptions?: string[];
  targetNotes?: string;
  title?: string;
  /** Clarify only — questions that would sharpen an ambiguous request. */
  questions?: string[];
  tokenIn: number;
  tokenOut: number;
  modelUsed: string;
  costUsd: number;
  /** The envelope's tail was malformed but the output string demonstrably
   *  completed — the result was recovered from the stream (rationale is
   *  empty). Rides to the client so the result view can say so. */
  salvaged?: boolean;
  /** The model hit its output ceiling mid-envelope: what streamed IS kept (it
   *  was paid for) but the prompt is genuinely INCOMPLETE. Strictly stronger
   *  than `salvaged`, which means "complete output, lost rationale" — the two
   *  must never share a message, because telling someone a truncated prompt is
   *  complete is worse than showing them an error. */
  truncated?: boolean;
  /** Token counts (and so the cost) came from the ~4 chars/token fallback
   *  because the provider never reported usage — an estimate, not a
   *  measurement (INV-04 cost truth). Rides to the client and the ledger. */
  usageEstimated?: boolean;
}

/** Events surfaced by the streaming adapter. `delta` text is the DECODED
 *  output field (the envelope scanner runs here, once, for every provider);
 *  `usage` snapshots are cumulative. `done` always closes a successful run. */
type AdapterStreamEvent =
  | { type: "delta"; text: string }
  | { type: "usage"; tokenIn: number; tokenOut: number; snapshot?: boolean }
  | { type: "done"; result: EnhanceOutput };

/** The shape every provider adapter satisfies. `opts` is optional, so the
 *  adapters that take no request tuning stay three-parameter functions — TS
 *  accepts a narrower function where a wider signature is expected. */
type ProviderStream = (
  system: string,
  input: string,
  model: string,
  opts?: ProviderRequestOptions,
) => AsyncGenerator<ProviderStreamChunk>;

/**
 * The provider adapter (FINAL_PLAN D9), streaming form. A single
 * `enhanceStream(input, mode, target)` fans out to the model-specific raw
 * token stream, incrementally decodes the JSON envelope's output field, and
 * finishes by validating the full text with the same parseEnhancePayload
 * contract as ever. Model strings live in config, so swapping a model is a
 * config change, not a refactor.
 */
export async function* enhanceStream({
  input,
  mode,
  target,
  thinkingLevel,
  refine,
  format,
  length,
  deadline,
}: EnhanceArgs): AsyncGenerator<AdapterStreamEvent> {
  const cfg = TARGETS[target];
  const system = buildSystemPrompt({ mode, target, refine, format, length });
  // Refine context (tone's original, the Q&A block) rides the USER message —
  // never the system role (SEC-003). The system prompt only points at it.
  const refineContext = refineUserBlock(refine);
  const userInput = refineContext ? `${input}\n\n${refineContext}` : input;

  const streams: Record<Provider, ProviderStream> = {
    anthropic: streamAnthropic,
    openai: streamOpenAI,
    deepseek: streamDeepSeek,
    google: streamGoogle,
    meta: streamMeta,
    minimax: streamMiniMax,
    mistral: streamMistral,
    moonshot: streamMoonshot,
    perplexity: streamPerplexity,
    qwen: streamQwen,
    xai: streamXAI,
    zai: streamZai,
  };

  const scanner = createEnvelopeScanner("output");
  let raw = "";
  let decoded = "";
  let stopReason: string | undefined;
  let tokenIn = 0;
  let tokenOut = 0;
  // Billed-but-invisible reasoning tokens (PRV-003) — only ever consulted by
  // the no-usage fallback below; provider-reported usage is authoritative.
  let reasoningFloor = 0;

  let refusalCategory: string | undefined;

  for await (const chunk of streams[cfg.provider](system, userInput, cfg.model, {
    thinkingLevel,
    // The TARGET's vocabulary, not the provider's: two models behind one
    // adapter can accept different effort words (Gemini 4 Carbon vs Neon).
    ...(cfg.effort ? { effortVocabulary: cfg.effort } : {}),
    deadline,
  })) {
    if (chunk.text) {
      raw += chunk.text;
      const piece = scanner.push(chunk.text);
      if (piece) {
        decoded += piece;
        yield { type: "delta", text: piece };
      }
    }
    if (chunk.usage) {
      ({ tokenIn, tokenOut } = chunk.usage);
      yield {
        type: "usage",
        tokenIn,
        tokenOut,
        ...(chunk.usageSnapshot ? { snapshot: true } : {}),
      };
    }
    if (chunk.stopReason) stopReason = chunk.stopReason;
    if (chunk.refusalCategory) refusalCategory = chunk.refusalCategory;
    if (chunk.estReasoningTokens) reasoningFloor += chunk.estReasoningTokens;
  }

  // A provider that never reported usage (defensive) still must count against
  // the cost cap — fall back to the ~4 chars/token estimate, marked as such
  // so neither the result view nor the ledger presents it as a measurement.
  let usageEstimated = false;
  if (tokenIn === 0) {
    tokenIn = Math.ceil((system.length + userInput.length) / 4);
    usageEstimated = true;
  }
  if (tokenOut === 0 && raw.length > 0) {
    tokenOut = Math.ceil(raw.length / 4) + reasoningFloor;
    usageEstimated = true;
  }

  let payload;
  let salvaged = false;
  let truncated = false;
  try {
    payload = parseEnhancePayload(raw);
  } catch (e) {
    if (scanner.done && decoded.trim() !== "") {
      // The output string demonstrably completed (its closing quote was
      // seen) — a malformed tail must not discard a paid, fully-streamed
      // result. Recover it; the rationale is honestly empty.
      payload = { output: decoded.trim(), rationale: "" };
      salvaged = true;
    } else if (
      stopReason !== undefined &&
      REFUSAL_STOPS.has(stopReason) &&
      decoded.trim() === ""
    ) {
      // The model DECLINED: a clean HTTP 200 whose stop reason is a refusal,
      // with nothing usable in it. Say that, in those words — falling through
      // to the parse error told the user the model "returned a non-JSON
      // response", which blames the wrong thing and suggests no next step.
      // Only when nothing decoded: a filter that fires after a complete
      // output is the salvage branch above, and what streamed was paid for.
      throw new ProviderRefusalError(cfg.provider, refusalCategory);
    } else if (
      stopReason !== undefined &&
      LENGTH_STOPS.has(stopReason) &&
      decoded.trim() !== ""
    ) {
      // The envelope is unfinished because the model ran out of budget, not
      // because it misbehaved — and every token that DID arrive was paid for
      // (the route settles the ledger from streamedChars either way). Throwing
      // discarded the lot, billing the user for a result they could not keep.
      //
      // `truncated`, and deliberately NOT `salvaged`: salvage means the output
      // string demonstrably COMPLETED and only the rationale was lost, and its
      // copy in the result view says "the prompt above is complete". Setting
      // both would render that sentence directly above "the prompt above is
      // incomplete". Different failure, different flag, different sentence.
      payload = { output: decoded.trim(), rationale: "" };
      truncated = true;
    } else if (stopReason !== undefined && LENGTH_STOPS.has(stopReason)) {
      // Length stop with nothing usable decoded: there is no partial to keep,
      // and a `done` carrying an empty output would render as a successful
      // empty prompt. The error is still the honest answer.
      throw new Error(
        "The model hit its length limit before finishing. Try a lower thinking level or a shorter prompt.",
      );
    } else {
      throw e;
    }
  }
  yield {
    type: "done",
    result: {
      ...payload,
      tokenIn,
      tokenOut,
      modelUsed: cfg.model,
      costUsd: computeCost(target, tokenIn, tokenOut),
      ...(salvaged ? { salvaged: true } : {}),
      ...(truncated ? { truncated: true } : {}),
      ...(usageEstimated ? { usageEstimated: true } : {}),
    },
  };
}

/** Stop/finish wire values that mean "the model ran out of output budget"
 *  (Anthropic: max_tokens · OpenAI-compat: length · Gemini: MAX_TOKENS ·
 *  Mistral: model_length). */
const LENGTH_STOPS = new Set(["length", "max_tokens", "MAX_TOKENS", "model_length"]);

/** Buffered form — a drain of the stream, so there is exactly one code path.
 *  No production caller (the route streams); its sole consumer is the
 *  stream/drain equivalence assertion in tests/unit/stream.test.ts. */
export async function enhance(args: EnhanceArgs): Promise<EnhanceOutput> {
  for await (const event of enhanceStream(args)) {
    if (event.type === "done") return event.result;
  }
  // Unreachable: enhanceStream either yields `done` or throws.
  throw new Error("The model stream ended without a result.");
}
