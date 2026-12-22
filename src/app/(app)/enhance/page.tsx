import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EnhanceComposer } from "@/components/editor/EnhanceComposer";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = { title: "Enhance" };

/**
 * Enhance screen — the composer (prompt · modes · model and thinking ·
 * ENHANCE · result). Media attachment lives INSIDE the composer's tray (2026-07 UX
 * audit) — the old below-the-fold media studio is gone.
 */
export default function EnhancePage() {
  return (
    <>
      <ScreenHeader brand />
      <div className="mx-auto flex max-w-screen-sm flex-col gap-6 px-4 py-3">
        {/* Orientation for screen readers. Per-mode detail lives in the
            ModeRig helper below the rig. */}
        <p className="sr-only">
          Paste a prompt and VIZION rewrites it for your target model — the six modes
          below each transform it a different way.
        </p>
        <EnhanceComposer />
        <Footer inset />
      </div>
    </>
  );
}
