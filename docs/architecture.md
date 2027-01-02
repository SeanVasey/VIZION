# VIZION — Architecture

Condensed from the v1 planning docs (`docs/history/VIZION FINAL PLAN v1.md §3`,
`docs/history/VIZION-product-spec.md §2`). Those are historical (ADR-0005); this
working map plus the code are the canon of record.

## Layers

```
Client (PWA, Next.js 15 · React 19)
  ├─ App shell (Workbox precache) · Zustand (UI state) · TanStack Query (server state)
  ├─ Routes: /enhance  /library  /profile  /(auth)
  └─ Service worker strategies (below)
        │  HTTPS — model keys never client-side
        ▼
Next Route Handlers (Node serverless) — Provider Adapter
  ├─ /api/enhance   mode + target → per-model formatter → provider
  ├─ /api/media     extract → attributes (P5)
  └─ atomic admission: rate limit + cost cap + hold, one per-user lock
        │
        ▼
Supabase — Postgres (RLS) · Auth (magic/GitHub/Google) · Storage (avatars, media)
```

## Service-worker strategy (FINAL_PLAN §3)

| Surface                   | Strategy                        | Cache            |
| ------------------------- | ------------------------------- | ---------------- |
| Same-origin static assets | stale-while-revalidate          | `vizion-shell`   |
| Navigations               | **network-only** (never cached) | —                |
| Mutations (save/version)  | `online` + `visibilitychange`   | IndexedDB outbox |
|                           | flush, scoped to the account    |                  |

Navigations are network-only because Cache Storage is origin-wide, not
account-scoped, and `/library`, `/library/[id]` and `/profile` are
server-rendered with the account's content. They are still _routed_ (via
`NetworkOnly`) rather than left unmatched: `setCatchHandler` only runs for a
request some Workbox route handled, so an unrouted navigation would fail
offline to the browser's own error page instead of the fallback.

`vizion-enhance` and `vizion-library` do not exist. The routes that would have
populated them were removed — one targeted POST-only endpoints a GET runtime
route can never match (its only live effect was caching Supabase `/auth/v1`
session PII), the other targeted `/api/library` and `/api/prompts`, endpoints
that have never existed. Library data flows through server components and
server actions.

A failed navigation is caught and served the precached `/offline.html`. The SW is
hand-authored at `src/lib/pwa/sw-src.js` and compiled to `public/sw.js` by
`scripts/build-sw.mjs` (Workbox `injectManifest`) via the `prebuild` hook.

## Safe-area v2 — luminance-polarity template

`src/lib/pwa/safe-area.ts` computes WCAG relative luminance of a surface color and
derives the content polarity + iOS status-bar style generically (no per-app tuning).
`ThemeManager` applies the resolved `theme-color` + `apple-mobile-web-app-status-bar-style`
on every theme change; CSS `env(safe-area-inset-*)` utilities handle layout insets.

## Provider adapter (P3)

A single `enhance(input, mode, target)` interface fans out to model-specific formatters:

- **Fable 5.2** — goal + constraints briefs over step-by-step scaffolds; XML sections for layered context.
- **Opus 5.6** — XML-tagged sections, CoT scaffolds where reasoning helps, structured for long context.
- **Sonnet 5.6** — clear direct instructions, XML sections for layered context, literal precision.
- **Haiku 5.5** — compact self-contained brief: one goal, the constraints that matter, the exact output shape; the small, fast tier.
- **GPT-6.3 Astra** — goal and finished-answer criteria up front, planning left to the engine; explicit schema where wanted.
- **GPT-6.2 Sol** — terse directive instructions; exact output format or schema spelled out where a machine-readable result is wanted.
- **GPT-6.1 Terra** — goal-first directive brief; the balanced mid tier.
- **GPT-6 Luna** — short self-contained prompts, explicit format; the small, fast tier.
- **DeepSeek V4 Pro** — plain complete problem statement, reasoning left to the engine, explicit format.
- **Gemini 4 Carbon** — goal, constraints and finished-answer criteria, planning left to the engine; the deep-reasoning tier.
- **Gemini 4 Neon** — concrete well-scoped instructions with explicit grounding; for engineering work, files, interfaces and acceptance criteria named outright.
- **Gemini 4 Helium** — concrete grounded instructions in a tight brief; goal and constraints in separate blocks; the fast tier.
- **Muse Wonder 1.0** — goal and done-criteria up front, the route left to the engine; numbered constraints, output contract near the top.
- **Muse Spark 1.3** — explicit goal up front, numbered constraints, output contract at the top.
- **MiniMax M4 · M3.1 Flash** — tight ordered brief; goal, constraints, and deliverable up front.
- **Mistral Large 4 · Mistral 5 Flash** — concise front-loaded instructions; economy over scaffolding.
- **Mistral 5 Nano** — compact self-contained brief: one goal, the constraints that matter, the format inline; the small, fast tier.
- **Kimi K3.1 Pro** — clear goal + constraints with key context front-loaded; long-context friendly.
- **Kimi K3.2 Flash** — the same, plus a stated answer length and task boundaries; the fast tier.
- **Hydra 1 Flash · Sonar** — research-brief phrasing: scope, time window, source/citation expectations.
- **Qwen4 Max** — well-separated task/context/format sections; language expectations stated.
- **Grok 4.7** — direct plain-spoken instructions, inline context, explicit output format.
- **GLM-5.4** — labeled task/context/constraints/format parts; acceptance criteria stated.

Twenty-six targets from twelve developers
([ADR-0023](./decisions/0023-all-developers-return.md); the text of each
convention is `TARGET_CONVENTIONS` in `src/lib/providers/formatters.ts`). Model
strings live in server config so swaps are a config change, not a refactor. Six
of the developers (DeepSeek, Meta, MiniMax, Moonshot, Qwen, Z.ai) speak the OpenAI
chat shape and share `openai-compat.ts`; the other six have an adapter each.

Six earlier targets are **retired**: they can't be picked or run, but saved
prompts written by them keep their name and colour. `RETIRED_MODELS` in
`src/lib/constants.ts` lists them, each with the live model that takes over a
draft, a pinned pick or an open tab.

### Thinking dial

ONE reasoning-depth dial, for every model ([ADR-0018](./decisions/0018-one-ladder.md)):
**Low · Medium · High · Max**, or Auto, which sends no level. It is hidden for a pinned model whose API has
no depth setting (Perplexity's two; `TARGET_HAS_THINKING` in
`src/lib/constants.ts`) and always shown under Auto.
It is a slider, not a menu, and it is dragged where it lies: `ui/StopSlider`
under the model's line, with the thumb under the finger and a glide to the
nearest stop on release ([ADR-0022](./decisions/0022-slider-in-place.md)). Auto
is a switch past Max that the same thumb drops into
([ADR-0024](./decisions/0024-auto-is-a-switch.md)). Arrow keys step the levels.
Auto's routing slider in the model sheet is the same component.

The level rides the enhance request in the app's vocabulary (validated
server-side against `THINKING_LEVELS`); the **adapter** translates it onto the
model's own words through one table, `providerEffort` in
`src/lib/providers/errors.ts`. The vocabulary is chosen **per target**
(`TARGETS[id].effort` in `src/lib/providers/config.ts`), not per provider
(ADR-0018, Amendment 1), because two models from one developer can differ:
GPT-6.3 Astra stops at `xhigh` where the other OpenAI models go on to `max`, and
Gemini 4 Carbon stops at `high` where Neon and Helium add `xhigh`.

| Vocabulary | Targets                                                                               | Wire parameter                                              | low · medium · high · max → |
| ---------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------- |
| `five`     | Fable 5.2 · Opus 5.6 · Sonnet 5.6 · Haiku 5.5                                         | `output_config.effort`                                      | low · medium · high · max   |
| `five`     | GPT-6.2 Sol · GPT-6.1 Terra · GPT-6 Luna · both Muse · both MiniMax · Kimi K3.2 Flash | `reasoning_effort`                                          | low · medium · high · max   |
| `toXhigh`  | GPT-6.3 Astra · Grok 4.7 · Gemini 4 Neon · Gemini 4 Helium                            | `reasoning_effort` (Gemini: `thinkingConfig.thinkingLevel`) | low · medium · high · xhigh |
| `toHigh`   | Mistral Large 4 · Gemini 4 Carbon                                                     | `reasoning_effort` (Gemini: `thinkingConfig.thinkingLevel`) | low · medium · high · high  |
| `three`    | DeepSeek V4 Pro · Kimi K3.1 Pro · GLM-5.4 · Mistral 5 Flash · Mistral 5 Nano          | `reasoning_effort`                                          | low · high · high · max     |
| `threeX`   | Qwen4 Max                                                                             | `reasoning_effort`                                          | low · high · high · xhigh   |
| none       | Hydra 1 Flash · Sonar                                                                 | nothing is sent                                             | the dial is hidden          |

