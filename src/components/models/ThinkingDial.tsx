"use client";

import { memo, useState } from "react";
import { StopSlider } from "@/components/ui/StopSlider";
import { THINKING_STOPS, THINKING_TOP_NOTE } from "@/components/models/dial-stops";
import { THINKING_LADDER, type ThinkingLadderLevel } from "@/lib/constants";

/**
 * Thinking depth: the word, and the line that sets it.
 *
 * Two grid items, not one box. The word sits beside the model's name and the
 * line takes the full width under both, so its stops are far enough apart to
 * aim a thumb at. The word follows the finger during a drag.
 *
 * Not `<input type=range>`: globals.css floors inputs at 16px on iOS, and a
 * native range cannot show named stops.
 */
// Memoized: the composer re-renders per keystroke and per stream flush, and
// every prop here is stable (PERF-006).
export const ThinkingDial = memo(ThinkingDialImpl);

function ThinkingDialImpl({
  value,
  onChange,
  label,
}: {
  /** The chosen level, or null for Auto. One value for every model. */
  value: ThinkingLadderLevel | null;
  /** `null` goes back to Auto. */
  onChange: (next: ThinkingLadderLevel | null) => void;
  /** Accessible name, e.g. "Thinking depth". */
  label: string;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const index = value ? THINKING_LADDER.indexOf(value) + 1 : 0;

  return (
    <>
      {/* aria-hidden: the slider's own name and value say this. */}
      <p
        aria-hidden="true"
        className="font-body flex items-baseline gap-1.5 whitespace-nowrap text-[0.9375rem] font-medium min-[390px]:text-base"
      >
        Thinking
        {/* As wide as the longest level, so "Thinking" holds still while the
            level changes under a drag. */}
        <span className="grid text-right font-semibold">
          <span className="invisible col-start-1 row-start-1">Medium</span>
          <span data-dial-level="" className="col-start-1 row-start-1">
            {THINKING_STOPS[preview ?? index]!.label}
          </span>
        </span>
      </p>
      <StopSlider
        className="col-span-2"
        label={label}
        stops={THINKING_STOPS}
        index={index}
        note={THINKING_TOP_NOTE}
        onPreview={setPreview}
        onCommit={(next) =>
          onChange(next === 0 ? null : (THINKING_LADDER[next - 1] ?? null))
        }
      />
    </>
  );
}
