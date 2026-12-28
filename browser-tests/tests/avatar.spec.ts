import { type Page, expect, test } from "@playwright/test";
import { languages } from "./pages.ts";

// L'avatar de l'accueil et ses gestes.

const stage = (page: Page) => page.locator("[data-avatar]");
const fixed = (page: Page) => page.locator("img.avatar");
/** Tout ce que les gestes ajoutent à la page : images, données et scripts. Le premier script, lui, est toujours lu. */
const gestures = /gestures|avatar-(motion|drawing|face)-/;

/** Arrête l'horloge du navigateur : le test la fait avancer. Un ordinateur chargé ne passe donc pas pour un appareil lent. */
async function holdClock(page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1_000);
}

/** Ouvre l'accueil et attend les gestes. */
async function openAlive(page: Page): Promise<void> {
  await holdClock(page);
  await page.goto("/fr");
  await expect(stage(page)).toHaveClass(/toile--vivante/, { timeout: 30_000 });
}

/** L'image fixe est là, avec sa vapeur et ses six symboles, et rien d'autre n'est dessiné. */
async function expectStill(page: Page): Promise<void> {
  await expect(stage(page)).not.toHaveClass(/toile--vivante/);
  await expect(fixed(page)).toHaveCSS("opacity", "1");
  await expect(page.locator(".vapeur--immobile")).toBeVisible();
  await expect(page.locator(".symboles--immobiles i")).toHaveText(["Σ", "ŷ", "π", "σ²", "f(x)", "Δ"]);
  await expect(page.locator(".avatar--vivant:visible, .vapeur--vivante:visible, .symboles--vivants:visible")).toHaveCount(0);
}

type Zone = "face" | "foot" | "steam";

/** Les points d'une zone dessinée, en petit. */
const pixels = (page: Page, zone: Zone) =>
  page.evaluate((zone) => {
    const canvas = document.querySelector<HTMLCanvasElement>(zone === "steam" ? ".vapeur--vivante" : ".avatar--vivant")!;
    const scale = canvas.width / 1674;
    const [x, y, width, height] = { face: [76, 9, 306, 311], foot: [1328, 22, 341, 432], steam: [0, 0, canvas.width / scale, canvas.height / scale] }[zone]!.map((value) => value * scale) as [number, number, number, number];
    const small = Object.assign(document.createElement("canvas"), { width: 60, height: 60 }).getContext("2d")!;
    small.drawImage(canvas, x, y, width, height, 0, 0, 60, 60);
    return [...small.getImageData(0, 0, 60, 60).data].join();
  }, zone);

/** La direction du regard, retrouvée en comparant le visage dessiné à chacune des 153 images. */
const gaze = (page: Page) =>
  page.evaluate(async () => {
    const side = 32;
    const read = (image: CanvasImageSource, x: number, y: number, width: number, height: number) => {
      const pen = Object.assign(document.createElement("canvas"), { width: side, height: side }).getContext("2d", { willReadFrequently: true })!;
      // Le bord du visage se fond dans l'image fixe : il ne compte pas.
      pen.drawImage(image, x + width * 0.12, y + height * 0.12, width * 0.76, height * 0.76, 0, 0, side, side);
      return pen.getImageData(0, 0, side, side).data;
    };
    const memory = window as unknown as { cells?: { x: number; y: number; data: Uint8ClampedArray }[] };
    if (!memory.cells) {
      memory.cells = [];
      const models = document.querySelector<HTMLTemplateElement>("[data-gestures=small]")!.content.querySelectorAll("data");
      for (const [y, { value }] of [...models].slice(3).entries()) {
        const sheet = new Image();
        sheet.src = value;
        await sheet.decode();
        const [width, height] = [sheet.naturalWidth / 6, sheet.naturalHeight / 3];
        for (let x = 0; x < 17; x++) {
          memory.cells.push({ x, y, data: read(sheet, (x % 6) * width, Math.floor(x / 6) * height, width, height) });
        }
      }
    }
    const canvas = document.querySelector<HTMLCanvasElement>(".avatar--vivant")!;
    const scale = canvas.width / 1674;
    const drawn = read(canvas, 76 * scale, 9 * scale, 306 * scale, 311 * scale);
    const differences = memory.cells.map(({ data }) => data.reduce((sum, value, i) => sum + Math.abs(value - drawn[i]!), 0));
    const { x, y } = memory.cells[differences.indexOf(Math.min(...differences))]!;
    return { x, y };
  });

