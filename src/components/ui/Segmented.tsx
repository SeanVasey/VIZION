"use client";

/**
 * Inline segmented control — a small, closed set of mutually exclusive
 * choices, all visible at once.
 *
 * A group of toggle buttons, NOT `role="radiogroup"`: radios promise an
 * arrow-key roving-tabindex contract these plain tab stops don't implement,
 * and `aria-pressed` describes what the control actually does under Tab+Enter
 * (WCAG AA). `ModeRig` is the repo's real radiogroup, roving focus and all —
 * reach for that shape only when the option count justifies it.
 *
 * Buttons rather than a `<select>` is the point: `<select>` is inside the iOS
 * focus-zoom rule's scope (`input, select, textarea`), so a small-text select
 * in a composer rail zooms the viewport on tap. See TargetPicker's header for
 * the same reasoning at a larger option count.
 *
 * The active segment fills with `bg-laser text-on-laser` — Void ink on a Laser
 * fill, never the reverse (guardrail §6). Deliberately NOT `btn-laser`: that
 * class marks the app's single primary action per surface, and
 * `composer-reset.test.tsx` counts it to enforce exactly one.
 *
 * Two widths, because two callers want opposite things. `fill` lays the
 * options out as EQUAL columns across the full container — one chassis with
 * `repeat(n, 1fr)` cells, the same instrument shape as `ModeRig`, sized by the
 * container instead of by the longest label. That is what the composer's Shape
 * and Depth rails need: five and three multi-word labels at 390px used to
 * overflow an intrinsically-sized pill, so "Few-shot" wrapped to two lines and
 * the chassis clipped mid-segment. Without `fill` the control keeps its
 * intrinsic inline width (Settings' theme picker, where three short labels sit
 * beside body copy).
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  fill = false,
}: {
  options: readonly { id: T; label: string }[];
  /** `null` selects nothing — the "unset / inherit the default" state. */
  value: T | null;
  onChange: (next: T) => void;
  /** Accessible group name. */
  label: string;
  className?: string;
  /** Stretch to the container as equal columns (see the header). */
  fill?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={[
        "rounded-full bg-[var(--fill-quiet)] p-1",
        // Equal columns come from an inline gridTemplateColumns rather than a
        // `grid-cols-${n}` class: Tailwind only ships the classes it can see in
        // the source, so an interpolated one is absent from the bundle.
        fill ? "grid w-full" : "inline-flex",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        fill
          ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {options.map((o) => {
        const active = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.id)}
            className={[
              // min-h-[44px] rather than the settings control's old py-2 (~36px):
              // every tappable thing in the composer meets the 44pt target.
              // whitespace-nowrap on both widths: a label that wraps mid-control
              // is the failure this component exists to avoid.
              "font-body whitespace-nowrap rounded-full font-medium transition-colors",
              // A filled rail sizes its type to the narrowest phone its longest
              // label must hold one line on, and steps up with the width.
              fill
                ? "tap-44 min-h-[36px] px-0.5 text-xs min-[360px]:text-[0.8125rem] min-[390px]:text-sm"
                : "min-h-[44px] px-4 text-sm",
              // is-on: ink against the quiet fill in both themes, so the
              // choice never rests on hue (A11Y-003).
              active ? "is-on" : "text-silver hover:text-chalk",
            ].join(" ")}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
