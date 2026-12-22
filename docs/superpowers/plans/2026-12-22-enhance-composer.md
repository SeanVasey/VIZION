# Enhance Composer Implementation Plan

> **Superseded in part, 2026-12-22.** The owner turned the prompt-first order down
> after seeing it. The shipped design is
> [ADR-0021](../../decisions/0021-green-top.md); this file is kept as the record of
> what was tried.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the prompt first on Enhance, fit the composer on one phone screen, and make the app's surfaces quiet.

**Architecture:** Two changes in one PR. The stylesheet loses its ambient layer and its glass treatment, which quiets every screen at once because they all use the `.glass` classes. `EnhanceComposer` keeps its state and handlers and has its JSX reordered; `AttachmentTray` becomes flex children of the composer's action row.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind 3, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-vizion-simplification-design.md`

## Global Constraints

- `tokens.css` is locked. No new tokens there.
- Laser fills carry `--on-laser` ink; Laser is never a text colour on light.
- Every control keeps a 44px target. No native `<select>` in the composer.
- `-webkit-backdrop-filter` comes before `backdrop-filter` in every pair.
- Bottom nav and header keep their safe-area handling untouched.
- Icons, manifest and the logo are untouched.

## Review Focus

- A draft restored from storage at first paint: Paste must not cause a hydration mismatch (server cannot know about the clipboard).
- 320px width: no horizontal scroll, no wrapped mode label, dial and model pill still on one line.
- A long draft: ENHANCE stays reachable without scrolling to the end.
- Someone who set "not kept" for originals: they can see and change it before attaching.
- Empty draft with a finished result: Clear must still be available.

---

### Task 1: Quiet surfaces

**Files:**

- Delete: `src/components/background/AmbientNebula.tsx`, `src/components/editor/Horizon.tsx`, `tests/unit/ambient-geometry.test.ts`, `tests/unit/horizon.test.tsx`
- Modify: `src/styles/globals.css`, `tailwind.config.ts`, `src/app/layout.tsx`, `src/app/(app)/enhance/page.tsx`
- Test: `tests/unit/quiet-surfaces.test.ts` (new), `tests/unit/reduced-effects.test.ts`, `tests/unit/ui-contracts.test.ts`, `tests/e2e/shell.spec.ts`, `tests/e2e/authed.spec.ts`

**Interfaces:** Produces `.glass` and `.glass-solid` as opaque, hairline-edged fills on `--glass-still` with no `backdrop-filter`, `background-image` or `box-shadow`.

- [ ] Write `quiet-surfaces.test.ts`: `.glass` and `.glass-solid` declare `--glass-still` and none of `backdrop-filter`, `background-image`, `box-shadow`; the stylesheet has no `nebula` or `horizon` rule; `--focus-ring` has no `--laser-glow`; the chrome bars still blur on `::before`.
- [ ] Run `npx vitest run tests/unit/quiet-surfaces.test.ts`; expect failures.
- [ ] Remove the layer and flatten the surfaces.
- [ ] Update the tests that pinned the removed look; keep the "same at rest and while scrolling" e2e assertions, now against a flat fill.
- [ ] Run the unit suite; expect green. Commit.

### Task 2: Composer order

**Files:**

- Modify: `src/components/editor/EnhanceComposer.tsx`, `src/components/editor/ModeRig.tsx`, `src/components/media/AttachmentTray.tsx`, `src/components/models/TargetPicker.tsx`, `src/components/editor/DialCoachTip.tsx`, `src/app/(app)/enhance/loading.tsx`
- Test: `tests/unit/composer-layout.test.tsx` (new), `tests/unit/{attach-rail,composer-intake,composer-reset,mode-rig,thinking-rail}.test.tsx`, `tests/e2e/authed.spec.ts`

**Interfaces:** `AttachmentTray` keeps its props and now returns a fragment for a `flex flex-wrap` parent; its wide rows carry `basis-full`.

- [ ] Write `composer-layout.test.tsx`: DOM order is field, Paste, Template, modes, model pill, dial, ENHANCE; Paste shows on an unfocused empty draft; Clear is absent with nothing to clear and present for an empty draft with a result.
- [ ] Add e2e: at 393×660 on load the field is above y=140 and ENHANCE, the dial and Attach are all above the nav with `scrollY` 0; at 320px the model pill and dial share a line.
- [ ] Run both; expect failures. Implement. Run again; expect green. Commit.

### Task 3: Record and verify

- [ ] ADR-0019, `CHANGELOG.md` `[Unreleased]`, `docs/architecture.md` layer table, `tasks/lessons.md`.
- [ ] Full gate, screenshots in both themes, re-measure against the table in the spec.
- [ ] Push, draft PR, subscribe.
