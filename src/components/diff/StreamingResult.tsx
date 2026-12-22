"use client";

import { useEffect, useRef } from "react";
import { StreamProgress } from "@/components/feedback/StreamProgress";
import { resultTextClass } from "@/components/diff/result-text";

/**
 * The run in flight, on the same bare page and in the same type the finished
 * result will use, so the swap to TransformationDiff never reflows the text.
 * What is only true while streaming (the sweep, the tail fade, the caret)
 * simply vanishes on handoff.
 */
export function StreamingResult({
  step,
  partialOutput,
  tokenIn,
  tokenOut,
  costUsd,
  mono = false,
}: {
  step: string;
  partialOutput: string;
  tokenIn: number;
  tokenOut: number;
  costUsd: number;
  /** Structured output (Reformat) reads in the code face. */
  mono?: boolean;
}) {
  // Newly-arrived text fades in: everything before the previous rAF flush is
  // "settled" plain text; the newest slice renders in a keyed .stream-tail
  // span whose remount restarts the fade. Math.min (never a render-time ref
  // write) resets cleanly when a new run empties the string; the effect
  // records the settled length AFTER paint, so the batch that just arrived is
  // the one that animates.
  const settledRef = useRef(0);
  const settledLen = Math.min(settledRef.current, partialOutput.length);
  useEffect(() => {
    settledRef.current = partialOutput.length;
  }, [partialOutput]);
  const settled = partialOutput.slice(0, settledLen);
  const tail = partialOutput.slice(settledLen);

  const showUsage = tokenIn > 0 || tokenOut > 0;

  return (
    <section aria-label="Enhancement in progress" className="flex flex-col gap-5">
      {/* The sweep and the aria-live step line. The usage ticker shares its row,
          outside the live region, so per-token updates never flood a reader. */}
      <div className="relative">
        <StreamProgress step={step} />
        {/* The visible cluster (⌁ 5→9 tok) is decorative for AT — hiding only
            the arrow left "5 9 tok", two counts with no relationship — and an
            sr-only phrase carries in/out instead (PRI-013). */}
        {showUsage && (
          <p className="font-body absolute bottom-0 right-0 text-xs tabular-nums text-silver">
            <span className="sr-only">
              {tokenIn} tokens in, {tokenOut} out
            </span>
            <span aria-hidden="true">
              ⌁ {tokenIn}→{tokenOut} tok
            </span>
            {costUsd > 0 && ` · $${costUsd.toFixed(4)}`}
          </p>
        )}
      </div>
      {partialOutput ? (
        /* The tail span is an INLINE box (opacity-only fade — transforms don't
           apply to inline boxes, and inline-block would break pre-wrap line
           wrapping), so whitespace holds across the settled/tail boundary. */
        <p className={`${resultTextClass(mono)} text-chalk`}>
          {settled}
          <span key={settledLen} className="stream-tail">
            {tail}
          </span>
          <span className="stream-caret" aria-hidden="true" />
        </p>
      ) : (
        /* Waiting for the first token — pending is stated by the step live
           region above; these lines are pure decoration. */
        <div className="flex flex-col gap-3" aria-hidden="true">
          <span className="skeleton h-5 w-11/12 rounded" />
          <span className="skeleton h-5 w-4/5 rounded" />
          <span className="skeleton h-5 w-3/5 rounded" />
        </div>
      )}
    </section>
  );
}
