"use client";

import { memo, useMemo, useRef, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { CheckGlyph } from "@/components/ui/CheckGlyph";
import { StopSlider } from "@/components/ui/StopSlider";
import { useRovingRadios } from "@/components/models/use-roving-radios";
import { DeveloperIcon } from "@/components/models/DeveloperIcon";
import { targetLabel } from "@/components/models/target-label";
import { ROUTING_STOPS, ROUTING_TOP_NOTE } from "@/components/models/dial-stops";
import {
  PICKER_TRIGGER_FALLBACK_CLASS,
  PickerChevron,
} from "@/components/models/picker-trigger";
import {
  AUTO_PREFERENCE_LABEL,
  DEVELOPER_LABEL,
  DEVELOPER_ORDER,
  TARGET_DEVELOPER,
  TARGET_MODELS,
  type AutoPreference,
  type Developer,
  type TargetModelId,
} from "@/lib/constants";

/**
 * Model target picker — trigger + grouped sheet.
 *
 * Replaces the native `<select>` on both surfaces that pick a model. A native
 * select can't render the developer marks (an `<option>` takes text only), so
 * the roster arrived as one flat list with the mark stranded outside on the control's edge, describing only
 * whichever row happened to be selected. Grouping is the whole point: the
 * roster is *already* ordered by developer (`DEVELOPER_ORDER`, contiguity
 * test-pinned), so the headers make a structure that was always there visible.
 *
 * Leaving `<select>` also leaves the scope of the iOS 16px rule — it targets
 * `input, select, textarea` — so the trigger can honestly render at `text-sm`
 * without tripping focus-zoom. The Sheet primitive supplies the portal, focus
 * trap, Escape, and scroll lock.
 */

type TargetModel = (typeof TARGET_MODELS)[number];

/** Models grouped under their developer, in roster order. Computed once: the
 *  roster is a frozen literal, so this can never go stale at runtime. A
 *  developer with no models is dropped rather than rendered as an empty
 *  header — DEVELOPER_ORDER is allowed to run ahead of the roster. */
const GROUPS: { developer: Developer; models: TargetModel[] }[] = DEVELOPER_ORDER.map(
  (developer) => ({
    developer,
    models: TARGET_MODELS.filter((m): m is TargetModel => m.developer === developer),
  }),
).filter((g) => g.models.length > 0);

/** Keys the sheet's roving-radio handler claims. The routing slider renders
 *  INSIDE the radiogroup element, so without a stop these bubble up, get
 *  preventDefault'd, and yank focus onto a model radio mid-interaction
 *  (Codex review, PR #96 — written for the Segmented this replaced, and
 *  MORE load-bearing now: the dial is a `role="slider"` whose whole keyboard
 *  contract is arrows, so a leak would have the two controls fighting over
 *  every one of them). */
const ROVING_NAV_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

// Memoized: nested in the composer, which re-renders per keystroke and per SSE
// flush. Its props are all stable identity (store values + store setters), so
// the memo holds and the picker reconciles only when the target actually
// changes (PERF-006).
export const TargetPicker = memo(TargetPickerImpl);

function TargetPickerImpl({
  value,
  onChange,
  label,
  triggerClassName,
  plain = false,
  disabled,
  auto,
  onAutoChange,
  autoDescription,
  autoPreference,
  onAutoPreferenceChange,
}: {
  value: TargetModelId;
  onChange: (next: TargetModelId) => void;
  /** Accessible name for the trigger, e.g. "Target model". */
  label: string;
  triggerClassName?: string;
  /** Drop the leading mark: the green panel's line is words only. */
  plain?: boolean;
  disabled?: boolean;
  /**
   * The Auto row. Pass BOTH to offer it — omitting them hides the row
   * entirely, for any caller that wants neither meaning. It carries two
   * meanings by caller: in the composer it is per-run ROUTING; in Settings
   * (since `profiles.default_model` went nullable, 2026-08-15) it is the
   * CLEAR — "no stored default, start on Auto", written as null. "auto" is
   * never a value of `value` either way; it sits beside it.
   */
  auto?: boolean;
  onAutoChange?: (next: boolean) => void;
  /**
   * The Auto row's description line. Defaults to the composer's routing copy;
   * Settings passes its own, because there the row means "no stored default"
   * rather than "route each run". Prop-driven so the picker stays store-free.
   */
  autoDescription?: string;
  /**
   * Auto's routing preference (quality / balanced / budget). Pass both to
   * offer the segments under the Auto row — same wiring contract as the Auto
   * pair, so Settings (which offers neither) stays clean automatically.
   */
  autoPreference?: AutoPreference;
  onAutoPreferenceChange?: (next: AutoPreference) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const developer = TARGET_DEVELOPER[value];
  const offersAuto = onAutoChange !== undefined;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={triggerClassName ?? PICKER_TRIGGER_FALLBACK_CLASS}
      >
        <span className="sr-only">{label}: </span>
        {plain ? null : auto ? (
          <AutoGlyph className="h-5 w-5 shrink-0 text-silver" />
        ) : (
          developer && (
            <DeveloperIcon developer={developer} brand className="h-5 w-5 shrink-0" />
          )
        )}
        {/* `grow` so a full-width trigger (Settings) pushes the chevron to the
            right edge; in a content-width pill (composer) it is a no-op.
            Under Auto the pill names the active routing preference too —
            "Auto · Balanced" — so the preference the sheet's slider sets is
            visible at rest, not only inside the sheet. Settings passes no
            preference and keeps the bare "Auto". */}
        <span className="grow truncate text-left">
          {auto
            ? autoPreference
              ? `Auto · ${AUTO_PREFERENCE_LABEL[autoPreference]}`
              : "Auto"
            : targetLabel(value)}
        </span>
        <PickerChevron />
      </button>
      <TargetPickerSheet
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        value={value}
        auto={offersAuto ? (auto ?? false) : undefined}
        autoDescription={autoDescription}
        onPickAuto={
          onAutoChange &&
          (() => {
            onAutoChange(true);
            setOpen(false);
          })
        }
        autoPreference={autoPreference}
        onPickPreference={
          onAutoChange &&
          onAutoPreferenceChange &&
          ((next: AutoPreference) => {
            // Choosing HOW Auto should route is choosing Auto: the dial both
            // stores the preference and turns routing on, one interaction.
            // The sheet stays OPEN — see AutoTuningDial's header.
            onAutoPreferenceChange(next);
            onAutoChange(true);
          })
        }
        onPick={(next) => {
          // Picking a model explicitly is also how you leave Auto — there is
          // no separate "turn it off", because choosing one IS turning it off.
          onAutoChange?.(false);
          onChange(next);
          setOpen(false);
        }}
      />
    </>
  );
}

function TargetPickerSheet({
  open,
  onClose,
  title,
  value,
  onPick,
  auto,
  onPickAuto,
  autoDescription,
  autoPreference,
  onPickPreference,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  value: TargetModelId;
  onPick: (next: TargetModelId) => void;
  auto?: boolean;
  onPickAuto?: () => void;
  autoDescription?: string;
  autoPreference?: AutoPreference;
  onPickPreference?: (next: AutoPreference) => void;
}) {
  const selectedRef = useRef<HTMLButtonElement>(null);
  // Open on the current pick rather than the top of the list.
  const initialFocus = useMemo(() => selectedRef, []);
  // The radio roles promise arrow keys (A11Y-002). Picking closes the sheet,
  // so arrows move FOCUS only; Enter/Space activates.
  const flatIds = useMemo(
    () => [
      ...(onPickAuto ? ["__auto__"] : []),
      ...GROUPS.flatMap((g) => g.models.map((m) => m.id)),
    ],
    [onPickAuto],
  );
  // The CHECKED index, live — not a starting point. Turning Auto on from the
  // tuning dial re-checks this group's first radio without moving focus, and
  // the sheet no longer closes behind it, so the tab stop has to follow.
  const roving = useRovingRadios(flatIds.length, auto ? 0 : flatIds.indexOf(value));

  return (
    // anchor="side": both picker triggers live mid-screen in the composer
    // rail (and Settings), so the list opens beside them as a centered edge
    // card instead of a bottom sheet a viewport away from the press.
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      initialFocusRef={initialFocus}
      anchor="side"
    >
      <div
        role="radiogroup"
        aria-label={title}
        className="flex flex-col gap-4"
        onKeyDown={roving.onKeyDown}
      >
        {onPickAuto && (
          // Above the developer groups and outside them: Auto is not a model,
          // it is the decision not to pick one. Giving it its own section
          // keeps it out of any developer's list, where it would read as a
          // product they ship.
          <section className="flex flex-col gap-1">
            <div className="glass overflow-hidden rounded-xl">
              <button
                {...roving.radioProps(0, auto ? selectedRef : undefined)}
                type="button"
                role="radio"
                aria-checked={auto ?? false}
                onClick={onPickAuto}
                // py-3 is not redundant with the 44px floor: one text-sm line
                // (20px) + 24px padding IS 44px, so single-line rows don't
                // move — but this row's description wraps, and without the
                // padding the grown content renders flush against the card
                // borders.
                className="font-body flex min-h-[44px] w-full items-center gap-3 px-4 py-3 text-left text-sm text-text transition-colors hover-hair"
              >
                <AutoGlyph className="h-5 w-5 shrink-0 text-silver" />
                <span className="grow">
                  Auto
                  <span className="block text-xs text-silver">
                    {autoDescription ??
                      "Picks a model to suit the mode, length, and attachments"}
                  </span>
                </span>
                {auto && <CheckGlyph />}
              </button>
            </div>
            {onPickPreference && autoPreference && (
              // How Auto routes, directly under the card it tunes. The wrapper
              // keeps arrow keys out of the enclosing radiogroup — see
              // ROVING_NAV_KEYS.
              <div
                onKeyDown={(e) => {
                  if (ROVING_NAV_KEYS.has(e.key)) e.stopPropagation();
                }}
              >
                <AutoTuningDial value={autoPreference} onChange={onPickPreference} />
              </div>
            )}
          </section>
        )}
        {GROUPS.map((group) => (
          <section key={group.developer} className="flex flex-col gap-1">
            <p className="font-body px-1 text-[0.625rem] uppercase tracking-[0.18em] text-silver">
              {DEVELOPER_LABEL[group.developer]}
            </p>
            <div className="glass flex flex-col divide-y divide-hair overflow-hidden rounded-xl">
              {group.models.map((m) => {
                // Under Auto no model row is the pick — the Auto row is. The
                // fallback id must not render as if the user had chosen it.
                const active = m.id === value && !auto;
                return (
                  <button
                    key={m.id}
                    {...roving.radioProps(
                      flatIds.indexOf(m.id),
                      active ? selectedRef : undefined,
                    )}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onPick(m.id)}
                    className="font-body flex min-h-[44px] items-center gap-3 px-4 py-3 text-left text-sm text-text transition-colors hover-hair"
                  >
                    <DeveloperIcon
                      developer={group.developer}
                      brand
                      className="h-5 w-5 shrink-0"
                    />
                    <span className="grow truncate">{m.label}</span>
                    {active && <CheckGlyph />}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </Sheet>
  );
}

/**
 * How Auto routes: Budget, Balanced, Quality. The same slider as Thinking.
 *
 * Choosing a stop also turns Auto on, including the stop already stored, so
 * every release is passed up. The sheet stays open: this is something you set
 * and look at.
 */
function AutoTuningDial({
  value,
  onChange,
}: {
  value: AutoPreference;
  onChange: (next: AutoPreference) => void;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const found = ROUTING_STOPS.findIndex((s) => s.id === value);
  // An unknown stored value can only come from an edited or newer state.
  const index = found < 0 ? 1 : found;

  return (
    <div className="font-body rounded-xl bg-[var(--fill-quiet)] px-4 pb-4 pt-2.5 text-sm text-text">
      <p aria-hidden="true" className="flex justify-between">
        Routing
        <span className="font-semibold">
          {ROUTING_STOPS[Math.round(preview ?? index)]!.label}
        </span>
      </p>
      <StopSlider
        label="Auto routing preference"
        stops={ROUTING_STOPS}
        index={index}
        note={ROUTING_TOP_NOTE}
        onPreview={setPreview}
        onCommit={(next) => onChange(ROUTING_STOPS[next]!.id as AutoPreference)}
      />
    </div>
  );
}

/** Auto's mark. Deliberately not any developer's glyph — Auto is the decision
 *  not to pick one, so borrowing a vendor mark would misdescribe it. Two
 *  converging paths: several models, one route. */
function AutoGlyph({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <path
        d="M4 6h4c4 0 4 12 8 12h4M4 18h4c4 0 4-12 8-12h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
