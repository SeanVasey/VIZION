# Runbook — model providers (P3)

The enhance engine routes each **target** to its provider. Keys are **server-side only**
(never in the client bundle) and read inside `/api/enhance`.

## Keys (server env / Vercel project env)

```
ANTHROPIC_API_KEY=   # Fable 5.2 + Opus 5.6 + Sonnet 5.6 + Haiku 5.5
OPENAI_API_KEY=      # GPT-6.3 Astra + GPT-6.2 Sol + GPT-6.1 Terra + GPT-6 Luna
DEEPSEEK_API_KEY=    # DeepSeek V4 Pro
GOOGLE_API_KEY=      # Gemini 4 Carbon + Gemini 4 Neon + Gemini 4 Helium
META_API_KEY=        # Muse Wonder 1.0 + Muse Spark 1.3
MINIMAX_API_KEY=     # MiniMax M4 + MiniMax M3.1 Flash
MISTRAL_API_KEY=     # Mistral Large 4 + 5 Flash + 5 Nano
MOONSHOT_API_KEY=    # Kimi K3.1 Pro + K3.2 Flash
PERPLEXITY_API_KEY=  # Hydra 1 Flash + Sonar
DASHSCOPE_API_KEY=   # Qwen4 Max (Alibaba Cloud Model Studio)
XAI_API_KEY=         # Grok 4.7
ZAI_API_KEY=         # GLM-5.4
```

Twenty-six targets, twelve keys
([ADR-0023](../decisions/0023-all-developers-return.md)). All twelve names were
set in the Vercel project (production and preview) on 2026-12-24. That shows a
key exists, not that the vendor still accepts it.

| Key                  | Where to create it                                    |
| -------------------- | ----------------------------------------------------- |
| `DEEPSEEK_API_KEY`   | platform.deepseek.com                                 |
| `GOOGLE_API_KEY`     | Google AI Studio                                      |
| `META_API_KEY`       | developer.meta.com (Meta Model API)                   |
| `MINIMAX_API_KEY`    | platform.minimax.io (international)                   |
| `MISTRAL_API_KEY`    | console.mistral.ai (a Codestral key is refused here)  |
| `MOONSHOT_API_KEY`   | platform.moonshot.ai (international)                  |
| `PERPLEXITY_API_KEY` | perplexity.ai → Settings → API                        |
| `DASHSCOPE_API_KEY`  | Alibaba Cloud Model Studio (international, Singapore) |
| `XAI_API_KEY`        | xAI console                                           |
| `ZAI_API_KEY`        | z.ai open platform                                    |

**Region matters** for MiniMax, Moonshot and Qwen: the adapters call the
international hosts, and a China-region key gets a 401 there.

**The Anthropic key must be scoped to a workspace.** Pick one when creating the
key. An unscoped key needs an `anthropic-workspace-id` header that the adapter does
not send, so every Claude call returns a 400 "This API key is not scoped to a
workspace" (seen in production 2026-12-29).

**Opus 5.6 needs 30-day data retention** on the Anthropic organization. Under zero
data retention every Opus 5.6 call returns a 400.

A target whose key is absent returns **503** with a "not configured" message; the other
targets keep working. Magic-link/profile features don't need these.

Keys must be able to call the provider's standard inference endpoint (Anthropic
Messages, Chat Completions, Gemini `generateContent`, Perplexity Agent API). A
restricted / project-scoped key without that permission passes the "configured"
check but the provider rejects the call with **401/403 "insufficient
permissions"** — use an unrestricted key or grant the inference scope.
`/api/media` retries such failures on another configured provider
(see `docs/runbooks/media.md`); `/api/enhance` surfaces them directly.

### Any provider's 401/403 is the SERVER'S key, and the message now says so

Every adapter routes its HTTP failures through `describeProviderFailure`
(`src/lib/providers/errors.ts`): a 401/403 names the env var to replace and says
the key was refused, not the prompt; a 404 points at the `MODEL_*` override; and
`[<provider>] upstream error <status>` is logged with `console.warn` (it survives
the production strip) so the deployment logs carry it.

### Gemini key/project refusals ("Your project has been denied access")

