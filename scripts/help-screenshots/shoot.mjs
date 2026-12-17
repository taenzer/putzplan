// Takes the screenshots of the help page from a running app with the demo
// household of seed.ts, in light and dark, and writes their sizes for the page.
// See scripts/help-screenshots/README.md.
//
//   SESSION_TOKEN=… BASE_URL=http://localhost:3123 node scripts/help-screenshots/shoot.mjs
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// Playwright is not a dependency of the app: use the one installed on the machine
// (`npm i -g playwright` or NODE_PATH pointing at it).
const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BASE_URL ?? "http://localhost:3000";
const token = process.env.SESSION_TOKEN;
if (!token) {
  console.error("SESSION_TOKEN is not set (seed.ts prints it)");
  process.exit(1);
}
const outDir = fileURLToPath(new URL("../../public/help/", import.meta.url));
const manifest = fileURLToPath(new URL("../../src/app/(household)/help/shots.json", import.meta.url));

/** A phone, so the shots show the app as most people use it. */
const VIEWPORT = { width: 390, height: 844 };
/** Hides the dev overlay and stops animations, so every shot shows the settled state. */
const CSS = `nextjs-portal { display: none !important; }
*, *::before, *::after, ::backdrop { animation: none !important; transition: none !important; }`;

/** The viewer's own block (seed.ts gives it the fairness hint, a complaint and comments). */
const card = (page) => page.locator('[id^="card-mine:"]').first();
const openCard = (page) => card(page).locator("button[aria-expanded]").first().click();

/** name → how to get there and what to capture ("screen": the whole phone screen). */
const SHOTS = {
  start: { path: "/", capture: "screen" },
  progress: { path: "/", capture: (page) => page.locator("main section").first() },
  notifications: {
    path: "/",
    capture: (page) => page.locator("section").filter({ has: page.getByRole("heading", { name: /Benachrichtigungen/ }) }),
  },
  card: {
    path: "/",
    before: (page) => openCard(page),
    capture: (page) => card(page),
  },
  complaint: {
    path: "/",
    before: async (page) => {
      await openCard(page);
      await card(page).locator('button[aria-label$=": beanstanden"]').first().click();
    },
    capture: "screen",
  },
  handover: {
    path: "/",
    before: async (page) => {
      await openCard(page);
      await card(page).locator('button[aria-label$=": abhaken"]').first().click({ button: "right" });
    },
    capture: "screen",
  },
  comments: {
    path: "/",
    before: (page) => card(page).locator('button[aria-label^="Kommentare zu"]').click(),
    capture: "screen",
  },
  others: {
    path: "/",
    // Ben is behind (seed.ts), so his block shows open and done tasks.
    before: (page) => page.locator('[id^="card-other:"]').filter({ hasText: "Ben" }).locator("button[aria-expanded]").click(),
    capture: (page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Die anderen" }) }),
  },
  plan: { path: "/plan", capture: "screen" },
  "plan-sheet": {
    path: "/plan",
    before: (page) => page.locator('button[aria-label^="Du, "]').nth(2).click(),
    capture: "screen",
  },
  stats: { path: "/stats", capture: "screen" },
  manage: { path: "/manage", capture: "screen" },
  "task-sheet": {
    path: "/manage",
    before: (page) => page.getByRole("button", { name: "Dusche", exact: false }).first().click(),
    capture: "screen",
  },
  account: { path: "/account", capture: "screen" },
  members: {
    path: "/manage",
    before: (page) => page.getByRole("tab", { name: "Mitglieder" }).click(),
    capture: "screen",
  },
};

const only = process.argv.slice(2);
const sizes = {};
const browser = await chromium.launch();
try {
  for (const scheme of ["light", "dark"]) {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 2,
      colorScheme: scheme,
      reducedMotion: "reduce",
      locale: "de-DE",
      timezoneId: "Europe/Berlin",
    });
    const host = new URL(base).hostname;
    await context.addCookies([{ name: "authjs.session-token", value: token, domain: host, path: "/" }]);
    for (const [name, shot] of Object.entries(SHOTS)) {
      if (only.length && !only.includes(name)) continue;
      const page = await context.newPage();
      await page.goto(base + shot.path, { waitUntil: "networkidle" });
      await page.addStyleTag({ content: CSS });
      // Cut-outs get a tall window and no bottom bar, so nothing covers them.
      if (shot.capture !== "screen") {
        await page.setViewportSize({ width: VIEWPORT.width, height: 1600 });
        await page.addStyleTag({ content: "nav.fixed { display: none !important; }" });
      }
      if (shot.before) await shot.before(page);
      // The invite link shows the server's address: show a neutral one instead.
      await page.evaluate((origin) => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node.nodeValue.includes(origin)) node.nodeValue = node.nodeValue.replaceAll(origin, "https://putzplan.example");
        }
      }, new URL(base).origin);
      if (shot.capture !== "screen") await page.waitForTimeout(150);
      else await page.waitForTimeout(300);
      const file = `${outDir}${name}-${scheme}.png`;
      const target = shot.capture === "screen" ? page : shot.capture(page);
      const buffer = await target.screenshot({ path: file, animations: "disabled" });
      sizes[name] = { width: buffer.readUInt32BE(16) / 2, height: buffer.readUInt32BE(20) / 2 };
      console.log(`${name}-${scheme}.png`, sizes[name]);
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}
if (!only.length) await writeFile(manifest, `${JSON.stringify(sizes, null, 2)}\n`);
