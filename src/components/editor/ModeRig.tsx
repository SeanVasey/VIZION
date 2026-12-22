"use client";

import { memo, useRef } from "react";
import { MODES, type ModeId } from "@/lib/constants";
import { MODE_BLURB } from "@/lib/enhance/modes";

/**
 * The mode selector, and the headline of the screen (ADR-0021).
 *
 * The chosen mode's name is set as large as the panel allows, with one line
 * saying what it does, over six round icon buttons. The buttons carry no
 * printed label: the name above them IS the label, it changes the moment one
 * is tapped, and picking a mode costs nothing until ENHANCE. Each still has its
 * own accessible name, and a tooltip for a mouse.
 *
 * All six blurbs stay stacked in one grid cell, so the line is sized by the
 * longest and nothing below moves as the mode changes.
 */
export const ModeRig = memo(function ModeRig({
  activeMode,
  onSelect,
}: {
  activeMode: ModeId;
  onSelect: (id: ModeId) => void;
}) {
  const activeIndex = Math.max(
    0,
    MODES.findIndex((m) => m.id === activeMode),
  );
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);

  return (
    <div className="flex flex-col">
      {/* Hidden from assistive tech: the checked radio already says it. Keyed,
          so the new name wipes in each time. */}
      <p
        key={activeMode}
        aria-hidden="true"
        data-mode-name=""
        className="display-xl display-xl-in uppercase text-text"
      >
        {MODES[activeIndex]!.label}
      </p>
      <div id="mode-help-strip" className="mt-1.5 grid items-start">
        {MODES.map((mode) => {
          const shown = mode.id === activeMode;
          return (
            <p
              key={mode.id}
              aria-hidden={!shown}
              className={[
                "font-body col-start-1 row-start-1 text-[0.9375rem] font-medium leading-snug text-text min-[390px]:text-base",
                shown ? "" : "invisible",
              ].join(" ")}
            >
              {MODE_BLURB[mode.id]}
            </p>
          );
        })}
      </div>

      {/* A radiogroup, not a tablist: this is a pick-one control with no panels,
          and radios carry the arrow-key + roving-tabindex contract implemented
          below (WCAG AA). */}
      <div
        role="radiogroup"
        aria-label="Enhancement mode"
        className="relative mt-2.5 flex justify-between [--mode-d:2.75rem] min-[360px]:[--mode-d:3rem]"
        onKeyDown={(e) => {
          const last = MODES.length - 1;
          let next: number;
          switch (e.key) {
            case "ArrowRight":
            case "ArrowDown":
              next = activeIndex === last ? 0 : activeIndex + 1;
              break;
            case "ArrowLeft":
            case "ArrowUp":
              next = activeIndex === 0 ? last : activeIndex - 1;
              break;
            case "Home":
              next = 0;
              break;
            case "End":
              next = last;
              break;
            default:
              return;
          }
          e.preventDefault();
          onSelect(MODES[next]!.id);
          cellRefs.current[next]?.focus();
        }}
      >
        {/* The selection: one disc that slides from button to button. Its
            wrapper is exactly one step wide, so a step is 100% of itself. */}
        <span
          aria-hidden="true"
          data-mode-disc=""
          className="pointer-events-none absolute inset-y-0 left-0 z-[1] transition-transform [transition-duration:var(--motion-slide)] [transition-timing-function:var(--ease-out)]"
          style={{
            width: `calc((100% - var(--mode-d)) / ${MODES.length - 1})`,
            transform: `translateX(${activeIndex * 100}%)`,
          }}
        >
          <span className="block h-[var(--mode-d)] w-[var(--mode-d)] rounded-full bg-laser" />
        </span>
        {MODES.map((mode, i) => {
          const active = activeMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              role="radio"
              aria-label={mode.label}
              aria-checked={active}
              title={mode.label}
              tabIndex={active ? 0 : -1}
              ref={(el) => {
                cellRefs.current[i] = el;
              }}
              aria-describedby={active ? "mode-help-strip" : undefined}
              onClick={() => onSelect(mode.id)}
              className="relative flex h-[var(--mode-d)] w-[var(--mode-d)] items-center justify-center rounded-full bg-[color-mix(in_srgb,currentColor_9%,transparent)]"
            >
              <span
                className={`relative z-[2] transition-colors ${
                  active ? "text-on-laser" : "text-text"
                }`}
              >
                <ModeIcon id={mode.id} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
});

/** 1.5px-stroke, rounded-join icons on a 24px grid (style-guide §1.4). */
function ModeIcon({ id }: { id: ModeId }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    "aria-hidden": true,
    className: "h-[1.375rem] w-[1.375rem]",
  } as const;
  const stroke = {
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (id) {
    case "clarify": // aperture / focus
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="6" {...stroke} />
          <path d="m20 20-3.5-3.5" {...stroke} />
        </svg>
      );
    case "polish": // pencil / light correction
      return (
        <svg {...common}>
          <path d="M4 20h4L18 10l-4-4L4 16v4z" {...stroke} />
          <path d="m13 7 4 4" {...stroke} />
        </svg>
      );
    case "expand": // corner brackets, outward
      return (
        <svg {...common}>
          <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" {...stroke} />
        </svg>
      );
    case "condense": // corner brackets, inward — must differ from expand by
      // GEOMETRY (elbows on the inner box, legs reaching the frame): flipping
      // only a path's draw direction renders an identical glyph.
      return (
        <svg {...common}>
          <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" {...stroke} />
        </svg>
      );
    case "reformat": // structured lines
      return (
        <svg {...common}>
          <path d="M4 6h16M4 12h10M4 18h13" {...stroke} />
        </svg>
      );
    case "target": // concentric target
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="7" {...stroke} />
          <circle cx="12" cy="12" r="2.5" {...stroke} />
        </svg>
      );
  }
}