> Diagnosed in production 2026-08: every Gemini run failed with
> **"Gemini request failed: Your project has been denied access. Please
> contact support."** That sentence is **Google's own 403 body**, relayed
> verbatim by the adapter — it is _not_ a VIZION capability limit, and
> "support" means _Google's_ support. Google returns it when the **Google
> Cloud project behind `GOOGLE_API_KEY`** has lost access to the Gemini API
> (project flagged/denied by Google's abuse systems, API disabled or terms
> unaccepted on that project, or a free-tier project in a state that now
> requires linked billing). The adapter, endpoint (`v1beta`
> `streamGenerateContent?alt=sse`), and the model string
> are all correct in this failure mode — no code or model change fixes
> it.
>
> Remediation, in order:
>
> 1. In Google AI Studio, create a **fresh API key under a different (or
>    newly created) project** with the Gemini API enabled — and billing
>    linked, if the account's tier requires it. Verify it with a one-off
>    `curl` `generateContent` call before deploying.
> 2. Replace `GOOGLE_API_KEY` in the Vercel project env (Vercel → vizion →
>    Settings → Environment Variables) and redeploy.
> 3. While there, confirm no stray `MODEL_GEMINI` override points at a
>    preview/allowlisted id — an entitlement the project lacks surfaces the
>    same way.
> 4. If a fresh project is also denied, the _account_ is flagged — that one
>    genuinely is "contact Google support" (or use a different Google
>    account's key).
>
> The adapter now appends the remediation hint to 401/403 messages and logs
> `[google] upstream error <status>` server-side (`console.warn` survives the
> production strip), so the next refusal is visible in the Vercel runtime
> logs instead of only in one client's error paragraph.

> **Deploy note:** each key needs adding to the Vercel project env (Vercel →
> vizion → Settings → Environment Variables). Until a key is set, that
> provider's target returns 503 "not configured" while the rest keep working —
> keys can therefore be added one at a time.

## Model strings (env-overridable — D9)

Defaults live in `src/lib/providers/config.ts`; override per deployment:

```
MODEL_FABLE=claude-fable-5-2       # Fable 5.2
MODEL_OPUS=claude-opus-5-6         # Opus 5.6 — the default target
MODEL_SONNET=claude-sonnet-5-6     # Sonnet 5.6
MODEL_HAIKU=claude-haiku-5-5       # Haiku 5.5
MODEL_GPT_ASTRA=gpt-6.3-astra      # GPT-6.3 Astra
MODEL_GPT=gpt-6.2-sol              # GPT-6.2 Sol (the variable keeps its old name)
MODEL_GPT_TERRA=gpt-6.1-terra      # GPT-6.1 Terra
MODEL_GPT_LUNA=gpt-6-luna          # GPT-6 Luna
MODEL_DEEPSEEK=deepseek-v4-pro     # DeepSeek V4 Pro
MODEL_GEMINI_CARBON=gemini-4-carbon  # Gemini 4 Carbon
MODEL_GEMINI_NEON=gemini-4-neon    # Gemini 4 Neon
MODEL_GEMINI=gemini-helium         # Gemini 4 Helium (the fast slot; it was Hydrogen)
MODEL_MUSE_WONDER=muse-wonder-1.0  # Muse Wonder 1.0
MODEL_MUSE=muse-spark-1.3          # Muse Spark 1.3
MODEL_MINIMAX_M4=MiniMax-M4        # MiniMax M4
MODEL_MINIMAX=MiniMax-M3.1-Flash   # MiniMax M3.1 Flash
MODEL_MISTRAL=mistral-large-4-0    # Mistral Large 4
MODEL_MISTRAL_FLASH=mistral-5-flash  # Mistral 5 Flash (public preview)
MODEL_MISTRAL_NANO=mistral-5-nano  # Mistral 5 Nano (public preview)
MODEL_KIMI=kimi-k3.1-pro           # Kimi K3.1 Pro
MODEL_KIMI_FLASH=kimi-k3.2-flash   # Kimi K3.2 Flash
MODEL_HYDRA=perplexity/hydra-1-flash  # Hydra 1 Flash
MODEL_SONAR=perplexity/sonar       # Sonar (the prefix is required)
MODEL_QWEN=qwen4-max               # Qwen4 Max
MODEL_GROK=grok-4.7                # Grok 4.7
MODEL_GLM=glm-5.4                  # GLM-5.4
```

The labels in the picker are named product targets; set the env to the exact
model string your account serves. Swapping a model is a config change, not a
refactor. A blank value (what a copied `.env.example` line sets) is read as
unset and the default applies (`strEnv` in `config.ts`).

> **A `MODEL_*` / `PRICE_*` override OUTLIVES a roster move.** A slot keeps its
> variable name when its model moves: a deployment that still sets
> `MODEL_OPUS=claude-opus-5` goes on calling Opus 5 **under the Opus 5.6 label
> and price**, and nothing fails — the only tell is the model string in the
> result meta. After a roster change, delete every `MODEL_*` and `PRICE_*` you no
> longer mean.

> **Verified ids and prices**, USD per 1M tokens in/out. Claude and OpenAI were
> read on 2026-12-22, Mistral 5 and Kimi on 2026-12-29, the rest on 2026-12-24, from the
> vendor's own page except where noted. `pricesVerifiedAt` on each `TARGETS` entry carries the date.
>
> | Model              | Id                         | Price          |
> | ------------------ | -------------------------- | -------------- |
> | Fable 5.2          | `claude-fable-5-2`         | $8 / $40       |
> | Opus 5.6           | `claude-opus-5-6`          | $4 / $20       |
> | Sonnet 5.6         | `claude-sonnet-5-6`        | $2 / $10       |
> | Haiku 5.5          | `claude-haiku-5-5`         | $0.10 / $0.50  |
> | GPT-6.3 Astra      | `gpt-6.3-astra`            | $8 / $40       |
> | GPT-6.2 Sol        | `gpt-6.2-sol`              | $2 / $10       |
> | GPT-6.1 Terra      | `gpt-6.1-terra`            | $1 / $5        |
> | GPT-6 Luna         | `gpt-6-luna`               | $0.10 / $0.50  |
> | DeepSeek V4 Pro    | `deepseek-v4-pro`          | $1.32 / $3.96  |
> | Gemini 4 Carbon    | `gemini-4-carbon`          | $4 / $20       |
> | Gemini 4 Neon      | `gemini-4-neon`            | $3 / $15       |
> | Gemini 4 Helium    | `gemini-helium`            | $1.50 / $7.50  |
> | Muse Wonder 1.0    | `muse-wonder-1.0`          | $4 / $20       |
> | Muse Spark 1.3     | `muse-spark-1.3`           | $1.25 / $4.25  |
> | MiniMax M4         | `MiniMax-M4`               | $0.80 / $3.10  |
> | MiniMax M3.1 Flash | `MiniMax-M3.1-Flash`       | $0.15 / $0.60  |
> | Mistral Large 4    | `mistral-large-4-0`        | $0.70 / $2.10  |
> | Mistral 5 Flash    | `mistral-5-flash`          | $0.21 / $0.60  |
> | Mistral 5 Nano     | `mistral-5-nano`           | $0.105 / $0.30 |
> | Kimi K3.1 Pro      | `kimi-k3.1-pro`            | $2 / $10       |
> | Kimi K3.2 Flash    | `kimi-k3.2-flash`          | $0.30 / $1.20  |
> | Hydra 1 Flash      | `perplexity/hydra-1-flash` | $0.15 / $0.50  |
> | Sonar              | `perplexity/sonar`         | $0.25 / $2.50  |
> | Qwen4 Max          | `qwen4-max`                | $1.50 / $4.50  |
> | Grok 4.7           | `grok-4.7`                 | $2 / $6        |
> | GLM-5.4            | `glm-5.4`                  | $1.40 / $4.40  |
>
> - **Both Kimi prices were read on 2026-12-29** from platform.kimi.ai; the
>   table on its pricing page still did not load.
> - Haiku's rate holds for prompts up to 100K tokens, a boundary `MAX_INPUT_CHARS`
>   keeps far away. DeepSeek's is the peak-hours rate.
> - Where a vendor lists a promotional rate, carry the **base** one: overcounting is
>   the safe side of a spend limit.
> - **A price change is a cost-cap change AND a routing change**, because Auto ranks
>   by the live `PRICE_*` values.

> **A vendor's app picker is not its API model list.** Labels such as ChatGPT's
> "Ultra" or "Light" are reasoning-depth options on one model, not model strings.
> An invented id 404s every call, and since `/api/media` reads 404 as a config
> error, media analysis would silently fall back to another provider. Always take
> model strings from the vendor's model-ID table.

## Thinking levels (per-request)

Reasoning depth is a **request option**, not a model string — and since
2026-09 it is **one ladder for every model** (ADR-0018): the composer's
"Thinking" dial offers Auto · Low · Medium · High · Max for every model that has
a depth setting (all but Perplexity's two, where the dial is hidden), the route validates the level against the app's vocabulary and resolves Auto
to a task-shaped default, and each adapter translates the level onto the
model's own words through one table (`providerEffort`,
`src/lib/providers/errors.ts`).

The vocabulary is chosen **per target** (`TARGETS[id].effort` in
`src/lib/providers/config.ts`; ADR-0018, Amendment 1), because two models behind
one API can differ. Vocabularies are named for their shape, not for a vendor:

| Vocabulary | Targets                                                                               | Wire parameter                                              | low · medium · high · max → |
| ---------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------- |
| `five`     | Fable 5.2 · Opus 5.6 · Sonnet 5.6 · Haiku 5.5                                         | `output_config.effort`                                      | low · medium · high · max   |
| `five`     | GPT-6.2 Sol · GPT-6.1 Terra · GPT-6 Luna · both Muse · both MiniMax · Kimi K3.2 Flash | `reasoning_effort`                                          | low · medium · high · max   |
| `toXhigh`  | GPT-6.3 Astra · Grok 4.7 · Gemini 4 Neon · Gemini 4 Helium                            | `reasoning_effort` (Gemini: `thinkingConfig.thinkingLevel`) | low · medium · high · xhigh |
| `toHigh`   | Mistral Large 4 · Gemini 4 Carbon                                                     | `reasoning_effort` (Gemini: `thinkingConfig.thinkingLevel`) | low · medium · high · high  |
| `three`    | DeepSeek V4 Pro · Kimi K3.1 Pro · GLM-5.4 · Mistral 5 Flash · Mistral 5 Nano          | `reasoning_effort`                                          | low · high · high · max     |
| `threeX`   | Qwen4 Max                                                                             | `reasoning_effort`                                          | low · high · high · xhigh   |
| none       | Hydra 1 Flash · Sonar                                                                 | nothing is sent                                             | the dial is hidden          |

`tests/unit/provider-effort.test.ts` pins the table.

- **Gemini's levels go out in capitals** (`LOW` … `XHIGH`), as Google's API
  reference spells them.
- **GPT-6.3 Astra's Max sends `xhigh`.** On Chat Completions, which this adapter
  calls, Astra takes low · medium · high · xhigh. `max` is a Responses API value
  and can come back as a 400 `unsupported_value`.
- **"Auto" is resolved by the route, not the vendor.** The client sends no level;
  `/api/enhance` calls `defaultThinkingLevel(mode, inputChars, hasMedia)`. A heavy
  job (expand / reformat / adapt, or a long or media-bearing input) gets `high`;
  a light one gets `medium`, or `low` on a model with no medium of its own (the
  `three` and `threeX` rows, where Medium is a second name for High).
- **Several vendors default to `max`** (Kimi, GLM, Muse Wonder, MiniMax). A run
  never inherits that, because the route always resolves a level.
- **The route says what Auto chose.** The `done` event's result carries
  `resolvedThinking`, present only when the dial was on Auto, and the result meta
  shows it, e.g. "· Medium thinking (auto)".
- **Legacy stops fold, never 400.** `minimal` and `xhigh` stay in
  `THINKING_LEVELS` for old drafts and stores.
- **Anthropic:** thinking bills as output tokens against `max_tokens`, so the
  adapter raises the ceiling at `xhigh`/`max` (64k). Never send the retired
  `thinking.budget_tokens`. Thinking can't be disabled on Opus 5.6 or Sonnet 5.6.
- **OpenAI:** `none` is rejected by GPT-6.2 Sol and is never sent; the ladder's
  floor is `low`.
- **Cost:** higher levels spend more output tokens, which the daily cap counts
  like any other output.

## Refusals: the model declined (422), not "non-JSON response"

A completed, HTTP-200 turn whose stop reason is a **refusal** and which
produced no output is now reported as what it is. The adapter layer
(`src/lib/providers/adapter.ts`) checks the provider's raw stop reason against
`REFUSAL_STOPS` (`errors.ts`) — Anthropic `refusal`, `content_filter` on the
Chat Completions APIs, Gemini's `SAFETY` family — and, when nothing decoded, throws `ProviderRefusalError`.
`/api/enhance` turns that into an error event with **status 422** and the
sentence `The model declined this request (category). Nothing was produced —
try a different target model, or rephrase the prompt.` (the parenthesis appears
only when the provider gave a category). Not a 502: nothing
upstream failed — the key is fine, the model id is served, the request was
well-formed. Before this, the empty stream fell through to "The model returned
a non-JSON response.", which names the wrong party and offers no next step.

- The category is the provider's own word when it gave one (Anthropic's
  `stop_details.category`, read through a widened type because the vendored
  SDK's delta type predates the field). It is relayed for display, never
  interpreted.
- **Only when nothing decoded.** A filter that fires after a complete output
  is the existing salvage path — what streamed was paid for and is kept.
- **Server-side refusal fallbacks are deliberately NOT enabled.** Anthropic's
  `fallbacks` beta would retry a refused turn on another model server-side. A
  fallback model bills at its own rate, and the cost ledger prices a run by
  its **target** (`computeCost(target, …)`), so a fallback would be charged at
  the wrong rate with no ledger row saying so. Enabling it is a
  cost-accounting decision for the owner, not an adapter default; the user's
  remedy today is the one the sentence names — pick another target or rephrase.

## Output ceilings (`max_tokens`)

Most adapters send **16k** by default and **32k** for the deep tier
(High / Max), because reasoning bills against the same ceiling. Anthropic's is
described under "Thinking levels". Qwen gets 32k and 64k (`MAX_TOKENS_QWEN`
caps both), and Perplexity always 16k. When a model moves, read its published range
rather than inheriting the old one: too high fails every run with a 400, too low
truncates.

## Connection policy: idle, not elapsed

Every streaming adapter bounds itself on **silence**, not on total time.

| constant            | default | what it means                                                                                             |
| ------------------- | ------- | --------------------------------------------------------------------------------------------------------- |
| `PROVIDER_IDLE_MS`  | 60s     | Time since the last token. The one that should ever fire.                                                 |
| `PROVIDER_TOTAL_MS` | 285s    | Absolute wall across the stream's lifetime. **Must stay under** the enhance route's `maxDuration` (300s). |
| `MEDIA_TIMEOUT_MS`  | 55s     | `/api/media` only — a bounded one-shot under a `maxDuration=60` route.                                    |

### What the SDK `timeout` option actually covers

Read this before reasoning about any of the above, because the obvious
assumption is wrong and this repo shipped it once.

In both vendored SDKs the timeout timer is armed around `fetch()` and cleared
the moment that promise settles — `openai/src/core.ts:597-602`
(`.finally(() => clearTimeout(timeout))`) and
`@anthropic-ai/sdk/src/client.ts:729-733`. **A streaming `fetch()` resolves at
the response headers**, and the body is consumed afterwards, so `timeout` bounds
connect-and-headers and nothing after it. Once the first byte lands, the SDK
stops bounding the stream entirely.

Two things follow:

- The retired `PROVIDER_TIMEOUT_MS = 55_000` was **not** what truncated long
  runs mid-stream — it could not have been. The route's `maxDuration = 60` was:
  the platform killed the whole function. The raised window is therefore the
  primary fix, not a supporting one.
- A total budget **cannot** be expressed as the SDK `timeout`. That timer is
  already gone by the time the body streams, so a continuously productive
  stream would outlive it and be killed by the platform instead — skipping the
  route's `finally` block and stranding the spend hold, the exact PRV-002 leak.

So both budgets are enforced in application code. `withIdleTimeout`
(`src/lib/providers/idle-timeout.ts`) wraps the stream loop in
every SDK adapter (`google.ts` does the same by hand) and holds the idle timer **and** an absolute deadline taken at the
first call; the total does not reset on a chunk, which is the entire point.

`PROVIDER_TOTAL_MS` is still passed as the SDK `timeout` as well, where it does
usefully bound a hang before headers.

Cancellation is not optional and not cosmetic. Both SDKs implement
`[Symbol.asyncIterator]` as an **async generator**, and that protocol queues a
`return()` behind an already-pending `next()` — and at idle-out there is always
a `next()` in flight. So each adapter passes `withIdleTimeout` the SDK's own
abort handle (`stream.controller.abort()`, `MessageStream.abort()`), which is
called first: it aborts the HTTP request, settles the pending read, and lets the
queued `return()` run. Without it the error cannot even propagate, and the
connection keeps streaming tokens nobody reads — and keeps billing for them.

**`maxDuration` and `PROVIDER_TOTAL_MS` are a pair.** If the route window ever
drops below the total backstop, the platform kills the function first and skips
the `finally` block that settles the spend hold — the exact leak PRV-002 exists
to prevent. `tests/unit/provider-policy.test.ts` pins the inequality. Raising
`maxDuration` past 300 requires a Vercel plan whose Node-runtime limit allows
it.

## Cost cap & rate limit

```
COST_CAP_USD_PER_DAY=2.00   # daily spend cap per user
RATE_LIMIT_PER_MIN=20       # requests / minute per user
# Optional pricing overrides (USD per 1M tokens) used for the cap:
PRICE_OPUS_IN= PRICE_OPUS_OUT= PRICE_GPT_IN= PRICE_GPT_OUT= …   # .env.example lists all
```

Both limits — the per-minute rate window **and** the daily cost cap — are
enforced atomically **before** any model call by the `spend_reserve` RPC under a
per-user advisory lock (ADR-0009), fronted by a per-instance in-memory burst
limiter (`src/lib/security/rate-limit.ts`). Every run settles into a
`usage_events` row (tokens + cost) via `spend_settle` — that ledger is what the
reservation math reads.

## Auto routing (`src/lib/enhance/auto-target.ts` + `src/lib/providers/manifest.ts`)

Auto is a **static, precomputed policy — deliberately not a model call**. Two
inputs live in the manifest: an editorial `strength` rank (1–10, one rationale
comment per entry — re-rank there, never inline) and a `speed` class. Cost
comes from the live `TARGETS` prices as a blended $/1M at a documented 1:1
in:out mix.

At module load the router materializes **six ladders** — {quality, balanced,
budget} × {light, heavy}:

- The **tier** is the old table's split, kept verbatim: polish/clarify/condense
  are `light` until >4,000 chars or an attachment escalates; expand/reformat/
  adapt are always `heavy`.
- Each ladder orders every model except Perplexity's two (`autoExcluded`: they
  are built to sit behind web search, which VIZION does not turn on): **quality** sorts by strength then price;
  **balanced** does the same under a price ceiling (premium-tier models rank
  after everything else) and, on the light tier, puts `fast` models first;
  **budget** sorts by price then strength. A strength floor per (preference,
  tier) decides who may lead; below-floor targets are appended, never
  dropped, so a ladder can't be emptied.
