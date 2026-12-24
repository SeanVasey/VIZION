import { beforeEach, describe, expect, it, vi } from "vitest";
import { contentHash } from "@/lib/library/hash";

/** A save must record the model that wrote the prompt, even after that model has
 *  left the roster: the hash and the row both carry the label. */
const rpc = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/security/action-limit", () => ({
  RATE_LIMITED_MESSAGE: "slow down",
  writeLimited: () => false,
}));
vi.mock("@/lib/supabase/server", () => {
  const query = {
    select: () => query,
    eq: () => query,
    is: () => query,
    limit: () => query,
    maybeSingle: async () => ({ data: null }),
  };
  return {
    createClient: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
      from: () => query,
      rpc,
    }),
  };
});

import { savePromptAction } from "@/lib/library/actions";

type SaveInput = Parameters<typeof savePromptAction>[0];
const save = (target: string) =>
  savePromptAction({
    input: "in",
    output: "out",
    mode: "clarify",
    target: target as SaveInput["target"],
    modelUsed: "m",
    tokenIn: 1,
    tokenOut: 1,
  });

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: "p1", error: null });
});

describe("savePromptAction — which model a save is filed under", () => {
  it.each([
    ["opus_5_6", "opus_5_6"],
    ["glm_5_3", "glm_5_3"], // retired: GLM-5.3 wrote it, so GLM-5.3 it stays
    ["opus_5", "opus_5_5"], // renamed: the label its other rows carry
  ])("files %s under %s", async (sent, stored) => {
    expect(await save(sent)).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenCalledWith(
      "library_save_prompt",
      expect.objectContaining({
        p_target: stored,
        p_content_hash: contentHash("in", "out", "clarify", stored),
      }),
    );
  });

  it("rejects what was never a model", async () => {
    expect((await save("bogus")).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});