/** Un ordinateur sans carte graphique dessine le visage lentement : seul un test en a besoin. */
const withoutGraphics = (page: Page) =>
  page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === "webgl" ? null : original.call(this, kind as "2d", ...(rest as []));
    } as typeof original;
  });

test("V-02, U-01 : les images des gestes se chargent après la page", async ({ page }) => {
  await page.goto("/fr");
  // Safari met déjà quatre secondes sur l'ordinateur de GitHub. Le site, lui, renonce aux gestes après dix secondes.
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByType("resource").filter(({ name }) => /gestures/.test(name)).length), { timeout: 15_000 })
    .toBe(12);
  const [loaded, first] = await page.evaluate(() => [
    (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).loadEventStart,
    Math.min(...performance.getEntriesByType("resource").filter(({ name }) => /gestures|avatar-(motion|drawing|face)-/.test(name)).map(({ startTime }) => startTime)),
  ]);
  expect(first).toBeGreaterThanOrEqual(loaded!);
});

for (const [name, size] of [["ordinateur", { width: 1440, height: 830 }], ["téléphone", { width: 390, height: 844 }]] as const) {
  test(`V-02, U-01 : les gestes prennent la place exacte de l'image fixe, ${name}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openAlive(page);
    const [image, canvas] = [(await fixed(page).boundingBox())!, (await page.locator(".avatar--vivant").boundingBox())!];
    for (const key of ["x", "y", "width", "height"] as const) {
      expect(Math.abs(image[key] - canvas[key]), key).toBeLessThan(0.6);
    }
    await expect(fixed(page)).toHaveCSS("opacity", "0");
    // Hors du visage et du pied, le dessin est le même que l'image fixe.
    const difference = await page.evaluate(() => {
      const read = (source: CanvasImageSource) => {
        const pen = Object.assign(document.createElement("canvas"), { width: 558, height: 292 }).getContext("2d")!;
        pen.drawImage(source, 0, 0, 558, 292);
        return pen.getImageData(135, 0, 300, 292).data;
      };
      const [still, alive] = [read(document.querySelector<HTMLImageElement>("img.avatar")!), read(document.querySelector<HTMLCanvasElement>(".avatar--vivant")!)];
      return still.reduce((sum, value, i) => sum + Math.abs(value - alive[i]!), 0) / still.length;
    });
    expect(difference).toBeLessThan(3);
    // Il garde sa description pour les lecteurs d'écran.
    await expect(page.getByRole("img", { name: /^Harold en volume/ })).toHaveCount(1);
  });
}

for (const hasGraphics of [true, false]) {
  test(`P-10, D-2.8 : le regard suit la souris, ${hasGraphics ? "avec" : "sans"} carte graphique`, async ({ page }) => {
    test.slow();
    if (!hasGraphics) {
      await withoutGraphics(page);
    }
    await page.setViewportSize({ width: 1440, height: 830 });
    await openAlive(page);
    for (const [x, y, isRight, isUp] of [[60, 60, false, true], [1400, 60, true, true], [1400, 800, true, false], [60, 800, false, false]] as const) {
      await page.mouse.move(x, y);
      await page.clock.runFor(1200);
      const seen = await gaze(page);
      expect(seen.x > 8, `${x}, ${y} : ${JSON.stringify(seen)}`).toBe(isRight);
      expect(seen.x).not.toBe(8);
      expect(seen.y > 4, `${x}, ${y} : ${JSON.stringify(seen)}`).toBe(isUp);
      expect(seen.y).not.toBe(4);
    }
  });
}

test("P-10, D-2.8 : sur téléphone, le regard suit le doigt, puis se promène", async ({ browser }) => {
  test.slow();
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await withoutGraphics(page);
  await openAlive(page);
  // Loin de tout bouton : Chrome donne à un lien le doigt posé juste à côté, et la page changerait.
  await page.touchscreen.tap(375, 760);
  await page.clock.runFor(1500);
  const seen = await gaze(page);
  expect(seen.x).toBeGreaterThan(8);
  expect(seen.y).toBeLessThan(4);
  // Le doigt est parti depuis longtemps : le regard change seul.
  const places = new Set<string>();
  for (let i = 0; i < 8; i++) {
    await page.clock.runFor(1700);
    const { x, y } = await gaze(page);
    places.add(`${x} ${y}`);
  }
  expect(places.size).toBeGreaterThan(2);
  await context.close();
});

test("Q-03 : un doigt posé sur l'avatar fait défiler la page", async ({ browser, browserName }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: browserName !== "firefox", viewport: { width: 390, height: 500 } });
  const page = await context.newPage();
  await openAlive(page);
  // Rien ne retient le geste du doigt.
  for (const element of await page.locator("[data-avatar], [data-avatar] > *").all()) {
    await expect(element).toHaveCSS("touch-action", "auto");
  }
  // Seul Chrome sait imiter un doigt qui glisse.
  if (browserName === "chromium") {
    const box = (await fixed(page).boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const session = await context.newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 12; i++) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 15 * i }] });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  }
  await context.close();
});

test("D-2.8 : les yeux clignent, le pied se balance et la tasse fume", async ({ page }) => {
  test.slow();
  await withoutGraphics(page);
  await page.setViewportSize({ width: 1440, height: 830 });
  await openAlive(page);
  // Le regard est posé sur un point : seul un clignement change le visage.
  await page.mouse.move(1300, 700);
  await page.clock.runFor(2000);
  const seen = { face: new Map<string, number>(), foot: new Set<string>(), steam: new Set<string>() };
  // Un clignement dure un quart de seconde, et revient au plus tard toutes les 6,5 secondes.
  for (let i = 0; i < 70; i++) {
    await page.clock.runFor(100);
    const face = await pixels(page, "face");
    seen.face.set(face, (seen.face.get(face) ?? 0) + 1);
    if (i % 7 === 0) {
      seen.foot.add(await pixels(page, "foot"));
      seen.steam.add(await pixels(page, "steam"));
    }
  }
  expect(seen.face.size, "les yeux se ferment").toBeGreaterThan(1);
  expect(Math.max(...seen.face.values()), "ils sont presque toujours ouverts").toBeGreaterThan(45);
  expect(seen.foot.size).toBeGreaterThan(5);
  expect(seen.steam.size).toBeGreaterThan(5);
});

test("D-2.8, Q-06 : la vapeur prend la couleur du mode, sans recharger la page", async ({ page }) => {
  await openAlive(page);
  const colors = async () => {
    await page.clock.runFor(200);
    return page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>(".vapeur--vivante")!;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      const sums = [0, 0, 0];
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! > 200) {
          sums.forEach((_, k) => (sums[k]! += data[i + k]!));
          count++;
        }
      }
      return { drawn: sums.map((sum) => Math.round(sum / count)), expected: getComputedStyle(canvas).color.match(/\d+/g)!.map(Number) };
    });
  };
  const seen = [];
  for (let i = 0; i < 2; i++) {
    const { drawn, expected } = await colors();
    drawn.forEach((value, k) => expect(Math.abs(value - expected[k]!)).toBeLessThan(4));
    seen.push(expected.join());
    await page.locator("[data-toggle-theme]").click();
  }
  expect(seen[0]).not.toBe(seen[1]);
});

test("D-1.10 : six symboles montent l'un après l'autre au-dessus de la tasse, sans rien déplacer", async ({ page }) => {
  await holdClock(page);
  await page.setViewportSize({ width: 1440, height: 830 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/fr");
  const places = () => page.evaluate(() => [...document.querySelectorAll(".texte > *, .cafe, img.avatar, .fil-avatar")].map((element) => { const { x, y, width, height } = element.getBoundingClientRect(); return [x, y, width, height].map(Math.round).join(" "); }));
  await page.evaluate(() => document.fonts.ready);
  const before = await places();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(stage(page)).toHaveClass(/toile--vivante/, { timeout: 30_000 });
  expect(await places()).toEqual(before);

  const symbols = page.locator(".symboles--vivants i");
  await expect(symbols).toHaveText(["Σ", "ŷ", "π", "σ²", "f(x)", "Δ"]);
  await expect(page.locator(".symboles:not([aria-hidden=true])")).toHaveCount(0);
  const mug = await page.locator(".vapeur--vivante").evaluate((element) => element.getBoundingClientRect().bottom);
  const shown = await symbols.evaluateAll((elements) =>
    elements.map((element, place) => {
      // Chaque symbole est amené au milieu de sa montée.
      const [animation] = element.getAnimations();
      animation!.pause();
      animation!.currentTime = 1200 + place * 3500 + 2000;
      const middle = { opacity: Number(getComputedStyle(element).opacity), bottom: element.getBoundingClientRect().bottom };
      const others = elements.filter((other) => other !== element).map((other) => { const [its] = other.getAnimations(); its!.pause(); its!.currentTime = 1200 + place * 3500 + 2000; return Number(getComputedStyle(other).opacity); });
      return { ...middle, others: Math.max(...others) };
    }),
  );
  for (const { opacity, bottom, others } of shown) {
    expect(opacity).toBeGreaterThan(0.6);
    expect(bottom).toBeLessThan(mug - 40);
    expect(others).toBeLessThan(0.1);
  }
});

for (const language of languages) {
  test(`D-1.10, Q-03 : immobiles, les symboles ne touchent rien, ${language}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${language}`);
    for (const width of [360, 390, 430, 768, 1024, 1160, 1280, 1440]) {
      await page.setViewportSize({ width, height: 830 });
      await page.evaluate(() => document.fonts.ready);
      const contacts = await page.evaluate(() => {
        const touches = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const symbols = [...document.querySelectorAll(".symboles--immobiles i")].map((element) => ({ name: element.textContent!, box: element.getBoundingClientRect() }));
        const lines = [...document.querySelectorAll(".texte > :not(.boutons), .cafe > i")].flatMap((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return [...range.getClientRects()].filter(({ width }) => width > 0);
        });
        const out: string[] = [];
        symbols.forEach(({ name, box }, i) => {
          symbols.slice(i + 1).forEach((other) => touches(box, other.box) && out.push(`${name} touche ${other.name}`));
          lines.some((line) => touches(box, line)) && out.push(`${name} touche un texte`);
          (box.left < 0 || box.right > innerWidth) && out.push(`${name} sort de l'écran`);
        });
        return out;
      });
      expect(contacts, `${width} pixels`).toEqual([]);
    }
  });
}

