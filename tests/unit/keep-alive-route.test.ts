import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * The cron keep-alive: fails closed without CRON_SECRET, rejects a wrong or
 * missing bearer before touching Supabase, and on success makes exactly one
 * anon-key read of app_settings.
 */
const query = vi.hoisted(() => {
  const q = {
    select: vi.fn(() => q),
    eq: vi.fn(() => q),
    maybeSingle: vi.fn(
      async (): Promise<{ data: unknown; error: unknown }> => ({
        data: { id: 1 },
        error: null,
      }),
    ),
  };
  return q;
});
const client = vi.hoisted(() => ({ from: vi.fn(() => query) }));
const factory = vi.hoisted(() => ({ createClient: vi.fn(() => client) }));
vi.mock("@supabase/supabase-js", () => factory);

import { GET } from "@/app/api/cron/keep-alive/route";

const KEYS = [
  "CRON_SECRET",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;
const saved: Record<string, string | undefined> = {};

function request(authorization?: string) {
  const headers = authorization ? { authorization } : undefined;
  return new NextRequest("https://app.test/api/cron/keep-alive", { headers });
}

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  process.env.CRON_SECRET = "s3cret-value-for-tests";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  vi.clearAllMocks();
  query.maybeSingle.mockResolvedValue({ data: { id: 1 }, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("GET /api/cron/keep-alive", () => {
  it("fails closed with 503 when CRON_SECRET is unset", async () => {
    delete process.env.CRON_SECRET;
    const res = await GET(request("Bearer anything"));
    expect(res.status).toBe(503);
    expect(factory.createClient).not.toHaveBeenCalled();
  });

  it.each([
    undefined,
    "Bearer wrong",
    "s3cret-value-for-tests",
    "Bearer s3cret-value-for-test",
    "Bearer s3cret-value-for-tesz",
  ])("rejects authorization %s with 401 before any database call", async (header) => {
    const res = await GET(request(header));
    expect(res.status).toBe(401);
    expect(factory.createClient).not.toHaveBeenCalled();
  });

  it.each(["short", "contains whitespace and length"])(
    "fails closed with an invalid configured secret: %s",
    async (secret) => {
      process.env.CRON_SECRET = secret;
      const res = await GET(request(`Bearer ${secret}`));
      expect(res.status).toBe(503);
      expect(factory.createClient).not.toHaveBeenCalled();
    },
  );

  it("answers 503 when Supabase is not configured", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const res = await GET(request("Bearer s3cret-value-for-tests"));
    expect(res.status).toBe(503);
    expect(factory.createClient).not.toHaveBeenCalled();
  });

  it("reads one app_settings row with the anon key, never the service role", async () => {
    const res = await GET(request("Bearer s3cret-value-for-tests"));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });
    expect(factory.createClient).toHaveBeenCalledTimes(1);
    expect(factory.createClient).toHaveBeenCalledWith(
      "https://project.supabase.co",
      "anon-key",
      expect.anything(),
    );
    expect(client.from).toHaveBeenCalledWith("app_settings");
    expect(query.eq).toHaveBeenCalledWith("id", 1);
  });

  it.each([null, { id: 2 }])(
    "rejects an unexpected settings result: %j",
    async (data) => {
      query.maybeSingle.mockResolvedValue({ data, error: null });
      const res = await GET(request("Bearer s3cret-value-for-tests"));
      expect(res.status).toBe(502);
      await expect(res.json()).resolves.toEqual({ error: "Database read failed." });
    },
  );

  it("handles a rejected request without exposing its error", async () => {
    query.maybeSingle.mockRejectedValueOnce(new Error("private-error-detail"));
    const res = await GET(request("Bearer s3cret-value-for-tests"));
    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toEqual({ error: "Database read failed." });
    expect(console.error).toHaveBeenCalledWith("keep-alive: database request failed");
  });

  it("reports a failed read as 502", async () => {
    query.maybeSingle.mockResolvedValue({ data: null, error: { message: "boom" } });
    const res = await GET(request("Bearer s3cret-value-for-tests"));
    expect(res.status).toBe(502);
  });
});
