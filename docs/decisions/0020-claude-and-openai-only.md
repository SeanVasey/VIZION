# ADR-0020: Claude and OpenAI only

- **Status:** the roster is superseded by
  [ADR-0023](./0023-all-developers-return.md); "retiring is not renaming" stands
- **Date:** 2026-12-22

## Context

The roster had grown to twenty-one models from twelve developers. That meant
twelve API keys, six streaming adapters, six effort vocabularies, and a picker
long enough to need its own scroll handling. The owner asked for Claude and
OpenAI only, on their current versions.

Of 93 saved prompts in production, 39 were written by models from the other ten
developers. Those have to stay readable and correctly labelled.

## Decision

**Eight targets:** Fable 5.2, Opus 5.6, Sonnet 5.6, Haiku 5.5, GPT-6.3 Astra,
GPT-6.2 Sol, GPT-6.1 Terra and GPT-6 Luna. The owner named Opus, Sonnet and the
four GPT models. Fable 5.2 and Haiku 5.5 stay because they are the current
versions of those two Claude tiers.

**Retiring is not renaming.** Earlier changes renamed the database label, so an
Opus 5 prompt became an "Opus 5.5" prompt. This one adds labels and renames none:

- `TARGET_MODELS` is what can be picked and run.
- `RETIRED_MODELS` is what saved prompts may still carry. Each entry names a
  `successor`.
- `resolveTargetId` answers "what do I run?" and follows the successor. Drafts,
  the pinned model, the account default and requests from an old tab use it.
- `resolveStoredTargetId` answers "what do I record or filter by?" and leaves a
  retired id alone. Library saves, the offline outbox and the model filter use it.

**The ten other developers keep their icons and colours**, because the Library
still shows them. The picker hides a developer with no live model.

**The removed adapters are deleted**, not kept behind a flag.

## Consequences

- The migration is safe to apply while the previous build is live.
- The database enum keeps sixteen labels nothing new writes. Postgres can't drop
  enum values, so this costs nothing.
- Auto and image analysis choose between two providers instead of twelve, so an
  outage at one leaves only the other.
- Bringing a developer back means a new adapter and key. Its saved prompts, icon
  and colour are already in place.
- Prompts can no longer be tuned for Gemini, Grok or the other removed engines.
