import { ScreenHeader } from "@/components/ScreenHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { MODES } from "@/lib/constants";

/**
 * Route-level loading boundary for Enhance.
 *
 * The page itself does no data fetching, but it is still a dynamic route (the
 * app layout reads cookies) and the composer is the heaviest client bundle in
 * the app — so between tapping the tab and seeing anything there is a real RSC
 * round trip plus a chunk fetch. This is also what automatic `<Link>` prefetch
 * warms: a dynamic route is prefetched only as far as its nearest loading
 * boundary, so without this file there is nothing to prefetch and the tab
 * cannot respond instantly however good the press feedback is.
 */
export default function EnhanceLoading() {
  return (
    <>
      <ScreenHeader brand />
      {/* The composer's own geometry, so nothing jumps when the real one paints
          (audit VAR-09: this had drifted once before). The name is a blank of
          the right height rather than a guess at which mode is stored. */}
      <div className="stage flex flex-col" role="status" aria-live="polite">
        <span className="sr-only">Loading the composer…</span>
        <div className="laser-panel laser-drop" aria-hidden="true">
          <div className="mx-auto max-w-screen-sm px-5 pb-2 pt-2.5">
            <p className="display-xl invisible">M</p>
            <p className="font-body invisible mt-1.5 text-[0.9375rem] leading-snug min-[390px]:text-base">
              M
            </p>
            <div className="mt-2.5 flex justify-between">
              {MODES.map((m) => (
                <span
                  key={m.id}
                  className="h-11 w-11 rounded-full bg-[color-mix(in_srgb,currentColor_9%,transparent)] min-[360px]:h-12 min-[360px]:w-12"
                />
              ))}
            </div>
            <div className="mt-1 h-[46px]" />
          </div>
        </div>
        <div
          className="mx-auto flex w-full max-w-screen-sm flex-1 flex-col"
          aria-hidden="true"
        >
          <div className="flex-1 px-5 pt-5">
            <Skeleton className="h-5 w-3/5 rounded" />
          </div>
          <div className="px-3.5 pb-1 pt-1">
            <Skeleton className="h-14 rounded-full" />
          </div>
        </div>
      </div>
    </>
  );
}
