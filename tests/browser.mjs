import assert from "node:assert/strict";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = path.resolve(process.env.SITE_DIR || "test-results/fixture/site");
const beforeRoot = path.resolve("test-results/fixture/site-three");
const screenshots = path.resolve(process.env.SCREENSHOT_DIR || "test-results/screenshots");
const book = "madhyamakavatara";
const base = "/zhiyue-comic-library/";
const baseline = "/before/";
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png" };

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const prefix = url.pathname.startsWith(base) ? base : url.pathname.startsWith(baseline) ? baseline : null;
  try {
    assert.ok(prefix);
    const directory = prefix === base ? root : beforeRoot;
    const relative = decodeURIComponent(url.pathname.slice(prefix.length)) || "index.html";
    const file = path.resolve(directory, relative);
    assert.ok(file.startsWith(directory + path.sep));
    assert.ok((await stat(file)).isFile());
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
    createReadStream(file).pipe(res);
  } catch {
    console.error("Missing local resource: " + url.pathname);
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const site = origin + base;
const route = (episode, embed) => site + "?book=" + book + (episode ? "&episode=" + episode : "") + (embed ? "&embed=true" : "");
const data = JSON.parse(await readFile(path.join(root, "library.json"), "utf8"));
const latest = data.books[0].latest;
const previous = data.books[0].episodes[1].id;
const errors = [];
let browser;

async function issue(page, expected) {
  const selector = ".spread img";
  await page.locator(selector).waitFor();
  assert.equal(await page.locator(selector).count(), 1);
  const image = await page.locator(selector).evaluate(async img => {
    await img.decode();
    return {
      id: img.dataset.episode, width: img.clientWidth, height: img.clientHeight,
      originalWidth: Number(img.getAttribute("width")), originalHeight: Number(img.getAttribute("height")),
      viewportWidth: document.documentElement.clientWidth
    };
  });
  assert.equal(image.id, expected);
  assert.ok(Math.abs(image.height - image.width * image.originalHeight / image.originalWidth) < 4, JSON.stringify(image));
  if (image.viewportWidth <= 430) assert.ok(image.width >= image.viewportWidth - 24);
  assert.equal(await page.locator("html").evaluate(node => node.scrollWidth <= node.clientWidth), true);
}

function observe(page) {
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text() + " " + message.location().url);
  });
  page.on("response", response => { if (response.status() >= 400) errors.push(response.status() + " " + response.url()); });
  page.on("requestfailed", request => { if (request.failure()?.errorText !== "net::ERR_ABORTED") errors.push(request.url()); });
}

async function shot(page, name) {
  await page.locator("#main img").evaluateAll(images => Promise.all(images.map(img => {
    img.loading = "eager";
    return img.decode();
  })));
  await page.screenshot({ path: path.join(screenshots, name + ".png"), animations: "disabled", fullPage: name === "mobile" });
}

