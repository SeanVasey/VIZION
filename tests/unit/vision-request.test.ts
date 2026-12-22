import { describe, expect, it, vi } from "vitest";

/** What /api/media sends each vendor. The clients are mocked whole: OpenAI's
 *  keeps its own reference to fetch, so stubbing the global one lets a real
 *  request through. */
const sent = vi.hoisted(() => ({ openai: vi.fn(), anthropic: vi.fn() }));
vi.mock("openai", () => ({
  default: class {
    static APIError = class extends Error {};
    chat = { completions: { create: sent.openai } };
  },
}));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    static APIError = class extends Error {};
    messages = { create: sent.anthropic };
  },
}));

import { describeImage } from "@/lib/providers/vision";

vi.stubEnv("ANTHROPIC_API_KEY", "a-test");
vi.stubEnv("OPENAI_API_KEY", "o-test");

describe("describeImage — the request each provider gets", () => {
  // Reasoning bills against the output cap before any JSON is written, so the
  // call asks for the least of it and leaves room.
  it("OpenAI: low effort, 4096 tokens, a JSON object", async () => {
    sent.openai.mockResolvedValue({
      choices: [{ message: { content: '{"style":"flat"}' } }],
      usage: { prompt_tokens: 7, completion_tokens: 3 },
    });
    const result = await describeImage("AAAA", "image/png", "gpt_6_3_astra");
    expect(sent.openai.mock.calls[0]![0]).toMatchObject({
      model: "gpt-6.3-astra",
      reasoning_effort: "low",
      max_completion_tokens: 4096,
      response_format: { type: "json_object" },
    });
    expect(result).toMatchObject({ tokenIn: 7, tokenOut: 3 });
  });

  it("Anthropic: low effort, 4096 tokens", async () => {
    sent.anthropic.mockResolvedValue({
      content: [{ type: "text", text: "{}" }],
      usage: { input_tokens: 5, output_tokens: 2 },
    });
    const result = await describeImage("AAAA", "image/png", "opus_5_6");
    expect(sent.anthropic.mock.calls[0]![0]).toMatchObject({
      model: "claude-opus-5-6",
      output_config: { effort: "low" },
      max_tokens: 4096,
    });
    expect(result).toMatchObject({ tokenIn: 5, tokenOut: 2 });
  });
});