- Resolution walks the ladder and takes the **first target whose provider key
  is configured** — Auto can never resolve to a 503. Nothing configured =
  ladder head + the route's ordinary pre-stream 503.

The media route uses the same ladders pinned to the heavy tier (`resolveAutoVisionTarget`).

The same tier classifier (`classifyTier`) also resolves the **Thinking dial's**
Auto, so routing and depth cannot disagree about what kind of job this is.

Operational couplings to know:

- **`PRICE_*` overrides re-rank Auto.** The router prices candidates from the
  live `TARGETS` values, so a pricing override is a routing change, not just a
  cap change. After editing Vercel env, sanity-check what Budget resolves to.
  A **stale** override does the same silently: after a roster bump, a
  `PRICE_*` left at the previous model's rate ranks the new model by the old
  price (see the override note under "Model strings").
- **A key added or removed re-routes Auto** on the next invocation —
  availability is part of the policy, by design.
- The exported `AUTO_LADDERS` are the test surface: `auto-target.test.ts`
  derives its expectations from them and from live `TARGETS`, so price moves
  don't rot the suite.

## Vendor notes

### Google Gemini

The lineup read on 2026-12-24. All of these accept images.

| Model                      | State                                              | In VIZION |
| -------------------------- | -------------------------------------------------- | --------- |
| Gemini 4 Carbon            | current, strongest                                 | yes       |
| Gemini 4 Neon              | current, middle                                    | yes       |
| Gemini 4 Helium            | GA 2026-12-18, succeeds Hydrogen at the same price | yes       |
| Gemini 3.5 Flash-Lite      | current, cheapest (there is no Gemini 4 Lite)      | no        |
| Gemini 4 Hydrogen          | still served, superseded                           | retired   |
| Gemini 4 Argon             | redirects to Carbon since 2026-12-15               | no        |
| Gemini 3.8 Flash           | promo price ends 2026-12-31, then Helium's price   | no        |
| Gemini 2.5 Pro / 2.5 Flash | shut down 2026-12-01                               | no        |