Every row is monotone and keeps the ends honest: Low is the model's cheapest word,
Max its costliest. `minimal` and `xhigh` remain in the wire vocabulary for old
drafts and stores. `minimal` goes out as `low`; `xhigh` rides through where it is a
real word and folds onto `high` where it is not.

"Auto" (the default) sends no level from the client; the **route** resolves it
to the app's own default for the job, using the same tier split routing uses
(`defaultThinkingLevel` in `src/lib/enhance/auto-target.ts`). A heavy job —
a structure-inventing mode, or a long or media-bearing input — gets `high`. A
light job gets `medium`, or `low` where the model has no medium of its own
(`hasDistinctMedium`). Vendor defaults are not inherited by an untuned run.
The route echoes what it chose as
`resolvedThinking` on the result — present only when the dial was on Auto and the model has a depth setting — and the result meta reads it back as, for example,
"· Medium thinking (auto)". The selection persists as one value in the UI
store, whatever the model.

A completed turn the model **declined** — a refusal stop reason (`refusal`,
`content_filter`, Gemini's `SAFETY` family; `REFUSAL_STOPS`) with nothing
decoded — is raised as `ProviderRefusalError` and reaches the client as a 422
error event that says the model declined, rather than as "non-JSON response".

## Data model (P2/P4)

Entities: `User · Profile · OAuthIdentity · Prompt · PromptVersion · MediaAsset ·
ActivityEvent · Collection · Draft · UsageEvent · UsageReservation`. Most tables
carry `user_id` with RLS `auth.uid() = user_id`; `PromptVersion` is the exception
— it has no `user_id` and its policies traverse the parent prompt's ownership
(`exists (select 1 from prompts …)`), keeping one source-of-ownership truth.
`PromptVersion` rows are immutable snapshots; `Prompt.current_ver` points at the active
one. Full field-level schema in `docs/history/VIZION-product-spec.md §5.1` (v1-era,
historical — ADR-0005).

`supabase/migrations/` is the whole schema, from `create type public.theme`
onward — not a patch set layered on a hosted base. `npm run db:verify` replays
it from empty; `docs/runbooks/migrations.md` covers applying, verifying, and
diffing against the hosted project.

## z-index ladder (DSN-018)

The stacking order is coherent but was documented only in a component comment.
The full ladder, lowest to highest:

| Layer                                     | z-index  | Where                                |
| ----------------------------------------- | -------- | ------------------------------------ |
| Content (mode-rig cells, bottom-nav base) | `1`–`10` | in-flow chrome                       |
| Sticky result action bar                  | `30`     | `TransformationDiff`                 |
| Fixed chrome (header, keyboard bar)       | `40`     | `ScreenHeader` · `KeyboardActionBar` |
| Bottom nav                                | `50`     | `BottomNav`                          |
| Avatar-crop modal                         | `60`     | `SettingsPanel`                      |
| Sheets                                    | `70`     | `Sheet`                              |
| Toasts                                    | `80`     | `Toast`                              |
| Skip-to-content link                      | `100`    | root layout                          |

The one non-obvious relation — toast (`80`) over the bars (`40`, `50`) so a
confirmation is never hidden behind them — is intentional. Keep new overlays
inside these bands rather than inventing new literals.

## Offline / eviction posture

Server is the source of truth. The client calls `navigator.storage.persist()`,
re-hydrates from Supabase on launch, and flushes an IndexedDB outbox on
`visibilitychange` — local storage never holds the only copy of a prompt.
