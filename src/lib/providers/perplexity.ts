import "server-only";
import OpenAI from "openai";
import { PROVIDER_MAX_RETRIES } from "@/lib/providers/config";
import {
  ProviderError,
  ProviderNotConfiguredError,
  describeProviderFailure,
  type ProviderRequestOptions,
  type ProviderStreamChunk,
} from "@/lib/providers/errors";
import { providerBudget, withIdleTimeout } from "@/lib/providers/idle-timeout";

/**
 * Perplexity's Agent API. It replaced the Sonar chat endpoint, whose support
 * ended on 2026-09-27, and speaks the OpenAI SDK's Responses shape
 * (docs.perplexity.ai/docs/agent-api/openai-compatibility, 2026-12-24).
 */
const PERPLEXITY_BASE_URL = "https://api.perplexity.ai/v1";

/**
 * Pure request builder, exported for tests.
 *
 * What is NOT sent matters here:
 * - No `tools`. Web search is opt-in on this API and bills per call, which the
 *   per-token cost cap can't see. Rewriting a prompt doesn't need the web.
 * - No `response_format`. Only `json_schema` is accepted, and Hydra can answer
 *   it with a 500. The system prompt already demands the JSON envelope.
 * - No `reasoning`. Neither model documents an effort setting.
 */
export function buildPerplexityParams(
  model: string,
  system: string,
  input: string,
): OpenAI.Responses.ResponseCreateParamsStreaming {
  return {
    model,
    instructions: system,
    input,
    max_output_tokens: 16_000,
    stream: true,
  };
}

/** Streaming Perplexity call: raw text deltas, then usage and a stop reason
 *  from the final event. Server-side only; the key never reaches the client. */
export async function* streamPerplexity(
  system: string,
  input: string,
  model: string,
  opts: ProviderRequestOptions = {},
): AsyncGenerator<ProviderStreamChunk> {
  const apiKey = process.env.PERPLEXITY_API_KEY;
  if (!apiKey) throw new ProviderNotConfiguredError("perplexity");

  const { deadline, timeoutMs } = providerBudget("perplexity", opts.deadline);
  const client = new OpenAI({
    apiKey,
    baseURL: PERPLEXITY_BASE_URL,
    timeout: timeoutMs,
    maxRetries: PROVIDER_MAX_RETRIES,
  });

  try {
    const stream = await client.responses.create(
      buildPerplexityParams(model, system, input),
    );
    for await (const event of withIdleTimeout(stream, "perplexity", {
      deadline,
      cancel: () => stream.controller.abort(),
    })) {
      switch (event.type) {
        case "response.output_text.delta":
          if (event.delta) yield { text: event.delta };
          break;
        case "response.completed":
        case "response.incomplete":
        case "response.failed": {
          // Usage first: a failed run may still have been billed.
          const { usage, incomplete_details, error } = event.response;
          if (usage) {
            yield {
              usage: { tokenIn: usage.input_tokens, tokenOut: usage.output_tokens },
            };
          }
          if (event.type === "response.failed") {
            throw new ProviderError(
              "perplexity",
              `Perplexity request failed: ${error?.message ?? "no reason given"}`,
            );
          }
          if (event.type === "response.incomplete") {
            // The adapter knows the output ceiling as `max_tokens`.
            const reason = incomplete_details?.reason;
            yield {
              stopReason:
                reason === "max_output_tokens" ? "max_tokens" : (reason ?? "incomplete"),
            };
          }
          break;
        }
      }
    }
  } catch (error) {
    // Already shaped (e.g. the idle-timeout 504) — re-wrapping drops status.
    if (error instanceof ProviderNotConfiguredError || error instanceof ProviderError) {
      throw error;
    }
    if (error instanceof OpenAI.APIError) {
      throw new ProviderError(
        "perplexity",
        describeProviderFailure(
          "perplexity",
          "Perplexity",
          "PERPLEXITY_API_KEY",
          error.status,
          error.message,
        ),
        error.status,
      );
    }
    throw new ProviderError(
      "perplexity",
      error instanceof Error ? error.message : "Unknown Perplexity error.",
    );
  }
}
