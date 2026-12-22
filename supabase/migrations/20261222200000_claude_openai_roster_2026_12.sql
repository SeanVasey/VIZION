-- The 2026-12 roster: Claude and OpenAI only (owner direction; ADR-0020).
--
--   + opus_5_6        claude-opus-5-6      ($4/$20)
--   + sonnet_5_6      claude-sonnet-5-6    ($2/$10)
--   + gpt_6_3_astra   gpt-6.3-astra        ($8/$40)
--
-- ADD, not RENAME, unlike every roster migration before this one. Rows keep
-- the model that actually wrote them: an Opus 5.5 prompt stays Opus 5.5, and
-- the prompts written by models that left the roster (Grok, Gemini, Mistral
-- and the rest) keep their labels too. src/lib/constants.ts RETIRED_MODELS
-- carries their names and says which live model takes over for new runs.
--
-- Because nothing is renamed:
--   * it is safe to apply before the deploy, and safe with the old build still
--     running — old code never writes the new labels and its own still exist;
--   * no content hash changes, so there is no re-key to ship beside it.
--
-- Apply BEFORE deploying: the new build writes the new labels, which do not
-- exist until this runs. `npm run check:db-enum` confirms it.

ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'opus_5_6' BEFORE 'opus_5_5';
ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'sonnet_5_6' BEFORE 'sonnet_5_5';
ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'gpt_6_3_astra' BEFORE 'gpt_6_2_astra';