- "Thinking" and "Fast" in Google's app are thinking levels, not model ids.
- The adapter calls `generateContent`. Google labels it legacy but "fully
  supported", with no end date. Helium is documented on it. Carbon and Neon
  are not explicitly confirmed there.
- Helium is in Google's Gemini 4 family and VIZION labels it that way, but its id is
  `gemini-helium`. `gemini-4-helium` does not exist.
- **The owner chose Carbon, Neon and Helium** (2026-12-24). Adding
  Flash-Lite later needs a new database label as well as a `TARGETS` entry.

### Perplexity

Perplexity ended support for the Sonar chat endpoint on 2026-09-27, and its
replacement does not accept `sonar-pro`. `perplexity.ts` calls the replacement,
the **Agent API** (`https://api.perplexity.ai/v1`, through the OpenAI SDK's
Responses client), with Perplexity's own two models.

**Web search is off.** It is a tool billed at $2.50 per 1,000 calls, which the
per-token cost cap can't see. Turning it on means counting those calls in
`usage_events` first.

### xAI

The docs now live at docs.grok.com and show `https://api.grok.com/v1`. The adapter
still calls `https://api.x.ai/v1`, which nothing marks as deprecated and which
answered live runs on 2026-11-30. If Grok fails at the connection, try the new
host first.

