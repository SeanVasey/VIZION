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

  test("nothing on Enhance animates at rest", async ({ page }) => {
    // The quiet look, asked of a real engine: an endless animation anywhere on
    // the page is ornament coming back.
    await expect(page.locator("[data-slider-thumb]")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document
              .getAnimations()
              .filter((a) => a.effect?.getTiming().iterations === Infinity).length,
        ),
      )
      .toBe(0);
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

    // First visit: empty.
    const field = page.getByLabel("Prompt input");
    await reachable([
      ...(await page.getByRole("radio").all()),
      field,
      page.getByRole("button", { name: "Attach media" }),
      page.getByRole("button", { name: /^Target model:/ }),
      page.getByRole("slider", { name: "Thinking depth" }),
    ]);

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
    // Auto prints no level. Out of it is Medium, the widest word.
    await page.getByRole("switch", { name: "Auto thinking depth" }).press("Space");
    await expect(page.locator("[data-dial-reading]")).not.toHaveAttribute("data-auto");
    for (const width of [320, 360, 374, 375, 393]) {
      await page.setViewportSize({ width, height: 660 });
      const tops = async (names: string[]) =>
        Promise.all(
          names.map(async (name) =>
            Math.round((await page.getByRole("button", { name }).boundingBox())!.y),
          ),
        );
      const waysIn = await tops([
        "Try a template",
        "Attach media",
        "What happens to attached media?",
      ]);
      expect(new Set(waysIn).size, `ways in wrap at ${width}px`).toBe(1);
      // The model and the level share a line, side by side.
      const model = (await page
        .getByRole("button", { name: /^Target model:/ })
        .boundingBox())!;
      const at = `options at ${width}px`;
      const box = async () => (await page.locator("[data-dial-level]").boundingBox())!;
      // The word glides in when Auto goes off.
      await expect
        .poll(async () => box().then((b) => b.x + b.width), at)
        .toBeLessThanOrEqual(width - 19);
      const level = await box();
      expect(model.height, at).toBeLessThan(46);
      expect(
        Math.abs(model.y + model.height / 2 - (level.y + level.height / 2)),
        at,
      ).toBeLessThan(3);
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

  test.describe("with the enhance reply faked", () => {
    // WebKit sends a controlled page's requests through the service worker, where
    // `page.route` cannot see them: the run reached the real route and got its
    // "not configured" answer.
    test.use({ serviceWorkers: "block" });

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
      const nav = (await page
        .getByRole("navigation", { name: "Primary" })
        .boundingBox())!;
      expect(bar.y + bar.height).toBeLessThanOrEqual(nav.y + 1);

      await page.getByRole("button", { name: "Original", exact: true }).click();
      await expect(shown).toHaveText(input);
      await page.getByRole("button", { name: "Edit prompt" }).click();
      await expect(field).toHaveValue(input);
      await page.getByRole("button", { name: "Back to your result" }).click();
      await expect(shown).toBeVisible();
    });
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
 * The avatar cropper's preview. jsdom has no layout and never loads the image, so
 * only an engine can say whether what is shown is what `renderCroppedBlob` saves:
 * the photo covering the square, centred, then moved by the pan.
 */
test("the avatar preview is centred, covers the square and follows the pan", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/profile");
  // 1280 by 640: twice as wide as it is tall.
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles("public/brand/social-card.png");
  const area = page.getByRole("group", { name: "Crop area" });
  const photo = area.locator("img");
  await expect(photo).toBeVisible();
  const measure = async () => {
    const box = (await area.boundingBox())!;
    const img = (await photo.boundingBox())!;
    return {
      box,
      img,
      x: img.x + img.width / 2 - (box.x + box.width / 2),
      y: img.y + img.height / 2 - (box.y + box.height / 2),
    };
  };

  // At 320 the square is narrower than the 256 it is drawn for.
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 800 });
    const { box, img, x, y } = await measure();
    expect(Math.abs(x), `across at ${width}px`).toBeLessThan(1);
    expect(Math.abs(y), `down at ${width}px`).toBeLessThan(1);
    expect(Math.abs(img.height - box.height), `height at ${width}px`).toBeLessThan(1);
    expect(Math.abs(img.width - box.width * 2), `width at ${width}px`).toBeLessThan(1);

    // The photo moves as far as the pointer does.
    const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + 40) };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y, { steps: 4 });
    await page.mouse.up();
    expect(Math.abs((await measure()).x - 60), `drag at ${width}px`).toBeLessThan(1);
    await page.mouse.move(from.x + 60, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y, { steps: 4 });
    await page.mouse.up();

    // Pulled past its edge, it stops with the edge on the square's.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 400, from.y, { steps: 4 });
    await page.mouse.up();
    const end = await measure();
    expect(Math.abs(end.img.x - end.box.x), `edge at ${width}px`).toBeLessThan(1);

    // A tap brings the point under it to the middle.
    await page.mouse.click(from.x + 40, from.y);
    expect(
      Math.abs((await measure()).x - (box.width / 2 - 40)),
      `tap at ${width}px`,
    ).toBeLessThan(1);
    // Back to the centre for the next width.
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - Math.round(box.width / 2 - 40), from.y, { steps: 4 });
    await page.mouse.up();
  }
});

