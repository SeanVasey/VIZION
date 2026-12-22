import type { ReactNode } from "react";
import { PressableLink } from "@/components/ui/PressableLink";
import { Wordmark } from "@/components/Wordmark";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle } from "@/components/ThemeToggle";

/**
 * The green top of every signed-in screen (ADR-0021).
 *
 * The logo row is sticky and carries the safe-area inset. Below it, on the
 * same panel, sits the screen's name at full size; Enhance passes `brand` and
 * draws its own panel there instead, because its name is the mode you picked.
 * `backHref` is for sub-level screens: in an installed PWA there is no browser
 * chrome, so they carry their own way back, and keep to the one row.
 */
export function ScreenHeader({
  title,
  brand = false,
  backHref,
  action,
}: {
  title?: string;
  brand?: boolean;
  backHref?: string;
  action?: ReactNode;
}) {
  return (
    <>
      {/* data-chrome-bar: the contract ui/HoldSlider reads to know where the
          app's fixed chrome actually is. Measured, never assumed — this bar's
          height includes env(safe-area-inset-top), which no constant can
          predict and no desktop engine can emulate (Codex review, PR #110). */}
      <header data-chrome-bar="" className="laser-bar sticky top-0 z-40">
        <div className="laser-panel">
          <div className="mx-auto flex h-[var(--bar-h)] max-w-screen-sm items-center justify-between gap-3 pl-5 pr-3">
            {backHref ? (
              <div className="flex min-w-0 items-center gap-1">
                <PressableLink
                  href={backHref}
                  aria-label="Back"
                  className="-ml-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text"
                >
                  {/* 1.5px-stroke, rounded-join chevron (style-guide §1.4). */}
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                    className="h-6 w-6"
                  >
                    <path
                      d="M14.5 6L9 12l5.5 6"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </PressableLink>
                <h1 className="truncate pt-0.5 font-display text-2xl uppercase tracking-wide text-text">
                  {title}
                </h1>
              </div>
            ) : (
              <Lockup heading={brand} />
            )}
            <div className="flex shrink-0 items-center gap-2">
              {action}
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>
      {title && !backHref && (
        <div className="laser-panel laser-drop">
          <div className="mx-auto max-w-screen-sm px-5 pb-5 pt-2.5">
            <h1 className="display-xl uppercase text-text">{title}</h1>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * The mark and the word. The mark is the bare glyph in `currentColor`, so it
 * and the word are always the same ink.
 *
 * THE −0.046em LIFT. `items-center` centres the word's LINE BOX, and the eye
 * reads the CAP BAND, which for Bebas Neue sits higher, so the mark hung low.
 * The two engines pick different ascent/descent metrics for this face; their
 * individual optima are 0.058em and 0.035em and this is the midpoint. In `em`
 * against the row's `text-2xl`, so it survives a change of size.
 * tests/e2e/authed.spec.ts measures the balance and fails past ±1.25px.
 */
function Lockup({ heading }: { heading: boolean }) {
  const word = <Wordmark className="text-2xl" />;
  return (
    <div data-lockup="" className="flex items-center gap-2 text-2xl">
      <BrandMark className="h-auto w-8 shrink-0 -translate-y-[0.046em] text-accent" />
      {/* On Enhance the wordmark IS the screen's heading, so the outline never
          starts at an h2. Elsewhere the screen's own name is. */}
      {heading ? (
        <h1 className="m-0 leading-none">{word}</h1>
      ) : (
        <span className="leading-none">{word}</span>
      )}
    </div>
  );
}
