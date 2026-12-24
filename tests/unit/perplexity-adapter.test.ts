import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderError, type ProviderStreamChunk } from "@/lib/providers/errors";

/** The SDK is replaced whole: it won't construct in this browser-like suite. */
const sdk = vi.hoisted(() => ({ create: vi.fn(), options: vi.fn() }));
vi.mock("openai", () => ({
  default: class {
    static APIError = class extends Error {
      status?: number;
    };
    constructor(options: unknown) {
      sdk.options(options);
    }
    responses = { create: sdk.create };
  },
}));

import OpenAI from "openai";
import { buildPerplexityParams, streamPerplexity } from "@/lib/providers/perplexity";

function answerWith(events: unknown[]) {
  sdk.create.mockResolvedValue({
    controller: { abort: vi.fn() },
    async *[Symbol.asyncIterator]() {
      yield* events;
    },
  });
}

async function drain(): Promise<ProviderStreamChunk[]> {
  const chunks: ProviderStreamChunk[] = [];
  for await (const c of streamPerplexity("SYS", "IN", "perplexity/sonar")) chunks.push(c);
  return chunks;
}

const usage = { input_tokens: 12, output_tokens: 34, total_tokens: 46 };

beforeEach(() => vi.stubEnv("PERPLEXITY_API_KEY", "p-test"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("Perplexity Agent API request", () => {
  it("sends the prompt and nothing that costs extra or fails", () => {
    // No `tools`: web search is billed per call, outside the token cost cap.
    // No `response_format`: Hydra can answer it with a 500.
    expect(buildPerplexityParams("perplexity/sonar", "SYS", "IN")).toEqual({
      model: "perplexity/sonar",
      instructions: "SYS",
      input: "IN",
      max_output_tokens: 16_000,
      stream: true,
    });
  });

  it("calls the Agent API host, which replaced the Sonar chat endpoint", async () => {
    answerWith([{ type: "response.completed", response: { usage } }]);
    await drain();
    expect(sdk.options.mock.calls[0]![0]).toMatchObject({
      apiKey: "p-test",
      baseURL: "https://api.perplexity.ai/v1",
      maxRetries: 0,
    });
  });
});

describe("Perplexity Agent API stream", () => {
  it("yields text as it arrives and the usage at the end, ignoring the rest", async () => {
    answerWith([
      { type: "response.created", response: {} },
      { type: "response.output_text.delta", delta: '{"output":' },
      { type: "response.output_text.delta", delta: '"ok"}' },
      { type: "response.output_text.done", text: '{"output":"ok"}' },
      { type: "response.completed", response: { usage } },
    ]);
    expect(await drain()).toEqual([
      { text: '{"output":' },
      { text: '"ok"}' },
      { usage: { tokenIn: 12, tokenOut: 34 } },
    ]);
  });

  it("reports a hit ceiling in the word the adapter knows", async () => {
    answerWith([
      {
        type: "response.incomplete",
        response: { usage, incomplete_details: { reason: "max_output_tokens" } },
      },
    ]);
    expect(await drain()).toContainEqual({ stopReason: "max_tokens" });
  });

  it("surfaces a failed run, after its usage", async () => {
    answerWith([
      { type: "response.failed", response: { usage, error: { message: "overloaded" } } },
    ]);
    const stream = streamPerplexity("SYS", "IN", "perplexity/sonar");
    expect((await stream.next()).value).toEqual({
      usage: { tokenIn: 12, tokenOut: 34 },
    });
    await expect(stream.next()).rejects.toThrow("Perplexity request failed: overloaded");
  });

  it("names the key when Perplexity refuses it, and keeps the status", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const refused = Object.assign(
      new (OpenAI.APIError as unknown as new (m: string) => Error)("401 bad key"),
      { status: 401 },
    );
    sdk.create.mockRejectedValue(refused);
    const error = await drain().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect((error as ProviderError).status).toBe(401);
    expect((error as Error).message).toContain("PERPLEXITY_API_KEY");
  });
});
