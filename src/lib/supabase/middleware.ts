import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";

/** Routes reachable without a session (the auth gate + its callbacks). */
const PUBLIC_PREFIXES = ["/sign-in", "/auth", "/offline"];

/**
 * Routes that authenticate themselves instead of using a session. The cron
 * keep-alive checks Vercel's `Authorization: Bearer <CRON_SECRET>` header and
 * fails closed without it (src/app/api/cron/keep-alive/route.ts).
 */
const SELF_AUTHENTICATED_PREFIXES = ["/api/cron"];

function matchesPrefix(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function isPublic(pathname: string): boolean {
  return matchesPrefix(pathname, PUBLIC_PREFIXES);
}

/**
 * Refresh the Supabase session on every request and gate protected routes.
 * Must run in middleware so the refreshed auth cookies are written to the
 * response (FINAL_PLAN D7 — JWT ≤7d + rotation).
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { pathname } = request.nextUrl;

  // Self-authenticated routes skip the session gate entirely: there is no
  // user session to refresh, and the route enforces its own secret.
  if (matchesPrefix(pathname, SELF_AUTHENTICATED_PREFIXES)) {
    return response;
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    if (!isPublic(pathname)) {
      const url = request.nextUrl.clone();
      url.pathname = "/sign-in";
      return NextResponse.redirect(url);
    }

    return response;
  }

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // IMPORTANT: getUser() revalidates the token with Supabase Auth; do not gate
  // on getSession() (which trusts the unverified cookie).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Unauthenticated API calls get a 401 JSON, not an HTML redirect.
  if (!user && pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  // Unauthenticated → bounce everything except public routes to the gate.
  if (!user && !isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    return NextResponse.redirect(url);
  }

  // Authenticated user on the gate → send them into the studio.
  if (user && pathname === "/sign-in") {
    const url = request.nextUrl.clone();
    url.pathname = "/enhance";
    return NextResponse.redirect(url);
  }

  return response;
}
