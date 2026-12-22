import { STORED_MODELS } from "@/lib/constants";

/**
 * Model id → display label, retired models included.
 *
 * Its own module so client components can read labels without pulling in a
 * component that happens to have built the same map privately — three surfaces
 * had already declared `new Map(TARGET_MODELS.map(...))` locally.
 */
export const MODEL_LABELS = new Map<string, string>(
  STORED_MODELS.map((m) => [m.id, m.label]),
);