test("V-02 : avec des animations réduites, rien ne bouge et rien de plus n'est téléchargé", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => gestures.test(request.url()) && asked.push(request.url()));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/fr", { waitUntil: "networkidle" });
  await expectStill(page);
  expect(asked).toEqual([]);
});

test("V-02 : le réglage changé pendant la visite est suivi aussitôt", async ({ page }) => {
  await openAlive(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expectStill(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(stage(page)).toHaveClass(/toile--vivante/);
});

test("V-02 : un visiteur qui économise ses données garde l'image fixe", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => gestures.test(request.url()) && asked.push(request.url()));
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
  await page.goto("/fr", { waitUntil: "networkidle" });
  await expectStill(page);
  expect(asked).toEqual([]);
});

test("V-02 : après 10 secondes, des images en retard ne remplacent plus l'image fixe", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let waiting = 0;
  await page.route(/gestures-\w+\/foot/, async (route) => {
    waiting++;
    await held;
    await route.continue().catch(() => {});
  });
  await holdClock(page);
  await page.goto("/fr");
  await expect.poll(() => waiting).toBe(1);
  await page.clock.runFor(9_000);
  await expect(fixed(page)).toHaveCSS("opacity", "1");
  await page.clock.runFor(2_000);
  release();
  // L'image en retard a le temps d'arriver : rien ne doit changer.
  await page.waitForTimeout(1_500);
  await page.clock.runFor(1_000);
  await expectStill(page);
});