/**
 * The thinking slider and its Auto switch (ADR-0022, ADR-0024), driven with a
 * real mouse. Only an engine can answer whether pointer capture and the click
 * that follows a press compose over a real event stream. This is evidence about
 * the RENDERING ENGINE only: the iOS half is on the manual list in
 * docs/runbooks/ios-verification.md.
 */
test.describe("the thinking slider", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  const slider = (page: import("@playwright/test").Page) =>
    page.getByRole("slider", { name: "Thinking depth" });
  const auto = (page: import("@playwright/test").Page) =>
    page.getByRole("switch", { name: "Auto thinking depth" });
  /** From the last stop to the thumb's place in the switch. */
  const DOCK = 56;
  /** Centre of the thumb, and of each end of its travel, in viewport pixels. */
  const measure = async (page: import("@playwright/test").Page) => {
    const thumb = (await slider(page).locator("[data-slider-thumb]").boundingBox())!;
    const line = (await slider(page).boundingBox())!;
    return {
      thumb: thumb.x + thumb.width / 2,
      y: line.y + line.height / 2,
      from: line.x + 13,
      to: line.x + line.width - 13,
    };
  };

  test("the thumb stays under the pointer and glides to a stop on release", async ({
    page,
  }) => {
    const { from, to, y } = await measure(page);
    // Whole pixels: WebKit here drops the fraction of a mouse position, so the
    // page would be told of a place up to 1px from the one asked for.
    const x = (share: number) => Math.round(from + (to - from) * share);
    await page.mouse.move(from, y);
    await page.mouse.down();
    for (const share of [0.1, 0.33, 0.61, 0.9, 0.68]) {
      await page.mouse.move(x(share), y, { steps: 4 });
      await expect
        .poll(async () => Math.abs((await measure(page)).thumb - x(share)))
        .toBeLessThan(1);
    }
    // The word follows; nothing opens over the page.
    await expect(page.locator("[data-dial-level]")).toHaveText("High");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.mouse.up();
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "High");
    await expect
      .poll(async () => Math.abs((await measure(page)).thumb - x(2 / 3)))
      .toBeLessThan(1);
  });

  test("a click goes to the nearest stop, and the keys step", async ({ page }) => {
    const { from, to, y } = await measure(page);
    await page.mouse.click(from + (to - from) * 0.4, y);
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "Medium");
    await slider(page).press("ArrowRight");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "High");
    await slider(page).press("Home");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "Low");
  });

  test("the thumb drags off the end into Auto, and back out", async ({ page }) => {
    await expect(auto(page)).toHaveAttribute("aria-checked", "true");
    const { from, to, y } = await measure(page);
    const under = (x: number) =>
      expect.poll(async () => Math.abs((await measure(page)).thumb - x)).toBeLessThan(1);
    await under(to + DOCK);

    await page.mouse.move(to + DOCK, y);
    await page.mouse.down();
    // Whole pixels, as above.
    for (const x of [to + 40, to + 20, to, from + (to - from) * 0.6].map(Math.round)) {
      await page.mouse.move(x, y, { steps: 4 });
      await under(x);
    }
    await page.mouse.up();
    await expect(auto(page)).toHaveAttribute("aria-checked", "false");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "High");
    await under(from + ((to - from) * 2) / 3);

    await page.mouse.move(from + ((to - from) * 2) / 3, y);
    await page.mouse.down();
    await page.mouse.move(Math.round(to + 40), y, { steps: 8 });
    await under(Math.round(to + 40));
    await page.mouse.up();
    await expect(auto(page)).toHaveAttribute("aria-checked", "true");
    await under(to + DOCK);
  });

  test("a click or Space on the switch turns it once", async ({ page }) => {
    await auto(page).click();
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "Medium");
    await auto(page).click();
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "Auto");
    await auto(page).press("Space");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "Medium");
  });

  test("no level widens the page or moves it, 320 to 430px", async ({ page }) => {
    // The thumb rides a strip as wide as its travel. Hung from the wrong end,
    // that strip stuck out past the screen and the page scrolled sideways.
    for (const width of [320, 393, 430]) {
      await page.setViewportSize({ width, height: 660 });
      await slider(page).press("Home");
      const field = page.getByLabel("Prompt input");
      const top = (await field.boundingBox())!.y;
      // Low to Max, and then Auto, whose thumb sits furthest right.
      for (let stop = 0; stop < 5; stop++) {
        if (stop === 4) await auto(page).press("Space");
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `stop ${stop} at ${width}px`,
        ).toBeLessThanOrEqual(width);
        expect((await field.boundingBox())!.y).toBe(top);
        if (stop < 3) await slider(page).press("ArrowRight");
      }
      const note = (await page.locator("[data-slider-note]").boundingBox())!;
      expect(note.x).toBeGreaterThanOrEqual(0);
      expect(note.y + note.height).toBeLessThanOrEqual(top);
    }
  });

  test("the routing slider works inside the model sheet and leaves it open", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /^Target model:/ }).click();
    const sheet = page.getByRole("dialog", { name: "Target model" });
    const routing = sheet.getByRole("slider", { name: "Auto routing preference" });
    await expect(async () => {
      const box = (await routing.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
      await page.mouse.click(box.x + box.width - 8, box.y + box.height / 2);
      await expect(routing).toHaveAttribute("aria-valuetext", /^Quality/, {
        timeout: 500,
      });
    }).toPass();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("radio", { name: /^Auto/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  test.describe("under touch", () => {
    // Synthesized touch needs CDP, so Chromium only.
    test.skip(({ browserName }) => browserName !== "chromium", "CDP touch");

    async function finger(page: import("@playwright/test").Page) {
      const cdp = await page.context().newCDPSession(page);
      return (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x, y }],
        });
    }

    test("a sideways drag sets the level", async ({ page }) => {
      const { from, to, y } = await measure(page);
      const touch = await finger(page);
      await touch("touchStart", from, y);
      for (let i = 1; i <= 20; i++) {
        await touch("touchMove", from + ((to - from) * i) / 20, y);
      }
      await touch("touchEnd");
      await expect(slider(page)).toHaveAttribute("aria-valuetext", /^Max/);
    });

    test("a tap on the switch turns Auto off, once", async ({ page }) => {
      const { to, y } = await measure(page);
      const touch = await finger(page);
      await touch("touchStart", to + DOCK, y);
      await touch("touchEnd");
      await expect(slider(page)).toHaveAttribute("aria-valuetext", "Medium");
      await expect(auto(page)).toHaveAttribute("aria-checked", "false");
    });

    test("a vertical swipe that starts on it scrolls the page and sets nothing", async ({
      page,
    }) => {
      const { from, to, y } = await measure(page);
      const touch = await finger(page);
      const x = from + (to - from) * 0.8;
      await touch("touchStart", x, y);
      for (let i = 1; i <= 15; i++) {
        await touch("touchMove", x, y - i * 10);
        await page.waitForTimeout(16);
      }
      await touch("touchEnd");
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(20);
      await expect(slider(page)).toHaveAttribute("aria-valuetext", "Auto");
    });
  });
});
