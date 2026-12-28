# ADR-0023: All twelve developers return, on current models

- **Status:** accepted
- **Date:** 2026-12-24
- **Supersedes:** the roster in [ADR-0020](./0020-claude-and-openai-only.md)

## Context

ADR-0020 cut the roster to Claude and OpenAI. Two days later the owner asked for
the other developers back, on their newest models, with a closer look at Google's
lineup because it had moved. Every vendor's own documentation was read again on
2026-12-24.

## Decision

**Twenty-three targets.** The eight Claude and OpenAI models stay as they are. The
other ten developers come back like this:

| Developer  | Models                                          | Compared with the roster before ADR-0020           |
| ---------- | ----------------------------------------------- | -------------------------------------------------- |
| Google     | Gemini 4 Carbon, Gemini 4 Neon, Gemini 4 Helium | Helium replaces Hydrogen                           |
| MiniMax    | M4, M3.1 Flash                                  | M4 is new                                          |
| Perplexity | Sonar, Hydra 1 Flash                            | both new; Sonar Pro has no equivalent on their API |
| Z.ai       | GLM-5.4                                         | replaces GLM-5.3 and can read images               |
| Meta       | Muse Wonder 1.0, Muse Spark 1.3                 | unchanged                                          |
| DeepSeek   | V4 Pro                                          | unchanged                                          |
| Mistral    | Large 4                                         | unchanged                                          |
| Moonshot   | Kimi K3.1 Pro                                   | unchanged                                          |
| Qwen       | Qwen4 Max                                       | unchanged                                          |
| xAI        | Grok 4.7                                        | unchanged                                          |

**Google gets its three strongest.** The owner chose Carbon, Neon and Helium, so
Gemini 3.5 Flash-Lite, Google's cheapest current model, is left out.

**Replaced models are retired, not renamed**, as ADR-0020 set out. Hydrogen,
Sonar Pro and GLM-5.3 move to `RETIRED_MODELS` beside Opus 5.5, Sonnet 5.5 and
GPT-6.2 Astra.

**Perplexity gets its own adapter.** Its chat endpoint lost support on 2026-09-27,
and the replacement has a different request and stream shape. Web search is a paid
tool there. It stays off, because the cost cap counts tokens and would not see it.

**Auto skips Perplexity's two models**, which are built to sit behind that search.
A pinned pick still works. They have no depth setting either, so the Thinking dial
is hidden for them.

## Consequences

- Twelve keys and seven adapters to keep current, the cost ADR-0020 removed.
- Auto chooses among twenty-one models again. Quality and Balanced still lead with
  Claude and OpenAI. Budget sends heavy jobs to Mistral Large 4.
- Five database labels are added. The migration is safe to apply while the previous
  build is live, and must be applied before this one is.
- Several returning models have never answered a live request from VIZION;
  `docs/runbooks/providers.md` lists which.
