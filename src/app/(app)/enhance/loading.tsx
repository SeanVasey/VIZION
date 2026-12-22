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
      {/* Same order and heights as EnhanceComposer, so nothing jumps when the
          real one paints (audit VAR-09: this had drifted once before). */}
      <div
        className="mx-auto flex max-w-screen-sm flex-col gap-3 px-4 py-3"
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Loading the composer…</span>
        {/* Prompt card: the field, then the ways in. */}
        <div className="glass-solid flex flex-col rounded-2xl">
          <div className="min-h-[120px] px-4 py-4">
            <Skeleton className="h-4 w-3/5 rounded" />
          </div>
          <div className="flex gap-2 px-3 pb-3 pt-1">
            <Skeleton className="h-11 w-28 rounded-full" />
            <Skeleton className="h-11 w-24 rounded-full" />
          </div>
        </div>
        {/* Mode rig plus its helper line. Geometry matches the real ModeRig
            (DSN-008): gap-0 and the live mode count. */}
        <div className="flex flex-col gap-2">
          <div
            style={{ gridTemplateColumns: `repeat(${MODES.length}, minmax(0, 1fr))` }}
            className="glass grid gap-0 rounded-2xl p-1"
          >
            {MODES.map((m) => (
              <Skeleton key={m.id} className="min-h-[56px] rounded-xl" />
            ))}
          </div>
          <Skeleton className="mx-auto h-4 w-3/5 rounded" />
        </div>
        {/* Model and thinking. */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Skeleton className="h-11 rounded-full" />
          <Skeleton className="h-11 w-36 rounded-full" />
        </div>
        {/* ENHANCE. */}
        <Skeleton className="my-2 h-[52px] rounded-full" />
      </div>
    </>
  );
}