### Qwen

Alibaba is moving this API from the shared `dashscope-intl.aliyuncs.com` host to
one host per workspace. Set `QWEN_BASE_URL` when yours is moved; both the enhance
adapter and image analysis read it.

### Mistral

Large 4 is GA. **Mistral 5 Flash and Nano are public previews** (since
2026-12-17), so their ids, prices and behaviour can move without notice. They
take `low` · `high` · `max`; Large 4 takes `low` · `medium` · `high`.

**Auto skips both** while they are previews without a live run here. At these
prices they would otherwise lead Budget on every job. To let Auto use them, drop
`autoExcluded` in `src/lib/providers/manifest.ts`.

### Kimi

K3.2 Flash takes `low` · `medium` · `high` · `xhigh` · `max`; K3.1 Pro takes
`low` · `high` · `max`. Both default to `max`. Flash is in Auto's pool.

### Looked at and not added (2026-12-24)

- **`deepseek-flash`:** a smaller model that can see. V4 Pro is still the flagship.
- **Muse Ember and Glimmer:** Meta recommends Spark 1.3 for new work.

## What is not verified

The verification gate has no provider keys, so what is green is unit tests over
request builders and stubbed streams: evidence that the app sends what the docs say
each API accepts, not that each API accepts it. The production usage ledger, read
2026-12-29, shows which models have really answered:

