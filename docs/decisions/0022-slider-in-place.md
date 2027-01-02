# 22. The slider is dragged where it lies

Date: 2026-12-22
Status: accepted, amended by [0024](./0024-auto-is-a-switch.md) (Auto is no longer a
stop, and the line is a filled pill; supersedes [0012](./0012-hold-slider.md) and the capsule of
[0014](./0014-dials.md); the one ladder of [0018](./0018-one-ladder.md) and the
routing slider's place in the model sheet are RETAINED)

## Context

The owner recorded the thinking control on their iPhone and asked for "the
thinking slider and the dragging and the animation and colors" to be cleaner.
The recording shows the line on the green panel vanish when touched and a
smaller white capsule open in a different place. The thumb steps between levels
instead of following the finger, the fill goes from grey to violet, and a wash
fades out the mode buttons behind it.

## Decision

**The line on the page is the control.** Nothing opens. The thumb stays under
the finger for the whole drag and glides to the nearest stop on release. A tap
goes to the stop nearest it, and the arrow keys step.

**It has the full width.** The model and the level share a line and the slider
runs under both, so five stops are about 80px apart on a phone.

**One ink.** Everything is drawn in `currentColor`: ink on the green panel, the
text colour on the model sheet. The violet and the grey ramp are gone.

**The last stop says what it costs**, in a line under the track whose room is
always there, so reaching it never moves the page.

**Vertical swipes still scroll.** `touch-action: pan-y` leaves them to the
browser. A sideways drag, once begun, is held on to for its whole length.

Auto's routing slider in the model sheet is the same component.

## Alternatives

- **Restyle the capsule.** The jump, the stepping and the wash come from having
  a second object at all.
- **`<input type="range">`.** It cannot show named stops, styles differently in
  each engine, and falls under the 16px input floor on iOS.
- **Leave the routing slider on the old capsule.** Two sliders that look and
  move differently, and the old gesture engine kept for the lesser one.

## Consequences

- `HoldSlider`, `use-hold-drag`, their CSS and tests, the how-to line, and the
  toast's pause under a gesture are deleted: about 8,000 lines, half of them tests. None had another
  user.
- The panel is about 44px taller. Every mode still fits 393×660 without
  scrolling, because the mode's name gives up some of its size on a short screen
  (about 83px there, 104px before). At 375×553 and 320×568 little of the prompt
  shows in a mode with an options row; ENHANCE stays in view.
- Not checked on an iPhone since the change. See
  `docs/runbooks/ios-verification.md`.