test("V-02 : un appareil qui dessine trop lentement retrouve l'image fixe", async ({ page }) => {
  // Vingt images par seconde.
  await page.addInitScript(() => {
    window.requestAnimationFrame = (draw) => window.setTimeout(() => draw(performance.now()), 50);
    window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  });
  await page.goto("/fr");
  await expect(stage(page)).toHaveClass(/toile--vivante/, { timeout: 30_000 });
  await expect(stage(page)).not.toHaveClass(/toile--vivante/, { timeout: 15_000 });
  await expectStill(page);
  // Les gestes ne repartent pas avant le prochain chargement.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expectStill(page);
});

test("V-02 : une image qui manque laisse l'image fixe, sans erreur", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.route(/gestures-\w+\/gaze-4/, (route) => route.abort());
  const refused = page.waitForEvent("requestfailed", (request) => request.url().includes("gaze-4"));
  await page.goto("/fr");
  await refused;
  // Les autres images ont le temps d'arriver : rien ne doit changer.
  await page.waitForTimeout(1_500);
  await expectStill(page);
  expect(errors).toEqual([]);
});

test("V-02 : sans JavaScript, l'image fixe, la vapeur et les symboles sont là", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/fr");
  await expectStill(page);
  await context.close();
});

test("Q-02 : rien n'est dessiné quand l'avatar n'est pas visible", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 830 });
  // La page d'essai est courte : elle doit pouvoir défiler jusqu'à cacher l'avatar.
  await openAlive(page);
  await page.evaluate(() => (document.querySelector("footer")!.style.paddingTop = "1500px"));
  const isDrawing = async () => {
    const before = await pixels(page, "steam");
    await page.clock.runFor(400);
    return before !== (await pixels(page, "steam"));
  };
  expect(await isDrawing()).toBe(true);
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await expect(stage(page)).toHaveClass(/toile--repos/);
  expect(await isDrawing()).toBe(false);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await expect(stage(page)).not.toHaveClass(/toile--repos/);
  expect(await isDrawing()).toBe(true);
  for (const isHidden of [true, false]) {
    await page.evaluate((value) => {
      Object.defineProperty(document, "hidden", { value, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }, isHidden);
    expect(await isDrawing(), `onglet ${isHidden ? "caché" : "visible"}`).toBe(!isHidden);
  }
});

