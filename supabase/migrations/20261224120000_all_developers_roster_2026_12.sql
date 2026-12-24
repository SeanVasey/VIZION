-- The other developers return, on their current models (ADR-0023).
--
--   + gemini_helium          gemini-helium             ($1.50/$7.50)
--   + gemini_3_5_flash_lite  gemini-3.5-flash-lite     ($0.30/$2.50)
--   + minimax_m4             MiniMax-M4                ($0.80/$3.10)
--   + hydra_1_flash          perplexity/hydra-1-flash  ($0.15/$0.50)
--   + sonar                  perplexity/sonar          ($0.25/$2.50)
--   + glm_5_4                glm-5.4                   ($1.40/$4.40)
--
-- Every other returning model kept its label when it left, so it needs nothing
-- here. ADD only, never RENAME: a prompt written by Gemini 4 Hydrogen, Sonar
-- Pro or GLM-5.3 keeps saying so (src/lib/constants.ts RETIRED_MODELS).
--
-- Safe to apply while the old build is running, and must be applied BEFORE the
-- new one deploys. `npm run check:db-enum` confirms it.

ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'gemini_helium' BEFORE 'gemini_4_hydrogen';
ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'gemini_3_5_flash_lite' AFTER 'gemini_4_hydrogen';
ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'minimax_m4' BEFORE 'minimax_m3_1_flash';
ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'hydra_1_flash' BEFORE 'sonar_pro';
ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'sonar' BEFORE 'sonar_pro';
ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'glm_5_4' BEFORE 'glm_5_3';
