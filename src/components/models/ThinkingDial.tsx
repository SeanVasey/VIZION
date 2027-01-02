"use client";

import { memo, useState } from "react";
import { StopSlider } from "@/components/ui/StopSlider";
import { THINKING_STOPS, THINKING_TOP_NOTE } from "@/components/models/dial-stops";
import { THINKING_LADDER, type ThinkingLadderLevel } from "@/lib/constants";

const TOP = THINKING_LADDER.length - 1;

/**
 * Thinking depth: the word, a gauge, and the slider that sets them.
 *
 * Two grid items, not one box. The word sits beside the model's name and the
 * slider takes the full width under both, so its stops are far enough apart to
 * aim a thumb at. The word and the gauge follow the finger during a drag.
 *
 * Auto is not a depth, so it is not a stop: it is a switch at the far end that
 * the thumb drops into (ADR-0024). Leaving it goes back to the last level
 * chosen here, or to Medium.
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
  const [last, setLast] = useState<ThinkingLadderLevel>(value ?? "medium");
  if (value && value !== last) setLast(value);

  const index = THINKING_LADDER.indexOf(value ?? last);
  const at = preview ?? (value ? index : TOP + 1);
  const auto = Math.round(at) > TOP;
  // Under Auto this is the level it came from, on its way out of sight.
  const level = THINKING_STOPS[auto ? index : Math.round(at)]?.label;

  return (
    <>
      {/* aria-hidden: the slider's own name and value say this. */}
      <p
        aria-hidden="true"
        className="font-body flex items-center whitespace-nowrap text-[0.9375rem] font-medium min-[390px]:text-base"
      >
        Thinking
        <span
          data-dial-reading=""
          data-auto={auto ? "" : undefined}
          className="dial-reading"
        >
          <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
            {/* As wide as the longest level, so "Thinking" holds still while the
                level changes under a drag. */}
            <span className="grid pl-1.5 text-right font-semibold">
              <span className="invisible col-start-1 row-start-1">Medium</span>
              {/* Keyed by the word, so each one arrives rather than being
                  swapped. */}
              <span
                key={level}
                data-dial-level=""
                className="dial-level col-start-1 row-start-1"
              >
                {level}
              </span>
            </span>
            <DepthGauge share={Math.min(at, TOP) / TOP} live={preview !== null} />
          </span>
        </span>
      </p>
      <StopSlider
        className="col-span-2"
        label={label}
        stops={THINKING_STOPS}
        index={index}
        note={THINKING_TOP_NOTE}
        dock={{
          label: "Auto",
          name: "Auto thinking depth",
          on: value === null,
          onChange: (on) => onChange(on ? null : last),
        }}
        onPreview={setPreview}
        onCommit={(next) => onChange(THINKING_LADDER[next] ?? null)}
      />
    </>
  );
}

/** A 240° dial whose needle is where the thumb is. */
function DepthGauge({
  share,
  live,
}: {
  share: number;
  /** Following a finger: no easing, or it would trail. */
  live: boolean;
}) {
  const arc = "M4.21 16.5A9 9 0 1 1 19.79 16.5";
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      className="dial-gauge h-[1.125rem] w-[1.125rem] shrink-0"
      data-live={live ? "" : undefined}
    >
      <path d={arc} opacity="0.3" />
      <path
        d={arc}
        pathLength={1}
        // A gap longer than the arc, or the next dash's cap shows at its end.
        strokeDasharray="1 2"
        className="dial-gauge-run"
        style={{ strokeDashoffset: 1 - share }}
      />
      <path
        d="M12 12V6.5"
        className="dial-gauge-run"
        style={{ transform: `rotate(${share * 240 - 120}deg)` }}
      />
    </svg>
  );
}
