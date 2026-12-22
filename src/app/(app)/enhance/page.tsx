import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ScreenHeader";
import { EnhanceComposer } from "@/components/editor/EnhanceComposer";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = { title: "Enhance" };

/**
 * Enhance screen. The header is the logo row; the composer continues the green
 * panel beneath it, because what the panel shows is the composer's own state.
 */
export default function EnhancePage() {
  return (
    <>
      <ScreenHeader brand />
      {/* Orientation for screen readers. Per-mode detail lives beside the mode
          selector. */}
      <p className="sr-only">
        Paste a prompt and VIZION rewrites it for your target model — the six modes below
        each transform it a different way.
      </p>
      <EnhanceComposer />
      <Footer inset />
    </>
  );
}
