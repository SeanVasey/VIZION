"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useUIStore } from "@/stores/ui";
import { useEnhanceViewStore } from "@/stores/enhance-view";
import {
  MAX_INPUT_CHARS,
  MODE_LABEL,
  THINKING_LADDER,
  THINKING_LEVEL_LABEL,
  type AutoPreference,
  type ModeId,
  type ThinkingLadderLevel,
} from "@/lib/constants";
import { NOT_CONFIGURED_MESSAGE, useEnhance } from "@/lib/enhance/use-enhance";
import type { RefineKind } from "@/lib/providers/formatters";
import { ModeRig } from "@/components/editor/ModeRig";
import { TargetPicker } from "@/components/models/TargetPicker";
import { ThinkingDial } from "@/components/models/ThinkingDial";
import { PickerChevron } from "@/components/models/picker-trigger";
import { targetLabel } from "@/components/models/target-label";
import {
  THINKING_DETENTS,
  THINKING_PEAK_CAPTION,
} from "@/components/models/dial-detents";
import { DialCoachTip } from "@/components/editor/DialCoachTip";
import { HoldSliderTrigger, type Detent } from "@/components/ui/HoldSlider";
import { TransformationDiff } from "@/components/diff/TransformationDiff";
import { StreamingResult } from "@/components/diff/StreamingResult";
import { PartialOutput } from "@/components/diff/PartialOutput";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import { PressableButton } from "@/components/ui/PressableButton";
import { useToast } from "@/components/ui/Toast";
import { AttachmentTray } from "@/components/media/AttachmentTray";
import { KeyboardActionBar } from "@/components/editor/KeyboardActionBar";
import { TemplateSheet } from "@/components/editor/TemplateSheet";
import { Segmented } from "@/components/ui/Segmented";
import { ClipboardMark, TemplateMark, WarningMark } from "@/components/ui/glyphs";
import { useDraftParam } from "@/components/editor/use-draft-param";
import { FORMATS, FORMAT_LABEL } from "@/lib/enhance/formats";
import { LENGTHS, lengthOptions } from "@/lib/enhance/lengths";

/** Frozen option list for the format rail — built once, not per render. */
const FORMAT_OPTIONS = FORMATS.map((id) => ({ id, label: FORMAT_LABEL[id] }));

/**
 * The prompt field's height band. It grows with its content between these
 * two, so a two-line prompt does not sit in a 180px box with the rail a
 * thumb-stretch below it, and a long paste does not push ENHANCE off the
 * screen — the field stops growing at the cap and scrolls inside instead
 * (owner, 2026-09-11: "text fields too small to read anything but too big to
 * see anything but the field"). The cap is a fraction of the viewport, so a
 * phone in landscape and a desktop pane get the same proportion.
 */
const FIELD_MIN_PX = 96;
const FIELD_MAX_VH = 0.42;
const FIELD_MAX_FLOOR_PX = 240;

/** The model and thinking controls: two halves of one line on the green
 *  panel, in the same type, so they read as a pair. */
const OPTION_LINE_CLASS =
  "font-body flex min-h-[46px] min-w-0 items-center gap-1 text-[0.9375rem] font-medium text-text min-[390px]:text-base";
const MODEL_OPTION_CLASS = `${OPTION_LINE_CLASS} max-w-full`;
const DIAL_OPTION_CLASS = `${OPTION_LINE_CLASS} w-full gap-2.5`;

/** Whether this browser can hand over the clipboard. It never changes in a
 *  session, so there is nothing to subscribe to; the server snapshot is what
 *  matters. Node has a `navigator` with no clipboard, so a render-time check
 *  gives the server and the browser different trees. */
const noSubscription = () => () => {};
const canReadClipboard = () => typeof navigator.clipboard?.readText === "function";
const serverCannotReadClipboard = () => false;

/**
 * Enhance (ADR-0021). Two screens on one route, sharing the green top.
 *
 * COMPOSE: the panel holds every choice (mode, its own options, model and
 * thinking depth), the page below it is the prompt, and ENHANCE rests on the
 * nav. RESULT: the panel folds to one line naming the run, and the page is the
 * text. Tapping that line goes back to compose with everything as it was sent.
 *
 * Selections live in the UI store so they persist across navigation. The result
 * tree (TransformationDiff) reads the input that was *submitted*, not the live
 * draft, so typing never re-renders it (R8).
 */