for (const [name, limit, options] of [
  ["téléphone", 1_300_000, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 }],
  ["ordinateur", 2_000_000, { viewport: { width: 1440, height: 830 }, deviceScaleFactor: 2 }],
] as const) {
  test(`Poids des gestes, ${name}`, async ({ browser }) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const sizes = new Map<string, Promise<number>>();
    page.on("response", (response) => /\/assets\/(avatar|js\/avatar)/.test(response.url()) && sizes.set(new URL(response.url()).pathname, response.body().then((body) => body.length)));
    await page.goto("/fr", { waitUntil: "networkidle" });
    expect([...sizes.keys()].filter((path) => path.includes(name === "téléphone" ? "gestures-small" : "gestures-large"))).toHaveLength(11);
    const total = (await Promise.all(sizes.values())).reduce((sum, size) => sum + size, 0);
    expect(total).toBeGreaterThan(1_000_000);
    expect(total).toBeLessThan(limit);
    await context.close();
  });
}

test("SEC-10 : les gestes n'assouplissent aucune règle du navigateur", async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { refusals: seen });
    document.addEventListener("securitypolicyviolation", ({ violatedDirective, blockedURI }) => seen.push(`${violatedDirective} ${blockedURI}`));
  });
  await holdClock(page);
  const home = await page.goto("/fr");
  await expect(stage(page)).toHaveClass(/toile--vivante/, { timeout: 30_000 });
  await page.clock.runFor(3_000);
  expect(await page.evaluate(() => (window as unknown as { refusals: string[] }).refusals)).toEqual([]);
  const rules = home!.headers()["content-security-policy"];
  expect(rules).toContain("img-src 'self';");
  expect(rules).toContain("script-src 'self';");
  expect((await page.request.get("/fr/contact")).headers()["content-security-policy"]).toBe(rules);
});