| Evidence in the ledger                      | Models                                                                                                                                                                                                                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| This exact model has produced output        | Fable 5.2 · Opus 5.6 · Sonnet 5.6 · GPT-6.3 Astra · GPT-6.2 Sol · GPT-6.1 Terra · DeepSeek V4 Pro · Muse Spark 1.3 · MiniMax M4 · MiniMax M3.1 Flash · Mistral Large 4 · Mistral 5 Flash · Mistral 5 Nano · Kimi K3.1 Pro · Hydra 1 Flash · Qwen4 Max · Grok 4.7 · GLM-5.4 |
| Only an older model from the same developer | Gemini 4, all three (3.6 Flash) · Muse Wonder 1.0 (via Spark) · Sonar (Sonar Pro, on the old endpoint) · GPT-6 Luna (5.6 Luna)                                                                                                                                             |
| Not yet run on this version                 | Haiku 5.5 · Kimi K3.2 Flash                                                                                                                                                                                                                                                |

On the first live run of each model in the last two rows, check that:

- the id resolves on the deployment's key (a 404 names the `MODEL_*` override; a
  401/403 names the key)
- it accepts the effort word sent. **GLM-5.4's are inferred:** Z.ai says its text
  parameters match GLM-5.3's (low · high · max) but doesn't list them
