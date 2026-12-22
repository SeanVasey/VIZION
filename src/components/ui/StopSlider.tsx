"use client";

import { useEffect, useRef, useState } from "react";

export interface SliderStop {
  id: string;
  label: string;
}

/** A press this close to the thumb picks it up where it is; one further away
 *  is a press on the line, and the thumb comes to the finger. */
const GRAB_PX = 28;
/** Travel before a press counts as a drag. Below it, lifting is a tap. */
const DRAG_PX = 4;
/** Matches `.stop-slider`'s --thumb, the travel's inset at each end. */
const THUMB_PX = 26;

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));

/**
 * A slider with a few named stops (ADR-0022).
 *
 * The line on the page IS the control. It is dragged where it lies: the thumb
 * stays under the finger for the whole drag, and glides to the nearest stop on
 * release. A tap anywhere on the line goes to the stop nearest it, which is
 * also the route that needs no dragging (WCAG 2.5.7), and the arrow keys step.
 *
 * Colour comes from the surface: everything is drawn in `currentColor`, so it
 * is ink on the green panel and the text colour on a sheet.
 *
 * Vertical panning stays with the browser (`touch-action: pan-y`), because the
 * line spans the page and must not trap a scroll that starts on it. When the
 * browser takes the touch it sends `pointercancel`, which puts the thumb back
 * and commits nothing.
 */
export function StopSlider({
  stops,
  index,
  label,
  onCommit,
  onPreview,
  note,
  className = "",
}: {
  stops: readonly SliderStop[];
  index: number;
  /** Accessible name. The value is announced by its stop's label. */
  label: string;
  /** Called on every release, even on the stop already chosen: choosing it can
   *  mean something to the host. A key that moves nothing does not call it. */
  onCommit: (index: number) => void;
  /** The stop under the finger while dragging; null once the drag ends. */
  onPreview?: (index: number | null) => void;
  /** A line under the track at the last stop, for what that stop costs. */
  note?: string;
  className?: string;
}) {
  const max = stops.length - 1;
  const trackRef = useRef<HTMLDivElement>(null);
  const press = useRef<{
    id: number;
    x: number;
    y: number;
    grab: number;
    moved: boolean;
  } | null>(null);
  const [held, setHeld] = useState(false);
  /** Position along the line in stops, unrounded; null when not dragging. */
  const [drag, setDrag] = useState<number | null>(null);

  // Once a sideways drag has begun it is ours to the end: without this, a finger
  // that wanders up or down can be taken for a scroll halfway, and the drag is
  // cancelled. React's own touch listeners are passive, so it is added by hand.
  useEffect(() => {
    const track = trackRef.current!;
    const hold = (e: TouchEvent) => {
      if (press.current?.moved && e.cancelable) e.preventDefault();
    };
    const root = track.parentElement!;
    root.addEventListener("touchmove", hold, { passive: false });
    return () => root.removeEventListener("touchmove", hold);
  }, []);

  const at = drag ?? index;
  const live = Math.round(at);

  /** Where a viewport x falls on the line, in stops. */
  function positionOf(clientX: number): number {
    const box = trackRef.current!.getBoundingClientRect();
    const travel = box.width - THUMB_PX;
    if (travel <= 0) return index;
    return clamp((clientX - box.left - THUMB_PX / 2) / travel, 1) * max;
  }

  function onPointerDown(e: React.PointerEvent) {
    if (press.current || e.button !== 0) return;
    const box = trackRef.current!.getBoundingClientRect();
    const thumbX =
      box.left + THUMB_PX / 2 + ((box.width - THUMB_PX) * index) / Math.max(max, 1);
    const off = e.clientX - thumbX;
    press.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      grab: Math.abs(off) <= GRAB_PX ? off : 0,
      moved: false,
    };
    // Absent in jsdom, and it throws for a pointer that has already gone.
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    setHeld(true);
  }

  function onPointerMove(e: React.PointerEvent) {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (!p.moved) {
      const across = Math.abs(e.clientX - p.x);
      if (across < DRAG_PX) return;
      // A finger moving mostly up or down is scrolling the page.
      if (e.pointerType === "touch" && across <= Math.abs(e.clientY - p.y)) return;
    }
    p.moved = true;
    const next = positionOf(e.clientX - p.grab);
    setDrag(next);
    if (drag === null || Math.round(next) !== live) onPreview?.(Math.round(next));
  }

  function end() {
    press.current = null;
    setHeld(false);
    setDrag(null);
    onPreview?.(null);
  }

  function onPointerUp(e: React.PointerEvent) {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const landed = Math.round(positionOf(e.clientX - p.grab));
    end();
    onCommit(landed);
  }

  function onPointerCancel(e: React.PointerEvent) {
    if (press.current?.id === e.pointerId) end();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const next = {
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      PageUp: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      PageDown: index - 1,
      Home: 0,
      End: max,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const landed = clamp(next, max);
    if (landed !== index) onCommit(landed);
  }

  const share = max > 0 ? at / max : 0;

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={live}
      // The stop's name, not its number: "High" is what was chosen.
      aria-valuetext={
        note && live === max ? `${stops[live]?.label}. ${note}` : stops[live]?.label
      }
      data-held={held ? "" : undefined}
      data-dragging={drag !== null ? "" : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onPointerCancel}
      onKeyDown={onKeyDown}
      className={`stop-slider ${className}`}
    >
      <div ref={trackRef} className="stop-slider-track">
        <span className="stop-slider-rail">
          <span
            className="stop-slider-fill"
            style={{ transform: `translateX(${(share - 1) * 100}%)` }}
          />
        </span>
        {/* As wide as the thumb's travel, so a stop's place on it is a plain
            percentage and moving the thumb is a transform, not a layout. */}
        <span className="stop-slider-travel">
          {stops.map((stop, i) => (
            <span
              key={stop.id}
              data-stop={stop.id}
              data-passed={i <= at ? "" : undefined}
              className="stop-slider-stop"
              style={{ left: `${max > 0 ? (i / max) * 100 : 0}%` }}
            />
          ))}
        </span>
        {/* The thumb hangs off the strip's RIGHT end and the strip slides left
            from there. The other way round it would stick out past the screen
            at the high stops, and the page would scroll sideways. */}
        <span
          className="stop-slider-travel"
          data-slider-carriage=""
          style={{ transform: `translateX(${(share - 1) * 100}%)` }}
        >
          <span data-slider-thumb="" className="stop-slider-thumb" />
        </span>
      </div>
      {note && (
        <span
          aria-hidden="true"
          data-slider-note=""
          className="stop-slider-note font-body"
          data-shown={live === max ? "" : undefined}
        >
          {note}
        </span>
      )}
    </div>
  );
}
