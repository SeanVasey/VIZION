import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type Packages = Record<string, { name?: string; version?: string }>;

// GHSA-37g9-w4hg-h9qr was fixed in 8.23.0. GHSA-rx28-c24h-x234 and
// GHSA-w7p6-25gg-jppr require 8.23.2 even when the audit feed lags.
function patched(version?: string) {
  const match = /^8\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version ?? "");
  if (!match) return false;
  const minor = Number(match[1]);
  return minor > 23 || (minor === 23 && Number(match[2]) >= 2);
}

function unsafeCopies(packages: Packages) {
  const copies = Object.entries(packages).filter(
    ([path, pkg]) => /(?:^|\/)node_modules\/ws$/.test(path) || pkg.name === "ws",
  );
  if (!copies.length) throw new Error("Missing ws inventory");
  return copies.filter(([, pkg]) => !patched(pkg.version)).map(([path]) => path);
}

describe("ws security floor", () => {
  it("checks every locked copy, including nested dependencies", () => {
    const lock = JSON.parse(readFileSync(resolve("package-lock.json"), "utf8"));
    expect(unsafeCopies(lock.packages)).toEqual([]);
  });

  it.each(["8.21.0", "8.22.2", "8.23.0", "8.23.1", "8.23.2-rc.1"])(
    "detects a nested %s behind a patched root",
    (version) => {
      const nested = "node_modules/jsdom/node_modules/ws";
      expect(
        unsafeCopies({
          "node_modules/ws": { version: "8.23.2" },
          [nested]: { version },
        }),
      ).toEqual([nested]);
    },
  );

  it("requires inventory and accepts later stable releases within 8.x", () => {
    expect(() => unsafeCopies({})).toThrow("Missing ws inventory");
    expect(patched("8.23.2")).toBe(true);
    expect(patched("8.24.0")).toBe(true);
  });

  it.each(["jsdom", "openai"])("loads patched ws from %s in the full install", (name) => {
    const root = createRequire(resolve("package.json"));
    const consumer = createRequire(root.resolve(name));
    expect(patched(consumer("ws/package.json").version)).toBe(true);
    expect(typeof consumer("ws")).toBe("function");
  });
});
