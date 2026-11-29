import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Scheduled database keep-alive, called by the Vercel Cron Job in `vercel.json`.
 *
 * Why it exists: the hosted Supabase project is on the Free plan, which
 * pauses a project after about a week without enough user database activity
 * (supabase.com/docs/guides/platform/free-project-pausing). VIZION has few
 * users, so a quiet week is enough to take sign-in and the library offline.
 * Three small reads daily mitigate inactivity; the provider sets the threshold.
 *
 * Shape of the request it makes: the same one-row `app_settings` read the app
 * already runs on every request, through the PUBLIC anon key. `app_settings`
 * SELECT is granted to anon (20260801180000_app_settings_owner.sql), so this
 * needs no session and never touches the service-role key (admin.ts keeps
 * its single consumer).
 *
 * Auth: the session gate in middleware skips exactly `/api/cron/keep-alive`
 * (no other cron path, no child path), so this route authenticates itself.
 * Vercel sends `Authorization: Bearer <CRON_SECRET>` on cron invocations when
 * CRON_SECRET is set in the project env. Missing, or not at least 16 visible
 * ASCII characters, the route fails closed with 503 before any database
 * client exists; a wrong or missing bearer gets 401.
 *
 * Success means the expected row came back (`id = 1`, seeded by the
 * app_settings migration). An SDK error, an empty result or a thrown request
 * is 502, logged without the database's error text.
 */
export const dynamic = "force-dynamic";

function bearerMatches(header: string | null, secret: string): boolean {
  if (!header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !/^[\x21-\x7e]{16,}$/.test(secret)) {
    return NextResponse.json({ error: "Keep-alive is not configured." }, { status: 503 });
  }
  if (!bearerMatches(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  try {
    const supabase = createClient<Database>(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase
      .from("app_settings")
      .select("id")
      .eq("id", 1)
      .maybeSingle();

    if (error || data?.id !== 1) {
      console.error("keep-alive: database read did not return the expected row");
      return NextResponse.json({ error: "Database read failed." }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    console.error("keep-alive: database request failed");
    return NextResponse.json({ error: "Database read failed." }, { status: 502 });
  }
}