export function EnhanceComposer() {
  const activeMode = useUIStore((s) => s.activeMode);
  const setActiveMode = useUIStore((s) => s.setActiveMode);
  const targetModel = useUIStore((s) => s.targetModel);
  const autoTarget = useUIStore((s) => s.autoTarget);
  const autoPreference = useUIStore((s) => s.autoPreference);
  const setAutoPreference = useUIStore((s) => s.setAutoPreference);
  const reformatFormat = useUIStore((s) => s.reformatFormat);
  const setReformatFormat = useUIStore((s) => s.setReformatFormat);
  const lengthByMode = useUIStore((s) => s.lengthByMode);
  const setLengthForMode = useUIStore((s) => s.setLengthForMode);
  const setAutoTarget = useUIStore((s) => s.setAutoTarget);
  const setTargetModel = useUIStore((s) => s.setTargetModel);
  const thinkingLevel = useUIStore((s) => s.thinkingLevel);
  const setThinkingLevel = useUIStore((s) => s.setThinkingLevel);
  const editorDraft = useUIStore((s) => s.editorDraft);
  const setEditorDraft = useUIStore((s) => s.setEditorDraft);

  // The current mode's length dial, if it has one — and its stored value
  // re-validated against that mode's options, the same discipline the
  // thinking rail applies to a stale persisted level.
  const lengthChoices = lengthOptions(activeMode);
  const storedLength = lengthByMode[activeMode];
  const activeLength =
    lengthChoices && storedLength && LENGTHS.includes(storedLength) ? storedLength : null;

  // `?draft=` prefill (Siri Shortcuts and the iOS share sheet land here).
  // A conflict comes back as `pending` and is rendered as a persistent banner
  // below — never a toast, which would put a six-second deadline on a
  // decision about the user's own text.
  const sharedDraft = useDraftParam();

  const enhanceMutation = useEnhance();
  // `mutate` is stable across renders (TanStack), unlike the enhanceMutation
  // object itself (a fresh spread each render) — so the useCallback handlers
  // below depend on `runMutation`/`isPending`, never the whole object, keeping
  // their identity stable so the memoized result view + rails hold (PERF-003/006).
  const {
    mutate: runMutation,
    isPending,
    isError,
    reset: resetMutation,
  } = enhanceMutation;

  // A failed run's error line is about the run that failed. Changing the
  // model, the mode or the routing is the user starting over — "GPT
  // request failed: 401" must not keep sitting under a composer now aimed at
  // Opus (owner, 2026-09-11: settings "hang around on the page when they
  // should change"). Reset the mutation's error state on any of those
  // changes; a run in flight is untouched (it is not an error yet), and the
  // reset never fires on mount, only on a change after one.
  const errorScope = `${targetModel}|${activeMode}|${autoTarget}`;
  const lastErrorScope = useRef(errorScope);
  useEffect(() => {
    if (lastErrorScope.current === errorScope) return;
    lastErrorScope.current = errorScope;
    if (isError) resetMutation();
  }, [errorScope, isError, resetMutation]);
  const { toast } = useToast();
  // The rendered result + the R8 submitted snapshot (see EnhanceView). In the
  // view STORE, not component state, and both halves of that matter. Holding
  // the result outside enhanceMutation.data is what makes Clear undoable:
  // mutation.reset() wipes the mutation, not the snapshot we can restore. And
  // holding it outside the component is what lets it survive navigation — as
  // useState it died with the route, so visiting Library or Profile silently
  // destroyed a result the user had already paid tokens for.
  const view = useEnhanceViewStore((s) => s.view);
  const setView = useEnhanceViewStore((s) => s.setView);
  const [confirmStopOpen, setConfirmStopOpen] = useState(false);
  // Which screen a finished result is on. `null` lets the draft decide: a draft
  // that is not what this result was made from (a prompt resumed from the
  // library, shared in, or typed before leaving) is work in progress and must
  // not open hidden behind an old result.
  const [composing, setComposing] = useState<boolean | null>(null);
  // Reference-role attachment context (built by the tray) — visual context
  // for the text task, sent alongside the enhance request.
  const [mediaContext, setMediaContext] = useState<string[]>([]);
  // Focus lives somewhere inside the composer — gates the keyboard action bar.
  const [composerFocused, setComposerFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  // The tray publishes its file intake here (it owns the privacy gate), so
  // paste and drop attach media through exactly the same path as the button.
  const intakeRef = useRef<((files: File[] | FileList) => void) | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // Clipboard read is permission-gated and not everywhere; hide the affordance
  // entirely where it can't work rather than offering a dead button.
  const canPaste = useSyncExternalStore(
    noSubscription,
    canReadClipboard,
    serverCannotReadClipboard,
  );

  /** Pull text out of the clipboard into an empty draft. */
  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim() === "") return;
      setEditorDraft(text);
      fieldRef.current?.focus();
    } catch {
      // Denied, or dismissed at the native Paste prompt — say so instead of
      // failing silently, matching the copy-failure contract.
      toast({
        tone: "error",
        text: "Couldn't read the clipboard — paste with the keyboard instead.",
      });
    }
  }

  // Cheap, deterministic token estimate (~4 chars/token) for the readout.
  const approxTokens = editorDraft.trim()
    ? Math.max(1, Math.ceil(editorDraft.trim().length / 4))
    : 0;
  // The route's own ceiling, counted against the same constant it 413s on,
  // so the composer can say "too long" BEFORE a request is refused for it.
  const charCount = editorDraft.length;
  const overLimit = charCount > MAX_INPUT_CHARS;

  const isEmpty = editorDraft.trim() === "";

  const running = isPending || enhanceMutation.stream.active;
  const draftMovedOn =
    view !== null && !isEmpty && editorDraft.trim() !== view.submitted.input;
  const showResult = view ? !(composing ?? draftMovedOn) : running;

  // Swapping screens replaces everything under the header, so start the new one
  // at its top, and move focus with it: the control that was tapped is gone. Not
  // on mount, where nothing was tapped.
  const stageRef = useRef<HTMLElement>(null);
  const shownScreen = useRef(showResult);
  useEffect(() => {
    if (shownScreen.current === showResult) return;
    shownScreen.current = showResult;
    window.scrollTo({ top: 0, behavior: "instant" });
    const focused = document.activeElement;
    if (!focused || focused === document.body) {
      stageRef.current?.focus({ preventScroll: true });
    }
  }, [showResult]);

  // The field grows with its content between FIELD_MIN_PX and the viewport
  // cap, measured (scrollHeight), not guessed from line counts — a wrapped
  // paragraph and a pasted list both land right. Layout effect so the size
  // is set before paint: no flash of the wrong height on a restored draft.
  // `field-sizing: content` would do this in CSS, but iOS Safari does not
  // ship it (ios-verification.md: never claim a platform capability the
  // suite cannot see), and a measured height works on every engine.
  // The measured height is a MINIMUM: the field also stretches to fill the page
  // between the panel and the tools, which is usually the larger of the two.
  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    const cap = Math.max(
      FIELD_MAX_FLOOR_PX,
      Math.round(window.innerHeight * FIELD_MAX_VH),
    );
    // Out of the stretch while measuring, or scrollHeight reports the box.
    el.style.flex = "none";
    el.style.minHeight = "0px";
    el.style.height = "auto";
    const next = Math.min(cap, Math.max(FIELD_MIN_PX, el.scrollHeight));
    el.style.flex = "";
    el.style.height = "";
    el.style.minHeight = `${next}px`;
  }, [editorDraft, showResult]);

  const runEnhance = useCallback(() => {
    const input = useUIStore.getState().editorDraft.trim();
    if (!input || input.length > MAX_INPUT_CHARS) return;
    const submitted = {
      input,
      mode: activeMode,
      target: targetModel,
      ...(activeMode === "reformat" && reformatFormat ? { format: reformatFormat } : {}),
      ...(activeLength ? { length: activeLength } : {}),
      ...(thinkingLevel ? { thinkingLevel } : {}),
    };
    setComposing(null);
    setView(null);
    runMutation(
      {
        input,
        mode: activeMode,
        // Under Auto this is the FALLBACK — the server resolves the real
        // target and reports it back. "auto" is never a target id: it has
        // nowhere to live in the model_target enum.
        target: targetModel,
        // The preference travels WITH the auto flag or not at all — a refine
        // re-sends neither (the routing decision was already made).
        ...(autoTarget ? { auto: true as const, autoPreference } : {}),
        ...(activeMode === "reformat" && reformatFormat
          ? { format: reformatFormat }
          : {}),
        ...(activeLength ? { length: activeLength } : {}),
        ...(thinkingLevel ? { thinkingLevel } : {}),
        ...(mediaContext.length > 0 ? { mediaContext } : {}),
      },
      // mutate-level callbacks only fire for the latest call, so a stale
      // run that settles late can never overwrite a newer view.
      { onSuccess: (result) => setView({ submitted, result }) },
    );
  }, [
    activeMode,
    targetModel,
    autoTarget,
    autoPreference,
    reformatFormat,
    activeLength,
    thinkingLevel,
    mediaContext,
    runMutation,
    setView,
  ]);

  /** Clear the draft + result. A pasted draft (or a finished result) is real
   *  work — the toast's Undo restores both. */
  function performClear() {
    const snapshot = { draft: editorDraft, view };
    setEditorDraft("");
    setView(null);
    setComposing(null);
    enhanceMutation.reset(); // aborts an in-flight stream + clears error state
    if (snapshot.draft.trim() !== "" || snapshot.view) {
      toast({
        text: "Composer cleared",
        action: {
          label: "Undo",
          onAction: () => {
            setEditorDraft(snapshot.draft);
            setView(snapshot.view);
          },
        },
      });
    }
  }

  function onClear(e: React.MouseEvent) {
    // Clearing mid-run cancels a paid request — that deserves a confirm.
    if (enhanceMutation.isPending) {
      setConfirmStopOpen(true);
      return;
    }
    performClear();
    // The button leaves with the text it cleared. A pointer user has lost
    // nothing; a keyboard user would be dropped at the top of the document.
    // `detail` is 0 only for a keyboard or assistive-tech activation, so a tap
    // never raises the software keyboard unasked.
    if (e.detail === 0) fieldRef.current?.focus();
  }

  const handleEdit = useCallback(() => setComposing(true), []);
  // A ref, so the memoized result view keeps its props while this closes over
  // the live draft for Undo.
  const performClearRef = useRef(performClear);
  useEffect(() => {
    performClearRef.current = performClear;
  });
  const handleNew = useCallback(() => performClearRef.current(), []);

  /** "Use as draft" — replace the editor draft with the result, undoably. */
  const handleUse = useCallback(
    (text: string) => {
      // Read the prior draft imperatively (not a closure dep) so this callback
      // keeps a stable identity across keystrokes — otherwise the memoized
      // result view re-renders on every keystroke (PERF-003).
      const prior = useUIStore.getState().editorDraft;
      setEditorDraft(text);
      setComposing(true);
      if (prior.trim() !== "" && prior !== text) {
        toast({
          text: "Draft replaced",
          action: { label: "Undo", onAction: () => setEditorDraft(prior) },
        });
      }
    },
    [setEditorDraft, toast],
  );

  /** Refinement pass — seeded from the CURRENT output (with any per-change
   *  decisions applied), keeping the original submitted input for saves. */
  const handleRefine = useCallback(
    (kind: RefineKind, currentOutput: string) => {
      if (!view || isPending) return;
      const v = view;
      // A refine sticks to the model that produced this output. Under Auto that
      // is the RESOLVED target, not the fallback — re-routing halfway through an
      // iteration would change voice mid-conversation, and `auto` is deliberately
      // not re-sent: the routing decision was already made for this result.
      const refineTarget = v.result.resolvedTarget ?? v.submitted.target;
      // One ladder for every model: the dial's level rides along whatever
      // the resolved target is; the route sends nothing to a knob-less one.
      const level = thinkingLevel ?? undefined;
      runMutation(
        {
          input: currentOutput,
          mode: v.submitted.mode,
          target: refineTarget,
          // The run's knob snapshot carries through (Q4): a chosen shape or
          // depth was an explicit withdrawal of latitude — the refine keeps it,
          // and the refine instruction supersedes it only where they conflict.
          ...(v.submitted.format ? { format: v.submitted.format } : {}),
          ...(v.submitted.length ? { length: v.submitted.length } : {}),
          ...(level ? { thinkingLevel: level } : {}),
          // Tone needs the author's ORIGINAL voice as reference material.
          refine: kind === "tone" ? { kind, baseInput: v.submitted.input } : { kind },
        },
        {
          onSuccess: (result) =>
            setView({ submitted: v.submitted, result, refined: true }),
        },
      );
    },
    [view, thinkingLevel, isPending, runMutation, setView],
  );

  /** Clarify's answered re-run. NOT a refinement of the output — a redo of
   *  the ORIGINAL request with the model's own questions answered, so `input`
   *  is the author's text and the Q&A rides in `baseInput` (the tone
   *  precedent). One round: the answered pass is told not to ask again. */
  const handleAnswer = useCallback(
    (questions: string[], answers: string[]) => {
      if (!view || isPending) return;
      const v = view;
      const block = questions
        .map((q, i) => `Q: ${q}\nA: ${answers[i]?.trim() || "(no answer given)"}`)
        .join("\n\n");
      const answeredTarget = v.result.resolvedTarget ?? v.submitted.target;
      const level = thinkingLevel ?? undefined;
      runMutation(
        {
          input: v.submitted.input,
          mode: v.submitted.mode,
          ...(v.submitted.format ? { format: v.submitted.format } : {}),
          ...(v.submitted.length ? { length: v.submitted.length } : {}),
          target: answeredTarget,
          ...(level ? { thinkingLevel: level } : {}),
          refine: { kind: "answers", baseInput: block },
        },
        {
          // `refined` stays false: this is the original request answered, not a
          // pass over a previous output, so the diff's input side is still the
          // author's own text and must keep saying "original".
          onSuccess: (result) => setView({ submitted: v.submitted, result }),
        },
      );
    },
    [view, thinkingLevel, isPending, runMutation, setView],
  );

  // The daily-cap warning, resolved here so its live region can be mounted
  // unconditionally in the tree below.
  const capUsage = view?.result.usage;
  const capWarning =
    capUsage && capUsage.todayCost >= capUsage.capUsd * 0.8
      ? `$${capUsage.todayCost.toFixed(2)} of $${capUsage.capUsd.toFixed(2)} daily cap used`
      : null;

  // Stable-identity so the memoized ThinkingDial holds across stream flushes
  // (PERF-006) — the inline arrow it replaces was a fresh function each render.
  // Any change through the dial — keyboard step at rest or capsule commit —
  // proves the control was understood, so it retires the how-to line. Reads
  // the flag imperatively rather than subscribing: the composer must not
  // re-render on a hint's state, and writing an already-true flag would
  // otherwise churn every subscriber (the handleUse pattern, PERF-003).
  const onThinkingChange = useCallback(
    (next: ThinkingLadderLevel | null) => {
      const store = useUIStore.getState();
      if (!store.dialTipSeen) store.setDialTipSeen(true);
      setThinkingLevel(next);
    },
    [setThinkingLevel],
  );

  // The thinking dial's ladder (ADR-0012 → 0014 → 0018): [Auto, Low, Medium,
  // High, Max] — THINKING_DETENTS, one frozen list for every model, so the
  // capsule is the same five stops whatever is selected and the memoized
  // dial inside the wrapper never rebuilds on a target switch.
  const thinkingSelectedIndex = thinkingLevel
    ? THINKING_LADDER.indexOf(thinkingLevel) + 1
    : 0;
  const onThinkingCommit = useCallback(
    (index: number) => {
      const store = useUIStore.getState();
      if (!store.dialTipSeen) store.setDialTipSeen(true);
      // Index 0 is the Auto detent — the store's own "no level" signal.
      setThinkingLevel(index === 0 ? null : (THINKING_LADDER[index - 1] ?? null));
    },
    [setThinkingLevel],
  );
  const thinkingLiveLabel = useCallback(
    (detent: Detent) =>
      `${autoTarget ? "Auto" : targetLabel(targetModel)} · ${detent.label}`,
    [autoTarget, targetModel],
  );

  // The routing dial retires the how-to line too (Codex review, PR #109).
  // The line names the gesture, not one rail — "tap a dial… or press and
  // hold" — so a user whose FIRST dial is Auto's has already demonstrated it,
  // and coming back to the composer to be told how would be the tip lying
  // about what it knows. Wired here rather than inside TargetPicker: that
  // picker is entirely prop-driven (Settings renders it with no store at all)
  // and reaching into the UI store from it would trade that away for one
  // flag. Stable identity, so the memoized picker still holds (PERF-006).
  const onAutoPreferenceChange = useCallback(
    (next: AutoPreference) => {
      const store = useUIStore.getState();
      if (!store.dialTipSeen) store.setDialTipSeen(true);
      setAutoPreference(next);
    },
    [setAutoPreference],
  );

  // Persist Polish's revert decisions with the result they belong to — as
  // component state in the diff they died on navigation while the result now
  // survives, silently shipping the model's fully-accepted output (Codex
  // review, PR #85). Reads the store imperatively so the identity stays
  // stable and the memoized diff holds (the handleUse pattern, PERF-003).
  const handleRejectedChange = useCallback((next: ReadonlySet<number>) => {
    const store = useEnhanceViewStore.getState();
    const current = store.view;
    if (!current) return;
    store.setView({
      ...current,
      // `undefined` (not a dropped key) when empty — JSON serialization
      // erases it, so the persisted envelope stays clean either way.
      rejected: next.size > 0 ? [...next].sort((a, b) => a - b) : undefined,
    });
  }, []);

  /** A failed run, said right above the button that would try again. */
  const failure = enhanceMutation.isError && enhanceMutation.error.status !== 0 && (
    <div className="flex flex-col gap-4 px-5 pb-3">
      <p
        className={`font-body text-sm ${
          enhanceMutation.error.capReached ? "text-amber-ink" : "text-flare"
        }`}
        role="alert"
      >
        {enhanceMutation.error.notConfigured
          ? NOT_CONFIGURED_MESSAGE
          : enhanceMutation.error.message}
      </p>
      {/* Anything that already streamed in survives the failure — a run
              that dies at 90% must not erase copyable work (the hook retains
              partialOutput on error). When a previous result is still
              rendered (a failed refine), that result is the better recovery
              material — don't stack a partial refinement on top of it. */}
      {!view && enhanceMutation.stream.partialOutput && (
        <PartialOutput text={enhanceMutation.stream.partialOutput} onUse={handleUse} />
      )}
    </div>
  );

  return (
    <section
      ref={stageRef}
      tabIndex={-1}
      aria-label="Enhance"
      className="stage flex flex-col focus:outline-none focus-visible:shadow-none"
    >
      <div data-dial-panel="" className="laser-panel laser-drop">
        <div className="mx-auto max-w-screen-sm px-5">
          {showResult ? (
            <RunLine
              mode={view?.submitted.mode ?? activeMode}
              model={
                view
                  ? targetLabel(view.result.resolvedTarget ?? view.submitted.target)
                  : autoTarget
                    ? "Auto"
                    : targetLabel(targetModel)
              }
              level={view ? view.submitted.thinkingLevel : (thinkingLevel ?? undefined)}
              onEdit={view ? handleEdit : undefined}
            />
          ) : (
            <div className="pb-2 pt-2.5">
              <ModeRig activeMode={activeMode} onSelect={setActiveMode} />

              {/* Shape — Reformat only. Naming the shape is what separates Reformat
                  (SHAPE) from Adapt (ENGINE IDIOM); leaving it unset keeps the
                  "whichever fits the task" behaviour. Segmented buttons rather than a
                  select: the composer stays outside the iOS focus-zoom rule. */}
              {activeMode === "reformat" && (
                <Segmented
                  className="mt-2.5"
                  fill
                  label="Output shape"
                  options={FORMAT_OPTIONS}
                  value={reformatFormat}
                  // Re-picking the active shape clears it, which is the only way
                  // back to "whichever fits" without a separate Auto segment
                  // competing for width on a 390px screen.
                  onChange={(next) =>
                    setReformatFormat(next === reformatFormat ? null : next)
                  }
                />
              )}

              {/* Length — Condense and Expand only. The dial is shared but the LABELS
                  are per mode: the aggressive end of Condense is the smallest output
                  and the aggressive end of Expand is the largest, so one set of words
                  would read as a lie on one of the two. */}
              {lengthChoices && (
                <Segmented
                  className="mt-2.5"
                  fill
                  label="Length"
                  options={lengthChoices}
                  value={activeLength}
                  onChange={(next) =>
                    setLengthForMode(activeMode, next === activeLength ? null : next)
                  }
                />
              )}

              {/* Model and thinking, one line. The model takes what its name
                  needs and the dial's track takes the rest. */}
              <div
                data-composer-options=""
                className="mt-1 grid grid-cols-[minmax(0,max-content)_minmax(7.5rem,1fr)] items-center gap-4 min-[360px]:grid-cols-[minmax(0,max-content)_minmax(11rem,1fr)]"
              >
                <TargetPicker
                  plain
                  label="Target model"
                  value={targetModel}
                  onChange={setTargetModel}
                  auto={autoTarget}
                  onAutoChange={setAutoTarget}
                  autoPreference={autoPreference}
                  onAutoPreferenceChange={onAutoPreferenceChange}
                  triggerClassName={MODEL_OPTION_CLASS}
                  // The tuning dial's capsule lives inside this picker's sheet, so the
                  // stream state it needs travels with it — see TargetPicker's
                  // `streaming`.
                  streaming={isPending || enhanceMutation.stream.active}
                />
                {/* ONE reasoning-depth dial for every model (ADR-0018): Auto · Low ·
                    Medium · High · Max, translated onto each provider's own vocabulary
                    server-side. "Auto" sends nothing and the route resolves a
                    task-shaped default.

                    `latchOnTap`: a tap opens the track over this exact line and leaves
                    it up — a tap-then-tap is what keeps every stop reachable without a
                    drag (WCAG 2.5.7). A hold or a sideways slide still scrubs in one
                    motion. detentMarker="bar": rising ticks say LADDER, and tell this
                    capsule apart from the budget capsule's equal dots.

                    dynamicBackdrop while a run is in flight: the stream surface keeps
                    repainting beneath the overlay, so the focus BLUR stands down to
                    the dim-only presentation. The dial deliberately stays live mid-run
                    (dialing the NEXT run), so this state is real. */}
                <HoldSliderTrigger
                  detents={THINKING_DETENTS}
                  selectedIndex={thinkingSelectedIndex}
                  liveLabel={thinkingLiveLabel}
                  onCommit={onThinkingCommit}
                  enabled
                  latchOnTap
                  onPanel
                  className="flex w-full min-w-0"
                  detentMarker="bar"
                  peakCaption={THINKING_PEAK_CAPTION}
                  dynamicBackdrop={isPending || enhanceMutation.stream.active}
                >
                  <ThinkingDial
                    label="Thinking depth"
                    value={thinkingLevel}
                    onChange={onThinkingChange}
                    triggerClassName={DIAL_OPTION_CLASS}
                    holdHint
                  />
                </HoldSliderTrigger>
              </div>
              {/* The one-time "how do I drive this" line, under the dial it is
                  about. The tuning dial inside the model sheet is the same
                  mechanism, so learning it once covers both. */}
              <DialCoachTip />
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-screen-sm flex-1 flex-col">
        {/* An incoming shared prompt that would have overwritten real work.
            Stays until it is answered — the parameter is still in the URL
            behind it, so even a reload cannot lose it. */}
        {sharedDraft.pending !== null && (
          <div className="mx-3.5 mt-3.5 flex flex-col gap-2 rounded-3xl bg-[var(--fill-quiet)] p-4">
            <p className="font-body text-base font-medium text-text">
              A prompt was shared to VIZION
            </p>
            <p className="font-body line-clamp-3 text-sm text-silver">
              {sharedDraft.pending}
            </p>
            <p className="font-body text-xs text-silver">
              Your composer already has a draft — replacing it can be undone.
            </p>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  // Snapshot at CLICK time, not when the offer appeared, so
                  // anything typed in between is what Undo restores.
                  const previous = editorDraft;
                  sharedDraft.accept();
                  setComposing(true);
                  toast({
                    text: "Draft replaced",
                    action: {
                      label: "Undo",
                      onAction: () => setEditorDraft(previous),
                    },
                  });
                }}
                className="btn-laser pill flex min-h-[44px] items-center justify-center px-3 text-sm"
              >
                Replace draft
              </button>
              <button
                type="button"
                onClick={sharedDraft.dismiss}
                className="btn-quiet flex min-h-[44px] items-center justify-center px-3 text-sm"
              >
                Discard it
              </button>
            </div>
          </div>
        )}

        {!showResult && (
          <div
            className={`no-pull-refresh flex flex-1 flex-col ${
              dragging ? "bg-[var(--fill-quiet)]" : ""
            }`}
            // React focus events bubble (focusin/focusout), so the composer knows
            // when anything inside it holds focus — the signal the keyboard
            // action bar needs. relatedTarget guards focus moving WITHIN it.
            onFocus={() => setComposerFocused(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setComposerFocused(false);
              }
            }}
            // Files.app drag (iPadOS) and desktop drag-and-drop. preventDefault on
            // dragover is what makes an element a valid drop target at all.
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDragging(false);
              }
            }}
            onDrop={(e) => {
              if (!e.dataTransfer.files.length) return;
              e.preventDefault();
              setDragging(false);
              intakeRef.current?.(e.dataTransfer.files);
            }}
          >
            {view && (
              <button
                type="button"
                onClick={() => setComposing(false)}
                className="tool-word font-body mx-5 mt-2 self-start"
              >
                Back to your result
              </button>
            )}

            {/* Reddit Sans (input is NOT the output region). */}
            <label htmlFor="prompt-input" className="sr-only">
              Prompt input
            </label>
            <textarea
              id="prompt-input"
              ref={fieldRef}
              value={editorDraft}
              onChange={(e) => setEditorDraft(e.target.value)}
              // ⌘/Ctrl+Enter runs the enhancement — the one keyboard shortcut
              // every chat and composer surface has taught. Plain Enter stays a
              // newline: prompts are multi-line by nature.
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  runEnhance();
                }
              }}
              // Pasted TEXT falls through to the native insert (never hijack the
              // caret); pasted FILES — a screenshot from the iOS clipboard — go to
              // the tray instead of dropping on the floor.
              onPaste={(e) => {
                const files = e.clipboardData.files;
                if (files.length === 0) return;
                e.preventDefault();
                intakeRef.current?.(files);
              }}
              placeholder="Type or paste your prompt…"
              rows={3}
              // `resize-none`: the field sizes itself to its content (the layout
              // effect above); a manual drag handle would fight the measurement
              // on every keystroke. `min-h` is the effect's floor restated in CSS
              // so the first paint before the effect runs is already right.
              className="font-body block min-h-[96px] w-full flex-1 resize-none bg-transparent px-5 pb-2 pt-4 text-lg leading-[1.4] text-text caret-accent placeholder:text-muted focus:outline-none focus-visible:shadow-none"
            />

            {dragging && (
              <p
                className="font-body px-5 pb-2 text-base font-medium text-accent"
                role="status"
              >
                Drop to attach
              </p>
            )}

            {/* Ways in. Paste and Template are offered only while the prompt is
                empty, so neither can overwrite work; with a draft the same row
                carries its size and Clear instead. Attach is always here. iOS
                raises its own Paste confirmation on readText; that second tap is
                the platform's, not ours to route around. */}
            <div
              data-composer-tools=""
              className="flex flex-wrap items-center gap-x-4 px-5 min-[390px]:gap-x-5"
            >
              {isEmpty && !dragging && (
                <>
                  {canPaste && (
                    <button
                      type="button"
                      aria-label="Paste from clipboard"
                      // Keep focus (and the keyboard) through the tap.
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={pasteFromClipboard}
                      className="tool-word font-body"
                    >
                      <ClipboardMark className="h-5 w-5 shrink-0" />
                      Paste
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Try a template"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => setTemplatesOpen(true)}
                    className="tool-word font-body"
                  >
                    <TemplateMark className="h-5 w-5 shrink-0" />
                    Template
                  </button>
                </>
              )}
              {/* The tray's file list and notices take whole lines beneath the
                  row. Reference-role context flows into the request. */}
              <AttachmentTray onContextChange={setMediaContext} intakeRef={intakeRef} />
              {(!isEmpty || view || isPending) && (
                <>
                  {/* Clear is deliberately quiet: it destroys a pasted draft.
                      Mid-run it asks first; otherwise it clears with an Undo. */}
                  <button type="button" onClick={onClear} className="tool-word font-body">
                    Clear
                  </button>
                  {/* No aria-live: the count changes per keystroke and would
                      flood screen readers. "≈": chars/4 is an estimate, and the
                      result renders the provider's own counts (PRI-014). */}
                  {!isEmpty && (
                    <span className="font-body min-w-0 truncate text-sm tabular-nums text-silver">
                      {/* Past a third of the route's ceiling the count is the
                          character budget instead. Past the ceiling it turns
                          flare and the primary disables: the 413 the route would
                          send, said here, before the request. */}
                      {charCount >= MAX_INPUT_CHARS / 3 ? (
                        <span
                          data-composer-chars=""
                          className={overLimit ? "text-flare" : undefined}
                        >
                          {charCount.toLocaleString()} /{" "}
                          {MAX_INPUT_CHARS.toLocaleString()}
                        </span>
                      ) : (
                        <>≈{approxTokens} tokens</>
                      )}
                    </span>
                  )}
                </>
              )}
            </div>

            {failure}

            {/* STICKY above the bottom nav while the page is taller than the
                screen: a long draft or a full attachment list must not put
                ENHANCE a scroll away from the field (owner, 2026-09-11). Opaque,
                because it can float over what is above it. The keyboard-open
                case is KeyboardActionBar's, below. */}
            <div
              data-composer-rail=""
              className="bar-ground sticky z-10 px-3.5 pb-1 pt-1"
              style={{
                bottom: "calc(var(--bottom-nav-h) + env(safe-area-inset-bottom, 0px))",
              }}
            >
              {/* The ONLY filled-Laser primary in the composer. */}
              <PressableButton
                subtle
                onClick={runEnhance}
                disabled={enhanceMutation.isPending || isEmpty || overLimit}
                className="btn-laser pill flex h-14 w-full items-center justify-center gap-2.5 px-4"
              >
                {enhanceMutation.isPending ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    <span className="text-base">Enhancing…</span>
                  </>
                ) : (
                  <span className="font-display pt-0.5 text-[1.625rem] leading-none tracking-wider">
                    ENHANCE
                  </span>
                )}
              </PressableButton>
            </div>
          </div>
        )}

        {showResult && !view && (
          <>
            <div className="flex-1 px-5 pb-6 pt-5">
              <StreamingResult
                step={enhanceMutation.stream.step}
                partialOutput={enhanceMutation.stream.partialOutput}
                tokenIn={enhanceMutation.stream.tokenIn}
                tokenOut={enhanceMutation.stream.tokenOut}
                costUsd={enhanceMutation.stream.costUsd}
                mono={activeMode === "reformat"}
              />
            </div>
            {/* Stop keeps the draft: it goes back to compose with the prompt as
                it was sent, so there is nothing to confirm. */}
            <div
              className="bar-ground sticky z-10 px-3.5 pb-1 pt-1"
              style={{
                bottom: "calc(var(--bottom-nav-h) + env(safe-area-inset-bottom, 0px))",
              }}
            >
              <PressableButton
                subtle
                onClick={() => enhanceMutation.reset()}
                className="btn-quiet flex h-14 w-full items-center justify-center text-base"
              >
                Stop
              </PressableButton>
            </div>
          </>
        )}

        {showResult && view && (
          <>
            {failure && <div className="pt-4">{failure}</div>}
            <TransformationDiff
              input={view.submitted.input}
              mode={view.submitted.mode}
              target={view.submitted.target}
              result={view.result}
              refined={view.refined ?? false}
              refinePending={enhanceMutation.isPending}
              onUse={handleUse}
              onRefine={handleRefine}
              onAnswer={handleAnswer}
              onEdit={handleEdit}
              onNew={handleNew}
              initialRejected={view.rejected}
              onRejectedChange={handleRejectedChange}
            />
          </>
        )}
        {/* Amber storage/quota-style warning as the daily cap approaches.

            The region is mounted whether or not the warning applies: a
            `role="status"` element that appears already carrying its text is not
            reliably announced, and this is the only notice a user gets that they
            are about to be cut off mid-session. Idle is `sr-only` (absolutely
            positioned) so it is not a flex item and adds no gap to this column —
            the same shape as FieldStatus. */}
        {/* Completion announcement (A11Y-005): the step live region unmounts
            with the stream and the result view mounts silently — a screen
            reader heard "Generating…" and then nothing. Permanently mounted;
            the text mutation is the announcement. */}
        <p aria-live="polite" aria-atomic="true" className="sr-only">
          {view && !enhanceMutation.isPending
            ? `Enhancement ready — ${view.refined ? "refined result" : "result"} below.`
            : ""}
        </p>
        <p
          role="status"
          className={
            capWarning
              ? "font-body px-5 pb-2 text-center text-sm text-amber-ink"
              : "sr-only"
          }
        >
          {capWarning ? (
            <>
              <WarningMark className="mr-1 inline-block h-[1em] w-[1em] align-[-0.125em]" />
              {capWarning}
            </>
          ) : (
            ""
          )}
        </p>
      </div>

      {/* Keeps ENHANCE reachable above the software keyboard (P0). Portaled
          and inset-positioned inside the component; a no-op without one. */}
      <KeyboardActionBar
        active={composerFocused}
        tokens={approxTokens}
        pending={enhanceMutation.isPending}
        disabled={enhanceMutation.isPending || isEmpty || overLimit}
        onEnhance={runEnhance}
      />

      <TemplateSheet
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        onPick={(t) => {
          setEditorDraft(t.text);
          setActiveMode(t.mode);
          document.getElementById("prompt-input")?.focus();
        }}
      />

      <ConfirmSheet
        open={confirmStopOpen}
        onClose={() => setConfirmStopOpen(false)}
        title="Stop this run?"
        body="This cancels the enhancement in progress and clears your draft."
        confirmLabel="Stop & clear"
        destructive
        onConfirm={performClear}
      />
    </section>
  );
}

/**
 * The folded panel: which mode this run used, and on what. With a finished
 * result it is the way back to change any of that; mid-run it only reports.
 */
function RunLine({
  mode,
  model,
  level,
  onEdit,
}: {
  mode: ModeId;
  model: string;
  level?: ThinkingLadderLevel;
  onEdit?: () => void;
}) {
  const depth = level ? THINKING_LEVEL_LABEL[level]?.toLowerCase() : undefined;
  const run = depth ? `${model}, ${depth}` : model;
  return (
    <div className="flex items-center justify-between gap-4 pb-2.5">
      <p className="font-display pt-0.5 text-2xl uppercase tracking-wide text-text">
        {MODE_LABEL[mode]}
      </p>
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="font-body -mr-1 flex min-h-[44px] min-w-0 items-center gap-1 text-[0.9375rem] font-medium text-text"
        >
          <span className="truncate">{run}</span>
          <PickerChevron />
          <span className="sr-only"> — change the settings and run again</span>
        </button>
      ) : (
        <span className="font-body flex min-h-[44px] min-w-0 items-center truncate text-[0.9375rem] font-medium">
          {run}
        </span>
      )}
    </div>
  );
}
