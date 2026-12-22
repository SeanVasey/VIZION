# VIZION simplification — design

> **Superseded in part, 2026-12-22.** The owner turned the prompt-first order down
> after seeing it. The shipped design is
> [ADR-0021](../../decisions/0021-green-top.md); this file is kept as the record of
> what was tried.

Date: 2026-12-22
Status: approved by the owner

## Intent

The owner's brief: VIZION is "a bit messy and hard to use". Keep the logo, the
intended functionality, and the mobile-first PWA and iOS behaviour; make the
rest better.

Working assumption, stated to the owner and not corrected: the main use is a
quick one on a phone. Paste a rough prompt, get a better one, copy it out.

## What was measured before the change

Chromium, stub backend, dial tip showing:

- The prompt field starts at y=446 at every size tried (393×660, 393×852,
  375×553). Everything above it is header, ornament and settings.
- At 393×660 and 375×553, "Try a template" and "Attach media" are below the
  fold on load.
- Enhance shows 25 controls idle and 43 with a result; the document grows from
  1117px to 2340px.
- Copy appears in up to three places at once. The saved-prompt screen uses a
  different mode picker from Enhance. The + button covers "Save changes" in
  Settings at 660px height.

## Approaches

1. **Quiet the current look** (chosen). Keep black, green and the type. Remove
   the moving background, the glow and most of the glass; reorder the screens.
   Low brand risk, and most of the tested behaviour is kept.
2. **A new visual language around the logo.** New colours, type and surfaces.
   More visible change, but it discards brand work and does not by itself fix
   the order and count of controls, which is what makes the app hard to use.

## Look

- Black, green and the current type stay.
- No particles, no colour blooms, no glow. Panels are flat and opaque with a
  hairline edge. The header and bottom nav keep their blur, because content
  scrolls beneath them.
- Green means one of three things: the main action, the current selection, or
  a change. The logo is exempt.

## Step 1 — Enhance

Order, top to bottom:

1. Prompt field.
2. Paste · Template · Attach.
3. The six modes, with the one-line description of the current one.
4. Shape or length options, only in the modes that use them.
5. One line: model pill and thinking dial. The dial stays visible at all times
   for models that have one.
6. ENHANCE, full width.

All of it fits on one screen at 393×660 without scrolling.

## Step 2 — Result

- The result replaces the composer; the original is one tap away.
- Clean readable text, with a "Show changes" switch.
- One bottom bar: Copy, Save, Refine, More. More holds share, compare, export
  and use as draft.
- Explanations fold away. Warnings and Clarify's questions stay visible.

## Step 3 — Library and Settings

- The same mode picker and action bar everywhere.
- Search as you type.
- The + moves into the header.
- The theme switch lives only in Settings.

## Unchanged

All 21 models, six modes, accounts, offline use, sharing into the app, the
icon and install setup, and the logo.

## Delivery

One pull request per step, so each can be tried on a phone before the next.

## Calls made while writing this up

- The "Originals stored / not kept" switch moves behind the `?` beside Attach.
  It stays reachable before a file is attached, because it decides whether an
  upload is kept.
- Clear and the token estimate sit under the field, and only once there is
  something to clear.
- The developer colour field on Library cards is left for step 3.
