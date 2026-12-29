-- Mistral 5 Flash and Mistral 5 Nano join the roster beside Mistral Large 4.
--
--   + mistral_5_flash   mistral-5-flash   ($0.21/$0.60)
--   + mistral_5_nano    mistral-5-nano    ($0.105/$0.30)
--
-- ADD only: no row changes, and Large 4 keeps its label.
--
-- Safe to apply while the old build is running, and must be applied BEFORE the
-- new one deploys. `npm run check:db-enum` confirms it.

ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'mistral_5_flash' AFTER 'mistral_large_4';
ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'mistral_5_nano' AFTER 'mistral_5_flash';
