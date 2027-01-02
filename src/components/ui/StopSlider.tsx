"use client";

import { useEffect, useRef, useState } from "react";

export interface SliderStop {
  id: string;
  label: string;
}

/** A switch past the last stop that the thumb can be dragged into. */
export interface SliderDock {
  /** Printed beside the switch. */
  label: string;
  /** Accessible name of the switch. Must contain the printed label. */
  name: string;
  on: boolean;
  onChange: (on: boolean) => void;
}

/** A press this close to the thumb picks it up where it is; one further away
 *  is a press on the line, and the thumb comes to the finger. */
const GRAB_PX = 28;
/** Travel before a press counts as a drag. Below it, lifting is a tap. */
const DRAG_PX = 4;
/** Matches `.stop-slider`'s --pill: the track's height, so half of it is the
 *  travel's inset at each end. */
const PILL_PX = 26;
/** From the last stop to the dock's: --dock-gap + --dock-width. */
const DOCK_PX = 56;
/** How far the line gives when it is pulled past an end. */
const GIVE_PX = 6;
/** How far the line reaches over the gap as the thumb crosses it. */
const REACH_PX = 5;

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));
/** Pulling harder gives less: never past GIVE_PX. */
const give = (px: number) => Math.sign(px) * GIVE_PX * (1 - Math.exp(-Math.abs(px) / 40));

