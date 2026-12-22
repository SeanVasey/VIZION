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

Eight targets from two developers
([ADR-0020](./decisions/0020-claude-and-openai-only.md); the text of each
convention is `TARGET_CONVENTIONS` in `src/lib/providers/formatters.ts`). Model
strings live in server config so swaps are a config change, not a refactor.

Sixteen earlier targets are **retired**: they can't be picked or run, but saved
prompts written by them keep their name and colour. `RETIRED_MODELS` in
`src/lib/constants.ts` lists them, each with the live model that takes over a
draft, a pinned pick or an open tab.

### Thinking dial

ONE reasoning-depth dial, for every model ([ADR-0018](./decisions/0018-one-ladder.md)):
**Auto · Low · Medium · High · Max**. Every model takes one.
It is a slider, not a menu: `role="slider"` on the pill, arrow keys stepping the
ladder, and a capsule track that expands over the pill under a tap or a hold
([ADR-0014](./decisions/0014-dials.md)); at the screen's edge a held drag keeps
stepping on a timer (edge auto-step, ADR-0018).

The level rides the enhance request in the app's vocabulary (validated
server-side against `THINKING_LEVELS`); the **adapter** translates it onto the
model's own words through one table, `providerEffort` in
`src/lib/providers/errors.ts`. The vocabulary is chosen **per target**
(`TARGETS[id].effort` in `src/lib/providers/config.ts`), not per provider
(ADR-0018, Amendment 1): GPT-6.3 Astra stops at `xhigh` on Chat Completions,
where the other OpenAI models go on to `max`.

| Vocabulary | Targets                                       | Parameter              | low · medium · high · max → |
| ---------- | --------------------------------------------- | ---------------------- | --------------------------- |
| `five`     | Fable 5.2 · Opus 5.6 · Sonnet 5.6 · Haiku 5.5 | `output_config.effort` | low · medium · high · max   |
| `five`     | GPT-6.2 Sol · GPT-6.1 Terra · GPT-6 Luna      | `reasoning_effort`     | low · medium · high · max   |
| `toXhigh`  | GPT-6.3 Astra                                 | `reasoning_effort`     | low · medium · high · xhigh |

Both rows are monotone and keep the ends honest: Low is the model's cheapest
word, Max its costliest. `minimal` and `xhigh` remain in the wire vocabulary for
old drafts and stores. `minimal` goes out as `low`; `xhigh` is a real word on
both and rides through.

"Auto" (the default) sends no level from the client; the **route** resolves it
to the app's own default for the job, using the same tier split routing uses
(`defaultThinkingLevel` in `src/lib/enhance/auto-target.ts`). A heavy job —
a structure-inventing mode, or a long or media-bearing input — gets `high`. A
light job gets `medium`. Vendor defaults are not inherited by an untuned run.
The route echoes what it chose as
`resolvedThinking` on the result — present only when the dial was on Auto — and the result meta reads it back as, for example,
"· Medium thinking (auto)". The selection persists as one value in the UI
store, whatever the model.

A completed turn the model **declined** — a refusal stop reason (`refusal`,
`content_filter`; `REFUSAL_STOPS`) with nothing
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

| Layer                                     | z-index  | Where                                                 |
| ----------------------------------------- | -------- | ----------------------------------------------------- |
| Glass/chrome `::before` tints             | `-1`     | `.glass-chrome` / `.glass-nav` pseudo                 |
| Content (mode-rig cells, bottom-nav base) | `1`–`10` | in-flow chrome                                        |
| Sticky result action bar                  | `30`     | `TransformationDiff`                                  |
| Fixed chrome (header, FAB, keyboard bar)  | `40`     | `ScreenHeader` · `NewPromptFab` · `KeyboardActionBar` |
| Bottom nav                                | `50`     | `BottomNav`                                           |
| Avatar-crop modal                         | `60`     | `SettingsPanel`                                       |
| Sheets                                    | `70`     | `Sheet`                                               |
| Toasts                                    | `80`     | `Toast`                                               |
| Skip-to-content link                      | `100`    | root layout                                           |

The one non-obvious relation — toast (`80`) over FAB (`40`) so a confirmation
is never hidden behind the compose button — is intentional. Keep new overlays
inside these bands rather than inventing new literals.

## Offline / eviction posture

Server is the source of truth. The client calls `navigator.storage.persist()`,
re-hydrates from Supabase on launch, and flushes an IndexedDB outbox on
`visibilitychange` — local storage never holds the only copy of a prompt.
