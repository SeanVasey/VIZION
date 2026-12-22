import { test, expect } from "@playwright/test";
import sharp from "sharp";
import { signIn, expectNoUnhandledStubRoutes } from "./support/auth";

/**
 * The app behind the auth gate.
 *
 * Everything here was previously unreachable from e2e: middleware bounces an
 * unauthenticated request to `/sign-in`, so the whole product — nav, library,
 * settings, every `loading.tsx` — had no end-to-end coverage, and specs that
 * wanted it synthesised markup and asserted against the stylesheet instead.
 * These drive the real thing. See `support/supabase-stub.mjs`.
 */
test.describe("authenticated app", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("lands on Enhance with the primary nav", async ({ page }) => {
    await expect(page).toHaveURL(/\/enhance$/);
    const nav = page.getByRole("navigation", { name: "Primary" });
    await expect(nav.getByRole("link", { name: "Enhance" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(nav.getByRole("link", { name: "Library" })).toHaveCount(1);
    await expect(nav.getByRole("link", { name: "Settings" })).toHaveCount(1);
  });

  test("the brand mark is optically centred on the wordmark", async ({ page }) => {
    // `align-items: center` centres the h1's LINE BOX, whose centre sits at
    // `baseline − (ascent − descent) / 2` — not at the CAP BAND centre the eye
    // actually reads the word as. For Bebas Neue those disagree, and the mark
    // hung low: 0.99px of clearance above the cap line against 2.98px below the
    // baseline (Chromium; 0.38 / 3.79 in WebKit). ScreenHeader's −0.046em lift
    // closes that, and this is the measurement that keeps it closed.
    //
    // PIXELS, not font metrics. The two engines' canvas `actualBoundingBox`
    // values for this face disagree by 12%, and the layout ascent/descent they
    // use is not the pair canvas reports — deriving the baseline arithmetically
    // gave an answer 1.3px away from where the glyphs actually landed. What is
    // on screen is the only thing that settles it.
    //
    // Tolerance: a revert measures 1.99px (Chromium) / 3.41px (WebKit) of
    // imbalance and the fix measures 0.76 / 0.66, so ±1.25px separates them with
    // room for the ±1 image-row quantisation at dpr 2.6–3 (~0.35px a side).
    // Settle the streamed handover first. `/enhance/loading.tsx` renders the
    // same branded header as the page, and under a loaded suite both were
    // briefly in the DOM — two identical lockups, which is a strict-mode
    // violation rather than a real failure. Waiting for the count to fall back
    // to one is the wait; the h1 is then read off the ROW, not the document, so
    // mark and word can never be sampled from different headers.
    const mark = page.locator('header svg[viewBox="0 0 1024 892.8"]');
    await expect(mark).toHaveCount(1);
    const row = mark.locator("xpath=..");
    const heading = row.locator("h1");
    await expect(mark).toBeVisible();

    // Flatten the chrome to pure black-on-white so a luminance threshold is
    // unambiguous. Colour only — nothing here moves a box.
    await page.addStyleTag({
      content: `header, header * { background: #000 !important; color: #fff !important; }`,
    });

    const [rowBox, markBox, headingBox] = await Promise.all([
      row.boundingBox(),
      mark.boundingBox(),
      heading.boundingBox(),
    ]);
    const shot = await row.screenshot();
    const { data, info } = await sharp(shot)
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Derive the capture scale rather than assuming devicePixelRatio.
    const scale = info.width / rowBox!.width;

    /** [top, bottom] of the inked rows in a CSS-px column slice, in CSS px. */
    const inkBand = (fromX: number, toX: number): [number, number] => {
      const x0 = Math.max(0, Math.round((fromX - rowBox!.x) * scale));
      const x1 = Math.min(info.width, Math.round((toX - rowBox!.x) * scale));
      let top = -1;
      let bottom = -1;
      for (let y = 0; y < info.height; y++) {
        let lit = 0;
        for (let x = x0; x < x1; x++) if (data[y * info.width + x]! > 127) lit++;
        if (lit > 0) {
          if (top < 0) top = y;
          bottom = y;
        }
      }
      expect(top, "no ink found in the slice").toBeGreaterThanOrEqual(0);
      return [top / scale, (bottom + 1) / scale];
    };

    const [markTop, markBottom] = inkBand(markBox!.x, markBox!.x + markBox!.width);
    const [wordTop, wordBottom] = inkBand(
      headingBox!.x,
      headingBox!.x + headingBox!.width,
    );

    // The mark is taller than the caps by design, so it clears the word both
    // ways; what must not happen is clearing one way much more than the other.
    const above = wordTop - markTop;
    const below = markBottom - wordBottom;
    expect(above, "the mark should overhang the cap line").toBeGreaterThan(0);
    expect(below, "the mark should overhang the baseline").toBeGreaterThan(0);
    expect(
      Math.abs(above - below),
      `mark overhangs the word by ${above.toFixed(2)}px above and ${below.toFixed(2)}px below`,
    ).toBeLessThanOrEqual(1.25);
  });

  test("a real nav tab acknowledges a press", async ({ page }) => {
    // The reason this file exists. The press affordance previously could only
    // be checked against a hand-written `<a class="pressable nav-tab">` probe,
    // because the bar is behind auth — and that probe drifted from the real
    // component while every test stayed green (the nav shipped with no scale
    // at all). This asserts the shipped element.
    const library = page.getByRole("navigation").getByRole("link", { name: "Library" });
    const box = (await library.boundingBox())!;

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(library).toHaveAttribute("data-pressed", "true");
    const pressed = await library.evaluate((el) => getComputedStyle(el).transform);
    await page.mouse.up();

    expect(pressed).not.toBe("none");
    // scale(0.9) — the matrix's first component.
    expect(Number(pressed.match(/matrix\(([-\d.]+)/)![1])).toBeCloseTo(0.9, 2);

    // And it releases (after the 130ms minimum hold).
    await expect(library).not.toHaveAttribute("data-pressed", "true", {
      timeout: 2000,
    });
  });

  test("navigates between tabs and moves aria-current", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Primary" });

    await nav.getByRole("link", { name: "Library" }).click();
    await page.waitForURL(/\/library/);
    await expect(nav.getByRole("link", { name: "Library" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(nav.getByRole("link", { name: "Enhance" })).not.toHaveAttribute(
      "aria-current",
      "page",
    );

    await nav.getByRole("link", { name: "Settings" }).click();
    await page.waitForURL(/\/profile/);
    await expect(nav.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("renders the library from the server, with content-visibility rows", async ({
    page,
  }) => {
    await page.getByRole("navigation").getByRole("link", { name: "Library" }).click();
    await page.waitForURL(/\/library/);

    // Scoped to the list rows, not the page: the titles also appear in the
    // activity feed and in the swipe actions' screen-reader labels.
    const rows = page.locator("li.scroll-row");
    await expect(rows).toHaveCount(3);
    // Ordering is the server's `updated_at desc`, not insertion order — the
    // fixture gives each row a distinct timestamp so this means something.
    await expect(rows.nth(0)).toContainText("E2E prompt 1");
    await expect(rows.nth(1)).toContainText("E2E prompt 2");
    await expect(rows.nth(2)).toContainText("E2E prompt 3");

    // `.scroll-row` is what stops scroll cost scaling with library size. Only a
    // real engine can say whether the declaration actually applies.
    expect(
      await rows.first().evaluate((el) => getComputedStyle(el).contentVisibility),
    ).toBe("auto");

    await expectNoUnhandledStubRoutes();
  });

  test("glass cards hold their appearance while an authed page is scrolling", async ({
    page,
  }) => {
    // The reported defect (2026-08): every library/settings panel visibly
    // shifted grey the moment a flick started, because a scroll gate restyled
    // `.glass`. There is no gate now; a real library card must compute the SAME
    // fill and blur mid-scroll as at rest.
    await page.getByRole("navigation").getByRole("link", { name: "Library" }).click();
    await page.waitForURL(/\/library/);

    const card = page.locator("li.scroll-row a.glass").first();
    const atRest = await card.evaluate((el) => {
      const s = getComputedStyle(el);
      return { blur: s.backdropFilter, fill: s.backgroundColor };
    });
    expect(atRest.blur).toBe("none");
    // Opaque, so nothing reads through a card: a translucent fill computes with
    // an alpha (`rgba(…, 0.72)` or `/ 0.72`), a solid one without.
    expect(atRest.fill).not.toMatch(/rgba|\/|transparent/);

    await page.evaluate(() => window.dispatchEvent(new Event("scroll")));
    expect(
      await card.evaluate((el) => {
        const s = getComputedStyle(el);
        return { blur: s.backdropFilter, fill: s.backgroundColor };
      }),
    ).toEqual(atRest);
  });

  test("reserves nav clearance so content is never trapped under the bar", async ({
    page,
  }) => {
    // `--bottom-nav-h` is the single source of truth for both the bar's height
    // and the scroll region's reservation; the two drifting apart is what
    // strands content under the nav.
    const reserved = await page.evaluate(() => {
      const main = document.querySelector("main")!;
      return parseFloat(getComputedStyle(main).paddingBottom);
    });
    const navHeight = (await page
      .getByRole("navigation", { name: "Primary" })
      .boundingBox())!.height;
    expect(reserved).toBeGreaterThanOrEqual(navHeight);
  });

  test("nothing on Enhance animates at rest except the dial's one-time hint", async ({
    page,
  }) => {
    // The quiet look (ADR-0019), asked of a real engine: an endless animation
    // anywhere on the page is either ornament coming back or a hint that never
    // retires. The dial's ring is the one allowed, and it stops once the
    // control has been used.
    const endless = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations === Infinity)
          .map((a) => (a.effect as KeyframeEffect).target?.className ?? ""),
      );
    await expect(page.locator("[data-hold-hint]")).toBeVisible();
    for (const cls of await endless()) expect(cls).toContain("hold-hint-pulse");

    await page.getByRole("button", { name: "Got it" }).click();
    await expect.poll(endless).toEqual([]);
  });

  test("the whole composer fits one phone screen, in every mode", async ({ page }) => {
    // Kept from ADR-0019. 393×660 is an iPhone's Safari tab with both bars
    // showing, the tightest common case; installed, the screen is taller. Every
    // control is hit-tested, not just measured: ENHANCE is sticky, so a
    // composer one row too tall still LOOKS complete while the button sits on
    // top of the model picker.
    await page.setViewportSize({ width: 393, height: 660 });
    // Not a trial click: when its first hit test lands mid-relayout, Playwright
    // scrolls the page and tries again, which is the very thing being ruled out.
    const reachable = async (controls: import("@playwright/test").Locator[]) => {
      for (const control of controls) {
        await expect
          .poll(
            () =>
              control.evaluate((el) => {
                const r = el.getBoundingClientRect();
                const x = r.left + r.width / 2;
                return [r.top + 3, r.top + r.height / 2, r.bottom - 3].every((y) =>
                  el.contains(document.elementFromPoint(x, y)),
                );
              }),
            { message: `${control} is uncovered`, timeout: 2_000 },
          )
          .toBe(true);
      }
    };
    const nav = page.getByRole("navigation", { name: "Primary" });
    const enhance = page.getByRole("button", { name: /ENHANCE/ });

    // First visit: empty, with the dial's one-time hint taking its row.
    const field = page.getByLabel("Prompt input");
    await reachable([
      ...(await page.getByRole("radio").all()),
      field,
      page.getByRole("button", { name: "Attach media" }),
      page.getByRole("button", { name: /^Target model:/ }),
      page.getByRole("slider", { name: "Thinking depth" }),
      page.getByRole("button", { name: "Got it" }),
    ]);
    await page.getByRole("button", { name: "Got it" }).click();

    await field.fill("Write a landing page prompt for my new product.");
    for (const mode of ["Clarify", "Polish", "Expand", "Condense", "Reformat", "Adapt"]) {
      await page.getByRole("radio", { name: mode }).click();
      await reachable([
        field,
        page.getByRole("button", { name: "Clear" }),
        page.getByRole("button", { name: /^Target model:/ }),
        page.getByRole("slider", { name: "Thinking depth" }),
        enhance,
      ]);
      const bottom = await enhance.boundingBox().then((b) => b!.y + b!.height);
      expect(bottom, mode).toBeLessThanOrEqual((await nav.boundingBox())!.y);
    }
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("the ways in and the options each hold one line down to 320px", async ({
    page,
  }) => {
    for (const width of [320, 360, 374, 375, 393]) {
      await page.setViewportSize({ width, height: 660 });
      const tops = async (names: Array<["button" | "slider", string | RegExp]>) =>
        Promise.all(
          names.map(async ([role, name]) =>
            Math.round((await page.getByRole(role, { name }).boundingBox())!.y),
          ),
        );
      const waysIn = await tops([
        ["button", "Try a template"],
        ["button", "Attach media"],
        ["button", "What happens to attached media?"],
      ]);
      expect(new Set(waysIn).size, `ways in wrap at ${width}px`).toBe(1);
      const options = await tops([
        ["button", /^Target model:/],
        ["slider", "Thinking depth"],
      ]);
      expect(new Set(options).size, `options wrap at ${width}px`).toBe(1);
    }
  });

  test("the mode's name fits its line and every mode is a full target, 320 to 430px", async ({
    page,
  }) => {
    // The name is the largest thing on the screen, so it is the first thing a
    // narrow phone would cut off.
    const name = page.locator("[data-mode-name]");
    for (const [width, height] of [
      [320, 568],
      [375, 553],
      [393, 660],
      [430, 932],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const mode of await page.getByRole("radio").all()) {
        await mode.click();
        const at = `${await mode.getAttribute("aria-label")} at ${width}px`;
        const box = (await mode.boundingBox())!;
        expect(Math.min(box.width, box.height), at).toBeGreaterThanOrEqual(43.9);
        const fit = await name.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const r = range.getBoundingClientRect();
          return { right: r.right, lines: range.getClientRects().length };
        });
        expect(fit.right, at).toBeLessThanOrEqual(width);
        expect(fit.lines, at).toBe(1);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  });

  test("a run goes from ENHANCE to its result and back to the prompt", async ({
    page,
  }) => {
    const input = "Write a launch email. Keep it short.";
    const result = {
      output: "Write a launch email. Keep it under 120 words.",
      rationale: "Set a word limit.",
      diff: [
        { op: "equal", text: "Write a launch email. Keep it " },
        { op: "removed", text: "short." },
        { op: "added", text: "under 120 words." },
      ],
      modelUsed: "stub-model",
      tokenIn: 12,
      tokenOut: 34,
      costUsd: 0.001,
      usage: { todayCost: 0.001, capUsd: 5 },
    };
    let finish = () => {};
    const held = new Promise<void>((resolve) => (finish = resolve));
    await page.route("**/api/enhance", async (route) => {
      await held;
      await route.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream" },
        body: `data: ${JSON.stringify({ type: "done", result })}\n\n`,
      });
    });

    const field = page.getByLabel("Prompt input");
    await field.fill(input);
    await page.getByRole("button", { name: "ENHANCE" }).click();
    // The run has the screen to itself, with one way out.
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(field).toHaveCount(0);
    finish();

    const shown = page.locator("[data-result-side]");
    await expect(shown).toHaveText(result.output);
    await expect(shown.locator(".mark-added")).toHaveText("under 120 words.");
    const bar = (await page.locator("[data-result-bar]").boundingBox())!;
    const nav = (await page.getByRole("navigation", { name: "Primary" }).boundingBox())!;
    expect(bar.y + bar.height).toBeLessThanOrEqual(nav.y + 1);

    await page.getByRole("button", { name: "Original", exact: true }).click();
    await expect(shown).toHaveText(input);
    await page.getByRole("button", { name: "Edit prompt" }).click();
    await expect(field).toHaveValue(input);
    await page.getByRole("button", { name: "Back to your result" }).click();
    await expect(shown).toBeVisible();
  });

  test("settings renders the signed-in identity", async ({ page }) => {
    await page.getByRole("navigation").getByRole("link", { name: "Settings" }).click();
    await page.waitForURL(/\/profile/);
    await expect(page.getByText("e2e@vasey.test")).toBeVisible();
    await expectNoUnhandledStubRoutes();
  });
});

/**
 * The "New prompt" button and the Drafts view it feeds.
 *
 * Driven through the real app because the parts that can break are not in the
 * component: the button is in the sticky bar of two server-rendered pages, the
 * save path crosses a server action into PostgREST, and the Drafts view is a
 * different relation reached through the same URL filter grammar.
 */
test.describe("new prompt + drafts", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("is on Library and Settings, absent on the composer", async ({ page }) => {
    const button = page.getByRole("button", { name: "New prompt" });
    // /enhance already owns this action.
    await expect(page).toHaveURL(/\/enhance$/);
    await expect(button).toHaveCount(0);

    await page.getByRole("navigation").getByRole("link", { name: "Library" }).click();
    await page.waitForURL(/\/library$/);
    await expect(button).toBeVisible();

    await page.getByRole("navigation").getByRole("link", { name: "Settings" }).click();
    await page.waitForURL(/\/profile$/);
    await expect(button).toBeVisible();
  });

  test("stays in the bar while the page scrolls, never over the content", async ({
    page,
  }) => {
    // As a floating button it covered "Save changes" on this very screen.
    await page.goto("/profile");
    const button = page.getByRole("button", { name: "New prompt" });
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: "instant" }));
    const box = (await button.boundingBox())!;
    const bar = (await page.locator("header[data-chrome-bar]").boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(bar.y);
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  test("goes straight to an empty composer when there is no draft", async ({ page }) => {
    await page.goto("/library");
    await page.getByRole("button", { name: "New prompt" }).click();
    await page.waitForURL(/\/enhance$/);
    await expect(page.locator("#prompt-input")).toHaveValue("");
  });

  /*
   * NOT covered here: the full save → list → resume journey.
   *
   * It needs a draft to exist before the button is pressed, and every way of
   * arranging that proved unreliable on this container when both browser
   * projects run at once. Typing loses a race with hydration against the
   * CONTROLLED textarea (20s of retried fills never stuck in WebKit-under-load,
   * while WebKit alone passed every time); seeding the persisted store key and
   * reloading failed in both engines. Reaching the Drafts view is its own
   * hazard: `sw-src.js` answers navigations itself (StaleWhileRevalidate, with
   * setCatchHandler falling back to the precached /enhance shell), so a hard
   * `page.goto` is served by the service worker — in WebKit it returned that
   * shell instead of the Drafts page, and a repeat visit to one URL was served
   * stale, which reads as "the delete did not happen" when the row was already
   * gone from the database.
   *
   * A test that is green in one project and red in the other is worse than an
   * absent one, so that journey is covered where it is deterministic:
   * `tests/unit/new-prompt-button.test.tsx` (save/discard/undo/cancel and the
   * keep-the-draft-on-failure rule) and `tests/unit/drafts-list.test.tsx`
   * (resume restores the whole composer state and drops the server copy).
   * What remains here is what only a real engine can answer — where the button
   * is, and that it is on the right routes.
   */
});

/**
 * The thinking dial's slider (ADR-0012, redesigned in ADR-0014), driven with
 * a real mouse — which is exactly why the gesture includes mouse pointers at
 * all. Only an engine can answer whether the hold timer, pointer capture, and
 * the trailing-click suppression compose over a real event stream. This is
 * evidence about the RENDERING ENGINE only: the iOS half (callout
 * suppression, mid-drag pointercancel) is on the manual list in
 * docs/runbooks/ios-verification.md.
 */
/** Where the wash around an open dial starts and ends, in viewport pixels. */
const dialHalo = (page: import("@playwright/test").Page) =>
  page.locator("[data-hold-slider-scrim] .hold-slider-scrim").evaluate((el) => {
    const px = (name: string) => Number.parseFloat(el.style.getPropertyValue(name));
    return {
      top: px("--dial-cy") - px("--dial-ry"),
      bottom: px("--dial-cy") + px("--dial-ry"),
    };
  });

test.describe("thinking hold-slider", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("press-hold-drag commits a depth; a plain click latches the capsule", async ({
    page,
  }) => {
    const pill = page.getByRole("slider", { name: "Thinking depth" });
    await expect(pill).toContainText("Auto");
    const box = (await pill.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    // A `.sheet-in` probe, appended before the press — the twentieth-pass
    // scenario is a toast still rising as the gesture engages.
    await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.setAttribute("data-e2e-sheet-in-probe", "");
      probe.className = "sheet-in";
      document.body.appendChild(probe);
    });

    // Hold past HOLD_MS (300ms), then drag three detents right:
    // Auto → Low → Medium → High.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await expect(page.locator("[data-hold-slider-overlay]")).toBeVisible();
    // The focus pair rides the gesture: up with the capsule, gone on release.
    await expect(page.locator("[data-hold-slider-scrim]")).toBeVisible();
    // No blur on the green panel: it dragged the page's colour into the
    // panel's corners. The wash does the hiding there.
    await expect(page.locator("[data-hold-slider-blur]")).toHaveCount(0);
    // So does the thumb — the moving object the reference control carries.
    await expect(page.locator("[data-hold-slider-thumb]")).toBeVisible();
    // The treatment is LOCAL (owner direction, 2026-08-11: the full-viewport
    // wash is out). Two independent halves, pinned in a real engine because
    // jsdom has no layout to measure and no computed backdrop to read:
    //
    //  · the PAINT ends clear of the chrome bars and inside the panel. It is a
    //    gradient, so measure the ellipse it was handed.
    const dim = page.locator("[data-hold-slider-scrim] .hold-slider-scrim");
    const halo = await dialHalo(page);
    const header = (await page.locator("header[data-chrome-bar]").boundingBox())!;
    const nav = (await page.getByRole("navigation", { name: "Primary" }).boundingBox())!;
    expect(halo.top).toBeGreaterThanOrEqual(header.y + header.height);
    expect(halo.bottom).toBeLessThanOrEqual(nav.y + 1);
    const panel = (await page.locator("[data-dial-panel]").boundingBox())!;
    const painted = (await dim.boundingBox())!;
    expect(Math.abs(painted.y + painted.height - (panel.y + panel.height))).toBeLessThan(
      1,
    );
    const track = (await page.locator("[data-hold-slider-overlay]").boundingBox())!;
    expect(
      Math.abs((halo.top + halo.bottom) / 2 - (track.y + track.height / 2)),
    ).toBeLessThan(2);
    //  · the dim keeps the viewport-covering box — it is the shield — and
    //    localizes in its PAINT instead: a radial gradient, never the flat
    //    fill that washed the light theme near-white edge to edge.
    await expect
      .poll(() => dim.evaluate((el) => getComputedStyle(el).backgroundImage))
      .toContain("radial-gradient");
    await expect
      .poll(() => dim.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    // The thinking capsule wears rising bars (the DepthGlyph vocabulary),
    // five for the one ladder every model shares (ADR-0018) — the budget
    // capsule keeps equal dots.
    await expect(
      page.locator("[data-hold-slider-overlay] [data-detent-bar]"),
    ).toHaveCount(5);
    // The world pauses under the gesture: everything animating beneath the
    // blur holds its frame, so the filtered backdrop is genuinely static. A
    // real browser, deliberately: an `animation` shorthand resets play-state,
    // so an under-specified pause rule parses and silently loses. Polled, not
    // read once — style recompute lags the attribute under load.
    // One-shot entrances count (eighteenth pass: the footer's delayed
    // rise animated beneath the blur when a gesture engaged inside its
    // first 1.6s) — the computed play-state reflects the declaration
    // whether or not the animation is mid-flight, so this pins the rule.
    const footerPlayState = () =>
      page
        .locator(".footer-fade-in")
        .evaluate((el) => getComputedStyle(el).animationPlayState);
    await expect.poll(footerPlayState).toBe("paused");
    // And the SHARED `.sheet-in` entrance (twentieth pass): toasts and the
    // diff toolbar wear it with no role="dialog" for the probe, so a toast
    // mid-rise as the slide engages kept recompositing the blurred
    // backdrop. The probe node stands in for a toast: the class is the
    // mechanism, and this pins its cascade in a real engine.
    const sheetInPlayState = () =>
      page
        .locator("[data-e2e-sheet-in-probe]")
        .evaluate((el) => getComputedStyle(el).animationPlayState);
    await expect.poll(sheetInPlayState).toBe("paused");
    // TRANSITIONS are inventory too (twenty-first pass): the pill's own
    // conceal fade ran beneath the just-mounted blur, re-filtering every
    // frame of var(--motion-quick) at every motion-enabled activation —
    // the one transition on backdrop content the animation sweep never
    // saw. Under the gesture the conceal snaps (the reduced-motion
    // presentation); the fade-back on release keeps its motion, running
    // only after the blur is gone.
    const concealTransition = () =>
      page
        .locator(".hold-slider-conceal")
        .first()
        .evaluate((el) => getComputedStyle(el).transitionDuration);
    await expect.poll(concealTransition).toBe("0s");
    // The pair is also the gesture's input SHIELD: a second pointer cannot
    // reach any control while the capsule is up — the Target pill fails
    // Playwright's receives-events actionability check because the scrim
    // intercepts the point (real hit-testing, which jsdom cannot pin).
    await expect(
      page
        .getByRole("button", { name: /^Target model:/ })
        .click({ trial: true, timeout: 800 }),
    ).rejects.toThrow();
    await page.mouse.move(cx + 3 * 44, cy, { steps: 6 });
    await page.mouse.up();

    await expect(page.locator("[data-hold-slider-overlay]")).toHaveCount(0);
    await expect(page.locator("[data-hold-slider-scrim]")).toHaveCount(0);
    await expect(page.locator("[data-hold-slider-blur]")).toHaveCount(0);
    // …and thaws with the release, resuming where it stood.
    await expect.poll(footerPlayState).toBe("running");
    await expect.poll(sheetInPlayState).toBe("running");
    await expect.poll(concealTransition).toBe("0.15s");
    await expect(pill).toContainText("High");
    // The trailing click was swallowed — nothing opened.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("[data-hold-slider-overlay]")).toHaveCount(0);

    // The tap path now LATCHES the same capsule (ADR-0014: the depth sheet
    // is retired, so a tap has nothing to fall through to). It opens over
    // the pill and stays up with no pointer down at all.
    await pill.click();
    const latched = page.locator(
      '[data-hold-slider-overlay][data-hold-slider-phase="latched"]',
    );
    await expect(latched).toBeVisible();
    await page.waitForTimeout(400);
    await expect(latched).toBeVisible();
    // Anchored home, in a real engine against real layout: centred on the
    // pill it came out of, then clamped into the viewport's margins. On this
    // phone the clamp BINDS — five stops make a 220px capsule and the
    // pill sits right of centre — which is exactly the case worth pinning
    // here, because it is the one jsdom's layoutless rects cannot produce.
    // Vertically there is nothing to clamp, so that centre is always exact.
    const EDGE_MARGIN = 16; // use-hold-drag's EDGE_MARGIN_PX
    const vw = page.viewportSize()!.width;
    const pillBoxNow = (await pill.boundingBox())!;
    const capsule = (await latched.boundingBox())!;
    const wanted = pillBoxNow.x + pillBoxNow.width / 2 - capsule.width / 2;
    const clamped = Math.min(
      Math.max(wanted, EDGE_MARGIN),
      vw - EDGE_MARGIN - capsule.width,
    );
    expect(Math.abs(capsule.x - clamped)).toBeLessThan(2);
    expect(capsule.x).toBeGreaterThanOrEqual(EDGE_MARGIN - 1);
    expect(capsule.x + capsule.width).toBeLessThanOrEqual(vw - EDGE_MARGIN + 1);
    expect(
      Math.abs(capsule.y + capsule.height / 2 - (pillBoxNow.y + pillBoxNow.height / 2)),
    ).toBeLessThan(2);
    // Tap a stop directly — the no-dragging route (WCAG 2.5.7).
    const maxBar = latched.locator('[data-detent-bar="max"]');
    const barBox = (await maxBar.boundingBox())!;
    await page.mouse.click(barBox.x + barBox.width / 2, capsule.y + capsule.height / 2);
    await expect(page.locator("[data-hold-slider-overlay]")).toHaveCount(0);
    await expect(pill).toContainText("Max");
  });

  test("a press held inside a foreign open sheet never grows the track", async ({
    page,
  }) => {
    // A Sheet is a body portal whose presses re-dispatch through the React
    // tree, and activation stands down over any open dialog that does not
    // CONTAIN the trigger (2026-08-10, rescoped in ADR-0014 so the budget
    // dial can live inside its own sheet). The Thinking dial is outside the
    // Target sheet, so a hold on a model row must be exactly a tap.
    const pill = page.getByRole("slider", { name: "Thinking depth" });
    await page.getByRole("button", { name: /^Target model:/ }).click();
    const sheet = page.getByRole("dialog", { name: "Target model" });
    await expect(sheet).toBeVisible();
    const row = sheet.getByRole("radio", { name: "Fable 5.2", exact: true });
    const box = (await row.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    // Well past HOLD_MS — the honest wait for an absence.
    await page.waitForTimeout(400);
    await expect(page.locator("[data-hold-slider-overlay]")).toHaveCount(0);
    await page.mouse.up();
    // The row's own click landed: model picked, sheet closed, dial untouched.
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Target model:/ })).toContainText(
      "Fable 5.2",
    );
    await expect(pill).toContainText("Auto");
  });

  test("the halo stays clear of the chrome bars on the smallest supported viewport", async ({
    page,
  }) => {
    // The halo's reach is an absolute measurement taken on a ~393×660 phone,
    // and an absolute number is only "local" relative to a region. This repo
    // supports 320×640 (the reflow check in a11y.spec.ts), where the fixed
    // bottom nav sits higher — so an unclamped halo would overrun it and stop
    // being the localized treatment this whole change is (Codex review, PR
    // #110). The clamp lives in HoldSlider; this is the test that makes the
    // clamp's headroom a measured claim rather than an assumed one, because
    // only a real engine can say where the bars actually are.
    await page.setViewportSize({ width: 320, height: 640 });
    const dial = page.getByRole("slider", { name: "Thinking depth" });
    await dial.click();
    await expect(page.locator("[data-hold-slider-overlay]")).toBeVisible();

    const halo = await dialHalo(page);
    const header = (await page.locator("header[data-chrome-bar]").boundingBox())!;
    const nav = (await page.getByRole("navigation", { name: "Primary" }).boundingBox())!;
    expect(halo.top).toBeGreaterThanOrEqual(header.y + header.height);
    expect(halo.bottom).toBeLessThanOrEqual(nav.y + 1);
    // Still a halo, not a hairline: the clamp gives way to the region, but it
    // must not collapse the treatment to the capsule itself.
    const track = (await page.locator("[data-hold-slider-overlay]").boundingBox())!;
    expect(halo.bottom - halo.top).toBeGreaterThan(track.height * 2);
  });

  test("the budget dial opens its capsule INSIDE the model sheet", async ({ page }) => {
    // The one place a capsule may ride over an open dialog: the dial that
    // lives in it. Only an engine can answer the stacking half — the capsule
    // (z-85) must paint above the sheet panel (z-70), and its shield must
    // intercept the sheet's own rows underneath.
    await page.getByRole("button", { name: /^Target model:/ }).click();
    const dial = page.getByRole("slider", { name: "Auto routing preference" });
    await expect(dial).toBeVisible();
    const box = (await dial.boundingBox())!;
    const cy = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, cy);
    await page.mouse.down();
    const overlay = page.locator("[data-hold-slider-overlay]");
    await expect(overlay).toBeVisible();
    // Equal dots, three of them — never the Thinking ladder's rising bars.
    await expect(overlay.locator("[data-detent-dot]")).toHaveCount(3);
    await expect(overlay.locator("[data-detent-bar]")).toHaveCount(0);
    // Centred on the dial it came out of.
    const capsule = (await overlay.boundingBox())!;
    expect(Math.abs(capsule.y + capsule.height / 2 - cy)).toBeLessThan(2);
    // The shield covers the sheet beneath it.
    await expect(
      page
        .getByRole("radio", { name: "Fable 5.2", exact: true })
        .click({ trial: true, timeout: 800 }),
    ).rejects.toThrow();
    await page.mouse.move(box.x + box.width / 2 + 44, cy, { steps: 4 });
    await page.mouse.up();
    await expect(overlay).toHaveCount(0);
    // Committed, Auto on, and the sheet is still open behind it.
    await expect(dial).toContainText("Quality");
    await expect(page.getByRole("dialog", { name: "Target model" })).toBeVisible();
  });

  test("the track expands in the same home for every press point", async ({ page }) => {
    // The property ADR-0012 amendment 4 established and ADR-0014 kept while
    // moving the home onto the trigger: the capsule must land in the
    // identical spot whether the press began at the pill's left or right
    // edge. Placement depends on the BUTTON, never on the fingertip.
    // Releasing without travel re-commits the anchor (Auto), so neither
    // gesture changes state.
    const pill = page.getByRole("slider", { name: "Thinking depth" });
    const box = (await pill.boundingBox())!;
    const y = box.y + box.height / 2;
    const overlay = page.locator("[data-hold-slider-overlay]");

    await page.mouse.move(box.x + 8, y);
    await page.mouse.down();
    await expect(overlay).toBeVisible();
    const first = (await overlay.boundingBox())!;
    await page.mouse.up();
    await expect(overlay).toHaveCount(0);

    await page.mouse.move(box.x + box.width - 8, y);
    await page.mouse.down();
    await expect(overlay).toBeVisible();
    const second = (await overlay.boundingBox())!;
    await page.mouse.up();
    await expect(overlay).toHaveCount(0);

    expect(Math.abs(first.x - second.x)).toBeLessThan(1);
    expect(Math.abs(first.y - second.y)).toBeLessThan(1);
  });

  test("Escape mid-drag cannot leak the claim — the world lives on after the far-away lift", async ({
    page,
  }) => {
    // A real-engine pin on ROUTING, deliberately: mid-drag the pointer sits
    // over the track's center, far from the pill, and after Escape the lift
    // is only routed back to the hook by pointer CAPTURE. Pre-fix, teardown
    // released capture at Escape, the lift was hit-tested elsewhere and
    // never reached onPointerUp — the press record and the app-wide claim
    // leaked, so every hold-slider press (and every wrapped pill's click)
    // stayed dead until remount. jsdom cannot see any of this: it has no
    // capture routing, so the unit suite's lift always lands on the pill.
    const pill = page.getByRole("slider", { name: "Thinking depth" });
    const box = (await pill.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const overlay = page.locator("[data-hold-slider-overlay]");

    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await expect(overlay).toBeVisible();
    // Drag off the pill toward the track's center, then revert.
    await page.mouse.move(cx - 150, cy, { steps: 4 });
    await page.keyboard.press("Escape");
    await expect(overlay).toHaveCount(0);
    // The lift lands 150px from the pill — the captured stream must still
    // deliver it to the hook, where the press dies and the claim releases.
    await page.mouse.up();

    // Both halves of the control breathe again: a fresh hold engages…
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await expect(overlay).toBeVisible();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    // …and the tap path still latches (the tenth pass's click consumption
    // must have let go with the claim).
    await pill.click();
    await expect(page.locator("[data-hold-slider-overlay]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pill).toContainText("Auto");
    await expect(page.locator("[data-hold-slider-overlay]")).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("an edge press that escapes the wrapper cannot activate a phantom capsule", async ({
    page,
  }) => {
    // A mouse is not implicitly captured: press 2px inside the pill's
    // edge, jump out in ONE move (no intermediate point lands inside), and
    // release far away — the wrapper hears none of it. Pre-fix the hold
    // timer fired on the stale press: a phantom capsule, freeze, and input
    // shield with no pointer down, dead until remount. The window net now
    // hears the outside lift and clears the timer (twelfth pass).
    const pill = page.getByRole("slider", { name: "Thinking depth" });
    const box = (await pill.boundingBox())!;
    const cy = box.y + box.height / 2;
    await page.mouse.move(box.x + 2, cy);
    await page.mouse.down();
    await page.mouse.move(box.x - 200, cy);
    await page.mouse.up();
    // Past HOLD_MS — the honest wait for an absence.
    await page.waitForTimeout(400);
    await expect(page.locator("[data-hold-slider-overlay]")).toHaveCount(0);
    // Nothing leaked: a fresh hold on the same pill engages normally.
    await page.mouse.move(box.x + box.width / 2, cy);
    await page.mouse.down();
    await expect(page.locator("[data-hold-slider-overlay]")).toBeVisible();
    await page.mouse.up();
  });

  /**
   * The same control under REAL SYNTHESIZED TOUCH — Chromium only, because
   * touch synthesis rides CDP and WebKitGTK has no equivalent. This is the
   * layer the on-device failure lived in (2026-08-09): the mouse spec above
   * waits out the hold before moving, so the whole pre-hold window — where
   * the UA competes for the gesture and the slop rule classifies the press —
   * had no engine coverage at all. Chromium's gesture recognizer consults
   * `touch-action`, derives pointer events, and synthesizes the tap click
   * exactly where iOS does; it is still not iOS (the callout/loupe half
   * stays on the manual list in docs/runbooks/ios-verification.md).
   */
  test.describe("under touch", () => {
    const pillBox = async (page: import("@playwright/test").Page) => {
      const pill = page.getByRole("slider", { name: "Thinking depth" });
      await expect(pill).toContainText("Auto");
      const box = (await pill.boundingBox())!;
      return { pill, cx: box.x + box.width / 2, cy: box.y + box.height / 2 };
    };
    const touchSender = async (page: import("@playwright/test").Page) => {
      const cdp = await page.context().newCDPSession(page);
      return (
        type: "touchStart" | "touchMove" | "touchEnd",
        points: { x: number; y: number }[],
      ) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: points.map((p) => ({ ...p, id: 1 })),
        });
    };

    test.beforeEach(({ browserName }) => {
      test.skip(browserName !== "chromium", "touch synthesis is CDP, Chromium-only");
    });

    test("press-and-slide in one unbroken motion engages and commits", async ({
      page,
    }) => {
      const { pill, cx, cy } = await pillBox(page);
      const touch = await touchSender(page);

      // The reference gesture (ADR-0012's ChatGPT recording): press and slide
      // sideways at once, never pausing for the hold timer. Six 22px steps =
      // three detents right: Auto → Low → Medium → High.
      await touch("touchStart", [{ x: cx, y: cy }]);
      for (let step = 1; step <= 6; step++) {
        await touch("touchMove", [{ x: cx + step * 22, y: cy }]);
        await page.waitForTimeout(20);
      }
      await expect(page.locator("[data-hold-slider-overlay]")).toBeVisible();
      await touch("touchEnd", []);

      await expect(page.locator("[data-hold-slider-overlay]")).toHaveCount(0);
      await expect(pill).toContainText("High");
      // The synthesized tap click after the lift must not open the sheet.
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("a stationary touch hold expands the track without opening the sheet", async ({
      page,
    }) => {
      const { pill, cx, cy } = await pillBox(page);
      const touch = await touchSender(page);

      await touch("touchStart", [{ x: cx, y: cy }]);
      // No movement at all: the 300ms timer is the only way in, and the UA
      // (long-press context menu, selection) must not wrestle it away.
      await expect(page.locator("[data-hold-slider-overlay]")).toBeVisible();
      await touch("touchEnd", []);

      await expect(page.locator("[data-hold-slider-overlay]")).toHaveCount(0);
      // Released on the anchor detent: Auto re-commits, nothing changes.
      await expect(pill).toContainText("Auto");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("a quick touch tap latches the capsule and leaves it up", async ({ page }) => {
      const { cx, cy } = await pillBox(page);
      const touch = await touchSender(page);

      // Pipelined, NOT awaited in sequence: CDP commands process in order,
      // and awaiting the start's round-trip under a loaded worker pool once
      // stretched the "tap" past HOLD_MS — at which point the control
      // rightly treated it as a hold and committed on the lift. The finger
      // this simulates is down for milliseconds; the dispatch must be too.
      const start = touch("touchStart", [{ x: cx, y: cy }]);
      const end = touch("touchEnd", []);
      await Promise.all([start, end]);

      const latched = page.locator(
        '[data-hold-slider-overlay][data-hold-slider-phase="latched"]',
      );
      await expect(latched).toBeVisible();
      // The capsule outlives the finger — that is the whole point of the
      // phase, and the resting axis claim must not have cost the tap.
      await page.waitForTimeout(400);
      await expect(latched).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("activation keys die under a live capsule — a focused control cannot open its sheet", async ({
      page,
    }) => {
      // Touch never moves keyboard focus, so a background trigger can stay
      // focused while a finger holds the pill — the hybrid pair the
      // pointer-events shield cannot see (keys are their own channel,
      // fourteenth pass). Pre-fix, Enter activated the focused template
      // button and its sheet opened under the live capsule.
      const template = page.getByRole("button", { name: /try a template/i });
      await template.focus();
      const { cx, cy } = await pillBox(page);
      const touch = await touchSender(page);

      await touch("touchStart", [{ x: cx, y: cy }]);
      await expect(page.locator("[data-hold-slider-overlay]")).toBeVisible();
      await page.keyboard.press("Enter");
      await page.keyboard.press(" ");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await touch("touchEnd", []);
      await expect(page.locator("[data-hold-slider-overlay]")).toHaveCount(0);

      // At rest the keyboard is untouched. Refocus first — the UA may move
      // focus during a touch interaction, and that is its business; the
      // pin here is that the swallow ended with the gesture.
      await template.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog")).toBeVisible();
    });
  });
});