try {
  await mkdir(screenshots, { recursive: true });
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  observe(desktop);
  if (existsSync(path.join(beforeRoot, "library.json")) && !data.preview) {
    await desktop.goto(origin + baseline);
    await desktop.locator(".recent-list li").first().waitFor();
    assert.match(await desktop.locator(".recent-list li").first().innerText(), /^003/);
    await desktop.locator(".book-card").click();
    await issue(desktop, "003");
    assert.equal(await desktop.locator("#directory option").count(), 3);
  }
  await desktop.goto(site);
  await desktop.locator(".book-card").waitFor();
  assert.match(await desktop.locator(".recent-list li").first().innerText(), new RegExp("^" + latest));
  await shot(desktop, "home");
  await desktop.locator(".book-card").click();
  await issue(desktop, latest);
  const expectedRevision = data.books[0].episodes[0].comic.revision;
  assert.equal(await desktop.locator(".spread img").evaluate(img => new URL(img.currentSrc).searchParams.get("v")), expectedRevision);
  assert.equal(await desktop.locator("#directory option").count(), data.books[0].episodes.length);
  await shot(desktop, "desktop");
  await desktop.locator(".end-controls [data-step=previous]").click();
  assert.equal(await desktop.locator(".turn").evaluate(node => getComputedStyle(node).animationName), "turn");
  await desktop.locator(".turn").evaluate(node => Promise.all(node.getAnimations().map(anim => anim.finished)));
  await issue(desktop, previous);
  assert.match(desktop.url(), new RegExp("episode=" + previous));
  await desktop.goBack();
  await issue(desktop, latest);
  await desktop.goForward();
  await issue(desktop, previous);
  await desktop.keyboard.press("ArrowRight");
  await desktop.waitForFunction(() => document.querySelector(".spread").getAnimations().every(animation => animation.playState === "finished"));
  await issue(desktop, latest);
  assert.equal(await desktop.locator("#directory").evaluate(node =>
    Boolean(node.compareDocumentPosition(document.querySelector(".spread")) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
  assert.equal(await desktop.locator("#directory").isVisible(), true);
  await desktop.locator("#directory").selectOption({ index: data.books[0].episodes.length - 1 });
  await desktop.waitForFunction(() => document.querySelector(".spread").getAnimations().every(animation => animation.playState === "finished"));
  await issue(desktop, "001");
  await desktop.locator("[data-action=zoom]").click();
  await desktop.locator(".spread img").first().evaluate(img => img.decode());
  assert.match(await desktop.locator(".spread img").first().getAttribute("src"), /-hd\./);
  assert.ok(await desktop.locator(".spread img").first().evaluate(img => img.naturalWidth >= 480));
  assert.equal(await desktop.getByRole("link", { name: /Open full-size image/ }).getAttribute("target"), "_blank");
  await desktop.goto(route("001", false));
  assert.equal(await desktop.locator("#issue-title").innerText().then(text => text.startsWith("001")), true);
  await desktop.goto(route("999", false));
  await desktop.getByRole("link", { name: /Open latest/ }).click();
  await desktop.waitForFunction(() => document.querySelector(".spread").getAnimations().every(animation => animation.playState === "finished"));
  await issue(desktop, latest);
  await desktop.goto(site + "?book=missing");
  await desktop.getByRole("heading", { name: /Book unavailable/ }).waitFor();

  for (const [width, height] of [[1280,720],[768,1024],[430,932],[390,844],[375,667],[320,640]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1, hasTouch: width < 500 });
    observe(page);
    await page.goto(route(null, false));
    await issue(page, latest);
    if (width === 390) {
      await shot(page, "mobile");
      await page.locator(".end-controls [data-step=previous]").click();
      await page.waitForFunction(() => document.querySelector(".spread").getAnimations().every(animation => animation.playState === "finished"));
      await issue(page, previous);
      assert.ok(Math.abs(await page.locator("#issue-title").evaluate(node => node.getBoundingClientRect().top)) < 3);
    }
    await page.close();
  }

  await desktop.goto(site + "embed-test.html");
  const iframe = desktop.locator("iframe");
  const frame = iframe.contentFrame();
  await frame.locator(".spread img").last().waitFor();
  const actualFrame = await iframe.elementHandle().then(handle => handle.contentFrame());
  assert.equal(await frame.locator(".site-header").isVisible(), false);
  for (const [width, height] of [[768,620],[520,400],[320,480],[960,720]]) {
    await desktop.locator("[name=width]").fill(String(width));
    await desktop.locator("[name=height]").fill(String(height));
    await desktop.getByRole("button", { name: /Apply/ }).click();
    await actualFrame.waitForFunction(w => innerWidth === w, width);
    assert.equal(await actualFrame.evaluate(() => innerHeight), height);
    await issue(actualFrame, latest);
    assert.ok(await frame.locator(".directory-actions").evaluate(row => {
      const contents = row.querySelector("summary").getBoundingClientRect();
      const fullScreen = row.querySelector("[data-full-screen]").getBoundingClientRect();
      const comic = row.closest(".reader").querySelector(".spread").getBoundingClientRect();
      const select = row.closest(".directory").querySelector("select").getBoundingClientRect();
      return Math.abs(contents.top - fullScreen.top) < 1 && contents.right < fullScreen.left &&
        Math.abs(select.width - comic.width) < 1 && fullScreen.bottom <= comic.top;
    }));
  }
  await frame.locator(".spread img").evaluate(img => img.decode());
  await shot(desktop, "embed");
  assert.equal(await frame.getByRole("link", { name: /Open reader/ }).count(), 0);
  assert.equal(await frame.getByRole("button", { name: /Share/ }).count(), 0);
  assert.equal(await frame.locator(".reader").evaluate(reader => {
    const comic = reader.querySelector(".spread");
    const tools = reader.querySelectorAll("[data-step], [data-action=zoom]");
    return [...tools].every(tool => comic.compareDocumentPosition(tool) & Node.DOCUMENT_POSITION_FOLLOWING);
  }), true);
  assert.equal(await frame.locator("#directory").isVisible(), true);
  await frame.locator("#directory").selectOption({ index: data.books[0].episodes.length - 1 });
  await issue(actualFrame, "001");
  const [fullPage] = await Promise.all([
    desktop.waitForEvent("popup"),
    frame.getByRole("link", { name: /Full screen/ }).click()
  ]);
  await issue(fullPage, "001");
  assert.equal(new URL(fullPage.url()).searchParams.has("embed"), false);
  assert.equal(await fullPage.locator("[data-full-screen]").count(), 0);
  await fullPage.close();
  await frame.locator(".directory summary").click();
  assert.equal(await frame.locator(".directory-list li").count(), data.books[0].episodes.length);
  assert.equal(await frame.locator(".directory-list a[aria-current=page]").count(), 1);
  await frame.locator(".directory-list a").first().click();
  await issue(actualFrame, latest);
  await desktop.goto(route("001", true));
  assert.equal(await desktop.locator("#issue-title").innerText().then(text => text.startsWith("001")), true);
  await desktop.emulateMedia({ reducedMotion: "reduce" });
  await desktop.locator(".end-controls [data-step=next]").click();
  assert.equal(await desktop.locator(".turn").evaluate(node => getComputedStyle(node).animationName), "none");
  assert.deepEqual(errors, []);
  console.log("Passed browser checks at 1440×900, 1280×720, 768×1024, 430×932, 390×844, 375×667 and 320×640, plus four iframe dimensions.");
  console.log("Screenshots: " + screenshots);
} finally {
  await browser?.close();
  server.close();
}
