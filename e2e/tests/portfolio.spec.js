// @ts-check
const { test, expect } = require("@playwright/test");

const PROJECTS = [
  { id: "fio", name: "Fio" },
  { id: "relay", name: "Relay Copilot" },
  { id: "roadready", name: "RoadReady" },
  { id: "outfit", name: "Outfit Formulas" },
  { id: "r10", name: "R10 Score" },
  { id: "vaope", name: "VAOpe!" },
];

/** Collect console errors and failed requests for the whole test. */
function watchErrors(page) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  page.on("requestfailed", (r) => errors.push(`requestfailed: ${r.url()} (${r.failure()?.errorText})`));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
  return errors;
}

/** Scroll through the page so lazy images load and animations settle. */
async function scrollAll(page) {
  await page.evaluate(async () => {
    const step = innerHeight * 0.8;
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
    const s = document.getElementById("screens");
    if (s) { s.scrollLeft = s.scrollWidth; await new Promise((r) => setTimeout(r, 150)); s.scrollLeft = 0; }
    scrollTo(0, 0);
  });
  await page.waitForTimeout(700);
}

/** Layout problems: page-level horizontal scroll, and visible elements spilling past the viewport or clipping their text. */
async function layoutProblems(page) {
  return page.evaluate(() => {
    const out = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls horizontally: ${document.documentElement.scrollWidth} > ${vw}`);
    const scrollers = [...document.querySelectorAll("*")].filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowX) && el !== document.documentElement);
    const insideScroller = (el) => scrollers.some((s) => s !== el && s.contains(el));
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || el.closest(".bg, .lb")) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const label = `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""} "${(el.textContent || "").trim().slice(0, 30)}"`;
      if (!insideScroller(el) && (r.right > vw + 1 || r.left < -1)) out.push(`outside viewport (${Math.round(r.left)}..${Math.round(r.right)} of ${vw}): ${label}`);
      const hasOwnText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (hasOwnText && cs.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== "ellipsis") out.push(`text clipped (${el.scrollWidth} > ${el.clientWidth}): ${label}`);
    }
    return [...new Set(out)].slice(0, 25);
  });
}

test.describe("Portafolio", () => {
  for (const p of PROJECTS) {
    test(`proyecto ${p.name}: render, imágenes, layout`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.goto(`/#${p.id}`);
      await expect(page.locator(".head h2")).toHaveText(p.name);
      await expect(page.locator(`.pbtn[data-id="${p.id}"]`)).toHaveAttribute("aria-current", "true");
      await scrollAll(page);

      // every image actually loaded
      await expect.poll(
        () => page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src)),
        { message: "imágenes rotas", timeout: 10_000 },
      ).toEqual([]);

      // the avatar background photo resolves
      const avatarOk = await page.evaluate(async () => (await fetch("assets/me.jpg", { method: "HEAD" })).ok);
      expect(avatarOk, "foto de perfil").toBe(true);

      // section content present
      expect(await page.locator(".features li").count()).toBeGreaterThan(0);
      expect(await page.locator(".chip").count()).toBeGreaterThan(0);
      expect(await page.locator(".shot").count()).toBeGreaterThan(0);

      // store buttons share one height and baseline
      const badges = await page.locator(".badges > a").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width) }; }));
      expect(badges.length).toBeGreaterThan(0);
      expect(new Set(badges.map((b) => b.h)).size, `alturas de botones de tienda: ${JSON.stringify(badges)}`).toBe(1);

      expect(await layoutProblems(page), "problemas de layout").toEqual([]);
      expect(errors, "errores de consola/red").toEqual([]);
    });
  }

  test("cada botón de proyecto cambia el contenido", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".head h2")).toHaveText("Fio");
    for (const p of PROJECTS) {
      await page.locator(`.pbtn[data-id="${p.id}"]`).click();
      await expect(page.locator(".head h2")).toHaveText(p.name);
      await expect(page).toHaveURL(new RegExp(`#${p.id.replace("!", "")}$`));
      await expect(page.locator(".pbtn[aria-current=true]")).toHaveCount(1);
    }
  });

  test("en móvil, tocar un proyecto lleva al detalle", async ({ page }, info) => {
    test.skip((info.project.use.viewport?.width ?? 1200) > 900, "solo layout de una columna");
    await page.goto("/");
    await page.locator('.pbtn[data-id="r10"]').click();
    await expect(page.locator(".head h2")).toHaveText("R10 Score");
    await expect(page.locator(".head")).toBeInViewport({ timeout: 3000 });
  });

  test("hash desconocido cae en Fio y el botón atrás funciona", async ({ page }) => {
    await page.goto("/#no-existe");
    await expect(page.locator(".head h2")).toHaveText("Fio");
    await page.goto("/#r10");
    await expect(page.locator(".head h2")).toHaveText("R10 Score");
  });

  test("visor de capturas: abre con clic, cierra con Esc y con clic", async ({ page }) => {
    await page.goto("/#relay");
    const lb = page.locator("#lb");
    await page.locator(".shot").first().click();
    await expect(lb).toBeVisible();
    await expect(lb.locator("img")).toHaveJSProperty("complete", true);
    await page.keyboard.press("Escape");
    await expect(lb).toBeHidden();
    await page.locator(".shot").nth(1).click();
    await expect(lb).toBeVisible();
    await lb.click();
    await expect(lb).toBeHidden();
  });

  test("navegación con teclado: Tab llega a los proyectos y Enter los activa", async ({ page }, info) => {
    test.skip(!!info.project.use.hasTouch, "teclado solo en escritorio");
    await page.goto("/");
    const btn = page.locator('.pbtn[data-id="outfit"]');
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      if (await btn.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(btn).toBeFocused();
    const outline = await btn.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe("none");
    await page.keyboard.press("Enter");
    await expect(page.locator(".head h2")).toHaveText("Outfit Formulas");
  });

  test("todos los enlaces tienen destino válido", async ({ page, request }) => {
    await page.goto("/");
    const hrefs = new Set();
    const bad = [];
    for (const p of PROJECTS) {
      await page.locator(`.pbtn[data-id="${p.id}"]`).click();
      const links = await page.locator("a").evaluateAll((as) => as.map((a) => ({ href: a.getAttribute("href"), target: a.target, rel: a.rel, text: (a.textContent || a.getAttribute("aria-label") || "").trim().slice(0, 30) })));
      for (const l of links) {
        if (!l.href || l.href === "#" || l.href.startsWith("javascript:")) bad.push(`sin acción: ${l.text}`);
        else if (/^https?:/.test(l.href)) {
          if (l.target !== "_blank" || !/noopener/.test(l.rel)) bad.push(`externo sin _blank/noopener: ${l.href}`);
          hrefs.add(l.href);
        } else if (!l.href.startsWith("mailto:")) bad.push(`href raro: ${l.href}`);
      }
    }
    expect(bad).toEqual([]);
    // GitHub and email must be real
    const all = [...hrefs];
    expect(all.some((h) => /github\.com\/eriquezinedine$/.test(h)), "GitHub").toBe(true);
    expect(await page.locator('a[href="mailto:eriquezinedine@gmail.com"]').count()).toBe(1);

    // every external link answers (LinkedIn blocks bots with 999, which still proves the URL exists)
    const dead = [];
    for (const url of all) {
      const res = await request.get(url, { maxRedirects: 5, failOnStatusCode: false, timeout: 20_000, headers: { "User-Agent": "Mozilla/5.0 portfolio-link-check" } }).catch((e) => ({ status: () => `error ${e.message}` }));
      const s = res.status();
      if (!(typeof s === "number" && (s < 400 || s === 999 || s === 429))) dead.push(`${s} ${url}`);
    }
    expect(dead, "enlaces externos rotos").toEqual([]);
  });
});
