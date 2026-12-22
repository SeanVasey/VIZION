# 19. The prompt first, on quiet surfaces

Date: 2026-12-22
Status: order and blurred bars superseded by [0021](./0021-green-top.md); the flat
surfaces stand (supersedes [0014](./0014-dials.md)'s stacked Target and
Thinking rails and its "Balance rule", and the NEBULA+ ambient background; the
dials themselves, the sticky ENHANCE and the self-sizing field are RETAINED)

## Context

Owner brief: VIZION is "a bit messy and hard to use". Keep the logo, the
functions, and the mobile-first PWA and iOS behaviour.

Measured in Chromium: the prompt field opened at y=446 on every phone size
tried. On a 393×660 screen, "Try a template" and "Attach media" were below the
fold. The composer put its settings before its subject.

## Decision

**Order.** Prompt and the ways into it; the six modes, with the current one's
own options; model and thinking on one line; ENHANCE at full width. DOM order is
the visual order. All of it fits 393×660 without scrolling, in every mode.

**Surfaces.** The particle canvas, colour blooms and Horizon line are deleted,
not gated. `.glass` and `.glass-solid` become one flat, opaque rule on
`--glass-still`, the colour the contrast tests already measured. The focus
indicator is a 2px ring with no glow. The header and bottom nav keep their blur:
text scrolls beneath them and would read through.

**Green** marks the main action, the current selection, or a change. The logo is
exempt.

## Alternatives

- **A new visual language around the logo.** More visible change, but it
  discards brand work and does not fix the order of the controls.
- **Keep the background behind the Reduced effects switch.** A setting nobody
  finds is not a fix, and panels would have to stay translucent to suit it.

## Consequences

- The dial and picker lose their visible captions. Their accessible names carry
  the words, and tests pin them.
- The storage switch for originals sits one tap deeper, behind the `?` beside
  Attach. It is deliberately not in the attachment list: it applies at upload
  time, so it must be reachable before the first file.
- `.glass` is now a misnomer. Renaming it would touch about ninety call sites
  for no visible change, so the rule's comment says so instead.
- `--grain` survives only inside the dial's capsule, and `--laser-glow` has no
  reader. `tokens.css` is locked, so both stay.
- At 375×553, a mode with its own options row needs a scroll to reach the model
  line. ENHANCE stays in view.
- The result screen, Library and Settings take the flat surfaces now and their
  own layout changes in steps 2 and 3.
