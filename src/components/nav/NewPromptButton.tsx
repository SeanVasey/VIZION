"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { usePressable } from "@/components/ui/use-pressable";
import { useUIStore } from "@/stores/ui";
import { saveDraftAction } from "@/lib/drafts/actions";

/**
 * "New prompt" — the round button in the green bar on Library and Settings. It
 * takes the user back to an empty composer. Enhance has its own way to start
 * over, so it does not carry this one.
 *
 * It sits in the sticky bar, not over the content: as a floating button it
 * covered model names on Library and "Save changes" on Settings.
 *
 * WHY IT ASKS. The composer draft persists, so "start a new prompt" is
 * destructive whenever there is text in it. The button offers the choice the
 * situation actually poses: keep this work in the account, or throw it away.
 * With an empty composer there is nothing to lose, so it goes straight there.
 *
 * The local draft is cleared ONLY after a save reports ok. A failed save that
 * still cleared would destroy the work the user just asked to keep;
 * `unavailable` (drafts migration pending) is exactly that kind of failure.
 */
export function NewPromptButton() {
  const router = useRouter();
  const { toast } = useToast();
  const { pressed, handlers } = usePressable();

  const editorDraft = useUIStore((s) => s.editorDraft);
  const setEditorDraft = useUIStore((s) => s.setEditorDraft);
  const targetModel = useUIStore((s) => s.targetModel);
  const activeMode = useUIStore((s) => s.activeMode);
  const thinkingLevel = useUIStore((s) => s.thinkingLevel);

  const [askOpen, setAskOpen] = useState(false);
  const [pending, startAction] = useTransition();

  const hasDraft = editorDraft.trim() !== "";

  function start() {
    if (hasDraft) {
      setAskOpen(true);
      return;
    }
    router.push("/enhance");
  }

  function saveThenStart() {
    startAction(async () => {
      const res = await saveDraftAction({
        body: editorDraft,
        target: targetModel,
        mode: activeMode,
        thinkingLevel,
      });
      if (!res.ok) {
        // Keep the draft and keep the sheet open — the user asked to preserve
        // this, and clearing it now would destroy exactly what they saved for.
        toast({
          text: res.unavailable
            ? "Drafts aren't set up on the server yet — your draft is untouched."
            : (res.error ?? "Couldn't save that draft."),
          tone: "error",
        });
        return;
      }
      setEditorDraft("");
      setAskOpen(false);
      toast({ text: "Draft saved to your library" });
      router.push("/enhance");
    });
  }

  function discardThenStart() {
    startAction(async () => {
      const discarded = editorDraft;
      setEditorDraft("");
      setAskOpen(false);
      // Undoable: discarding typed work on a one-tap path deserves a way back,
      // and unlike the save path there is no server copy to fall back on.
      toast({
        text: "Draft discarded",
        action: { label: "Undo", onAction: () => setEditorDraft(discarded) },
      });
      router.push("/enhance");
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        aria-label="New prompt"
        data-pressed={pressed || undefined}
        {...handlers}
        className="pressable btn-laser flex h-11 w-11 items-center justify-center rounded-full"
      >
        {/* Plus on a 24px grid, 1.5px stroke, rounded caps (style-guide §1.4). */}
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-6 w-6">
          <path
            d="M12 5v14M5 12h14"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </button>

      <Sheet
        open={askOpen}
        onClose={() => setAskOpen(false)}
        title="Save this draft?"
        footer={
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={saveThenStart}
              disabled={pending}
              className="btn-laser flex min-h-[44px] w-full items-center justify-center px-5 text-sm"
            >
              {pending ? "Saving…" : "Save draft"}
            </button>
            <button
              type="button"
              onClick={discardThenStart}
              disabled={pending}
              className="btn-destructive flex min-h-[44px] w-full items-center justify-center px-5 text-sm disabled:opacity-50"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => setAskOpen(false)}
              disabled={pending}
              className="tap-44 font-body w-full text-sm text-silver transition-colors hover:text-chalk disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        }
      >
        <p className="font-body text-sm text-muted">
          Your composer has a prompt in progress. Save it to your library to come back to
          it, or discard it and start fresh.
        </p>
      </Sheet>
    </>
  );
}