/**
 * A slider with a few named stops (ADR-0022, ADR-0024).
 *
 * The pill on the page IS the control. It is dragged where it lies: the thumb
 * stays under the finger for the whole drag, and glides to the nearest stop on
 * release. A tap anywhere on it goes to the stop nearest it, which is also the
 * route that needs no dragging (WCAG 2.5.7), and the arrow keys step.
 *
 * With a `dock` there is a switch past the last stop, and one thumb between the
 * two: dragged off the end it crosses the gap into the switch, the line draining
 * as the switch fills. Places are counted in stops, so `max + 1` is the dock.
 * To assistive tech they are two controls, a slider and a switch.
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
  dock,
  note,
  className = "",
}: {
  stops: readonly SliderStop[];
  /** The chosen stop. While the dock is on, the stop that leaving it goes to. */
  index: number;
  /** Accessible name. The value is announced by its stop's label. */
  label: string;
  /** Called on every release, even on the stop already chosen: choosing it can
   *  mean something to the host. A key that moves nothing does not call it. */
  onCommit: (index: number) => void;
  /** Where the finger is, in stops and unrounded, on every move of a drag; null
   *  once it ends. Rounds to `stops.length` over the dock. */
  onPreview?: (at: number | null) => void;
  dock?: SliderDock;
  /** A line under the track at the last stop, for what that stop costs. */
  note?: string;
  className?: string;
}) {
  const max = stops.length - 1;
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const press = useRef<{
    id: number;
    x: number;
    y: number;
    grab: number;
    onDock: boolean;
    moved: boolean;
  } | null>(null);
  /** The pointer already dealt with this press, so its click is not news. */
  const handled = useRef(false);
  const [held, setHeld] = useState(false);
  /** Null when not dragging. `pull` is how far past an end, in pixels. */
  const [drag, setDrag] = useState<{ at: number; pull: number } | null>(null);

  // Once a sideways drag has begun it is ours to the end: without this, a finger
  // that wanders up or down can be taken for a scroll halfway, and the drag is
  // cancelled. React's own touch listeners are passive, so it is added by hand.
  useEffect(() => {
    const root = rootRef.current!;
    const hold = (e: TouchEvent) => {
      if (press.current?.moved && e.cancelable) e.preventDefault();
    };
    root.addEventListener("touchmove", hold, { passive: false });
    return () => root.removeEventListener("touchmove", hold);
  }, []);

  const resting = dock?.on ? max + 1 : index;
  const at = drag?.at ?? resting;
  const docked = Math.round(at) > max;
  const live = docked ? index : Math.round(at);

  /** Where a viewport x falls, in stops, and how far past an end it is. */
  function placeOf(clientX: number): { at: number; pull: number } {
    const box = trackRef.current!.getBoundingClientRect();
    const travel = box.width - PILL_PX;
    if (travel <= 0) return { at: resting, pull: 0 };
    const x = clientX - box.left - PILL_PX / 2;
    if (x < 0) return { at: 0, pull: x };
    if (x <= travel) return { at: (x / travel) * max, pull: 0 };
    if (!dock) return { at: max, pull: x - travel };
    const over = (x - travel) / DOCK_PX;
    return { at: max + Math.min(over, 1), pull: Math.max(over - 1, 0) * DOCK_PX };
  }

  function onPointerDown(e: React.PointerEvent) {
    if (press.current || e.button !== 0) return;
    handled.current = false;
    const box = trackRef.current!.getBoundingClientRect();
    const thumbX =
      box.left +
      PILL_PX / 2 +
      (box.width - PILL_PX) * (max > 0 ? Math.min(resting, max) / max : 0) +
      (dock?.on ? DOCK_PX : 0);
    const off = e.clientX - thumbX;
    press.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      grab: Math.abs(off) <= GRAB_PX ? off : 0,
      onDock: (e.target as Element).closest("[role=switch]") !== null,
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
    const next = placeOf(e.clientX - p.grab);
    setDrag(next);
    onPreview?.(next.at);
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
    const landed = Math.round(placeOf(e.clientX - p.grab).at);
    handled.current = true;
    end();
    if (dock && p.onDock && !p.moved) dock.onChange(!dock.on);
    else if (dock && landed > max) dock.onChange(true);
    else onCommit(landed);
  }

  function onPointerCancel(e: React.PointerEvent) {
    // A touch is captured by the element it lands on first. Losing THAT capture
    // to ours bubbles up here too, and is the start of a press, not its end.
    if (e.type === "lostpointercapture" && e.target !== e.currentTarget) return;
    if (press.current?.id === e.pointerId) end();
  }

  // The switch's own click, from the keyboard or a screen reader. A click that
  // ends a press was answered on release. It is caught here because a captured
  // pointer's click goes to this element in some engines and to the switch in
  // others.
  function onClick(e: React.MouseEvent) {
    const answered = handled.current && e.detail !== 0;
    handled.current = false;
    if (answered || !dock) return;
    if ((e.target as Element).closest("[role=switch]")) dock.onChange(!dock.on);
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
    // Out of the dock, a step goes back to the stop it is holding.
    const landed = dock?.on && e.key !== "Home" && e.key !== "End" ? index : next;
    if (dock?.on || clamp(landed, max) !== index) onCommit(clamp(landed, max));
  }

  /** Along the line, 0 to 1, and then along the crossing, 0 to 1. */
  const share = max > 0 ? Math.min(at, max) / max : 0;
  const over = clamp(at - max, 1);
  const pull = give(drag?.pull ?? 0);
  // The thumb hangs off the RIGHT end of a strip as wide as its travel, and the
  // strip slides left from there. The other way round it would stick out past
  // the screen at the high stops, and the page would scroll sideways.
  const along = `translateX(${(share - 1) * 100}%)`;

  return (
    <div
      ref={rootRef}
      data-held={held ? "" : undefined}
      data-dragging={drag ? "" : undefined}
      data-docked={docked ? "" : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onPointerCancel}
      onClick={dock && onClick}
      className={`stop-slider ${className}`}
      style={
        {
          "--give-left": `${Math.max(-pull, 0)}px`,
          "--give-right": `${dock ? Math.sin(over * Math.PI) * REACH_PX : Math.max(pull, 0)}px`,
          "--give-dock": `${dock ? Math.max(pull, 0) : 0}px`,
          // Each holds while the thumb is on its side, so the thumb always has
          // a filled pill under it.
          "--line-ink": clamp((1 - over) / 0.6, 1),
          "--dock-ink": clamp(over / 0.6, 1),
        } as React.CSSProperties
      }
    >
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
          dock && docked
            ? dock.label
            : note && live === max
              ? `${stops[live]?.label}. ${note}`
              : stops[live]?.label
        }
        onKeyDown={onKeyDown}
        className="stop-slider-line"
      >
        <div ref={trackRef} className="stop-slider-track">
          <span className="stop-slider-rail">
            <span className="stop-slider-travel" style={{ transform: along }}>
              <span className="stop-slider-fill" />
            </span>
          </span>
          {/* As wide as the thumb's travel, so a stop's place on it is a plain
              percentage and moving the thumb is a transform, not a layout. */}
          <span className="stop-slider-travel">
            {stops.map((stop, i) => (
              <span
                key={stop.id}
                data-stop={stop.id}
                data-passed={i <= at && !docked ? "" : undefined}
                className="stop-slider-stop"
                style={{ left: `${max > 0 ? (i / max) * 100 : 0}%` }}
              />
            ))}
          </span>
          <span
            className="stop-slider-travel"
            data-slider-carriage=""
            style={{ transform: `${along} translateX(${over * DOCK_PX + pull}px)` }}
          >
            <span data-slider-thumb="" className="stop-slider-thumb" />
          </span>
        </div>
      </div>
      {dock && (
        <button
          type="button"
          role="switch"
          aria-checked={dock.on}
          aria-label={dock.name}
          className="stop-slider-dock font-body"
        >
          <span className="stop-slider-switch" />
          <span className="stop-slider-dock-label">{dock.label}</span>
        </button>
      )}
      {note && (
        <span
          aria-hidden="true"
          data-slider-note=""
          className="stop-slider-note font-body"
          data-shown={live === max && !docked ? "" : undefined}
        >
          {note}
        </span>
      )}
    </div>
  );
}
