import { ScreenHeader } from "@/components/ScreenHeader";
import { NewPromptButton } from "@/components/nav/NewPromptButton";
import { Skeleton } from "@/components/ui/Skeleton";

/**
 * Route-level loading boundary for Settings — see the Library one for why
 * these exist. Settings blocks on `auth.getUser()` plus a profile row, which
 * is two round trips before anything at all can paint.
 */
export default function SettingsLoading() {
  return (
    <>
      <ScreenHeader title="Settings" action={<NewPromptButton />} />
      <div
        className="mx-auto flex max-w-screen-sm flex-col gap-8 px-4 py-5"
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Loading your settings…</span>
        {/* Identity row: avatar, then the name with the handle under it. */}
        <div className="flex items-center gap-4">
          <Skeleton className="h-20 w-20 rounded-full" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-40 rounded" />
            <Skeleton className="h-3 w-24 rounded" />
          </div>
        </div>
        {/* Sections: a label above each card, first card with two labeled
            fields (Identity), the rest as row cards. */}
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-24 rounded" />
          <div className="glass rounded-3xl p-5">
            <Skeleton className="h-3 w-1/4 rounded" />
            <Skeleton className="mt-2 h-12 w-full rounded-2xl" />
            <Skeleton className="mt-4 h-3 w-1/3 rounded" />
            <Skeleton className="mt-2 h-12 w-full rounded-2xl" />
          </div>
        </div>
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-5 w-28 rounded" />
            <div className="glass rounded-3xl p-5">
              <Skeleton className="h-4 w-2/5 rounded" />
              <Skeleton className="mt-4 h-4 w-3/5 rounded" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
