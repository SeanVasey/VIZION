"use client";

import { memo, useRef, useState } from "react";
import { MODES, type ModeId } from "@/lib/constants";
import { MODE_BLURB } from "@/lib/enhance/modes";

/**
 * Mode instrument. One chassis with an equal cell per mode, icon over label,
 * and a Laser indicator that slides behind the active cell. The indicator is
 * the only green here: it marks the current selection, and inactive icons take
 * their cell's own ink (ADR-0019). Cell labels use `.cap-trim` so their glyphs
 * — not the font's ascent/descent headroom — are what gets centred.
 *
 * A one-line helper sits in flow below: plain secondary text describing the
 * hovered/focused cell, falling back to the active mode. It is guidance, not a
 * surface, so it has no card (2026-07 UX audit). All six blurbs stay stacked in
 * one grid cell, so the line is sized by the longest description and never
 * shifts the layout as the mode changes.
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

  /** Transient hover/focus preview; the helper falls back to the active mode. */
  const [previewMode, setPreviewMode] = useState<ModeId | null>(null);
  const shownMode = previewMode ?? activeMode;

  return (
    <div className="flex flex-col gap-2">
      {/* A radiogroup, not a tablist: this is a pick-one control with no panels,
          and radios carry the arrow-key + roving-tabindex contract implemented
          below (WCAG AA — previously the roles promised keys that did nothing). */}
      <div
        role="radiogroup"
        aria-label="Enhancement mode"
        // Grid columns derive from MODES.length, not a hardcoded 6 (DSN-006):
        // a seventh mode reflows the chassis instead of overflowing it. The
        // keyboard nav already used MODES.length; this closes the last two
        // literals (grid + indicator width).
        style={{ gridTemplateColumns: `repeat(${MODES.length}, minmax(0, 1fr))` }}
        className="glass relative grid gap-0 rounded-2xl p-1"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setPreviewMode(null);
            return;
          }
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
        {/* Sliding lens-lock indicator — one sixth wide, translates to the cell. */}
        <span
          aria-hidden="true"
          className="selected-ink pointer-events-none absolute inset-y-1 left-1 rounded-xl bg-laser transition-transform [transition-duration:var(--motion-slide)] [transition-timing-function:var(--ease-out)]"
          style={{
            width: `calc((100% - 0.5rem) / ${MODES.length})`,
            transform: `translateX(calc(${activeIndex} * 100%))`,
          }}
        />
        {MODES.map((mode, i) => {
          const active = activeMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              ref={(el) => {
                cellRefs.current[i] = el;
              }}
              aria-describedby={shownMode === mode.id ? "mode-help-strip" : undefined}
              onClick={() => onSelect(mode.id)}
              onMouseEnter={() => setPreviewMode(mode.id)}
              onMouseLeave={() => setPreviewMode(null)}
              onFocus={() => setPreviewMode(mode.id)}
              onBlur={() => setPreviewMode(null)}
              className={[
                // Type is uniform 10px / tight tracking at EVERY width and the
                // cell keeps only px-0.5, because the two 8-char labels
                // (Condense, Reformat) wrap otherwise — the 11px ≥360 step and
                // px-1 both cost more horizontal room than the widest word has,
                // even at 320. Pinned across 320–430 by authed.spec's "one
                // line" guard so the fit can't silently regress again.
                "font-body relative z-10 flex min-h-[56px] flex-col items-center justify-center gap-1 overflow-hidden rounded-xl px-0 py-2 text-[0.625rem] font-medium transition-colors",
                active ? "text-on-laser" : "text-silver hover:text-chalk",
              ].join(" ")}
            >
              <ModeIcon id={mode.id} />
              {/* Tracking lives HERE, not only on the button: this span's own
                  letter-spacing beats an inherited value, so a cell-level class
                  never reaches the label — the trap that let Condense/Reformat
                  overflow before. `tracking-tight` at every width is the
                  compaction that (with px-0.5 and 10px above) fits all six on
                  one line 320–430.
                  overflow-wrap:anywhere is the 200%-text-scale valve (audit
                  VAR-01), left intact: at default sizes every label fits and
                  nothing breaks, but under OS/browser font scaling a single
                  word may exceed the cell — breaking mid-word and letting the
                  cell grow taller beats clipping to fragments ('xpan', 'nden').
                  `anywhere`, not break-words: this span is a FLEX item, and
                  overflow-wrap:break-word does not lower min-content sizing
                  there, so the word sized the box and clipped instead of
                  breaking (measured). */}
              <span className="cap-trim leading-none tracking-tight [overflow-wrap:anywhere]">
                {mode.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* No aria-live: hover-driven changes would chatter; aria-describedby on
          the shown cell carries the association instead. */}
      <div id="mode-help-strip" className="grid items-start px-1 text-center">
        {MODES.map((mode) => {
          const shown = mode.id === shownMode;
          return (
            <p
              key={mode.id}
              aria-hidden={!shown}
              className={[
                "font-body col-start-1 row-start-1 text-balance text-xs leading-snug text-silver transition-opacity duration-150",
                shown ? "opacity-100" : "opacity-0",
              ].join(" ")}
            >
              {MODE_BLURB[mode.id]}
            </p>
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
    className: "h-5 w-5",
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