- an image analysis returns attributes at `low` effort within 4096 tokens
- a refused turn reaches the user as a 422 (pinned only against synthetic stop
  reasons so far)

Record the first live result here, dated, and move the model up a row.

**2026-12-29:** Mistral 5 Flash, Mistral 5 Nano and Mistral Large 4 each answered
one Clarify run on a new Mistral key, with token counts reported by the vendor.
Opus 5.6 answered on a new Anthropic key.

## Modes (`src/lib/enhance/modes.ts`)

Six enhancement modes drive the transformation. `MODE_INSTRUCTIONS` carries the per-mode
instruction; `buildSystemPrompt` wraps it with the target's idioms:

| Mode         | Intent                                                              |
| ------------ | ------------------------------------------------------------------- |
| **Clarify**  | Resolve ambiguity, sharpen the existing ask — no new requirements.  |
| **Polish**   | Corrections only — spelling/grammar/word-order, stay near original. |
| **Expand**   | Add structure, constraints, examples, acceptance criteria.          |
| **Condense** | Strip to the minimum viable prompt; keep every load-bearing part.   |
| **Reformat** | Restructure the same intent into a cleaner shape.                   |
| **Adapt**    | Re-render into the target engine's idiomatic syntax (id: `target`). |

**The output is the prompt itself.** Every mode × target prompt carries an
`OUTPUT_CONTRACT` (`src/lib/providers/formatters.ts`): the `output` field must be
the improved prompt — the single message the user pastes into the target engine's
message box, in the author's voice. The model must never emit role labels
(`System:` / `User:` / `Assistant:` / `Developer:`), never write a system prompt or
persona spec for a hypothetical assistant, and never embed the input as a "message
to respond to". Without this, the target idioms read as an instruction to script
roles, and Expand/Reformat/Adapt returned a role-labelled system prompt instead of
the transformed prompt.

**Shape-preserving modes.** `Clarify` and `Polish` are in a `SHAPE_PRESERVING` set
(`src/lib/providers/formatters.ts`). For these, `buildSystemPrompt` swaps the target's
structural idioms (Claude XML sections, GPT JSON specs) for a
format-preservation directive scoped to the transformed prompt — so prose stays prose
instead of being rebuilt into bullet lists / markdown, while the JSON response envelope
is explicitly exempt. The other four modes keep the target idioms — restructuring is
their point.

## How a request flows

`POST /api/enhance { input, mode, target }` → auth (401 if signed out) → cap check (429 if
over) → `enhance()` builds the system prompt (mode + target idioms), calls the provider,
parses the JSON `{ output, rationale }` → server computes the word-diff → logs usage →
returns `{ output, rationale, diff, tokens, costUsd, usage }`. The client renders the
transformation diff with copy/share/export. Under an Auto dial the result also
carries `resolvedThinking` (and, under Auto routing, `resolvedTarget` +
`resolvedReason`); a model that declined the request ends the stream with a 422
error event instead (see "Refusals" above).
