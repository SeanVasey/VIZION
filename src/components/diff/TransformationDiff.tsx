"use client";

import { memo, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { PressableButton } from "@/components/ui/PressableButton";
import Link from "next/link";
import {
  MODE_LABEL,
  TARGET_DEVELOPER,
  THINKING_LEVEL_LABEL,
  type ModeId,
  type TargetModelId,
} from "@/lib/constants";
import type { EnhanceResponse } from "@/lib/enhance/use-enhance";
import { DeveloperIcon } from "@/components/models/DeveloperIcon";
import {
  countChangedSections,
  toHunks,
  assignHunks,
  applyDecisions,
} from "@/lib/enhance/diff";
import { EXPORTERS, type ExportData, type ExportFormat } from "@/lib/enhance/export";
import {
  TARGET_LABEL,
  isShapePreserving,
  type RefineKind,
} from "@/lib/providers/formatters";
import { addVersionAction, logShareAction } from "@/lib/library/actions";
import { savePromptWithOutbox } from "@/lib/library/save-with-outbox";
import { useUIStore } from "@/stores/ui";
import { useCopy } from "@/components/ui/use-copy";
import { CheckMark } from "@/components/ui/glyphs";
import { InputSegments, OutputSegments, REMOVED_CLASS } from "@/components/diff/segments";
import { CompareSheet } from "@/components/diff/CompareSheet";
import { resultTextClass } from "@/components/diff/result-text";
import { Sheet } from "@/components/ui/Sheet";

/** Result-meta copy for Auto's routing reason. Keyed by the wire value; an
 *  unknown value (older/newer server) looks up to undefined and renders as
 *  nothing — the reason is garnish, never load-bearing. */
const AUTO_REASON_LABEL: Record<string, string> = {
  "light-task": "quick task",
  "heavy-mode": "structural task",
  "long-input": "long input",
  "media-context": "visual context",
};

/** Past this share of new text, marking the additions marks nearly everything
 *  and the highlighter stops pointing at anything. The result then reads plain
 *  and says so; Compare still shows every change. */
const MOSTLY_NEW = 0.85;

const REFINE_CHIPS: { kind: RefineKind; label: string }[] = [
  { kind: "shorter", label: "Make shorter" },
  { kind: "detail", label: "More detail" },
  { kind: "tone", label: "Keep my tone" },
];

/** A quiet button on the bottom bar. */
const BAR_BUTTON =
  "btn-quiet flex h-14 min-w-0 items-center justify-center whitespace-nowrap px-1 text-[0.9375rem]";
/** A row in the Refine and More sheets. */
const SHEET_ROW =
  "font-body flex min-h-[52px] w-full items-center text-left text-base font-medium text-text disabled:opacity-60";

/**
 * The result (ADR-0021): the text, at reading size, on the bare page, with what
 * changed marked on it. Original and Enhanced are two sides of one switch. The
 * four things people do next sit on the bottom bar, and everything rarer is one
 * tap behind More. What the model had to say about the rewrite follows the text
 * for whoever scrolls.
 */
function TransformationDiffImpl({
  input,
  mode,
  target,
  result,
  refined = false,
  refinePending = false,
  onUse,
  onRefine,
  onAnswer,
  onEdit,
  onNew,
  initialRejected,
  onRejectedChange,
}: {
  input: string;
  mode: ModeId;
  target: TargetModelId;
  result: EnhanceResponse;
  /** True when this result came from a refinement pass — the diff's input
   *  side is then the PREVIOUS result, not the author's original. */
  refined?: boolean;
  refinePending?: boolean;
  onUse?: (text: string) => void;
  onRefine?: (kind: RefineKind, currentOutput: string) => void;
  /** Clarify's answered re-run. Absent = the questions card isn't offered
   *  (the library's re-enhance has no follow-up loop). */
  onAnswer?: (questions: string[], answers: string[]) => void;
  /** Back to the composer with the prompt as it was sent. */
  onEdit?: () => void;
  /** Clear the draft and this result, undoably. */
  onNew?: () => void;
  /** Seed for the Polish revert set, read ONCE on mount. The composer passes
   *  the persisted decisions back in after a navigation remount — without
   *  this, the restored result would quietly forget which edits the user had
   *  already reverted and every export payload would revert to the model's
   *  fully-accepted output (Codex review, PR #85). */
  initialRejected?: readonly number[];
  /** Reports every revert-set change so the owner can persist it alongside
   *  the result. Interaction state itself stays internal. */
  onRejectedChange?: (next: ReadonlySet<number>) => void;
}) {
  const { copied, copy } = useCopy();
  // Recorded on the queued item so an offline save replayed later cannot land
  // in a different account on a shared device — IndexedDB is origin-scoped,
  // and the replay resolves the owner from whoever is signed in at flush time.
  // `?? ""` is defensive only (the authed layout hydrates this before any
  // interaction) and fails CLOSED: an item with no owner is never replayed.
  const userId = useUIStore((s) => s.userId);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ promptId: string; title: string } | null>(
    null,
  );
  const [saving, startSave] = useTransition();
  const [compareOpen, setCompareOpen] = useState(false);

  const [refineOpen, setRefineOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  // Per-change decisions (Polish only): hunk ids the user reverted. Seeded
  // from the persisted view on mount; every change is reported back through
  // updateRejected so the owner can persist it with the result.
  const [rejected, setRejected] = useState<ReadonlySet<number>>(
    () => new Set(initialRejected),
  );
  /** The one sanctioned writer: keeps the internal set and the owner's
   *  persisted copy in lockstep. */
  const updateRejected = (next: ReadonlySet<number>) => {
    setRejected(next);
    onRejectedChange?.(next);
  };
  // Clarify's answers, positional against result.questions.
  const [answers, setAnswers] = useState<string[]>([]);
  const answeredCount = answers.filter((a) => a.trim() !== "").length;
  // result.diff is null when the pair exceeded the server's diff budget
  // (PRI-001) — every consumer below degrades to plain text.
  const hunks = useMemo(() => (result.diff ? toHunks(result.diff) : []), [result]);
  const hunkOf = useMemo(() => (result.diff ? assignHunks(result.diff) : []), [result]);
  const reviewable = mode === "polish" && hunks.length > 0;

  /** What Copy/Use/Save/Share/export all consume — the output with the
   *  user's per-change decisions applied (identical to result.output when
   *  nothing was rejected or the mode isn't Polish). */
  const effectiveOutput = useMemo(
    () =>
      reviewable && rejected.size > 0 && result.diff
        ? applyDecisions(result.diff, rejected)
        : result.output,
    [reviewable, rejected, result],
  );

  // Web Share is absent on Firefox and on desktop Chrome outside Windows/
  // ChromeOS. Detected once rather than probed at click time, so the button
  // can be hidden instead of offered and then quietly doing something else.
  //
  // Detected during RENDER, which is normally a hydration hazard — the server
  // and the client would disagree about whether the button exists. It is safe
  // here for a specific reason: this component's only consumer renders it
  // behind `{view && ...}`, and `view` is client state set only in a
  // mutation's onSuccess or by the enhance-view store's post-hydration
  // rehydrate (the store skips module-init hydration precisely so this stays
  // true). There is no server render and no first-client
  // render, so there is no pair of markups to mismatch. If this component ever
  // gains a server-rendered consumer, THIS is the line that has to change —
  // move the detection into an effect behind a `mounted` flag.
  // (EnhanceComposer's `canPaste` uses the same detection and is safe for a
  // DIFFERENT reason: a `useState(false)` gate that is false on the server and
  // on the first client render alike. Don't assume the two are interchangeable.)
  const canShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function";

  /** The model that ACTUALLY ran. Under Auto the prop is only the fallback the
   *  client sent; the server reports what it resolved to. Everything
   *  user-facing or persisted reads this, so the library records the model
   *  that produced the text rather than the one nobody chose. */
  const effectiveTarget = result.resolvedTarget ?? target;
  // Typed as a plain string map on purpose: the value arrived over the wire
  // (or out of localStorage), so it is looked up, never trusted to be a key.
  const autoThinkingLabel = result.resolvedThinking
    ? (THINKING_LEVEL_LABEL as Record<string, string>)[result.resolvedThinking]
    : undefined;

  // The diff's input side (= the author's original, or the previous result on
  // a refine run) — drives the collapse threshold and the word count honestly.
  const diffInput = useMemo(
    () =>
      (result.diff ?? [])
        .filter((s) => s.op !== "added")
        .map((s) => s.text)
        .join(""),
    [result],
  );
  const [showOriginal, setShowOriginal] = useState(false);

  // A new result (fresh run or refine) resets every per-result decision.
  // NOT on mount: mount is not a new result, and clearing there would
  // clobber the `initialRejected` seed a navigation remount just restored.
  // (Skipping is a no-op for the other resets — on mount they already hold
  // their initial values.) No onRejectedChange call here either: the owner
  // replaced the whole view object to get a new result, so its copy is
  // already empty.
  //
  // Gated on whether `result` actually CHANGED, not a "first run" boolean:
  // under StrictMode (dev) effects run setup→cleanup→setup on mount, so a
  // flag would be flipped by the first setup and the second would wrongly
  // reset, wiping the seed (a Vercel review catch on PR #85). Both mount
  // setups see the identical `result` reference and skip; a genuine
  // refine/new run changes the reference and resets.
  const prevResult = useRef(result);
  useEffect(() => {
    if (prevResult.current === result) return;
    prevResult.current = result;
    setRejected(new Set());
    setSavedId(null);
    setQueued(false);
    setSaveError(null);
    setDuplicate(null);
    // `copied` self-clears on its own timer inside useCopy.
    setCompareOpen(false);
    setRefineOpen(false);
    setMoreOpen(false);
    setShowOriginal(false);
  }, [result]);

  const changes = result.diff ? countChangedSections(result.diff) : null;
  const keptCount = hunks.length - rejected.size;
  // Share of the output that is new. See MOSTLY_NEW.
  const mostlyNew = useMemo(() => {
    if (!result.diff || reviewable) return false;
    const added = result.diff
      .filter((seg) => seg.op === "added")
      .reduce((n, seg) => n + seg.text.length, 0);
    return added > result.output.length * MOSTLY_NEW;
  }, [result, reviewable]);
  const caption =
    reviewable && rejected.size > 0
      ? `${keptCount}/${hunks.length} changes kept`
      : changes === null
        ? "Too long to mark the changes."
        : mostlyNew
          ? "Mostly rewritten, so changes aren't marked. Compare shows them all."
          : `${changes} changed section${changes === 1 ? "" : "s"}`;
  const originalWords =
    diffInput.trim() === "" ? 0 : diffInput.trim().split(/\s+/).length;

  function save() {
    setSaveError(null);
    const payload = {
      input,
      output: effectiveOutput,
      rationale: result.rationale,
      mode,
      target: effectiveTarget,
      modelUsed: result.modelUsed,
      tokenIn: result.tokenIn,
      tokenOut: result.tokenOut,
      ...(result.title ? { title: result.title } : {}),
    };
    startSave(async () => {
      // One shared control flow (SW-001/SW-002 hardened, audit 04 redun-05) —
      // this surface only maps the result onto its own state and copy.
      const res = await savePromptWithOutbox(userId, payload);
      if (res.status === "saved") setSavedId(res.promptId);
      else if (res.status === "duplicate") setDuplicate(res.duplicate);
      else if (res.status === "queued") setQueued(true);
      else if (res.status === "queue-failed")
        setSaveError(
          "Couldn't queue this save on this device — copy the text before leaving.",
        );
      else if (res.source === "action") setSaveError(res.message ?? "Couldn't save.");
      else setSaveError("Couldn't save — try again.");
    });
  }

  /** Duplicate resolution: append to the existing prompt instead. */
  function saveAsNewVersion() {
    if (!duplicate) return;
    setSaveError(null);
    const dup = duplicate;
    startSave(async () => {
      const res = await addVersionAction(dup.promptId, {
        input,
        output: effectiveOutput,
        rationale: result.rationale,
        mode,
        target: effectiveTarget,
        modelUsed: result.modelUsed,
        tokenIn: result.tokenIn,
        tokenOut: result.tokenOut,
      });
      if (res.ok && res.promptId) {
        setSavedId(res.promptId);
        setDuplicate(null);
      } else {
        setSaveError(res.error ?? "Couldn't save the new version.");
      }
    });
  }

  const exportData: ExportData = {
    input,
    output: effectiveOutput,
    rationale: result.rationale,
    mode,
    target: effectiveTarget,
    modelUsed: result.modelUsed,
  };

  async function copyOutput() {
    await copy(effectiveOutput);
  }

  async function share() {
    const text = effectiveOutput;
    try {
      await navigator.share({ title: "VIZION prompt", text });
      // The activity feed advertises "shared" events — log them when the
      // shared prompt is saved (the action existed, unwired). Swallow a
      // failed log so it never becomes an unhandled rejection.
      if (savedId) void logShareAction(savedId).catch(() => {});
    } catch (e) {
      // Dismissing the share sheet rejects with AbortError, and that is the
      // most common outcome of tapping Share. Copying the prompt because the
      // user declined to share it would be the very thing this button was
      // just fixed for — a surprise clipboard write with "Copied ✓" flashing
      // on the OTHER control. Only a genuine failure falls back.
      if (e instanceof Error && e.name === "AbortError") return;
      await copyOutput();
    }
  }

  function download(format: ExportFormat) {
    const exp = EXPORTERS[format];
    const blob = new Blob([exp.render(exportData)], { type: exp.mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vizion-${mode}.${exp.ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="flex flex-1 flex-col" aria-label="Enhance result">
      <div className="flex items-center gap-2 px-3.5 pt-3.5">
        <div
          role="group"
          aria-label="Show"
          className="grid h-11 flex-1 grid-cols-2 rounded-full bg-[var(--fill-quiet)] p-1"
        >
          {[
            { on: showOriginal, label: refined ? "Previous" : "Original", to: true },
            { on: !showOriginal, label: "Enhanced", to: false },
          ].map((side) => (
            <button
              key={side.label}
              type="button"
              aria-pressed={side.on}
              onClick={() => setShowOriginal(side.to)}
              className={`tap-44 font-body rounded-full text-[0.9375rem] font-medium transition-colors ${
                side.on ? "bg-chalk text-bg" : "text-silver"
              }`}
            >
              {side.label}
            </button>
          ))}
        </div>
        {onNew && (
          <button
            type="button"
            onClick={onNew}
            aria-label="New prompt"
            title="New prompt"
            className="btn-quiet flex h-11 w-11 shrink-0 items-center justify-center"
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-6 w-6">
              <path
                d="M12 5v14M5 12h14"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
      </div>

      <div className="flex flex-col gap-7 px-5 pb-6 pt-4">
        {showOriginal ? (
          <div>
            {/* Removed text is struck; equal + removed gives back exactly what
                was sent. */}
            <p
              data-result-side="original"
              className={`${resultTextClass(false)} text-chalk`}
            >
              {result.diff ? <InputSegments segments={result.diff} /> : input}
            </p>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="font-body text-sm text-silver">
                {originalWords} word{originalWords === 1 ? "" : "s"}
              </p>
              {onEdit && !refined && (
                <button
                  type="button"
                  onClick={onEdit}
                  className="btn-quiet min-h-[44px] px-5 text-[0.9375rem]"
                >
                  Edit prompt
                </button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <p
              data-result-side="enhanced"
              className={`${resultTextClass(mode === "reformat")} text-chalk`}
            >
              {result.diff ? (
                <OutputSegments
                  segments={result.diff}
                  hunkOf={hunkOf}
                  rejected={rejected}
                  plain={mostlyNew}
                />
              ) : (
                effectiveOutput
              )}
            </p>
            <p className="font-body mt-3 text-sm text-silver">{caption}</p>
          </div>
        )}

        {/* Per-change review — Polish only: accept/reject each edit. */}
        {reviewable && (
          <section aria-label="Review changes" className="flex flex-col">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-body text-base font-medium text-text">
                Review changes ({hunks.length})
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => updateRejected(new Set())}
                  disabled={rejected.size === 0}
                  className="tap-44 font-body text-sm font-medium text-silver transition-colors hover:text-chalk disabled:opacity-50"
                >
                  Keep all
                </button>
                <button
                  type="button"
                  onClick={() => updateRejected(new Set(hunks.map((h) => h.index)))}
                  disabled={rejected.size === hunks.length}
                  className="tap-44 font-body text-sm font-medium text-silver transition-colors hover:text-chalk disabled:opacity-50"
                >
                  Revert all
                </button>
              </div>
            </div>
            <ul className="flex flex-col divide-y divide-hair">
              {hunks.map((h) => {
                const isRejected = rejected.has(h.index);
                return (
                  <li
                    key={h.index}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <p className="font-body min-w-0 break-words text-base text-chalk">
                      <span className={REMOVED_CLASS}>
                        {h.removed.trim() === "" ? "∅" : h.removed}
                      </span>
                      <span aria-hidden="true" className="font-body px-1.5 text-silver">
                        →
                      </span>
                      {/* The rejected dim lands HERE, on the one span it is about
                          — the edit that will not apply — instead of on the <li>.
                          Row-wide it multiplied into every child: the struck
                          original fell to 1.85:1 (0.6 × the removed span's own
                          0.7), and the live Keep/Revert button was dimmed like a
                          disabled control while still being the row's only
                          action. --chalk survives 60% at 5.91:1 dark / 4.95:1
                          light, which --flare and --silver do not. */}
                      <span className={isRejected ? "opacity-60" : "text-accent"}>
                        {h.added.trim() === "" ? "∅" : h.added}
                      </span>
                    </p>
                    <button
                      type="button"
                      aria-pressed={!isRejected}
                      onClick={() => {
                        // Direct compute (not the functional-update form):
                        // updateRejected must see the concrete next set to
                        // report it, and one click is one event — there is no
                        // batching window for `rejected` to be stale in.
                        const next = new Set(rejected);
                        if (next.has(h.index)) next.delete(h.index);
                        else next.add(h.index);
                        updateRejected(next);
                      }}
                      className="btn-quiet min-h-[44px] shrink-0 px-4 text-sm"
                    >
                      {isRejected ? "Keep" : "Revert"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Clarify's questions. The enhancement above is already the
            model's best effort — these are what it would ask to do better, not
            a blocker. Answering re-runs the ORIGINAL request with the answers
            attached, which is a second billed run, so the card says so rather
            than letting the button imply it's free.

            Deliberately no role="status": the result view already has exactly
            one and result-view.test.tsx queries it singular. */}
        {onAnswer && result.questions && result.questions.length > 0 && (
          <div className="flex flex-col">
            <p className="font-body mb-1 text-base font-medium text-text">
              Questions that would sharpen this
            </p>
            <ul className="flex flex-col gap-4 pt-1">
              {result.questions.map((q, i) => (
                <li key={i} className="flex flex-col gap-1">
                  <label
                    htmlFor={`clarify-answer-${i}`}
                    className="font-body text-base text-silver"
                  >
                    {q}
                  </label>
                  <input
                    id={`clarify-answer-${i}`}
                    type="text"
                    value={answers[i] ?? ""}
                    onChange={(e) =>
                      setAnswers((prev) => {
                        const next = [...prev];
                        next[i] = e.target.value;
                        return next;
                      })
                    }
                    placeholder="Your answer (optional)"
                    className="font-body min-h-[48px] w-full rounded-2xl bg-[var(--fill-quiet)] px-4 text-base text-text placeholder:text-muted focus:outline-none"
                  />
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={refinePending || answeredCount === 0}
              onClick={() => onAnswer(result.questions!, answers)}
              className="btn-quiet mt-4 flex min-h-[48px] w-full items-center justify-center px-4 text-[0.9375rem]"
            >
              {refinePending ? "Re-running…" : "Answer & re-run"}
            </button>
            <p className="font-body mt-2 text-xs text-silver">
              {answeredCount === 0
                ? "Answer at least one question to re-run."
                : "Re-runs the original prompt with your answers — a second billed run."}
            </p>
          </div>
        )}

        {/* Plain-language rationale — only when the model gave one. A
            salvaged run (recovered from a malformed envelope tail) says so
            honestly instead of rendering an empty card. */}
        <div className="flex flex-col">
          {result.rationale.trim() !== "" ? (
            <>
              <p className="font-body mb-1 text-base font-medium text-text">
                What changed
              </p>
              <p className="font-body break-words text-base text-silver">
                {result.rationale}
              </p>
            </>
          ) : result.salvaged ? (
            <p className="font-body text-base text-silver" role="status">
              The model&apos;s explanation was cut off — the prompt above is complete.
            </p>
          ) : null}
          {/* A truncated run is NOT a salvaged one and must not borrow its
              wording: salvage promises a complete prompt, truncation cannot.
              Shown independently of the rationale branch above, because a
              truncated run can still carry a rationale. */}
          {result.truncated && (
            <p className="font-body mt-1 text-sm text-amber-ink" role="status">
              The model hit its output limit — the prompt above is incomplete. It&apos;s
              kept because you were charged for it. Try a lower thinking level or a
              shorter input to get a full one.
            </p>
          )}
          <p className="font-body mt-3 flex items-center gap-1.5 text-sm tabular-nums text-silver">
            <DeveloperIcon
              developer={TARGET_DEVELOPER[effectiveTarget]}
              className="h-4 w-4 shrink-0"
            />
            {/* ONE text span beside the icon: a flex parent blockifies each
                child, so a second span here becomes its own column and the line
                wraps as two side-by-side stacks with interleaved reading order.
                All text lives in this single flex item and wraps as normal
                inline flow (the FolderMark inline-icon idiom). */}
            <span className="min-w-0">
              {/* Routing provenance: an auto-routed run says which model it
                  chose — and, when the server explains itself, why — because
                  "Auto" alone tells the user nothing about what they just paid
                  for. */}
              {result.resolvedTarget && (
                <>
                  Auto → {TARGET_LABEL[result.resolvedTarget]}
                  {result.resolvedReason && AUTO_REASON_LABEL[result.resolvedReason]
                    ? ` (${AUTO_REASON_LABEL[result.resolvedReason]})`
                    : ""}{" "}
                  ·{" "}
                </>
              )}
              {result.modelUsed}
              {/* Depth provenance, the dial's half of the same sentence: an
                  Auto dial says which level it resolved to. Looked up, so a
                  level this build has never heard of renders as nothing. */}
              {autoThinkingLabel ? ` · ${autoThinkingLabel} thinking (auto)` : ""} ·{" "}
              {result.tokenIn}→{result.tokenOut} tok · {result.usageEstimated ? "≈" : ""}$
              {result.costUsd.toFixed(4)}
            </span>
          </p>
        </div>

        {/* Assumptions — separated from the rationale (audit A4). */}
        {result.assumptions && result.assumptions.length > 0 && (
          <div className="flex flex-col">
            <p className="font-body mb-1 text-base font-medium text-text">
              Assumptions made
            </p>
            <ul className="flex flex-col gap-2">
              {result.assumptions.map((a, i) => (
                <li key={i} className="font-body break-words text-base text-silver">
                  {a}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Destination-specific changes — or the honest line for the
            shape-preserving modes, where the destination affects routing/cost
            only and nothing in the output is destination-formatted. */}
        {result.targetNotes ? (
          <div className="flex flex-col">
            <p className="font-body mb-1 text-base font-medium text-text">
              For {TARGET_LABEL[effectiveTarget]}
            </p>
            <p className="font-body text-base text-silver">{result.targetNotes}</p>
          </div>
        ) : isShapePreserving(mode) ? (
          <p className="font-body text-sm text-silver">
            {MODE_LABEL[mode]} keeps your prompt&apos;s shape —{" "}
            {TARGET_LABEL[effectiveTarget]} ran the rewrite, but no{" "}
            {TARGET_LABEL[effectiveTarget]}-specific formatting was applied.
          </p>
        ) : null}
      </div>

      {/* The four things people do next, resting on the nav. Whatever a tap here
          produces (a duplicate, a failed save) is said right above it, where
          the thumb already is. */}
      <div
        data-result-bar=""
        className="bar-ground sticky z-30 mt-auto px-3.5 pb-1 pt-2"
        style={{
          bottom: "calc(var(--bottom-nav-h) + env(safe-area-inset-bottom, 0px))",
        }}
      >
        {/* Duplicate resolution — this exact content is already saved. */}
        {duplicate && !savedId && (
          <div className="pb-3" role="status" aria-label="Duplicate detected">
            <p className="font-body text-sm text-text">
              Already in your library as{" "}
              <span className="text-chalk">&ldquo;{duplicate.title}&rdquo;</span>.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                href={`/library/${duplicate.promptId}`}
                className="btn-quiet flex min-h-[48px] items-center justify-center px-3 text-[0.9375rem]"
              >
                Open
              </Link>
              <button
                type="button"
                onClick={saveAsNewVersion}
                disabled={saving}
                className="btn-laser pill flex min-h-[48px] items-center justify-center px-3 text-[0.9375rem]"
              >
                {saving ? "Saving…" : "Save as new version"}
              </button>
            </div>
          </div>
        )}
        {saveError && (
          <p className="font-body pb-2 text-sm text-flare" role="alert">
            {saveError}
          </p>
        )}
        {refinePending && (
          <p
            className="font-body flex items-center gap-2 pb-2 text-sm text-silver"
            role="status"
          >
            <span className="spinner" aria-hidden="true" />
            Refining…
          </p>
        )}
        {queued && !savedId && (
          <p className="font-body pb-2 text-sm text-amber-ink">
            Queued — syncs when online
          </p>
        )}
        <div
          className={`grid gap-2 ${
            onRefine ? "grid-cols-[1.5fr_1fr_1fr_1fr]" : "grid-cols-[1.5fr_1fr_1fr]"
          }`}
        >
          <PressableButton
            subtle
            onClick={copyOutput}
            aria-label={copied ? "Copied" : "Copy"}
            className="btn-laser pill flex h-14 min-w-0 items-center justify-center"
          >
            {copied ? (
              <CheckMark className="h-7 w-7" />
            ) : (
              <span className="font-display pt-0.5 text-xl leading-none tracking-wider">
                COPY
              </span>
            )}
          </PressableButton>
          {savedId ? (
            <Link href={`/library/${savedId}`} className={BAR_BUTTON}>
              <CheckMark className="mr-1 h-[1.1em] w-[1.1em] shrink-0 text-accent" />
              Saved
              <span className="sr-only"> — open in library</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={save}
              disabled={saving || queued}
              aria-label={saving || queued ? undefined : "Save to library"}
              className={BAR_BUTTON}
            >
              {saving ? "Saving…" : queued ? "Queued" : "Save"}
            </button>
          )}
          {onRefine && (
            <button
              type="button"
              onClick={() => setRefineOpen(true)}
              disabled={refinePending}
              aria-haspopup="dialog"
              className={BAR_BUTTON}
            >
              Refine
            </button>
          )}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            className={BAR_BUTTON}
          >
            More
          </button>
        </div>
      </div>

      {onRefine && (
        <Sheet open={refineOpen} onClose={() => setRefineOpen(false)} title="Refine">
          <p className="font-body pb-2 text-sm text-silver">
            Runs again on this result, with {TARGET_LABEL[effectiveTarget]}.
          </p>
          <ul className="flex flex-col">
            {REFINE_CHIPS.map((chip) => (
              <li key={chip.kind}>
                <button
                  type="button"
                  disabled={refinePending}
                  onClick={() => {
                    setRefineOpen(false);
                    onRefine(chip.kind, effectiveOutput);
                  }}
                  className={SHEET_ROW}
                >
                  {chip.label}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <ul className="flex flex-col">
          {onUse && (
            <li>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onUse(effectiveOutput);
                }}
                className={SHEET_ROW}
              >
                Use as draft
              </button>
            </li>
          )}
          {result.diff && (
            <li>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setCompareOpen(true);
                }}
                className={SHEET_ROW}
              >
                Compare
              </button>
            </li>
          )}
          {/* Only where the platform actually has a share sheet. Without the gate
              this silently fell through to a clipboard write, a second button
              doing exactly what Copy does. */}
          {canShare && (
            <li>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  void share();
                }}
                className={SHEET_ROW}
              >
                Share
              </button>
            </li>
          )}
          {(Object.keys(EXPORTERS) as ExportFormat[]).map((fmt) => (
            <li key={fmt}>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  download(fmt);
                }}
                className={SHEET_ROW}
              >
                Export as {EXPORTERS[fmt].label}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>

      {result.diff && (
        <CompareSheet
          open={compareOpen}
          onClose={() => setCompareOpen(false)}
          diff={result.diff}
          refined={refined}
          hunkOf={hunkOf}
          rejected={rejected}
        />
      )}
    </section>
  );
}

/**
 * Memoized: the composer re-renders on every keystroke and every SSE flush, but
 * this view reads the SUBMITTED snapshot (input+mode+target) and stable-identity
 * callbacks, so it should reconcile only when the result itself changes
 * (PERF-003). The composer hoists onUse/onRefine/onAnswer into useCallback so
 * this memo actually holds.
 */
export const TransformationDiff = memo(TransformationDiffImpl);
