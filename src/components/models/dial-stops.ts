import type { SliderStop } from "@/components/ui/StopSlider";
import {
  AUTO_PREFERENCES,
  AUTO_PREFERENCE_LABEL,
  THINKING_LADDER,
  THINKING_LEVEL_LABEL,
} from "@/lib/constants";

/** Thinking: one list for every model (ADR-0018). Auto is the first stop, so
 *  dragging fully left is the way back to "send no level". */
export const THINKING_STOPS: readonly SliderStop[] = [
  { id: "auto", label: "Auto" },
  ...THINKING_LADDER.map((level) => ({ id: level, label: THINKING_LEVEL_LABEL[level] })),
];

/** Auto's routing preference, cheapest first so the filled line grows with
 *  spend. AUTO_PREFERENCES is quality-first and test-pinned, so the display
 *  order is derived here and the constant is left alone. */
export const ROUTING_STOPS: readonly SliderStop[] = [...AUTO_PREFERENCES]
  .reverse()
  .map((p) => ({ id: p, label: AUTO_PREFERENCE_LABEL[p] }));

/** What each last stop costs, which its name does not say. */
export const THINKING_TOP_NOTE = "Deepest reasoning, slowest and highest cost";
export const ROUTING_TOP_NOTE = "Strongest models, spends your cap faster";
