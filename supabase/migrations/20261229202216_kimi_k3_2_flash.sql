-- Kimi K3.2 Flash joins the roster beside Kimi K3.1 Pro.
--
--   + kimi_k3_2_flash   kimi-k3.2-flash   ($0.30/$1.20)
--
-- ADD only: no row changes, and K3.1 Pro keeps its label.
--
-- Safe to apply while the old build is running, and must be applied BEFORE the
-- new one deploys. `npm run check:db-enum` confirms it.

ALTER TYPE model_target ADD VALUE IF NOT EXISTS 'kimi_k3_2_flash' AFTER 'kimi_k3_1_pro';
