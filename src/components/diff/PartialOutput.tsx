"use client";

import { useCopy } from "@/components/ui/use-copy";
import { CheckMark } from "@/components/ui/glyphs";

/**
 * Card for output that streamed in before a run failed — a run that dies at
 * 90% must not erase copyable work. Rendered beneath the error line (the
 * hook retains `stream.partialOutput` on error). Copy and Use-as-draft make
 * the surviving text actionable instead of a dead end.
 */
export function PartialOutput({
  text,
  onUse,
}: {
  text: string;
  onUse?: (text: string) => void;
}) {
  const { copied, copy } = useCopy();

  return (
    <div className="flex flex-col gap-2">
      <p className="font-body text-base font-medium text-text">Partial output</p>
      <p className="font-body whitespace-pre-wrap break-words text-base text-chalk">
        {text}
      </p>
      <div className={`mt-1 grid gap-2 ${onUse ? "grid-cols-2" : "grid-cols-1"}`}>
        <button
          type="button"
          onClick={() => void copy(text)}
          className="btn-quiet flex min-h-[48px] items-center justify-center whitespace-nowrap px-2 text-[0.9375rem]"
        >
          {copied ? (
            <span className="inline-flex items-center gap-1">
              Copied
              <CheckMark />
            </span>
          ) : (
            "Copy"
          )}
        </button>
        {onUse && (
          <button
            type="button"
            onClick={() => onUse(text)}
            className="btn-quiet flex min-h-[48px] items-center justify-center whitespace-nowrap px-2 text-[0.9375rem]"
          >
            Use as draft
          </button>
        )}
      </div>
    </div>
  );
}
